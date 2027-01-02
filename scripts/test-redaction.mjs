import { testWriteDiagnostics } from './test-write-diagnostics.mjs';
import { testDigest } from './test-digest.mjs';
import { testWelcome } from './test-welcome.mjs';
import { article, testNotifications } from './test-notifications.mjs';
import { ObjectId } from 'mongodb';
import { testMail } from './test-mail.mjs';
import { testMarket } from './test-market.mjs';
import { testPublicMarket } from './test-public-market.mjs';
import { testQuota } from './test-quota.mjs';
import { testFinnhub } from './test-finnhub.mjs';
import { testInsights } from './test-insights.mjs';
import { testSentiment } from './test-sentiment.mjs';
import { testAlertEngine } from './test-alert-engine.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

if (!process.argv.includes('--fixture')) {
    const targeted = process.argv.includes('--alert-engine');
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture', ...(targeted ? ['--alert-engine'] : [])], {
        env: { NODE_ENV: 'test', FINNHUB_API_KEY: 'SENTINEL_KEY', MONGODB_URI: 'mongodb://SENTINEL_HOST/test' },
        encoding: 'utf8',
    });
    assert.equal(child.status, 0, child.stderr?.replace(/SENTINEL\w*/g, '[redacted]'));
    assert.doesNotMatch(child.stdout + child.stderr, /SENTINEL/);
    process.stdout.write(child.stdout);
    if (!targeted) console.log('Offline alerts, digest, notification content, unsubscribe, mail, search, watchlist, market, account, welcome queue, ownership, session, rate limit and redaction checks passed');
    process.exit(0);
}

const address = 'SENTINEL_EMAIL@example.invalid';
const fail = async () => { throw new Error('https://SENTINEL_URL/ ' + address + ' SENTINEL_PAYLOAD'); };
const logs = [];
const outputs = [];
const requests = [];
const steps = [];
const capture = (...args) => {
    if (typeof args[0] === 'string' && args[0].startsWith('{"operation":')) {
        assert.equal(args.length, 1);
        assert.doesNotMatch(args[0], /[\r\n]|SENTINEL/);
        logs.push([JSON.parse(args[0])]);
    } else logs.push(args);
};
const modules = {
    'node:crypto': { randomUUID, createHmac, timingSafeEqual },
    'node:diagnostics_channel': { channel: () => ({ publish() {} }) },
    mongodb: { ObjectId },
    'dotenv/config': {},
    'server-only': {},
    'next/headers': { headers: async () => ({}) },
    react: { cache: fn => fn },
    '@/lib/constants': { POPULAR_STOCK_SYMBOLS: ['ABC'] },
    clsx: {}, 'tailwind-merge': {},
};
const fixture = {
    Buffer, Response, TextDecoder, URL, URLSearchParams, AbortSignal, setTimeout, clearTimeout,
    process: { env: process.env, exit: code => { fixture.exitCode = code; } },
    console: { log: capture, error: capture, warn: capture, info: capture, debug: capture },
    global: {},
    require(name) {
        assert.ok(Object.hasOwn(modules, name), 'Unexpected dependency ' + name);
        return modules[name];
    },
};

// Execute the actual modules with an explicit dependency allowlist and no network or dotenv access.
async function load(file) {
    const source = readFileSync(file, 'utf8');
    const { outputText } = ts.transpileModule(source, {
        fileName: file.endsWith(".tsx") ? file : "fixture.ts",
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    });
    const exports = {};
    await runInNewContext(outputText, { ...fixture, exports }, { filename: file });
    return exports;
}

modules['@/lib/gemini-model'] = await load('lib/gemini-model.ts');
modules['@/lib/alert-rules'] = await load('lib/alert-rules.ts');
process.stdout.write(await testAlertEngine(load) + '\n');
if (process.argv.includes('--alert-engine')) process.exit(0);

async function expectSafeFailure(promise) {
    await assert.rejects(promise, error => {
        outputs.push(error, error.stack);
        return error.message.includes(error.correlationId) && logs.at(-1)[0].correlationId === error.correlationId;
    });
}

modules['../lib/safe-error'] = modules['@/lib/safe-error'] = await load('lib/safe-error.ts');
for (const success of [true, false]) {
    const connection = { host: 'SENTINEL_HOST', name: 'SENTINEL_DB', close: async () => {} };
    modules.mongoose = { connection, connect: success ? async () => ({ connection }) : fail };
    fixture.global = {};
    const db = await load('database/mongoose.ts');
    if (success) await db.connectToDatabase();
    else {
        await expectSafeFailure(db.connectToDatabase());
        const [failure] = logs.at(-1);
        assert.equal(failure.stage, 'connection');
        assert.equal(failure.ready, false);
        assert.equal(failure.mongoCode, null);
    }

    fixture.exitCode = 0;
    const before = logs.length;
    await load('scripts/test-db.mjs');
    assert.equal(fixture.exitCode, success ? 0 : 1);
    assert.ok(logs.length > before);
}

// Exercise the real connection cache and auth getter with one transient outage.
let connections = 0;
let initializations = 0;
fixture.global = {};
modules.mongoose = {
    async connect() {
        if (++connections === 1) return fail();
        return { connection: { db: {}, getClient: () => ({}) } };
    },
};
modules['@/database/mongoose'] = await load('database/mongoose.ts');
const api = { getSession: async () => null };
const cookies = {};
modules['better-auth/next-js'] = { nextCookies: () => cookies };
modules['better-auth/adapters/mongodb'] = { mongodbAdapter(db, options) {
    assert.ok(options.client);
    assert.equal(options.transaction, true);
    return db;
} };
let profileSchema;
modules['better-auth'] = {
    betterAuth({ plugins, user }) {
        profileSchema = user;
        initializations++;
        assert.equal(plugins[0], cookies);
        return { api, $context: Promise.resolve({}) };
    },
};
const { getAuth } = modules['@/lib/better-auth/auth'] = await load('lib/better-auth/auth.ts');
assert.equal(connections, 0);
const concurrent = () => Array.from({ length: 12 }, () => getAuth());
const first = concurrent();
assert.ok(first.every(promise => promise === first[0]));
await expectSafeFailure(first[0]);
assert.equal(connections, 1);
assert.equal(initializations, 0);
const recovered = await Promise.all(concurrent());
assert.ok(recovered.every(instance => instance === recovered[0]));
assert.equal(await getAuth(), recovered[0]);
assert.equal(initializations, 1);
assert.equal(connections, 2);

modules['@/components/Header'] = {};
modules['@/lib/admin'] = { isAdmin: () => false };
modules['react/jsx-runtime'] = {};
modules['@/components/SignedInWorkspace'] = await load('components/SignedInWorkspace.tsx');
modules['next/navigation'] = { redirect(path) { throw new Error('redirect ' + path); } };
const layout = await load('app/(root)/layout.tsx');
await assert.rejects(layout.default({ children: null }), /^Error: redirect \/sign-in$/);
assert.equal(connections, 2);
modules['@/lib/access'] = await load('lib/access.ts');
modules['@/lib/constants'] = await load('lib/constants.ts');
const credentials = {
    email: address, password: 'SENTINEL_PASSWORD', fullName: 'Test User', country: 'US',
    investmentGoals: 'Growth', riskTolerance: 'Medium', preferredIndustry: 'Technology',
};

modules['@/lib/inngest/client'] = { inngest: { send: async () => {}, createFunction: (_, __, fn) => fn } };
const auth = await load('lib/actions/auth.actions.ts');
for (const success of [true, false]) {
    api.signInEmail = api.signUpEmail = api.signOut = success ? async () => ({ token: 'SENTINEL_SESSION', user: { id: 'A' } }) : fail;
    for (const action of [auth.signInWithEmail, auth.signUpWithEmail]) {
        const result = await action(credentials);
        assert.equal(result.success, success);
        outputs.push(result);
    }
    const logout = await auth.signOut();
    assert.equal(logout.success, success);
    outputs.push(logout);
}

modules['@/lib/utils'] = await load('lib/utils.ts');
let providerOK = true;
fixture.fetch = async (url, options) => {
    requests.push([url, options.headers['X-Finnhub-Token'] === 'SENTINEL_KEY']);
    return { ok: providerOK, text: async () => 'SENTINEL_BODY', json: async () => ({
        ticker: new URL(url).searchParams.get('symbol') === 'XYZ' ? 'XYZ' : undefined, name: 'Extra',
        result: [{ symbol: 'ABC', extra: 'SENTINEL_EXTRA' }], c: 42, t: Math.floor(Date.now() / 1000),
    }) };
};
modules['@/lib/finnhub-transport'] = await load('lib/finnhub-transport.ts');
await testFinnhub({ load, fixture, logs });
process.stdout.write('Finnhub diagnostics, caching, header and staging probe mocks passed\n');
modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
const news = modules['@/lib/news'] = await load('lib/news.ts');
const rows = [{ symbol: 'ABC', userId: 'A', company: 'Alpha' }, { symbol: 'ABC', userId: 'B', company: 'Beta' }];
let queries = 0;
const match = ({ userId, symbol }) => {
    queries++;
    return rows.filter(row => row.userId === userId && (!symbol || row.symbol === symbol || symbol.$in?.includes(row.symbol)));
};
modules['@/database/models/watchlist.model'] = { Watchlist: {
    db: { db: {}, readyState: 1, transaction: fn => fn({}) },
    find: filter => ({ lean: async () => match(filter) }),
    exists: async filter => match(filter).length > 0,
    deleteOne: async filter => {
        const row = match(filter)[0];
        if (row) rows.splice(rows.indexOf(row), 1);
        return { deletedCount: row ? 1 : 0 };
    },
    updateOne: async (filter, update, options) => {
        assert.ok(options.upsert);
        if (!match(filter).length) rows.push({ ...filter, ...update.$setOnInsert });
    },
} };
const pausedRules = [];
modules['@/database/models/alert.model'] = { Alert: {
    db: modules['@/database/models/watchlist.model'].Watchlist.db,
    createIndexes: async () => {},
    updateMany: async (filter, update, options) => {
        assert.ok(options.session);
        assert.equal(filter.state, 'active');
        assert.equal(update.$set.state, 'paused');
        assert.equal(update.$inc.version, 1);
        pausedRules.push(filter);
    },
} };
modules['@/lib/alert-store'] = await load('lib/alert-store.ts');
const rules = modules['@/lib/alert-rules'];
const pathsRefreshed = [];
modules['next/cache'] = { revalidatePath: path => pathsRefreshed.push(path) };
const reads = modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
modules['@/lib/insights'] = await load('lib/insights.ts');
const { groupQuotes } = await load('lib/actions/quotes.actions.ts');
const { resolveDestination } = await load('lib/auth-destination.ts');
assert.equal(resolveDestination({ intent: 'watchlist' }).destination, '/watchlist');
assert.equal(resolveDestination({ intent: 'save', symbol: 'nvda' }).destination, '/stocks/NVDA?intent=save');
assert.equal(resolveDestination({ intent: 'alert' }, 'NVDA').destination, '/stocks/NVDA?intent=alert');
for (const query of [
    {}, { intent: '' }, { intent: 'save' }, { intent: 'watchlist', symbol: 'NVDA' },
    { intent: ['save', 'save'], symbol: 'NVDA' }, { intent: 'save', symbol: ['NVDA', 'AAPL'] },
    { intent: 'alert', symbol: 'NVDA', next: '//example.invalid' },
    { intent: 'https://example.invalid' }, { intent: 'remove', symbol: 'NVDA' },
    ...['', ' NVDA', 'NVDA ', '../NVDA', 'NVDA#x', '%4EVDA', 'NVD/A', 'UNKNOWN', '//example.invalid']
        .map(symbol => ({ intent: 'alert', symbol })),
]) {
    assert.equal(resolveDestination(query).destination, '/');
    assert.equal(resolveDestination(query).context, '');
}
const market = await load('lib/actions/finnhub.actions.ts');
const watch = await load('lib/actions/watchlist.actions.ts');
const alerts = await load('lib/actions/alert.actions.ts');
assert.deepEqual(Object.keys(market), ['searchStocks']);
assert.deepEqual(Object.keys(watch), ['setWatchlistMembership']);
assert.deepEqual(Object.keys(auth).sort(), ['signInWithEmail', 'signOut', 'signUpWithEmail', 'updateNotifications']);
const sessionFor = (id, ttl = 60000) => ({
    user: { id }, session: { userId: id, expiresAt: new Date(Date.now() + ttl), token: 'SENTINEL_TOKEN' },
});
for (const session of [null, sessionFor('A', -1000), { ...sessionFor('A'), user: { id: 'B' } }]) {
    api.getSession = async () => session;
    assert.equal((await auth.updateNotifications({ dailyNews: true, earnings: true, alerts: true })).success, false);
    for (const action of Object.values(alerts)) await assert.rejects(action(), /redirect \/sign-in/);
    await assert.rejects(reads.getWatchlist(), /redirect \/sign-in/);
    await assert.rejects(reads.isSymbolInWatchlist('ABC'), /redirect \/sign-in/);
    assert.equal((await watch.setWatchlistMembership('ABC', true)).code, 'SESSION_REQUIRED');
    assert.equal((await market.searchStocks('ABC')).status, 'signed_out');
    await assert.rejects(groupQuotes('Financial'), /redirect \/sign-in/);
}
assert.equal(queries, 0);
api.getSession = async () => sessionFor('A');
const [up, down] = rules.percentPreset;
await testWriteDiagnostics({ load, modules, logs, outputs, rule: up });
assert.equal(rules.parseRule(up).threshold, 3);
assert.equal(rules.parseRule(down).direction, 'below');
for (const threshold of [0, -1, Infinity, NaN, -Infinity, '3', null, 101]) {
    assert.equal((await alerts.createAlert('ABC', { ...down, threshold })).code, 'INVALID_INPUT');
}
for (const extra of [{ kind: 'volume' }, { userId: 'B' }, { cooldownMinutes: 0 }, { cooldownMinutes: 10081 }]) {
    assert.equal((await alerts.createAlert('ABC', { ...up, ...extra })).code, 'INVALID_INPUT');
}
for (const input of ['https://example.invalid/', '//example.invalid', { $ne: null }, 'x'.repeat(100)]) {
    await expectSafeFailure(market.searchStocks(input));
    assert.equal((await watch.setWatchlistMembership(input, true)).code, 'INVALID_INPUT');
}
assert.equal(requests.length, 0);
assert.equal(queries, 0);
assert.equal((await auth.signUpWithEmail({ ...credentials, email: 'https://example.invalid' })).success, false);
for (providerOK of [false, true]) {
    const stocks = await market.searchStocks('ABC');
    const list = await reads.getWatchlist('B');
    assert.equal(list.length, 1);
    assert.equal(list[0].company, 'Alpha');
    outputs.push(stocks, list);
    assert.equal(stocks.status, providerOK ? 'results' : 'outage');
    assert.equal(stocks.stocks.length, providerOK ? 1 : 0);
    assert.equal(list[0].currentPrice, providerOK ? 42 : undefined);
}
assert.equal((await watch.setWatchlistMembership('abc', false, 'B')).added, false);
assert.equal(await reads.isSymbolInWatchlist('ABC'), false);
assert.equal(pausedRules[0].userId, 'A');
assert.equal(pausedRules[0].symbol, 'ABC');
api.getSession = async () => sessionFor('B');
assert.equal(await reads.isSymbolInWatchlist('ABC'), true);
assert.equal((await reads.getWatchlist('A'))[0].company, 'Beta');
assert.equal((await watch.setWatchlistMembership('XYZ', true, 'A')).added, true);
assert.equal(rows.at(-1).userId, 'B');
api.getSession = fail;
assert.equal((await watch.setWatchlistMembership('ABC', true)).code, 'SESSION_UNAVAILABLE');
api.getSession = async () => sessionFor('A');
providerOK = false;
assert.equal((await news.getNews()).status, 'unavailable');
fixture.fetch = fail;
assert.equal((await news.getNews(['ABC'])).status, 'unavailable');
assert.ok(requests.length >= 7 && requests.every(([url, valid]) => valid && !url.includes('token=')));
assert.equal((await watch.setWatchlistMembership('ABC', 'false')).code, 'INVALID_INPUT');
const originalClient = modules['@/lib/finnhub'];
modules['@/lib/finnhub'] = { ...originalClient, finnhub: {
    ...originalClient.finnhub,
    profile: async ticker => ticker === 'NVDA' ? { ticker, name: 'NVIDIA Corporation' } : {},
    search: async query => ({ result: query === 'CAP' ? [
        ...Array.from({ length: 17 }, (_, i) => ({ symbol: 'CAP' + i })),
        { symbol: 'CAP' },
    ] : [
        ...Array(18).fill({ symbol: ' jpm ', displaySymbol: 'JPM', description: 'JPMorgan Chase' }),
        { symbol: 'JPM.DE', displaySymbol: 'JPM', description: 'JPMorgan Chase', exchange: 'XETRA' },
        { symbol: 'NVDA', description: 'NVIDIA Corporation' },
    ] }),
} };
const mockMarket = modules['@/lib/finnhub'];
mockMarket.finnhubResults = {
    profile: async symbol => ({ status: 'ok', data: await mockMarket.finnhub.profile(symbol) }),
    search: async symbol => ({ status: 'ok', data: await mockMarket.finnhub.search(symbol) }),
};
const reload = modules['@/lib/watchlist'] = await load('lib/watchlist.ts');
const { searchStocks } = await load('lib/actions/finnhub.actions.ts');
const { setWatchlistMembership: save } = await load('lib/actions/watchlist.actions.ts');
const owners = ['first', 'second', 'first'];
api.getSession = async () => sessionFor(owners.shift());
await Promise.all([save(' jpm ', true), save('JPM', true), save('JPM', true)]);
assert.equal(rows.filter(row => row.symbol === 'JPM').length, 2);
api.getSession = async () => sessionFor('first');
await save('nvda', true);
assert.equal(rows.find(row => row.symbol === 'NVDA').company, 'NVIDIA Corporation');
assert.equal(rows.find(row => row.symbol === 'JPM').company, 'JPMorgan Chase');
const { stocks: matches } = await searchStocks('  jpm  ');
const { stocks: capped } = await searchStocks('CAP');
assert.equal(capped.length, 15);
assert.equal(capped[0].symbol, 'CAP');
assert.deepEqual(Array.from(matches, stock => stock.symbol), ['JPM', 'JPM.DE', 'NVDA']);
assert.equal(matches[0].exchange, 'NYSE');
assert.equal(matches[1].exchange, 'XETRA');
assert.equal(matches[2].exchange, 'NASDAQ');
assert.equal(capped[0].exchange, 'Unavailable');
assert.deepEqual(Array.from(matches, stock => stock.isInWatchlist), [true, false, true]);
await Promise.all([save('JPM', false), save('JPM', false)]);
await save('NVDA', false);
assert.equal((await reload.getWatchlist()).length, 0);
assert.ok(pathsRefreshed.includes('/watchlist') && pathsRefreshed.includes('/stocks/NVDA'));
api.getSession = async () => sessionFor('second');
assert.equal(await reload.isSymbolInWatchlist('JPM'), true);
const nvda = (await searchStocks('NVDA')).stocks[0];
assert.equal(nvda.symbol, 'NVDA');
assert.equal(nvda.isInWatchlist, false);
await save('JPM', false);
modules['@/lib/finnhub'] = originalClient;
modules['@/lib/watchlist'] = reads;
api.getSession = fail;
await testPublicMarket({ load, modules, fixture });
api.getSession = async () => sessionFor('A');
await testQuota({ load, modules, fixture });
await testMarket({ load, modules, fixture });
await testInsights({ load, modules, fixture });
const config = (await load('next.config.ts')).default;
assert.equal(config.env, undefined);
assert.equal(config.publicRuntimeConfig, undefined);
delete process.env.FINNHUB_API_KEY;
const count = requests.length;
assert.equal((await market.searchStocks('ABC')).status, 'outage');
const suggestions = await market.searchStocks();
assert.equal(suggestions.status, 'outage');
assert.deepEqual(Array.from(suggestions.stocks, row => row.symbol), ['AAPL', 'NVDA', 'JPM']);
const offline = await market.searchStocks('NVIDIA');
assert.equal(offline.status, 'outage');
assert.deepEqual(Array.from(offline.stocks, row => row.symbol), ['NVDA']);
assert.equal((await market.searchStocks('NVDIA')).stocks.length, 0);
assert.equal(requests.length, count);

// Background jobs have a private, projected reader independent of interactive cookies.
api.getSession = fail;
process.env.MAIL_APP_URL = 'https://app.example.invalid';
process.env.MAIL_UNSUBSCRIBE_SECRET = randomUUID();
const writes = [];
const user = { _id: 'B', name: 'Beta', email: address, token: 'SENTINEL_PRIVATE', dailyNews: true, alerts: true, earnings: true };
const collection = {
    find: filter => ({ toArray: async () => [
        user, { _id: 'legacy', email: address, name: 'Legacy' },
    ].filter(row => row.dailyNews === filter.dailyNews) }),
    findOne: async filter => Object.entries(filter).every(([key, value]) => user[key] === value) ? user : null,
    updateOne: async (filter, update) => {
        assert.equal(filter._id, user._id);
        writes.push(update);
        Object.assign(user, update.$set);
        return { matchedCount: 1 };
    },
};
modules['@/database/mongoose'] = { connectToDatabase: async () => ({
    connection: { db: { collection: () => collection } },
}) };
modules['@/lib/nodemailer/outcomes'] = await load('lib/nodemailer/outcomes.ts');
modules['@/lib/nodemailer/config'] = await load('lib/nodemailer/config.ts');
modules['@/lib/schedule-readiness'] = await load('lib/schedule-readiness.ts');
modules['@/lib/notification-preferences'] = await load('lib/notification-preferences.ts');
const recipients = modules['@/lib/inngest/recipients'] = await load('lib/inngest/recipients.ts');
const dailyRecipients = await recipients.getAllUsersForNewsEmail();
assert.equal(dailyRecipients.length, 1);
const [recipient] = dailyRecipients;
assert.deepEqual(Object.keys(recipient).sort(), ['email', 'id', 'name', 'preferenceId']);
assert.equal(recipient.id, 'B');
assert.deepEqual(await recipients.getRecipientSymbols(recipient.id), ['ABC', 'XYZ']);
await testMail({ load, modules, fixture, outputs, address });
modules['@/lib/sentiment'] = await load('lib/sentiment.ts');
await testSentiment({ load, modules, fixture });
modules['@/lib/inngest/prompts'] = await load('lib/inngest/prompts.ts');
modules['@/lib/inngest/digest'] = await load('lib/inngest/digest.ts');
await testWelcome({ load, modules, fixture, address, expectSafeFailure });
const jobs = await load('lib/inngest/functions.ts');
const step = { run: (id, fn) => { steps.push(id); return fn(); } };
const event = { data: { email: address, name: 'Fixture' } };
assert.equal((await jobs.sendSignUpEmail({ event, step })).status, 'skipped');
await testNotifications({ load, modules, address, user, writes });
assert.equal((await recipients.getAllUsersForNewsEmail()).length, 0);
await testDigest({ load, modules, fixture, article, steps });

// Exercise a real Better Auth cookie lifecycle with an isolated, in-memory database.
const { betterAuth } = await import('better-auth');
const { memoryAdapter } = await import('better-auth/adapters/memory');
const store = { user: [], session: [], account: [], verification: [] };
const local = betterAuth({
    user: profileSchema,
    database: memoryAdapter(store),
    baseURL: 'http://localhost:3000',
    secret: randomUUID() + randomUUID(),
    emailAndPassword: { enabled: true },
    telemetry: { enabled: false },
    logger: { disabled: true },
});
const body = { email: 'owner@example.invalid', password: randomUUID() };
const sender = modules['@/lib/inngest/client'].inngest;
sender.send = fail;
api.signUpEmail = local.api.signUpEmail;
const signup = { ...credentials, ...body, dailyNews: true, earnings: false, alerts: true };
assert.equal((await auth.signUpWithEmail(signup)).success, true);
const owner = store.user[0];
assert.equal(owner.welcomeState, 'pending');
for (const field of ['country', 'investmentGoals', 'riskTolerance', 'preferredIndustry', 'dailyNews', 'earnings', 'alerts']) {
    assert.equal(owner[field], signup[field]);
}
assert.equal((await auth.signUpWithEmail({ ...signup, country: 'IN', alerts: false })).success, false);
assert.equal(store.user.length, 1);
assert.equal(store.user[0].country, 'US');
assert.equal(store.user[0].alerts, true);
api.signUpEmail = async () => ({ token: null, user: { id: owner.id } });
assert.equal((await auth.signUpWithEmail(signup)).success, false);

// Simulate a queue outage, a worker crash after acceptance, then competing retries.
const record = { ...owner, _id: owner.id };
let lostAck = true;
const users = {
    async findOneAndUpdate(filter, update) {
        if (record.welcomeState !== filter.welcomeState ||
            record.welcomeLease > filter.$or[1].welcomeLease.$lte) return null;
        Object.assign(record, update.$set);
        return record;
    },
    async updateOne(filter, update) {
        assert.equal(filter._id, owner.id);
        assert.equal(filter.welcomeLease, record.welcomeLease);
        if (lostAck) { lostAck = false; return fail(); }
        Object.assign(record, update.$set);
        return { matchedCount: 1 };
    },
};
modules['@/database/mongoose'] = { connectToDatabase: async () => ({
    connection: { db: { collection: () => users } },
}) };
const { reconcileWelcomes } = await load('lib/inngest/welcome.ts');
await expectSafeFailure(reconcileWelcomes());
assert.equal(record.welcomeState, 'pending');
assert.equal((await reconcileWelcomes()).queued, 0);
const accepted = new Set();
sender.send = async event => {
    assert.equal(event.name, 'app/user.created');
    assert.equal(event.data.userId, owner.id);
    assert.deepEqual(Object.keys(event.data), ['userId']);
    accepted.add(event.id);
};
record.welcomeLease = new Date(0);
await expectSafeFailure(reconcileWelcomes());
record.welcomeLease = new Date(0);
const retries = await Promise.all([reconcileWelcomes(), reconcileWelcomes()]);
assert.equal(retries.reduce((sum, r) => sum + r.queued, 0), 1);
assert.equal(record.welcomeState, 'queued');
assert.deepEqual([...accepted], ['welcome-' + owner.id]);
assert.equal((await reconcileWelcomes()).queued, 0);
let cookie;
api.signInEmail = async ({ body }) => {
    const response = await local.api.signInEmail({ body, asResponse: true });
    cookie = response.headers.get('set-cookie').split(';')[0];
    return response.json();
};
const login = await auth.signInWithEmail(body);
assert.equal(login.success, true);
assert.deepEqual(Object.keys(login), ['success']);
const headers = new Headers({ cookie });
modules['next/headers'].headers = async () => headers;
api.getSession = local.api.getSession;
api.signOut = local.api.signOut;
const { getSession } = modules['@/lib/better-auth/auth'];
const refreshed = await getSession();
assert.equal(refreshed.user.email, body.email);
assert.equal(refreshed.user.id, owner.id);
assert.equal(refreshed.notifications.dailyNews, true);
api.updateUser = local.api.updateUser;
const updated = { dailyNews: false, earnings: true, alerts: false };
assert.equal((await auth.updateNotifications({ ...updated, dailyNews: 'false' })).success, false);
assert.equal((await auth.updateNotifications({ ...updated, id: 'B', country: 'IN' })).success, true);
assert.deepEqual({ ...(await getSession()).notifications }, updated);
assert.equal(store.user[0].country, 'US');
assert.equal(store.user[0].id, owner.id);
assert.equal(store.user[0].welcomeState, 'pending');
assert.equal('session' in refreshed, false);
assert.equal((await getSession()).user.id, refreshed.user.id);
assert.equal((await auth.signOut()).success, true);
assert.equal(await getSession(), null);
await assert.rejects(reads.getWatchlist(), /redirect \/sign-in/);

assert.equal((await auth.signInWithEmail(body)).success, true);
modules['next/headers'].headers = async () => new Headers({ cookie });
assert.deepEqual({ ...(await getSession()).notifications }, updated);
assert.equal((await auth.signOut()).success, true);
api.getSession = async () => sessionFor('legacy');
assert.deepEqual({ ...(await getSession()).notifications }, { dailyNews: false, earnings: false, alerts: false });

api.getSession = async () => sessionFor('rate-test');
for (let i = 0; i < 30; i++) await watch.setWatchlistMembership('TEST', false);
assert.equal((await watch.setWatchlistMembership('TEST', false)).code, 'RATE_LIMITED');
api.getSession = async () => sessionFor('B');
assert.equal((await watch.setWatchlistMembership('XYZ', false)).added, false);

for (const [entry] of logs) {
    if (entry.operation === 'sentiment.batch') {
        assert.deepEqual(Object.keys(entry).sort(), ['attempts', 'counts', 'elapsedMs', 'inputs', 'operation']);
        assert.ok([0, 1, 2].includes(entry.attempts));
        assert.ok(entry.elapsedMs >= 0 && entry.inputs > 0 && entry.inputs <= 12);
        assert.equal(Object.values(entry.counts).reduce((a, b) => a + b, 0), entry.inputs);
        assert.ok(Object.keys(entry.counts).every(key => /^(scored|no_evidence|malformed|quota|access_denied|model_unavailable|server_error|timeout|network|request_rejected|blocked|truncated|missing_key)$/.test(key)));
        continue;
    }
    if (typeof entry === 'string' && entry.startsWith('OK:')) continue;
    const diagnostic = ['alert.write', 'watchlist.set', 'database.connect'].includes(entry.operation);
    assert.deepEqual(Object.keys(entry).sort(), diagnostic
        ? ['code', 'correlationId', 'mongoCode', 'operation', 'ready', 'stage']
        : ['code', 'correlationId', 'operation']);
    assert.match(entry.correlationId, /^[a-f0-9-]{36}$/);
}
assert.doesNotMatch(inspect({ logs, outputs, requests, steps, config }, { depth: null }), /SENTINEL/);
