'use server';

import { safeError } from '@/lib/safe-error';
import { requireOwner, normalizeSymbol } from '@/lib/access';
import { POPULAR_STOCK_SYMBOLS } from '@/lib/constants';
import { finnhub, isRecord } from '@/lib/finnhub';
import { Watchlist } from '@/database/models/watchlist.model';

export async function searchStocks(query = ''): Promise<StockWithWatchlistStatus[] | null> {
  const userId = await requireOwner('search');
  if (typeof query !== 'string' || query.length > 64 || !/^[\p{L}\p{N} .&'-]*$/u.test(query)) {
    throw safeError('finnhub.search', 'INVALID_INPUT');
  }

  const trimmed = query.trim();
  let results: unknown[];
  if (trimmed) {
    const data = await finnhub.search(trimmed);
    if (!isRecord(data) || !Array.isArray(data.result)) return null;
    results = data.result;
  } else {
    // Share the dashboard directory, never the owner's saved flags.
    const directory = await finnhub.symbols();
    if (!Array.isArray(directory)) return null;
    const popular = Array.from(new Set(POPULAR_STOCK_SYMBOLS)).slice(0, 10);
    const matches = new Map<string, unknown>();
    for (const row of directory) {
      const symbol = isRecord(row) && normalizeSymbol(row.symbol);
      if (symbol && popular.includes(symbol)) matches.set(symbol, row);
      if (matches.size === popular.length) break;
    }
    results = popular.map(symbol => matches.get(symbol));
    if (!matches.size) return null;
  }

  const unique = new Map<string, Stock>();
  for (const row of results) {
    if (!isRecord(row)) continue;
    const symbol = normalizeSymbol(row.symbol);
    if (!symbol || unique.has(symbol)) continue;
    unique.set(symbol, {
      symbol,
      name: typeof row.description === 'string' && row.description.trim() || symbol,
      exchange: typeof row.exchange === 'string' && row.exchange.trim() || 'Unavailable',
      type: typeof row.type === 'string' && row.type.trim() || 'Stock',
    });
  }

  // Keep an exact ticker selectable even when the provider ranks it below related listings.
  const exact = unique.get(trimmed.toUpperCase());
  if (exact) unique.delete(exact.symbol);
  const stocks = (exact ? [exact, ...unique.values()] : Array.from(unique.values())).slice(0, 15);
  if (!stocks.length) return [];
  try {
    const rows = await Watchlist.find({ userId, symbol: { $in: stocks.map(stock => stock.symbol) } }, { symbol: 1 }).lean();
    const saved = new Set(rows.map(row => row.symbol));
    return stocks.map(stock => ({ ...stock, isInWatchlist: saved.has(stock.symbol) }));
  } catch {
    throw safeError('watchlist.search', 'REQUEST_FAILED');
  }
}
