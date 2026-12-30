"use client";

import { SearchTrigger } from "@/components/SearchCommand";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertEditor, AlertPanel } from "@/components/WatchlistAlerts";
import WatchlistButton, { WatchlistRetry } from "@/components/WatchlistButton";
import { WATCHLIST_TABLE_HEADER } from "@/lib/constants";
import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

const WatchlistTable = ({ watchlist, alerts, empty, children }: WatchlistTableProps) => {
  return (
    <div className="watchlist-page">
      {!watchlist.length ? empty : (
        <section className="watchlist-main min-w-0">
          <div className="watchlist-header">
            <div>
              <h1 className="watchlist-title">Your watchlist</h1>
              <p className="watchlist-subtitle">
                Track recent prices, valuation metrics, and related headlines for the companies you care about.
              </p>
            </div>
            <SearchTrigger className="search-btn">
              Add stocks
            </SearchTrigger>
          </div>

          {watchlist.some(item => item.quoteStatus === "unavailable") &&
            <WatchlistRetry message="Some quotes are unavailable." />}
          <Rows watchlist={watchlist} />
        </section>
      )}
      <aside className="watchlist-sidebar min-w-0">
        <AlertPanel alerts={alerts} stocks={watchlist} />
        {watchlist.length > 0 && children}
      </aside>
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
    <div className="text-xs text-gray-400 whitespace-normal">
      <time dateTime={iso}>{iso.slice(0, 19).replace("T", " ")} UTC</time>
      {(stale || expired) && <span className="text-amber-400"> · Stale</span>}
    </div>
  );
}

function Rows({ watchlist }: { watchlist: StockWithData[] }) {

  const formatNumeric = (value?: string | number) => {
    if (value === undefined || value === null || value === "") return "—";
    return String(value);
  };

  return (
    <div className="watchlist-table overflow-x-auto">
      <table className="min-w-full max-md:block divide-y divide-gray-700">
        <thead className="bg-gray-800 max-md:sr-only">
          <tr className="table-header-row">
            {WATCHLIST_TABLE_HEADER.map((header) => (
              <th
                key={header}
                scope="col"
                className="table-header px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block bg-gray-800 divide-y divide-gray-700">
          {watchlist.map((item) => (
            <tr key={item.symbol} className="table-row max-md:grid max-md:grid-cols-2 max-md:items-center">
              <td className="table-cell px-4 py-3">
                <div className="flex flex-col break-words">
                  <Link
                    href={`/stocks/${item.symbol}`}
                    className="font-semibold text-gray-100 hover:text-blue-400"
                  >
                    {item.company}
                  </Link>
                  <span className="text-xs text-gray-500">
                    Added {item.addedAt.toLocaleDateString("en-US", { timeZone: "UTC" })}
                  </span>
                </div>
              </td>
              <td className="table-cell px-4 py-3">
                <Link
                  href={`/stocks/${item.symbol}`}
                  className="text-blue-500 hover:text-blue-400"
                >
                  {item.symbol}
                </Link>
              </td>
              <td className="table-cell px-4 py-3">
                {item.currentPrice !== undefined ? formatPrice(item.currentPrice, item.currency) : "Unavailable"}
                {item.quotedAt && item.quoteStatus !== "unavailable" ? (
                  <QuoteTime key={item.quotedAt} seconds={item.quotedAt} stale={item.quoteStatus === "stale"} />
                ) : <div className="text-xs text-gray-400 whitespace-normal">Quote time unavailable</div>}
              </td>
              <td className="table-cell px-4 py-3">
                <span className={getChangeColorClass(item.changePercent)}>
                  {formatChangePercent(item.changePercent)}
                </span>
              </td>
              <td className="table-cell px-4 py-3"><span className="md:hidden text-xs block">Market cap</span>{formatNumeric(item.marketCap)}</td>
              <td className="table-cell px-4 py-3"><span className="md:hidden text-xs block">P/E</span>{formatNumeric(item.peRatio)}</td>
              <td className="table-cell px-4 py-3">
                <AlertEditor stock={item} />
              </td>
              <td className="table-cell px-4 py-3 text-right">
                <WatchlistButton
                  symbol={item.symbol}
                  isInWatchlist
                  type="icon"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default WatchlistTable;

