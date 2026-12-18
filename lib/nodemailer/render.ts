import 'server-only';
import { mailOrigin, unsubscribeUrl } from '@/lib/notification-preferences';
import { digestArticles, displayText, summaries, welcomeIntro } from '@/lib/nodemailer/content';
import { template } from '@/lib/nodemailer/templates';

export type Mail = { to: string; subject: string; text: string; html: string };

// Transactional account messages never carry a marketing unsubscribe capability.
export function renderWelcome({ email, name, intro }: WelcomeEmailData): Mail {
    const subject = 'Welcome to Arth';
    return { to: email, subject, ...template(subject, [
        { text: 'Welcome aboard, ' + displayText((name || '').slice(0, 100), 'there') + '!' },
        { text: welcomeIntro(intro) },
        { text: 'Open your watchlist', href: mailOrigin() + '/watchlist' },
    ]) };
}

export function renderNews({ email, preferenceId, issuedAt, articles, response }: {
    email: string; preferenceId: string; issuedAt: number; articles: MarketNewsArticle[]; response: unknown;
}): Mail | null {
    const sources = digestArticles(articles);
    if (!sources.length) return null;
    const generated = summaries(response, sources);
    const subject = 'Market news summary - ' + new Date(issuedAt).toISOString().slice(0, 10);
    return { to: email, subject, ...template(subject, [
        ...sources.flatMap((article, index) => [
            { text: article.headline, href: article.url },
            { text: generated?.[index] ?? article.summary },
        ]),
        { text: 'Manage notifications', href: mailOrigin() + '/notifications' },
        { text: 'Unsubscribe from daily market news', href: unsubscribeUrl(preferenceId, 'dailyNews', issuedAt) },
    ]) };
}
