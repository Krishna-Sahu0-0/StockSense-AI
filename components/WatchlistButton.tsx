"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Bell, Bookmark, X } from "lucide-react";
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
    <button type="button" className="min-h-11 min-w-11 text-primary underline" disabled={pending}
      onClick={() => start(() => router.refresh())}>{pending ? "Refreshing…" : "Retry"}</button>
  </div>;
}

const WatchlistButton = ({
  symbol,
  intent,
  isInWatchlist,
  compact = false,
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
  const label = isPending ? (added ? "Removing…" : "Saving…")
    : failed ? (added ? "Retry removal" : "Retry saving")
    : added ? "Saved" : "Save to watchlist";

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

  const button = (
    <button
      type="button"
      className={`watchlist-btn text-sm ${added ? "watchlist-remove" : ""}`}
      aria-label={added && !failed && !isPending ? `Saved · Remove ${symbol} from watchlist` : label}
      title={added ? `Remove ${symbol} from watchlist` : undefined}
      aria-busy={isPending}
      onClick={added ? undefined : handleClick}
      disabled={isPending}
    >
      <Bookmark aria-hidden className={added ? "size-4 fill-current text-primary" : "size-4"} />
      {label}
      {added && !isPending && <X aria-hidden className="size-4" />}
    </button>
  );

  const membership = added ? (
    <Dialog>
      <DialogTrigger asChild>{button}</DialogTrigger>
      <DialogContent showCloseButton={false} className="wrap-anywhere sm:max-w-sm">
        <DialogTitle>Remove {symbol} from your watchlist?</DialogTitle>
        <DialogDescription>
          This pauses all active alerts for {symbol}. To resume them, save the stock again and choose Resume.
        </DialogDescription>
        <div className="flex flex-wrap justify-end gap-2 text-sm">
          <DialogClose className="min-h-11 rounded-md border px-4 hover:bg-muted">Cancel</DialogClose>
          <DialogClose className="min-h-11 rounded-md bg-loss px-4 font-semibold text-background" onClick={handleClick}>
            Remove
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  ) : button;
  if (compact) return membership;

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
        {intent && <p className="w-full wrap-anywhere lg:text-right"><Bookmark aria-hidden className="inline size-4 fill-current text-primary" /> {symbol} is on your watchlist.</p>}
        {alertLink}
        {!intent && membership}
      </> : <>
        {membership}
        <p className="text-muted-foreground wrap-anywhere">{intent === "alert"
          ? `Add ${symbol} to your watchlist before setting an alert.`
          : "Save first to set an alert."}</p>
      </>}
    </div>
  );
};

export default WatchlistButton;
