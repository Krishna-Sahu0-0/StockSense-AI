import LoadingRows from '@/components/LoadingRows';
import { SearchTrigger } from '@/components/SearchCommand';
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
import Link from "next/link";
import { ArrowLeft, ChartNoAxesCombined } from "lucide-react";
import { NewsJump } from "@/components/NewsList";
import { CompanyNews, Fundamentals } from "@/components/StockResearch";
import { finnhub } from "@/lib/finnhub";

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

  const isInWatchlist = await isSymbolInWatchlist(symbol);
  const company = await resolveCompany(symbol).catch(() => undefined);
  const listing = chartSymbol(symbol) ?? chartSymbol(symbol, await finnhub.symbols().catch(() => undefined));
  return (
    <SignedInWorkspace user={session.user}>
      <div key={symbol} className="min-w-0 space-y-6">
        <div>
          <nav aria-label="Stock research" className="mb-3 flex flex-wrap items-center gap-x-4 text-sm">
            <Link href="/" className="mr-auto inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-primary">
              <ArrowLeft className="size-4" aria-hidden />Back to markets
            </Link>
            <NewsJump target="company-news" />
            <a href="#research-tools" className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline">
              <ChartNoAxesCombined className="hidden size-4 sm:block" aria-hidden />Tools
            </a>
          </nav>
          <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <h1 className="min-w-0 text-2xl leading-tight font-semibold wrap-anywhere sm:text-3xl">
              {company && company !== symbol && <span className="mb-1 block font-mono text-base tracking-wide text-primary">{symbol}</span>}
              {company ?? symbol}
            </h1>
            <div className="min-w-0 lg:max-w-sm lg:shrink-0">
              <WatchlistButton
                key={symbol + String(isInWatchlist)}
                symbol={symbol}
                intent={stockIntent}
                isInWatchlist={isInWatchlist}
              />
            </div>
          </div>
          {!company && !listing && (
            <div role="status" className="panel flex flex-wrap items-center gap-x-4 px-4 py-2 text-sm text-muted-foreground">
              We couldn’t verify this listing. Check the ticker or try again later.
              <SearchTrigger className="min-h-11 font-medium text-primary hover:underline">Search stocks</SearchTrigger>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(22rem,1fr)]">
          <div className="min-w-0 space-y-3">
            <TradingViewWidget
              title="Candlestick chart" stock={symbol} eager
              widget="advanced-chart"
              config={CANDLE_CHART_WIDGET_CONFIG(listing)}
              height={600}
            />
            <TradingViewWidget
              title="Symbol info" stock={symbol}
              widget="symbol-info"
              config={SYMBOL_INFO_WIDGET_CONFIG(listing)}
              height={170}
            />
          </div>
          <div className="min-w-0 space-y-5">
            <Suspense fallback={<div className="panel px-5"><LoadingRows label="Checking financial data…" rows={5} /></div>}>
              <Fundamentals symbol={symbol} />
            </Suspense>
            <div id="company-news" tabIndex={-1} className="space-y-5 rounded-xl">
              <Suspense fallback={<div className="panel px-5"><LoadingRows label="Checking company news…" /></div>}>
                <CompanyNews symbol={symbol} />
              </Suspense>
            </div>
          </div>
        </div>

        <section id="research-tools" tabIndex={-1} aria-label="Research tools"
          className="grid min-w-0 grid-cols-1 gap-6 border-t pt-4 lg:grid-cols-2">
          <TradingViewWidget
            title="Baseline chart" stock={symbol}
            widget="advanced-chart"
            config={BASELINE_WIDGET_CONFIG(listing)}
            height={600}
          />
          <TradingViewWidget
            title="Technical analysis" stock={symbol}
            widget="technical-analysis"
            config={TECHNICAL_ANALYSIS_WIDGET_CONFIG(listing)}
            height={450}
          />
          <TradingViewWidget
            title="Company profile" stock={symbol}
            widget="symbol-profile"
            config={COMPANY_PROFILE_WIDGET_CONFIG(listing)}
            height={440}
          />
          <TradingViewWidget
            title="Financials" stock={symbol}
            widget="financials"
            config={COMPANY_FINANCIALS_WIDGET_CONFIG(listing)}
            height={500}
          />
        </section>
      </div>
    </SignedInWorkspace>
  );
}
