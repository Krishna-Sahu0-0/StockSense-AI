import 'server-only';
import { safeError } from '@/lib/safe-error';
import { requireOwner, normalizeSymbol, validSymbol } from '@/lib/access';
import { Watchlist } from '@/database/models/watchlist.model';
import { finnhub, finnhubResults, isRecord } from '@/lib/finnhub';
import { formatMarketCapValue } from '@/lib/utils';

const knownCurrencies = new Set(Intl.supportedValuesOf('currency'));

export function directoryCurrencies(directory: unknown) {
  const currencies = new Map<string, string | undefined>();
  if (!Array.isArray(directory)) return currencies;
  for (const row of directory) {
    if (!isRecord(row) || 'error' in row || !validSymbol(row.symbol) || typeof row.currency !== 'string' ||
        !knownCurrencies.has(row.currency)) continue;
    const symbol = row.symbol.toUpperCase();
    const conflict = currencies.has(symbol) && currencies.get(symbol) !== row.currency;
    currencies.set(symbol, conflict ? undefined : row.currency);
  }
  return currencies;
}

// Explicit USD listings for the curated US quote groups and NVDA. Never infer
// price currency from an arbitrary symbol, exchange or filing currency.
const verifiedListings = new Map([
  ['AAPL', 'NASDAQ'], ['MSFT', 'NASDAQ'], ['META', 'NASDAQ'], ['AMZN', 'NASDAQ'],
  ['NVDA', 'NASDAQ'], ['GOOGL', 'NASDAQ'], ['INTC', 'NASDAQ'], ['ORCL', 'NYSE'],
  ['WFC', 'NYSE'], ['HSBC', 'NYSE'], ['C', 'NYSE'], ['MA', 'NYSE'], ['BABA', 'NYSE'], ['T', 'NYSE'],
  ['WMT', 'NASDAQ'], ['JPM', 'NYSE'], ['BAC', 'NYSE'], ['V', 'NYSE'],
]);
export function knownExchange(symbol: string) {
  return verifiedListings.get(symbol);
}

// Only for QUOTE_GROUPS, whose exact instruments are selected by the app.
// A conflict remains unknown. A directory entry always takes precedence.
export function groupCurrency(currencies: ReturnType<typeof directoryCurrencies>, symbol: string) {
  if (currencies.has(symbol)) return currencies.get(symbol);
  return verifiedListings.has(symbol) ? 'USD' : undefined;
}

const exchangeNames = new Map([
  ['NASDAQ', 'NASDAQ'], ['NASDAQ NMS - GLOBAL MARKET', 'NASDAQ'],
  ['NASDAQ GLOBAL SELECT MARKET', 'NASDAQ'], ['THE NASDAQ GLOBAL SELECT MARKET', 'NASDAQ'],
  ['NYSE', 'NYSE'], ['NEW YORK STOCK EXCHANGE', 'NYSE'], ['NEW YORK STOCK EXCHANGE, INC.', 'NYSE'],
]);

export function listingCurrency(currencies: ReturnType<typeof directoryCurrencies>, symbol: string, profile?: unknown) {
  // has() distinguishes a directory conflict from missing evidence.
  if (currencies.has(symbol)) return currencies.get(symbol);
  const listing = verifiedListings.get(symbol);
  if (listing && isRecord(profile) && profile.ticker === symbol && profile.currency === 'USD' &&
      typeof profile.exchange === 'string' && exchangeNames.get(profile.exchange.trim().toUpperCase()) === listing &&
      (profile.marketCapCurrency === undefined || profile.marketCapCurrency === 'USD')) return 'USD';
}

export async function readDirectoryCurrencies() {
  let cancel = () => {};
  try {
    // Rendering has a shorter budget than the transport. Allow the single
    // pending refresh to finish for subsequent requests without delaying quotes.
    const directory = await Promise.race([
      optionalData(() => finnhub.symbols()),
      new Promise<undefined>(resolve => {
        const timer = setTimeout(resolve, 650);
        cancel = () => clearTimeout(timer);
      }),
    ]);
    return directoryCurrencies(directory);
  } finally {
    cancel();
  }
}

export function marketCapUsd(profile: unknown, symbol: string, currency?: string) {
  if (currency !== 'USD' || !isRecord(profile) || profile.ticker !== symbol || profile.currency !== 'USD' ||
      (profile.marketCapCurrency !== undefined && profile.marketCapCurrency !== 'USD')) return;
  const millions = profile.marketCapitalization;
  if (typeof millions !== 'number' || !(millions > 0)) return;
  const usd = millions * 1e6;
  return Number.isFinite(usd) ? usd : undefined;
}

export function parseQuote(value: unknown): Pick<StockWithData, 'quoteStatus' | 'quotedAt' | 'currentPrice' | 'previousClose' | 'changePercent'> {
  const now = Math.floor(Date.now() / 1000);
  if (!isRecord(value) || typeof value.c !== 'number' || !Number.isFinite(value.c) || value.c <= 0 ||
      typeof value.t !== 'number' || !Number.isSafeInteger(value.t) || value.t <= 0 || value.t > now) {
    return { quoteStatus: 'unavailable' };
  }
  return {
    quoteStatus: now - value.t > 15 * 60 ? 'stale' : 'available',
    quotedAt: value.t,
    currentPrice: value.c,
    previousClose: typeof value.pc === 'number' && Number.isFinite(value.pc) && value.pc > 0 ? value.pc : undefined,
    changePercent: typeof value.dp === 'number' && Number.isFinite(value.dp) ? value.dp : undefined,
  };
}

function companyName(value: unknown) {
  if (typeof value !== 'string' || value.length > 120 || /[<>\r\n]/.test(value)) return;
  return value.trim() || undefined;
}

function profileName(profile: unknown, symbol: string) {
  if (isRecord(profile) && normalizeSymbol(profile.ticker) === symbol) return companyName(profile.name);
}

type Listing =
  | { ok: true; company: string }
  | { ok: false; code: 'UNVERIFIED_SYMBOL' | 'PROVIDER_UNAVAILABLE' | 'RATE_LIMITED' };

export async function verifyListing(symbol: string): Promise<Listing> {
  if (!validSymbol(symbol)) return { ok: false, code: 'UNVERIFIED_SYMBOL' };
  const profile = await finnhubResults.profile(symbol);
  const name = profile.status === 'ok' && profileName(profile.data, symbol);
  if (name) return { ok: true, company: name };

  const search = await finnhubResults.search(symbol);
  if (search.status === 'ok' && isRecord(search.data) && Array.isArray(search.data.result)) {
    for (const row of search.data.result) {
      if (!isRecord(row) || normalizeSymbol(row.symbol) !== symbol) continue;
      const description = companyName(row.description);
      if (description) return { ok: true, company: description };
    }
  }

  // The server's US directory also works from its existing unexpired cache.
  const directory = await finnhubResults.symbols();
  if (directory.status === 'ok' && Array.isArray(directory.data)) {
    for (const row of directory.data) {
      if (!isRecord(row) || 'error' in row || normalizeSymbol(row.symbol) !== symbol ||
          typeof row.currency !== 'string' || !knownCurrencies.has(row.currency)) continue;
      return { ok: true, company: companyName(row.description) ?? symbol };
    }
  }
  const sources = [profile, search, directory];
  if (sources.some(source => source.status === 'local_throttle' || source.status === 'http_429')) {
    return { ok: false, code: 'RATE_LIMITED' };
  }
  const failed = sources.some(source => source.status !== 'ok' && source.status !== 'empty');
  return { ok: false, code: failed ? 'PROVIDER_UNAVAILABLE' : 'UNVERIFIED_SYMBOL' };
}

export async function resolveCompany(symbol: string) {
  const listing = await verifyListing(symbol);
  return listing.ok ? listing.company : undefined;
}

export async function isSymbolInWatchlist(symbol: string) {
  const userId = await requireOwner('read');
  if (!validSymbol(symbol)) throw safeError('watchlist.contains', 'INVALID_INPUT');
  try {
    return Boolean(await Watchlist.exists({ userId, symbol }));
  } catch {
    safeError('watchlist.contains', 'REQUEST_FAILED');
    return null;
  }
}

export async function optionalData(read: () => Promise<unknown>) {
  try {
    return await read();
  } catch {
    return undefined;
  }
}

export async function getWatchlist(): Promise<StockWithData[] | null> {
  const userId = await requireOwner('read');
  try {
    const docs = await Watchlist.find({ userId }).lean();

    const unique = new Map<string, typeof docs[number]>();
    for (const doc of docs) {
      const symbol = normalizeSymbol(doc.symbol);
      if (symbol) unique.set(symbol, doc);
    }
    if (!unique.size) return [];
    const directory = readDirectoryCurrencies();

    return await Promise.all(Array.from(unique, async ([symbol, doc]) => {
      const [quote, profile, data, currencies] = await Promise.all([
        optionalData(() => finnhub.quote(symbol)),
        optionalData(() => finnhub.profile(symbol)),
        optionalData(() => finnhub.metrics(symbol)),
        directory,
      ]);
      const currency = listingCurrency(currencies, symbol, profile);
      const metric = isRecord(data) && (data.symbol === undefined || data.symbol === symbol) &&
        (data.metricType === undefined || data.metricType === 'all') &&
        isRecord(data.metric) ? data.metric : {};
      const pe = metric.peTTM;
      const cap = marketCapUsd(profile, symbol, currency);
      return {
        symbol, company: profileName(profile, symbol) ?? doc.company, addedAt: doc.addedAt, currency,
        ...parseQuote(quote),
        marketCap: cap === undefined ? undefined : formatMarketCapValue(cap),
        peRatio: typeof pe === 'number' && Number.isFinite(pe) && pe > 0 ? pe.toFixed(2) : undefined,
      };
    }));
  } catch {
    safeError('watchlist.list', 'REQUEST_FAILED');
    return null;
  }
}
