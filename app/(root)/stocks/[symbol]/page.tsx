import TradingViewWidget from "@/components/TradingViewWidget";
import WatchlistButton from "@/components/WatchlistButton";
import {
  SYMBOL_INFO_WIDGET_CONFIG,
  CANDLE_CHART_WIDGET_CONFIG,
  BASELINE_WIDGET_CONFIG,
  TECHNICAL_ANALYSIS_WIDGET_CONFIG,
  COMPANY_PROFILE_WIDGET_CONFIG,
  COMPANY_FINANCIALS_WIDGET_CONFIG,
} from "@/lib/constants";
import { isSymbolInWatchlist, resolveCompany } from "@/lib/watchlist";
import { normalizeSymbol } from "@/lib/access";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getNews } from "@/lib/news";
import { analyzeSentiment } from "@/lib/sentiment";

async function CompanyNews({ symbol }: { symbol: string }) {
  const [company] = await getNews([symbol])
    .then(news => analyzeSentiment(news.articles, [symbol]))
    .catch(() => []);
  return (
    <section className="rounded-xl border border-gray-600 p-4">
      <h2 className="font-semibold text-white">AI news sentiment</h2>
      <p className="my-2 text-sm">{company?.summary ?? "Unavailable · 0 company articles scored"}</p>
      {company && <ul className="divide-y divide-gray-600">
        {company.samples.map(({ score, url, date }) => (
          <li key={url} className="py-2 text-sm">
            <a href={url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {date} · {score?.label ?? "unavailable"}
            </a>
            {score && <p className="mt-1 break-words">“{score.evidence}”</p>}
          </li>
        ))}
      </ul>}
    </section>
  );
}

export default async function StockDetails({ params }: StockDetailsPageProps) {
  const { symbol: input } = await params;
  const symbol = normalizeSymbol(input);
  if (!symbol) notFound();
  if (input !== symbol) redirect("/stocks/" + symbol);
  const scriptUrl = `https://s3.tradingview.com/external-embedding/embed-widget-`;

  const isInWatchlist = await isSymbolInWatchlist(symbol);
  const company = await resolveCompany(symbol);

  return (
    <div className="flex min-h-screen p-4 md:p-6 lg:p-8">
      <section className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full">
        {/* Left column */}
        <div className="flex flex-col gap-6">
            <TradingViewWidget
            scriptUrl={`${scriptUrl}symbol-info.js`}
            config={SYMBOL_INFO_WIDGET_CONFIG(symbol)}
            height={170}
          />

          <TradingViewWidget
            scriptUrl={`${scriptUrl}advanced-chart.js`}
            config={CANDLE_CHART_WIDGET_CONFIG(symbol)}
            className="custom-chart"
            height={600}
          />

          <TradingViewWidget
            scriptUrl={`${scriptUrl}advanced-chart.js`}
            config={BASELINE_WIDGET_CONFIG(symbol)}
            className="custom-chart"
            height={600}
          />
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <h1>{company ?? symbol}</h1>
            <WatchlistButton
              symbol={symbol}
              isInWatchlist={isInWatchlist}
            />
          </div>

          <Suspense fallback={<p role="status">Checking company news…</p>}>
            <CompanyNews symbol={symbol} />
          </Suspense>
          <TradingViewWidget
            scriptUrl={`${scriptUrl}technical-analysis.js`}
            config={TECHNICAL_ANALYSIS_WIDGET_CONFIG(symbol)}
            height={400}
          />

          <TradingViewWidget
            scriptUrl={`${scriptUrl}company-profile.js`}
            config={COMPANY_PROFILE_WIDGET_CONFIG(symbol)}
            height={440}
          />

          <TradingViewWidget
            scriptUrl={`${scriptUrl}financials.js`}
            config={COMPANY_FINANCIALS_WIDGET_CONFIG(symbol)}
            height={464}
          />
        </div>
      </section>
    </div>
  );
}
