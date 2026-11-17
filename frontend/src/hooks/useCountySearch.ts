import { useEffect, useState } from "react"
import { fetchCounties, type ListResponse } from "@/lib/api"

export function useCountySearch(params: Record<string, string | number>, retry: number) {
  const key = JSON.stringify([params, retry])
  const [result, setResult] = useState<{ key: string; data?: ListResponse; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetchCounties(params, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, data })
        })
        .catch((error) => {
          if (!controller.signal.aborted) setResult({ key, error: String(error) })
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [params, key])
  const current = result?.key === key ? result : undefined
  return {
    items: current?.data?.items ?? [],
    total: current?.data?.total ?? 0,
    loading: !current,
    error: current?.error ?? "",
  }
}
