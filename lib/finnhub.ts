import 'server-only';
import { validSymbol } from '@/lib/access';
import { getDateRange } from '@/lib/utils';
import { safeError } from '@/lib/safe-error';
import { fetchFinnhub, ttl, type Endpoint, type FinnhubResult } from '@/lib/finnhub-transport';
export { isRecord, type FinnhubResult } from '@/lib/finnhub-transport';

type CacheEntry = { expires: number; value: FinnhubResult };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<FinnhubResult>>();
const attempts: number[] = [];
const waiting: Array<() => void> = [];
let active = 0;
let blockedUntil = 0;
const nextWarning = new Map<string, number>();

// Bounded by the fixed endpoint and status sets. Missing credentials affect every endpoint.
function warnOnce(operation: string, code: string) {
  const key = operation + ':' + code;
  if (Date.now() < (nextWarning.get(key) ?? 0)) return;
  nextWarning.set(key, Date.now() + 60000);
  safeError(operation, code);
}

// All endpoints and retries share the same per-process budget.
async function download(endpoint: Endpoint, params: Record<string, string>, token: string): Promise<FinnhubResult> {
  const deadline = Date.now() + 8000;
  if (active < 4) active++;
  else if (waiting.length >= 60) return { status: 'local_throttle' };
  else await new Promise<void>(resolve => waiting.push(resolve));

  try {
    let result: FinnhubResult = { status: 'local_throttle' };
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 200));
      const now = Date.now();
      while (attempts.length && attempts[0] <= now - 60000) attempts.shift();
      if (now >= deadline) return { status: 'timeout' };
      if (now < blockedUntil || attempts.length >= 55 ||
          attempts.filter(time => time > now - 1000).length >= 25) return result;
      attempts.push(now);
      result = await fetchFinnhub(endpoint, params, token, AbortSignal.timeout(Math.min(3500, deadline - now)),
        fetch, delay => { blockedUntil = Math.max(blockedUntil, Date.now() + delay); });
      if (!['timeout', 'http_5xx', 'network_error'].includes(result.status)) break;
    }
    return result;
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

async function request(endpoint: Endpoint, params: Record<string, string>): Promise<FinnhubResult> {
  if ('symbol' in params && !validSymbol(params.symbol)) return { status: 'invalid_symbol' };
  const token = process.env.FINNHUB_API_KEY?.trim();
  if (!token) {
    warnOnce('finnhub.config', 'MISSING_FINNHUB_API_KEY');
    return { status: 'missing_config' };
  }
  const key = endpoint + '?' + new URLSearchParams(params);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const current = pending.get(key);
  if (current) return current;

  const task = download(endpoint, params, token).then(result => {
    if (result.status === 'ok') {
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { value: result, expires: Date.now() + ttl[endpoint] * 1000 });
    } else if (result.status !== 'empty') {
      warnOnce('finnhub.' + endpoint, result.status.toUpperCase());
    }
    return result;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

// Both interfaces use the same fixed endpoints, cache, feature gates and limits.
function endpoints<T, D>(call: (endpoint: Endpoint, params: Record<string, string>) => T, disabled: D) {
  return {
    earnings: (from: string, to: string, symbol?: string) => process.env.FINNHUB_EARNINGS === 'true'
      ? call('calendar/earnings', symbol === undefined ? { from, to } : { from, to, symbol }) : disabled,
    recommendations: (symbol: string) => process.env.FINNHUB_ANALYSTS === 'true'
      ? call('stock/recommendation', { symbol }) : disabled,
    filings: (symbol: string) => process.env.FINNHUB_FILINGS === 'true'
      ? call('stock/filings', { symbol }) : disabled,
    search: (q: string) => call('search', { q }),
    profile: (symbol: string) => call('stock/profile2', { symbol }),
    quote: (symbol: string) => call('quote', { symbol }),
    metrics: (symbol: string) => call('stock/metric', { symbol, metric: 'all' }),
    symbols: () => call('stock/symbol', { exchange: 'US' }),
    news: (symbol?: string) => symbol === undefined
      ? call('news', { category: 'general' })
      : call('company-news', { symbol, ...getDateRange(5) }),
  };
}

export const finnhubResults = endpoints(request, Promise.resolve<FinnhubResult>({ status: 'disabled' }));
export const finnhub = endpoints(async (endpoint, params) => {
  const result = await request(endpoint, params);
  return 'data' in result ? result.data : undefined;
}, undefined);
