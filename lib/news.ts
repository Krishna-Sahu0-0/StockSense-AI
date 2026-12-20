import 'server-only';
import { validSymbol } from '@/lib/access';
import { finnhub, isRecord } from '@/lib/finnhub';

function sourceUrl(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\//i.test(raw) ||
      /[\s<>"\\]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.username || url.password || !url.hostname.includes('.') ||
        /(?:\.local|\.localhost|\.internal|\.\d+)\.?$/i.test(url.hostname)) return;
    url.hash = '';
    return url;
  } catch {
    return;
  }
}

function article(raw: unknown, symbol?: string): MarketNewsArticle | undefined {
  if (!isRecord(raw) || typeof raw.headline !== 'string' || !raw.headline.trim() ||
      typeof raw.summary !== 'string' || !raw.summary.trim() ||
      typeof raw.datetime !== 'number' || !Number.isSafeInteger(raw.datetime) ||
      raw.datetime <= 0 || raw.datetime > Date.now() / 1000 + 60) return;
  // Some company feeds also include articles explicitly tagged for other tickers.
  if (symbol && typeof raw.related === 'string' && raw.related.trim() &&
      !raw.related.split(',').some(ticker => ticker.trim().toUpperCase() === symbol)) return;
  const source = articleSource(raw.url);
  if (!source) return;
  return {
    id: source.id, url: source.url, headline: raw.headline.trim(), datetime: raw.datetime,
    summary: raw.summary.trim().slice(0, 200),
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : source.hostname,
    category: symbol ? 'company' : 'general', related: symbol ?? '',
  };
}

export function articleSource(value: unknown) {
  const link = sourceUrl(value);
  if (!link) return;
  const url = link.href;
  for (const key of [...link.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) link.searchParams.delete(key);
  }
  link.searchParams.sort();
  return { id: link.href, url, hostname: link.hostname };
}

async function feed(symbol?: string) {
  const data = await finnhub.news(symbol);
  const articles: MarketNewsArticle[] = [];
  let stale = false;
  let failed = !Array.isArray(data);
  if (Array.isArray(data)) {
    for (const raw of data) {
      const item = article(raw, symbol);
      if (!item) failed = true;
      else if (item.datetime < Date.now() / 1000 - 5 * 86400) stale = true;
      else articles.push(item);
    }
  }
  return { articles, stale, failed };
}

export async function getNews(symbols: string[] = []): Promise<NewsResult> {
  const unique = new Set(symbols.filter(validSymbol).map(s => s.toUpperCase()));
  const companies = await Promise.all([...unique].map(feed));
  const fallback = !companies.some(group => group.articles.length);
  const groups = fallback ? [...companies, await feed()] : companies;
  const companiesById = new Map<string, Set<string>>();
  for (const { articles } of companies) {
    for (const { id, related } of articles) {
      const tickers = companiesById.get(id) ?? new Set<string>();
      tickers.add(related);
      companiesById.set(id, tickers);
    }
  }
  const seen = new Set<string>();
  const articles = groups.flatMap(group => group.articles)
    .sort((a, b) => b.datetime - a.datetime)
    .filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      if (item.category === 'company') item.companySymbols = [...(companiesById.get(item.id) ?? [])];
      return true;
    }).slice(0, 6);
  const failed = groups.some(group => group.failed);
  const stale = groups.some(group => group.stale);
  return {
    articles,
    status: articles.length ? 'available' : failed ? 'unavailable' : stale ? 'stale' : 'empty',
    source: !unique.size ? 'general' : fallback ? 'fallback' : 'company',
    partial: articles.length > 0 && failed,
  };
}
