import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { fetchCounties, queryCountiesSync, type ListResponse } from "@/lib/api"

export function useCountySearch(params: Record<string, string | number>, retry: number) {
  const paramsJson = JSON.stringify(params)
  const deferredJson = useDeferredValue(paramsJson)
  const [asyncState, setAsyncState] = useState<{
    key: string
    data?: ListResponse
    error?: string
  } | null>(null)

  const hasHydrated = Boolean(asyncState?.data)

  const syncOutcome = useMemo(() => {
    const parsed = JSON.parse(deferredJson) as Record<string, string | number>
    try {
      const data = queryCountiesSync(parsed)
      if (data) return { data, error: "" }
      return hasHydrated ? null : null
    } catch (err: unknown) {
      return { data: undefined, error: String(err) }
    }
  }, [deferredJson, hasHydrated])

  useEffect(() => {
    if (syncOutcome) return
    const controller = new AbortController()
    const key = `${deferredJson}:${retry}`
    const parsed = JSON.parse(deferredJson) as Record<string, string | number>

    fetchCounties(parsed, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setAsyncState({ key, data })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return
        setAsyncState({ key, error: String(err) })
      })

    return () => controller.abort()
  }, [deferredJson, retry, syncOutcome])

  const data = syncOutcome?.data ?? asyncState?.data
  const error =
    syncOutcome?.error ||
    (!syncOutcome && asyncState?.key === `${deferredJson}:${retry}` ? (asyncState.error ?? "") : "")

  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    loading: !data && !error,
    isPending: deferredJson !== paramsJson,
    error,
  }
}
