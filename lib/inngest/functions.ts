import { safeError } from '@/lib/safe-error';
import {inngest} from "@/lib/inngest/client";
import {NEWS_SUMMARY_EMAIL_PROMPT, PERSONALIZED_WELCOME_EMAIL_PROMPT} from "@/lib/inngest/prompts";
import type { GetStepTools } from 'inngest';
import { deliverMail, type MailResult } from '@/lib/nodemailer';
import { renderNews, renderWelcome, type Mail } from '@/lib/nodemailer/render';
import { getAllUsersForNewsEmail, getRecipientSymbols } from "@/lib/inngest/recipients";
import { getNews } from "@/lib/news";
import { getFormattedTodayDate } from "@/lib/utils";

// Inngest persists each sanitized attempt. Never replay an ambiguous outcome automatically.
async function submit(step: GetStepTools<typeof inngest>, id: string, mail: Mail, key: string) {
    const send = () => deliverMail(mail, key);
    const first = await step.run(id, send);
    if (first.status !== 'retryable') return first;
    await step.sleep(id + '-backoff', '1m');
    return step.run(id + '-retry', send);
}

export const sendSignUpEmail = inngest.createFunction(
    { id: 'sign-up-email' },
    { event: 'app/user.created'},
    async ({ event, step }) => {
        const userProfile = `
            - Country: ${event.data.country}
            - Investment goals: ${event.data.investmentGoals}
            - Risk tolerance: ${event.data.riskTolerance}
            - Preferred industry: ${event.data.preferredIndustry}
        `

        const prompt = PERSONALIZED_WELCOME_EMAIL_PROMPT.replace('{{userProfile}}', userProfile)

        const response = await step.ai.infer('generate-welcome-intro', {
            model: step.ai.models.gemini({ model: 'gemini-3.1-flash-lite' }),
            body: {
                contents: [
                    {
                        role: 'user',
                        parts: [
                            { text: prompt }
                        ]
                    }]
            }
        }).catch(() => {
            throw safeError('inngest.welcomeIntro', 'GENERATION_FAILED');
        })

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const intro = (part && 'text' in part ? part.text : null) ||
            'Thanks for joining Arth. You now have the tools to track markets and make smarter moves.';
        const { email, name, userId } = event.data;
        const mail = renderWelcome({ email, name, intro });
        // Legacy events may predate the canonical user ID.
        return submit(step, 'send-welcome-email', mail, 'welcome/' + (userId || email?.trim().toLowerCase()));
    }
)

const cleanGeneratedHtml = (html: string): string => {
    return html
        .replace(
            /href=["']\[(https?:\/\/[^"'\]]+)\]\((https?:\/\/[^"')]+)\)["']/gi,
            'href="$2"'
        )
        .replace(
            /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi,
            '<a href="$2">$1</a>'
        );
};

export const sendDailyNewsSummary = inngest.createFunction(
    { id: 'daily-news-summary' },
    [ { event: 'app/send.daily.news' }, { cron: '0 12 * * *' } ],
    async ({ step }) => {
        // Step #1: Get all users for news delivery
        const users = await step.run('get-all-users', getAllUsersForNewsEmail)

        if(!users || users.length === 0) return { success: false, message: 'No users found for news email' };

        // Step #2: For each user, get watchlist symbols -> fetch news (fallback to general)
        const results = await step.run('fetch-user-news', async () => {
            const perUser: Array<{ user: User; articles: MarketNewsArticle[] }> = [];
            for (const user of users) {
                try {
                    const symbols = await getRecipientSymbols(user.id);
                    const { articles } = await getNews(symbols);
                    if (articles.length) perUser.push({ user, articles });
                } catch {
                    safeError('inngest.prepare', 'REQUEST_FAILED');
                }
            }
            return perUser;
        });

        if (!results.length) return { success: false, message: 'No recent news available' };

        // Summarize news via AI
        const userNewsSummaries: { user: User; newsContent: string | null }[] = [];

        for (const [index, { user, articles }] of results.entries()) {
                try {
                    const prompt = NEWS_SUMMARY_EMAIL_PROMPT.replace('{{newsData}}', JSON.stringify(articles, null, 2));

                    const response = await step.ai.infer(`summarize-news-${index}`, {
                        model: step.ai.models.gemini({ model: 'gemini-3.1-flash-lite' }),
                        body: {
                            contents: [{ role: 'user', parts: [{ text:prompt }]}]
                        }
                    });

                    const part = response.candidates?.[0]?.content?.parts?.[0];
                    
                    const rawNewsContent =
                        (part && 'text' in part ? part.text : null) || 'No market news.';

                    const newsContent = cleanGeneratedHtml(rawNewsContent);
                    userNewsSummaries.push({ user, newsContent });
                } catch {
                    safeError('inngest.summarize', 'REQUEST_FAILED');
                    userNewsSummaries.push({ user, newsContent: null });
                }
            }

        // Freeze the UTC edition across retries, including replays after midnight.
        const date = await step.run('news-date', getFormattedTodayDate);
        const counts: Record<MailResult['status'] | 'skipped', number> = {
            accepted: 0, captured: 0, retryable: 0, permanent: 0, unknown: 0, skipped: 0,
        };
        for (const [index, { user, newsContent }] of userNewsSummaries.entries()) {
            if (!newsContent) {
                counts.skipped++;
                continue;
            }
            const mail = renderNews({ email: user.email, date, newsContent });
            const receipt = await submit(step, 'send-news-' + index, mail, 'daily/' + date + '/' + user.id);
            counts[receipt.status]++;
        }
        return counts;
    }
)
