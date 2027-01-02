import 'server-only';
import { normalizeSymbol, validSymbol } from '@/lib/access';
import { knownExchange } from '@/lib/watchlist';

export type AuthQuery = Record<string, string | string[] | undefined>;

// Next has already decoded the query. Never decode twice or accept a return URL.
export function resolveDestination(query: AuthQuery, stockSymbol?: string): {
    destination: string;
    context: string;
    stockIntent?: 'save' | 'alert';
} {
    const keys = Object.keys(query);
    const { intent } = query;
    if (!stockSymbol && intent === 'watchlist' && keys.length === 1) {
        return { destination: '/watchlist', context: '?intent=watchlist' };
    }
    if ((intent === 'save' || intent === 'alert') &&
        keys.length === (stockSymbol ? 1 : 2) && keys.every(key => key === 'intent' || key === 'symbol')) {
        const input = stockSymbol ?? query.symbol;
        const symbol = validSymbol(input) && normalizeSymbol(input);
        if (symbol && knownExchange(symbol)) {
            return {
                destination: `/stocks/${symbol}?intent=${intent}`,
                context: `?intent=${intent}&symbol=${symbol}`,
                stockIntent: intent,
            };
        }
    }
    return { destination: '/', context: '' };
}
