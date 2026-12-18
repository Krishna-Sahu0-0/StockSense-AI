import 'server-only';
import { safeError } from '@/lib/safe-error';
import { requireOwner, validSymbol } from '@/lib/access';
import { Watchlist } from '@/database/models/watchlist.model';
import { finnhub, isRecord } from '@/lib/finnhub';
import { formatMarketCapValue } from '@/lib/utils';

const knownCurrencies = new Set(Intl.supportedValuesOf('currency'));

export function parseQuote(value: unknown): Pick<StockWithData, 'quoteStatus' | 'quotedAt' | 'currentPrice' | 'changePercent'> {
  const now = Date.now() / 1000;
  if (!isRecord(value) || typeof value.c !== 'number' || !Number.isFinite(value.c) || value.c <= 0 ||
      typeof value.t !== 'number' || !Number.isSafeInteger(value.t) || value.t <= 0 || value.t > now + 60) {
    return { quoteStatus: 'unavailable' };
  }
  return {
    quoteStatus: now - value.t > 15 * 60 ? 'stale' : 'available',
    quotedAt: value.t,
    currentPrice: value.c,
    changePercent: typeof value.dp === 'number' && Number.isFinite(value.dp) ? value.dp : undefined,
  };
}

export async function isSymbolInWatchlist(symbol: string) {
  const userId = await requireOwner('read');
  if (!validSymbol(symbol)) throw safeError('watchlist.contains', 'INVALID_INPUT');
  try {
    return Boolean(await Watchlist.exists({ userId, symbol: symbol.toUpperCase() }));
  } catch {
    throw safeError('watchlist.contains', 'REQUEST_FAILED');
  }
}

export async function getWatchlist(): Promise<StockWithData[] | null> {
  const userId = await requireOwner('read');
  try {
    const docs = await Watchlist.find({ userId }).lean();

    const unique = new Map(docs.map(doc => [doc.symbol.trim().toUpperCase(), doc] as const));
    const directory = unique.size ? await finnhub.symbols() : [];
    const currencies = new Map<string, string>();
    if (Array.isArray(directory)) {
      for (const row of directory) {
        if (isRecord(row) && typeof row.symbol === 'string' && typeof row.currency === 'string' &&
            knownCurrencies.has(row.currency)) {
          currencies.set(row.symbol, row.currency);
        }
      }
    }

    return await Promise.all(Array.from(unique, async ([symbol, doc]) => {
      const [quote, profile, data] = await Promise.all([
        finnhub.quote(symbol), finnhub.profile(symbol), finnhub.metrics(symbol),
      ]);
      const currency = currencies.get(symbol);
      const metric = isRecord(data) && (data.symbol === undefined || data.symbol === symbol) &&
        (data.metricType === undefined || data.metricType === 'all') &&
        isRecord(data.metric) ? data.metric : {};
      const pe = metric.peTTM;
      // Profile 2 reports in millions. Only label caps where the USD currencies agree.
      const cap = isRecord(profile) && profile.ticker === symbol && profile.currency === 'USD' &&
        (profile.marketCapCurrency === undefined || profile.marketCapCurrency === 'USD') &&
        currency === 'USD' ? profile.marketCapitalization : undefined;
      return {
        symbol, company: doc.company, addedAt: doc.addedAt, currency,
        ...parseQuote(quote),
        marketCap: typeof cap === 'number' && cap > 0 && Number.isFinite(cap * 1e6)
          ? formatMarketCapValue(cap * 1e6) : undefined,
        peRatio: typeof pe === 'number' && Number.isFinite(pe) && pe > 0 ? pe.toFixed(2) : undefined,
      };
    }));
  } catch {
    safeError('watchlist.list', 'REQUEST_FAILED');
    return null;
  }
}
