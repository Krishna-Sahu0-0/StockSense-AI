import 'server-only';
import { validSymbol } from '@/lib/access';
import { getDateRange } from '@/lib/utils';

const ttl = {
  'calendar/earnings': 300, 'stock/recommendation': 3600, 'stock/filings': 3600,
  quote: 60, 'stock/profile2': 3600, 'stock/metric': 3600, 'stock/symbol': 86400,
  news: 300, 'company-news': 300, search: 1800,
};
type Endpoint = keyof typeof ttl;
type CacheEntry = { expires: number; value: unknown };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<unknown>>();
const attempts: number[] = [];
const waiting: Array<() => void> = [];
let active = 0;
let blockedUntil = 0;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// All endpoints and retries share the same per-process budget.
async function download(url: string, token: string): Promise<unknown> {
  const deadline = Date.now() + 8000;
  if (active < 4) active++;
  else if (waiting.length >= 60) return;
  else await new Promise<void>(resolve => waiting.push(resolve));

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 200));
      const now = Date.now();
      while (attempts.length && attempts[0] <= now - 60000) attempts.shift();
      if (now >= deadline || now < blockedUntil || attempts.length >= 55 ||
          attempts.filter(time => time > now - 1000).length >= 25) return;
      attempts.push(now);
      try {
        const response = await fetch(url, {
          headers: { 'X-Finnhub-Token': token },
          redirect: 'error', cache: 'no-store',
          signal: AbortSignal.timeout(Math.min(3500, deadline - now)),
        });
        if (!response.ok) {
          if (response.status === 429) {
            const retry = response.headers?.get('retry-after');
            const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 :
              retry ? Date.parse(retry) - Date.now() : 60000;
            blockedUntil = Math.max(blockedUntil, Date.now() + (delay > 0 ? delay : 60000));
          }
          if ([408, 500, 502, 503, 504].includes(response.status)) continue;
          return;
        }
        const data: unknown = await response.json();
        if (isRecord(data) && 'error' in data) return;
        return data;
      } catch (error) {
        if (!isRecord(error) || typeof error.name !== 'string' ||
            !['AbortError', 'TimeoutError', 'TypeError'].includes(error.name)) return;
        // Network failures and timeouts get one retry. Never propagate provider errors.
      }
    }
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

async function request(endpoint: Endpoint, params: Record<string, string>) {
  const token = process.env.FINNHUB_API_KEY;
  if (!token || (params.symbol !== undefined && !validSymbol(params.symbol))) return;
  const url = 'https://finnhub.io/api/v1/' + endpoint + '?' + new URLSearchParams(params);
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return hit.value;
  const current = pending.get(url);
  if (current) return current;

  const task = download(url, token).then(data => {
    if (data != null) {
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(url, { value: data, expires: Date.now() + ttl[endpoint] * 1000 });
    }
    return data;
  }).finally(() => pending.delete(url));
  pending.set(url, task);
  return task;
}

export const finnhub = {
  earnings: (from: string, to: string, symbol?: string) => process.env.FINNHUB_EARNINGS === 'true'
    ? request('calendar/earnings', { from, to, ...(symbol ? { symbol } : {}) }) : undefined,
  recommendations: (symbol: string) => process.env.FINNHUB_ANALYSTS === 'true'
    ? request('stock/recommendation', { symbol }) : undefined,
  filings: (symbol: string) => process.env.FINNHUB_FILINGS === 'true'
    ? request('stock/filings', { symbol }) : undefined,
  search: (q: string) => request('search', { q }),
  profile: (symbol: string) => request('stock/profile2', { symbol }),
  quote: (symbol: string) => request('quote', { symbol }),
  metrics: (symbol: string) => request('stock/metric', { symbol, metric: 'all' }),
  symbols: () => request('stock/symbol', { exchange: 'US' }),
  news: (symbol?: string) => symbol
    ? request('company-news', { symbol, ...getDateRange(5) })
    : request('news', { category: 'general' }),
};
