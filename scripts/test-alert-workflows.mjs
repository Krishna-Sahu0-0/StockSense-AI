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
    const { openSymbols } = load('lib/alert-polling');
    const calendar = JSON.stringify([{ ...observations(100, 0).session, symbols: [symbol] }]);
    assert.equal(openSymbols([symbol, symbol], open, calendar).length, 1);
    assert.deepEqual(openSymbols([symbol], open - 1, calendar), []);
    const apply = (row, price, t) => reserveAlert(String(row._id), 1, observations(price, t), open + t);
    for (const row of rules) assert.equal(await apply(row, 100, 0), null);
    const [alice, bob] = rules;
    const keys = await Promise.all([apply(alice, 103, 1), apply(alice, 103, 1), apply(bob, 103, 1)]);
    assert.equal(keys.filter(Boolean).length, 2);
    const [a] = await alertHistory('alice');
    const [b] = await alertHistory('bob');
    assert.notEqual(a.id, b.id);
    assert.deepEqual(new Set(await dueAlerts(open + 1)), new Set([a.id, b.id]));
    await assert.rejects(dispatchAlert(a.id, open + 1), /fixture crash/);
    await dispatchAlert(b.id, open + 1);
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
    await dispatchAlert(optedOut, open + 301);
    assert.equal((await alertHistory('alice'))[0].status, 'suppressed');
    await apply(bob, 100, 300);
    const changed = await apply(bob, 103, 301);
    await Alert.updateOne({ _id: bob._id }, { $inc: { version: 1 } });
    await dispatchAlert(changed, open + 301);
    assert.equal((await alertHistory('bob'))[0].status, 'suppressed');
    assert.equal(attempts, 3);

    const handlers = {};
    modules['@/lib/inngest/client'] = { inngest: { createFunction(config, trigger, fn) {
        handlers[config.id] = fn; return config.id;
    } } };
    let quoteReads = 0;
    modules['@/lib/finnhub'] = { finnhub: { quote() { quoteReads++; return {}; } } };
    modules['@/lib/watchlist'] = { parseQuote() { return { currentPrice: 100, quotedAt: open, quoteStatus: 'available' }; } };
    delete process.env.ALERT_SCHEDULE_ENABLED;
    assert.deepEqual(load('lib/inngest/alerts').alertWorkflows, []);
    const events = [];
    const originalNow = Date.now;
    try {
        Date.now = () => open * 1000;
        process.env.ALERT_SCHEDULE_ENABLED = 'true';
        process.env.ALERT_POLL_MINUTES = '15';
        process.env.ALERT_SESSION_WINDOWS = calendar;
        assert.equal(load('lib/inngest/alerts').alertWorkflows.length, 4);
        await handlers['poll-market-alerts']({ event: { data: { slot: Math.floor(open / 900) } },
            step: { run: (_, fn) => fn(), sendEvent: (_, batch) => events.push(...batch) } });
    } finally {
        Date.now = originalNow;
        delete process.env.ALERT_SCHEDULE_ENABLED;
        delete process.env.ALERT_SESSION_WINDOWS;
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
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: true } });
    await modules['@/database/models/watchlist.model'].Watchlist.create({ userId: 'alice', symbol, company: 'Fixture' });
    const jobs = await earningsJobs(now);
    assert.equal(jobs.length, 1);
    calendarRows = [{ ...report, date: '2026-03-10' }];
    await remind(jobs[0], now);
    assert.equal(attempts, 3);
    const [revised] = await earningsJobs(now + 86400000);
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: false } });
    await remind(revised, now + 86400000);
    assert.equal(attempts, 3);
    await db.collection('user').updateOne({ _id: 'alice' }, { $set: { earnings: true } });
    await Promise.all([remind(revised, now + 86400000), remind(revised, now + 86400000)]);
    await remind(revised, now + 86400000 + 18000000);
    assert.equal(attempts, 4);
    assert.equal(captured.size, 2);
    console.log('Earnings reschedule, opt-out and concurrent deduplication passed');
    console.log('Alert workflow checks passed with two owners, one quote, concurrent reservations, cooldown, crash recovery, rejection, consent and version changes');
}
