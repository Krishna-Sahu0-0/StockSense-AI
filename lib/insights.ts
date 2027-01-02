import 'server-only';
import { validSymbol } from '@/lib/access';
import { finnhub, finnhubResults, isRecord, type FinnhubResult } from '@/lib/finnhub';
import { listingCurrency, marketCapUsd, optionalData, parseQuote, readDirectoryCurrencies } from '@/lib/watchlist';
import type { MarketRow } from '@/lib/market-filter';

function finite(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function price(value: unknown) {
    const number = finite(value);
    return number !== undefined && number > 0 ? number : undefined;
}

export function quoteDetails(raw: unknown) {
    const quote = parseQuote(raw);
    if (!isRecord(raw) || quote.currentPrice === undefined) return null;
    const previous = quote.previousClose;
    const delta = previous === undefined ? undefined : quote.currentPrice - previous;
    const percent = previous !== undefined && delta !== undefined ? finite(delta / previous * 100) : undefined;
    return {
        ...quote,
        change: finite(raw.d) ?? delta,
        changePercent: quote.changePercent ?? percent,
        open: price(raw.o),
        high: price(raw.h),
        low: price(raw.l),
    };
}

export async function marketRows(symbols: string[]): Promise<MarketRow[]> {
    if (!symbols.length) return [];
    const currencies = readDirectoryCurrencies();
    return Promise.all(symbols.map(async symbol => {
        const [profile, quote, directory] = await Promise.all([
            optionalData(() => finnhub.profile(symbol)),
            optionalData(() => finnhub.quote(symbol)),
            currencies,
        ]);
        const { currentPrice, changePercent, quotedAt, quoteStatus } = parseQuote(quote);
        const company = isRecord(profile) && profile.ticker === symbol ? profile : {};
        const currency = listingCurrency(directory, symbol, company);
        const cap = marketCapUsd(company, symbol, currency);
        const name = typeof company.name === 'string' && company.name.length <= 120 && !/[<>\r\n]/.test(company.name)
            ? company.name.trim() : '';
        const industry = typeof company.finnhubIndustry === 'string' ? company.finnhubIndustry.trim().slice(0, 100) : '';
        return {
            symbol, company: name || undefined, currency, currentPrice: currency ? currentPrice : undefined,
            cap, industry: industry || undefined, change: changePercent, quotedAt, stale: quoteStatus === 'stale',
        };
    }));
}

export function marketDate(now: number, days = 0) {
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(now);
    return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
}

function validDate(date: unknown): date is string {
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
}

export async function earningsCalendar(from: string, to: string, symbol?: string) {
    return parseCalendar(await finnhub.earnings(from, to, symbol), from, to, symbol);
}

function parseCalendar(data: unknown, from: string, to: string, symbol?: string) {
    if (!isRecord(data) || !Array.isArray(data.earningsCalendar)) return [];
    const events = new Map<string, { symbol: string; date: string; year: number; quarter: number }>();
    for (const row of data.earningsCalendar) {
        if (!row || !validSymbol(row.symbol) || (symbol && symbol !== row.symbol) ||
            !validDate(row.date) || row.date < from || row.date > to ||
            !Number.isInteger(row.year) || Math.abs(row.year - Number(row.date.slice(0, 4))) > 1 ||
            ![1, 2, 3, 4].includes(row.quarter)) continue;
        const { date, year, quarter } = row;
        events.set([row.symbol, year, quarter, date].join('/'), { symbol: row.symbol, date, year, quarter });
    }
    return [...events.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function latestFiling(data: unknown, symbol: string) {
    if (!Array.isArray(data)) return;
    const filings = data.flatMap(row => {
        if (!row || row.symbol !== symbol || typeof row.form !== 'string' ||
            !/^[A-Z0-9 /-]{1,20}$/.test(row.form) || typeof row.filedDate !== 'string' ||
            !validDate(row.filedDate.slice(0, 10)) || typeof row.filingUrl !== 'string' ||
            !/^https:\/\/(www\.)?sec\.gov\/Archives\/edgar\/data\/[\w./-]+$/i.test(row.filingUrl)) return [];
        return [{ date: row.filedDate.slice(0, 10), form: row.form as string, url: row.filingUrl as string }];
    });
    return filings.sort((a, b) => b.date.localeCompare(a.date))[0];
}

async function readFeed(request: () => Promise<FinnhubResult>) {
    try {
        const result = await request();
        if ('data' in result) return result;
        return { status: result.status, data: undefined, fetchedAt: undefined };
    } catch {
        return { status: 'network_error' as const, data: undefined, fetchedAt: undefined };
    }
}

function availability(status: FinnhubResult['status'], empty: string) {
    if (status === 'disabled') return 'Disabled by configuration';
    if (status === 'http_403') return 'Unsupported or access denied';
    if (status === 'empty') return empty;
    return 'Unavailable';
}

export async function insights(symbol: string, now: number) {
    const from = marketDate(now);
    const to = marketDate(now, 29);
    const [metrics, documents, ratings, calendar] = await Promise.all([
        readFeed(() => finnhubResults.metrics(symbol)),
        readFeed(() => finnhubResults.filings(symbol)),
        readFeed(() => finnhubResults.recommendations(symbol)),
        readFeed(() => finnhubResults.earnings(from, to, symbol)),
    ]);
    const financials = metrics.data;
    const filings = documents.data;
    const analysts = ratings.data;
    const earnings = parseCalendar(calendar.data, from, to, symbol);
    const metric = isRecord(financials) && financials.symbol === symbol &&
        (financials.metricType === undefined || financials.metricType === 'all') && isRecord(financials.metric)
        ? financials.metric : {};
    const fields = ['strongBuy', 'buy', 'hold', 'sell', 'strongSell'];
    const latest = Array.isArray(analysts) && analysts.filter(row => row?.symbol === symbol && validDate(row.period) &&
        fields.every(key => Number.isSafeInteger(row[key]) && row[key] >= 0))
        .sort((a, b) => b.period.localeCompare(a.period))[0];
    return {
        renderedAt: now,
        metricsFetchedAt: metrics.fetchedAt,
        missing: {
            metrics: availability(metrics.status, 'No metrics reported'),
            filings: availability(documents.status, 'No filings returned'),
            analysts: availability(ratings.status, 'No analyst recommendations'),
            earnings: availability(calendar.status, 'No earnings scheduled in the next 30 days'),
        },
        currentRatio: typeof metric.currentRatioQuarterly === 'number' && Number.isFinite(metric.currentRatioQuarterly)
            ? metric.currentRatioQuarterly.toFixed(2) : undefined,
        pe: typeof metric.peTTM === 'number' && Number.isFinite(metric.peTTM) && metric.peTTM > 0 ? metric.peTTM.toFixed(2) : undefined,
        filing: latestFiling(filings, symbol),
        analysts: latest ? latest.period + ' · ' + (latest.strongBuy + latest.buy) + ' buy / ' + latest.hold +
            ' hold / ' + (latest.sell + latest.strongSell) + ' sell' : undefined,
        earnings: earnings[0],
    };
}
