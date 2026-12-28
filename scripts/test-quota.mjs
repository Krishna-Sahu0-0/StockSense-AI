import assert from 'node:assert/strict';

export function fakeClock(fixture) {
  let time = Date.now();
  const timers = new Map();
  const original = { ...fixture };
  fixture.Date = class extends Date { static now() { return time; } };
  fixture.setTimeout = (callback, delay) => {
    const id = Symbol();
    timers.set(id, { callback, due: time + delay });
    return id;
  };
  fixture.clearTimeout = id => timers.delete(id);
  return {
    async tick(ms) {
      time += ms;
      for (const [id, { callback, due }] of timers) {
        if (due <= time) {
          timers.delete(id);
          callback();
        }
      }
      await new Promise(resolve => setImmediate(resolve));
    },
    restore() {
      assert.equal(timers.size, 0);
      delete fixture.Date;
      Object.assign(fixture, original);
    },
  };
}

async function testScheduler(load, fixture) {
  const clock = fakeClock(fixture);
  const calls = [];
  const held = [];
  let hold = true;
  let status = 200;
  fixture.fetch = async url => {
    const symbol = new URL(url).searchParams.get('symbol');
    calls.push(symbol);
    if (hold) await new Promise(resolve => held.push(resolve));
    if (status === 429) return new Response(null, { status, headers: { 'retry-after': '3' } });
    if (status === 503) return new Response(null, { status });
    return Response.json({ ticker: symbol, name: 'Fixture', c: 100, t: Math.floor(Date.now() / 1000) });
  };
  // Two route bundles sharing a single runtime must also share in-flight work.
  fixture.globalThis = {};
  const { finnhubResults: client } = await load('lib/finnhub.ts');
  const { finnhub } = await load('lib/finnhub.ts');
  delete fixture.globalThis;
  const first = Array.from({ length: 4 }, (_, i) => client.profile('P' + i));
  const bulk = client.profile('BULK');
  const queued = Array.from({ length: 55 }, (_, i) => client.profile('B' + i));
  assert.equal((await client.profile('FULL')).status, 'local_throttle');
  const priority = client.quote('AAPL');
  const duplicate = finnhub.quote('AAPL');
  assert.equal(calls.length, 4);
  held.shift()();
  await clock.tick(0);
  assert.equal(calls[4], 'AAPL');
  await clock.tick(2000);
  // Requests still waiting behind a slow first wave must have time to start.
  held.shift()();
  await clock.tick(0);
  assert.equal(calls[5], 'BULK');
  await clock.tick(2500);

  assert.ok((await Promise.all(queued)).every(result => result.status === 'local_throttle'));
  hold = false;
  held.forEach(release => release());
  await Promise.all(first);
  assert.equal((await bulk).status, 'ok');
  assert.equal((await priority).data.c, (await duplicate).c);
  await finnhub.quote('AAPL');
  assert.equal(calls.length, 6);
  await clock.tick(60000);
  await finnhub.quote('AAPL');
  assert.equal(calls.length, 7);
  assert.equal((await client.profile('BULK')).status, 'ok');
  status = 429;
  assert.equal((await client.quote('MSFT')).status, 'http_429');
  await clock.tick(2999);
  assert.equal((await client.quote('MSFT')).status, 'local_throttle');
  assert.equal(calls.length, 8);
  status = 200;
  await clock.tick(1);
  assert.equal((await client.quote('MSFT')).status, 'ok');
  status = 503;
  const retry = client.quote('JPM');
  await clock.tick(0);
  await clock.tick(8000);
  assert.equal((await retry).status, 'timeout');
  assert.equal(calls.length, 10);
  status = 200;
  assert.equal((await client.quote('JPM')).status, 'ok');
  clock.restore();
}

async function testPoll(load, modules, fixture) {
  const start = 1800000000;
  let now = start;
  let timestamp = start;
  let delay = 0;
  const events = [];
  fixture.Date = class extends Date { static now() { return now * 1000; } };
  Object.assign(fixture.process.env, { ALERT_SCHEDULE_ENABLED: 'true', INNGEST_DEV: '1',
    MAIL_TRANSPORT: 'capture', MAIL_APP_URL: 'https://example.invalid', MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(32) });
  modules['@/lib/nodemailer/config'] = await load('lib/nodemailer/config.ts');
  modules['@/lib/schedule-readiness'] = await load('lib/schedule-readiness.ts');
  const handlers = {};
  modules['@/lib/inngest/client'] = { inngest: { createFunction({ id }, trigger, handler) {
    handlers[id] = handler;
  } } };
  modules['@/lib/inngest/alert-delivery'] = {
    dueAlerts: async () => [], activeSymbols: async () => ['AAPL'], activeRules: async () => [{ id: 'fixture' }],
  };
  fixture.process.env.ALERT_SESSION_WINDOWS = JSON.stringify([
    { symbols: ['AAPL'], opensAt: start - 3600, closesAt: start + 3600 },
  ]);
  modules['@/lib/alert-polling'] = await load('lib/alert-polling.ts');
  modules['@/lib/finnhub'] = { ...modules['@/lib/finnhub'], finnhub: { quote() {
    now += delay;
    return { c: 100, t: timestamp };
  } } };
  modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
  await load('lib/inngest/alerts.ts');
  const poll = () => handlers['poll-market-alerts']({ event: { data: { slot: start / 900 } },
    step: { run: (_, fn) => fn(), sendEvent: (_, batch) => events.push(...batch) } });
  await poll();
  assert.equal(events.length, 1);
  timestamp = start - 901;
  assert.equal((await poll()).stale, 1);
  now = timestamp = start + 899;
  delay = 2;
  await poll();
  assert.equal(events.length, 1);
}

export async function testQuota({ load, modules, fixture }) {
  const saved = { ...modules };
  const original = { ...fixture };
  try {
    const constants = modules['@/lib/constants'] = await load('lib/constants.ts');
    const popular = constants.POPULAR_STOCK_SYMBOLS.slice(0, 10);
    const dashboard = constants.MARKET_UNIVERSE;
    const directory = [...new Set([...popular, ...dashboard])].map(symbol =>
      ({ symbol, description: symbol + ' Inc', currency: 'USD', type: 'Common Stock' }));
    const now = Math.floor(Date.now() / 1000);
    const calls = [];
    fixture.process = { env: { FINNHUB_API_KEY: 'fixture' } };
    fixture.Date = class extends Date { static now() { return now * 1000; } };
    fixture.fetch = async url => {
      const request = new URL(url);
      const path = request.pathname.split('/').pop();
      const symbol = request.searchParams.get('symbol');
      calls.push(path);
      return Response.json({
        symbol: directory, profile2: { ticker: symbol, name: symbol + ' Inc' },
        quote: { c: 100, t: now }, metric: { symbol, metric: { peTTM: 10 } },
        'company-news': [{ headline: 'Fixture', summary: 'Example', datetime: now, url: 'https://example.org/item' }],
        search: { result: [directory[0]] },
      }[path]);
    };
    let owner = 'A';
    modules['@/lib/better-auth/auth'] = { getSession: async () => ({ user: { id: owner } }) };
    modules['@/database/models/watchlist.model'] = { Watchlist: {
      find: ({ userId }) => ({ lean: async () => userId === 'A' ? [{ symbol: 'AAPL' }] : [] }),
    } };
    modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
    const { resolveCompany } = modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
    const { getNews } = await load('lib/news.ts');
    const { marketRows, insights } = await load('lib/insights.ts');
    const { searchStocks } = await load('lib/actions/finnhub.actions.ts');

    const rows = await marketRows(dashboard);
    const cold = calls.length;
    const { stocks } = await searchStocks('');
    const opened = calls.length;
    await resolveCompany('AAPL');
    const [data, news] = await Promise.all([insights('AAPL', Date.now()), getNews(['AAPL'])]);
    console.log('Finnhub fixture counts', { cold, search: opened - cold, detail: calls.length - opened,
      total: calls.length, quotes: rows.filter(row => row.quotedAt).length,
      popular: stocks?.length, metrics: Boolean(data.pe), news: news.status });
    assert.deepEqual([cold, opened - cold, calls.length - opened], [17, 0, 2]);
    assert.equal(rows.filter(row => row.quotedAt).length, 8);
    assert.equal(stocks.length, 10);
    assert.equal(data.pe, '10.00');
    assert.equal(news.status, 'available');
    assert.equal(stocks[0].isInWatchlist, true);
    owner = 'B';
    assert.equal((await searchStocks('')).stocks[0].isInWatchlist, false);
    assert.equal((await searchStocks('AAPL')).stocks[0].isInWatchlist, false);
    owner = 'A';
    assert.equal((await searchStocks('AAPL')).stocks[0].isInWatchlist, true);
    modules['@/database/models/watchlist.model'].Watchlist.find = () => { throw new Error('SENTINEL_DB'); };
    const partial = await searchStocks('AAPL');
    assert.equal(partial.status, 'results');
    assert.equal(partial.stocks[0].isInWatchlist, null);
    assert.equal(calls.length, 20);
    await testScheduler(load, fixture);
    await testPoll(load, modules, fixture);
  } finally {
    for (const key of Object.keys(modules)) if (!Object.hasOwn(saved, key)) delete modules[key];
    Object.assign(modules, saved);
    Object.assign(fixture, original);
    delete fixture.Date;
  }
}
