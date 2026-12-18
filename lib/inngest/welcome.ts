import 'server-only';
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
            }, { $set: { welcomeLease } }, {
                sort: { _id: 1 },
                projection: { email: 1, name: 1, country: 1, investmentGoals: 1, riskTolerance: 1, preferredIndustry: 1 },
            });
            if (!user) break;

            const userId = user._id.toString();
            const { email, name, country, investmentGoals, riskTolerance, preferredIndustry } = user;
            await inngest.send({
                id: 'welcome-' + userId,
                name: 'app/user.created',
                data: { userId, email, name, country, investmentGoals, riskTolerance, preferredIndustry },
            });
            const result = await users.updateOne(
                { _id: user._id, welcomeState: 'pending', welcomeLease },
                { $set: { welcomeState: 'queued' }, $unset: { welcomeLease: '' } },
            );
            if (!result.matchedCount) throw new Error('Lease expired');
            queued++;
        }
        return { queued };
    } catch {
        throw safeError('welcome.reconcile', 'QUEUE_FAILED');
    }
}

export const reconcilePendingWelcomes = inngest.createFunction(
    { id: 'reconcile-pending-welcomes', concurrency: 1 },
    { cron: '*/10 * * * *' },
    async ({ step }) => step.run('queue-pending', reconcileWelcomes),
);
