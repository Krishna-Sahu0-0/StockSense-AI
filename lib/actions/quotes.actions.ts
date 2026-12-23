'use server';

import { requireOwner } from '@/lib/access';
import { QUOTE_GROUPS } from '@/lib/constants';
import { finnhub } from '@/lib/finnhub';
import { quoteDetails } from '@/lib/insights';
import { optionalData } from '@/lib/watchlist';

export async function groupQuotes(name: string) {
    await requireOwner('read');
    const group = QUOTE_GROUPS.find(group => group.name === name);
    if (!group) return [];
    return Promise.all(group.symbols.map(async ({ symbol, displayName }) => ({
        symbol, displayName,
        quote: quoteDetails(await optionalData(() => finnhub.quote(symbol))),
    })));
}
