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

const storiesCard = "h-[600px] overflow-y-auto panel p-5";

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
    return (
        <section aria-label="Top Stories" className={storiesCard}>
            <h2 className="text-xl font-semibold text-foreground">Top Stories</h2>
            <p className="mt-1 text-sm">Market news via Finnhub</p>
            {feed?.status === 'available' ? (
                <ul className="mt-4 divide-y">
                    {feed.articles.map(article => {
                        const published = new Date(article.datetime * 1000).toISOString();
                        return <li key={article.id} className="space-y-1 py-3 wrap-anywhere">
                            <p className="text-sm">{article.source} · <time dateTime={published}>
                                {published.slice(0, 16).replace('T', ' ')} UTC
                            </time></p>
                            <a className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                                href={article.url} target="_blank" rel="noopener noreferrer">{article.headline}</a>
                        </li>;
                    })}
                </ul>
            ) : <p role="status" className="mt-4">{messages[status === 'available' ? 'unavailable' : status]}</p>}
        </section>
    );
}

async function Market() {
    await requireOwner('read');
    const { symbols, stories } = await dashboardContent();
    return <>
        <MarketTable rows={await marketRows(symbols)} />
        {stories.length > 0 && <section className="w-full min-w-0 space-y-3">
            <h2 className="text-xl font-semibold text-foreground">StockSense AI editorial updates</h2>
            {stories.map(story => <article key={story._id} className="panel p-4 wrap-anywhere">
                <time className="text-sm">{story.updated.toISOString().slice(0, 16).replace('T', ' ')} UTC</time>
                <h3 className="font-semibold text-foreground">{story.title}</h3>
                <p>{story.body}</p>
            </article>)}
        </section>}
    </>;
}

const MarketDashboard = () => {
    const scriptUrl = `https://s3.tradingview.com/external-embedding/embed-widget-`;

    return (
        <div className="flex min-h-screen home-wrapper">
          <div className="space-y-1">
              <h1 className="text-3xl font-semibold">Markets</h1>
              <p className="text-sm">Finnhub · Quote times in UTC · Prices may be delayed · Market caps in USD</p>
          </div>
          <Suspense fallback={<p role="status">Loading market data…</p>}><Market /></Suspense>
          <section className="grid w-full gap-8 home-section">
              <div className="md:col-span-1 xl:col-span-1">
                  <TradingViewWidget
                    title="Market Overview"
                    scriptUrl={`${scriptUrl}market-overview.js`}
                    config={MARKET_OVERVIEW_WIDGET_CONFIG}
                    className="custom-chart"
                    height={600}
                  />
              </div>
              <div className="md-col-span xl:col-span-2">
                  <TradingViewWidget
                      title="Stock Heatmap"
                      scriptUrl={`${scriptUrl}stock-heatmap.js`}
                      config={HEATMAP_WIDGET_CONFIG}
                      height={600}
                  />
              </div>
          </section>
            <section className="grid w-full gap-8 home-section">
                <div className="h-full md:col-span-1 xl:col-span-1">
                    <Suspense fallback={<div className={storiesCard}><p role="status">Loading top stories…</p></div>}>
                        <TopStories />
                    </Suspense>
                </div>
                <div className="min-w-0 md:col-span-1 xl:col-span-2">
                    <GroupedQuotes />
                </div>
            </section>
        </div>
    )
}

export default MarketDashboard;
