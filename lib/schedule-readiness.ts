import 'server-only';
import { independentSecret, linkOrigin, validSender } from '@/lib/nodemailer/config';

// Configuration only. Inngest sync, sender verification and feed access are external.
export function scheduleBlocker(env: Record<string, string | undefined>) {
    if (!env.FINNHUB_API_KEY?.trim()) return 'market access';
    const testing = env.CI || env.NODE_ENV === 'test' || env.NODE_TEST_CONTEXT || env.VITEST || env.JEST_WORKER_ID;
    const production = env.RENDER === 'true' || env.NODE_ENV === 'production';
    const local = env.RENDER !== 'true' && (!production || testing) && ['1', 'true'].includes(env.INNGEST_DEV ?? '');
    if (!local && (env.INNGEST_DEV || env.INNGEST_BASE_URL ||
        !env.INNGEST_EVENT_KEY?.trim() || !env.INNGEST_SIGNING_KEY?.trim())) return 'workflow configuration';
    if (!independentSecret(env) || !linkOrigin(env.MAIL_APP_URL, production && !local ? env.BETTER_AUTH_URL ?? '' : undefined)) {
        return 'email links';
    }
    if (local && (testing || !env.MAIL_TRANSPORT || env.MAIL_TRANSPORT === 'capture')) return null;
    if (local && env.NODE_ENV === 'development' && env.MAIL_TRANSPORT === 'gmail' &&
        env.NODEMAILER_EMAIL?.trim() && env.NODEMAILER_PASSWORD?.trim()) return null;
    if (!testing && env.MAIL_TRANSPORT === 'brevo') {
        return env.BREVO_DELIVERY_ENABLED === 'true' && env.BREVO_API_KEY?.trim() &&
            validSender(env.MAIL_FROM?.trim() ?? '', 'brevo') ? null : 'email delivery';
    }
    if (testing || env.MAIL_TRANSPORT !== 'resend' || !env.RESEND_API_KEY?.trim() ||
        !validSender(env.MAIL_FROM?.trim() ?? '')) return 'email delivery';
    return null;
}

export function earningsEnabled(env: Record<string, string | undefined>) {
    return env.EARNINGS_REMINDERS_ENABLED === 'true' && env.FINNHUB_EARNINGS === 'true' && !scheduleBlocker(env);
}
