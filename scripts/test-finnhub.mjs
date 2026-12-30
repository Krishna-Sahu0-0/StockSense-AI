import assert from 'node:assert/strict';
import { marketAccess } from './check-market-access.mjs';
import { probe } from './probe-finnhub.mjs';

export async function testFinnhub({ load, fixture, logs }) {
  const now = Date.now();
  const settings = { RENDER: 'true', RENDER_GIT_BRANCH: 'main', FINNHUB_API_KEY: 'SENTINEL_KEY',
    MARKET_CHECK_AT: new Date(now).toISOString() };
  for (const extra of [{ RENDER: '' }, { GITHUB_ACTIONS: 'true' }, { RENDER_GIT_BRANCH: 'pr' },
    { MARKET_CHECK_AT: '' }, { MARKET_CHECK_AT: new Date(now - 901000).toISOString() }]) {
    assert.equal(await marketAccess({ ...settings, ...extra }, assert.fail, now), undefined);
  }
  let probes = 0;
  const sample = await marketAccess(settings, async (url, options) => {
    probes++;
    assert.ok(!url.includes('SENTINEL'));
    assert.equal(options.headers['X-Finnhub-Token'], settings.FINNHUB_API_KEY);
    const params = new URL(url).searchParams;
    if (url.includes('/quote?')) return Response.json({ c: 20,
      t: Math.floor(now / 1000) - (params.get('symbol') === 'JPM' ? 901 : 30) });
    const date = params.get('from');
    if (params.has('symbol')) assert.equal(params.get('symbol'), 'AAPL');
    return Response.json({ earningsCalendar: [{ symbol: 'AAPL', date, year: Number(date.slice(0, 4)), quarter: 1 }] });
  }, now);
  assert.equal(probes, 5);
  assert.deepEqual(sample, { NVDA: 'within_15m', AAPL: 'within_15m', JPM: 'older_than_15m',
    calendar: 'ok', company: 'matched' });
  for (const status of [401, 429]) {
    assert.deepEqual(await marketAccess(settings, async () => new Response('SENTINEL', { status }), now),
      { NVDA: 'http_' + status });
  }
  const denied = await marketAccess(settings, async url => url.includes('/quote?') ? Response.json({}) :
    url.includes('symbol=') ? new Response('SENTINEL', { status: 403 }) : Response.json({ earningsCalendar: [] }), now);
  assert.equal(denied.calendar, 'empty');
  assert.equal(denied.company, 'http_403');
  const original = { process: fixture.process, fetch: fixture.fetch };
  const env = { FINNHUB_API_KEY: '  ', NEXT_PUBLIC_FINNHUB_API_KEY: 'SENTINEL_PUBLIC' };
  fixture.process = { env };
  let calls = 0;
  let response;
  const requests = [];
  const token = 'SENTINEL_PRIVATE';
  const mock = async (url, options) => {
    calls++;
    requests.push({ url, options });
    return response();
  };
  fixture.fetch = mock;
  try {
    const { finnhub, finnhubResults: client } = await load('lib/finnhub.ts');
    const errors = logs.length;
    assert.equal((await client.quote('AAPL')).status, 'missing_config');
    delete env.FINNHUB_API_KEY;
    assert.equal(await finnhub.search('NVDA'), undefined);
    assert.equal(logs.length - errors, 1);
    assert.equal(logs.at(-1)[0].code, 'MISSING_FINNHUB_API_KEY');
    env.FINNHUB_API_KEY = '  ' + token + '\n';
    assert.equal((await client.quote('../bad')).status, 'invalid_symbol');
    assert.equal((await client.news('')).status, 'invalid_symbol');
    assert.equal((await client.filings('AAPL')).status, 'disabled');
    assert.equal(finnhub.recommendations('AAPL'), undefined);
    assert.equal(calls, 0);

    const payload = 'https://example.invalid/SENTINEL_BODY';
    const quote = { c: 100, t: Math.floor(Date.now() / 1000) };
    for (const [status, reply, count] of [
      ['http_401', () => new Response(payload, { status: 401 }), 1],
      ['http_403', () => new Response(payload, { status: 403 }), 1],
      ['http_5xx', () => new Response(payload, { status: 503 }), 2],
      ['timeout', () => { throw new DOMException(payload, 'TimeoutError'); }, 2],
      ['network_error', () => { throw new TypeError(payload); }, 2],
      ['provider_error', () => Response.json({ error: payload, ...quote }), 1],
      ['malformed', () => new Response(payload), 1],
      ['malformed', () => Response.json({ c: payload, t: quote.t }), 1],
      ['malformed', () => Response.json({ c: 100, t: Math.floor(Date.now() / 1000) + 30 }), 1],
    ]) {
      const before = calls;
      response = reply;
      const result = await client.quote('AAPL');
      assert.deepEqual({ ...result }, { status });
      assert.equal(calls - before, count);
    }
    response = () => Response.json(quote);
    const before = calls;
    assert.deepEqual(await finnhub.quote('AAPL'), quote);
    assert.equal((await client.quote('AAPL')).status, 'ok');
    assert.equal(calls - before, 1);
    response = () => Response.json({ ticker: 'OTHER', name: payload });
    assert.equal((await client.profile('AAPL')).status, 'malformed');
    response = () => Response.json({ ticker: 'AAPL', name: 'Apple' });
    assert.equal((await client.profile('AAPL')).status, 'ok');
    response = () => Response.json({ result: [{}] });
    assert.equal((await client.search('NVDA')).status, 'malformed');
    response = () => Response.json({ result: [] });
    assert.equal((await client.search('NVDA')).status, 'empty');
    assert.deepEqual(await finnhub.search('NVDA'), { result: [] });
    response = () => Response.json([]);
    assert.equal((await client.news()).status, 'empty');

    const { fetchFinnhub } = await load('lib/finnhub-transport.ts');
    const directory = [{ symbol: 'AAPL', currency: 'USD' }];
    const timings = [];
    let stage = 'ready';
    const controller = new AbortController();
    const runDirectory = (body, signal = new AbortController().signal) =>
      fetchFinnhub('stock/symbol', { exchange: 'US' }, token, signal, async () => body,
        () => {}, timing => timings.push(timing));
    const bytes = new TextEncoder().encode(JSON.stringify(directory));
    const streamed = new Response(new ReadableStream({
      async start(stream) {
        stream.enqueue(bytes.subarray(0, 5));
        await new Promise(resolve => setTimeout(resolve, 15));
        stage = 'body done';
        stream.enqueue(bytes.subarray(5));
        stream.close();
      },
    }));
    assert.equal((await runDirectory(streamed)).status, 'ok');
    assert.equal(stage, 'body done');
    assert.ok(timings[0].readMs >= 10 && timings[0].parseMs >= 0);
    assert.equal((await runDirectory(new Response('{"malformed"'))).status, 'malformed');
    assert.ok(timings[1].parseMs >= 0);
    const abortedBody = new Response(new ReadableStream({
      start(stream) {
        controller.signal.addEventListener('abort', () => stream.error(controller.signal.reason), { once: true });
        setTimeout(() => controller.abort(), 5);
      },
    }));
    assert.equal((await runDirectory(abortedBody, controller.signal)).status, 'timeout');
    assert.equal(timings[2].parseMs, undefined);
    assert.equal((await runDirectory(new Response(new ReadableStream({
      start(stream) { stream.error(new TypeError(payload)); },
    })))).status, 'network_error');
    assert.equal((await runDirectory(new Response(new Uint8Array(8 * 1024 * 1024 + 1)))).status, 'malformed');
    assert.equal(timings.at(-1).parseMs, undefined);

    response = () => new Response(payload, { status: 429 });
    assert.equal((await client.quote('IBM')).status, 'http_429');
    const limited = calls;
    assert.equal((await client.quote('JPM')).status, 'local_throttle');
    assert.equal(calls, limited);
    assert.equal((await probe('', mock))[0].status, 'missing_config');
    assert.equal(calls, limited);
    const bodies = [{ result: [{ symbol: 'NVDA', description: payload }] },
      { ticker: 'AAPL', name: payload }, quote];
    response = () => Response.json(bodies.shift());
    const rows = await probe(token, mock);
    assert.deepEqual(rows.map(row => row.status), ['ok', 'ok', 'ok']);
    assert.deepEqual(requests.slice(-3).map(({ url }) => new URL(url).search),
      ['?q=NVDA', '?symbol=AAPL', '?symbol=AAPL']);
    response = () => Response.json({ error: payload });
    const failed = await probe(token, mock);
    assert.ok(failed.every(row => row.status === 'provider_error'));
    assert.doesNotMatch(JSON.stringify([rows, failed, logs.slice(errors)]), /SENTINEL|https?:/);
    for (const { url, options } of requests) {
      assert.equal(new URL(url).origin, 'https://finnhub.io');
      assert.doesNotMatch(url, /SENTINEL|token=/);
      assert.equal(options.redirect, 'error');
      assert.ok(options.headers['X-Finnhub-Token'] === token);
    }
  } finally {
    Object.assign(fixture, original);
  }
}
