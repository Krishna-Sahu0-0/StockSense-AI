"use client";

import { useOptimistic } from "react";
import { SearchTrigger } from "@/components/SearchCommand";
import Link from "next/link";
import { AlertEditor, AlertPanel } from "@/components/WatchlistAlerts";
import WatchlistButton from "@/components/WatchlistButton";
import { WATCHLIST_TABLE_HEADER } from "@/lib/constants";
import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

const WatchlistTable = ({ watchlist, alerts, empty, children }: WatchlistTableProps) => {
  const [visible, remove] = useOptimistic(watchlist, (items, symbol: string) =>
    items.filter(item => item.symbol !== symbol)
  );

  return (
    <div className="watchlist-page">
      {!visible.length ? empty : (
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

          <Rows watchlist={visible} onRemove={remove} />
        </section>
      )}
      <aside className="watchlist-sidebar min-w-0">
        <AlertPanel alerts={alerts} stocks={visible} />
        {visible.length > 0 && children}
      </aside>
    </div>
  );
};

function Rows({ watchlist, onRemove }: { watchlist: StockWithData[]; onRemove: (symbol: string) => void }) {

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
                {item.quoteStatus === 'stale' && item.quotedAt && (
                  <div className="text-xs text-amber-400">Stale as of {new Date(item.quotedAt * 1000).toUTCString()}</div>
                )}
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
                  onRemove={onRemove}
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

