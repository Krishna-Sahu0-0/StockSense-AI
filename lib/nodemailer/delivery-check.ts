import 'server-only';
import { connectToDatabase } from '@/database/mongoose';
import { sendBrevoCheck } from '@/lib/nodemailer';
import { scheduleBlocker } from '@/lib/schedule-readiness';

// A deployment operator must arm a specific check. It cannot release queued mail.
export function deliveryCheckId(email?: string) {
    const env = process.env;
    const id = env.BREVO_TEST_ID;
    if (!id || !/^[a-f0-9]{32}$/.test(id) || !email || email.toLowerCase() !== env.MAIL_FROM?.trim().toLowerCase() ||
        env.MAIL_TRANSPORT !== 'brevo' || env.BREVO_DELIVERY_ENABLED !== 'false' ||
        scheduleBlocker({ ...env, BREVO_DELIVERY_ENABLED: 'true' })) return null;
    return id;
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
    console.info(JSON.stringify({ operation: 'mail.check', status }));
    return status === 'accepted' ? 'Brevo accepted the test. Check the sender inbox.' :
        'No acceptance confirmed. Check Brevo transactional logs.';
}
