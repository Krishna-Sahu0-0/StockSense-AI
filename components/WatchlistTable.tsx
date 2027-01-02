"use client";

import { SearchTrigger } from "@/components/SearchCommand";
import { Bookmark, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertEditor, AlertPanel } from "@/components/WatchlistAlerts";
import WatchlistButton, { WatchlistRetry } from "@/components/WatchlistButton";
import { WATCHLIST_TABLE_HEADER } from "@/lib/constants";
import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

const WatchlistTable = ({ watchlist, alerts, checks, optedIn, children }: WatchlistTableProps) => {
  const count = watchlist.length;
  const add = (
    <SearchTrigger className="action inline-flex min-h-11 shrink-0 items-center gap-2 px-4 text-sm">
      <Plus aria-hidden className="size-4" /> Add stock
    </SearchTrigger>
  );

  return (
    <div className="space-y-6">
      {count ? (
        <section aria-label="Saved stocks" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="flex items-center gap-2 text-xl font-semibold sm:text-2xl">
              Watchlist
              <span className="rounded-full bg-muted px-2.5 py-1 text-sm text-muted-foreground">
                {count}<span className="sr-only"> saved {count === 1 ? "stock" : "stocks"}</span>
              </span>
            </h1>
            {add}
          </div>
          {watchlist.some(item => item.quoteStatus === "unavailable") &&
            <WatchlistRetry message="Some quotes are unavailable." />}
          <Rows watchlist={watchlist} checks={checks} />
        </section>
      ) : (
        <section className="watchlist-card flex flex-col items-center gap-3 text-center">
          <Bookmark aria-hidden className="mt-3 size-8 text-primary" />
          <h1 className="text-xl font-semibold">Your watchlist is empty</h1>
          <p className="text-sm text-muted-foreground">Save a stock to follow its price, news and alerts.</p>
          {add}
        </section>
      )}
      <div className={count ? "grid items-start gap-6 lg:grid-cols-[2fr_3fr]" : ""}>
        <AlertPanel alerts={alerts} stocks={watchlist} checks={checks} optedIn={optedIn} />
        {children}
      </div>
    </div>
  );
};

function QuoteTime({ seconds, stale }: { seconds: number; stale: boolean }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (stale) return;
    // The first whole second beyond 15 minutes. No provider polling.
    const delay = (seconds + 901) * 1000 - Date.now();
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [seconds, stale]);
  const iso = new Date(seconds * 1000).toISOString();
  return (
    <div className="text-xs text-muted-foreground whitespace-normal">
      <time dateTime={iso}>{iso.slice(0, 19).replace("T", " ")} UTC</time>
      {(stale || expired) && <span className="text-warning"> · Stale</span>}
    </div>
  );
}

function Rows({ watchlist, checks }: Pick<WatchlistTableProps, "watchlist" | "checks">) {
  return (
    <div className="watchlist-table">
      <table aria-label="Saved stocks" className="w-full table-fixed text-right max-lg:block">
        <thead className="border-b text-xs text-muted-foreground max-lg:sr-only">
          <tr>
            {WATCHLIST_TABLE_HEADER.map(header => (
              <th key={header} scope="col" className="font-medium first:w-[22%] first:text-left last:w-68 nth-2:w-[20%]">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y max-lg:block">
          {watchlist.map(item => (
            <tr key={item.symbol} className="max-lg:grid max-lg:grid-cols-2 max-lg:items-start max-lg:gap-x-2 max-lg:p-3">
              <td className="text-left max-lg:row-span-2">
                <Link href={`/stocks/${item.symbol}`} className="inline-flex min-h-11 items-center text-base font-semibold text-primary hover:underline lg:-mt-2">
                  {item.symbol}
                </Link>
                <div className="text-muted-foreground max-lg:hidden">{item.company}</div>
                <details className="text-xs text-muted-foreground lg:hidden">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm text-foreground">Details</summary>
                  <p>{item.company}</p>
                  <p className="my-1">Market cap {item.marketCap ?? "—"}</p>
                  <p>P/E {item.peRatio ?? "—"}</p>
                  <p className="mt-1">Added {item.addedAt.toLocaleDateString("en-US", { timeZone: "UTC" })}</p>
                </details>
                <div className="text-xs text-muted-foreground max-lg:hidden">
                  Added {item.addedAt.toLocaleDateString("en-US", { timeZone: "UTC" })}
                </div>
              </td>
              <td className="font-semibold max-lg:pt-2">
                {item.currentPrice !== undefined ? formatPrice(item.currentPrice, item.currency) : "Unavailable"}
                {item.quotedAt && item.quoteStatus !== "unavailable" ? (
                  <QuoteTime key={item.quotedAt} seconds={item.quotedAt} stale={item.quoteStatus === "stale"} />
                ) : <div className="text-xs text-muted-foreground">Quote time unavailable</div>}
              </td>
              <td className="font-medium">
                <span className="mr-1 text-xs text-muted-foreground lg:hidden">Day</span>
                <span className={getChangeColorClass(item.changePercent)}>
                  {formatChangePercent(item.changePercent).replace("-", "−")}
                </span>
              </td>
              <td className="max-lg:hidden">{item.marketCap ?? "—"}</td>
              <td className="max-lg:hidden">{item.peRatio ?? "—"}</td>
              <td className="max-lg:col-span-2">
                <div className="flex flex-wrap items-center justify-end gap-2 max-lg:mt-2 max-lg:justify-between">
                  <AlertEditor stock={item} checks={checks[item.symbol]} />
                  <WatchlistButton symbol={item.symbol} isInWatchlist compact />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default WatchlistTable;
