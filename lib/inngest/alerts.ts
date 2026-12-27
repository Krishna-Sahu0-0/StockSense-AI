import 'server-only';
import { scheduleBlocker } from '@/lib/schedule-readiness';
import { inngest } from '@/lib/inngest/client';
import { activeRules, activeSymbols, dispatchAlert, dueAlerts, reserveAlert, type Observation } from '@/lib/inngest/alert-delivery';
import { currentSession, openSymbols, pollMinutes, readCalendar } from '@/lib/alert-polling';
import { finnhub } from '@/lib/finnhub';
import { parseQuote } from '@/lib/watchlist';
import { safeError } from '@/lib/safe-error';

const seconds = () => Math.floor(Date.now() / 1000);
const minutes = pollMinutes(process.env.ALERT_POLL_MINUTES);
const enabled = () => minutes !== null && process.env.ALERT_SCHEDULE_ENABLED === 'true' && !scheduleBlocker(process.env);
const interval = (minutes ?? 15) * 60;
function workerFailure(): never {
    throw safeError('alerts.workflow', 'WORKER_FAILED');
}
const schedule = inngest.createFunction({ id: 'schedule-market-alerts' },
    { cron: '*/' + interval / 60 + ' * * * *' }, async ({ event, step }) => {
        if (!enabled()) return;
        const slot = Math.floor((event.ts ?? Date.now()) / 1000 / interval);
        await step.sendEvent('poll', { id: 'market-poll-' + slot, name: 'app/alerts.poll', data: { slot } });
    });

const poll = inngest.createFunction({ id: 'poll-market-alerts', concurrency: 1, idempotency: 'event.data.slot' },
    { event: 'app/alerts.poll' }, async ({ event, step }) => {
        if (!enabled()) return;
        const due = await step.run('recover', () => dueAlerts(seconds()).catch(workerFailure));
        if (due.length) await step.sendEvent('recover-deliveries', due.map(key => ({ name: 'app/alerts.deliver', data: { key } })));
        const plan = await step.run('open-symbols', async () => {
            const now = seconds();
            const { status, sessions } = readCalendar(process.env.ALERT_SESSION_WINDOWS, now);
            if (status !== 'active') return { status, windows: [] };
            const active = await activeSymbols().catch(workerFailure);
            const windows = openSymbols(active, now, sessions, interval / 60);
            return { status: !active.length ? 'no-active-rules' : windows.length ? 'polled' : 'no-covered-session', windows };
        });
        const counts = { stale: 0, unavailable: 0, elapsed: 0, evaluations: 0 };
        for (const { symbol, session } of plan.windows) {
            const batch = await step.run('quote-' + symbol, async () => {
                const now = seconds();
                if (Math.floor(now / interval) !== event.data.slot || now >= session.closesAt) return 'elapsed' as const;
                const { currentPrice, quotedAt, previousClose, quoteStatus } = parseQuote(await finnhub.quote(symbol));
                // Queuing and retries can carry the observation into another slot or session.
                const received = seconds();
                if (Math.floor(received / interval) !== event.data.slot || received >= session.closesAt) return 'elapsed' as const;
                if (quoteStatus === 'stale' || (quotedAt && quotedAt < session.opensAt)) return 'stale' as const;
                if (quoteStatus !== 'available' || !currentPrice || !quotedAt || quotedAt > received) return 'unavailable' as const;
                return { observation: { symbol, session, quote: { price: currentPrice, quotedAt, previousClose } },
                    rules: await activeRules(symbol).catch(workerFailure) };
            });
            if (typeof batch === 'string') { counts[batch]++; continue; }
            counts.evaluations += batch.rules.length;
            for (let i = 0; i < batch.rules.length; i += 100) {
                await step.sendEvent('evaluate-' + symbol + '-' + i, batch.rules.slice(i, i + 100).map(rule => ({
                    name: 'app/alerts.evaluate', data: { ...rule, observation: batch.observation },
                })));
            }
        }
        return { status: plan.status, recovered: due.length, ...counts };
    });

const evaluate = inngest.createFunction({ id: 'evaluate-market-rule', concurrency: { limit: 1, key: 'event.data.id' } },
    { event: 'app/alerts.evaluate' }, async ({ event, step }) => {
        if (!enabled()) return;
        const { id, version, observation } = event.data;
        const result = await step.run('reserve', async () => {
            const now = seconds();
            const { status, sessions } = readCalendar(process.env.ALERT_SESSION_WINDOWS, now);
            if (status !== 'active') return { status, key: null };
            const session = currentSession(sessions.get(observation?.symbol), now);
            if (!session || session.opensAt !== observation.session?.opensAt || session.closesAt !== observation.session?.closesAt) {
                return { status: 'session-mismatch', key: null };
            }
            return reserveAlert(id, version, observation as Observation, now).catch(workerFailure);
        });
        if (result.key) await step.sendEvent('dispatch', { name: 'app/alerts.deliver', data: { key: result.key } });
        return result.status;
    });

const deliver = inngest.createFunction({ id: 'deliver-market-alert', concurrency: 4 },
    { event: 'app/alerts.deliver' }, async ({ event, step }) => {
        if (enabled()) return step.run('send', () => dispatchAlert(event.data.key, seconds()).catch(workerFailure));
    });

export const alertWorkflows = enabled() ? [schedule, poll, evaluate, deliver] : [];
