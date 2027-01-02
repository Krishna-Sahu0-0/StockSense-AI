"use client";

import { startTransition, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bell, BellPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { createAlert, deleteAlert, listAlerts, pauseAlert, resumeAlert, updateAlert } from "@/lib/actions/alert.actions";
import { maxCooldown, maxThreshold, parseRule, validThreshold, percentPreset, rulesPerSymbol, type RuleInput } from "@/lib/alert-rules";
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
  const [checking, setChecking] = useState(false);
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
          setChecking(false);
          router.refresh();
          if (matches(rows)) {
            toast.success("Confirmed the saved alert state.");
            done?.();
          } else {
            setError("Change not found. Review your alerts before retrying." + reference);
          }
        } catch {
          unresolved.current = () => reconcile(reference);
          setChecking(true);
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
  return { run, pending, error, setError, checking };
}

function preview(rule: RuleInput, stock: StockWithData) {
  const rising = rule.direction === "above";
  const move = rule.kind === "price"
    ? (rising ? "rise to or above " : "fall to or below ") + rule.threshold + " " + (stock.currency ?? "in the quoted currency")
    : (rising ? "rise" : "fall") + " by at least " + rule.threshold + "% from the previous close";
  return "Watch for " + stock.symbol + " to " + move + ".";
}

function describe(rule: RuleInput, stock?: StockWithData) {
  if (rule.kind === "price") {
    return (rule.direction === "above" ? "Rises to or above " : "Falls to or below ") + rule.threshold + " " + (stock?.currency ?? "(quote currency)");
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

const field = "grid min-w-0 content-start gap-2 text-sm font-medium text-foreground";
const select = "h-11 w-full min-w-0 field px-3 text-base";

export function AlertEditor({ stock, rule, checks }: { stock: StockWithData; checks: string; rule?: SavedRule }) {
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
          <button ref={addButton} type="button" id={'alert-' + stock.symbol} className="add-alert min-h-11 scroll-mt-28 focus:outline-2 focus:outline-offset-2 focus:outline-ring target:outline-2 target:outline-offset-2 target:outline-ring" aria-label={"Set alert for " + stock.symbol}>
            <BellPlus size={16} aria-hidden /> Set alert
          </button>}
      </DialogTrigger>
      <DialogContent className="max-h-[94dvh] overflow-y-auto overscroll-contain p-4 sm:p-6" showCloseButton={false}>
        <RuleForm checks={checks} stock={stock} initial={rule} mutation={mutation} close={() => setOpen(false)} />
        <DialogClose aria-label="Close" disabled={mutation.pending} className="absolute right-2 top-2 grid size-11 place-items-center rounded-md hover:bg-muted">
          <X aria-hidden className="size-5" />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

function RuleForm({ stock, initial, mutation, close, checks }: {
  checks: string;
  stock: StockWithData; initial?: SavedRule; mutation: ReturnType<typeof useMutation>; close: () => void;
}) {
  // Keep the version the editor opened with even if a background refresh updates the list.
  const [original] = useState(initial);
  const [kind, setKind] = useState<RuleInput["kind"]>(original?.kind ?? "percent");
  const [direction, setDirection] = useState<RuleInput["direction"]>(original?.direction ?? "above");
  const [thresholds, setThresholds] = useState({
    percent: String(original?.kind === "percent" ? original.threshold : percentPreset[0].threshold),
    price: original?.kind === "price" ? String(original.threshold) : "",
  });
  const threshold = thresholds[kind];
  const [cooldown, setCooldown] = useState(String(original?.cooldownMinutes ?? 60));
  const { error, pending, run, setError, checking } = mutation;
  const rule = parseRule({ kind, direction, threshold: Number(threshold), cooldownMinutes: Number(cooldown) });
  const percent = kind === "percent";
  const units = percent ? "%" : stock.currency ?? "quote currency";
  const limit = maxThreshold(kind, direction);
  const thresholdOK = validThreshold(kind, direction, Number(threshold));
  const cooldownOK = Number.isInteger(Number(cooldown)) && Number(cooldown) >= 1 && Number(cooldown) <= maxCooldown;
  const [submitted, setSubmitted] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rule) {
      setSubmitted(true);
      event.currentTarget.querySelector<HTMLInputElement>(thresholdOK ? "#alert-cooldown" : "#alert-threshold")?.focus();
      return;
    }
    run(() => original ? updateAlert(original.id, original.version, rule) : createAlert(stock.symbol, rule),
      stock.symbol + " alert saved", rows => rows.some(row =>
        (original ? row.id === original.id && row.version > original.version : row.state === "active") &&
        row.kind === rule.kind && row.direction === rule.direction &&
        row.threshold === rule.threshold && row.cooldownMinutes === rule.cooldownMinutes), close);
  }
  return (
    <form className="grid min-w-0 gap-4 text-sm" noValidate onSubmit={submit} onChange={() => setError("")}>
      <DialogHeader className="text-left">
        <DialogTitle className="pr-10 wrap-anywhere">{original ? "Edit alert" : "Set alert"} for {stock.symbol}</DialogTitle>
        <DialogDescription>{reference(stock)}</DialogDescription>
      </DialogHeader>
      <fieldset disabled={pending || checking} className="grid min-w-0 gap-3">
        <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
          <label className={field}>Metric
            <select className={select} value={kind} onChange={event => {
              setKind(event.target.value === "price" ? "price" : "percent");
              setSubmitted(false);
            }}>
              <option value="percent">Percentage move</option>
              <option value="price">Price level</option>
            </select>
          </label>
          <label className={field}>Direction
            <select className={select} value={direction}
              onChange={event => setDirection(event.target.value === "above" ? "above" : "below")}>
              <option value="above">{percent ? "Up" : "Rises to"}</option>
              <option value="below">{percent ? "Down" : "Falls to"}</option>
            </select>
          </label>
        </div>
        <p className="text-muted-foreground">{percent
          ? "The target moves with the previous close. Enter the size of the move as a positive percentage."
          : "The target is a fixed price in the stock’s quoted currency."}</p>
        {percent && <div role="group" aria-label="Percentage presets" className="flex gap-2">
          {percentPreset.map(preset => (
            <button type="button" key={preset.direction}
              aria-pressed={direction === preset.direction && Number(threshold) === preset.threshold}
              className="min-h-11 rounded-md border px-4 font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:text-primary"
              onClick={() => {
                setDirection(preset.direction);
                setThresholds({ ...thresholds, percent: String(preset.threshold) });
                setError("");
              }}>
              {preset.direction === "above" ? "Up " : "Down "}{preset.threshold}%
            </button>
          ))}
        </div>}
        <div className="grid gap-3 min-[380px]:grid-cols-2">
          <div className={field}>
            <label htmlFor="alert-threshold">Threshold ({units})</label>
            <Input id="alert-threshold" className="h-11 text-base" type="number" inputMode="decimal" required
              step="any" max={limit} aria-describedby="threshold-help" aria-invalid={submitted && !thresholdOK}
              value={threshold} onChange={event => setThresholds({ ...thresholds, [kind]: event.target.value })} />
            <p id="threshold-help" className="text-xs font-normal text-muted-foreground">
              Over 0, up to {limit.toLocaleString("en-US")}
            </p>
          </div>
          <div className={field}>
            <label htmlFor="alert-cooldown">Cooldown (min)</label>
            <Input id="alert-cooldown" className="h-11 text-base" type="number" inputMode="numeric" required
              min={1} max={maxCooldown} step={1} aria-describedby="cooldown-help" aria-invalid={submitted && !cooldownOK}
              value={cooldown} onChange={event => setCooldown(event.target.value)} />
            <p id="cooldown-help" className="text-xs font-normal text-muted-foreground">
              1–{maxCooldown.toLocaleString("en-US")} whole minutes
            </p>
          </div>
        </div>
      </fieldset>
      <div className="grid gap-1 rounded-lg bg-muted p-3 wrap-anywhere">
        <p aria-live="polite" aria-atomic="true" className="font-medium text-foreground">
          {rule ? <>{preview(rule, stock)} Wait at least {rule.cooldownMinutes} {rule.cooldownMinutes === 1 ? "minute" : "minutes"} between triggers.</>
            : "Enter a valid threshold and cooldown to preview the rule."}
        </p>
        {original?.state === "paused" && <p className="text-warning">This alert will stay paused.</p>}
        <p className="text-xs text-muted-foreground">{checks} · Checks may be delayed. Saving does not enable email.</p>
      </div>
      {submitted && !rule && <p role="alert" className="text-destructive">
        {!thresholdOK ? "Enter a positive threshold up to " + limit.toLocaleString("en-US") + "."
          : "Enter a whole cooldown from 1 to " + maxCooldown + " minutes."}
      </p>}
      {error && <p role="alert" className="wrap-anywhere text-destructive">{error}</p>}
      <DialogFooter className="grid grid-cols-2 sm:flex">
        <DialogClose asChild><Button type="button" variant="outline" className="h-11" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending} className="h-11 px-2 sm:px-4" aria-live="polite">
          {checking ? (pending ? "Checking…" : "Check again") : pending ? "Saving…" : "Save alert"}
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
          <DialogClose asChild><Button variant="outline" className="h-11" disabled={pending}>Cancel</Button></DialogClose>
          <Button variant="destructive" className="h-11" disabled={pending} onClick={() =>
            run(() => deleteAlert(rule.id, rule.version), "Alert deleted",
              rows => !rows.some(row => row.id === rule.id), () => setOpen(false))}>
            {pending ? "Deleting..." : "Confirm delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleRow({ rule, stock, checks }: { checks: string; rule: SavedRule; stock?: StockWithData }) {
  const { pending, error, run } = useMutation(rule.symbol);
  const active = rule.state === "active";
  return (
    <li className="grid gap-2 border-t py-4 text-sm break-words">
      <div className="flex items-center justify-between gap-2">
        <strong className="min-w-0 text-base text-foreground">{rule.symbol}</strong>
        <span className={active ? "text-primary" : "text-warning"}>{active ? "Active" : "Paused"}</span>
      </div>
      <p className="text-foreground">{describe(rule, stock)}</p>
      <p className="text-muted-foreground">{rule.cooldownMinutes} min cooldown</p>
      {stock && <p className="text-sm">{active ? checks : "Checks paused for this rule"}</p>}
      <p>{stock ? reference(stock) : "Re-add this stock to edit or resume."}</p>
      <div className="flex flex-wrap gap-2">
        {stock && <AlertEditor checks={checks} stock={stock} rule={rule} />}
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

export function AlertPanel({ alerts, stocks, checks, optedIn }: Pick<WatchlistTableProps, "alerts" | "checks" | "optedIn"> & { stocks: StockWithData[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const bySymbol = new Map(stocks.map(stock => [stock.symbol, stock]));
  return (
    <section className="watchlist-card" aria-labelledby="alerts-title">
      <h2 id="alerts-title" tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Bell className="size-5 text-primary" aria-hidden /> Alerts
      </h2>
      <div className="mt-3 text-sm text-muted-foreground">
        <p>Active rules need a crossing between eligible quotes. Checks can be delayed.</p>
        <p className="mt-2"><strong className="font-medium text-foreground">
          {optedIn === undefined ? "Email preference unknown" : optedIn ? "Alert emails opted in" : "Alert emails off"}
        </strong> · Saving a rule does not change this choice or guarantee delivery.</p>
        <Link href="/notifications" className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">
          Email settings and delivery history
        </Link>
      </div>
      {!alerts ? (
        <div className="mt-3 space-y-2">
          <p role="alert">Could not load alerts.</p>
          <Button variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
            {pending ? "Loading..." : "Retry"}
          </Button>
        </div>
      ) : !alerts.length ? (
        <p className="mt-2 text-sm">No alerts yet.{stocks.length > 0 && " Choose Set alert on a watchlist stock to set a rule."}</p>
      ) : (
        <ul className="mt-3">{alerts.map(rule =>
          <RuleRow checks={checks[rule.symbol]} key={rule.id} rule={rule} stock={bySymbol.get(rule.symbol)} />
        )}</ul>
      )}
    </section>
  );
}
