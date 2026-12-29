import 'server-only';
import { connectToDatabase } from '@/database/mongoose';
import { sendBrevoCheck } from '@/lib/nodemailer';
import { independentSecret, linkOrigin, validSender } from '@/lib/nodemailer/config';
import { scheduleBlocker } from '@/lib/schedule-readiness';

// The fixed test has no links or subscription data. Keep scheduled delivery gated separately.
let lastNotice = '';
function report(reason: string) {
    if (lastNotice !== reason) {
        lastNotice = reason;
        console.info(JSON.stringify({ operation: 'mail.readiness', reason }));
    }
    return null;
}

function deliveryCheckId(email?: string) {
    const env = process.env;
    const id = env.BREVO_TEST_ID;
    if (!id || env.BREVO_DELIVERY_ENABLED !== 'false' || !email) return null;
    if (!/^[a-f0-9]{32}$/.test(id)) return report('invalid check id');
    const from = env.MAIL_FROM?.trim() ?? '';
    if (!validSender(from, 'brevo')) return report('sender configuration');
    if (email.toLowerCase() !== from.toLowerCase()) return null;
    if (env.MAIL_TRANSPORT !== 'brevo' || !env.BREVO_API_KEY?.trim()) return report('provider configuration');
    if (env.CI || env.NODE_ENV === 'test' || env.NODE_TEST_CONTEXT || env.VITEST || env.JEST_WORKER_ID ||
        env.npm_lifecycle_event === 'test') return report('test environment');
    const blocked = scheduleBlocker({ ...env, BREVO_DELIVERY_ENABLED: 'true' });
    if (!independentSecret(env)) report('link secret');
    else if (!linkOrigin(env.MAIL_APP_URL, env.BETTER_AUTH_URL ?? '')) report('origin mismatch');
    else report(blocked ?? 'schedule settings present');
    return id;
}

// A signup starts pending without a due date. Count it before enabling reconciliation.
// Keep aggregate diagnostics in server logs, never in the browser or in a mail payload.
export async function canCheckMail(email?: string) {
    const _id = deliveryCheckId(email);
    if (!_id) return false;
    try {
        const db = (await connectToDatabase()).connection.db;
        if (!db) return false;
        const check = await db.collection<{ _id: string }>('mailChecks').findOne({ _id },
            { projection: { _id: 1 }, maxTimeMS: 1000 });
        if (!check) return true;

        // Include active leases and historical queued rows for review. Some may never be retried.
        const outstanding = await db.collection('user').countDocuments({
            welcomeState: { $in: ['pending', 'queued', 'sending', 'retryable'] },
        }, { limit: 100, maxTimeMS: 1000 });
        console.info(JSON.stringify({ operation: 'mail.backlog', outstandingCappedAt100: outstanding }));
    } catch {
        console.info(JSON.stringify({ operation: 'mail.backlog', outstandingCappedAt100: null }));
    }
    return false;
}

export async function checkDelivery(email?: string) {
    const _id = deliveryCheckId(email);
    if (!_id) return 'Check unavailable.';
    const db = (await connectToDatabase()).connection.db;
    if (!db) return 'Check unavailable.';
    const checks = db.collection<{ _id: string; at: Date; status: string }>('mailChecks');
    // A timeout or crash must never release this reservation. Check the provider logs.
    const claim = await checks.updateOne({ _id }, { $setOnInsert: { at: new Date(), status: 'reserved' } },
        { upsert: true, writeConcern: { w: 'majority' } });
    if (!claim.upsertedCount) return 'Already requested. Check Brevo transactional logs.';
    const result = await sendBrevoCheck(_id);
    const status = 'code' in result ? result.code : result.status;
    await checks.updateOne({ _id }, { $set: { status } });
    // Only report an aggregate to the operator. Never send pending welcomes as part of this test.
    const due = await db.collection('user').countDocuments({
        welcomeState: { $in: ['pending', 'queued', 'sending', 'retryable'] },
        welcomeDue: { $lte: new Date() },
    }, { limit: 100, maxTimeMS: 1000 }).catch(() => null);
    console.info(JSON.stringify({ operation: 'mail.check', status, dueWelcomesCappedAt100: due }));
    return status === 'accepted' ? 'Brevo accepted the test. Check the sender inbox.' :
        'No acceptance confirmed. Check Brevo transactional logs.';
}
