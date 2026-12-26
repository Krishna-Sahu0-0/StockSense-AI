import 'server-only';
import { createHash } from 'node:crypto';
import { channel } from 'node:diagnostics_channel';
import { validSender } from '@/lib/nodemailer/config';
import nodemailer from 'nodemailer';
import type { Mail } from '@/lib/nodemailer/render';

type Provider = 'resend' | 'gmail' | 'capture';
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
    const provider = mode === 'gmail' || mode === 'capture' ? mode : 'resend';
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
    if (mode === 'resend') return resend(mail, key);
    return { provider, attempted: false, status: 'permanent', code: 'INVALID_TRANSPORT',
        action: 'Use MAIL_TRANSPORT=resend in production. Gmail is local development only.' };
}
