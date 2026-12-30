// Shared by the server-only client and the staging CLI. No environment access here.
export const ttl = {
  'calendar/earnings': 300, 'stock/recommendation': 3600, 'stock/filings': 3600,
  quote: 60, 'stock/profile2': 3600, 'stock/metric': 3600, 'stock/symbol': 86400,
  news: 300, 'company-news': 300, search: 1800,
} as const;
export type Endpoint = keyof typeof ttl;
export type FinnhubResult =
  | { status: 'ok' | 'empty'; data: unknown; fetchedAt?: number; stale?: boolean }
  | { status: 'malformed'; rejectedRecords?: number }
  | { status: 'missing_config' | 'invalid_symbol' | 'disabled' | 'local_throttle' |
      'http_401' | 'http_403' | 'http_429' | 'http_5xx' | 'http_error' |
      'timeout' | 'network_error' | 'provider_error' };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text = (value: unknown) => typeof value === 'string' && Boolean(value.trim());

function classify(endpoint: Endpoint, symbol: string, data: unknown): FinnhubResult {
  const malformed = { status: 'malformed' } as const;
  const empty = { status: 'empty', data } as const;
  const ok = { status: 'ok', data } as const;
  if (isRecord(data) && 'error' in data) return { status: 'provider_error' };
  if (endpoint === 'quote') {
    if (!isRecord(data)) return malformed;
    if (!Object.keys(data).length || (data.c === 0 && data.t === 0)) return empty;
    return typeof data.c === 'number' && Number.isFinite(data.c) && data.c > 0 &&
      typeof data.t === 'number' && Number.isSafeInteger(data.t) && data.t > 0 &&
      data.t <= Math.floor(Date.now() / 1000) ? ok : malformed;
  }
  if (endpoint === 'stock/profile2') {
    if (!isRecord(data)) return malformed;
    if (!Object.keys(data).length) return empty;
    return typeof data.ticker === 'string' && data.ticker.toUpperCase() === symbol.toUpperCase() &&
      (text(data.name) || text(data.finnhubIndustry) || typeof data.marketCapitalization === 'number') ? ok : malformed;
  }
  if (endpoint === 'stock/metric') {
    if (!isRecord(data) || !isRecord(data.metric) || (data.symbol !== undefined && data.symbol !== symbol) ||
        (data.metricType !== undefined && data.metricType !== 'all')) return malformed;
    return Object.keys(data.metric).length ? ok : empty;
  }

  let rows = data;
  if (endpoint === 'search' || endpoint === 'calendar/earnings') {
    if (!isRecord(data)) return malformed;
    rows = endpoint === 'search' ? data.result : data.earningsCalendar;
  }
  if (!Array.isArray(rows)) return malformed;
  if (!rows.length) return empty;
  // Leave mixed feeds intact so consumers can report partial coverage.
  const usable = rows.some(row => {
    if (!isRecord(row) || 'error' in row) return false;
    switch (endpoint) {
      case 'news': case 'company-news':
        return text(row.headline) && text(row.summary) && text(row.url) && Number.isSafeInteger(row.datetime);
      case 'calendar/earnings': return text(row.symbol) && text(row.date);
      case 'stock/recommendation': return row.symbol === symbol && text(row.period);
      case 'stock/filings': return text(row.form) && text(row.filedDate);
      case 'stock/symbol': return text(row.symbol) && text(row.currency);
      case 'search': return text(row.symbol);
    }
  });
  if (!usable && (endpoint === 'news' || endpoint === 'company-news')) {
    return { ...malformed, rejectedRecords: rows.length };
  }
  return usable ? ok : malformed;
}

// The directory is the only bulk payload. Bound decoded response bytes before JSON parsing.
const directoryBytes = 8 * 1024 * 1024;
type DirectoryTiming = { readMs: number; parseMs?: number };

async function readDirectory(response: Response, signal: AbortSignal, measure?: (timing: DirectoryTiming) => void) {
  const started = Date.now();
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > directoryBytes) {
        void reader.cancel().catch(() => {});
        measure?.({ readMs: Date.now() - started });
        return;
      }
      try { chunks.push(decoder.decode(value, { stream: true })); } catch {
        void reader.cancel().catch(() => {});
        measure?.({ readMs: Date.now() - started });
        return;
      }
    }
    signal.throwIfAborted();
    const parsing = Date.now();
    try {
      chunks.push(decoder.decode());
      return JSON.parse(chunks.join('')) as unknown;
    } catch {
      return undefined;
    } finally {
      measure?.({ readMs: parsing - started, parseMs: Date.now() - parsing });
    }
  } catch (error) {
    measure?.({ readMs: Date.now() - started });
    throw error;
  } finally {
    reader.releaseLock();
  }
}

// One attempt. Never forward response text, request details or caught exceptions.
export async function fetchFinnhub(endpoint: Endpoint, params: Record<string, string>, token: string,
  signal: AbortSignal, send: typeof fetch, throttle: (delay: number) => void,
  measureDirectory?: (timing: DirectoryTiming) => void): Promise<FinnhubResult> {
  if (!Object.hasOwn(ttl, endpoint)) return { status: 'malformed' };
  if (!token.trim()) return { status: 'missing_config' };
  try {
    const response = await send('https://finnhub.io/api/v1/' + endpoint + '?' + new URLSearchParams(params), {
      headers: { 'X-Finnhub-Token': token.trim() },
      redirect: 'error', cache: 'no-store', signal,
    });
    if (!response.ok) {
      const status = response.status;
      if (status === 429) {
        const retry = response.headers?.get('retry-after');
        const delay = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 :
          retry ? Date.parse(retry) - Date.now() : 60000;
        throttle(Number.isFinite(delay) && delay > 0 ? delay : 60000);
        return { status: 'http_429' };
      }
      if (status === 401) return { status: 'http_401' };
      if (status === 403) return { status: 'http_403' };
      if (status === 408) return { status: 'timeout' };
      return { status: status >= 500 && status < 600 ? 'http_5xx' : 'http_error' };
    }
    if (endpoint === 'stock/symbol') {
      return classify(endpoint, params.symbol, await readDirectory(response, signal, measureDirectory));
    }
    try {
      return classify(endpoint, params.symbol, await response.json());
    } catch (error) {
      if (isRecord(error) && (error.name === 'TimeoutError' || error.name === 'AbortError')) throw error;
      return { status: 'malformed' };
    }
  } catch (error) {
    const name = isRecord(error) ? error.name : undefined;
    if (signal.aborted || name === 'TimeoutError' || name === 'AbortError') return { status: 'timeout' };
    return { status: 'network_error' };
  }
}
