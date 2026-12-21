import { useEffect, useMemo, useState } from "react"

// Server actions do not accept AbortSignal. Cancel the timer and invalidate
// any already dispatched response when the value changes or the dialog closes.
export function useDebounce<T>(value: string, lookup: (query: string) => Promise<T>, delay = 300) {
  const [attempt, setAttempt] = useState(0)
  const request = useMemo(() => ({ value, lookup, delay, attempt }), [value, lookup, delay, attempt])
  const [result, setResult] = useState<{ request: typeof request; data: T | null }>()
  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      try {
        const data = await request.lookup(request.value)
        if (active) setResult({ request, data })
      } catch {
        if (active) setResult({ request, data: null })
      }
    }, request.value ? request.delay : 0)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [request])
  return {
    result: result?.request === request ? result.data : undefined,
    retry: () => setAttempt(previous => previous + 1),
  }
}
