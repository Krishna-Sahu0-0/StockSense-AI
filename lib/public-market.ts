import 'server-only';
import { normalizeSymbol } from '@/lib/access';
import { MARKET_UNIVERSE } from '@/lib/constants';
import { finnhub, isRecord } from '@/lib/finnhub';
import { articleSource, getNews } from '@/lib/news';
import { publicDisplay } from '@/lib/public-market-rights';
import { knownExchange, listingCurrency, optionalData, parseQuote, readDirectoryCurrencies } from '@/lib/watchlist';

// NVDA is a verified listing outside the signed-in dashboard's default universe.
const names = new Map([
    ['AAPL', 'Apple'],
    ['JPM', 'JPMorgan Chase'],
    ['NVDA', 'NVIDIA'],
]);
const directory = [...new Set([...MARKET_UNIVERSE, 'NVDA'])].flatMap(symbol => {
    const company = names.get(symbol);
    if (!company || normalizeSymbol(symbol) !== symbol || !knownExchange(symbol)) return [];
    return [{ symbol, company, sourceUrl: `https://www.nasdaq.com/market-activity/stocks/${symbol.toLowerCase()}` }];
});

async function stocks() {
    const currencies = publicDisplay.quotes ? readDirectoryCurrencies() : undefined;
    return Promise.all(directory.map(async ({ symbol, company, sourceUrl }) => {
        const [profile, raw, listings] = await Promise.all([
            publicDisplay.profiles ? optionalData(() => finnhub.profile(symbol)) : undefined,
            publicDisplay.quotes ? optionalData(() => finnhub.quote(symbol)) : undefined,
            currencies,
        ]);
        const industry = isRecord(profile) && profile.ticker === symbol && typeof profile.finnhubIndustry === 'string'
            ? profile.finnhubIndustry.trim().slice(0, 100) : '';
        const { currentPrice, changePercent, quotedAt, quoteStatus } = parseQuote(raw);
        const currency = listings && listingCurrency(listings, symbol, profile);
        const quote = currency === 'USD' && currentPrice !== undefined && quotedAt !== undefined
            ? { currentPrice, currency, changePercent, quotedAt, stale: quoteStatus === 'stale' } : null;
        return { symbol, company, sourceUrl, industry: industry || undefined, quote };
    }));
}

async function headlines() {
    if (!publicDisplay.news) return [];
    const feed = await getNews([], { httpsOnly: true });
    if (feed.source !== 'general') return [];
    return feed.articles.flatMap(item => {
        const link = articleSource(item.url);
        // Never forward tracking, signed query strings or fragments.
        if (item.category !== 'general' || !link || /[?#]/.test(link.url)) return [];
        return [{ headline: item.headline.slice(0, 200), url: link.url, publishedAt: item.datetime }];
    });
}

// No request context, user-selected symbols, dashboard content or page cache.
export async function publicMarket() {
    const [companies, news] = await Promise.all([
        stocks().catch(() => directory.map(row => ({ ...row, industry: undefined, quote: null }))),
        headlines().catch(() => []),
    ]);
    return { companies, news, newsSourceUrl: 'https://www.nasdaq.com/news-and-insights' };
}
