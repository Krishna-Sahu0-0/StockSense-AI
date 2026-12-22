import 'server-only';
import { getSession } from '@/lib/better-auth/auth';
import { pollMinutes, readCalendar } from '@/lib/alert-polling';
import { alertHistory } from '@/lib/inngest/alert-delivery';

function scheduleMessage() {
    if (process.env.ALERT_SCHEDULE_ENABLED !== 'true') return 'Scheduled alert checks are disabled.';
    const minutes = pollMinutes(process.env.ALERT_POLL_MINUTES);
    if (!minutes) return 'Scheduled alert checks are disabled due to an invalid interval.';
    const { status } = readCalendar(process.env.ALERT_SESSION_WINDOWS, Math.floor(Date.now() / 1000));
    switch (status) {
        case 'missing-calendar': return 'Alert checks paused. No trading calendar is configured.';
        case 'invalid-calendar': return 'Alert checks paused. The trading calendar is invalid.';
        case 'expired-calendar': return 'Alert checks paused. The trading calendar has expired.';
        case 'no-active-session': return 'No configured trading session is open right now.';
        case 'active': return 'Eligible symbols are checked on a ' + minutes + '-minute schedule during configured market sessions. Provider limits can delay a check.';
    }
}

export async function loadNotificationSettings() {
    const session = await getSession();
    if (!session) return null;

    return {
        initial: session.notifications,
        history: await alertHistory(session.user.id).catch(() => null),
        schedule: scheduleMessage(),
    };
}

export type NotificationSettings = NonNullable<Awaited<ReturnType<typeof loadNotificationSettings>>>;
