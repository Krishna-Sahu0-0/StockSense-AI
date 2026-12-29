import 'server-only';
import { scheduleBlocker } from '@/lib/schedule-readiness';
import { processWelcome, recoverWelcomes } from '@/lib/inngest/welcome-delivery';
import { connectToDatabase } from '@/database/mongoose';
import { inngest } from '@/lib/inngest/client';
import { safeError } from '@/lib/safe-error';

// Claim one embedded job at a time. A crashed worker leaves a recoverable lease.
// The event ID stays the same even if acceptance succeeds and the DB update fails.
export async function reconcileWelcomes() {
    try {
        const { connection } = await connectToDatabase();
        if (!connection.db) throw new Error('Database unavailable');
        const users = connection.db.collection('user');
        let queued = 0;
        while (queued < 20) {
            const now = new Date();
            const welcomeLease = new Date(now.getTime() + 5 * 60_000);
            const user = await users.findOneAndUpdate({
                welcomeState: 'pending',
                $or: [{ welcomeLease: { $exists: false } }, { welcomeLease: { $lte: now } }],
            }, { $set: { welcomeLease, welcomeDue: welcomeLease } }, {
                sort: { _id: 1 },
                projection: { _id: 1 },
            });
            if (!user) break;

            const userId = user._id.toString();
            await inngest.send({
                id: 'welcome-' + userId,
                name: 'app/user.created',
                data: { userId },
            });
            await users.updateOne(
                { _id: user._id, welcomeState: 'pending', welcomeLease },
                { $set: { welcomeState: 'queued' }, $unset: { welcomeLease: '' } },
            );
            queued++;
        }
        return { queued };
    } catch {
        throw safeError('welcome.reconcile', 'QUEUE_FAILED');
    }
}

export const reconcilePendingWelcomes = inngest.createFunction(
    { id: 'reconcile-pending-welcomes', concurrency: 1, retries: 2 },
    { cron: '*/10 * * * *' },
    async ({ step }) => {
        if ((process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') && scheduleBlocker(process.env)) {
            // Confirm the signed schedule is reaching this deployment without releasing any jobs.
            if (process.env.RENDER === 'true' && process.env.BREVO_TEST_ID) {
                console.info(JSON.stringify({ operation: 'welcome.reconcile', status: 'configurationBlocked' }));
            }
            return { queued: 0, status: 'configurationBlocked' };
        }
        const due = await step.run('find-due-welcomes', recoverWelcomes);
        for (const [index, userId] of due.entries()) {
            await step.run('recover-welcome-' + index, () => processWelcome(userId));
        }
        return step.run('queue-pending', reconcileWelcomes);
    },
);
