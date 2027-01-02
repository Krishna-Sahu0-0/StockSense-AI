"use client"

import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { CommandDialog, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Bookmark, Loader2, Search, TrendingUp } from "lucide-react"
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
  const destination = useRef<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const show = (event: Event) => {
      opener.current = event instanceof CustomEvent ? event.detail : null
      setTooltip(false)
      setOpen(true)
    }
    const shortcut = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return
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
    const preview = destination.current
    destination.current = null
    if (preview) {
      document.getElementById(preview)?.focus()
      return
    }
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
          description="Search by company name or ticker." className="search-dialog flex max-w-[calc(100%-1rem)] flex-col rounded-xl sm:max-w-[40rem]"
          onEscapeKeyDown={event => { if (event.isComposing || event.keyCode === 229) event.preventDefault() }}
          onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }}>
          <SearchPanel companies={companies} close={close} onPreview={symbol => { destination.current = "preview-" + symbol }} />
        </CommandDialog>
      )}
    </>
  )
}

function SearchPanel({ companies, close, onPreview }: {
  companies?: PublicCompany[]
  close: () => void
  onPreview: (symbol: string) => void
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState("")
  const [composing, setComposing] = useState(false)
  const query = term.trim()

  // The on-screen keyboard can shrink and pan the visual viewport independently.
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const panel = input.current?.closest<HTMLElement>('[role="dialog"]')
    if (!viewport || !panel) return
    const fit = () => {
      panel.style.setProperty("--search-height", viewport.height + "px")
      panel.style.setProperty("--search-top", viewport.offsetTop + "px")
    }
    fit()
    viewport.addEventListener("resize", fit)
    viewport.addEventListener("scroll", fit)
    return () => {
      viewport.removeEventListener("resize", fit)
      viewport.removeEventListener("scroll", fit)
    }
  }, [])

  return (
    <>
      <CommandInput ref={input} value={term} onValueChange={setTerm} placeholder="Search stocks..."
        className="mr-10" enterKeyHint="search" spellCheck={false}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={event => { setTerm(event.currentTarget.value); setComposing(false) }}
        onKeyDown={event => {
          if (composing || event.nativeEvent.isComposing || event.keyCode === 229) event.stopPropagation()
        }} />
      <CommandList key={query} className="min-h-0 max-h-[25rem] overscroll-contain">
        {composing ? <div className="search-list-indicator">Finish typing to search</div>
          : companies ? <GuestResults companies={companies} query={query.toUpperCase()} select={symbol => {
            onPreview(symbol)
            close()
            router.push("/?symbol=" + symbol, { scroll: false })
          }} />
          : <StockResults query={query} close={close} focus={() => input.current?.focus()} />}
      </CommandList>
      <div className="flex shrink-0 items-center justify-end gap-4 border-t px-3 py-1 text-sm"
        onKeyDown={event => { if (event.key === "Enter") event.stopPropagation() }}>
        <span className={`mr-auto py-1 text-xs text-muted-foreground ${companies ? "hidden sm:block" : ""}`}>
          ↑ ↓ Move · Enter Open · Esc Close
        </span>
        {companies && (
          <>
            <Link href="/sign-in" onClick={close} className="flex min-h-11 items-center hover:text-primary">Sign in</Link>
            <Link href="/sign-up" onClick={close} className="action flex min-h-11 items-center px-4 hover:bg-primary-hover">Create account</Link>
          </>
        )}
      </div>
    </>
  )
}

function GuestResults({ companies, query, select }: {
  companies: PublicCompany[]
  query: string
  select: (symbol: string) => void
}) {
  const matches = companies.filter(({ symbol, company }) =>
    symbol.includes(query) || company.toUpperCase().includes(query))
    .sort((a, b) => Number(b.symbol === query) - Number(a.symbol === query))
  return (
    <>
      <div className="search-count" role="status">Featured stocks ({matches.length})</div>
      {!matches.length && (
        <div className="search-list-indicator" role="status">
          <p>No results found</p>
          Guests can search featured stocks only.
        </div>
      )}
      {matches.map(({ symbol, company }) => (
        <CommandItem key={symbol} value={symbol} className="cursor-pointer gap-3" onSelect={() => select(symbol)}>
          <span className="w-14 shrink-0 font-semibold">{symbol}</span>
          <span>{company}</span>
        </CommandItem>
      ))}
    </>
  )
}

function StockResults({ query, close, focus }: { query: string; close: () => void; focus: () => void }) {
  const router = useRouter()
  const { result, retry } = useDebounce(query, searchStocks)
  const stocks = result && "stocks" in result ? result.stocks : []
  const outage = result?.status === "outage"

  return (
    <>
      {result?.status === "signed_out" && (
        <div className="search-list-indicator" role="status">
          Your session ended. <Link href="/sign-in" onClick={close} className="inline-flex min-h-11 items-center font-medium text-primary underline">Sign in</Link>
        </div>
      )}
      {(outage || result === null || stocks.some(stock => stock.isInWatchlist === null)) && (
        <div className="search-list-indicator" role="status">
          {outage ? "Live search temporarily unavailable." : result === null
            ? "Could not reach search." : "Watchlist status unavailable."}{" "}
          <button type="button" className="inline-flex min-h-11 items-center font-medium text-primary underline"
            onKeyDown={event => { if (event.key === "Enter") event.stopPropagation() }}
            onClick={() => { focus(); retry() }}>Retry search</button>
        </div>
      )}
      {result === undefined || (result?.status === "results" && !stocks.length) ? (
        <div role="status" className="search-list-indicator">
          {result === undefined ? <><Loader2 aria-hidden className="mr-2 inline size-4 motion-safe:animate-spin" />Loading stocks...</> : "No results found"}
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
              <div className="min-w-0 flex-1 wrap-anywhere">
                <div className="search-item-name">{stock.name}</div>
                <div className="text-sm text-muted-foreground">
                  {stock.symbol} | {stock.exchange} | {stock.type}
                </div>
              </div>
              {stock.isInWatchlist && <span className="inline-flex items-center gap-1 text-sm text-primary">
                <Bookmark aria-hidden className="size-4 fill-current" />Saved
              </span>}
              {stock.isInWatchlist === null && <span>Saved status unknown</span>}
            </CommandItem>
          ))}
        </>
      )}
    </>
  )
}
