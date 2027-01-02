import LoadingRows from '@/components/LoadingRows';
import { RetryPanel } from '@/components/Recovery';
import { Suspense } from 'react';
import MarketTable from '@/components/MarketTable';
import GroupedQuotes from '@/components/GroupedQuotes';
import { marketRows } from '@/lib/insights';
import { requireOwner } from '@/lib/access';
import TradingViewWidget from "@/components/TradingViewWidget";
import {
    HEATMAP_WIDGET_CONFIG,
    MARKET_OVERVIEW_WIDGET_CONFIG
} from "@/lib/constants";
import { dashboardContent } from '@/lib/admin';
import { getNews } from '@/lib/news';
import NewsList, { NewsJump, NewsTime } from '@/components/NewsList';

async function TopStories() {
    await requireOwner('read');
    const feed = await getNews([], { httpsOnly: true }).catch(() => null);
    const status = feed?.status ?? 'unavailable';
    const messages = {
        unavailable: 'Market news is temporarily unavailable.',
        stale: 'No recent market stories. The latest articles are older than five days.',
        empty: 'No market stories were published in this feed.',
        rejected: 'No market stories passed source checks.',
    };
    if (status === 'unavailable') return <RetryPanel message={messages.unavailable} label="Retry news" />;
    return feed?.status === 'available'
        ? <NewsList articles={feed.articles} />
        : <p role="status" className="mt-4 text-sm">{messages[status === 'available' ? 'unavailable' : status]}</p>;
}

async function Market() {
    await requireOwner('read');
    const { symbols, stories } = await dashboardContent();
    return <>
        <MarketTable rows={await marketRows(symbols)} />
        {stories.length > 0 && <section aria-labelledby="editorial" className="panel min-w-0 p-4 sm:p-5 xl:col-span-2">
            <h2 id="editorial" className="text-xl font-semibold">StockSense AI editorial updates</h2>
            <div className="mt-3 divide-y border-t">
                {stories.map(story => <article key={story._id} className="space-y-1 py-4 wrap-anywhere last:pb-0">
                    <p className="text-xs">Updated <NewsTime date={story.updated} /></p>
                    <h3 className="font-semibold">{story.title}</h3>
                    <p className="max-w-prose text-sm leading-6 whitespace-pre-line">{story.body}</p>
                </article>)}
            </div>
        </section>}
    </>;
}

const MarketDashboard = () => {
    return (
        <div className="flex min-h-screen home-wrapper">
          <div className="w-full">
              <div className="flex items-center justify-between gap-4">
                  <h1 className="text-3xl font-semibold">Markets</h1>
                  <div className="flex items-center gap-5">
                      <NewsJump />
                      <a className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline" href="#market-charts">Charts</a>
                  </div>
              </div>
              <p className="mt-1 text-sm">Finnhub · Quote times in UTC · Prices may be delayed · Market caps in USD</p>
          </div>
          <div className="grid w-full grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Suspense fallback={<div className="panel px-5"><LoadingRows label="Loading market data…" rows={8} /></div>}><Market /></Suspense>
              <section id="market-news" tabIndex={-1} aria-label="Top Stories"
                  className="panel row-start-2 min-w-0 p-4 sm:p-5 xl:col-start-2 xl:row-start-1">
                  <h2 className="text-xl font-semibold">Top Stories</h2>
                  <p className="mt-1 text-sm">Market news via Finnhub</p>
                  <Suspense fallback={<LoadingRows label="Loading top stories…" />}>
                      <TopStories />
                  </Suspense>
              </section>
          </div>
          <section id="market-charts" tabIndex={-1} aria-label="Market charts" className="grid w-full gap-8 home-section">
              <div className="min-w-0">
                  <TradingViewWidget
                    title="Market Overview"
                    widget="market-overview"
                    config={MARKET_OVERVIEW_WIDGET_CONFIG}
                    height={600}
                  />
              </div>
              <div className="min-w-0 xl:col-span-2">
                  <TradingViewWidget
                      title="Stock Heatmap"
                      widget="stock-heatmap"
                      config={HEATMAP_WIDGET_CONFIG}
                      height={600}
                  />
              </div>
          </section>
          <div className="w-full min-w-0"><GroupedQuotes /></div>
        </div>
    )
}

export default MarketDashboard;
