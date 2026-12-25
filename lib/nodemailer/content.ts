import 'server-only';
import { createHash } from 'node:crypto';
import { articleSource } from '@/lib/news';

// The feed's canonical ID is a URL. Give the model only an opaque reference.
export function digestArticles(articles: MarketNewsArticle[]) {
    const seen = new Set<string>();
    return articles.slice(0, 6).flatMap(article => {
        const source = articleSource(article?.url);
        if (!source || /@|%(?:25)*40/i.test(source.url) || article.id !== source.id || seen.has(source.id) ||
            typeof article.headline !== 'string' || !article.headline.trim() ||
            typeof article.summary !== 'string' || !article.summary.trim()) return [];
        seen.add(source.id);
        return [{
            id: createHash('sha256').update(source.id).digest('hex'),
            headline: displayText(article.headline.trim().slice(0, 200), 'Read the original article'),
            summary: displayText(article.summary.trim().slice(0, 200), 'See the original article for details.'),
            source: displayText((article.source || '').slice(0, 100), source.hostname),
            published: Number.isSafeInteger(article.datetime) && article.datetime > 0 && article.datetime <= Date.now() / 1000 + 60
                ? new Date(article.datetime * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '',
            symbols: article.category === 'company' ? (article.companySymbols ?? [article.related])
                .filter(symbol => /^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(symbol)).join(', ') : '',
            url: source.url,
        }];
    });
}

function parse(raw: unknown) {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    try {
        const value = JSON.parse(raw);
        if (value && typeof value === 'object' && Object.keys(value).length === 1) return value;
    } catch {
        return;
    }
}

// Mail clients can turn bare domains in plain text into links.
function hasLink(value: string) {
    return /@|:\/\/|\b(?:mailto|javascript|data|https?):|[\p{L}\p{N}][.\u3002]\p{L}{2,}|\b\d+(?:\.\d+){3}\b/iu.test(value.normalize('NFKC'));
}

export function displayText(value: string, fallback: string) {
    const text = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim();
    return text && !hasLink(text) ? text : fallback;
}

export function modelText(value: unknown, max: number): value is string {
    return typeof value === 'string' && value.length <= max && !!value.trim() &&
        !/[\p{Cc}\p{Cf}<>\[\]`*_#]|&(?:#\d+|\w+);/u.test(value) && !hasLink(value);
}

export function welcomeIntro(raw: unknown) {
    const intro = parse(raw)?.intro;
    return modelText(intro, 240) ? intro.trim() :
        'Track companies on your watchlist and choose the notifications you want to receive.';
}

export function summaries(raw: unknown, articles: ReturnType<typeof digestArticles>): string[] | null {
    const items = parse(raw)?.items;
    if (!articles.length || !Array.isArray(items) || items.length !== articles.length) return null;
    const result: string[] = [];
    for (const [index, item] of items.entries()) {
        if (!item || Object.keys(item).length !== 2 || item.id !== articles[index].id ||
            !modelText(item.summary, 320)) return null;
        result.push(item.summary.trim());
    }
    return result;
}
