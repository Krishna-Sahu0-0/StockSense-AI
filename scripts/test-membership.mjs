import assert from 'node:assert/strict';

// Runs last against the disposable replica set so we can disconnect Mongoose
// and still inspect the collection through the independent MongoDB client.
export async function testMembership({ load, modules, mongoose, db }) {
  const originalFetch = globalThis.fetch;
  const originalMarket = globalThis.stockSenseMarket;
  const originalKey = process.env.FINNHUB_API_KEY;
  const rows = db.collection('watchlists');
  const key = { userId: 'directory-owner', symbol: 'AAPL' };
  let owner = key.userId;
  let mode = 'directory';
  let calls = 0;
  modules['@/lib/better-auth/auth'] = { getSession: async () => ({ user: { id: owner } }) };
  modules['@/lib/utils'] = {};
  process.env.FINNHUB_API_KEY = 'fixture';
  globalThis.fetch = async url => {
    calls++;
    const path = new URL(url).pathname;
    if (mode === 'limited') return new Response(null, { status: 429 });
    if (mode === 'down' || (mode === 'directory' && path.endsWith('/profile2'))) {
      return new Response('SENTINEL_PROVIDER', { status: 403 });
    }
    if (path.endsWith('/profile2')) return Response.json({});
    if (path.endsWith('/search')) return Response.json({ result: [{ symbol: 'AAPL.DE', description: 'Other' }] });
    return Response.json([{ symbol: 'AAPL', currency: 'USD', description: 'Apple Inc.' }]);
  };
  function freshAction() {
    // Route module reloads normally share this cache. Simulate a cold process.
    delete globalThis.stockSenseMarket;
    load('lib/finnhub-transport');
    load('lib/finnhub');
    load('lib/watchlist');
    return load('lib/actions/watchlist.actions').setWatchlistMembership;
  }
  try {
    let save = freshAction();
    const results = await Promise.all(Array.from({ length: 6 }, () => save(' aapl ', true, 'Forged')));
    assert.ok(results.every(result => result.ok && result.added));
    assert.equal(await rows.countDocuments(key), 1);
    assert.equal((await rows.findOne(key)).company, 'Apple Inc.');
    mode = 'down';
    owner = 'cached-owner';
    assert.ok((await save('AAPL', true)).ok);
    assert.equal(await rows.countDocuments({ ...key, userId: owner }), 1);
    save = freshAction();
    owner = key.userId;
    const before = calls;
    for (owner of ['', ' ', ' directory-owner ', { $ne: null }]) {
      assert.equal((await save('AAPL', false)).code, 'SESSION_REQUIRED');
    }
    owner = key.userId;
    assert.equal((await save('AAPL/', false)).code, 'INVALID_INPUT');
    assert.equal(await rows.countDocuments(key), 1);
    assert.ok((await save('AAPL', true)).ok);
    for (let i = 0; i < 2; i++) assert.deepEqual(await save('AAPL', false), { ok: true, added: false });
    assert.equal(calls, before);
    assert.equal(await rows.countDocuments(key), 0);
    assert.equal(await rows.countDocuments({ ...key, userId: 'cached-owner' }), 1);
    const snapshot = await rows.find().toArray();
    assert.deepEqual(await save('AAPL', true, 'Forged'), { ok: false, code: 'PROVIDER_UNAVAILABLE' });
    mode = 'unknown';
    // In the same process an unavailable directory stays unavailable during
    // its cooldown. A fresh directory can distinguish an unlisted symbol.
    assert.equal((await save('UNKNOWN', true, 'AAPL')).code, 'PROVIDER_UNAVAILABLE');
    save = freshAction();
    assert.equal((await save('UNKNOWN', true, 'AAPL')).code, 'UNVERIFIED_SYMBOL');
    mode = 'limited';
    save = freshAction();
    assert.equal((await save('AAPL', true)).code, 'RATE_LIMITED');
    assert.deepEqual(await rows.find().toArray(), snapshot);
    await mongoose.disconnect();
    const failure = await save('IBM', true);
    assert.deepEqual(failure, { ok: false, code: 'DATABASE_ERROR', reference: failure.reference });
    assert.match(failure.reference, /^[a-f0-9-]{36}$/);
    assert.deepEqual(await rows.find().toArray(), snapshot);
    console.log('Watchlist directory fallback, concurrency, ownership, outages, validation and disconnect passed');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalMarket === undefined) delete globalThis.stockSenseMarket;
    else globalThis.stockSenseMarket = originalMarket;
    if (originalKey === undefined) delete process.env.FINNHUB_API_KEY;
    else process.env.FINNHUB_API_KEY = originalKey;
  }
}
