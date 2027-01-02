import LoadingRows from '@/components/LoadingRows';
import { Newspaper } from "lucide-react";

import { getSession } from "@/lib/better-auth/auth";
import { coverageAt, pollMinutes, readCalendar } from "@/lib/alert-polling";
import { scheduleBlocker } from "@/lib/schedule-readiness";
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

// Project only a configuration snapshot for the owner's saved symbols.
function checkLabels(symbols: string[]): Record<string, string> {
  const minutes = pollMinutes(process.env.ALERT_POLL_MINUTES);
  const enabled = process.env.ALERT_SCHEDULE_ENABLED === "true" && minutes !== null;
  const now = Math.floor(Date.now() / 1000);
  const calendar = readCalendar(process.env.ALERT_SESSION_WINDOWS, now);
  const blocked = scheduleBlocker(process.env);
  function label(symbol: string) {
    if (!enabled) return "Scheduled checks disabled";
    if (blocked) return "Scheduled checks paused";
    if (calendar.status === "invalid-calendar" || calendar.status === "missing-calendar")
      return "Checks paused · coverage unknown";
    const coverage = coverageAt(calendar.sessions.get(symbol), now);
    if (coverage.state === "missing" || coverage.state === "expired") return "No scheduled coverage";
    return "Configured every " + minutes + " min during covered sessions";
  }
  return Object.fromEntries(symbols.map(symbol => [symbol, label(symbol)]));
}

const WatchlistPage = async () => {
  const [watchlist, alerts, session] = await Promise.all([
    getWatchlist(),
    listAlerts().catch(() => null),
    getSession().catch(() => null),
  ]);

  if (!watchlist) return (
    <section className="watchlist-card">
      <h1 className="text-2xl font-semibold">Watchlist</h1>
      <WatchlistRetry message="Your watchlist is temporarily unavailable." />
    </section>
  );
  const symbols = watchlist.map(item => item.symbol);

  return (
    <WatchlistTable watchlist={watchlist} alerts={alerts} checks={checkLabels(symbols)}
      optedIn={session?.notifications.alerts}>
      {symbols.length > 0 && (
        <section className="watchlist-card" aria-labelledby="watchlist-news-title">
          <h2 id="watchlist-news-title" className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
            <Newspaper className="size-5 text-primary" aria-hidden /> Watchlist news
          </h2>
          <Suspense fallback={<LoadingRows label="Loading news…" />}><News symbols={symbols} /></Suspense>
        </section>
      )}
    </WatchlistTable>
  );
};

export default WatchlistPage;

