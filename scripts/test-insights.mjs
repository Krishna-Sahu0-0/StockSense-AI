import assert from 'node:assert/strict';
import { fakeClock } from './test-quota.mjs';

async function testDashboard({ load, modules, fixture }, symbols) {
    const now = Math.floor(Date.now() / 1000);
    const mode = { directory: true, partial: false, missing: false, fallback: false };
    let directoryRequests = 0;
    const directory = [...symbols, 'NVDA', 'IBM'].map(symbol => ({ symbol, currency: 'USD' }));
    fixture.fetch = async url => {
        const request = new URL(url);
        const symbol = request.searchParams.get('symbol');
        const path = request.pathname.split('/').pop();
        if (path === 'symbol') directoryRequests++;
        if (mode.missing || (path === 'symbol' && !mode.directory) ||
            (mode.partial && ((symbol === 'IBM' && path === 'quote') || (symbol === 'NVDA' && path === 'profile2')))) {
            return new Response(null, { status: 403 });
        }
        if (path === 'symbol') return Response.json(directory);
        if (path === 'profile2') return Response.json({
            ticker: symbol, name: 'Fixture Bank', currency: 'USD', finnhubIndustry: 'Banks', marketCapitalization: 125000,
            exchange: mode.fallback ? (['JPM', 'V', 'BAC'].includes(symbol) ? 'NEW YORK STOCK EXCHANGE, INC.' : 'NASDAQ NMS - GLOBAL MARKET') : undefined,
        });
        return Response.json({ c: 100, dp: symbol === 'IBM' ? undefined : 0, t: now - 86400 });
    };
    async function freshClient() {
        modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
        modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
        return (await load('lib/insights.ts')).marketRows;
    }
    const defaults = await (await freshClient())(symbols);
    assert.ok(defaults.every(row => row.currentPrice === 100 && row.currency === 'USD' && row.company === 'Fixture Bank'));
    assert.deepEqual(Array.from(defaults, row => row.symbol), ['AAPL', 'MSFT', 'META', 'AMZN', 'WMT', 'JPM', 'BAC', 'V']);
    assert.ok(defaults.every(row => row.stale && row.quotedAt === now - 86400 && row.change === 0 && row.cap === 125e9));
    mode.partial = true;
    const custom = ['NVDA', 'IBM', 'JPM'];
    const [nvda, ibm, jpm] = await (await freshClient())(custom);
    assert.equal(nvda.industry, undefined);
    assert.equal(nvda.change, 0);
    assert.equal(ibm.cap, 125e9);
    assert.equal(ibm.quotedAt, undefined);
    assert.equal(ibm.currentPrice, undefined);
    assert.equal(nvda.currentPrice, 100);
    assert.equal(jpm.industry, 'Banks');
    mode.partial = false;
    mode.directory = false;
    const read = await freshClient();
    const rows = await read(custom);
    assert.ok(rows.every(row => row.currency === undefined && row.currentPrice === undefined));
    assert.ok(rows.every(row => row.cap === undefined && row.industry === 'Banks' && row.quotedAt));
    assert.equal(rows[1].change, undefined);
    const afterFailure = directoryRequests;
    mode.directory = true;
    assert.ok((await read(custom)).every(row => row.cap === undefined));
    assert.equal(directoryRequests, afterFailure);
    assert.ok((await (await freshClient())(custom)).every(row => row.cap === 125e9));

    mode.directory = false;
    mode.fallback = true;
    const coldRows = await (await freshClient())(symbols);
    assert.ok(coldRows.every(row => row.cap === 125e9 && row.change === 0 && row.quotedAt === now - 86400));
    const savedModel = modules['@/database/models/watchlist.model'];
    modules['@/database/models/watchlist.model'] = { Watchlist: { find: () => ({ lean: async () => [{ symbol: 'JPM' }] }) } };
    const [watch] = await (await load('lib/watchlist.ts')).getWatchlist();
    modules['@/database/models/watchlist.model'] = savedModel;
    assert.equal(watch.currency, 'USD');
    assert.equal(watch.marketCap, modules['@/lib/utils'].formatMarketCapValue(coldRows.find(row => row.symbol === 'JPM').cap));
    assert.equal(watch.quotedAt, now - 86400);
    mode.missing = true;
    const missing = await (await freshClient())(custom);
    assert.deepEqual(Array.from(missing, row => row.symbol), custom);
    assert.ok(missing.every(row => !row.industry && !row.quotedAt && row.cap === undefined && row.change === undefined));

    const { groupCurrency, directoryCurrencies, marketCapUsd, listingCurrency } = modules['@/lib/watchlist'];
    const profile = { ticker: 'IBM', currency: 'USD', marketCapitalization: 125000 };
    assert.equal(marketCapUsd(profile, 'IBM', 'CAD'), undefined);
    assert.equal(marketCapUsd({ ...profile, marketCapCurrency: 'CAD' }, 'IBM', 'USD'), undefined);
    assert.equal(marketCapUsd({ ...profile, marketCapitalization: Number.MAX_VALUE }, 'IBM', 'USD'), undefined);
    assert.equal(directoryCurrencies([...directory, { symbol: 'IBM', currency: 'CAD' }]).get('IBM'), undefined);
    const apple = { ticker: 'AAPL', exchange: 'NASDAQ NMS - GLOBAL MARKET', currency: 'USD', marketCapitalization: 8000000 };
    const conflict = directoryCurrencies([...directory, { symbol: 'AAPL', currency: 'CAD' }, directory[0]]);
    assert.equal(listingCurrency(conflict, 'AAPL', apple), undefined);
    assert.equal(groupCurrency(conflict, 'AAPL'), undefined);
    assert.equal(groupCurrency(new Map([['AAPL','CAD']]), 'AAPL'), 'CAD');
    assert.equal(groupCurrency(new Map(), 'JPM.DE'), undefined);
    const { QUOTE_GROUPS } = await load('lib/constants.ts');
    for (const group of QUOTE_GROUPS) {
        for (const { symbol } of group.symbols) assert.equal(groupCurrency(new Map(), symbol), 'USD');
    }
    assert.equal(listingCurrency(new Map(), 'NVDA', { ...apple, ticker: 'NVDA' }), 'USD');
    assert.equal(listingCurrency(new Map(), 'NVDA', apple), undefined);
    assert.equal(listingCurrency(directoryCurrencies([{ symbol: 'AAPL', currency: 'CAD' }]), 'AAPL', apple), 'CAD');
    for (const wrong of [{ ...apple, ticker: 'OTHER' }, { ...apple, currency: 'CAD' },
        { ...apple, exchange: 'NYSE' }, { ...apple, marketCapCurrency: 'CAD' }, profile]) {
        assert.equal(listingCurrency(new Map(), 'AAPL', wrong), undefined);
    }
    assert.equal(marketCapUsd(apple, 'AAPL', listingCurrency(new Map(), 'AAPL', apple)), 8e12);

    // A slow directory cannot keep the rows waiting after their display budget.
    mode.missing = false;
    const beforeSlow = fixture.fetch;
    let release;
    const held = new Promise(resolve => { release = resolve; });
    fixture.fetch = async url => new URL(url).pathname.endsWith('/symbol') ? held : beforeSlow(url);
    const clock = fakeClock(fixture);
    const slowRead = await freshClient();
    const loading = slowRead(['AAPL']);
    await clock.tick(650);
    assert.equal((await loading)[0].cap, 125e9);
    release(Response.json(directory));
    await clock.tick(0);
    clock.restore();

    const expiryClock = fakeClock(fixture);
    let status = 'ok';
    let directoryCalls = 0;
    fixture.fetch = async () => {
        directoryCalls++;
        return status === 'ok' ? Response.json(directory) : new Response(null, { status: 503 });
    };
    const { finnhubResults: cached } = await load('lib/finnhub.ts');
    const original = await cached.symbols();
    await expiryClock.tick(86_400_001);
    status = 'unavailable';
    const outage = await Promise.all(Array.from({ length: 18 }, () => cached.symbols()));
    assert.equal(directoryCalls, 2, 'Only one attempt on an expired directory, even with concurrent readers');
    assert.ok(outage.every(result => result.stale && result.fetchedAt === original.fetchedAt));
    assert.equal((await cached.symbols()).fetchedAt, original.fetchedAt);
    assert.equal(directoryCalls, 2);
    await expiryClock.tick(60_000);
    status = 'ok';
    const recovered = await cached.symbols();
    assert.equal(directoryCalls, 3);
    assert.ok(recovered.fetchedAt > original.fetchedAt && !recovered.stale);
    await expiryClock.tick(7 * 86_400_000);
    status = 'unavailable';
    assert.equal((await cached.symbols()).status, 'http_5xx', 'Do not reuse expired evidence');
    expiryClock.restore();
}

export async function testInsights({ load, modules, fixture }) {
    const { matchesMarket, sortMarket } = await load('lib/market-filter.ts');
    const sortable = [{ symbol: 'C' }, { symbol: 'Z', change: 0 }, { symbol: 'A', change: 0 }, { symbol: 'B', change: -1 }];
    assert.deepEqual(Array.from(sortMarket(sortable, 'Biggest loss'), r => r.symbol), ['B', 'Z', 'A', 'C']);
    assert.deepEqual(Array.from(sortMarket(sortable, 'Biggest gain'), r => r.symbol), ['Z', 'A', 'B', 'C']);
    assert.equal(sortable[0].symbol, 'C');
    const row = { industry: 'Banks', change: 0, cap: 1e11 };
    assert.ok(matchesMarket(row, 'Banks', 'Flat', '$100B to < $1T'));
    assert.ok(!matchesMarket(row, 'Banks', 'Down', ''));
    assert.ok(!matchesMarket(row, 'Energy', '', ''));
    assert.ok(!matchesMarket({}, '', '', 'Under $100B'));
    assert.ok(matchesMarket({ change: -1, cap: 1e12 }, '', 'Down', '$1T+'));
    const constants = await load('lib/constants.ts');
    assert.equal(constants.chartSymbol('JPM'), 'NYSE:JPM');
    assert.equal(constants.chartSymbol('AAPL'), 'NASDAQ:AAPL');
    assert.equal(constants.chartSymbol('NVDA'), 'NASDAQ:NVDA');
    assert.equal(constants.chartSymbol('XYZ'), undefined);
    assert.equal(constants.chartSymbol('XYZ', [{ symbol: 'XYZ', mic: 'XNYS' }]), 'NYSE:XYZ');
    assert.equal(constants.chartSymbol('XYZ', [{ symbol: 'XYZ', mic: 'XNYS' }, { symbol: 'XYZ', mic: 'XNAS' }]), undefined);
    assert.equal(constants.CANDLE_CHART_WIDGET_CONFIG('META').symbol, 'NASDAQ:META');
    assert.equal(constants.SYMBOL_INFO_WIDGET_CONFIG('WMT').symbol, 'NASDAQ:WMT');
    const original = { fetch: fixture.fetch, process: fixture.process };
    const saved = { ...modules };
    await testDashboard({ load, modules, fixture }, constants.MARKET_UNIVERSE);
    let calls = 0;
    let denied = true;
    const env = { FINNHUB_API_KEY: 'fixture' };
    fixture.process = { env };
    fixture.fetch = async url => {
        calls++;
        if (denied) return { ok: false, status: 403 };
        const path = new URL(url).pathname.split('/').at(-1);
        const data = {
            metric: { symbol: 'JPM', metric: { peTTM: 12, currentRatioQuarterly: 1.25 } },
            filings: [{ symbol: 'JPM', form: '10-K', filedDate: '2026-01-12', filingUrl: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm' }],
            recommendation: [{ symbol: 'JPM', period: '2026-01-01', buy: 2, strongBuy: 1, hold: 0, sell: 1, strongSell: 0 }],
            earnings: { earningsCalendar: [{ symbol: 'JPM', date: '2026-01-20', year: 2025, quarter: 4 }] },
        };
        return { ok: true, json: async () => data[path] };
    };
    modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
    modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
    const { insights, marketDate, marketRows, quoteDetails } = await load('lib/insights.ts');
    const t = Math.floor(Date.now() / 1000);
    assert.equal(quoteDetails({ c: 42, t: t + 3600 }), null);
    assert.equal(quoteDetails({ c: 0, d: 0, dp: 0, o: 0, h: 0, l: 0, pc: 0, t: 0 }), null);
    const missing = quoteDetails({ c: 42, t, pc: 0, o: -1, l: null, h: Infinity });
    assert.ok([missing.change, missing.changePercent, missing.open, missing.low, missing.high].every(value => value === undefined));
    assert.equal(quoteDetails({ c: 90, pc: 100, t }).changePercent, -10);
    assert.equal(quoteDetails({ c: 42, pc: 42, t }).change, 0);
    assert.equal(quoteDetails({ c: 42, d: 2, dp: 5, t }).changePercent, 5);
    assert.equal(quoteDetails({ c: 42, d: 2, dp: 5, t }).change, 2);
    const now = Date.parse('2026-01-14T13:00:00Z');
    assert.equal(marketDate(Date.parse('2026-03-08T04:59:00Z'), 1), '2026-03-08');
    assert.equal(marketDate(Date.parse('2026-03-09T04:00:00Z')), '2026-03-09');
    assert.equal(marketDate(Date.parse('2026-11-01T04:01:00Z'), 1), '2026-11-02');
    const disabled = await insights('JPM', now);
    for (const key of ['earnings', 'filings', 'analysts']) {
        assert.equal(disabled.missing[key], 'Disabled by configuration');
    }
    assert.equal(calls, 1);
    Object.assign(env, { FINNHUB_EARNINGS: 'true', FINNHUB_ANALYSTS: 'true', FINNHUB_FILINGS: 'true' });
    const assertMissing = result => {
        for (const key of ['pe', 'currentRatio', 'filing', 'analysts', 'earnings']) assert.equal(result[key], undefined);
    };
    const refused = await insights('JPM', now);
    assertMissing(refused);
    assert.equal(refused.missing.filings, 'Unsupported or access denied');
    assert.equal(calls, 5);
    assert.equal((await marketRows(['JPM']))[0].cap, undefined);
    fixture.fetch = async () => ({ ok: true, json: async () => [] });
    const empty = await load('lib/finnhub.ts');
    modules['@/lib/finnhub'] = empty;
    const noData = await load('lib/insights.ts');
    assertMissing(await noData.insights('JPM', now));
    denied = false;
    const data = await insights('JPM', now);
    assert.equal(data.pe, '12.00');
    assert.equal(data.filing.form, '10-K');
    assert.equal(data.earnings.date, '2026-01-20');
    assert.match(data.analysts, /3 buy/);
    assert.equal(data.currentRatio, '1.25');
    assert.ok(data.metricsFetchedAt);
    const cached = await insights('JPM', now + 1000);
    assert.equal(cached.metricsFetchedAt, data.metricsFetchedAt);
    assert.equal(cached.renderedAt, now + 1000);
    for (const [flag, key] of [['FINNHUB_FILINGS', 'filings'], ['FINNHUB_ANALYSTS', 'analysts'], ['FINNHUB_EARNINGS', 'earnings']]) {
        env[flag] = 'false';
        const oneOff = await insights('JPM', now);
        assert.equal(oneOff.missing[key], 'Disabled by configuration');
        assert.equal(Object.values(oneOff.missing).filter(value => value === 'Disabled by configuration').length, 1);
        env[flag] = 'true';
    }
    const feeds = empty.finnhubResults;
    feeds.metrics = async () => ({ status: 'ok', data: { symbol: 'JPM', metric: { peTTM: 12, currentRatioQuarterly: 1.25 } } });
    feeds.filings = async () => { throw new Error('offline'); };
    feeds.recommendations = async () => ({ status: 'empty', data: [] });
    feeds.earnings = async (from, to) => {
        assert.equal(from, '2026-01-14');
        assert.equal(to, '2026-02-12');
        return { status: 'empty', data: { earningsCalendar: [] } };
    };
    const partial = await noData.insights('JPM', now);
    assert.equal(partial.pe, '12.00');
    assert.equal(partial.currentRatio, '1.25');
    assert.equal(partial.missing.filings, 'Unavailable');
    assert.equal(partial.missing.analysts, 'No analyst recommendations');
    assert.equal(partial.missing.earnings, 'No earnings scheduled in the next 30 days');
    feeds.metrics = async () => ({ status: 'ok', data: { symbol: 'OTHER', metric: { peTTM: 77 } } });
    feeds.earnings = async () => ({ status: 'ok', data: { earningsCalendar: [
        { symbol: 'OTHER', date: '2026-01-20', year: 2026, quarter: 1 },
    ] } });
    assertMissing(await noData.insights('JPM', now));
    Object.assign(fixture, original);
    Object.assign(modules, saved);

    let phase, cleanup, timer, inspect, intersect, mount;
    let mounts = 0;
    const container = { replaceChildren(node) { this.host = node; mounts++; } };
    modules.react = {
        useRef: () => ({ current: container }), useEffect: fn => { cleanup = fn(); },
        useState: value => [value, next => { phase = next; }],
    };
    fixture.document = { createElement: () => ({
        append(_, script) { this.script = script; }, remove() { this.removed = true; }, querySelector() { return this.frame; },
    }) };
    fixture.window = {
        queueMicrotask(fn) { mount = fn; },
        setTimeout(fn, ms) { assert.equal(ms, 15000); timer = () => fn(); return timer; },
        clearTimeout(id) { if (timer === id) timer = undefined; },
    };
    fixture.MutationObserver = class {
        constructor(callback) { inspect = callback; }
        observe(host) { this.host = host; }
        disconnect() { this.host.disconnected = true; }
    };
    fixture.IntersectionObserver = class {
        constructor(callback) { intersect = callback; }
        observe(node) { assert.equal(node, container); }
        disconnect() { intersect = undefined; }
    };
    const hook = (await load('hooks/useTradingViewWidget.tsx')).default;
    // Replaying an eager effect must cancel its queued script before insertion.
    hook('fixture', {}, 'Chart', true);
    const abandoned = mount;
    cleanup();
    hook('fixture', {}, 'Chart', true);
    abandoned();
    mount();
    assert.equal(mounts, 1);
    container.host.script.onerror();
    assert.equal(phase, 'failed');
    cleanup();
    assert.equal(container.host.script.onerror, null);
    assert.ok(container.host.disconnected && container.host.removed && !timer);

    hook('fixture', {}, 'Chart');
    intersect([{ isIntersecting: false }]);
    assert.equal(mounts, 1);
    const enter = intersect;
    enter([{ isIntersecting: true }]);
    enter([{ isIntersecting: true }]);
    assert.equal(mounts, 2);
    timer();
    assert.ok(phase === 'failed' && container.host.removed);
    cleanup();

    hook('fixture', { symbol: 'NASDAQ:AAPL' }, 'Chart', true);
    mount();
    const lateError = container.host.script.onerror;
    const lateTimeout = timer;
    const lateMutation = inspect;
    container.host.script.onload();
    assert.equal(phase, 'loading');
    assert.notEqual(timer, lateTimeout);
    timer();
    assert.equal(phase, 'failed');
    cleanup();
    hook('fixture', { symbol: 'NYSE:JPM' }, 'Chart', true);
    mount();
    container.host.script.onload();
    container.host.frame = {};
    inspect();
    lateError();
    lateTimeout();
    lateMutation();
    assert.equal(phase, 'mounted');
    assert.equal(timer, undefined);
    assert.ok(!container.host.removed);
    container.host.frame = undefined;
    inspect();
    assert.equal(phase, 'loading');
    timer();
    assert.ok(phase === 'failed' && container.host.removed);
    cleanup();
    delete fixture.IntersectionObserver;
    delete fixture.MutationObserver;
    modules.react = saved.react;
    delete fixture.document;
    delete fixture.window;
}
