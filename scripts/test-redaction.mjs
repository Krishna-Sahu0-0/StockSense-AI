import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

if (!process.argv.includes('--fixture')) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--fixture'], {
        env: { FINNHUB_API_KEY: 'SENTINEL_KEY', MONGODB_URI: 'mongodb://SENTINEL_HOST/test' },
        encoding: 'utf8',
    });
    assert.equal(child.status, 0, child.stderr?.replace(/SENTINEL\w*/g, '[redacted]'));
    assert.doesNotMatch(child.stdout + child.stderr, /SENTINEL/);
    console.log('Offline auth and redaction checks passed');
    process.exit(0);
}

const address = 'SENTINEL_EMAIL@example.invalid';
const fail = async () => { throw new Error('https://SENTINEL_URL/ ' + address + ' SENTINEL_PAYLOAD'); };
const logs = [];
const outputs = [];
const requests = [];
const steps = [];
const capture = (...args) => logs.push(args);
const modules = {
    'node:crypto': { randomUUID },
    'dotenv/config': {},
    'server-only': {},
    'next/headers': { headers: async () => ({}) },
    react: { cache: fn => fn },
    '@/lib/constants': { POPULAR_STOCK_SYMBOLS: ['ABC'] },
    '@/lib/utils': { getDateRange: () => ({}), getFormattedTodayDate: () => 'today' },
};
const fixture = {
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
    const db = modules['../database/mongoose'] = await load('database/mongoose.ts');
    if (success) await db.connectToDatabase();
    else await expectSafeFailure(db.connectToDatabase());
    for (const file of ['scripts/test-db.ts', 'scripts/test-db.mjs']) {
        fixture.exitCode = 0;
        const before = logs.length;
        await load(file);
        assert.equal(fixture.exitCode, success ? 0 : 1);
        assert.ok(logs.length > before);
    }
}

// Exercise the real connection cache and auth getter with one transient outage.
let connections = 0;
let initializations = 0;
fixture.global = {};
modules.mongoose = {
    async connect() {
        if (++connections === 1) return fail();
        return { connection: { db: {} } };
    },
};
modules['@/database/mongoose'] = await load('database/mongoose.ts');
const api = { getSession: async () => null };
const cookies = {};
modules['better-auth/next-js'] = { nextCookies: () => cookies };
modules['better-auth/adapters/mongodb'] = { mongodbAdapter: db => db };
modules['better-auth'] = {
    betterAuth({ plugins }) {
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
modules['react/jsx-runtime'] = {};
modules['next/navigation'] = { redirect(path) { throw new Error('redirect ' + path); } };
const layout = await load('app/(root)/layout.tsx');
await assert.rejects(layout.default({ children: null }), /^Error: redirect \/sign-in$/);
assert.equal(connections, 2);
api.getSession = fail;

modules['@/lib/inngest/client'] = { inngest: { send: async () => {}, createFunction: (_, __, fn) => fn } };
const auth = await load('lib/actions/auth.actions.ts');
for (const success of [true, false]) {
    api.signInEmail = api.signUpEmail = api.signOut = success ? async () => ({ token: 'SENTINEL_SESSION' }) : fail;
    for (const action of [auth.signInWithEmail, auth.signUpWithEmail]) {
        const result = await action({ email: address, password: 'SENTINEL_PASSWORD' });
        assert.equal(result.success, success);
        outputs.push(result);
    }
    outputs.push(await auth.signOut());
}

let providerOK = true;
fixture.fetch = async (url, options) => {
    requests.push([url, options.headers['X-Finnhub-Token'] === 'SENTINEL_KEY']);
    return { ok: providerOK, text: async () => 'SENTINEL_BODY', json: async () => ({
        result: [{ symbol: 'ABC', extra: 'SENTINEL_EXTRA' }], c: 42,
    }) };
};
modules['@/lib/finnhub'] = await load('lib/finnhub.ts');
const market = modules['@/lib/actions/finnhub.actions'] = await load('lib/actions/finnhub.actions.ts');
modules['@/database/mongoose'] = { connectToDatabase: async () => ({
    connection: { db: { collection: () => ({ findOne: async () => ({ id: '1' }) }) } },
}) };
modules['@/database/models/watchlist.model'] = { Watchlist: {
    find: () => ({ lean: async () => [{ symbol: 'ABC', userId: '1' }] }),
} };
const watch = modules['@/lib/actions/watchlist.actions'] = await load('lib/actions/watchlist.actions.ts');
for (providerOK of [true, false]) {
    const stocks = await market.searchStocks('ABC');
    const list = await watch.getWatchlistByEmail(address);
    outputs.push(stocks, list);
    assert.equal(stocks.length, providerOK ? 1 : 0);
    assert.equal(list[0].currentPrice, providerOK ? 42 : undefined);
}
await expectSafeFailure(watch.toggleWatchlist('ABC', 'ABC'));
await expectSafeFailure(market.getNews());
fixture.fetch = fail;
modules['@/lib/finnhub'].fetchJSON = (await load('lib/finnhub.ts')).fetchJSON;
await expectSafeFailure(market.getNews(['ABC']));
assert.ok(requests.length >= 7 && requests.every(([url, valid]) => valid && !url.includes('token=')));
const config = (await load('next.config.ts')).default;
assert.equal(config.env, undefined);
assert.equal(config.publicRuntimeConfig, undefined);
delete process.env.FINNHUB_API_KEY;
const count = requests.length;
assert.equal((await market.searchStocks('ABC')).length, 0);
assert.equal(requests.length, count);

modules['@/lib/actions/user.actions'] = { getAllUsersForNewsEmail: async () => [{ email: address }] };
modules['@/lib/nodemailer'] = { sendWelcomeEmail: fail, sendNewsSummaryEmail: fail };
modules['@/lib/inngest/prompts'] = { PERSONALIZED_WELCOME_EMAIL_PROMPT: '', NEWS_SUMMARY_EMAIL_PROMPT: '' };
const jobs = await load('lib/inngest/functions.ts');
const step = {
    run: (id, fn) => { steps.push(id); return fn(); },
    ai: { models: { gemini: () => ({}) }, infer: async id => { steps.push(id); return {}; } },
};
const event = { data: { email: address } };
await expectSafeFailure(jobs.sendSignUpEmail({ event, step }));
outputs.push(await jobs.sendDailyNewsSummary({ step }));
step.ai.infer = fail;
await expectSafeFailure(jobs.sendSignUpEmail({ event, step }));
outputs.push(await jobs.sendDailyNewsSummary({ step }));

for (const [entry] of logs) {
    if (typeof entry === 'string' && entry.startsWith('OK:')) continue;
    assert.deepEqual(Object.keys(entry).sort(), ['code', 'correlationId', 'operation']);
    assert.match(entry.correlationId, /^[a-f0-9-]{36}$/);
}
assert.doesNotMatch(inspect({ logs, outputs, requests, steps, config }, { depth: null }), /SENTINEL/);
