'use server';

import { safeError } from '@/lib/safe-error';
import { requireOwner, validSymbol } from '@/lib/access';
import { POPULAR_STOCK_SYMBOLS } from '@/lib/constants';
import { finnhub, isRecord } from '@/lib/finnhub';

export async function searchStocks(query = ''): Promise<StockWithWatchlistStatus[] | null> {
  await requireOwner('search');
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
    results = await Promise.all(POPULAR_STOCK_SYMBOLS.slice(0, 10).map(async symbol => {
      const profile = await finnhub.profile(symbol);
      if (!isRecord(profile) || !profile.name) return;
      return { symbol, description: profile.name, exchange: profile.exchange, type: 'Common Stock' };
    }));
    if (results.every(row => !row)) return null;
  }

  return results.flatMap(row => {
    if (!isRecord(row) || !validSymbol(row.symbol)) return [];
    const symbol = row.symbol.toUpperCase();
    return [{
      symbol,
      name: typeof row.description === 'string' ? row.description : symbol,
      exchange: typeof row.exchange === 'string' ? row.exchange : 'Unavailable',
      type: typeof row.type === 'string' ? row.type : 'Stock',
      isInWatchlist: false,
    }];
  }).slice(0, 15);
}
