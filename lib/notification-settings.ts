import 'server-only';
import { getSession } from '@/lib/better-auth/auth';
import { pollMinutes } from '@/lib/alert-polling';
import { alertHistory } from '@/lib/inngest/alert-delivery';

export async function loadNotificationSettings() {
    const session = await getSession();
    if (!session) return null;

    return {
        initial: session.notifications,
        history: await alertHistory(session.user.id).catch(() => null),
        schedule: process.env.ALERT_SCHEDULE_ENABLED === 'true'
            ? `Eligible symbols are checked on a ${pollMinutes()}-minute schedule during configured market sessions. Provider limits can delay a check.`
            : 'Scheduled alert checks are disabled.',
    };
}

export type NotificationSettings = NonNullable<Awaited<ReturnType<typeof loadNotificationSettings>>>;
