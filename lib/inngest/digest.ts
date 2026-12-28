import 'server-only';
import { scheduleBlocker } from '@/lib/schedule-readiness';
import { geminiModel, validGeminiModel } from '@/lib/gemini-model';
import { createHash } from 'node:crypto';
import type { GetStepTools } from 'inngest';
import type { inngest } from '@/lib/inngest/client';
import { connectToDatabase } from '@/database/mongoose';
import { getAllUsersForNewsEmail, getRecipientSymbols, type DigestRecipient } from '@/lib/inngest/recipients';
import { NEWS_SUMMARY_EMAIL_PROMPT } from '@/lib/inngest/prompts';
import { getNews } from '@/lib/news';
import { analyzeSentiment, type CompanySentiment } from '@/lib/sentiment';
import { stillSubscribed } from '@/lib/notification-preferences';
import { digestArticles, summaries } from '@/lib/nodemailer/content';
import { deliverMail, mailTransport, type MailResult } from '@/lib/nodemailer';
import { digestDate, renderNews } from '@/lib/nodemailer/render';

type Step = GetStepTools<typeof inngest>;
type Status = 'accepted' | 'alreadyAccepted' | 'previousFailure' | 'alreadyCaptured' | 'captured' | 'unknown' | 'failed' |
    'lookupError' | 'noNews' | 'optedOut' | 'retryable';
type Result = { status: Status; attempts?: number; rejected?: boolean; fallback?: boolean; general?: boolean };
type Entry = {
    _id: string;
    state: 'sending' | 'retryable' | 'finished';
    result?: Result;
    receipt?: MailResult;
    fingerprint?: string;
    started?: number;
};

async function ledger() {
    const { connection } = await connectToDatabase();
    if (!connection.db) throw new Error('Database unavailable');
    return connection.db.collection<Entry>('digestDeliveries');
}

// A failed inference must resolve within this recipient's step, without SDK inference retries.
async function summarize(input: ReturnType<typeof digestArticles>) {
    const key = process.env.GEMINI_API_KEY?.trim();
    const model = geminiModel(process.env.GEMINI_MAIL_MODEL);
    if (!key || !validGeminiModel(model)) return '';
    try {
        const data = input.map(({ id, headline, summary }) => ({ id, headline, summary }));
        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
            method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({
                generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1536 },
                contents: [{ role: 'user', parts: [{ text: NEWS_SUMMARY_EMAIL_PROMPT + '\n' + JSON.stringify(data) }] }],
            }),
        });
        if (!response.ok) return '';
        const parts = (await response.json())?.candidates?.[0]?.content?.parts;
        const raw = parts?.length === 1 ? parts[0]?.text : '';
        return summaries(raw, input) ? raw as string : '';
    } catch {
        return '';
    }
}

function replay(row: Entry | null): Result {
    if (!row || row.state !== 'finished' || !row.result) return { status: 'unknown' };
    switch (row.result.status) {
        case 'accepted': return { status: 'alreadyAccepted' };
        case 'captured': return { status: 'alreadyCaptured' };
        case 'failed': return { status: 'previousFailure' };
        default: return { status: row.result.status };
    }
}

type Draft = { articles: MarketNewsArticle[]; general: boolean; response: string; sentiment: CompanySentiment[] };

async function prepare(user: DigestRecipient, key: string): Promise<Result | Draft> {
    try {
        const prior = await (await ledger()).findOne({ _id: key });
        if (prior) return replay(prior);
        if (!await stillSubscribed(user.preferenceId, user.email, 'dailyNews')) return { status: 'optedOut' };
        const symbols = await getRecipientSymbols(user.id);
        const news = await getNews(symbols);
        if (news.status === 'unavailable') return { status: 'lookupError' };
        const general = news.source !== 'company';
        const articles = news.articles.filter(article => general
            ? article.category === 'general'
            : article.category === 'company' && symbols.includes(article.related));
        const input = digestArticles(articles);
        if (!input.length) return { status: 'noNews' };
        const [response, sentiment] = await Promise.all([
            summarize(input), general ? [] : analyzeSentiment(articles, symbols).catch(() => []),
        ]);
        return { articles, general, response, sentiment };
    } catch {
        return { status: 'lookupError' };
    }
}

async function send(user: DigestRecipient, key: string, issuedAt: number, draft: Draft, retry: boolean): Promise<Result> {
    let claimed = false;
    let rendering = false;
    let attempted = false;
    try {
        const records = await ledger();
        rendering = true;
        const mail = renderNews({ ...draft, email: user.email, preferenceId: user.preferenceId, issuedAt });
        rendering = false;
        if (!mail) return { status: 'noNews' };
        const mode = mailTransport().mode;
        const fingerprint = createHash('sha256').update(JSON.stringify([mode, process.env.MAIL_FROM, mail])).digest('hex');
        if (retry) {
            // A delayed checkpoint must not send changed content or outlive provider deduplication.
            claimed = !!(await records.updateOne({ _id: key, state: 'retryable', fingerprint,
                started: { $gt: Date.now() - 23 * 3600_000 } },
                { $set: { state: 'sending' } })).matchedCount;
        } else {
            claimed = !!(await records.updateOne({ _id: key },
                { $setOnInsert: { state: 'sending', fingerprint, started: Date.now() } }, { upsert: true })).upsertedCount;
        }
        if (!claimed) {
            const prior = await records.findOne({ _id: key });
            // The first attempt may have recorded a transient failure before Inngest
            // checkpointed its result. Resume the backoff using the memoized draft.
            if (!retry && prior?.state === 'retryable') return { status: 'retryable' };
            return replay(prior);
        }

        const subscribed = await stillSubscribed(user.preferenceId, user.email, 'dailyNews').catch(() => null);
        if (!subscribed) {
            const result: Result = { status: subscribed === null ? 'lookupError' : 'optedOut' };
            await records.updateOne({ _id: key, state: 'sending' }, { $set: { state: 'finished', result } });
            return result;
        }
        attempted = true;
        const receipt = await deliverMail(mail, 'daily/' + key);
        attempted = receipt.attempted !== false;
        const status = receipt.status === 'permanent' || ((retry || mode === 'gmail') && receipt.status === 'retryable')
            ? 'failed' : receipt.status;
        const result = { status, fallback: !draft.response, general: draft.general } satisfies Result;
        await records.updateOne({ _id: key, state: 'sending' }, {
            $set: { state: status === 'retryable' ? 'retryable' : 'finished', receipt, result },
        });
        return { ...result, attempts: Number(attempted), rejected: attempted && receipt.status === 'permanent' };
    } catch {
        // After a claim the provider may have accepted the message. Never guess or resend.
        if (rendering) return { status: 'failed' };
        return attempted ? { status: 'unknown', attempts: 1 } : { status: 'lookupError' };
    }
}

async function recipient(step: Step, user: DigestRecipient, issuedAt: number): Promise<Result> {
    const key = createHash('sha256').update(JSON.stringify([user.preferenceId, digestDate(issuedAt)])).digest('hex');
    const draft = await step.run('prepare-' + key, () => prepare(user, key));
    if ('status' in draft) return draft;
    const first = await step.run('deliver-' + key, () => send(user, key, issuedAt, draft, false));
    if (first.status !== 'retryable') return first;
    await step.sleep('backoff-' + key, '1m');
    const second = await step.run('retry-' + key, () => send(user, key, issuedAt, draft, true));
    return { ...second, attempts: (first.attempts ?? 0) + (second.attempts ?? 0) };
}

export async function runDigest(step: Step) {
    const counts = { eligible: 0, skipped: 0, attempted: 0, attempts: 0, previousFailure: 0, alreadyCaptured: 0,
        accepted: 0, alreadyAccepted: 0, captured: 0, unknown: 0, failed: 0, rejected: 0,
        lookupError: 0, noNews: 0, optedOut: 0, fallback: 0, fallbackAccepted: 0, general: 0 };
    if (process.env.DAILY_DIGEST_ENABLED === 'false') return { ...counts, status: 'disabled' };
    if ((process.env.RENDER === 'true' || process.env.NODE_ENV === 'production') && scheduleBlocker(process.env)) {
        return { ...counts, status: 'configurationBlocked' };
    }
    const issuedAt = await step.run('digest-issued-at', () => Date.now());
    const date = digestDate(issuedAt);
    const users = await step.run('digest-audience', () => getAllUsersForNewsEmail().catch(() => null));
    if (!users) return { ...counts, date, status: 'lookupError', lookupError: 1 };
    if (!users.length) return { ...counts, date, status: 'noUsers' };
    counts.eligible = users.length;
    for (let offset = 0; offset < users.length; offset += 3) {
        const results = await Promise.all(users.slice(offset, offset + 3).map(user => recipient(step, user, issuedAt)));
        for (const result of results) {
            if (result.attempts) {
                counts.attempted++;
                counts.attempts += result.attempts;
            } else counts.skipped++;
            counts[result.status === 'retryable' ? 'failed' : result.status]++;
            if (result.rejected) counts.rejected++;
            if (result.fallback) counts.fallback++;
            if (result.fallback && result.status === 'accepted') counts.fallbackAccepted++;
            if (result.general) counts.general++;
        }
    }
    const problems = counts.failed + counts.previousFailure + counts.unknown + counts.lookupError;
    const successful = counts.accepted + counts.alreadyAccepted + counts.alreadyCaptured + counts.captured;
    const status = problems ? (successful ? 'partial' : 'failed') :
        successful ? 'success' : counts.noNews ? 'noNews' : 'optedOut';
    return { ...counts, date, status };
}
