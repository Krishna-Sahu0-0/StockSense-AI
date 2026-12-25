import 'server-only';
import { mailOrigin, unsubscribeUrl } from '@/lib/notification-preferences';
import { digestArticles, displayText, summaries, welcomeIntro } from '@/lib/nodemailer/content';
import { template } from '@/lib/nodemailer/templates';
import type { CompanySentiment } from '@/lib/sentiment';

export type Mail = { to: string; subject: string; text: string; html: string };

// Transactional account messages never carry a marketing unsubscribe capability.
export function renderWelcome({ email, name, intro }: WelcomeEmailData): Mail {
    const subject = 'Welcome to StockSense AI';
    return { to: email, subject, ...template(subject, [
        { text: 'Welcome aboard, ' + displayText((name || '').slice(0, 100), 'there') + '!' },
        { text: welcomeIntro(intro) },
        { text: 'Open your watchlist', href: mailOrigin() + '/watchlist' },
    ]) };
}

export function digestDate(issuedAt: number) {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(issuedAt);
}

export function renderNews({ email, preferenceId, issuedAt, articles, response, general, sentiment = [] }: {
    sentiment?: CompanySentiment[];
    general?: boolean;
    email: string; preferenceId: string; issuedAt: number; articles: MarketNewsArticle[]; response: unknown;
}): Mail | null {
    const sources = digestArticles(articles);
    if (!sources.length) return null;
    const generated = summaries(response, sources);
    const subject = 'Market news summary - ' + digestDate(issuedAt);
    return { to: email, subject, ...template(subject, [
        { text: general ? 'General market news (watchlist fallback)' : 'News for your watchlist' },
        ...sources.flatMap((article, index) => [
            { text: article.headline, href: article.url },
            { text: [article.source, article.published, article.symbols].filter(Boolean).join(' · ') },
            { text: generated?.[index] ?? article.summary },
        ]),
        ...sentiment.flatMap(company => [
            { text: 'AI news sentiment · ' + company.summary },
            ...company.samples.flatMap(({ score, url, date }) => score && sources.some(source => source.url === url)
                ? [{ text: date + ' · ' + score.label + ' · “' + score.evidence + '”', href: url }] : []),
        ]),
        { text: 'Manage notifications', href: mailOrigin() + '/notifications' },
        { text: 'Unsubscribe from daily market news', href: unsubscribeUrl(preferenceId, 'dailyNews', issuedAt) },
    ]) };
}
