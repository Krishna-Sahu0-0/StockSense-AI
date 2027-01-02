"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { setWatchlistMembership } from "@/lib/actions/watchlist.actions";

const failureMessages = {
  SESSION_REQUIRED: "Sign in again to update your watchlist.",
  SESSION_UNAVAILABLE: "Could not check your session. Please try again.",
  INVALID_INPUT: "Check the stock symbol and try again.",
  UNVERIFIED_SYMBOL: "This symbol could not be verified. Choose a listed stock.",
  PROVIDER_UNAVAILABLE: "Stock verification is unavailable. Try again later.",
  RATE_LIMITED: "Too many requests. Wait a minute and try again.",
  DATABASE_ERROR: "Your watchlist is temporarily unavailable. Try again later.",
};

export function WatchlistRetry({ message }: { message: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
    {message}
    <button type="button" className="text-primary underline" disabled={pending}
      onClick={() => start(() => router.refresh())}>{pending ? "Refreshing…" : "Retry"}</button>
  </div>;
}

const WatchlistButton = ({
  symbol,
  intent,
  isInWatchlist,
  showTrashIcon = false,
  type = "button",
}: WatchlistButtonProps) => {
  // The action revalidates both routes. Only the refreshed server props change membership.
  const added = isInWatchlist;
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const busy = useRef(false);
  const [expired, setExpired] = useState(false);
  const nextAction = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (intent || expired) nextAction.current?.querySelector<HTMLElement>("a,button")?.focus();
  }, [intent, expired, added]);
  if (expired) {
    const context = added ? "intent=watchlist" : `intent=${intent ?? "save"}&symbol=${encodeURIComponent(symbol)}`;
    return <div ref={nextAction}>
      <Link className="footer-link" href={"/sign-in?" + context}>Sign in again to manage {symbol}</Link>
    </div>;
  }
  if (added === null) return <WatchlistRetry message="Could not load watchlist membership." />;
  const label = isPending ? (added ? "Removing…" : "Adding…")
    : failed ? (added ? "Retry removal" : "Retry adding")
    : added ? "Remove from Watchlist" : "Add to Watchlist";

  const handleClick = () => {
    if (busy.current || isPending) return;
    busy.current = true;
    const next = !added;
    startTransition(async () => {
      setFailed(false);
      try {
        const saved = await setWatchlistMembership(symbol, next);
        if (!saved.ok) {
          if (saved.code === "SESSION_REQUIRED") setExpired(true);
          setFailed(true);
          if (saved.code === "DATABASE_ERROR") router.refresh();
          const reference = saved.code === "DATABASE_ERROR" ? " Reference " + saved.reference : "";
          toast.error(failureMessages[saved.code] + reference);
          return;
        }
        if (saved.refreshRequired) {
          router.refresh();
          toast.info("Watchlist saved. Reload if the list still looks out of date.");
        } else {
          toast.success(saved.added ? symbol + " added to watchlist" : symbol + " removed from watchlist");
        }
      } catch {
        setFailed(true);
        router.refresh();
        toast.error("Could not confirm the update. Check the refreshed watchlist before retrying.");
      } finally {
        busy.current = false;
      }
    });
  };

  if (type === "icon") {
    return (
      <button
        title={added ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
        aria-label={failed || isPending ? label + " " + symbol : `Remove ${symbol} from watchlist`}
        aria-busy={isPending}
        className={`watchlist-icon-btn ${added ? "watchlist-icon-added" : ""}`}
        onClick={handleClick}
        disabled={isPending}
      >
        {isPending || failed ? <span className="text-sm">{label}</span> : <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill={added ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.5"
          className="size-5"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.385a.563.563 0 00-.182-.557L3.04 10.385a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345l2.125-5.111z"
          />
        </svg>}
      </button>
    );
  }

  const button = (
    <button
      className={`watchlist-btn ${added ? "watchlist-remove" : ""}`}
      aria-busy={isPending}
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

  const alertLink = (
    <Link className="inline-flex min-h-11 items-center gap-2 rounded-md border border-input px-3 font-medium text-primary hover:bg-accent"
      href={`/watchlist#alert-${symbol}`}>
      <Bell aria-hidden className="size-4 shrink-0" />
      <span className="wrap-anywhere">Manage alerts for {symbol}</span>
    </Link>
  );
  return (
    <div ref={nextAction} className="flex flex-wrap items-center gap-2 text-sm lg:justify-end [&_:focus]:outline-2 [&_:focus]:outline-offset-2 [&_:focus]:outline-ring">
      {added ? <>
        {intent && <p className="w-full wrap-anywhere lg:text-right">{symbol} is on your watchlist.</p>}
        {alertLink}
        {!intent && button}
      </> : <>
        {button}
        <p className="text-muted-foreground wrap-anywhere">{intent === "alert"
          ? `Add ${symbol} to your watchlist before setting an alert.`
          : "Save first to set an alert."}</p>
      </>}
    </div>
  );
};

export default WatchlistButton;
