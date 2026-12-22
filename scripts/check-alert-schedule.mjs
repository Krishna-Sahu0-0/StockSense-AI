import { currentSession, pollMinutes, readCalendar } from '../lib/alert-polling.ts';

// Only inspect the supplied environment. No dotenv, database, SDK or network.
const now = Math.floor(Date.now() / 1000);
const flag = process.env.ALERT_SCHEDULE_ENABLED ?? 'false';
const minutes = pollMinutes(process.env.ALERT_POLL_MINUTES);
const registration = !['true', 'false'].includes(flag) ? 'invalid-flag' :
    !minutes ? 'invalid-interval' : flag === 'true' ? 'enabled' : 'disabled';
const { status, sessions } = readCalendar(process.env.ALERT_SESSION_WINDOWS, now);
const expected = process.argv.slice(2);
const valid = expected.every(symbol => /^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(symbol));
const coverage = [...new Set([...sessions.keys(), ...(valid ? expected : [])])].sort().map(symbol => {
    const list = sessions.get(symbol) ?? [];
    const expiry = list.at(-1)?.closesAt;
    const next = list.find(row => row.opensAt > now);
    return {
        symbol, state: !expiry ? 'missing' : expiry <= now ? 'expired' :
            currentSession(list, now) ? 'active' : 'closed',
        remainingSessions: list.filter(row => row.closesAt > now).length,
        nextOpenUTC: next && new Date(next.opensAt * 1000).toISOString(),
        expiresUTC: expiry && new Date(expiry * 1000).toISOString(),
        expiresWithin7Days: Boolean(expiry && expiry > now && expiry <= now + 7 * 86400),
    };
});
console.log(JSON.stringify({ registration, minutes, calendar: status, validSymbols: valid, coverage }, null, 2));
if (registration !== 'enabled' || !valid || !coverage.length ||
    coverage.some(row => ['missing', 'expired'].includes(row.state))) process.exitCode = 1;
