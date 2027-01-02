import denied from './loopback-only.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { subscribe } from 'node:diagnostics_channel';
import { once } from 'node:events';
import { existsSync, mkdtempDisposableSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { chromium } from 'playwright';
import { account, exerciseAdministration, exerciseAppearance, exerciseSessions, exerciseMembership, exerciseNotifications, exercisePartialNews,
    exerciseSearch, exerciseWatchlist, exerciseWidgets, installProviders } from './release-fixtures.mjs';

for (const file of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    assert.ok(!existsSync(file), 'Run in a clean checkout without local environment files');
}
const temp = mkdtempDisposableSync(join(tmpdir(), 'stocksense-release-'));
const cli = process.env.INNGEST_CLI || 'inngest';
const executablePath = process.env.RELEASE_CHROME;
const port = 30000 + Math.floor(Math.random() * 10000);
const host = '127.0.0.1';
const base = 'http://' + host + ':' + port;
const dev = 'http://' + host + ':' + (port + 1);
const member = host + ':' + (port + 2);
const uri = 'mongodb://' + member + '/release';
const client = new MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 30000 });
const secret = () => randomBytes(32).toString('hex');
const captured = [];
subscribe('stocksense.mail.capture', message => captured.push(message));
const children = [];
let browser, server;
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date());
const tomorrow = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
const report = { symbol: 'JPM', date: tomorrow, year: Number(tomorrow.slice(0, 4)), quarter: 1 };
const calls = installProviders(report);

// Only pass OS settings and disposable configuration to Next and local services.
for (const key of Object.keys(process.env)) {
    if (!/^(path|pathext|systemroot|windir|comspec|home|userprofile|temp|tmp|tmpdir|localappdata|appdata|lang|display)$/i.test(key)) {
        delete process.env[key];
    }
}
const epoch = Math.floor(Date.now() / 1000);
const session = { opensAt: epoch - 3600, closesAt: epoch + 3600 };
Object.assign(process.env, {
    ALERT_SESSION_WINDOWS: JSON.stringify([{ ...session, symbols: ['JPM'] }]),
    NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', CI: 'true', MAIL_TRANSPORT: 'capture',
    MONGODB_URI: uri + '?replicaSet=release', BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: secret(),
    MAIL_APP_URL: 'https://example.invalid', MAIL_UNSUBSCRIBE_SECRET: secret(),
    FINNHUB_API_KEY: 'fixture', GEMINI_API_KEY: 'fixture', FINNHUB_EARNINGS: 'true',
    ALERT_SCHEDULE_ENABLED: 'true', EARNINGS_REMINDERS_ENABLED: 'true',
    INNGEST_DEV: '1', INNGEST_BASE_URL: dev, INNGEST_EVENT_KEY: 'local', INNGEST_SERVE_HOST: base,
    INNGEST_DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1',
});

async function start(command, args) {
    const child = spawn(command, args, { cwd: temp.path, windowsHide: true, stdio: 'ignore' });
    children.push(child);
    await once(child, 'spawn');
}

async function waitFor(label, condition) {
    for (let attempt = 0; attempt < 180; attempt++) {
        if (children.some(child => child.exitCode !== null)) throw new Error('Local service exited during ' + label);
        if (await condition()) return;
        await delay(250);
    }
    throw new Error('Timed out during ' + label);
}

async function emit(name, data) {
    const response = await fetch(dev + '/e/local', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, data }),
    });
    assert.ok(response.ok, name);
}

async function run() {
    await start('mongod', ['--dbpath', temp.path, '--bind_ip', host, '--port', String(port + 2),
        '--replSet', 'release', '--wiredTigerCacheSizeGB', '0.25', '--logpath', join(temp.path, 'mongo.log')]);
    await client.connect();
    const db = client.db();
    const admin = db.admin();
    assert.equal((await admin.command({ serverStatus: 1 })).pid, children[0].pid);
    await admin.command({ replSetInitiate: { _id: 'release', members: [{ _id: 0, host: member }] } });
    await waitFor('primary', async () => (await admin.command({ hello: 1 })).isWritablePrimary);
    const { default: next } = await import('next');
    const app = next({ dev: false, hostname: host, port });
    await app.prepare();
    server = createServer(app.getRequestHandler()).listen(port, host);
    await once(server, 'listening');
    browser = await chromium.launch({ executablePath });
    await exerciseAppearance(browser, base);
    calls.add('dashboard outage');
    const alice = await account(browser, base, 'alice', true, calls);
    const bob = await account(browser, base, 'bob', false);
    console.log('Both accounts signed up, persisted and denied admin access');
    // Measure from the last account reload, after the dashboard recovery window.
    await delay(61000);
    await exerciseSearch(alice, base, calls);
    await bob.goto(base + '/');
    await bob.getByText('8 of 8').waitFor();
    const bobCookies = await bob.context().cookies();
    await bob.context().clearCookies();
    await bob.keyboard.press('Control+k');
    await bob.getByText('Your session ended.').waitFor();
    await bob.getByRole('link', { name: 'Sign in', exact: true }).click();
    await bob.waitForURL(base + '/sign-in');
    assert.equal(denied.length, 0);
    console.log('Search keyboard, mobile, fallback, retry, navigation and ended session passed');
    await bob.context().addCookies(bobCookies);
    // The process PID and loopback replica set were checked before starting Next.
    // Only the disposable release database may receive this deliberate conflict.
    assert.equal(db.databaseName, 'release');
    const alerts = db.collection('alerts');
    await alerts.createIndex({ releaseFixture: 1 }, { name: 'unique_active_rule' });
    await exerciseMembership(alice, bob, base, db);
    const activeIndex = (await alerts.indexes()).find(index => index.name === 'unique_active_rule');
    assert.equal(activeIndex.unique, true);
    assert.deepEqual(activeIndex.partialFilterExpression, { state: 'active' });
    // Both removal controls now exercise reloads and lost-response recovery.
    // Give the subsequent flows a fresh per-owner read window.
    await delay(61000);
    await exerciseWatchlist(alice, bob, base);
    console.log('Two accounts, session reloads, admin denial, search, ownership, alerts, sentiment and quote outage passed');
    if (process.argv.includes('--search-only')) return;

    await start(cli, ['dev', '--host', host, '--port', String(port + 1), '--no-discovery', '--no-poll',
        '--connect-gateway-port', String(port + 3), '--connect-gateway-grpc-port', String(port + 4),
        '--connect-executor-grpc-port', String(port + 5)]);
    await waitFor('local Inngest', () => fetch(dev + '/health').then(r => r.ok, () => false));
    const sync = await fetch(base + '/api/inngest', { method: 'PUT' });
    assert.ok(sync.ok, 'Local sync failed ' + sync.status);
    const user = await db.collection('user').findOne({ email: 'alice@example.invalid' });
    const userId = String(user._id);
    const rule = await alerts.findOne({ userId, symbol: 'JPM' });
    assert.deepEqual([rule.kind, rule.direction, rule.threshold, rule.cooldownMinutes, rule.state],
        ['percent', 'above', 3, 60, 'active']);
    assert.equal(await alerts.countDocuments({ userId }), 1);
    const now = Math.floor(Date.now() / 1000);
    const evaluate = (price, quotedAt) => emit('app/alerts.evaluate', {
        id: String(rule._id), version: rule.version,
        observation: { symbol: 'JPM', session,
            quote: { price, quotedAt, previousClose: 100 } },
    });
    await evaluate(100, now - 1);
    await waitFor('baseline', () => db.collection('alerts').findOne({ _id: rule._id, 'evaluation.inside': true }));
    await evaluate(103, now);
    await emit('app/user.created', { userId });
    await emit('app/send.daily.news', {});
    await emit('app/earnings.remind', { event: report, userId });
    await waitFor('captured messages', () => captured.filter(mail => mail.to === user.email).length >= 4);
    const mail = captured.filter(item => item.to === user.email);
    assert.equal(mail.length, 4);
    assert.ok(mail.some(item => item.subject.includes('earnings expected')));
    assert.ok(mail.some(item => item.subject.includes('market alert')));
    assert.ok(mail.some(item => item.subject.includes('Welcome')));
    const digest = mail.find(item => item.subject.includes('Market news summary'));
    assert.ok(digest.text.includes('JPM wins a contract') && digest.html.includes('JPM · positive'));
    assert.ok(digest.text.includes('https://example.invalid/article'));
    assert.ok(digest.html.includes('href="https://example.invalid/article"'));
    assert.ok(calls.has('AI outage') && calls.has('sentiment') && !calls.has('unexpected'));
    const link = digest.text.split('\n').find(line => line.startsWith('https://example.invalid/unsubscribe?'));
    const local = base + '/unsubscribe' + new URL(link).search;
    assert.ok((await fetch(local)).ok);
    assert.ok(await db.collection('user').findOne({ _id: user._id, dailyNews: true }));
    const body = new URL(link).searchParams;
    body.set('confirm', 'yes');
    const response = await fetch(base + '/unsubscribe', { method: 'POST', headers: { Origin: process.env.MAIL_APP_URL }, body });
    assert.ok(response.ok);
    assert.ok(await db.collection('user').findOne({ _id: user._id, dailyNews: false, alerts: true, earnings: true }));
    assert.equal(denied.length, 0);
    console.log('Local Inngest sync, captured welcome, alert, earnings, fallback digest and confirmed unsubscribe passed');
    const beforePreferences = captured.length;
    const schedule = process.env.ALERT_SCHEDULE_ENABLED;
    await exerciseNotifications(alice, base, db);
    assert.equal(captured.length, beforePreferences);
    assert.equal(process.env.ALERT_SCHEDULE_ENABLED, schedule);
    assert.equal(await db.collection('mailChecks').countDocuments(), 0);
    await exerciseWidgets(alice, base);
    for (const signal of ['directory denied', 'invalid evidence', 'scoring unavailable']) {
        assert.ok(calls.has(signal), 'Missing provider scenario: ' + signal);
    }
    // Start the explicit HTTP 429 scenario outside the search and widget quota window.
    await delay(61000);
    await exerciseSessions(bob, base, db);
    await exerciseAdministration(alice, bob, base, db, calls);
    await exercisePartialNews(alice, base, db, userId, calls);
    assert.equal(await db.collection('alertOccurrences').countDocuments({ userId, status: 'captured' }), 1);
    assert.equal(await db.collection('earningsDeliveries').countDocuments({ 'receipt.status': 'captured' }), 1);
    assert.equal(await db.collection('digestDeliveries').countDocuments({ 'result.status': 'captured' }), 1);
    assert.equal(captured.filter(item => item.to === user.email).length, 4);
    assert.ok(!calls.has('unexpected'));
    assert.equal(denied.length, 0);
}

try {
    await run();
} catch (error) {
    console.error(error.message.split('\n')[0].split('?')[0],
        error.stack.split('\n').filter(line => line.includes('scripts/') || line.includes('scripts\\')));
    process.exitCode = 1;
} finally {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
    await client.close();
    for (const child of children.reverse()) {
        if (!child.pid || child.exitCode !== null || child.signalCode) continue;
        const exit = once(child, 'exit');
        child.kill();
        await exit;
    }
    temp.remove();
    process.exit(process.exitCode || 0);
}
