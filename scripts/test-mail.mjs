import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export async function testMail({ load, modules, fixture, outputs, address }) {
    modules['node:crypto'].createHash = createHash;
    modules['@/lib/nodemailer/content'] = await load('lib/nodemailer/content.ts');
    modules['@/lib/nodemailer/templates'] = await load('lib/nodemailer/templates.ts');
    const render = modules['@/lib/nodemailer/render'] = await load('lib/nodemailer/render.ts');
    const message = render.renderWelcome({ email: address, name: '<Alex>', intro: '<p>$&</p>' });
    assert.ok(message.html.includes('&lt;Alex&gt;') && !message.html.includes('<p>$&</p>'));
    assert.ok(message.text.includes('<Alex>') && !message.text.includes('<p>$&</p>'));
    for (const format of [message.html, message.text]) {
        assert.ok(format.includes('https://app.example.invalid/watchlist'));
        assert.doesNotMatch(format, /unsubscribe/);
    }

    const env = { NODE_ENV: 'production', RESEND_API_KEY: 'SENTINEL_KEY' };
    const original = { fetch: fixture.fetch, process: fixture.process, AbortSignal: fixture.AbortSignal };
    fixture.process = { env };
    let smtp = 0;
    modules.nodemailer = { createTransport() {
        smtp++;
        return { sendMail: async () => ({ accepted: [address], messageId: 'SENTINEL_SMTP' }) };
    } };
    const accepted = new Map();
    const id = '12345678-1234-1234-1234-123456789abc';
    const calls = [];
    let mode = 200;
    let abort;
    fixture.AbortSignal = { timeout(ms) {
        assert.equal(ms, 10000);
        const controller = new AbortController();
        abort = () => controller.abort();
        return controller.signal;
    } };
    fixture.fetch = async (url, options) => {
        if (url === 'https://api.brevo.com/v3/smtp/email') {
            const body = JSON.parse(options.body);
            calls.push({ url, key: body.headers.idempotencyKey, options });
            if (mode === 'lost') { abort(); throw new Error('SENTINEL_TIMEOUT'); }
            return { status: mode === 'invalid' ? 201 : mode, json: async () =>
                mode === 201 ? { messageId: '<SENTINEL_ID@example.invalid>' } : { code: 'duplicate_parameter' } };
        }
        const key = options.headers['Idempotency-Key'];
        calls.push({ url, key, options });
        if (mode === 'lost' || mode === 200) {
            if (!accepted.has(key)) accepted.set(key, id);
            if (mode === 'lost') {
                abort();
                throw new Error('SENTINEL_TIMEOUT');
            }
            return { status: 200, ok: true, json: async () => ({ id: accepted.get(key), extra: address }) };
        }
        if (mode === 'invalid') return { status: 200, ok: true, json: async () => ({ id: address }) };
        return { status: mode, ok: false, json: async () => ({ message: 'SENTINEL_BODY' }) };
    };
    const transport = modules['@/lib/nodemailer'] = await load('lib/nodemailer/index.ts');
    Object.assign(fixture, original);
    const send = async (key = 'welcome/SENTINEL_USER') => {
        const receipt = await transport.deliverMail(message, key);
        outputs.push(receipt);
        return receipt;
    };
    assert.equal((await send()).code, 'INVALID_TRANSPORT');
    env.MAIL_TRANSPORT = 'resend';
    const missing = await send();
    assert.equal(missing.status, 'permanent');
    const { outcome } = modules['@/lib/nodemailer/outcomes'];
    const blocked = outcome(missing.status, missing);
    assert.deepEqual([blocked.skipped, blocked.attempted, blocked.failed, blocked.rejected], [1, 0, 1, 0]);
    env.MAIL_FROM = 'fake@gmail.com';
    assert.equal((await send()).code, 'INVALID_SENDER');
    assert.match(missing.action, /MAIL_FROM.*verified/);
    env.MAIL_FROM = 'sender@example.invalid';
    delete env.RESEND_API_KEY;
    assert.equal((await send()).code, 'MISSING_API_KEY');
    env.RESEND_API_KEY = 'SENTINEL_KEY';
    env.MAIL_TRANSPORT = 'gmail';
    assert.equal((await send()).code, 'INVALID_TRANSPORT');
    env.NODE_ENV = 'test';
    assert.equal((await send()).status, 'captured');
    env.MAIL_TRANSPORT = 'resend';
    assert.equal((await send()).status, 'captured');
    assert.equal(transport.capturedMail().length, 1);
    assert.equal(transport.capturedMail()[0].html, message.html);
    assert.equal(calls.length + smtp, 0);

    env.NODE_ENV = 'production';
    mode = 'lost';
    const timeout = await send();
    assert.equal(timeout.status, 'unknown');
    assert.equal(timeout.code, 'TIMEOUT');
    const uncertain = outcome(timeout.status, timeout);
    assert.deepEqual([uncertain.attempted, uncertain.accepted, uncertain.unknown, uncertain.rejected], [1, 0, 1, 0]);
    assert.equal(calls.length, 1);
    assert.equal(accepted.size, 1);
    mode = 200;
    const receipt = await send();
    assert.equal(receipt.status, 'accepted');
    assert.equal(receipt.acceptanceId, id);
    assert.equal(receipt.confirmation, 'pending');
    assert.deepEqual(await send(), receipt);
    assert.equal(accepted.size, 1);
    assert.equal(calls.length, 3);
    for (const { url, key, options } of calls) {
        assert.equal(url, 'https://api.resend.com/emails');
        assert.equal(options.method, 'POST');
        assert.equal(options.redirect, 'error');
        assert.equal(options.headers.Authorization, 'Bearer SENTINEL_KEY');
        assert.equal(options.body, calls[0].options.body);
        assert.match(key, /^[a-f0-9]{64}$/);
        assert.equal(key, calls[0].key);
    }
    for (const [status, expected] of [[401, 'permanent'], [403, 'permanent'], [409, 'permanent'], [429, 'retryable'],
        [503, 'retryable'], [504, 'unknown'], ['invalid', 'unknown']]) {
        mode = status;
        const result = await send('other');
        assert.equal(result.status, expected);
        const counts = outcome(result.status, result);
        assert.deepEqual([counts.attempted, counts.accepted, counts.rejected, counts.retryable, counts.unknown],
            [1, 0, Number(expected === 'permanent'), Number(expected === 'retryable'), Number(expected === 'unknown')]);
        assert.notEqual(calls.at(-1).key, calls[0].key);
    }
    assert.equal(smtp, 0);
    Object.assign(env, { NODE_ENV: 'development', MAIL_TRANSPORT: 'gmail',
        NODEMAILER_EMAIL: address, NODEMAILER_PASSWORD: 'SENTINEL_PASS' });
    assert.equal((await send()).confirmation, 'pending');
    assert.equal(smtp, 1);
    Object.assign(env, { NODE_ENV: 'production', MAIL_TRANSPORT: 'brevo', MAIL_FROM: 'sender@gmail.com' });
    const before = calls.length;
    assert.equal((await send()).code, 'DELIVERY_PAUSED');
    env.BREVO_DELIVERY_ENABLED = 'true';
    assert.equal((await send()).code, 'MISSING_API_KEY');
    env.BREVO_API_KEY = 'SENTINEL_BREVO';
    env.MAIL_FROM = 'not-an-address';
    assert.equal((await send()).code, 'INVALID_SENDER');
    assert.equal(calls.length, before);
    env.MAIL_FROM = 'sender@gmail.com';
    mode = 201;
    const result = await send();
    assert.equal(result.provider, 'brevo');
    assert.equal(result.status, 'accepted');
    assert.equal(result.confirmation, 'pending');
    assert.match(result.acceptanceId, /^[a-f0-9]{64}$/);
    const { key, options } = calls.at(-1);
    assert.equal(options.headers['api-key'], env.BREVO_API_KEY);
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.sender.email, env.MAIL_FROM);
    assert.deepEqual(body.to, [{ email: address }]);
    assert.equal(body.htmlContent, message.html);
    assert.equal(body.textContent, message.text);
    assert.match(key, /^[a-f0-9-]{36}$/);
    for (const [status, expected] of [[401, 'permanent'], [403, 'permanent'], [429, 'retryable'],
        [400, 'unknown'], [503, 'unknown'], ['lost', 'unknown'], ['invalid', 'unknown']]) {
        mode = status;
        assert.equal((await send()).status, expected);
        assert.equal(calls.at(-1).key, key);
    }
    const testId = 'a'.repeat(32);
    env.BREVO_TEST_ID = testId;
    assert.equal((await transport.sendBrevoCheck(testId)).attempted, false);
    env.BREVO_DELIVERY_ENABLED = 'false';
    assert.equal((await transport.sendBrevoCheck('b'.repeat(32))).attempted, false);
    mode = 201;
    assert.equal((await transport.sendBrevoCheck(testId)).status, 'accepted');
    assert.deepEqual(JSON.parse(calls.at(-1).options.body).to, [{ email: env.MAIL_FROM }]);
    assert.equal((await send()).code, 'DELIVERY_PAUSED');
    env.NODE_ENV = 'test';
    assert.equal((await transport.sendBrevoCheck(testId)).attempted, false);
    assert.equal((await send()).status, 'captured');
    assert.equal(smtp, 1);
}
