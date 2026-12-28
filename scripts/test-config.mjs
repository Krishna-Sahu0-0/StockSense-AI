import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { diagnose } from './check-config.mjs';

const secret = 'SENTINEL_config_value_that_must_never_escape';
const core = {
  MONGODB_URI: 'mongodb://localhost/' + secret,
  BETTER_AUTH_URL: 'https://app.example.invalid',
  BETTER_AUTH_SECRET: secret,
  FINNHUB_API_KEY: secret,
};
const production = {
  ...core, MAIL_TRANSPORT: 'resend', MAIL_FROM: secret + '@example.invalid', RESEND_API_KEY: secret,
  MAIL_APP_URL: core.BETTER_AUTH_URL, MAIL_UNSUBSCRIBE_SECRET: secret + '_other',
  INNGEST_EVENT_KEY: secret, INNGEST_SIGNING_KEY: secret,
};
const complete = {
  ...production, GEMINI_API_KEY: secret, STOCKSENSE_ADMIN_IDS: secret,
  FINNHUB_EARNINGS: 'true', FINNHUB_FILINGS: 'true', FINNHUB_ANALYSTS: 'true',
  EARNINGS_REMINDERS_ENABLED: 'true', ALERT_SCHEDULE_ENABLED: 'true',
  ALERT_SESSION_WINDOWS: JSON.stringify([{ symbols: ['AAPL'], opensAt: 4102444800, closesAt: 4102448400 }]),
};

function cli(env, status, ...args) {
  const result = spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--import=./scripts/loopback-only.mjs', 'scripts/check-config.mjs', ...args],
    { env, encoding: 'utf8' });
  assert.ok(!(result.stdout + result.stderr).includes(secret));
  assert.equal(result.status, status);
  assert.equal(result.stderr, '');
  const rows = JSON.parse(result.stdout);
  for (const row of rows) assert.deepEqual(Object.keys(row), ['feature', 'missing', 'action']);
  return rows;
}

const missing = rows => rows.flatMap(row => row.missing);
const absent = missing(cli({}, 1));
for (const key of Object.keys(core)) assert.ok(absent.includes(key));
assert.ok(missing(cli({ ...core, FINNHUB_API_KEY: ' \t ' }, 1)).includes('FINNHUB_API_KEY'));
const legacy = cli({ NEXT_PUBLIC_FINNHUB_API_KEY: secret }, 1, '--production');
assert.ok(missing(legacy).includes('FINNHUB_API_KEY'));
assert.ok(legacy.some(row => row.action.includes('NEXT_PUBLIC_FINNHUB_API_KEY')));
assert.deepEqual(cli(complete, 0, '--production'), []);
const brevo = { ...complete, MAIL_TRANSPORT: 'brevo', BREVO_DELIVERY_ENABLED: 'true',
  BREVO_API_KEY: secret, MAIL_FROM: 'sender@gmail.com', RESEND_API_KEY: '' };
assert.deepEqual(cli(brevo, 0, '--production'), []);
for (const patch of [{ BREVO_API_KEY: '' }, { MAIL_FROM: 'Name <a@gmail.com>' }, { BREVO_DELIVERY_ENABLED: 'false' },
  { BREVO_API_KEY: brevo.MAIL_UNSUBSCRIBE_SECRET }, { DAILY_DIGEST_ENABLED: 'yes' }]) {
  cli({ ...brevo, ...patch }, 1, '--production');
}
const disabled = cli({ ...production, ALERT_SCHEDULE_ENABLED: 'false', FINNHUB_FILINGS: 'false' }, 0, '--production');
for (const feature of ['Admin', 'AI', 'Alert schedule', 'Optional filings', 'Earnings reminders']) {
  assert.ok(disabled.some(row => row.feature === feature));
}
cli(core, 0);
const required = missing(cli(core, 1, '--production'));
for (const key of Object.keys(production)) if (!(key in core)) assert.ok(required.includes(key));
for (const patch of [
  { MAIL_TRANSPORT: '' }, { MAIL_TRANSPORT: 'gmail', NODEMAILER_EMAIL: secret, NODEMAILER_PASSWORD: secret },
  { MAIL_FROM: secret + '@gmail.com' }, { MAIL_APP_URL: 'https://app.example.invalid:444' },
  { RESEND_API_KEY: ' ' }, { MAIL_APP_URL: 'http://app.example.invalid' },
  { MAIL_APP_URL: 'https://other.example.invalid' }, { MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(31) },
  { CI: 'true' }, { FINNHUB_EARNINGS: 'false' },
]) cli({ ...complete, ...patch }, 1, '--production');
for (const sender of ['a@resend.dev', 'a..b@domain.org', 'a@-domain.org', 'a@domain-.org', 'a@local', 'Name <a@domain.org>']) {
  cli({ ...complete, MAIL_FROM: sender }, 1, '--production');
}
for (const key of ['BETTER_AUTH_SECRET', 'RESEND_API_KEY', 'INNGEST_SIGNING_KEY', 'INNGEST_EVENT_KEY']) {
  cli({ ...complete, [key]: '  ' + complete.MAIL_UNSUBSCRIBE_SECRET }, 1, '--production');
}
cli({ ...complete, MAIL_UNSUBSCRIBE_SECRET: 'x'.repeat(32) }, 0, '--production');
cli({ ...production, NODE_ENV: 'production', MAIL_TRANSPORT: 'capture' }, 1);
cli({ ...production, RENDER: 'true', EARNINGS_REMINDERS_ENABLED: 'true' }, 1);
cli({ ...complete, ALERT_POLL_MINUTES: '7' }, 1, '--production');
cli({ ...complete, ALERT_SESSION_WINDOWS: JSON.stringify(Array(2).fill(JSON.parse(complete.ALERT_SESSION_WINDOWS)[0])) }, 1, '--production');
cli({ ...complete, ALERT_SESSION_WINDOWS: secret }, 1, '--production');
cli({ ...complete, ALERT_SESSION_WINDOWS: JSON.stringify([...JSON.parse(complete.ALERT_SESSION_WINDOWS),
  { symbols: ['OLD'], opensAt: 1600000000, closesAt: 1600003600 }]) }, 1, '--production');
cli({ ...complete, GEMINI_MAIL_MODEL: 'invalid/model' }, 1, '--production');
cli({ ...complete, GEMINI_SENTIMENT_MODEL: secret, WELCOME_AI_TIMEOUT_MS: secret }, 1, '--production');
cli({ ...complete, MAIL_APP_URL: 'https://example.invalid/' + secret }, 1, '--production');
cli({ ...complete, NEXT_PUBLIC_FINNHUB_API_KEY: secret }, 1, '--production');

let reads = 0;
const guarded = diagnose({
  ...complete,
  get NEXT_PUBLIC_FINNHUB_API_KEY() { reads++; throw new Error(secret); },
}, true);
assert.equal(reads, 0);
assert.ok(guarded.failed && guarded.rows[0].action.includes('NEXT_PUBLIC_FINNHUB_API_KEY'));
const exception = diagnose({ get MONGODB_URI() { throw new Error(secret); } });
assert.ok(exception.failed && !JSON.stringify(exception).includes(secret));
assert.equal(exception.rows[0].feature, 'Configuration');
console.log('Configuration checks passed');
