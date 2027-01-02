"use client"

import { useEffect, useId, useRef, useState, type ComponentProps } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { CommandDialog, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Loader2, Search, TrendingUp } from "lucide-react"
import { searchStocks } from "@/lib/actions/finnhub.actions"
import { useDebounce } from "@/hooks/useDebounce"

const openSearch = "stocksense:search"
type PublicCompany = { symbol: string; company: string }

export function SearchTrigger({ children, className, onClick, ...props }: ComponentProps<"button">) {
  return (
    <button type="button" className={className} {...props} onClick={event => {
      onClick?.(event)
      window.dispatchEvent(new CustomEvent(openSearch, { detail: event.currentTarget }))
    }}>
      {children}
    </button>
  )
}

export default function SearchCommand({ companies }: { companies?: PublicCompany[] }) {
  const [open, setOpen] = useState(false)
  const [tooltip, setTooltip] = useState(false)
  const tooltipId = useId()
  const opener = useRef<HTMLElement | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const show = (event: Event) => {
      opener.current = event instanceof CustomEvent ? event.detail : null
      setTooltip(false)
      setOpen(true)
    }
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTooltip(false)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (event.repeat || (!open && document.querySelector('[role="dialog"], [role="menu"]'))) return
        setTooltip(false)
        if (!open) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        setOpen(!open)
      }
    }
    window.addEventListener(openSearch, show)
    window.addEventListener("keydown", shortcut)
    return () => {
      window.removeEventListener(openSearch, show)
      window.removeEventListener("keydown", shortcut)
    }
  }, [open])

  function restoreFocus() {
    const target = opener.current
    if (target?.isConnected && target !== document.body) target.focus()
    else trigger.current?.focus()
    setTooltip(false)
  }
  const close = () => setOpen(false)
  return (
    <>
      <div className="relative">
        <SearchTrigger ref={trigger} className="header-icon" aria-label="Search" aria-haspopup="dialog"
          aria-keyshortcuts="Control+k Meta+k" aria-expanded={open}
          aria-describedby={tooltip && !open ? tooltipId : undefined}
          onPointerEnter={() => setTooltip(true)} onPointerLeave={() => setTooltip(false)}
          onFocus={event => setTooltip(event.currentTarget.matches(':focus-visible'))} onBlur={() => setTooltip(false)}>
          <Search aria-hidden className="size-5" />
        </SearchTrigger>
        {tooltip && !open && (
          <span id={tooltipId} role="tooltip" className="pointer-events-none absolute right-0 top-full mt-2 hidden items-center gap-3 whitespace-nowrap rounded-lg border bg-popover px-3 py-2 text-sm text-foreground shadow-md md:flex">
            Search stocks <kbd className="text-xs text-muted-foreground">Ctrl / ⌘ K</kbd>
          </span>
        )}
      </div>
      {open && (
        <CommandDialog open onOpenChange={value => { if (!value) close() }} title="Search stocks"
          description="Search by company name or ticker." className="max-h-[calc(100dvh-2rem)] lg:max-w-3xl"
          onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }}>
          {companies ? <GuestSearch companies={companies} close={close} /> : <StockSearch close={close} />}
        </CommandDialog>
      )}
    </>
  )
}

function GuestSearch({ companies, close }: { companies: PublicCompany[]; close: () => void }) {
  const router = useRouter()
  const [term, setTerm] = useState("")
  const query = term.trim().toLowerCase()
  const matches = companies.filter(({ symbol, company }) =>
    symbol.toLowerCase().includes(query) || company.toLowerCase().includes(query))
  return (
    <>
      <CommandInput value={term} onValueChange={setTerm} placeholder="Search stocks..." className="mr-8 pr-8" />
      <CommandList className="min-h-0 max-h-[min(25rem,calc(100dvh-10rem))]">
        <div className="search-count" role="status">{matches.length ? `Public stocks (${matches.length})` : 'No results found'}</div>
        {matches.map(({ symbol, company }) => (
          <CommandItem key={symbol} value={symbol} className="cursor-pointer gap-3" onSelect={() => {
            close()
            router.push('/?symbol=' + symbol)
          }}>
            <span className="w-14 font-semibold">{symbol}</span>
            <span>{company}</span>
          </CommandItem>
        ))}
      </CommandList>
      <div className="flex shrink-0 items-center justify-end gap-5 border-t px-4 py-2 text-sm"
        onKeyDown={event => { if (event.key === 'Enter') event.stopPropagation() }}>
        <Link href="/sign-in" onClick={close} className="flex min-h-11 items-center hover:text-primary">Sign in</Link>
        <Link href="/sign-up" onClick={close} className="action flex min-h-11 items-center px-4 hover:bg-primary-hover">Create account</Link>
      </div>
    </>
  )
}

function StockSearch({ close }: { close: () => void }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState("")
  const query = term.trim()
  const { result, retry } = useDebounce(query, searchStocks)
  const stocks = result && "stocks" in result ? result.stocks : []
  const outage = result?.status === "outage"

  return (
    <>
      <div className="search-field">
        <CommandInput ref={input} value={term} onValueChange={setTerm} placeholder="Search stocks..." className="mr-8 pr-8" />
        {result === undefined && <Loader2 className="search-loader" />}
      </div>
      {result?.status === "signed_out" && (
        <div className="search-list-indicator" role="status">
          Your session ended. <Link href="/sign-in" onClick={close} className="underline">Sign in</Link>
        </div>
      )}
      {(outage || result === null || stocks.some(stock => stock.isInWatchlist === null)) && (
        <div className="search-list-indicator" role="status">
          {outage ? "Live search temporarily unavailable." : result === null
            ? "Could not reach search." : "Watchlist status unavailable."}{" "}
          <button type="button" className="underline"
            onKeyDown={event => { if (event.key === "Enter") event.stopPropagation() }}
            onClick={() => { input.current?.focus(); retry() }}>Retry search</button>
        </div>
      )}
      <CommandList className="max-h-[min(25rem,60dvh)]">
        {result === undefined || (result?.status === "results" && !stocks.length) ? (
          <div role="status" className="search-list-indicator">
            {result === undefined ? "Loading stocks..." : "No results found"}
          </div>
        ) : stocks.length > 0 && (
          <>
            <div className="search-count">{outage ? "Known stock matches" : query ? "Search results" : "Popular stocks"} ({stocks.length})</div>
            {stocks.map(stock => (
              <CommandItem key={stock.symbol} value={stock.symbol} className="cursor-pointer gap-3" onSelect={() => {
                close()
                router.push("/stocks/" + stock.symbol)
              }}>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                <div className="flex-1">
                  <div className="search-item-name">{stock.name}</div>
                  <div className="text-sm text-muted-foreground">
                    {stock.symbol} | {stock.exchange} | {stock.type}
                  </div>
                </div>
                {stock.isInWatchlist && <span>Saved</span>}
                {stock.isInWatchlist === null && <span>Saved status unknown</span>}
              </CommandItem>
            ))}
          </>
        )}
      </CommandList>
    </>
  )
}
