import { Newspaper } from "lucide-react";

import { listAlerts } from "@/lib/actions/alert.actions";
import { getWatchlist } from "@/lib/watchlist";
import { getNews } from "@/lib/news";

import WatchlistTable from "@/components/WatchlistTable";
import WatchlistNews from "@/components/WatchlistNews";
import { WatchlistRetry } from "@/components/WatchlistButton";
import { Suspense } from "react";

async function News({ symbols }: { symbols: string[] }) {
  const news = await getNews(symbols).catch(() => null);
  if (!news || news.status === "unavailable") return <WatchlistRetry message="News is temporarily unavailable." />;
  return <WatchlistNews news={news} />;
}

const WatchlistPage = async () => {
  const [watchlist, alerts] = await Promise.all([
    getWatchlist(),
    listAlerts().catch(() => null),
  ]);

  if (!watchlist) return (
    <section className="watchlist-card">
      <h1 className="text-2xl font-semibold">Watchlist</h1>
      <WatchlistRetry message="Your watchlist is temporarily unavailable." />
    </section>
  );
  const symbols = watchlist.map(item => item.symbol);

  return (
    <WatchlistTable watchlist={watchlist} alerts={alerts}>
      {symbols.length > 0 && (
        <section className="watchlist-card" aria-labelledby="watchlist-news-title">
          <h2 id="watchlist-news-title" className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
            <Newspaper className="size-5 text-primary" aria-hidden /> Watchlist news
          </h2>
          <Suspense fallback={<p role="status">Loading news…</p>}><News symbols={symbols} /></Suspense>
        </section>
      )}
    </WatchlistTable>
  );
};

export default WatchlistPage;

