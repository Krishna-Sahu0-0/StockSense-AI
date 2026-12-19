import { inngest } from '@/lib/inngest/client';
import { runDigest } from '@/lib/inngest/digest';
import { processWelcome } from '@/lib/inngest/welcome-delivery';

export const sendSignUpEmail = inngest.createFunction(
    { id: 'sign-up-email', retries: 2 },
    { event: 'app/user.created' },
    async ({ event, step }) => step.run('send-welcome-email', () => processWelcome(event.data?.userId)),
);

export const sendDailyNewsSummary = inngest.createFunction(
    { id: 'daily-news-summary', concurrency: 1, retries: 2 },
    [{ event: 'app/send.daily.news' }, { cron: '0 12 * * *' }],
    async ({ step }) => runDigest(step),
);
