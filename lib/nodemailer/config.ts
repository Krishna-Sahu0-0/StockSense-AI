// Syntax only. Verify senders and permissions at the provider.
export function validSender(value: string, provider: 'resend' | 'brevo' = 'resend') {
    const [local, domain, extra] = value.split('@');
    if (extra !== undefined || !domain || domain.length > 253 || local.length > 64 ||
        !/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*$/i.test(local)) return false;
    const labels = domain.split('.');
    return !/(^|\.)resend\.dev$/i.test(domain) &&
        (provider === 'brevo' || !/(^|\.)(gmail\.com|googlemail\.com)$/i.test(domain)) && labels.length >= 2 &&
        /^[a-z]{2,63}$/i.test(labels.at(-1)!) &&
        labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function linkOrigin(value?: string, expected?: string) {
    if (!value || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(value) || !URL.canParse(value)) return;
    const origin = new URL(value).origin;
    if (expected !== undefined && (!URL.canParse(expected) || new URL(expected).origin !== origin)) return;
    return origin;
}

export function independentSecret(env: Record<string, string | undefined>) {
    const secret = env.MAIL_UNSUBSCRIBE_SECRET?.trim();
    return !!secret && secret.length >= 32 && ![
        env.BETTER_AUTH_SECRET, env.RESEND_API_KEY, env.BREVO_API_KEY, env.INNGEST_EVENT_KEY, env.INNGEST_SIGNING_KEY,
        env.NODEMAILER_PASSWORD, env.GEMINI_API_KEY, env.FINNHUB_API_KEY, env.MONGODB_URI,
    ].some(other => other?.trim() === secret);
}
