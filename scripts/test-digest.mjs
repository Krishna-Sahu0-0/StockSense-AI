import assert from 'node:assert/strict';

export async function testDigest({ load, modules, fixture, article, steps }) {
    const originals = { ...modules };
    const originalFixture = { fetch: fixture.fetch, process: fixture.process };
    const records = new Map();
    const collection = {
        findOne: ({ _id }) => records.get(_id),
        updateOne(filter, update) {
            const row = records.get(filter._id);
            if (update.$setOnInsert) {
                if (row) return { upsertedCount: 0 };
                records.set(filter._id, { ...update.$setOnInsert });
                if (scenario === 'lateOptOut') accounts.delete('s-A');
                return { upsertedCount: 1 };
            }
            if (row?.state !== filter.state || (filter.fingerprint && filter.fingerprint !== row.fingerprint) ||
                (filter.started && !(row.started > filter.started.$gt))) return { matchedCount: 0 };
            Object.assign(row, update.$set);
            return { matchedCount: 1 };
        },
    };
    modules['@/database/mongoose'] = { connectToDatabase: async () => ({
        connection: { db: { collection: () => collection } },
    }) };
    const accounts = new Map();
    const audience = ['A', 'B'].map(id => ({ id, preferenceId: 's-' + id, email: id + '@example.invalid' }));
    for (const user of audience) accounts.set(user.preferenceId, user.email);
    let users = audience;
    let scenario = 'mixed';
    let active = 0;
    let peak = 0;
    modules['@/lib/inngest/recipients'] = {
        getAllUsersForNewsEmail: async () => {
            if (scenario === 'lookup') throw new Error('SENTINEL_DB');
            return users;
        },
        getRecipientSymbols: async id => [id],
    };
    modules['@/lib/notification-preferences'] = {
        stillSubscribed: async (id, email) => accounts.get(id) === email,
    };
    modules['@/lib/news'] = {
        getNews: async ([symbol]) => {
            active++;
            peak = Math.max(peak, active);
            await new Promise(resolve => setTimeout(resolve, 2));
            active--;
            const general = scenario === 'general';
            const item = { ...article, category: general ? 'general' : 'company', related: symbol,
                datetime: Math.floor(Date.now() / 1000), headline: symbol + ' headline' };
            return { source: general ? 'fallback' : 'company', status: 'available',
                articles: scenario === 'empty' ? [] : [item, { ...item, related: 'OTHER', category: 'company',
                    headline: 'Unrelated', url: 'https://example.org/other', id: 'https://example.org/other' }] };
        },
    };
    const prompts = [];
    modules['@/lib/sentiment'] = {
        analyzeSentiment: async ([item], [symbol]) => {
            assert.equal(item.related, symbol);
            return [{ symbol, summary: symbol + ' sentiment fixture', samples: [] }];
        },
    };
    fixture.process = { env: { GEMINI_API_KEY: 'SENTINEL_KEY' } };
    fixture.fetch = async (_, options) => {
        const body = JSON.parse(options.body);
        prompts.push(body);
        const [input] = JSON.parse(body.contents[0].parts[0].text.split('\n').at(-1));
        if (scenario === 'deleted') {
            accounts.delete('s-A');
            accounts.set('s-new', audience[0].email);
        }
        if (input.headline === 'A headline') return { ok: false, status: 503 };
        const text = JSON.stringify({ items: [{ id: input.id, summary: 'Verified digest.' }] });
        return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
    };
    const sends = [];
    modules['@/lib/nodemailer'] = { mailTransport: () => ({ mode: 'resend' }), deliverMail: async (mail, key) => {
        if (scenario === 'misconfigured') return { status: 'permanent', attempted: false };
        sends.push({ mail, key });
        if (scenario === 'unknown') return { status: 'unknown' };
        if (['transient', 'optOut', 'expiredRetry'].includes(scenario)) return { status: 'retryable' };
        if (scenario === 'failed' || (scenario === 'mixed' && mail.to === audience[1].email)) return { status: 'permanent' };
        return { status: 'accepted' };
    } };
    modules['@/lib/inngest/digest'] = await load('lib/inngest/digest.ts');
    const jobs = await load('lib/inngest/functions.ts');
    const step = {
        run: (id, fn) => {
            steps.push(id);
            return id === 'digest-issued-at' ? Date.parse('2026-12-18T18:30:00Z') : fn();
        },
        sleep: async id => {
            steps.push(id);
            if (scenario === 'optOut') accounts.delete('s-A');
            if (scenario === 'expiredRetry') records.values().next().value.started = 0;
        },
    };
    const run = () => jobs.sendDailyNewsSummary({ step });
    fixture.process.env.DAILY_DIGEST_ENABLED = 'false';
    assert.equal((await run()).status, 'disabled');
    delete fixture.process.env.DAILY_DIGEST_ENABLED;
    fixture.process.env.RENDER = 'true';
    assert.equal((await run()).status, 'configurationBlocked');
    delete fixture.process.env.RENDER;
    assert.equal(sends.length, 0);
    const mixed = await run();
    assert.equal(mixed.date, '2026-12-19');
    assert.equal(mixed.rejected, 1);
    assert.equal(mixed.status, 'partial');
    assert.equal(mixed.fallback, 1);
    assert.equal(mixed.fallbackAccepted, 1);
    assert.equal(mixed.accepted, 1);
    assert.equal(mixed.failed, 1);
    assert.deepEqual([mixed.eligible, mixed.skipped, mixed.attempted, mixed.attempts], [2, 0, 2, 2]);
    assert.equal(prompts.length, 2);
    for (const body of prompts) {
        assert.equal(body.generationConfig.responseMimeType, 'application/json');
        assert.ok(body.generationConfig.maxOutputTokens <= 1536);
        const prompt = body.contents[0].parts[0].text;
        assert.doesNotMatch(prompt, /SENTINEL|Unrelated|https?:/);
        assert.match(JSON.parse(prompt.split('\n').at(-1))[0].id, /^[a-f0-9]{64}$/);
    }
    const first = sends.find(send => send.mail.to === audience[0].email);
    assert.ok(first.mail.text.includes(article.url));
    assert.match(first.mail.text, /A sentiment fixture/);
    assert.match(first.mail.html, /A sentiment fixture/);
    assert.ok(first.mail.text.includes('A headline') && first.mail.html.includes(article.url.replace('&', '&amp;')));
    assert.ok(sends.some(send => send.mail.text.includes('Verified digest.')));
    const replay = await run();
    assert.equal(replay.alreadyAccepted, 1);
    assert.equal(replay.accepted, 0);
    assert.deepEqual([replay.skipped, replay.attempted, replay.failed, replay.previousFailure], [2, 0, 0, 1]);
    assert.equal(sends.length, 2);
    assert.ok(steps.every(id => !id.includes('@')));
    const reset = next => { records.clear(); sends.length = 0; scenario = next; };
    reset('failed');
    assert.equal((await run()).status, 'failed');
    assert.equal(sends.length, 2);
    reset('lookup');
    assert.equal((await run()).status, 'lookupError');
    reset('empty');
    users = [];
    assert.equal((await run()).status, 'noUsers');
    users = audience.slice(0, 1);
    assert.equal((await run()).status, 'noNews');
    reset('general');
    assert.equal((await run()).general, 1);
    assert.match(sends[0].mail.text, /General market news/);
    assert.doesNotMatch(sends[0].mail.text, /sentiment fixture/);
    assert.match(sends[0].mail.html, /General market news/);
    reset('unknown');
    assert.equal((await run()).unknown, 1);
    await run();
    assert.equal(sends.length, 1);
    reset('lateOptOut');
    const late = await run();
    assert.deepEqual([late.skipped, late.optedOut, late.attempted, sends.length], [1, 1, 0, 0]);
    accounts.set('s-A', audience[0].email);
    reset('misconfigured');
    const invalid = await run();
    assert.deepEqual([invalid.skipped, invalid.attempted, invalid.rejected, invalid.failed], [1, 0, 0, 1]);
    reset('expiredRetry');
    assert.equal((await run()).unknown, 1);
    assert.equal(sends.length, 1);
    reset('transient');
    const retried = await run();
    assert.equal(retried.failed, 1);
    assert.deepEqual([retried.attempted, retried.attempts, retried.accepted], [1, 2, 0]);
    assert.equal(sends.length, 2);
    assert.equal(sends[0].key, sends[1].key);
    reset('transient');
    const checkpoint = new Map();
    const resume = () => jobs.sendDailyNewsSummary({ step: {
        ...step,
        run: async (id, fn) => {
            if (checkpoint.has(id)) return checkpoint.get(id);
            const result = await step.run(id, fn);
            if (id.startsWith('deliver-')) throw new Error('worker interrupted');
            checkpoint.set(id, result);
            return result;
        },
    } });
    await assert.rejects(resume(), /worker interrupted/);
    scenario = 'recovered';
    const recovered = await jobs.sendDailyNewsSummary({ step: {
        ...step, run: (id, fn) => checkpoint.has(id) ? checkpoint.get(id) : step.run(id, fn),
    } });
    assert.equal(recovered.accepted, 1);
    assert.equal(sends.length, 2);
    assert.equal(sends[0].key, sends[1].key);
    assert.equal(sends[0].mail.html, sends[1].mail.html);
    assert.equal((await run()).alreadyAccepted, 1);
    assert.equal(sends.length, 2);
    reset('optOut');
    const revoked = await run();
    assert.equal(revoked.optedOut, 1);
    assert.deepEqual([revoked.attempts, revoked.accepted], [1, 0]);
    assert.equal(sends.length, 1);
    reset('deleted');
    accounts.set('s-A', audience[0].email);
    assert.equal((await run()).optedOut, 1);
    assert.equal(sends.length, 0);
    reset('many');
    users = Array.from('CDEFGHI', id => ({ id, preferenceId: 's-' + id, email: id + '@example.invalid' }));
    for (const user of users) accounts.set(user.preferenceId, user.email);
    assert.equal((await run()).accepted, 7);
    assert.equal(peak, 3);
    Object.assign(modules, originals);
    Object.assign(fixture, originalFixture);
}
