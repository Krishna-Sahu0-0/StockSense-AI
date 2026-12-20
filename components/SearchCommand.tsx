"use client"

import { useEffect, useRef, useState, type ComponentProps } from "react"
import { useRouter } from "next/navigation"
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
  const [term, setTerm] = useState("")
  const query = term.trim()
  const stocks = useDebounce(query, searchStocks)

  return (
    <CommandDialog open onOpenChange={open => { if (!open) close() }} title="Search stocks"
      description="Search by company name or ticker." className="search-dialog"
      onCloseAutoFocus={event => { event.preventDefault(); restoreFocus() }}>
      <div className="search-field">
        <CommandInput value={term} onValueChange={setTerm} placeholder="Search stocks..." className="search-input" />
        {stocks === undefined && <Loader2 className="search-loader" />}
      </div>
      <CommandList className="search-list">
        {!stocks?.length ? (
          <div role="status" className="search-list-indicator">
            {stocks === undefined ? "Loading stocks..." : stocks === null ? "Search temporarily unavailable" : "No results found"}
          </div>
        ) : (
          <>
            <div className="search-count">{query ? "Search results" : "Popular stocks"} ({stocks.length})</div>
            {stocks.map(stock => (
              <CommandItem key={stock.symbol} value={stock.symbol} className="search-item search-item-link" onSelect={() => {
                close()
                router.push("/stocks/" + stock.symbol)
              }}>
                <TrendingUp className="h-4 w-4 text-gray-500" />
                <div className="flex-1">
                  <div className="search-item-name">{stock.name}</div>
                  <div className="text-sm text-gray-500">
                    {stock.symbol} | {stock.exchange} | {stock.type}
                  </div>
                </div>
                {stock.isInWatchlist && <span>Saved</span>}
              </CommandItem>
            ))}
          </>
        )}
      </CommandList>
    </CommandDialog>
  )
}
