import { safeError } from '@/lib/safe-error';
import {inngest} from "@/lib/inngest/client";
import {NEWS_SUMMARY_EMAIL_PROMPT, PERSONALIZED_WELCOME_EMAIL_PROMPT} from "@/lib/inngest/prompts";
import {sendNewsSummaryEmail, sendWelcomeEmail} from "@/lib/nodemailer";
import {getAllUsersForNewsEmail} from "@/lib/actions/user.actions";
import { getWatchlistSymbolsByEmail } from "@/lib/actions/watchlist.actions";
import { getNews } from "@/lib/actions/finnhub.actions";
import { getFormattedTodayDate } from "@/lib/utils";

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

        await step.run('send-welcome-email', async () => {
            const part = response.candidates?.[0]?.content?.parts?.[0];
            const introText = (part && 'text' in part ? part.text : null) ||'Thanks for joining Arth. You now have the tools to track markets and make smarter moves.'

            const { data: { email, name } } = event;

            try {
                await sendWelcomeEmail({ email, name, intro: introText });
            } catch {
                throw safeError('inngest.welcome', 'SEND_FAILED');
            }
        })

        return {
            success: true,
            message: 'Welcome email sent successfully'
        }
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
            for (const user of users as User[]) {
                try {
                    const symbols = await getWatchlistSymbolsByEmail(user.email);
                    let articles = await getNews(symbols);
                    // Enforce max 6 articles per user
                    articles = (articles || []).slice(0, 6);
                    // If still empty, fallback to general
                    if (!articles || articles.length === 0) {
                        articles = await getNews();
                        articles = (articles || []).slice(0, 6);
                    }
                    perUser.push({ user, articles });
                } catch {
                    safeError('inngest.prepare', 'REQUEST_FAILED');
                    perUser.push({ user, articles: [] });
                }
            }
            return perUser;
        });

        // Step #3: (placeholder) Summarize news via AI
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

        // Step #4: (placeholder) Send the emails
        const emailResult = await step.run('send-news-emails', async () => {
            const results = await Promise.all(
                userNewsSummaries.map(async ({ user, newsContent }) => {
                    if (!newsContent) return false;

                    try {
                        await sendNewsSummaryEmail({
                            email: user.email,
                            date: getFormattedTodayDate(),
                            newsContent
                        });

                        return true;
                    } catch {
                        safeError('inngest.send', 'REQUEST_FAILED');

                        return false;
                    }
                })
            );

            return {
                emailsSent: results.filter(Boolean).length,
                emailsFailed: results.filter(result => !result).length
            };
        });

        return {
            success: true,
            message: 'Daily news summary emails sent successfully',
            ...emailResult
        };
    }
)
