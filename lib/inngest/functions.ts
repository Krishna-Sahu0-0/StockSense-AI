import type { GetStepTools } from 'inngest';
import { safeError } from '@/lib/safe-error';
import { inngest } from '@/lib/inngest/client';
import { NEWS_SUMMARY_EMAIL_PROMPT, PERSONALIZED_WELCOME_EMAIL_PROMPT } from '@/lib/inngest/prompts';
import { deliverMail, type MailResult } from '@/lib/nodemailer';
import { digestArticles } from '@/lib/nodemailer/content';
import { renderNews, renderWelcome, type Mail } from '@/lib/nodemailer/render';
import { getAllUsersForNewsEmail, getRecipientSymbols, type DigestRecipient } from '@/lib/inngest/recipients';
import { stillSubscribed } from '@/lib/notification-preferences';
import { getNews } from '@/lib/news';
import { getFormattedTodayDate } from '@/lib/utils';

type Step = GetStepTools<typeof inngest>;

async function generate(step: Step, id: string, prompt: string, maxOutputTokens: number) {
    const response = await step.ai.infer(id, {
        model: step.ai.models.gemini({ model: 'gemini-3.1-flash-lite' }),
        body: {
            generationConfig: { responseMimeType: 'application/json', maxOutputTokens },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
        },
    }).catch(() => {
        safeError('inngest.summarize', 'GENERATION_FAILED');
        return null;
    });
    const parts = response?.candidates?.[0]?.content?.parts;
    const part = parts?.length === 1 ? parts[0] : null;
    return part && 'text' in part ? part.text ?? '' : '';
}

// Consent can change between queueing, generation and either delivery attempt.
async function submit(step: Step, id: string, mail: Mail, key: string, digest?: DigestRecipient) {
    const send = async () => {
        if (digest && !await stillSubscribed(digest.preferenceId, mail.to, 'dailyNews')) {
            return { status: 'skipped' } as const;
        }
        return deliverMail(mail, key);
    };
    const first = await step.run(id, send);
    if (first.status !== 'retryable') return first;
    await step.sleep(id + '-backoff', '1m');
    return step.run(id + '-retry', send);
}

export const sendSignUpEmail = inngest.createFunction(
    { id: 'sign-up-email' },
    { event: 'app/user.created' },
    async ({ event, step }) => {
        const { email, name, userId, country, investmentGoals, riskTolerance, preferredIndustry } = event.data;
        const profile = [country, investmentGoals, riskTolerance, preferredIndustry]
            .map(value => typeof value === 'string' ? value.slice(0, 100) : '');
        const intro = await generate(step, 'generate-welcome-intro',
            PERSONALIZED_WELCOME_EMAIL_PROMPT + '\n' + JSON.stringify(profile), 256);
        const mail = renderWelcome({ email, name, intro });
        return submit(step, 'send-welcome-email', mail, 'welcome/' + (userId || email?.trim().toLowerCase()));
    },
);

export const sendDailyNewsSummary = inngest.createFunction(
    { id: 'daily-news-summary' },
    [{ event: 'app/send.daily.news' }, { cron: '0 12 * * *' }],
    async ({ step }) => {
        const users = await step.run('get-all-users', getAllUsersForNewsEmail);
        if (!users.length) return { success: false, message: 'No users found for news email' };

        const results = await step.run('fetch-user-news', async () => {
            const perUser: Array<{ user: DigestRecipient; articles: MarketNewsArticle[] }> = [];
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

        // Memoize the issue time so the signed link and request body survive retries unchanged.
        const { date, issuedAt } = await step.run('news-edition', () => ({
            date: getFormattedTodayDate(), issuedAt: Date.now(),
        }));
        const counts: Record<MailResult['status'] | 'skipped', number> = {
            accepted: 0, captured: 0, retryable: 0, permanent: 0, unknown: 0, skipped: 0,
        };
        for (const [index, { user, articles }] of results.entries()) {
            const input = digestArticles(articles).map(({ id, headline, summary }) => ({ id, headline, summary }));
            if (!input.length) {
                counts.skipped++;
                continue;
            }
            const response = await generate(step, 'summarize-news-' + index,
                NEWS_SUMMARY_EMAIL_PROMPT + '\n' + JSON.stringify(input), 1536);
            const mail = renderNews({ email: user.email, preferenceId: user.preferenceId, issuedAt, articles, response });
            if (!mail) {
                counts.skipped++;
                continue;
            }
            const receipt = await submit(step, 'send-news-' + index, mail, 'daily/' + date + '/' + user.id, user);
            counts[receipt.status]++;
        }
        return counts;
    },
);
