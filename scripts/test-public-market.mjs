import assert from 'node:assert/strict';

export async function testPublicMarket({ load, modules, fixture }) {
    const original = { ...modules };
    const fetch = fixture.fetch;
    const symbols = ['AAPL', 'JPM', 'NVDA'];
    const now = Math.floor(Date.now() / 1000);
    const calls = [];
    const privateFields = { userId: 'SENTINEL_USER', membership: true, draft: 'SENTINEL_DRAFT', cookie: 'SENTINEL_COOKIE' };
    const enabled = { quotes: true, profiles: true, news: true };

    async function setup(publicDisplay, failure) {
        calls.length = 0;
        fixture.fetch = async (url, options) => {
            const { pathname, searchParams } = new URL(url);
            const endpoint = pathname.split('/').pop();
            const symbol = searchParams.get('symbol');
            calls.push({ endpoint, symbol, query: searchParams.toString(), headers: Object.keys(options.headers), cache: options.cache });
            if (failure === 'quota') return new Response(null, { status: 429 });
            if (failure === endpoint) return new Response(null, { status: 403 });
            if (endpoint === 'symbol') return Response.json(symbols.map(symbol => ({ symbol, currency: 'USD' })));
            if (endpoint === 'profile2') return Response.json({
                ticker: symbol, finnhubIndustry: symbol === 'JPM' ? undefined : 'Technology', name: 'SENTINEL_PROFILE', ...privateFields,
            });
            if (endpoint === 'quote') return Response.json({
                c: 120, dp: 0, t: failure === 'future' && symbol === 'JPM' ? now + 3600 : symbol === 'NVDA' ? now - 901 : now, ...privateFields,
            });
            const story = { headline: 'Fixture', summary: 'SENTINEL_SUMMARY', datetime: now, ...privateFields };
            return Response.json(failure === 'empty' ? [] : [
                { ...story, url: 'https://publisher.example/story' },
                { ...story, url: 'http://publisher.example/plain' },
                { ...story, url: 'https://publisher.example/story2?key=SENTINEL' },
                { ...story, url: 'https://publisher.example/future', datetime: now + 3600 },
                { ...story, url: 'https://publisher.example/old', datetime: now - 6 * 86400 },
            ]);
        };
        for (const name of ['finnhub', 'watchlist', 'news']) modules['@/lib/' + name] = await load('lib/' + name + '.ts');
        modules['@/lib/public-market-rights'] = { publicDisplay };
        return (await load('lib/public-market.ts')).publicMarket;
    }

    try {
        const rights = await load('lib/public-market-rights.ts');
        const read = await setup(rights.publicDisplay);
        const guest = await read({ symbol: 'UNTRUSTED', ...privateFields });
        assert.deepEqual(Array.from(guest.companies, row => row.symbol), symbols);
        assert.ok(guest.companies.every(row => row.company && row.sourceUrl.endsWith('/' + row.symbol.toLowerCase()) && !row.quote));
        assert.equal(guest.news.length, 0);
        assert.equal(calls.length, 0);
        guest.companies[0].company = 'SENTINEL_MUTATION';
        assert.doesNotMatch(JSON.stringify(await read()), /SENTINEL/);

        const liveFixture = await setup(enabled);
        const views = await Promise.all(Array.from({ length: 12 }, () => liveFixture('UNTRUSTED')));
        assert.equal(calls.length, 8);
        for (const endpoint of ['quote', 'profile2']) {
            assert.deepEqual(calls.filter(call => call.endpoint === endpoint).map(call => call.symbol).sort(), symbols);
        }
        assert.deepEqual(calls.filter(call => !call.symbol).map(call => call.query).sort(), ['category=general', 'exchange=US']);
        assert.ok(calls.every(call => call.cache === 'no-store' && call.headers.join() === 'X-Finnhub-Token'));
        const [aapl, jpm, nvda] = views[0].companies;
        assert.equal(aapl.quote.changePercent, 0);
        assert.equal(aapl.quote.stale, false);
        assert.equal(jpm.quote.currentPrice, 120);
        assert.equal(jpm.industry, undefined);
        assert.equal(nvda.quote.stale, true);
        assert.equal(views[0].news.length, 1);
        assert.equal(views[0].news[0].url, 'https://publisher.example/story');
        assert.doesNotMatch(JSON.stringify(views), /SENTINEL|membership|userId|cookie|draft|summary/);
        views[0].companies[0].quote.currentPrice = -1;
        assert.equal((await liveFixture()).companies[0].quote.currentPrice, 120);
        assert.equal(calls.length, 8);

        const invalidTime = await setup(enabled, 'future');
        assert.equal((await invalidTime()).companies[1].quote, null);
        await invalidTime();
        assert.deepEqual(calls.slice(8).map(call => [call.endpoint, call.symbol]), [['quote', 'JPM']]);
        const onlyNews = await (await setup({ ...rights.publicDisplay, news: true }))();
        assert.deepEqual(calls.map(call => call.endpoint), ['news']);
        assert.equal(onlyNews.news.length, 1);
        const onlyQuotes = await (await setup({ ...rights.publicDisplay, quotes: true }))();
        assert.equal(calls.length, 4);
        assert.ok(onlyQuotes.companies.every(row => row.quote && !row.industry));
        assert.equal(onlyQuotes.news.length, 0);

        for (const failure of ['news', 'empty']) {
            const result = await (await setup(enabled, failure))();
            assert.equal(result.news.length, 0);
            assert.ok(result.companies[0].quote);
        }
        const noQuotes = await (await setup(enabled, 'quote'))();
        assert.equal(noQuotes.news.length, 1);
        assert.ok(noQuotes.companies.every(row => !row.quote));
        const limited = await setup(enabled, 'quota');
        const unavailable = await limited();
        assert.equal(unavailable.news.length, 0);
        assert.equal(unavailable.companies.length, 3);
        assert.ok(unavailable.companies.every(row => !row.quote));
        const attempts = calls.length;
        await limited();
        assert.equal(calls.length, attempts);
        console.log('Public market fixture requests: disabled 0, concurrent cold 8, additional warm 0, HTTP 429', attempts);
    } finally {
        fixture.fetch = fetch;
        delete modules['@/lib/public-market-rights'];
        Object.assign(modules, original);
    }
}
