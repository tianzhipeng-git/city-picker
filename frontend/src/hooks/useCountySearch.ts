import { useEffect, useRef, useState } from "react"
import { fetchCounties, type ListResponse } from "@/lib/api"

export function useCountySearch(params: Record<string, string | number>, retry: number) {
  const paramsJson = JSON.stringify(params)
  const key = `${paramsJson}:${retry}`
  const [result, setResult] = useState<{ key: string; data?: ListResponse; error?: string }>()
  const isFirstRun = useRef(true)
  const prevRetry = useRef(retry)

  useEffect(() => {
    const controller = new AbortController()
    const immediate = isFirstRun.current || prevRetry.current !== retry
    isFirstRun.current = false
    prevRetry.current = retry

    const parsedParams = JSON.parse(paramsJson) as Record<string, string | number>
    const run = () => {
      fetchCounties(parsedParams, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, data })
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return
          setResult({ key, error: String(err) })
        })
    }

    if (immediate) {
      run()
      return () => controller.abort()
    }
    const timer = setTimeout(run, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, paramsJson, retry])

  const current = result?.key === key ? result : undefined
  return {
    items: current?.data?.items ?? [],
    total: current?.data?.total ?? 0,
    loading: !current,
    error: current?.error ?? "",
  }
}
