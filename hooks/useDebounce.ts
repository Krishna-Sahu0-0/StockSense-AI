import { useEffect, useState } from "react"

// Server actions do not accept AbortSignal. Cancel the timer and invalidate
// any already dispatched response when the value changes or the dialog closes.
export function useDebounce<T>(value: string, lookup: (query: string) => Promise<T>, delay = 300) {
  const [result, setResult] = useState<{ query: string; data: T | null }>()
  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      const data = await lookup(value).catch(() => null)
      if (active) setResult({ query: value, data })
    }, value ? delay : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [value, lookup, delay])
  return result?.query === value ? result.data : undefined
}
