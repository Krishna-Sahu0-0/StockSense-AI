import 'server-only';
import { createHash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { validSender } from '@/lib/nodemailer/config';
import nodemailer from 'nodemailer';
import type { Mail } from '@/lib/nodemailer/render';

type Provider = 'brevo' | 'resend' | 'gmail' | 'capture';
export type MailResult = { provider: Provider; attempted?: false } & (
    | { status: 'accepted'; acceptanceId: string; confirmation: 'pending' }
    | { status: 'captured' }
    | { status: 'retryable' | 'permanent' | 'unknown'; code: string; action?: string }
);

const timeout = 10_000;
const mailbox = /^[a-z0-9_+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

// Bounded process-local previews. Never include messages in logs or job results.
const captures = new Map<string, Mail>();
export function capturedMail() {
    return Array.from(captures.values());
}

async function resend(mail: Mail, key: string): Promise<MailResult> {
    const provider = 'resend';
    const from = process.env.MAIL_FROM?.trim();
    const token = process.env.RESEND_API_KEY?.trim();
    if (!from || !validSender(from)) {
        return { provider, attempted: false, status: 'permanent', code: 'INVALID_SENDER',
            action: 'Set MAIL_FROM to a single address on a domain verified in Resend.' };
    }
    if (!token) return { provider, attempted: false, status: 'permanent', code: 'MISSING_API_KEY',
        action: 'Set RESEND_API_KEY in the server environment.' };

    const signal = AbortSignal.timeout(timeout);
    try {
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST', redirect: 'error', cache: 'no-store', signal,
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key },
            body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
        });
        const status = response.status;
        if (status === 429) return { provider, status: 'retryable', code: 'RATE_LIMITED' };
        if (status === 408 || status === 504) return { provider, status: 'unknown', code: 'TIMEOUT' };
        if (status >= 500) return { provider, status: 'retryable', code: 'PROVIDER_UNAVAILABLE' };
        if (status === 409) {
            const conflict = await response.json();
            return conflict?.name === 'concurrent_idempotent_requests'
                ? { provider, status: 'retryable', code: 'IN_PROGRESS' }
                : { provider, status: 'permanent', code: 'IDEMPOTENCY_CONFLICT' };
        }
        if (status === 401) return { provider, status: 'permanent', code: 'UNAUTHORIZED',
            action: 'Check RESEND_API_KEY and sending permission for MAIL_FROM.' };
        if (status === 403) return { provider, status: 'permanent', code: 'FORBIDDEN',
            action: 'Check Resend sending permissions and verify the MAIL_FROM domain.' };
        if (!response.ok) return { provider, status: 'permanent', code: 'REJECTED' };
        const data = await response.json();
        if (typeof data?.id !== 'string' || !uuid.test(data.id)) {
            return { provider, status: 'unknown', code: 'INVALID_RECEIPT' };
        }
        return { provider, status: 'accepted', acceptanceId: data.id, confirmation: 'pending' };
    } catch (error) {
        const timedOut = signal.aborted || (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name));
        return { provider, status: 'unknown', code: timedOut ? 'TIMEOUT' : 'NO_RECEIPT' };
    }
}

async function brevo(mail: Mail, key: string): Promise<MailResult> {
    const provider = 'brevo';
    const from = process.env.MAIL_FROM?.trim();
    const token = process.env.BREVO_API_KEY?.trim();
    if (!from || !validSender(from, provider)) {
        return { provider, attempted: false, status: 'permanent', code: 'INVALID_SENDER' };
    }
    if (!token) return { provider, attempted: false, status: 'permanent', code: 'MISSING_API_KEY' };
    // Stable, opaque identifier. Never rely on batch deduplication for single sends.
    const idempotencyKey = [key.slice(0, 8), key.slice(8, 12), '4' + key.slice(13, 16),
        'a' + key.slice(17, 20), key.slice(20, 32)].join('-');
    const signal = AbortSignal.timeout(timeout);
    try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST', redirect: 'error', cache: 'no-store', signal,
            headers: { 'api-key': token, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sender: { name: 'StockSense AI', email: from }, to: [{ email: mail.to }],
                subject: mail.subject, textContent: mail.text, htmlContent: mail.html, headers: { idempotencyKey },
            }),
        });
        const status = response.status;
        if (status === 429) return { provider, status: 'retryable', code: 'RATE_LIMITED' };
        if (status === 401 || status === 403) return { provider, status: 'permanent', code: 'ACCESS_DENIED' };
        if (status >= 400 && status < 500 && status !== 408 && status !== 409) {
            if (status !== 400 || (await response.json())?.code !== 'duplicate_parameter') {
                return { provider, status: 'permanent', code: 'REJECTED' };
            }
        }
        if (status !== 201) return { provider, status: 'unknown', code: 'NO_RECEIPT' };
        const id = (await response.json())?.messageId;
        if (typeof id !== 'string' || !id.trim()) return { provider, status: 'unknown', code: 'INVALID_RECEIPT' };
        return { provider, status: 'accepted', acceptanceId: digest(id), confirmation: 'pending' };
    } catch {
        return { provider, status: 'unknown', code: signal.aborted ? 'TIMEOUT' : 'NO_RECEIPT' };
    }
}

// This separate, server-only diagnostic accepts no caller-supplied content or recipient.
export async function sendBrevoCheck(id: string): Promise<MailResult> {
    if (mailTransport().mode !== 'brevo' || !/^[a-f0-9]{32}$/.test(id) ||
        process.env.BREVO_TEST_ID !== id || process.env.BREVO_DELIVERY_ENABLED !== 'false') {
        return { provider: 'brevo', attempted: false, status: 'permanent', code: 'DELIVERY_PAUSED' };
    }
    const text = 'Your StockSense AI email test reached this inbox. Automatic emails remain paused.';
    return brevo({ to: process.env.MAIL_FROM?.trim() ?? '', subject: 'StockSense AI email test',
        text, html: '<p>' + text + '</p>' }, digest('delivery-check/' + id));
}

async function gmail(mail: Mail): Promise<MailResult> {
    const provider = 'gmail';
    const user = process.env.NODEMAILER_EMAIL;
    const pass = process.env.NODEMAILER_PASSWORD;
    if (!user || !mailbox.test(user) || !pass) {
        return { provider, attempted: false, status: 'permanent', code: 'MISSING_SMTP_CONFIG',
            action: 'Set NODEMAILER_EMAIL and NODEMAILER_PASSWORD for local Gmail.' };
    }
    try {
        const transport = nodemailer.createTransport({
            service: 'gmail', auth: { user, pass },
            connectionTimeout: timeout, greetingTimeout: timeout, socketTimeout: timeout,
        });
        const result = await transport.sendMail({ ...mail, from: user });
        if (!result.accepted.length) return { provider, status: 'permanent', code: 'REJECTED' };
        // SMTP Message-ID can contain a domain. Retain only an opaque correlation hash.
        return { provider, status: 'accepted', acceptanceId: digest(result.messageId), confirmation: 'pending' };
    } catch (error) {
        const { responseCode, code } = error as { responseCode?: number; code?: string } ?? {};
        if (responseCode && responseCode >= 500) return { provider, status: 'permanent', code: 'REJECTED' };
        if (responseCode && responseCode >= 400) return { provider, status: 'retryable', code: 'SMTP_TEMPORARY' };
        return { provider, status: 'unknown', code: code === 'ETIMEDOUT' ? 'TIMEOUT' : 'NO_RECEIPT' };
    }
}

export function mailTransport() {
    const env = process.env;
    const testing = env.NODE_ENV === 'test' || env.CI || env.NODE_TEST_CONTEXT ||
        env.npm_lifecycle_event === 'test' || env.VITEST || env.JEST_WORKER_ID;
    const production = env.NODE_ENV === 'production' || env.RENDER === 'true';
    const mode = testing ? 'capture' : env.MAIL_TRANSPORT || (production ? 'unconfigured' : 'capture');
    return { production, testing, mode };
}

export async function deliverMail(mail: Mail, logicalId: string): Promise<MailResult> {
    const { production, testing, mode } = mailTransport();
    const provider = mode === 'brevo' || mode === 'gmail' || mode === 'capture' ? mode : 'resend';
    if (!logicalId || typeof mail.to !== 'string' || !mailbox.test(mail.to) || /[\r\n]/.test(mail.subject)) {
        return { provider, attempted: false, status: 'permanent', code: 'INVALID_MESSAGE' };
    }
    const key = digest(logicalId);
    if (mode === 'capture' && (!production || testing)) {
        if (!captures.has(key)) {
            if (captures.size >= 100) captures.delete(captures.keys().next().value!);
            captures.set(key, { ...mail });
            channel('stocksense.mail.capture').publish({ ...mail });
        }
        return { provider: 'capture', status: 'captured' };
    }
    if (mode === 'gmail' && !production && process.env.NODE_ENV === 'development') return gmail(mail);
    if (mode === 'brevo') {
        if (process.env.BREVO_DELIVERY_ENABLED !== 'true') {
            return { provider, attempted: false, status: 'permanent', code: 'DELIVERY_PAUSED' };
        }
        return brevo(mail, key);
    }
    if (mode === 'resend') return resend(mail, key);
    return { provider, attempted: false, status: 'permanent', code: 'INVALID_TRANSPORT',
        action: 'Use MAIL_TRANSPORT=brevo or resend in production. Gmail is local development only.' };
}
