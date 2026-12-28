import 'server-only';
import { deliveryCheckId } from '@/lib/nodemailer/delivery-check';
import { getSession } from '@/lib/better-auth/auth';
import { coverageAt, pollMinutes, readCalendar } from '@/lib/alert-polling';
import { alertHistory, ownerAlertSymbols } from '@/lib/inngest/alert-delivery';
import { earningsEnabled, scheduleBlocker } from '@/lib/schedule-readiness';

function earningsMessage() {
    if (process.env.EARNINGS_REMINDERS_ENABLED !== 'true') return 'Earnings reminders are disabled.';
    if (process.env.FINNHUB_EARNINGS !== 'true') return 'Earnings reminders are paused until calendar access is configured.';
    return earningsEnabled(process.env) ? 'Earnings reminders are configured for eligible watchlist events.' :
        'Earnings reminders are paused until workflow and delivery settings are complete.';
}

async function scheduleMessage(userId: string) {
    if (process.env.ALERT_SCHEDULE_ENABLED !== 'true') return 'Scheduled alert checks are disabled.';
    const minutes = pollMinutes(process.env.ALERT_POLL_MINUTES);
    if (!minutes) return 'Scheduled alert checks are disabled due to an invalid interval.';
    const blocker = scheduleBlocker(process.env);
    if (blocker) return 'Alert checks are paused pending ' + blocker + '.';
    const now = Math.floor(Date.now() / 1000);
    const { status, sessions } = readCalendar(process.env.ALERT_SESSION_WINDOWS, now);
    switch (status) {
        case 'missing-calendar': return 'Alert checks paused. No trading calendar is configured.';
        case 'invalid-calendar': return 'Alert checks paused. The trading calendar is invalid.';
        case 'expired-calendar': return 'Alert checks paused. The trading calendar has expired.';
    }
    const symbols = await ownerAlertSymbols(userId).catch(() => null);
    if (!symbols) return 'Unable to check trading session coverage.';
    if (!symbols.length) return 'No active rules. Configured polling interval is ' + minutes + ' minutes.';
    const coverage = symbols.map(symbol => coverageAt(sessions.get(symbol), now));
    const gaps = symbols.filter((_, i) => ['missing', 'expired'].includes(coverage[i].state));
    return [
        coverage.some(row => row.state === 'active') ?
            'Polling is configured every ' + minutes + ' minutes during covered sessions. Provider limits can delay checks.' :
            'No covered session is open for your active rules.',
        gaps.length ? 'Missing or expired coverage for ' + gaps.join(', ') + '.' : '',
        coverage.some(row => row.lastSession) ? 'Some rules have no further session scheduled after today.' : '',
    ].filter(Boolean).join(' ');
}

export async function loadNotificationSettings() {
    const session = await getSession();
    if (!session) return null;

    return {
        initial: session.notifications,
        canCheckMail: Boolean(deliveryCheckId(session.user.email)),
        emailPaused: Boolean(scheduleBlocker(process.env)),
        digestPaused: process.env.DAILY_DIGEST_ENABLED === 'false',
        history: await alertHistory(session.user.id).catch(() => null),
        schedule: await scheduleMessage(session.user.id),
        earnings: earningsMessage(),
    };
}

export type NotificationSettings = NonNullable<Awaited<ReturnType<typeof loadNotificationSettings>>>;
