import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';

export async function testAlertWorkflows({ load, modules, mongoose, Alert }) {
    const db = mongoose.connection.db;
    const open = 1800000000;
    const symbol = 'FIX';
    const observations = (price, elapsed) => ({ symbol, session: { opensAt: open, closesAt: open + 3600 },
        quote: { price, quotedAt: open + elapsed, previousClose: 100 } });
    const rules = await Alert.create(['alice', 'bob'].map(userId => ({
        userId, symbol, kind: 'percent', direction: 'above', threshold: 3, cooldownMinutes: 5,
    })));
    await db.collection('user').insertMany(rules.map(({ userId }) => ({
        _id: userId, email: userId + '@example.invalid', alerts: true,
    })));
    modules['@/database/mongoose'] = { connectToDatabase: async () => mongoose };
    modules['node:crypto'] = { createHash, randomUUID };
    modules.mongodb = { ObjectId };
    modules['@/lib/notification-preferences'] = {
        preferenceId: id => id, mailOrigin: () => 'https://example.invalid',
        unsubscribeUrl: id => 'https://example.invalid/unsubscribe/' + id,
    };
    load('lib/nodemailer/outcomes');
    load('lib/nodemailer/templates');
    const captured = new Map();
    let attempts = 0;
    modules['@/lib/nodemailer'] = {
        mailTransport: () => ({ mode: 'resend' }),
        deliverMail: async (mail, key) => {
            attempts++;
            if (mail.to.startsWith('bob')) return { status: 'permanent', provider: 'resend', code: 'REJECTED' };
            if (!captured.has(key)) captured.set(key, mail);
            assert.deepEqual(captured.get(key), mail);
            if (attempts === 1) throw new Error('fixture crash after acceptance');
            return { status: 'accepted', acceptanceId: 'fixture-id', confirmation: 'pending', provider: 'resend' };
        },
    };
    load('lib/alert-engine');
    const { reserveAlert, dispatchAlert, dueAlerts, alertHistory } = load('lib/inngest/alert-delivery');
    const { openSymbols, readCalendar } = load('lib/alert-polling');
    const calendar = JSON.stringify([{ ...observations(100, 0).session, symbols: [symbol] }]);
    assert.equal(openSymbols([symbol, symbol], open, readCalendar(calendar, open).sessions, 15).length, 1);
    assert.deepEqual(openSymbols([symbol], open - 1, readCalendar(calendar, open).sessions, 15), []);
    const apply = (row, price, t) => reserveAlert(String(row._id), 1, observations(price, t), open + t).then(result => result.key);
    for (const row of rules) assert.equal(await apply(row, 100, 0), null);
    const [alice, bob] = rules;
    const keys = await Promise.all([apply(alice, 103, 1), apply(alice, 103, 1), apply(bob, 103, 1)]);
    assert.equal(keys.filter(Boolean).length, 2);
    const [a] = await alertHistory('alice');
    const [b] = await alertHistory('bob');
    assert.notEqual(a.id, b.id);
    assert.deepEqual(new Set(await dueAlerts(open + 1)), new Set([a.id, b.id]));
    await assert.rejects(dispatchAlert(a.id, open + 1), /fixture crash/);
    const rejected = await dispatchAlert(b.id, open + 1);
    assert.equal(rejected.failed, 1);
    assert.deepEqual([rejected.rejected, rejected.attempted, rejected.accepted], [1, 1, 0]);
    assert.equal((await alertHistory('bob'))[0].status, 'permanent');
    assert.deepEqual(await dueAlerts(open + 120), []);
    await Promise.all([dispatchAlert(a.id, open + 121), dispatchAlert(a.id, open + 121)]);
    await dispatchAlert(a.id, open + 300);
    assert.equal(attempts, 3);
    assert.equal(captured.size, 1);
    assert.equal((await db.collection('alertOccurrences').findOne({ _id: a.id })).receipt.acceptanceId, 'fixture-id');
    assert.equal(await apply(alice, 100, 122), null);
    assert.equal(await apply(alice, 103, 123), null);
    assert.equal(await apply(alice, 100, 300), null);
    const optedOut = await apply(alice, 103, 301);
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { alerts: false } });
    assert.equal((await dispatchAlert(optedOut, open + 301)).skipped, 1);
    assert.equal((await alertHistory('alice'))[0].status, 'suppressed');
    await apply(bob, 100, 300);
    const changed = await apply(bob, 103, 301);
    await Alert.updateOne({ _id: bob._id }, { $inc: { version: 1 } });
    await dispatchAlert(changed, open + 301);
    assert.equal((await alertHistory('bob'))[0].status, 'suppressed');
    assert.equal(attempts, 3);

    assert.equal(await db.collection('alertOccurrences').countDocuments({ userId: 'alice', quotedAt: open + 1 }), 1);
    assert.equal(captured.has('alert/' + a.id), true);

    const handlers = {};
    modules['@/lib/inngest/client'] = { inngest: { createFunction(config, trigger, fn) {
        handlers[config.id] = fn; return config.id;
    } } };
    let quoteReads = 0;
    modules['@/lib/finnhub'] = { finnhub: { quote() { quoteReads++; return {}; } } };
    modules['@/lib/watchlist'] = { parseQuote() { return { currentPrice: 100, quotedAt: open, quoteStatus: 'available' }; } };
    const originalEnv = process.env;
    process.env = { INNGEST_DEV: '1', MAIL_TRANSPORT: 'capture', FINNHUB_API_KEY: 'fixture',
        MAIL_APP_URL: 'https://example.invalid', MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(32) };
    load('lib/nodemailer/config');
    const { scheduleBlocker } = load('lib/schedule-readiness');
    const { checkDelivery, canCheckMail } = load('lib/nodemailer/delivery-check');
    const deployed = { NODE_ENV: 'production', FINNHUB_API_KEY: 'fixture',
        INNGEST_SIGNING_KEY: 'sign', INNGEST_EVENT_KEY: 'event', MAIL_TRANSPORT: 'resend',
        RESEND_API_KEY: 'sending', MAIL_FROM: 'sender@example.invalid', MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(32),
        MAIL_APP_URL: 'https://example.invalid', BETTER_AUTH_URL: 'https://example.invalid' };
    assert.equal(scheduleBlocker(deployed), null);
    const brevo = { ...deployed, MAIL_TRANSPORT: 'brevo', MAIL_FROM: 'test@gmail.com', BREVO_API_KEY: 'fixture' };
    assert.equal(scheduleBlocker(brevo), 'email delivery');
    const localEnv = process.env;
    try {
        let sends = 0;
        modules['@/lib/nodemailer'].sendBrevoCheck = async () => {
            sends++;
            return { status: 'accepted' };
        };
        process.env = { ...brevo, BREVO_DELIVERY_ENABLED: 'false' };
        assert.match(await checkDelivery(brevo.MAIL_FROM), /unavailable/);
        process.env.BREVO_TEST_ID = 'a'.repeat(32);
        assert.match(await checkDelivery('other@example.invalid'), /unavailable/);
        assert.match(await checkDelivery(), /unavailable/);
        process.env.CI = 'true';
        assert.match(await checkDelivery(brevo.MAIL_FROM), /unavailable/);
        delete process.env.CI;
        delete process.env.INNGEST_EVENT_KEY;
        process.env.MAIL_APP_URL = 'https://other.example.invalid';
        assert.ok(scheduleBlocker({ ...process.env, BREVO_DELIVERY_ENABLED: 'true' }));
        assert.equal(await canCheckMail('other@example.invalid'), false);
        assert.equal(await canCheckMail(brevo.MAIL_FROM), true);
        const outcomes = await Promise.all([checkDelivery(brevo.MAIL_FROM), checkDelivery(brevo.MAIL_FROM)]);
        assert.equal(outcomes.filter(s => s.includes('accepted')).length, 1);
        assert.match(await checkDelivery(brevo.MAIL_FROM), /Already/);
        const users = db.collection('user');
        const added = await users.insertMany([{ welcomeState: 'pending' }, { welcomeState: 'accepted' },
            { welcomeState: 'retryable', welcomeDue: new Date(0) }]);
        const info = console.info;
        const logs = [];
        try {
            console.info = line => logs.push(JSON.parse(line));
            assert.equal(await canCheckMail(brevo.MAIL_FROM), false);
            assert.deepEqual(logs, [{ operation: 'mail.backlog', outstandingCappedAt100: 2 }]);
        } finally {
            console.info = info;
            await users.deleteMany({ _id: { $in: Object.values(added.insertedIds) } });
        }
        assert.equal(sends, 1);
    } finally { process.env = localEnv; }
    assert.equal(scheduleBlocker({ ...brevo, BREVO_DELIVERY_ENABLED: 'true' }), null);
    for (const key of Object.keys(deployed).filter(key => key !== 'NODE_ENV')) {
        assert.ok(scheduleBlocker({ ...deployed, [key]: '' }), key);
    }
    assert.deepEqual(load('lib/inngest/alerts').alertWorkflows, []);
    const events = [];
    const originalNow = Date.now;
    try {
        Date.now = () => open * 1000;
        process.env.ALERT_SCHEDULE_ENABLED = 'true';
        process.env.ALERT_POLL_MINUTES = '15';
        process.env.ALERT_SESSION_WINDOWS = calendar;
        assert.equal(load('lib/inngest/alerts').alertWorkflows.length, 4);
        const settings = load('lib/notification-settings');
        const auth = modules['@/lib/better-auth/auth'];
        const previous = auth.getSession;
        try {
            auth.getSession = async () => ({ user: { id: 'alice' }, notifications: { alerts: true, earnings: true } });
            const current = await settings.loadNotificationSettings();
            assert.match(current.schedule, /no further session/);
            assert.match(current.earnings, /disabled/);
            process.env.ALERT_SCHEDULE_ENABLED = 'false';
            const disabled = await settings.loadNotificationSettings();
            assert.equal(disabled.initial.alerts, true);
            assert.match(disabled.schedule, /disabled/);
            process.env.ALERT_SCHEDULE_ENABLED = 'true';
        } finally { auth.getSession = previous; }
        const run = () => handlers['poll-market-alerts']({ event: { data: { slot: Math.floor(open / 900) } },
            step: { run: (_, fn) => fn(), sendEvent: (_, batch) => events.push(...batch) } });
        assert.equal((await run()).evaluations, 2);
        const evaluate = observation => handlers['evaluate-market-rule']({
            event: { data: { id: String(alice._id), version: 1, observation } },
            step: { run: (_, fn) => fn() },
        });
        Date.now = () => (open + 1300) * 1000;
        assert.equal(await evaluate(observations(100, 302)), 'stale-quote');
        assert.equal(await evaluate(observations(100, 1300)), 'no-crossing');
        assert.equal(await evaluate(observations(100, 1300)), 'out-of-order');
        assert.equal(await evaluate({ ...observations(103, 1301), session: {} }), 'session-mismatch');
        Date.now = () => (open + 3600) * 1000;
        assert.equal((await run()).status, 'expired-calendar');
        process.env.ALERT_SESSION_WINDOWS = JSON.stringify([{ opensAt: open + 7200, closesAt: open + 9000, symbols: [symbol] }]);
        assert.equal((await run()).status, 'no-active-session');
        delete process.env.ALERT_SESSION_WINDOWS;
        assert.equal((await run()).status, 'missing-calendar');
        assert.equal(await evaluate(observations(103, 1301)), 'missing-calendar');
    } finally {
        Date.now = originalNow;
        process.env = originalEnv;
    }
    assert.equal(quoteReads, 1);
    assert.equal(events.filter(e => e.name === 'app/alerts.evaluate').length, 2);
    const now = Date.parse('2026-03-08T13:00:00Z');
    const report = { symbol, date: '2026-03-09', year: 2026, quarter: 1 };
    let calendarRows = [report, report];
    modules['@/lib/finnhub'] = {
        finnhub: { earnings: () => ({ earningsCalendar: calendarRows }) },
        isRecord: value => typeof value === 'object' && value !== null,
    };
    load('lib/insights');
    const { earningsJobs, remind } = load('lib/inngest/earnings');
    const base = ['welcome', 'daily', 'reconcile'];
    modules['@/lib/inngest/functions'] = { sendSignUpEmail: base[0], sendDailyNewsSummary: base[1] };
    modules['@/lib/inngest/welcome'] = { reconcilePendingWelcomes: base[2] };
    modules['inngest/next'] = { serve: ({ functions }) => ({ GET: functions }) };
    function registered(flags) {
        try {
            process.env = { ...deployed, ...flags };
            load('lib/inngest/alerts');
            load('lib/inngest/earnings');
            return load('app/api/inngest/route').GET;
        } finally { process.env = originalEnv; }
    }
    const enabled = { ALERT_SCHEDULE_ENABLED: 'true', ALERT_SESSION_WINDOWS: calendar,
        FINNHUB_EARNINGS: 'true', EARNINGS_REMINDERS_ENABLED: 'true' };
    assert.deepEqual(registered({}), base);
    assert.deepEqual(registered({ EARNINGS_REMINDERS_ENABLED: 'true' }), base);
    assert.deepEqual(registered({ FINNHUB_EARNINGS: 'true' }), base);
    assert.deepEqual(registered({ ...enabled, RESEND_API_KEY: '' }), base);
    assert.deepEqual(registered({ ALERT_SCHEDULE_ENABLED: 'true', ALERT_POLL_MINUTES: '3' }), base);
    assert.deepEqual(registered(enabled), [...base, 'schedule-market-alerts', 'poll-market-alerts',
        'evaluate-market-rule', 'deliver-market-alert', 'watchlist-earnings', 'deliver-earnings']);
    console.log('Route registration, optional dependencies and notification readiness passed');
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: true } });
    await modules['@/database/models/watchlist.model'].Watchlist.create({ userId: 'alice', symbol, company: 'Fixture' });
    const jobs = await earningsJobs(now);
    assert.equal(jobs.length, 1);
    calendarRows = [{ ...report, date: '2026-03-10' }];
    await remind(jobs[0], now);
    assert.equal(attempts, 3);
    const [revised] = await earningsJobs(now + 86400000);
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: false } });
    assert.equal((await remind(revised, now + 86400000)).attempted, 0);
    assert.equal(attempts, 3);
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: true } });
    const results = await Promise.all([remind(revised, now + 86400000), remind(revised, now + 86400000)]);
    assert.equal(results.filter(row => row.accepted === 1).length, 1);
    assert.equal(results.filter(row => row.skipped === 1).length, 1);
    assert.equal((await remind(revised, now + 86400000 + 18000000)).skipped, 1);
    assert.equal(attempts, 4);
    assert.equal(captured.size, 2);
    const lower = await Alert.create({ userId: 'alice', symbol, kind: 'percent', direction: 'below',
        threshold: 3, cooldownMinutes: 5 });
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { alerts: true } });
    for (const t of [1400, 1700]) {
        assert.equal(await apply(lower, 100, t), null);
        const key = await apply(lower, 97, t + 1);
        assert.ok(key);
        assert.equal(await apply(lower, 97, t + 1), null);
        await Promise.all([dispatchAlert(key, open + t + 1), dispatchAlert(key, open + t + 1)]);
        assert.equal(await db.collection('alertOccurrences').countDocuments({ ruleId: lower._id,
            quotedAt: open + t + 1, status: 'accepted', attempts: 1 }), 1);
        assert.ok(captured.has('alert/' + key));
    }
    assert.equal(captured.size, 4);
    assert.equal(attempts, 6);
    console.log('Earnings reschedule, opt-out and concurrent deduplication passed');
    console.log('Alert workflow checks passed with two owners, one quote, concurrent reservations, cooldown, crash recovery, rejection, consent and version changes');
}
