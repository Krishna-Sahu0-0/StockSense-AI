import { mailOrigin, unsubscribe, verifyUnsubscribe } from '@/lib/notification-preferences';

function page(message: string, status = 200, token?: string) {
    // Only fixed copy, allowlisted labels and verified base64url/ASCII tokens reach this template.
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>StockSense AI email preferences</title></head><body><main>
        <h1>StockSense AI email preferences</h1><p>${message}</p>
        ${token ? `<form method="post" action="/unsubscribe">
          <input type="hidden" name="token" value="${token}">
          <button name="confirm" value="yes">Confirm unsubscribe</button>
        </form>` : ''}
        <p><a href="/notifications">Manage notification preferences</a></p>
        </main></body></html>`, {
        status,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'private, no-store',
            'Referrer-Policy': 'origin',
            'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
            'X-Robots-Tag': 'noindex, nofollow',
        },
    });
}

const invalid = () => page('This link is invalid or expired. Sign in to manage your preferences.', 400);
const unavailable = () => page('Preferences are temporarily unavailable. Please try again later.', 503);

export function GET(request: Request) {
    const token = new URL(request.url).searchParams.get('token') ?? '';
    try {
        const verified = verifyUnsubscribe(token);
        if (!verified) return invalid();
        return page(`Stop receiving ${verified.label}? Your other preferences and security messages will stay unchanged.`, 200, token);
    } catch {
        return unavailable();
    }
}

export async function POST(request: Request) {
    try {
        if (request.headers.get('origin') !== mailOrigin()) return page('Open the link in your email to confirm.', 403);
        if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded' ||
            Number(request.headers.get('content-length')) > 1024) return invalid();
        const body = new URLSearchParams(await request.text());
        const token = body.get('token');
        if (!token || body.get('confirm') !== 'yes' || !await unsubscribe(token)) return invalid();
        return page('You are unsubscribed. Your other preferences and security messages are unchanged.');
    } catch {
        return unavailable();
    }
}
