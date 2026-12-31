"use client"

import { useEffect, useRef, useState, type ComponentProps } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { CommandDialog, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Loader2, TrendingUp } from "lucide-react"
import { searchStocks } from "@/lib/actions/finnhub.actions"
import { useDebounce } from "@/hooks/useDebounce"

const openSearch = "stocksense:search"

export function SearchTrigger({ children = "Search", className = "search-text", onClick, ...props }: ComponentProps<"button">) {
  return (
    <button type="button" className={className} {...props} onClick={event => {
      onClick?.(event)
      window.dispatchEvent(new CustomEvent(openSearch, { detail: event.currentTarget }))
    }}>
      {children}
    </button>
  )
}

export default function SearchCommand() {
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const show = (event: Event) => {
      opener.current = event instanceof CustomEvent ? event.detail : null
      setOpen(true)
    }
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        if (event.repeat) return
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
    else document.querySelector<HTMLElement>('[data-account-trigger]')?.focus()
  }
  return open ? <StockSearch close={() => setOpen(false)} restoreFocus={restoreFocus} /> : null
}

function StockSearch({ close, restoreFocus }: { close: () => void; restoreFocus: () => void }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState("")
  const query = term.trim()
  const { result, retry } = useDebounce(query, searchStocks)
  const stocks = result && "stocks" in result ? result.stocks : []
  const outage = result?.status === "outage"

  return (
    <CommandDialog open onOpenChange={open => { if (!open) close() }} title="Search stocks"
      description="Search by company name or ticker." className="max-h-[calc(100dvh-2rem)] lg:max-w-3xl"
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }}>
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
    </CommandDialog>
  )
}
