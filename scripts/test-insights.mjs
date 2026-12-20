import assert from 'node:assert/strict';

export async function testInsights({ load, modules, fixture }) {
    const { matchesMarket } = await load('lib/market-filter.ts');
    const row = { industry: 'Banks', change: 0, cap: 1e11 };
    assert.ok(matchesMarket(row, 'Banks', 'Flat', '$100B to < $1T'));
    assert.ok(!matchesMarket(row, 'Banks', 'Down', ''));
    assert.ok(!matchesMarket(row, 'Energy', '', ''));
    assert.ok(!matchesMarket({}, '', '', 'Under $100B'));
    assert.ok(matchesMarket({ change: -1, cap: 1e12 }, '', 'Down', '$1T+'));
    const constants = await load('lib/constants.ts');
    assert.equal(constants.CANDLE_CHART_WIDGET_CONFIG('META').symbol, 'NASDAQ:META');
    assert.equal(constants.SYMBOL_INFO_WIDGET_CONFIG('WMT').symbol, 'NASDAQ:WMT');
    const original = { fetch: fixture.fetch, process: fixture.process };
    const saved = { ...modules };
    let calls = 0;
    let denied = true;
    const env = { FINNHUB_API_KEY: 'fixture' };
    fixture.process = { env };
    fixture.fetch = async url => {
        calls++;
        if (denied) return { ok: false, status: 403 };
        const path = new URL(url).pathname.split('/').at(-1);
        const data = {
            metric: { symbol: 'JPM', metric: { peTTM: 12 } },
            filings: [{ symbol: 'JPM', form: '10-K', filedDate: '2026-01-12', filingUrl: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm' }],
            recommendation: [{ symbol: 'JPM', period: '2026-01-01', buy: 2, strongBuy: 1, hold: 0, sell: 1, strongSell: 0 }],
            earnings: { earningsCalendar: [{ symbol: 'JPM', date: '2026-01-20', year: 2025, quarter: 4 }] },
        };
        return { ok: true, json: async () => data[path] };
    };
    modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
    modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
    const { insights, marketDate, marketRows } = await load('lib/insights.ts');
    const now = Date.parse('2026-01-14T13:00:00Z');
    assert.equal(marketDate(Date.parse('2026-03-08T04:59:00Z'), 1), '2026-03-08');
    assert.equal(marketDate(Date.parse('2026-03-09T04:00:00Z')), '2026-03-09');
    assert.equal(marketDate(Date.parse('2026-11-01T04:01:00Z'), 1), '2026-11-02');
    await insights('JPM', now);
    assert.equal(calls, 1);
    Object.assign(env, { FINNHUB_EARNINGS: 'true', FINNHUB_ANALYSTS: 'true', FINNHUB_FILINGS: 'true' });
    assert.ok(Object.values(await insights('JPM', now)).every(value => value === undefined));
    assert.equal(calls, 5);
    assert.equal((await marketRows(['JPM']))[0].cap, undefined);
    fixture.fetch = async () => ({ ok: true, json: async () => [] });
    const empty = await load('lib/finnhub.ts');
    modules['@/lib/finnhub'] = empty;
    const noData = await load('lib/insights.ts');
    assert.ok(Object.values(await noData.insights('JPM', now)).every(value => value === undefined));
    denied = false;
    const data = await insights('JPM', now);
    assert.equal(data.pe, '12.00');
    assert.equal(data.filing.form, '10-K');
    assert.equal(data.earnings.date, '2026-01-20');
    assert.match(data.analysts, /3 buy/);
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
    modules.react = saved.react;
    delete fixture.document;
    delete fixture.window;
}
