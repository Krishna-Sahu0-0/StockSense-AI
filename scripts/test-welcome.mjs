import assert from 'node:assert/strict';

export async function testWelcome({ load, modules, fixture, address, expectSafeFailure }) {
    const db = modules['@/database/mongoose'];
    const mail = modules['@/lib/nodemailer'];
    const original = { fetch: fixture.fetch, process: fixture.process };
    const rows = new Map();
    const accepted = new Map();
    const calls = [];
    let crash = false;
    let mode = '503';
    let generations = 0;
    const add = id => rows.set(id, { _id: id, name: 'Current', email: address, welcomeState: 'queued' });
    const matches = filter => {
        const row = rows.get(filter._id);
        return row && row.welcomeClaim === filter.welcomeClaim ? row : null;
    };
    const users = {
        async findOneAndUpdate(filter, update) {
            const row = rows.get(filter._id);
            if (!row || !filter.$or.some(rule => rule.welcomeState.$in.includes(row.welcomeState) &&
                (!rule.welcomeDue || row.welcomeDue <= rule.welcomeDue.$lte))) return null;
            Object.assign(row, update.$set);
            row.welcomeAttempts = (row.welcomeAttempts || 0) + update.$inc.welcomeAttempts;
            return { ...row };
        },
        findOne: matches,
        async updateOne(filter, update) {
            if (crash && update.$set.welcomeReceipt) {
                crash = false;
                throw new Error('SENTINEL_LOST_ACK');
            }
            const row = matches(filter);
            if (!row) return { matchedCount: 0 };
            Object.assign(row, update.$set);
            for (const field of Object.keys(update.$unset ?? {})) delete row[field];
            return { matchedCount: 1 };
        },
    };
    modules['@/database/mongoose'] = { connectToDatabase: async () => ({
        connection: { db: { collection: () => users } },
    }) };
    modules['@/lib/nodemailer'] = {
        mailTransport: () => ({ mode: 'resend' }),
        deliverMail: async (message, key) => {
            calls.push({ message, key });
            if (mode === 'unknown') return { status: 'unknown' };
            if (mode === 'limited') return { status: 'retryable' };
            if (!accepted.has(key)) accepted.set(key, message);
            return { status: 'accepted', confirmation: 'pending' };
        },
    };
    Object.assign(fixture, {
        AbortController, clearTimeout,
        process: { env: { GEMINI_API_KEY: 'SENTINEL_AI', WELCOME_AI_TIMEOUT_MS: '100' } },
        fetch: async () => {
            generations++;
            if (mode === '503') return { ok: false, status: 503 };
            if (mode === 'slow') return new Promise(() => {});
            if (mode === 'deleted') rows.delete(mode);
            const text = mode === 'valid' ? '{"intro":"Personal introduction."}' : '<img>';
            return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
        },
    });
    const restart = async () => {
        modules['@/lib/inngest/welcome-delivery'] = await load('lib/inngest/welcome-delivery.ts');
        const jobs = await load('lib/inngest/functions.ts');
        return userId => jobs.sendSignUpEmail({
            event: { data: { userId, email: 'old@example.invalid' } },
            step: { run: (_, fn) => fn() },
        });
    };
    let run = await restart();
    for (mode of ['503', 'slow', 'malformed']) {
        add(mode);
        const before = generations;
        const [result, duplicate] = await Promise.all([run(mode), run(mode)]);
        assert.equal(result.status, 'accepted');
        assert.equal(duplicate.status, 'skipped');
        assert.deepEqual([result.eligible, result.attempted, result.accepted, result.failed], [1, 1, 1, 0]);
        assert.deepEqual([duplicate.skipped, duplicate.attempted, duplicate.accepted], [1, 0, 0]);
        assert.equal(generations, before + 1);
        assert.ok(result.generationMs >= 0 && result.deliveryMs >= 0);
        if (mode === 'slow') assert.ok(result.generationMs >= 80 && result.generationMs < 1000);
        assert.equal(calls.at(-1).message.to, address);
        assert.equal(calls.at(-1).message.html, calls[0].message.html);
        assert.equal((await run(mode)).status, 'skipped');
    }
    mode = 'deleted';
    add(mode);
    assert.equal((await run(mode)).status, 'skipped');
    add('replacement');
    assert.equal((await run('deleted')).status, 'skipped');
    assert.equal((await run(undefined)).status, 'skipped');
    assert.equal(calls.length, 3);
    mode = 'valid';
    crash = true;
    await expectSafeFailure(run('replacement'));
    assert.match(calls.at(-1).message.text, /Personal introduction/);
    rows.get('replacement').welcomeDue = new Date(0);
    run = await restart();
    mode = '503';
    const before = generations;
    assert.equal((await run('replacement')).status, 'accepted');
    assert.equal(generations, before);
    assert.equal(calls.at(-1).key, 'welcome/replacement');
    assert.equal(JSON.stringify(calls.at(-1)), JSON.stringify(calls.at(-2)));
    assert.equal(accepted.size, 4);
    assert.equal(rows.get('replacement').welcomeState, 'accepted');
    mode = 'unknown';
    add(mode);
    assert.equal((await run(mode)).status, 'unknown');
    assert.equal((await run(mode)).status, 'skipped');
    add('abandoned');
    rows.get('abandoned').welcomeAttempts = 3;
    assert.equal((await run('abandoned')).status, 'exhausted');
    mode = 'limited';
    add(mode);
    for (let i = 0; i < 4; i++) {
        rows.get(mode).welcomeDue = new Date(0);
        await run(mode);
    }
    assert.equal(rows.get(mode).welcomeState, 'exhausted');
    assert.equal(rows.get(mode).welcomeAttempts, 3);
    modules['@/lib/nodemailer'].mailTransport = () => ({ mode: 'brevo' });
    add('brevo');
    fixture.process.env.RENDER = 'true';
    assert.equal((await run('brevo')).status, 'configurationBlocked');
    assert.equal(rows.get('brevo').welcomeAttempts, undefined);
    delete fixture.process.env.RENDER;
    assert.equal((await run('brevo')).status, 'retryable');
    rows.get('brevo').welcomeDue = new Date(0);
    mode = 'valid';
    crash = true;
    await expectSafeFailure(run('brevo'));
    rows.get('brevo').welcomeDue = new Date(0);
    const sent = calls.length;
    assert.equal((await run('brevo')).status, 'unknown');
    assert.equal(calls.length, sent);
    Object.assign(fixture, original);
    modules['@/database/mongoose'] = db;
    modules['@/lib/nodemailer'] = mail;
}
