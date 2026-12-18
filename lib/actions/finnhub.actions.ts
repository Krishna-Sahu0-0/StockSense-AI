'use server';

import { safeError } from '@/lib/safe-error';
import { requireOwner } from '@/lib/access';
import { POPULAR_STOCK_SYMBOLS } from '@/lib/constants';
import { fetchJSON } from '@/lib/finnhub';

interface FinnhubStockProfile {
  name?: string;
  ticker?: string;
  exchange?: string;
}

export async function searchStocks(query = ''): Promise<StockWithWatchlistStatus[]> {
  await requireOwner('search');
  if (typeof query !== 'string' || query.length > 64 || !/^[\p{L}\p{N} .&'-]*$/u.test(query)) {
    throw safeError('finnhub.search', 'INVALID_INPUT');
  }

  try {
    const token = process.env.FINNHUB_API_KEY;
    if (!token) {
      // If no token, log and return empty to avoid throwing per requirements
      safeError('finnhub.search', 'CONFIG_MISSING');
      return [];
    }

    const trimmed = query.trim();

    type SearchResultWithExchange = FinnhubSearchResult & {
      exchange?: string;
    };

    let results: SearchResultWithExchange[] = [];

    if (!trimmed) {
      // Fetch top 10 popular symbols' profiles
      const top = POPULAR_STOCK_SYMBOLS.slice(0, 10);
      const profiles = await Promise.all(
        top.map(async (sym) => {
          try {
            const url = `/stock/profile2?symbol=${encodeURIComponent(sym)}`;
            // Revalidate every hour
            const profile = await fetchJSON<FinnhubStockProfile>(url, 3600);
            return { sym, profile };
          } catch {
            safeError('finnhub.profile', 'REQUEST_FAILED');
            return { sym, profile: null };
          }
        })
      );

      results = profiles
        .map(({ sym, profile }) => {
          const symbol = sym.toUpperCase();
          const name: string | undefined = profile?.name || profile?.ticker || undefined;
          const exchange: string | undefined = profile?.exchange || undefined;
          if (!name) return undefined;
          const r: SearchResultWithExchange = {
            symbol,
            description: name,
            displaySymbol: symbol,
            type: 'Common Stock',
          };
          r.exchange = exchange;
          return r;
        })
        .filter((x): x is SearchResultWithExchange => Boolean(x));
    } else {
      const url = `/search?q=${encodeURIComponent(trimmed)}`;
      const data = await fetchJSON<FinnhubSearchResponse>(url, 1800);
      results = Array.isArray(data?.result) ? data.result : [];
    }

    const mapped: StockWithWatchlistStatus[] = results
      .map((r) => {
        const upper = (r.symbol || '').toUpperCase();
        const name = r.description || upper;
        const exchangeFromDisplay = (r.displaySymbol as string | undefined) || undefined;
        const exchangeFromProfile = r.exchange;
        const exchange = exchangeFromDisplay || exchangeFromProfile || 'US';
        const type = r.type || 'Stock';
        const item: StockWithWatchlistStatus = {
          symbol: upper,
          name,
          exchange,
          type,
          isInWatchlist: false,
        };
        return item;
      })
      .slice(0, 15);

    return mapped;
  } catch {
    safeError('finnhub.search', 'REQUEST_FAILED');
    return [];
  }
}
