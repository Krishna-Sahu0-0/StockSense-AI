import assert from 'node:assert/strict';
import { fakeClock } from './test-quota.mjs';

export async function testMarket({ load, modules, fixture }) {
    const utils = modules['@/lib/utils'];
    const now = Math.floor(Date.now() / 1000);
    const ok = body => ({ ok: true, json: async () => body });
    const client = async fetch => {
        fixture.fetch = fetch;
        modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
        return modules['@/lib/finnhub'].finnhub;
    };
    const paths = [];
    await client(async url => {
        const { pathname, searchParams } = new URL(url);
        paths.push(pathname);
        const symbol = searchParams.get('symbol');
        if (pathname.endsWith('/symbol')) return Response.json([{ symbol: 'AAPL', currency: 'USD' }]);
        // Finnhub Company Profile 2 example, in millions. See README.
        if (pathname.endsWith('/profile2')) return ok({ ticker: symbol, currency: 'USD', marketCapitalization: 1415993 });
        if (pathname.endsWith('/metric')) return ok({ symbol, metric: { peTTM: symbol === 'AAPL' ? null : 15.25 } });
        return ok({ c: 42, dp: 0, t: now });
    });
    const model = modules['@/database/models/watchlist.model'];
    modules['@/database/models/watchlist.model'] = { Watchlist: {
        find: () => ({ lean: async () => [{ symbol: 'AAPL' }, { symbol: 'XYZ' }] }),
    } };
    const quoteClock = fakeClock(fixture);
    const frozen = Math.floor(fixture.Date.now() / 1000);
    const { parseQuote: atSnapshot } = await load('lib/watchlist.ts');
    assert.equal(atSnapshot({ c: 42, t: frozen - 900 }).quoteStatus, 'available');
    assert.equal(atSnapshot({ c: 42, t: frozen - 901 }).quoteStatus, 'stale');
    for (const t of [undefined, 0, frozen + 1, frozen * 1000]) {
        const rejected = atSnapshot({ c: 42, t });
        assert.equal(rejected.quoteStatus, 'unavailable');
        assert.equal(rejected.quotedAt, undefined);
        assert.equal(rejected.currentPrice, undefined);
    }
    quoteClock.restore();
    const { parseQuote, getWatchlist } = await load('lib/watchlist.ts');
    assert.equal(parseQuote({ c: 42, t: now, pc: 40 }).previousClose, 40);
    for (const pc of [0, -1, NaN, Infinity, '40', undefined]) {
        assert.equal(parseQuote({ c: 42, t: now, pc }).previousClose, undefined);
    }
    const [apple, unknown] = await getWatchlist();
    assert.equal(apple.quotedAt, now);
    assert.equal(apple.marketCap, '$1.42T');
    assert.equal(apple.peRatio, undefined);
    assert.equal(unknown.peRatio, '15.25');
    assert.equal(unknown.currency, undefined);
    assert.equal(unknown.marketCap, undefined);
    assert.equal(utils.formatChangePercent(apple.changePercent), '0.00%');
    assert.notEqual(utils.formatChangePercent(undefined), '0.00%');
    assert.deepEqual([1, -1, 0, -0, undefined, NaN, Infinity].map(utils.getChangeColorClass), [
        'text-gain', 'text-loss', 'text-flat', 'text-flat',
        'text-muted-foreground', 'text-muted-foreground', 'text-muted-foreground',
    ]);
    assert.equal(utils.formatPrice(42, 'USD'), '$42.00');
    assert.ok(!utils.formatPrice(42).includes('$'));
    assert.equal(parseQuote({ c: 42, t: now - 3600 }).quoteStatus, 'stale');
    for (const invalid of [null, {}, { c: 0, t: 0 }, { c: '42', t: now },
        { c: Infinity, t: now }, { c: 42, t: now * 1000 }, { c: 42, t: now + 120 }]) {
        assert.equal(parseQuote(invalid).quoteStatus, 'unavailable');
    }
    await getWatchlist();
    assert.equal(paths.length, 7);
    const reject = async () => { throw new Error('SENTINEL_FAILURE'); };
    const original = modules['@/lib/finnhub'].finnhub;
    modules['@/lib/finnhub'].finnhub = { ...original, symbols: reject, quote: reject, metrics: reject, profile: reject };
    const degraded = await load('lib/watchlist.ts');
    const retained = await degraded.getWatchlist();
    assert.deepEqual(Array.from(retained, row => row.symbol), ['AAPL', 'XYZ']);
    assert.ok(retained.every(row => row.quoteStatus === 'unavailable' && row.peRatio === undefined));
    modules['@/database/models/watchlist.model'].Watchlist.find = () => ({ lean: reject });
    modules['@/database/models/watchlist.model'].Watchlist.exists = reject;
    assert.equal(await degraded.getWatchlist(), null);
    assert.equal(await degraded.isSymbolInWatchlist('AAPL'), null);
    modules['@/lib/finnhub'].finnhub = original;
    modules['@/database/models/watchlist.model'] = model;

    const story = { headline: 'Fixture', summary: 'Summary', datetime: now, url: 'https://example.org/story' };
    const feeds = { A: [story, { ...story, related: 'OTHER', url: 'https://example.org/unrelated' }], B: [{ ...story, url: story.url + '?utm_source=feed#top' }] };
    const news = async general => {
        await client(async url => {
            const symbol = new URL(url).searchParams.get('symbol');
            if (symbol === 'FAIL') return { ok: false, status: 403 };
            return ok(symbol ? feeds[symbol] ?? [] : general);
        });
        return (await load('lib/news.ts')).getNews;
    };
    const getNews = await news([]);
    const partial = await getNews(['A', 'B', 'FAIL']);
    assert.equal(partial.partial, true);
    assert.equal(partial.failedFeeds, 1);
    assert.equal(partial.rejected, 1);
    assert.equal(partial.articles.length, 1);
    assert.deepEqual([...partial.articles[0].companySymbols], ['A', 'B']);
    assert.equal(partial.articles[0].id, (await getNews(['B'])).articles[0].id);
    assert.equal((await getNews(['EMPTY'])).status, 'empty');
    assert.equal((await getNews(['FAIL'])).status, 'unavailable');
    const failedFallback = await (await news([story]))(['FAIL']);
    assert.equal(failedFallback.companyStatus, 'unavailable');
    assert.equal(failedFallback.source, 'fallback');
    assert.equal(failedFallback.partial, false);
    assert.equal(failedFallback.articles[0].category, 'general');
    const fallback = await (await news([story]))(['EMPTY']);
    assert.equal(fallback.source, 'fallback');
    assert.equal(fallback.companyStatus, 'empty');
    assert.equal(fallback.articles[0].category, 'general');
    assert.equal(fallback.articles[0].url, story.url);
    assert.equal(fallback.articles.length, 1);
    const invalid = ['javascript:alert(1)', 'file:///test', 'https://user:pw@example.org', 'http://127.0.0.1'];
    assert.equal((await (await news(invalid.map(url => ({ ...story, url }))))()).articles.length, 0);
    assert.equal((await (await news([{ ...story, datetime: now - 604800 }]))()).status, 'stale');

    const originalUrl = 'https://example.org/markets/story?edition=us&id=42&utm_source=feed';
    const dashboardNews = async rows => (await news(rows))([], { httpsOnly: true });
    const rejected = [
        ...invalid,
        'http://example.org/markets/story',
        'https:///example.org/markets/story',
        'https://example.org/markets/%zz',
        'https://example.org/',
        'https://example.org/embed-widget/timeline/undefined/news/story',
        'https://example.org/embed-widget/timeline/%75ndefined/news/story',
        'https://example.org/[headline](https://example.net/story)',
        'https://example.org/story%5D%28javascript:alert(1)',
    ].map(url => ({ ...story, url }));
    const dashboard = await dashboardNews([
        ...rejected,
        { ...story, url: originalUrl },
        { ...story, url: 'https://example.org/markets/story?id=42&edition=us&gclid=duplicate' },
    ]);
    assert.equal(dashboard.source, 'general');
    assert.equal(dashboard.status, 'available');
    assert.equal(dashboard.partial, false);
    assert.equal(dashboard.failedFeeds, 0);
    assert.equal(dashboard.rejected, rejected.length);
    assert.deepEqual(Array.from(dashboard.articles, item => item.url), [originalUrl]);
    assert.equal((await dashboardNews(rejected)).status, 'rejected');
    const malformed = await dashboardNews([{}, null]);
    assert.equal(malformed.status, 'rejected');
    assert.equal(malformed.rejected, 2);
    assert.equal(malformed.failedFeeds, 0);
    const redirect = 'https://news.google.com/rss/articles/CBMiExample?oc=5&hl=en-US&gl=US&ceid=US:en';
    const yesterday = new Date((now - 86400) * 1000).toISOString().slice(0, 10);
    const times = ['12:00:00+05:30', '02:00:00-05:00'].map(time => Date.parse(yesterday + 'T' + time) / 1000);
    const six = Array.from({ length: 6 }, (_, i) => ({ ...story, url: i === 1 ? redirect : story.url + i,
        datetime: times[i] ?? now - 2 * 86400 - i }));
    let requests = 0;
    await client(async () => { requests++; return ok([...six, rejected[0]]); });
    const mixed = await (await load('lib/news.ts')).getNews(['JPM', 'JPM']);
    assert.equal(requests, 1);
    assert.equal(mixed.articles.length, 6);
    assert.equal(mixed.partial, false);
    assert.equal(mixed.rejected, 1);
    assert.equal(mixed.articles[0].url, redirect);
    assert.equal(mixed.articles[0].datetime, times[1]);
    const fresh = await dashboardNews([story, { ...story, datetime: now - 604800 }]);
    assert.equal(fresh.partial, false);
    assert.equal(fresh.expired, 1);
    assert.equal(fresh.status, 'available');
    assert.equal((await dashboardNews([])).status, 'empty');
    assert.equal((await dashboardNews([{ ...story, datetime: now - 604800 }])).status, 'stale');

    let calls = 0;
    const limited = await client(async () => {
        calls++;
        return { ok: false, status: 429, headers: new Headers({ 'retry-after': '60' }) };
    });
    assert.equal(await limited.quote('A'), undefined);
    await limited.news();
    assert.equal(calls, 1);

    calls = 0;
    const retry = await client(async () => ++calls === 1 ? { ok: false, status: 503 } : ok({ c: 42 }));
    await Promise.all([retry.quote('A'), retry.quote('A')]);
    assert.equal(calls, 2);
    calls = 0;
    const timeouts = [];
    fixture.AbortSignal = { timeout(ms) { timeouts.push(ms); return AbortSignal.timeout(5); } };
    const slow = await client((url, { signal }) => new Promise((resolve, reject) => {
        calls++;
        const timer = setTimeout(() => resolve(ok({})), 1000);
        signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); });
    }));
    assert.equal(await slow.quote('A'), undefined);
    assert.deepEqual(timeouts, [3500, 3500]);
    assert.equal(calls, 2);
    fixture.AbortSignal = AbortSignal;

    const clock = fakeClock(fixture);
    let active = 0;
    let peak = 0;
    calls = 0;
    const bounded = await client(async () => {
        calls++;
        peak = Math.max(peak, ++active);
        await Promise.resolve();
        active--;
        return ok({});
    });
    const burst = offset => Promise.all(Array.from({ length: 40 }, (_, i) => bounded.quote('TEST' + (offset + i))));
    const pending = [burst(0)];
    await clock.tick(0);
    assert.equal(peak, 4);
    assert.equal(calls, 25);
    for (const offset of [40, 80]) {
        await clock.tick(1100);
        pending.push(burst(offset));
        await clock.tick(0);
    }
    await Promise.all(pending);
    assert.equal(calls, 55);
    await clock.tick(61000);
    await bounded.quote('TEST0');
    assert.equal(calls, 56);
    clock.restore();
}
