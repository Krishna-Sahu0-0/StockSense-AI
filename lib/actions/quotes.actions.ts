'use server';

import { requireOwner } from '@/lib/access';
import { QUOTE_GROUPS } from '@/lib/constants';
import { finnhub } from '@/lib/finnhub';
import { quoteDetails } from '@/lib/insights';
import { groupCurrency, optionalData, readDirectoryCurrencies } from '@/lib/watchlist';

export async function groupQuotes(name: string) {
    await requireOwner('read');
    const group = QUOTE_GROUPS.find(group => group.name === name);
    if (!group) return [];
    const currencies = readDirectoryCurrencies();
    return Promise.all(group.symbols.map(async ({ symbol, displayName }) => {
        const [quote, directory] = await Promise.all([optionalData(() => finnhub.quote(symbol)), currencies]);
        return { symbol, displayName, quote: quoteDetails(quote), currency: groupCurrency(directory, symbol) };
    }));
}
