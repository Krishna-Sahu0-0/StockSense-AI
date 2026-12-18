"use client";
import { useOptimistic, useRef, useTransition } from "react";
import { toast } from "sonner";
import { setWatchlistMembership } from "@/lib/actions/watchlist.actions";

const WatchlistButton = ({
  symbol,
  isInWatchlist,
  showTrashIcon = false,
  type = "button",
  onRemove,
}: WatchlistButtonProps) => {
  const [added, setAdded] = useOptimistic(isInWatchlist);
  const [isPending, startTransition] = useTransition();
  const busy = useRef(false);
  const label = added ? "Remove from Watchlist" : "Add to Watchlist";

  const handleClick = () => {
    if (busy.current || isPending) return;
    busy.current = true;
    const next = !added;
    startTransition(async () => {
      setAdded(next);
      if (!next) onRemove?.(symbol);
      try {
        // The action revalidates both pages. Optimistic state expires with
        // this transition, falling back to the last server props on failure.
        await setWatchlistMembership(symbol, next);
      } catch {
        toast.error("Could not update your watchlist. Please try again.");
      } finally {
        busy.current = false;
      }
    });
  };

  if (type === "icon") {
    return (
      <button
        title={added ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
        aria-label={added ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
        className={`watchlist-icon-btn ${added ? "watchlist-icon-added" : ""}`}
        onClick={handleClick}
        disabled={isPending}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill={added ? "#3B82F6" : "none"}
          stroke="#3B82F6"
          strokeWidth="1.5"
          className="watchlist-star"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.385a.563.563 0 00-.182-.557L3.04 10.385a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345l2.125-5.111z"
          />
        </svg>
      </button>
    );
  }

  return (
    <button
      className={`watchlist-btn ${added ? "watchlist-remove" : ""}`}
      onClick={handleClick}
      disabled={isPending}
    >
      {showTrashIcon && added ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
          className="w-5 h-5 mr-2"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-7 4v6m4-6v6m4-6v6" />
        </svg>
      ) : null}
      <span>{label}</span>
    </button>
  );
};

export default WatchlistButton;
