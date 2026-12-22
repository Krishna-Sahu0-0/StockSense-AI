import assert from 'node:assert/strict';

async function testDashboard({ load, modules, fixture }, symbols) {
    const now = Math.floor(Date.now() / 1000);
    const mode = { directory: true, partial: false, missing: false };
    const directory = [...symbols, 'NVDA', 'IBM'].map(symbol => ({ symbol, currency: 'USD' }));
    fixture.fetch = async url => {
        const request = new URL(url);
        const symbol = request.searchParams.get('symbol');
        const path = request.pathname.split('/').pop();
        if (mode.missing || (path === 'symbol' && !mode.directory) ||
            (mode.partial && ((symbol === 'IBM' && path === 'quote') || (symbol === 'NVDA' && path === 'profile2')))) {
            return new Response(null, { status: 403 });
        }
        if (path === 'symbol') return Response.json(directory);
        if (path === 'profile2') return Response.json({
            ticker: symbol, currency: 'USD', finnhubIndustry: 'Banks', marketCapitalization: 125000,
        });
        return Response.json({ c: 100, dp: symbol === 'IBM' ? undefined : 0, t: now - 86400 });
    };
    async function freshClient() {
        modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
        return (await load('lib/insights.ts')).marketRows;
    }
    const defaults = await (await freshClient())(symbols);
    assert.deepEqual(Array.from(defaults, row => row.symbol), ['AAPL', 'MSFT', 'META', 'AMZN', 'WMT', 'JPM', 'BAC', 'V']);
    assert.ok(defaults.every(row => row.stale && row.quotedAt === now - 86400 && row.change === 0 && row.cap === 125e9));
    mode.partial = true;
    const custom = ['NVDA', 'IBM', 'JPM'];
    const [nvda, ibm, jpm] = await (await freshClient())(custom);
    assert.equal(nvda.industry, undefined);
    assert.equal(nvda.change, 0);
    assert.equal(ibm.cap, 125e9);
    assert.equal(ibm.quotedAt, undefined);
    assert.equal(jpm.industry, 'Banks');
    mode.partial = false;
    mode.directory = false;
    const read = await freshClient();
    const rows = await read(custom);
    assert.ok(rows.every(row => row.cap === undefined && row.industry === 'Banks' && row.quotedAt));
    assert.equal(rows[1].change, undefined);
    mode.directory = true;
    assert.ok((await read(custom)).every(row => row.cap === 125e9));
    mode.missing = true;
    const missing = await (await freshClient())(custom);
    assert.deepEqual(Array.from(missing, row => row.symbol), custom);
    assert.ok(missing.every(row => !row.industry && !row.quotedAt && row.cap === undefined && row.change === undefined));

    const { directoryCurrencies, marketCapUsd } = modules['@/lib/watchlist'];
    const profile = { ticker: 'IBM', currency: 'USD', marketCapitalization: 125000 };
    assert.equal(marketCapUsd(profile, 'IBM', 'CAD'), undefined);
    assert.equal(marketCapUsd({ ...profile, marketCapCurrency: 'CAD' }, 'IBM', 'USD'), undefined);
    assert.equal(marketCapUsd({ ...profile, marketCapitalization: Number.MAX_VALUE }, 'IBM', 'USD'), undefined);
    assert.equal(directoryCurrencies([...directory, { symbol: 'IBM', currency: 'CAD' }]).get('IBM'), undefined);
}

export async function testInsights({ load, modules, fixture }) {
    const { matchesMarket } = await load('lib/market-filter.ts');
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

    let failed;
    let cleanup;
    let timer;
    const container = { classList: { contains: () => false }, contains: node => node === container.host,
        replaceChildren(node) { this.host = node; } };
    modules.react = {
        useRef: () => ({ current: container }), useEffect: fn => { cleanup = fn(); },
        useState: value => [value, next => { failed = next; }],
    };
    fixture.document = { createElement: () => ({
        style: {}, append(_, script) { this.script = script; }, remove() { this.removed = true; }, querySelector: () => null,
    }) };
    fixture.window = { setTimeout: fn => { timer = fn; }, clearTimeout() {} };
    const hook = (await load('hooks/useTradingViewWidget.tsx')).default;
    hook('fixture', {}, 120);
    container.host.script.onerror();
    assert.equal(failed, true);
    cleanup();
    assert.equal(container.host.script.onerror, null);
    hook('fixture', {}, 120);
    timer();
    assert.ok(failed && container.host.removed);
    cleanup();
    hook('fixture', { symbol: 'NASDAQ:AAPL' }, 120);
    const lateError = container.host.script.onerror;
    const lateTimeout = timer;
    cleanup();
    hook('fixture', { symbol: 'NYSE:JPM' }, 120);
    container.host.script.onload();
    container.host.querySelector = () => ({});
    lateError();
    lateTimeout();
    timer();
    assert.equal(failed, false);
    assert.ok(!container.host.removed);
    cleanup();
    modules.react = saved.react;
    delete fixture.document;
    delete fixture.window;
}
