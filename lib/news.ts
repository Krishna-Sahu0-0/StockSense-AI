import 'server-only';
import { validSymbol } from '@/lib/access';
import { finnhubResults, isRecord } from '@/lib/finnhub';

function sourceUrl(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\/[^/?#]+/i.test(raw) ||
      /[\s<>"\\]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.username || url.password || !url.hostname.includes('.') ||
        /(?:\.local|\.localhost|\.internal|\.\d+)\.?$/i.test(url.hostname)) return;
    return url;
  } catch {
    return;
  }
}

function isHttpsArticle(url: URL) {
  if (url.protocol !== 'https:' || /%(?![\da-f]{2})/i.test(url.href)) return false;
  try {
    const path = decodeURIComponent(url.pathname);
    if (/\]\s*\(|[\p{Cc}\\]/u.test(path) || /\]\s*\(/.test(decodeURIComponent(url.search + url.hash))) return false;
    const segments = path.split('/').filter(Boolean);
    return segments.some(segment => segment.trim()) && !segments.some(segment =>
      /^(?:undefined|null|placeholder|\{[^}]+\}|\[[^\]]+\])$/i.test(segment.trim()));
  } catch {
    return false;
  }
}

function article(raw: unknown, httpsOnly: boolean, symbol?: string): MarketNewsArticle | undefined {
  if (!isRecord(raw) || 'error' in raw || typeof raw.headline !== 'string' || !raw.headline.trim() ||
      typeof raw.summary !== 'string' || !raw.summary.trim() ||
      typeof raw.datetime !== 'number' || !Number.isSafeInteger(raw.datetime) ||
      raw.datetime <= 0 || raw.datetime > Date.now() / 1000 + 60) return;
  // Some company feeds also include articles explicitly tagged for other tickers.
  if (symbol && typeof raw.related === 'string' && raw.related.trim() &&
      !raw.related.split(',').some(ticker => ticker.trim().toUpperCase() === symbol)) return;
  const source = articleSource(raw.url, httpsOnly);
  if (!source) return;
  return {
    id: source.id, url: source.url, headline: raw.headline.trim(), datetime: raw.datetime,
    summary: raw.summary.trim().slice(0, 200),
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : source.hostname,
    category: symbol ? 'company' : 'general', related: symbol ?? '',
  };
}

export function articleSource(value: unknown, httpsOnly = true) {
  const link = sourceUrl(value);
  if (!link || (httpsOnly && !isHttpsArticle(link))) return;
  const original = link.href;
  link.hash = '';
  for (const key of [...link.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) link.searchParams.delete(key);
  }
  link.searchParams.sort();
  return { id: link.href, url: original, hostname: link.hostname };
}

async function feed(httpsOnly: boolean, symbol?: string) {
  const result = await finnhubResults.news(symbol).catch(() => undefined);
  const articles: MarketNewsArticle[] = [];
  let rejected = result?.status === 'malformed' ? result.rejectedRecords ?? 0 : 0;
  let expired = 0;
  if (!result || !('data' in result) || !Array.isArray(result.data)) {
    return { articles, rejected, expired, failed: rejected === 0 };
  }
  const cutoff = Math.floor(Date.now() / 1000) - 5 * 86400;
  for (const raw of result.data) {
    const item = article(raw, httpsOnly, symbol);
    if (!item) rejected++;
    else if (item.datetime < cutoff) expired++;
    else articles.push(item);
  }
  return { articles, rejected, expired, failed: false };
}

function status(groups: Awaited<ReturnType<typeof feed>>[]): NewsResult['status'] {
  if (groups.some(group => group.articles.length)) return 'available';
  if (groups.some(group => group.failed)) return 'unavailable';
  if (groups.some(group => group.expired)) return 'stale';
  return groups.some(group => group.rejected) ? 'rejected' : 'empty';
}

export async function getNews(symbols: string[] = [], { httpsOnly = true } = {}): Promise<NewsResult> {
  const unique = new Set(symbols.filter(validSymbol).map(s => s.toUpperCase()));
  const companies = await Promise.all([...unique].map(symbol => feed(httpsOnly, symbol)));
  const fallback = !companies.some(group => group.articles.length);
  const groups = fallback ? [...companies, await feed(httpsOnly)] : companies;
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
  return {
    articles,
    companyStatus: companies.length ? status(companies) : undefined,
    status: status(groups),
    rejected: groups.reduce((sum, group) => sum + group.rejected, 0),
    expired: groups.reduce((sum, group) => sum + group.expired, 0),
    failedFeeds: groups.filter(group => group.failed).length,
    source: !unique.size ? 'general' : fallback ? 'fallback' : 'company',
    partial: !fallback && companies.some(group => group.failed),
  };
}
