import 'server-only';
import { earningsEnabled } from '@/lib/schedule-readiness';
import { outcome } from '@/lib/nodemailer/outcomes';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/database/mongoose';
import { Watchlist } from '@/database/models/watchlist.model';
import { validSymbol } from '@/lib/access';
import { earningsCalendar, marketDate } from '@/lib/insights';
import { inngest } from '@/lib/inngest/client';
import { mailOrigin, preferenceId, unsubscribeUrl } from '@/lib/notification-preferences';
import { deliverMail, mailTransport, type MailResult } from '@/lib/nodemailer';
import { template } from '@/lib/nodemailer/templates';
import { safeError } from '@/lib/safe-error';

type Event = Awaited<ReturnType<typeof earningsCalendar>>[number];
type Job = { userId: string; event: Event };
type Delivery = { _id: string; fingerprint: string; due: number; attempts: number; receipt?: MailResult };

const enabled = () => earningsEnabled(process.env);

async function database() {
    const { connection } = await connectToDatabase();
    if (!connection.db) throw new Error('Database unavailable');
    return {
        users: connection.db.collection<{ _id: ObjectId | string; earnings: boolean; email: string }>('user'),
        deliveries: connection.db.collection<Delivery>('earningsDeliveries'),
    };
}

export async function earningsJobs(now: number) {
    const date = marketDate(now, 1);
    const events = await earningsCalendar(date, date);
    if (!events.length) return [];
    const { users } = await database();
    const optedIn = await users.find({ earnings: true }, { projection: { _id: 1 } }).toArray();
    const rows = await Watchlist.find({ userId: { $in: optedIn.map(user => String(user._id)) },
        symbol: { $in: events.map(event => event.symbol) } }, { userId: 1, symbol: 1 }).lean();
    return rows.flatMap(row => events.filter(event => event.symbol === row.symbol)
        .map(event => ({ userId: row.userId, event })));
}

export async function remind({ userId, event }: Job, now: number) {
    const { symbol, date, year, quarter } = event;
    if (typeof userId !== 'string' || !userId || !validSymbol(symbol) || date !== marketDate(now, 1)) return outcome('skipped');
    const current = await earningsCalendar(date, date, symbol);
    if (!current.some(item => item.symbol === symbol && item.year === year && item.quarter === quarter)) return outcome('skipped');
    const { users, deliveries } = await database();
    const _id = /^[0-9a-f]{24}$/.test(userId) ? new ObjectId(userId) : userId;
    const user = await users.findOne({ _id, earnings: true }, { projection: { email: 1 } });
    if (!user?.email || !await Watchlist.exists({ userId, symbol })) return outcome('skipped');
    const owner = preferenceId(user._id);
    const key = createHash('sha256').update(JSON.stringify([owner, symbol, year, quarter, date])).digest('hex');
    const subject = symbol + ' earnings expected on ' + date;
    const mail = { to: user.email, subject, ...template(subject, [
        { text: 'Finnhub lists Q' + quarter + ' ' + year + ' earnings for ' + date + ' (US Eastern). Dates can change.' },
        { text: 'View company', href: mailOrigin() + '/stocks/' + symbol },
        { text: 'Unsubscribe from earnings reminders', href: unsubscribeUrl(owner, 'earnings', Date.parse(marketDate(now))) },
    ]) };
    const mode = mailTransport().mode;
    const fingerprint = createHash('sha256').update(JSON.stringify([mode, process.env.MAIL_FROM, mail])).digest('hex');
    const inserted = await deliveries.updateOne({ _id: key },
        { $setOnInsert: { fingerprint, attempts: 1, due: now + 120000 } }, { upsert: true });
    let attempt = 1;
    if (!inserted.upsertedCount) {
        if (mode === 'gmail') return outcome('skipped');
        const leased = await deliveries.findOneAndUpdate({
            _id: key, fingerprint, due: { $lte: now }, attempts: { $lt: 3 },
            ...(mode === 'brevo' ? { 'receipt.status': 'retryable' } :
                { $or: [{ receipt: { $exists: false } }, { 'receipt.status': 'retryable' }] }),
        }, { $inc: { attempts: 1 }, $set: { due: now + 120000 }, $unset: { receipt: '' } }, { returnDocument: 'after' });
        if (!leased) return outcome('skipped');
        attempt = leased.attempts;
    }
    if (!await Watchlist.exists({ userId, symbol }) ||
        !await users.findOne({ _id, email: mail.to, earnings: true }, { projection: { _id: 1 } })) {
        await deliveries.updateOne({ _id: key, attempts: attempt }, { $unset: { due: '' } });
        return outcome('skipped');
    }
    const receipt = await deliverMail(mail, 'earnings/' + key);
    await deliveries.updateOne({ _id: key, attempts: attempt }, { $set: { receipt } });
    return outcome(receipt.status === 'retryable' && attempt === 3 ? 'failed' : receipt.status, receipt);
}

function failed(): never {
    throw safeError('earnings.reminders', 'WORKER_FAILED');
}

const schedule = inngest.createFunction({ id: 'watchlist-earnings' }, { cron: '0 13,18 * * *' },
    async ({ step }) => {
        if (!enabled()) return;
        const jobs = await step.run('calendar', () => earningsJobs(Date.now()).catch(failed));
        for (let i = 0; i < jobs.length; i += 100) {
            await step.sendEvent('reminders-' + i, jobs.slice(i, i + 100).map(data => ({ name: 'app/earnings.remind', data })));
        }
    });

const worker = inngest.createFunction({ id: 'deliver-earnings', concurrency: 3 }, { event: 'app/earnings.remind' },
    async ({ event, step }) => {
        if (enabled()) return step.run('recheck-and-send', () => remind(event.data as Job, Date.now()).catch(failed));
    });

export const earningsWorkflows = enabled() ? [schedule, worker] : [];
