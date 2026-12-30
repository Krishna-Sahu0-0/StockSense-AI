// Read-only Render diagnostic. Never expose a public trigger or log response data.
import { fetchFinnhub } from '../lib/finnhub-transport.ts';

const symbols = ['NVDA', 'AAPL', 'JPM'];
export async function marketAccess(env, send, now = Date.now()) {
  const requested = Date.parse(env.MARKET_CHECK_AT);
  if (env.RENDER !== 'true' || env.RENDER_GIT_BRANCH !== 'main' || env.GITHUB_ACTIONS ||
      env.NODE_ENV === 'test' || !Number.isFinite(requested) || requested > now ||
      now - requested > 15 * 60_000) return;
  const token = env.FINNHUB_API_KEY?.trim();
  if (!token) return { status: 'missing_config' };
  const result = {};
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(now);
  const date = n => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
  const deadline = AbortSignal.timeout(15000);
  const request = (endpoint, params) => fetchFinnhub(endpoint, params, token,
    AbortSignal.any([deadline, AbortSignal.timeout(3500)]), send, () => {});
  const stop = status => deadline.aborted || ['http_401', 'http_429'].includes(status);
  for (const symbol of symbols) {
    const quote = await request('quote', { symbol });
    const age = quote.status === 'ok' ? Math.floor(now / 1000) - quote.data.t : null;
    result[symbol] = age === null ? quote.status : age < 0 ? 'future' : age > 900 ? 'older_than_15m' : 'within_15m';
    if (stop(quote.status)) return result;
  }

  // Test both paths independently. Empty, denied and unusable calendars are distinct.
  const window = { from: date(1), to: date(30) };
  const valid = row => row && /^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(row.symbol ?? '') &&
    typeof row.date === 'string' && row.date >= window.from && row.date <= window.to &&
    Number.isFinite(Date.parse(row.date)) && new Date(row.date).toISOString().slice(0, 10) === row.date &&
    Number.isInteger(row.year) && Math.abs(row.year - Number(row.date.slice(0, 4))) <= 1 &&
    [1, 2, 3, 4].includes(row.quarter);
  const all = await request('calendar/earnings', window);
  const events = all.status === 'ok' ? all.data.earningsCalendar.filter(valid) : [];
  result.calendar = all.status === 'ok' && !events.length ? 'unusable' : all.status;
  if (stop(all.status)) return result;
  const target = events.find(row => symbols.includes(row.symbol));
  const symbol = target?.symbol ?? symbols[0];
  const single = await request('calendar/earnings', { ...window, symbol });
  result.company = single.status;
  if (single.status === 'ok') {
    const matches = single.data.earningsCalendar.filter(row => valid(row) && row.symbol === symbol);
    result.company = !matches.length ? 'unusable' : !target ? 'ok' :
      matches.some(row => row.date === target.date && row.quarter === target.quarter && row.year === target.year)
        ? 'matched' : 'mismatch';
  }
  return result;
}

if (import.meta.main) {
  const checks = await marketAccess(process.env, fetch).catch(() => ({ status: 'unavailable' }));
  if (checks) console.info(JSON.stringify({ operation: 'market.access', checks }));
}
