import { RetryPanel } from '@/components/Recovery';
import { Suspense } from 'react';
import NewsList, { NewsTime, PublisherLink } from '@/components/NewsList';
import { insights } from '@/lib/insights';
import { getNews } from '@/lib/news';
import { analyzeSentiment } from '@/lib/sentiment';

const panel = 'panel min-w-0 p-4 text-sm leading-6 text-muted-foreground sm:p-5';
const heading = 'text-lg font-semibold';

export async function Fundamentals({ symbol }: { symbol: string }) {
    const data = await insights(symbol, Date.now());
    return (
        <section className={panel} aria-label="Company data">
            <h2 className={heading}>Company data</h2>
            <p className="mt-1 text-xs leading-5">Finnhub · Page rendered <NewsTime date={new Date(data.renderedAt)} /></p>
            <dl className="mt-4 grid grid-cols-2 gap-3 tabular-nums">
                <div>
                    <dt>Trailing P/E</dt>
                    <dd className={data.pe ? 'text-xl font-semibold text-foreground' : ''}>{data.pe ?? data.missing.metrics}</dd>
                </div>
                <div>
                    <dt>Quarterly current ratio</dt>
                    <dd className={data.currentRatio ? 'text-xl font-semibold text-foreground' : ''}>
                        {data.currentRatio ?? data.missing.metrics}
                    </dd>
                </div>
            </dl>
            {data.metricsFetchedAt !== undefined && <p className="mt-2 text-xs leading-5">
                Metrics fetched <NewsTime date={new Date(data.metricsFetchedAt)} /> · Reporting time unavailable
            </p>}
            <dl className="mt-4 divide-y border-t wrap-anywhere [&>div]:py-3 [&>div:last-child]:pb-0">
                <div>
                    <dt className="font-medium text-foreground">Latest SEC filing</dt>
                    <dd>{data.filing ? <PublisherLink href={data.filing.url} className="text-primary">
                        {data.filing.form} · {data.filing.date}
                    </PublisherLink> : data.missing.filings}</dd>
                </div>
                <div>
                    <dt className="font-medium text-foreground">Analyst recommendations</dt>
                    <dd>{data.analysts ?? data.missing.analysts}</dd>
                </div>
                <div>
                    <dt className="font-medium text-foreground">Expected earnings</dt>
                    <dd>{data.earnings
                        ? <>{data.earnings.date} · Q{data.earnings.quarter} {data.earnings.year} · Date may change</>
                        : data.missing.earnings}</dd>
                    <dd className="text-xs">Next 30 days · US Eastern</dd>
                </div>
            </dl>
        </section>
    );
}

export async function CompanyNews({ symbol }: { symbol: string }) {
    const news = await getNews([symbol], { httpsOnly: true });
    const articles = news.articles.filter(item => item.category === 'company' && item.related === symbol);
    const fallback = news.source === 'fallback' && news.articles.length > 0;
    const message = news.companyStatus === 'empty' ? 'No company headlines in the last five days.'
        : news.companyStatus === 'rejected' ? 'No company headlines passed source and relevance checks.'
        : news.companyStatus === 'stale' ? 'Only older company headlines were returned.' : 'Company news unavailable';
    return (
        <>
            <section className={panel} aria-label="Recent company news">
                <h2 className={heading}>Recent company news</h2>
                <p className="mt-1 text-xs">Finnhub · Published times in UTC</p>
                {articles.length ? <NewsList articles={articles} /> : news.companyStatus === 'unavailable'
                    ? <RetryPanel message={message} label="Retry company news" />
                    : <p className="mt-3">{message}</p>}
                {fallback && <div className="mt-4 border-t pt-4">
                    <h3 className="font-semibold">General market news · fallback</h3>
                    <p>These stories are excluded from company sentiment.</p>
                    <NewsList articles={news.articles} />
                </div>}
            </section>
            <section className={panel} aria-label="Gemini news sentiment">
                <h2 className={heading}>Gemini news sentiment</h2>
                {articles.length ? <Suspense fallback={<p role="status">Analyzing company news…</p>}>
                    <Sentiment articles={articles} symbol={symbol} />
                </Suspense> : <p className="mt-2">Insufficient evidence · 0 company articles</p>}
            </section>
        </>
    );
}

async function Sentiment({ articles, symbol }: { articles: MarketNewsArticle[]; symbol: string }) {
    if (!process.env.GEMINI_API_KEY?.trim()) return <p className="mt-2">Disabled by configuration</p>;
    const [company] = await analyzeSentiment(articles, [symbol]).catch(() => []);
    if (!company?.samples.length) return <p className="mt-2">Unavailable · 0 company articles scored</p>;

    const scored = company.samples.filter(sample => sample.score).length;
    const partial = scored > 0 && scored < articles.length;
    return (
        <>
            <p className="mt-2 font-medium text-foreground">{company.summary}</p>
            {scored > 0 && <p className="mt-2">
                {partial && <strong className="text-warning">Partial coverage. </strong>}
                Gemini interprets the tone of the scored articles about {symbol}.
            </p>}
            {company.samples.some(({ reason }) => reason === 'server_error' || reason === 'timeout' || reason === 'network') &&
                <p className="mt-2">Gemini could not score some articles. Try again in a minute.</p>}
            {company.samples.some(({ reason }) => reason === 'quota') &&
                <p className="mt-2">Gemini usage limit reached. News links are still available.</p>}
            <details className="mt-3 border-t">
                <summary className="cursor-pointer py-3 font-medium text-primary">Article evidence ({company.samples.length})</summary>
                <ul className="divide-y">
                    {company.samples.map(({ score, url, date, reason }) => {
                        const article = articles.find(item => item.url === url);
                        return <li key={url} className="py-3 first:pt-0 last:pb-0">
                            <PublisherLink href={url} className="font-medium text-foreground">
                                {article?.source ?? symbol} · {score?.label ?? (reason === 'no_evidence' ? 'Insufficient evidence' : 'Unavailable')}
                            </PublisherLink>
                            <p className="text-xs">{article ? <NewsTime date={new Date(article.datetime * 1000)} /> : date + ' UTC'}</p>
                            {score && <blockquote className="mt-2 border-l-2 border-primary pl-3 wrap-anywhere">“{score.evidence}”</blockquote>}
                        </li>;
                    })}
                </ul>
            </details>
        </>
    );
}
