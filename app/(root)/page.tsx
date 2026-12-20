import { Suspense } from 'react';
import MarketTable from '@/components/MarketTable';
import { marketRows } from '@/lib/insights';
import { requireOwner } from '@/lib/access';
import TradingViewWidget from "@/components/TradingViewWidget";
import {
    HEATMAP_WIDGET_CONFIG,
    MARKET_DATA_WIDGET_CONFIG,
    MARKET_OVERVIEW_WIDGET_CONFIG,
    TOP_STORIES_WIDGET_CONFIG
} from "@/lib/constants";
import { dashboardContent } from '@/lib/admin';

async function Market() {
    await requireOwner('read');
    const { symbols, stories } = await dashboardContent();
    return <>
        {stories.length > 0 && <section className="w-full min-w-0 space-y-3">
            <h2 className="text-xl font-semibold text-white">StockSense AI editorial updates</h2>
            {stories.map(story => <article key={story._id} className="rounded-xl border border-gray-600 p-4 wrap-anywhere">
                <time className="text-sm">{story.updated.toISOString().slice(0, 16).replace('T', ' ')} UTC</time>
                <h3 className="font-semibold text-white">{story.title}</h3>
                <p>{story.body}</p>
            </article>)}
        </section>}
        <MarketTable rows={await marketRows(symbols)} />
    </>;
}

const Home = () => {
    const scriptUrl = `https://s3.tradingview.com/external-embedding/embed-widget-`;

    return (
        <div className="flex min-h-screen home-wrapper">
          <h1 className="text-2xl font-semibold text-white">Market dashboard</h1>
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
                    <TradingViewWidget
                        scriptUrl={`${scriptUrl}timeline.js`}
                        config={TOP_STORIES_WIDGET_CONFIG}
                        height={600}
                    />
                </div>
                <div className="h-full md:col-span-1 xl:col-span-2">
                    <TradingViewWidget
                        scriptUrl={`${scriptUrl}market-quotes.js`}
                        config={MARKET_DATA_WIDGET_CONFIG}
                        height={600}
                    />
                </div>
            </section>
        </div>
    )
}

export default Home;
