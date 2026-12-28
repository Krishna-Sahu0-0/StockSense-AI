import { validGeminiModel } from '../lib/gemini-model.ts';
import { validSender, independentSecret, linkOrigin } from '../lib/nodemailer/config.ts';
import { coverageAt, readCalendar, pollMinutes } from '../lib/alert-polling.ts';
const legacy = 'NEXT_PUBLIC_FINNHUB_API_KEY';
const origin = value => /^https?:\/\/[^/?#@\\\s]+\/?$/i.test(value) && URL.canParse(value);
const secure = value => origin(value) && /^https:/i.test(value);

// Only static labels, variable names and instructions may cross this boundary.
export function diagnose(env, production = false) {
  try {
    production ||= env.NODE_ENV === 'production' || env.RENDER === 'true';
    const rows = [];
    let failed = false;
    const present = key => Boolean(env[key]?.trim());
    function report(feature, keys, action, required = true) {
      const missing = keys.filter(key => !present(key));
      if (keys.length && !missing.length) return;
      rows.push({ feature, missing, action });
      failed ||= required;
    }

    if (Object.hasOwn(env, legacy)) {
      report('Market data', [], 'Remove NEXT_PUBLIC_FINNHUB_API_KEY, rotate the key and rebuild with FINNHUB_API_KEY.');
    }
    report('Database', ['MONGODB_URI'], 'Set a transaction-capable MongoDB URI with a database name.');
    report('Authentication', ['BETTER_AUTH_SECRET', 'BETTER_AUTH_URL'], 'Set an independent random secret and the exact app origin.');
    if (present('BETTER_AUTH_URL') && !(production ? secure : origin)(env.BETTER_AUTH_URL)) {
      report('Authentication', [], 'Correct BETTER_AUTH_URL to an app origin. Production requires HTTPS.');
    }
    report('Market data', ['FINNHUB_API_KEY'], 'Set the private Finnhub key on the server for search, quotes and news.');
    function enabled(feature, key) {
      if (env[key] === 'true') return true;
      const invalid = Boolean(env[key]) && env[key] !== 'false';
      report(feature, [], invalid ? 'Use true or false for ' + key + '.' :
        'Leave ' + key + ' disabled unless its prerequisites are verified.', invalid);
      return false;
    }
    enabled('Optional filings', 'FINNHUB_FILINGS');
    enabled('Optional analysts', 'FINNHUB_ANALYSTS');
    const earnings = enabled('Optional earnings', 'FINNHUB_EARNINGS');
    if (enabled('Earnings reminders', 'EARNINGS_REMINDERS_ENABLED') && !earnings) {
      report('Earnings reminders', [], 'Verify calendar access and enable FINNHUB_EARNINGS or disable reminders.');
    }
    const alerts = enabled('Alert schedule', 'ALERT_SCHEDULE_ENABLED');
    if (alerts) {
      report('Alert schedule', ['ALERT_SESSION_WINDOWS'], 'Supply verified exchange sessions.');
      const now = Math.floor(Date.now() / 1000);
      const { sessions } = readCalendar(env.ALERT_SESSION_WINDOWS, now);
      const coverage = [...sessions.values()].map(list => coverageAt(list, now));
      if (present('ALERT_SESSION_WINDOWS') && (!coverage.length || coverage.some(row => row.state === 'expired'))) {
        report('Alert schedule', [], 'Provide verified current or future sessions for every symbol in ALERT_SESSION_WINDOWS.');
      } else if (coverage.some(row => row.lastSession)) {
        report('Alert schedule', [], 'Renew ALERT_SESSION_WINDOWS before the next session for symbols on their final window.', false);
      }
      if (!pollMinutes(env.ALERT_POLL_MINUTES)) {
        report('Alert schedule', [], 'Set ALERT_POLL_MINUTES to 5, 10, 15 or 30.');
      }
    }
    report('AI', ['GEMINI_API_KEY'], 'Set for sentiment and personalization or keep text fallbacks.', false);
    if (present('GEMINI_API_KEY')) {
      for (const key of ['GEMINI_SENTIMENT_MODEL', 'GEMINI_MAIL_MODEL']) {
        if (env[key] && !validGeminiModel(env[key])) report('AI', [], 'Correct ' + key + ' or unset it to use the default.');
      }
      const timeout = Number(env.WELCOME_AI_TIMEOUT_MS);
      if (env.WELCOME_AI_TIMEOUT_MS && (!Number.isInteger(timeout) || timeout < 100 || timeout > 5000)) {
        report('AI', [], 'Set WELCOME_AI_TIMEOUT_MS between 100 and 5000 or unset it.');
      }
    }
    report('Admin', ['STOCKSENSE_ADMIN_IDS'], 'Leave empty to deny access or allow only trusted account IDs.', false);
    if (present('STOCKSENSE_ADMIN_IDS') && !env.STOCKSENSE_ADMIN_IDS.split(',').every(id => /^[\w-]{1,128}$/.test(id.trim()))) {
      report('Admin', [], 'Correct STOCKSENSE_ADMIN_IDS to comma-separated account IDs.');
    }

    const jobs = production || alerts || env.EARNINGS_REMINDERS_ENABLED === 'true';
    if (production || !['true', '1'].includes(env.INNGEST_DEV)) {
      report('Inngest scheduling', ['INNGEST_EVENT_KEY', 'INNGEST_SIGNING_KEY'], 'Provision matching keys and sync functions.', jobs);
    }
    if (production && (env.INNGEST_DEV || env.INNGEST_BASE_URL)) {
      report('Inngest scheduling', [], 'Unset INNGEST_DEV and INNGEST_BASE_URL in production.');
    }
    if (production) {
      report('Mail', ['MAIL_TRANSPORT'], 'Set MAIL_TRANSPORT=brevo or resend. SMTP credentials cannot authorize an HTTPS provider.');
      if (env.CI || env.NODE_TEST_CONTEXT || env.VITEST || env.JEST_WORKER_ID) {
        report('Mail', [], 'Remove CI and test flags from the production runtime to prevent capture.');
      }
    }
    const transport = env.MAIL_TRANSPORT || (production ? 'resend' : 'capture');
    if (production && present('MAIL_TRANSPORT') && transport !== 'resend' && transport !== 'brevo') {
      report('Mail', [], 'Use MAIL_TRANSPORT=brevo or resend in production.');
    }
    if (env.DAILY_DIGEST_ENABLED && !['true', 'false'].includes(env.DAILY_DIGEST_ENABLED)) {
      report('Mail', [], 'Set DAILY_DIGEST_ENABLED to true or false.');
    }
    if (transport === 'brevo') {
      report('Mail', ['MAIL_FROM'], 'Set MAIL_FROM to one address verified in Brevo.');
      report('Mail', ['BREVO_API_KEY'], 'Set the server-side Brevo API key.');
      if (present('MAIL_FROM') && !validSender(env.MAIL_FROM.trim(), 'brevo')) {
        report('Mail', [], 'Use the bare verified Brevo sender address.');
      }
      if (env.BREVO_DELIVERY_ENABLED !== 'true') {
        report('Mail', [], 'Brevo delivery paused. Verify the sender and review queued work before setting BREVO_DELIVERY_ENABLED=true.');
      }
    } else if (production || transport === 'resend') {
      report('Mail', ['MAIL_FROM'], 'Set MAIL_FROM to one bare address on a domain verified in Resend.');
      report('Mail', ['RESEND_API_KEY'], 'Set RESEND_API_KEY with sending permission for the verified domain.');
      if (present('MAIL_FROM') && !validSender(env.MAIL_FROM.trim())) {
        report('Mail', [], 'Set MAIL_FROM to one address on your verified domain.');
      }
    } else if (!production && transport === 'gmail') {
      report('Mail', ['NODEMAILER_EMAIL', 'NODEMAILER_PASSWORD'], 'Set local Gmail credentials or use capture.');
    } else if (production || transport !== 'capture') {
      report('Mail', [], 'Use brevo or resend in production. Only local development supports capture or gmail.');
    }
    report('Mail links', ['MAIL_APP_URL', 'MAIL_UNSUBSCRIBE_SECRET'], 'Supply the HTTPS origin and a separate signing secret for messages.', jobs || transport !== 'capture');
    if (present('MAIL_APP_URL') && !linkOrigin(env.MAIL_APP_URL, production ? env.BETTER_AUTH_URL : undefined)) {
      report('Mail links', [], 'Set MAIL_APP_URL to the deployed HTTPS origin matching BETTER_AUTH_URL without a path.');
    }
    if (present('MAIL_UNSUBSCRIBE_SECRET') && !independentSecret(env)) {
      report('Mail links', [], 'Use an independent MAIL_UNSUBSCRIBE_SECRET of at least 32 characters.');
    }
    return { rows, failed };
  } catch {
    return { rows: [{ feature: 'Configuration', missing: [], action: 'Check environment access and retry.' }], failed: true };
  }
}

if (import.meta.main) {
  const result = diagnose(process.env, process.argv.includes('--production'));
  console.log(JSON.stringify(result.rows, null, 2));
  process.exitCode = Number(result.failed);
}
