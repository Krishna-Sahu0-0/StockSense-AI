import 'server-only';
import { safeError } from '@/lib/safe-error';
import { requireOwner, validSymbol } from '@/lib/access';
import { Watchlist } from '@/database/models/watchlist.model';
import { fetchJSON } from '@/lib/finnhub';

export async function isSymbolInWatchlist(symbol: string) {
  const userId = await requireOwner('read');
  if (!validSymbol(symbol)) throw safeError('watchlist.contains', 'INVALID_INPUT');
  try {
    return Boolean(await Watchlist.exists({ userId, symbol: symbol.toUpperCase() }));
  } catch {
    throw safeError('watchlist.contains', 'REQUEST_FAILED');
  }
}

export async function getWatchlist(): Promise<StockWithData[]> {
  const userId = await requireOwner('read');
  try {
    const docs = await Watchlist.find({ userId }).lean();

    const uniqueDocs = Array.from(
      new Map(
        docs.map((doc) => [
          String(doc.symbol || '').trim().toUpperCase(),
          doc,
        ])
      ).values()
    );

    const symbols = Array.from(
      new Set(
        docs
          .map((doc) => String(doc.symbol || '').trim().toUpperCase())
          .filter((s) => s.length > 0),
      ),
    );

    let quotesBySymbol: Record<string, QuoteData> = {};
    let financialsBySymbol: Record<string, FinancialsData> = {};

    try {
      const token = process.env.FINNHUB_API_KEY;

      if (token && symbols.length > 0) {
        const quoteResults = await Promise.all(
          symbols.map(async (sym) => {
            try {
              const url = `/quote?symbol=${encodeURIComponent(
                sym,
              )}`;
              const data = await fetchJSON<QuoteData>(url, 60);
              return { sym, data };
            } catch {
              safeError('watchlist.quote', 'REQUEST_FAILED');
              return { sym, data: {} as QuoteData };
            }
          }),
        );

        quotesBySymbol = quoteResults.reduce<Record<string, QuoteData>>((acc, { sym, data }) => {
          acc[sym] = data;
          return acc;
        }, {});

        const financialResults = await Promise.all(
          symbols.map(async (sym) => {
            try {
              const url = `/stock/metric?symbol=${encodeURIComponent(
                sym,
              )}&metric=valuation`;
              const data = await fetchJSON<FinancialsData>(url, 3600);
              return { sym, data };
            } catch {
              safeError('watchlist.metrics', 'REQUEST_FAILED');
              return { sym, data: {} as FinancialsData };
            }
          }),
        );

        financialsBySymbol = financialResults.reduce<Record<string, FinancialsData>>(
          (acc, { sym, data }) => {
            acc[sym] = data;
            return acc;
          },
          {},
        );
      }
    } catch {
      safeError('watchlist.enrich', 'REQUEST_FAILED');
      quotesBySymbol = {};
      financialsBySymbol = {};
    }

    // Shape documents into StockWithData with live price fields when available
    const watchlist: StockWithData[] = uniqueDocs.map((doc) => {
      const symbol = String(doc.symbol).toUpperCase();
      const quote = quotesBySymbol[symbol];
      const fin = financialsBySymbol[symbol];

      const currentPrice = quote?.c;
      const changePercent = quote?.dp;

      const rawMarketCap = fin?.metric?.marketCapitalization;
      const rawPe = fin?.metric?.peTTM ?? fin?.metric?.peNormalizedAnnual ?? fin?.metric?.peAnnual;

      const marketCap =
        typeof rawMarketCap === 'number'
          ? `${(rawMarketCap / 1_000_000_000).toFixed(1)}B`
          : undefined;

      const peRatio =
        typeof rawPe === 'number' && rawPe > 0 ? rawPe.toFixed(1) : undefined;

      return {
        symbol,
        company: String(doc.company),
        addedAt: doc.addedAt instanceof Date ? doc.addedAt : new Date(doc.addedAt),
        currentPrice,
        changePercent,
        priceFormatted: undefined,
        changeFormatted: undefined,
        marketCap,
        peRatio,
      };
    });

    return watchlist;
  } catch {
    safeError('watchlist.list', 'REQUEST_FAILED');
    return [];
  }
}
