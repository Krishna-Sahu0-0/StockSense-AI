"use client";

import { startTransition, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Bell, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { createAlert, deleteAlert, listAlerts, pauseAlert, resumeAlert, updateAlert } from "@/lib/actions/alert.actions";
import { maxCooldown, maxThreshold, parseRule, percentPreset, rulesPerSymbol, type RuleInput } from "@/lib/alert-rules";
import { formatPrice } from "@/lib/utils";

type SavedRule = NonNullable<WatchlistTableProps["alerts"]>[number];
type Mutation = () => ReturnType<typeof createAlert>;
const errors = {
  CONFLICT: "An equivalent active rule already exists. Change the threshold or direction.",
  STALE_OR_MISSING: "This rule changed. Refresh your alerts before editing again.",
  NOT_WATCHED: "Add this stock to your watchlist first.",
  LIMIT: "You can keep up to " + rulesPerSymbol + " rules for this stock. Delete one before adding another.",
  INVALID_INPUT: "Check the rule, threshold and cooldown.",
};

function useMutation(symbol: string) {
  // The route refresh can outlive a failed save and its read-back. Keep retry available then.
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const unresolved = useRef<(() => Promise<void>) | null>(null);
  const router = useRouter();
  function run(action: Mutation, message: string, matches: (rows: SavedRule[]) => boolean, done?: () => void) {
    if (busy.current || pending) return;
    busy.current = true;
    setPending(true);
    setError("");
    startTransition(async () => {
      async function reconcile(reference = "") {
        try {
          const rows = await listAlerts(symbol);
          unresolved.current = null;
          router.refresh();
          if (matches(rows)) {
            toast.success("Confirmed the saved alert state.");
            done?.();
          } else {
            setError("Change not found. Review your alerts before retrying." + reference);
          }
        } catch {
          unresolved.current = () => reconcile(reference);
          setError("Could not check saved alerts. Retry to check again without resending." + reference);
        }
      }
      try {
        if (unresolved.current) {
          await unresolved.current();
          return;
        }
        const result = await action();
        if (!result.ok) {
          if (result.code === "WRITE_FAILED") {
            await reconcile(" Reference " + result.reference);
            return;
          }
          setError(errors[result.code]);
          if (result.code === "STALE_OR_MISSING" || result.code === "NOT_WATCHED") router.refresh();
          return;
        }
        toast.success(message);
        done?.();
      } catch {
        await reconcile();
      } finally {
        busy.current = false;
        setPending(false);
      }
    });
  }
  return { run, pending, error, setError };
}

function describe(rule: RuleInput, stock?: StockWithData) {
  if (rule.kind === "price") {
    return "Price " + rule.direction + " " + rule.threshold + " " + (stock?.currency ?? "(quote currency)");
  }
  const up = rule.direction === "above";
  const close = stock?.previousClose;
  const target = close ? close * (1 + (up ? 1 : -1) * rule.threshold / 100) : undefined;
  return (up ? "Up " : "Down ") + rule.threshold + "% from previous close" +
    (target === undefined ? "" : " (approx. " + formatPrice(target, stock?.currency) + ")");
}

function reference(stock: StockWithData) {
  const price = (value?: number) => value === undefined ? "unavailable" : formatPrice(value, stock.currency);
  return (stock.quoteStatus === "stale" ? "Stale quote " : "Last price ") +
    price(stock.currentPrice) + " / Previous close " + price(stock.previousClose);
}

const field = "grid gap-2 text-sm font-medium text-foreground";
const select = "h-11 w-full field px-3";

export function AlertEditor({ stock, rule }: { stock: StockWithData; rule?: SavedRule }) {
  const [open, setOpen] = useState(false);
  const mutation = useMutation(stock.symbol);
  const addButton = useRef<HTMLButtonElement>(null);
  // The watchlist can finish streaming after the browser processes the fragment.
  useEffect(() => {
    const button = addButton.current;
    if (button && window.location.hash === '#' + button.id) button.focus();
  }, [stock.symbol]);
  return (
    <Dialog open={open} onOpenChange={value => {
      if (!mutation.pending) {
        mutation.setError("");
        setOpen(value);
      }
    }}>
      <DialogTrigger asChild>
        {rule ? <Button variant="outline" className="h-11 px-3">Edit</Button> :
          <button ref={addButton} type="button" id={'alert-' + stock.symbol} className="add-alert min-h-11 scroll-mt-28 focus:outline-2 focus:outline-offset-2 focus:outline-ring target:outline-2 target:outline-offset-2 target:outline-ring" aria-label={"Add alert for " + stock.symbol}>
            <Plus size={15} aria-hidden /> Add alert
          </button>}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!mutation.pending}>
        <RuleForm stock={stock} initial={rule} mutation={mutation} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RuleForm({ stock, initial, mutation, close }: {
  stock: StockWithData; initial?: SavedRule; mutation: ReturnType<typeof useMutation>; close: () => void;
}) {
  // Keep the version the editor opened with even if a background refresh updates the list.
  const [original] = useState(initial);
  const [kind, setKind] = useState<RuleInput["kind"]>(original?.kind ?? "percent");
  const [direction, setDirection] = useState<RuleInput["direction"]>(original?.direction ?? "above");
  const [threshold, setThreshold] = useState(String(original?.threshold ?? percentPreset[0].threshold));
  const [cooldown, setCooldown] = useState(String(original?.cooldownMinutes ?? 60));
  const { error, pending, run, setError } = mutation;
  const rule = parseRule({ kind, direction, threshold: Number(threshold), cooldownMinutes: Number(cooldown) });
  const percent = kind === "percent";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rule) {
      setError("Enter a positive threshold and a whole cooldown from 1 to " + maxCooldown + " minutes.");
      return;
    }
    run(() => original ? updateAlert(original.id, original.version, rule) : createAlert(stock.symbol, rule),
      stock.symbol + " alert saved", rows => rows.some(row =>
        (original ? row.id === original.id && row.version > original.version : row.state === "active") &&
        row.kind === rule.kind && row.direction === rule.direction &&
        row.threshold === rule.threshold && row.cooldownMinutes === rule.cooldownMinutes), close);
  }
  return (
    <form className="grid min-w-0 gap-4" onSubmit={submit} onChange={() => setError("")}>
      <DialogHeader className="text-left">
        <DialogTitle className="pr-6 break-words">{original ? "Edit alert" : "Add alert"} for {stock.symbol}</DialogTitle>
        <DialogDescription className="text-muted-foreground">{reference(stock)}</DialogDescription>
      </DialogHeader>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        <label className={field}>Rule
          <select className={select} value={kind} onChange={event => {
            const next = event.target.value === "price" ? "price" : "percent";
            setKind(next);
            setThreshold(next === "price" ? "" : String(percentPreset[0].threshold));
          }}>
            <option value="percent">Percent from previous close</option>
            <option value="price">Absolute price</option>
          </select>
        </label>
        <label className={field}>Direction
          <select className={select} value={direction}
            onChange={event => setDirection(event.target.value === "above" ? "above" : "below")}>
            <option value="above">{percent ? "Up (+)" : "Above"}</option>
            <option value="below">{percent ? "Down (-)" : "Below"}</option>
          </select>
        </label>
        <label className={field}>Threshold ({percent ? "%" : stock.currency ?? "quote currency"})
          <Input className="h-11" type="number" inputMode="decimal" required min="0" step="any"
            max={maxThreshold(kind, direction)}
            value={threshold} onChange={event => setThreshold(event.target.value)} />
        </label>
        <label className={field}>Cooldown (minutes)
          <Input className="h-11" type="number" inputMode="numeric" required min={1} max={maxCooldown}
            value={cooldown} onChange={event => setCooldown(event.target.value)} />
        </label>
      </fieldset>
      <p className="rounded-lg bg-muted p-3 text-sm text-foreground break-words" aria-live="polite">
        {rule ? describe(rule, stock) : "Check your threshold and cooldown."}
        {original?.state === "paused" && " This alert will stay paused."}
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending} className="h-11">
          {pending ? "Saving..." : "Save alert"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteRule({ rule, stock }: { rule: SavedRule; stock?: StockWithData }) {
  const [open, setOpen] = useState(false);
  const { error, pending, run, setError } = useMutation(rule.symbol);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} onOpenChange={value => {
      if (!pending) { setError(""); setOpen(value); }
    }}>
      <DialogTrigger asChild>
        <Button ref={trigger} variant="ghost" className="h-11 px-2 text-destructive">Delete</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} onCloseAutoFocus={event => {
        if (!trigger.current?.isConnected) {
          event.preventDefault();
          document.getElementById("alerts-title")?.focus();
        }
      }}>
        <DialogHeader>
          <DialogTitle>Delete {rule.symbol} alert?</DialogTitle>
          <DialogDescription>{describe(rule, stock)}. This cannot be undone.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <DialogFooter>
          <DialogClose asChild><Button variant="outline" disabled={pending}>Cancel</Button></DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() =>
            run(() => deleteAlert(rule.id, rule.version), "Alert deleted",
              rows => !rows.some(row => row.id === rule.id), () => setOpen(false))}>
            {pending ? "Deleting..." : "Confirm delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleRow({ rule, stock }: { rule: SavedRule; stock?: StockWithData }) {
  const { pending, error, run } = useMutation(rule.symbol);
  const active = rule.state === "active";
  return (
    <li className="grid gap-2 border-t py-4 text-sm break-words">
      <div className="flex items-center justify-between gap-2">
        <strong className="min-w-0 text-base text-foreground">{rule.symbol}</strong>
        <span className={active ? "text-primary" : "text-warning"}>{active ? "Active" : "Paused"}</span>
      </div>
      <p className="text-foreground">{describe(rule, stock)}</p>
      <p>{rule.cooldownMinutes} min cooldown</p>
      <p>{stock ? reference(stock) : "Re-add this stock to edit or resume."}</p>
      <div className="flex flex-wrap gap-2">
        {stock && <AlertEditor stock={stock} rule={rule} />}
        {(active || stock) && <Button variant="outline" className="h-11 px-3" disabled={pending}
          onClick={() => run(() => (active ? pauseAlert : resumeAlert)(rule.id, rule.version),
            active ? "Alert paused" : "Alert resumed",
            rows => rows.some(row => row.id === rule.id && row.state !== rule.state && row.version > rule.version))}>
          {pending ? "Updating..." : active ? "Pause" : "Resume"}
        </Button>}
        <DeleteRule rule={rule} stock={stock} />
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </li>
  );
}

export function AlertPanel({ alerts, stocks }: { alerts: WatchlistTableProps["alerts"]; stocks: StockWithData[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  return (
    <section className="watchlist-card" aria-labelledby="alerts-title">
      <h2 id="alerts-title" tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Bell className="size-5 text-primary" aria-hidden /> Alerts
      </h2>
      {!alerts ? (
        <div className="mt-3 space-y-2">
          <p role="alert">Could not load alerts.</p>
          <Button variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
            {pending ? "Loading..." : "Retry"}
          </Button>
        </div>
      ) : !alerts.length ? (
        <p className="mt-2 text-sm">No alerts yet.{stocks.length > 0 && " Choose Add alert on a watchlist stock to set a rule."}</p>
      ) : (
        <ul className="mt-3">{alerts.map(rule =>
          <RuleRow key={rule.id} rule={rule} stock={bySymbol.get(rule.symbol)} />
        )}</ul>
      )}
    </section>
  );
}
