import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowUpRight,
  Check,
  Dices,
  Home,
  Hospital,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Thermometer,
  TrainFront,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchScoredPool, type ClusterSummary, type CountyItem } from "@/lib/api"
import type { Filters } from "@/lib/filters"
import { queryParams } from "@/lib/preferences"
import { SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, scoreColor } from "@/lib/metrics"
import {
  DRAW_MODES,
  buildFortuneSlip,
  filterPoolByMode,
  pickRandomCounty,
  pickReelSamples,
  type DrawMode,
} from "@/lib/fortuneDraw"

interface RandomDrawDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  filters: Filters
  clusters?: ClusterSummary[]
  comparedCodes: string[]
  compareFull: boolean
  onSelectDetail: (code: string) => void
  onLocateMap: (pt: { code: string; name: string; lat: number; lng: number }) => void
  onToggleCompare: (item: CountyItem) => void
}

const ROLL_INTERVALS_MS = [50, 55, 65, 75, 90, 110, 135, 165, 200]

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function formatHousingBrief(item: CountyItem): string {
  if (item.housing_price_county != null) {
    return `${fmtMetric("housing_price_county", item.housing_price_county)} 元/㎡`
  }
  if (item.cost_tier) return item.cost_tier
  if (item.housing_price_city != null) {
    return `地市 ${fmtMetric("housing_price_city", item.housing_price_city)}`
  }
  return "—"
}

export default function RandomDrawDialog({
  open,
  onOpenChange,
  filters,
  clusters,
  comparedCodes,
  compareFull,
  onSelectDetail,
  onLocateMap,
  onToggleCompare,
}: RandomDrawDialogProps) {
  const [mode, setMode] = useState<DrawMode>("filtered")
  const [allCounties, setAllCounties] = useState<CountyItem[]>([])
  const [filteredCounties, setFilteredCounties] = useState<CountyItem[]>([])
  const [loadingPool, setLoadingPool] = useState(true)
  const [poolError, setPoolError] = useState("")

  const [rolling, setRolling] = useState(false)
  const [reelItem, setReelItem] = useState<CountyItem | null>(null)
  const [current, setCurrent] = useState<CountyItem | null>(null)
  const [drawSeq, setDrawSeq] = useState(0)
  const [revealKey, setRevealKey] = useState(0)
  const [history, setHistory] = useState<CountyItem[]>([])

  const timersRef = useRef<number[]>([])
  const recentCodesRef = useRef<string[]>([])

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []
  }, [])

  const activePool = useMemo(
    () => filterPoolByMode(allCounties, filteredCounties, mode, filters.climate_mode),
    [allCounties, filteredCounties, mode, filters.climate_mode],
  )

  const triggerDraw = useCallback(
    (poolOverride?: CountyItem[]) => {
      const pool = poolOverride ?? activePool
      clearTimers()
      const target = pickRandomCounty(pool, recentCodesRef.current)
      if (!target) {
        setRolling(false)
        setCurrent(null)
        return
      }

      const commitTarget = () => {
        recentCodesRef.current = [target.code, ...recentCodesRef.current.filter((c) => c !== target.code)].slice(0, 12)
        setRolling(false)
        setReelItem(null)
        setCurrent(target)
        setDrawSeq((n) => n + 1)
        setRevealKey((k) => k + 1)
        setHistory((prev) => [target, ...prev.filter((x) => x.code !== target.code)].slice(0, 6))
      }

      if (prefersReducedMotion() || pool.length <= 1) {
        commitTarget()
        return
      }

      const samples = pickReelSamples(pool, target, ROLL_INTERVALS_MS.length)
      setRolling(true)
      setReelItem(samples[0])

      let elapsed = 0
      for (let i = 0; i < ROLL_INTERVALS_MS.length; i++) {
        elapsed += ROLL_INTERVALS_MS[i]
        const nextSample = samples[i + 1]
        const isLast = i === ROLL_INTERVALS_MS.length - 1
        const tid = window.setTimeout(() => {
          if (isLast) {
            commitTarget()
          } else {
            setReelItem(nextSample)
          }
        }, elapsed)
        timersRef.current.push(tid)
      }
    },
    [activePool, clearTimers],
  )

  const triggerDrawRef = useRef(triggerDraw)
  useEffect(() => {
    triggerDrawRef.current = triggerDraw
  }, [triggerDraw])

  useEffect(() => {
    if (!open) {
      clearTimers()
      return
    }
    const controller = new AbortController()

    const baseWeightParams: Record<string, string | number | undefined> = {
      ...filters.weights,
      climate_mode: filters.climate_mode,
    }
    const activeParams = queryParams(filters)

    Promise.all([
      fetchScoredPool(baseWeightParams, controller.signal),
      fetchScoredPool(activeParams, controller.signal),
    ])
      .then(([allList, filteredList]) => {
        if (controller.signal.aborted) return
        const initialMode: DrawMode = filteredList.length > 0 ? "filtered" : "pareto"
        setAllCounties(allList)
        setFilteredCounties(filteredList)
        setMode(initialMode)
        setPoolError("")
        setLoadingPool(false)
        const initialPool = filterPoolByMode(allList, filteredList, initialMode, filters.climate_mode)
        if (initialPool.length > 0) {
          triggerDrawRef.current(initialPool)
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return
        setPoolError(String(err))
        setLoadingPool(false)
      })

    return () => {
      controller.abort()
      clearTimers()
    }
  }, [open, filters, clearTimers])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (e.key === "r" || e.key === "R") {
        e.preventDefault()
        if (!loadingPool && activePool.length > 0) triggerDraw()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, loadingPool, activePool.length, triggerDraw])

  useEffect(() => () => clearTimers(), [clearTimers])

  const handleModeChange = (nextMode: DrawMode) => {
    setMode(nextMode)
    const nextPool = filterPoolByMode(allCounties, filteredCounties, nextMode, filters.climate_mode)
    if (nextPool.length > 0) {
      triggerDraw(nextPool)
    } else {
      clearTimers()
      setRolling(false)
      setCurrent(null)
    }
  }

  const slip = useMemo(
    () => (current ? buildFortuneSlip(current, filters.climate_mode, Math.max(1, drawSeq)) : null),
    [current, filters.climate_mode, drawSeq],
  )

  const picked = current ? comparedCodes.includes(current.code) : false
  const canLocate = current != null && current.lat != null && current.lng != null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-serif text-lg tracking-wide">
            <Dices className={`size-5 text-primary ${rolling ? "fortune-shake" : ""}`} aria-hidden="true" />
            栖居一签 · 缘分抽城
          </DialogTitle>
          <DialogDescription>
            挑一个签池，把下一站交给手气；按 <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[11px]">R</kbd> 可随时再摇一签。
          </DialogDescription>
        </DialogHeader>

        {/* 签池切换 */}
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="选择随机抽签池">
          {DRAW_MODES.map((m) => {
            const count = filterPoolByMode(allCounties, filteredCounties, m.id, filters.climate_mode).length
            const active = mode === m.id
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={loadingPool}
                onClick={() => handleModeChange(m.id)}
                title={m.hint}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground font-medium"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                <span>{m.label}</span>
                {!loadingPool && (
                  <span className={`tabular-nums text-[10px] ${active ? "opacity-85" : "text-muted-foreground"}`}>
                    {count.toLocaleString()}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* 主签卡舞台 */}
        <div aria-live="polite" aria-atomic="true">
          {loadingPool ? (
            <div className="space-y-3 rounded-2xl border bg-muted/30 p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-10 w-56" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : poolError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
              加载县域数据失败：{poolError}
            </div>
          ) : rolling && reelItem ? (
            <div className="fortune-slip fortune-slip-rolling flex min-h-[280px] flex-col items-center justify-center gap-3 text-center">
              <span className="text-[11px] tracking-[0.28em] text-muted-foreground uppercase">
                正在摇签 · 寻觅有缘小城
              </span>
              <div className="font-serif text-3xl sm:text-4xl font-medium tracking-wider text-foreground">
                {reelItem.name}
              </div>
              <div className="text-xs text-muted-foreground">
                {reelItem.province_name} · {reelItem.city_name} · {reelItem.type}
              </div>
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[11px] text-secondary-foreground">
                <Sparkles className="size-3.5" aria-hidden="true" />
                匹配分 {fmtMetric("weighted_index", reelItem.weighted_index)}
              </div>
            </div>
          ) : current && slip ? (
            <div key={revealKey} className="fortune-slip fortune-reveal">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="font-serif tracking-widest text-primary">{slip.slipNumber}</span>
                    <span>·</span>
                    <span className="truncate">
                      {current.province_name} / {current.city_name} · {current.type}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-serif text-2xl sm:text-3xl font-medium tracking-wide text-foreground">
                    {current.name}
                  </h3>
                  <p className="mt-1 font-serif text-sm text-primary/90">「{slip.headline}」</p>
                </div>

                {/* 朱红/青绿印章 + 匹配分 */}
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <div className={`fortune-seal fortune-seal-${slip.sealTone}`} aria-label={`签等：${slip.sealText}`}>
                    {slip.sealText}
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-medium tabular-nums text-primary">
                      {fmtMetric("weighted_index", current.weighted_index)}
                    </span>
                    <span className="ml-1 text-[10px] text-muted-foreground">偏好分</span>
                  </div>
                </div>
              </div>

              {/* 标签 */}
              {(current.cluster_name || current.is_pareto === 1 || current.insight_tags.length > 0) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {current.cluster_name && (
                    <Badge variant="outline" className="gap-1.5 bg-background/80 font-normal">
                      <span
                        className="size-2 rounded-full shrink-0"
                        style={{ backgroundColor: clusterColor(current.cluster_id, clusters) }}
                        aria-hidden="true"
                      />
                      {current.cluster_name}
                    </Badge>
                  )}
                  {current.is_pareto === 1 && (
                    <Badge variant="secondary" className="gap-1 bg-amber-500/15 text-amber-900 border-amber-500/30">
                      <Sparkles size={11} aria-hidden="true" />
                      帕累托前沿
                    </Badge>
                  )}
                  {current.insight_tags.slice(0, 3).map((tag) => (
                    <Badge key={tag} variant="outline" className="border-primary/30 bg-primary/5 text-primary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}

              {/* 数据签文判词 */}
              <ul className="mt-3.5 space-y-1.5 rounded-xl border border-border/70 bg-background/75 px-3.5 py-2.5 text-xs leading-relaxed text-foreground/90">
                {slip.reasons.map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden="true" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>

              {/* 宜 / 忌 老黄历彩蛋 */}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded bg-primary/12 px-1.5 py-0.5 font-serif font-semibold text-primary">宜</span>
                  <span className="text-foreground/85">{slip.yi}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="rounded bg-amber-700/10 px-1.5 py-0.5 font-serif font-semibold text-amber-900">忌</span>
                  <span className="text-muted-foreground">{slip.ji}</span>
                </span>
              </div>

              {/* 核心指标速览 */}
              <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-background/80 p-2.5 text-[11px]">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Thermometer size={12} aria-hidden="true" />
                    1月 / 7月
                  </span>
                  <strong className="font-medium tabular-nums text-foreground">
                    {fmtMetric("temp_jan", current.temp_jan)}° / {fmtMetric("temp_jul", current.temp_jul)}°
                  </strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Home size={12} aria-hidden="true" />
                    居住成本
                  </span>
                  <strong className="font-medium tabular-nums text-foreground truncate">
                    {formatHousingBrief(current)}
                  </strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <TrainFront size={12} aria-hidden="true" />
                    最近高铁
                  </span>
                  <strong className="font-medium tabular-nums text-foreground">
                    {current.hsr_distance_km != null ? `${fmtMetric("hsr_distance_km", current.hsr_distance_km)} km` : "—"}
                  </strong>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Hospital size={12} aria-hidden="true" />
                    三甲医院
                  </span>
                  <strong className="font-medium tabular-nums text-foreground">
                    {current.tertiary_hospital_km != null
                      ? `${fmtMetric("tertiary_hospital_km", current.tertiary_hospital_km)} km`
                      : "—"}
                  </strong>
                </div>
              </div>

              {/* 六维迷你评分条 */}
              <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2">
                {SIX_DIMENSIONS.map((d) => {
                  const val =
                    d.scoreKey === "score_climate"
                      ? climateScoreByMode(current, filters.climate_mode)
                      : (current[d.scoreKey] as number | null)
                  return (
                    <div key={d.scoreKey} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">{d.short}</span>
                        <span className="font-medium tabular-nums">{fmtMetric(d.scoreKey, val)}</span>
                      </div>
                      <div className="h-1 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(0, Math.min(100, val ?? 0))}%`, background: scoreColor(val) }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-6 text-center">
              <p className="text-sm text-muted-foreground">当前签池里暂时没有符合条件的小城</p>
              <Button size="sm" variant="outline" onClick={() => handleModeChange("pareto")}>
                切换至「帕累托宝藏」抽一签
              </Button>
            </div>
          )}
        </div>

        {/* 操作栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            onClick={() => triggerDraw()}
            disabled={loadingPool || activePool.length === 0 || rolling}
            className="gap-1.5"
          >
            <RefreshCw className={`size-4 ${rolling ? "fortune-spin" : ""}`} aria-hidden="true" />
            {rolling ? "摇签中…" : "再摇一签"}
          </Button>

          {current && !rolling && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={picked ? "secondary" : "outline"}
                size="sm"
                aria-pressed={picked}
                disabled={!picked && compareFull}
                onClick={() => onToggleCompare(current)}
              >
                {picked ? <Check className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
                {picked ? "已在对比" : "加入对比"}
              </Button>
              {canLocate && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false)
                    onLocateMap({
                      code: current.code,
                      name: current.name,
                      lat: current.lat as number,
                      lng: current.lng as number,
                    })
                  }}
                >
                  <MapPin className="size-3.5" aria-hidden="true" />
                  地图看看
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onOpenChange(false)
                  onSelectDetail(current.code)
                }}
              >
                查看详情
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>

        {/* 今日签筒足迹 */}
        {history.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap border-t pt-3 text-[11px] text-muted-foreground">
            <span className="shrink-0">刚才抽到：</span>
            {history.map((item) => {
              const isCurrent = current?.code === item.code && !rolling
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    clearTimers()
                    setRolling(false)
                    setReelItem(null)
                    setCurrent(item)
                    setRevealKey((k) => k + 1)
                  }}
                  className={`rounded-md border px-2 py-0.5 transition-colors ${
                    isCurrent
                      ? "border-primary/40 bg-primary/10 text-primary font-medium"
                      : "border-border bg-card hover:bg-secondary text-foreground/80"
                  }`}
                >
                  {item.name}
                </button>
              )
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
