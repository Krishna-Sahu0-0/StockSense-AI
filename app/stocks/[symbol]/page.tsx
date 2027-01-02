import TradingViewWidget from "@/components/TradingViewWidget";
import WatchlistButton from "@/components/WatchlistButton";
import {
  chartSymbol,
  SYMBOL_INFO_WIDGET_CONFIG,
  CANDLE_CHART_WIDGET_CONFIG,
  BASELINE_WIDGET_CONFIG,
  TECHNICAL_ANALYSIS_WIDGET_CONFIG,
  COMPANY_PROFILE_WIDGET_CONFIG,
  COMPANY_FINANCIALS_WIDGET_CONFIG,
} from "@/lib/constants";
import { isSymbolInWatchlist, resolveCompany } from "@/lib/watchlist";
import { normalizeSymbol, validSymbol } from "@/lib/access";
import { resolveDestination, type AuthQuery } from "@/lib/auth-destination";
import { getSession } from "@/lib/better-auth/auth";
import SignedInWorkspace from "@/components/SignedInWorkspace";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getNews } from "@/lib/news";
import { analyzeSentiment } from "@/lib/sentiment";
import { insights } from "@/lib/insights";
import { finnhub } from "@/lib/finnhub";

async function Fundamentals({ symbol }: { symbol: string }) {
  const data = await insights(symbol, Date.now());
  return <section className="panel p-4">
    <h2 className="font-semibold text-foreground">Company data</h2>
    <p className="mb-3 text-xs">Finnhub · Page rendered {new Date(data.renderedAt).toISOString()}
      {data.metricsFetchedAt && <><br />Metrics fetched {new Date(data.metricsFetchedAt).toISOString()}
        {' · Reporting time unavailable'}</>}</p>
    <dl className="space-y-3 text-sm">
      <div><dt>Trailing P/E</dt><dd className="text-foreground">{data.pe ?? data.missing.metrics}</dd></div>
      <div><dt>Quarterly current ratio</dt><dd className="text-foreground">{data.currentRatio ?? data.missing.metrics}</dd></div>
      <div><dt>Latest SEC filing</dt><dd>{data.filing
        ? <a href={data.filing.url} className="underline" target="_blank" rel="noopener noreferrer">
            {data.filing.form} · {data.filing.date}</a> : data.missing.filings}</dd></div>
      <div><dt>Analyst recommendations</dt><dd className="text-foreground">{data.analysts ?? data.missing.analysts}</dd></div>
      <div><dt>Expected earnings · next 30 days (US Eastern)</dt><dd className="text-foreground">{data.earnings
        ? data.earnings.date + " · Q" + data.earnings.quarter + " " + data.earnings.year : data.missing.earnings}</dd></div>
    </dl>
  </section>;
}

async function CompanyNews({ symbol }: { symbol: string }) {
  const news = await getNews([symbol], { httpsOnly: true });
  const articles = news.articles.filter(item => item.category === 'company' && item.related === symbol);
  const fallback = news.source === 'fallback' && news.articles.length > 0;
  const message = news.companyStatus === 'empty' ? 'No company headlines in the last five days.'
    : news.companyStatus === 'rejected' ? 'No company headlines passed source and relevance checks.'
    : news.companyStatus === 'stale' ? 'Only older company headlines were returned.' : 'Company news unavailable';
  return (
    <section className="panel p-4">
      <h2 className="font-semibold text-foreground">Recent company news</h2>
      <p className="mb-2 text-xs">Finnhub · published times in UTC</p>
      {!articles.length && <p>{message}</p>}
      {fallback && <h3 className="mt-4 font-semibold text-foreground">General market news · fallback</h3>}
      {news.articles.length > 0 && <ul className="space-y-3">{(fallback ? news.articles : articles).map(item =>
        <li key={item.id} className="text-sm">
          <a className="text-foreground underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.headline}</a>
          <p>{item.source} · {new Date(item.datetime * 1000).toISOString().slice(0, 16).replace('T', ' ')}</p>
        </li>)}</ul>}
      <h2 className="mt-5 font-semibold text-foreground">Gemini news sentiment</h2>
      {articles.length ? <Suspense fallback={<p>Analyzing company news…</p>}>
        <Sentiment articles={articles} symbol={symbol} />
      </Suspense> : <p>Insufficient evidence · 0 company articles</p>}
    </section>
  );
}

async function Sentiment({ articles, symbol }: { articles: MarketNewsArticle[]; symbol: string }) {
  if (!process.env.GEMINI_API_KEY?.trim()) return <p>Disabled by configuration</p>;
  const [company] = await analyzeSentiment(articles, [symbol]).catch(() => []);
  return <>
      <p className="my-2 text-sm">{company?.summary ?? "Unavailable · 0 company articles scored"}</p>
      {company?.samples.some(({ reason }) => reason === 'server_error' || reason === 'timeout' || reason === 'network') &&
        <p className="mb-2 text-sm">Gemini could not score some articles. Try again in a minute.</p>}
      {company?.samples.some(({ reason }) => reason === 'quota') &&
        <p className="mb-2 text-sm">Gemini usage limit reached. News links are still available.</p>}
      {company && <ul className="divide-y">
        {company.samples.map(({ score, url, date, reason }) => (
          <li key={url} className="py-2 text-sm">
            <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {date} · {score?.label ?? (reason === "no_evidence" ? "Insufficient evidence" : "unavailable")}
            </a>
            {score && <p className="mt-1 break-words">“{score.evidence}”</p>}
          </li>
        ))}
      </ul>}
    </>;
}

export default async function StockDetails({ params, searchParams }: StockDetailsPageProps & { searchParams: Promise<AuthQuery> }) {
  const { symbol: input } = await params;
  const symbol = normalizeSymbol(input);
  // Guard before any stock reads. A shared layout cannot see the return intent.
  const session = await getSession();
  const route = symbol && validSymbol(input) ? resolveDestination(await searchParams, symbol) : undefined;
  if (!session?.user) redirect("/sign-in" + (route?.context ?? ""));
  if (!symbol) notFound();
  const stockIntent = route?.stockIntent;
  if (input !== symbol) redirect(route?.stockIntent ? route.destination : "/stocks/" + symbol);
  const scriptUrl = `https://s3.tradingview.com/external-embedding/embed-widget-`;

  const isInWatchlist = await isSymbolInWatchlist(symbol);
  const company = await resolveCompany(symbol).catch(() => undefined);
  const listing = chartSymbol(symbol) ?? chartSymbol(symbol, await finnhub.symbols().catch(() => undefined));
  const actions = (
    <div className={stockIntent ? "panel p-4 md:col-span-2 space-y-3" : "flex flex-col gap-3"}>
      <h1 className="break-words">{company ?? symbol}</h1>
      <WatchlistButton
        key={symbol + String(isInWatchlist)}
        symbol={symbol}
        intent={stockIntent}
        isInWatchlist={isInWatchlist}
      />
    </div>
  );

  const content = (
    <div className="flex min-h-screen p-4 md:p-6 lg:p-8">
      <section key={symbol} className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full min-w-0">
        {stockIntent && actions}
        {/* Left column */}
        <div className="flex min-w-0 flex-col gap-6">
          <TradingViewWidget
            title="Symbol info" stock={symbol}
            scriptUrl={`${scriptUrl}symbol-info.js`}
            config={SYMBOL_INFO_WIDGET_CONFIG(listing)}
            height={170}
          />

          <TradingViewWidget
            title="Candlestick chart" stock={symbol}
            scriptUrl={`${scriptUrl}advanced-chart.js`}
            config={CANDLE_CHART_WIDGET_CONFIG(listing)}
            className="custom-chart"
            height={600}
          />

          <TradingViewWidget
            title="Baseline chart" stock={symbol}
            scriptUrl={`${scriptUrl}advanced-chart.js`}
            config={BASELINE_WIDGET_CONFIG(listing)}
            className="custom-chart"
            height={600}
          />
        </div>

        {/* Right column */}
        <div className="flex min-w-0 flex-col gap-6">
          {!stockIntent && actions}

          <Suspense fallback={<p role="status">Checking financial data…</p>}><Fundamentals symbol={symbol} /></Suspense>
          <Suspense fallback={<p role="status">Checking company news…</p>}>
            <CompanyNews symbol={symbol} />
          </Suspense>
          <TradingViewWidget
            title="Technical analysis" stock={symbol}
            scriptUrl={`${scriptUrl}technical-analysis.js`}
            config={TECHNICAL_ANALYSIS_WIDGET_CONFIG(listing)}
            fitPanel height={450}
          />

          <TradingViewWidget
            title="Company profile" stock={symbol}
            scriptUrl={`${scriptUrl}symbol-profile.js`}
            config={COMPANY_PROFILE_WIDGET_CONFIG(listing)}
            fitPanel height={440}
          />

          <TradingViewWidget
            title="Financials" stock={symbol}
            scriptUrl={`${scriptUrl}financials.js`}
            config={COMPANY_FINANCIALS_WIDGET_CONFIG(listing)}
            fitPanel height={500}
          />
        </div>
      </section>
    </div>
  );
  return <SignedInWorkspace user={session.user}>{content}</SignedInWorkspace>;
}
