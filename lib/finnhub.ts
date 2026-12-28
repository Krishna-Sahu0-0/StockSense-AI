import 'server-only';
import { validSymbol } from '@/lib/access';
import { getDateRange } from '@/lib/utils';
import { safeError } from '@/lib/safe-error';
import { fetchFinnhub, ttl, type Endpoint, type FinnhubResult } from '@/lib/finnhub-transport';
export { isRecord, type FinnhubResult } from '@/lib/finnhub-transport';

const directoryCooldownMs = 60_000;
const directoryRetentionMs = 7 * 86_400_000;

type CacheEntry = { expires: number; value: FinnhubResult };
type Job = {
  priority: boolean;
  expires: number;
  run: () => Promise<FinnhubResult>;
  finish: (result: FinnhubResult) => void;
};

// Different route bundles can load this module separately in the same Node process.
// Only provider data and request accounting belong here. Never store sessions or saved flags.
function marketState() {
  return {
    cache: new Map<string, CacheEntry>(), pending: new Map<string, Promise<FinnhubResult>>(),
    attempts: [] as number[], waiting: [] as Job[], nextWarning: new Map<string, number>(),
    directory: undefined as { value?: FinnhubResult; failure?: FinnhubResult; retryAt: number } | undefined,
    active: 0, blockedUntil: 0, wake: undefined as ReturnType<typeof setTimeout> | undefined,
  };
}
const runtime = globalThis as typeof globalThis & { stockSenseMarket?: ReturnType<typeof marketState> };
const state = runtime.stockSenseMarket ??= marketState();
const { cache, pending, attempts, waiting, nextWarning } = state;

// Bounded by the fixed endpoint and status sets. Missing credentials affect every endpoint.
function warnOnce(operation: string, code: string) {
  const key = operation + ':' + code;
  if (Date.now() < (nextWarning.get(key) ?? 0)) return;
  nextWarning.set(key, Date.now() + 60000);
  safeError(operation, code);
}

// One timer covers both capacity recovery and expiry, including when every slot is busy.
function drain() {
  clearTimeout(state.wake);
  const now = Date.now();
  while (attempts.length && attempts[0] <= now - 60000) attempts.shift();
  for (const job of waiting.slice()) {
    if (now >= job.expires || now < state.blockedUntil) {
      waiting.splice(waiting.indexOf(job), 1);
      // Queue expiry is local throttling. Only a transport timeout may retry.
      job.finish({ status: 'local_throttle' });
    }
  }
  while (waiting.length && state.active < 4) {
    const next = Math.max((attempts.at(-25) ?? -Infinity) + 1000, (attempts.at(-55) ?? -Infinity) + 60000);
    if (next > now) {
      // Don't hold callers for a minute window that cannot open within their wait budget.
      if (waiting.every(job => job.expires <= next)) {
        for (const job of waiting.splice(0)) job.finish({ status: 'local_throttle' });
        return;
      }
      state.wake = setTimeout(drain, Math.min(next, ...waiting.map(job => job.expires)) - now);
      return;
    }
    const job = waiting.shift()!;
    attempts.push(now);
    state.active++;
    job.run().then(job.finish, () => job.finish({ status: 'network_error' })).finally(() => {
      state.active--;
      drain();
    });
  }
  if (waiting.length) state.wake = setTimeout(drain, Math.min(...waiting.map(job => job.expires)) - now);
}

function attempt(endpoint: Endpoint, params: Record<string, string>, token: string, deadline: number) {
  return new Promise<FinnhubResult>(finish => {
    const now = Date.now();
    if (now >= deadline) return finish({ status: 'timeout' });
    const priority = endpoint === 'quote' || endpoint === 'search';
    if (now < state.blockedUntil || waiting.length >= (priority ? 60 : 56)) {
      return finish({ status: 'local_throttle' });
    }
    waiting.push({
      priority, finish, // A cold dashboard queues 16 profile/quote reads behind four slots.
      // Reserve a full transport attempt even for the last wave.
      expires: Math.min(now + 4500, deadline),
      run: async () => fetchFinnhub(endpoint, params, token,
        AbortSignal.timeout(Math.min(3500, deadline - Date.now())), fetch,
        delay => { state.blockedUntil = Math.max(state.blockedUntil, Date.now() + delay); }),
    });
    // Stable order within each class. Leave four queue positions for quotes and typed searches.
    if (priority) waiting.sort((a, b) => Number(b.priority) - Number(a.priority));
    drain();
  });
}

async function download(endpoint: Endpoint, params: Record<string, string>, token: string): Promise<FinnhubResult> {
  const deadline = Date.now() + 8000;
  const result = await attempt(endpoint, params, token, deadline);
  if (endpoint === 'stock/symbol' || !['timeout', 'http_5xx', 'network_error'].includes(result.status) || Date.now() + 200 >= deadline) return result;
  await new Promise(resolve => setTimeout(resolve, 200));
  return attempt(endpoint, params, token, deadline);
}

async function request(endpoint: Endpoint, params: Record<string, string>): Promise<FinnhubResult> {
  if ('symbol' in params && !validSymbol(params.symbol)) return { status: 'invalid_symbol' };
  const token = process.env.FINNHUB_API_KEY?.trim();
  if (!token) {
    warnOnce('finnhub.config', 'MISSING_FINNHUB_API_KEY');
    return { status: 'missing_config' };
  }
  const key = endpoint + '?' + new URLSearchParams(params);
  const directory = endpoint === 'stock/symbol';
  const previous = directory ? state.directory?.value : undefined;
  const previousAt = previous && 'data' in previous ? previous.fetchedAt ?? 0 : 0;
  function staleDirectory(): FinnhubResult | undefined {
    if (previous && 'data' in previous && Date.now() - previousAt < directoryRetentionMs) {
      return { ...previous, stale: true };
    }
  }
  if (directory && previous && Date.now() - previousAt < ttl['stock/symbol'] * 1000) return previous;
  const failed = directory ? state.directory : undefined;
  if (failed?.failure && failed.retryAt > Date.now()) return staleDirectory() ?? failed.failure;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const current = pending.get(key);
  if (current) return current;

  const task = download(endpoint, params, token).then(result => {
    if ('data' in result) result.fetchedAt = Date.now();
    if (directory) {
      if (result.status === 'ok') {
        state.directory = { value: result, retryAt: 0 };
        return result;
      }
      const stale = staleDirectory();
      state.directory = { value: stale ? previous : undefined, failure: result, retryAt: Date.now() + directoryCooldownMs };
      if (result.status !== 'empty') warnOnce('finnhub.' + endpoint, result.status.toUpperCase());
      return stale ?? result;
    }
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
