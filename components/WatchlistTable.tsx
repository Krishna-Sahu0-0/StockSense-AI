"use client";

import { useOptimistic } from "react";
import { SearchTrigger } from "@/components/SearchCommand";
import Link from "next/link";
import WatchlistButton from "@/components/WatchlistButton";
import { WATCHLIST_TABLE_HEADER } from "@/lib/constants";
import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

const WatchlistTable = ({ watchlist, empty, children }: WatchlistTableProps) => {
  const [visible, remove] = useOptimistic(watchlist, (items, symbol: string) =>
    items.filter(item => item.symbol !== symbol)
  );
  if (!visible.length) return empty;

  return (
    <div className="watchlist-page">
      <section className="watchlist-main">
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

      {children}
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
      <table className="min-w-full divide-y divide-gray-700">
        <thead className="bg-gray-800">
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
        <tbody className="bg-gray-800 divide-y divide-gray-700">
          {watchlist.map((item) => (
            <tr key={item.symbol} className="table-row">
              <td className="table-cell px-4 py-3">
                <div className="flex flex-col">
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
              <td className="table-cell px-4 py-3">{formatNumeric(item.marketCap)}</td>
              <td className="table-cell px-4 py-3">{formatNumeric(item.peRatio)}</td>
              <td className="table-cell px-4 py-3">
                <button className="add-alert" type="button">
                  <span className="text-xs">Add alert</span>
                </button>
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

