import 'server-only';
import { scheduleBlocker } from '@/lib/schedule-readiness';
import { geminiModel, validGeminiModel } from '@/lib/gemini-model';
import { outcome } from '@/lib/nodemailer/outcomes';
import { createHash, randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { connectToDatabase } from '@/database/mongoose';
import { PERSONALIZED_WELCOME_EMAIL_PROMPT } from '@/lib/inngest/prompts';
import { deliverMail, mailTransport } from '@/lib/nodemailer';
import { welcomeIntro } from '@/lib/nodemailer/content';
import { renderWelcome } from '@/lib/nodemailer/render';
import { safeError } from '@/lib/safe-error';

const leaseMs = 5 * 60_000;
const maxAttempts = 3;
const replayWindow = 23 * 3600_000;
const skipped = outcome('skipped');

type WelcomeUser = {
    _id: ObjectId | string;
    email: string;
    name: string;
    country?: string;
    investmentGoals?: string;
    riskTolerance?: string;
    preferredIndustry?: string;
    welcomeState: string;
    welcomeKey?: string | null;
    welcomeAttempts?: number;
    welcomeDue?: Date;
    welcomeClaim?: string;
    welcomeGenerationMs?: number;
    welcomeReceipt?: { status: string };
    welcomePrepared?: { intro: string; hash: string; started: number };
};

async function users() {
    const { connection } = await connectToDatabase();
    if (!connection.db) throw new Error('Unavailable');
    return connection.db.collection<WelcomeUser>('user');
}

// Covers lost dispatch acknowledgements, missing events and expired worker leases.
// Historical queued rows without a due date may already have received mail.
export async function recoverWelcomes() {
    try {
        const due = await (await users()).find({
            welcomeState: { $in: ['pending', 'queued', 'sending', 'retryable'] },
            welcomeDue: { $lte: new Date() },
        }, { projection: { _id: 1 } }).sort({ welcomeDue: 1 }).limit(20).toArray();
        return due.map(row => String(row._id));
    } catch {
        throw safeError('welcome.recover', 'READ_FAILED');
    }
}

async function personalize(profile: unknown[]) {
    const key = process.env.GEMINI_API_KEY?.trim();
    const model = geminiModel(process.env.GEMINI_MAIL_MODEL);
    if (!key || !validGeminiModel(model)) return '';
    const configured = Number(process.env.WELCOME_AI_TIMEOUT_MS);
    const ms = Number.isInteger(configured) && configured >= 100 && configured <= 5000 ? configured : 1500;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<string>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(''); }, ms);
    });
    const request = async () => {
        const data = profile.map(value => typeof value === 'string' ? value.slice(0, 100) : '');
        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
            method: 'POST', redirect: 'error', cache: 'no-store', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
                generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 256 },
                contents: [{ role: 'user', parts: [{ text: PERSONALIZED_WELCOME_EMAIL_PROMPT + '\n' + JSON.stringify(data) }] }],
            }),
        });
        if (!response.ok) return '';
        const parts = (await response.json())?.candidates?.[0]?.content?.parts;
        return Array.isArray(parts) && parts.length === 1 ? parts[0]?.text : '';
    };
    try {
        return await Promise.race([request(), deadline]);
    } catch {
        return '';
    } finally {
        clearTimeout(timer);
    }
}

export async function processWelcome(userId: unknown) {
    // An email-only legacy event cannot prove which incarnation of an account it belongs to.
    if (typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(userId)) return skipped;
    if ((process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') && scheduleBlocker(process.env)) {
        return outcome('configurationBlocked');
    }
    const _id = /^[a-f0-9]{24}$/.test(userId) ? new ObjectId(userId) : userId;
    const welcomeKey = 'welcome/' + userId;
    const welcomeClaim = randomUUID();
    try {
        const collection = await users();
        const now = Date.now();
        const job = await collection.findOneAndUpdate({
            _id,
            welcomeKey: { $in: [null, welcomeKey] },
            $or: [
                { welcomeState: { $in: ['pending', 'queued'] } },
                { welcomeState: { $in: ['sending', 'retryable'] }, welcomeDue: { $lte: new Date(now) } },
            ],
        }, {
            $set: { welcomeState: 'sending', welcomeClaim, welcomeKey, welcomeDue: new Date(now + leaseMs) },
            $inc: { welcomeAttempts: 1 },
            $unset: { welcomeLease: '' },
        }, { returnDocument: 'after', projection: {
            country: 1, investmentGoals: 1, riskTolerance: 1, preferredIndustry: 1,
            welcomeAttempts: 1, welcomeReceipt: 1, welcomePrepared: 1, welcomeGenerationMs: 1,
        } });
        if (!job) return skipped;
        const claim = { _id, welcomeClaim, welcomeState: 'sending' };
        const attempts = Number(job.welcomeAttempts);
        const previous = job.welcomePrepared;
        const stop = async (status: 'unknown' | 'exhausted' | 'permanent') => {
            await collection.updateOne(claim, {
                $set: { welcomeState: status },
                $unset: { welcomeClaim: '', welcomeDue: '', welcomePrepared: '' },
            });
            return outcome(status);
        };
        // Bound crashes and preparation failures even if rendering never completes.
        if (attempts > maxAttempts) return stop(previous ? 'unknown' : 'exhausted');
        const start = Date.now();
        const intro = previous?.intro ?? JSON.stringify({ intro: welcomeIntro(await personalize([
            job.country, job.investmentGoals, job.riskTolerance, job.preferredIndustry,
        ])) });
        const generationMs = Number(job.welcomeGenerationMs ?? (Date.now() - start));
        const account = await collection.findOne(claim, { projection: { name: 1, email: 1 } });
        if (!account) return skipped;
        if (typeof account.email !== 'string' || typeof account.name !== 'string') {
            return stop('permanent');
        }
        const mail = renderWelcome({ email: account.email, name: account.name, intro });
        const { mode } = mailTransport();
        const hash = createHash('sha256').update(JSON.stringify([mode, process.env.MAIL_FROM, mail])).digest('hex');
        const started = previous?.started ?? Date.now();
        // Never replay changed content, switch providers or exceed the provider's dedup window.
        if (previous && (previous.hash !== hash || Date.now() - started >= replayWindow || mode === 'gmail' ||
            (mode === 'brevo' && job.welcomeReceipt?.status !== 'retryable'))) {
            return stop('unknown');
        }
        const prepared = await collection.updateOne({ ...claim, email: account.email, name: account.name }, {
            $set: { welcomePrepared: { intro, hash, started }, welcomeGenerationMs: generationMs },
            $unset: { welcomeReceipt: '' },
        });
        if (!prepared.matchedCount) return skipped;
        const deliveryStart = Date.now();
        const receipt = await deliverMail(mail, welcomeKey);
        const deliveryMs = Date.now() - deliveryStart;
        const retry = receipt.status === 'retryable' && attempts < maxAttempts;
        const welcomeState = receipt.status === 'retryable' && !retry ? 'exhausted' : receipt.status;
        await collection.updateOne(claim, {
            $set: { welcomeState, welcomeReceipt: receipt, welcomeDeliveryMs: deliveryMs,
                ...(retry ? { welcomeDue: new Date(Date.now() + leaseMs * attempts) } : {}) },
            $unset: retry ? { welcomeClaim: '' } : { welcomeClaim: '', welcomeDue: '', welcomePrepared: '' },
        });
        return { ...receipt, ...outcome(welcomeState, receipt), generationMs, deliveryMs };
    } catch {
        throw safeError('welcome.process', 'WORKER_FAILED');
    }
}
