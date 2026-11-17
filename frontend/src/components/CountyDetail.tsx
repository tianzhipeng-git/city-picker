import { useEffect, useRef, useState } from "react"
import {
  Sparkles,
  MapPin,
  Maximize2,
  Minimize2,
  ArrowLeft,
  Plus,
  Check,
  Share2,
  X,
} from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { fetchDetail, type ClusterSummary, type CountyDetail as Detail, type CountyItem } from "@/lib/api"
import { CLIMATE_MODES, type ClimateMode, type Weights } from "@/lib/filters"
import { matchScore } from "@/lib/preferences"
import { SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, scoreColor } from "@/lib/metrics"
import SimilarCounties from "@/components/SimilarCounties"
import {
  AccessAndMedicalCard,
  CoreSnapshotGrid,
  EvidenceSection,
  MetricCategoryCards,
  MiniLocationCard,
  MonthlyClimateCard,
} from "@/components/CountyDetailSections"

function fmtWithUnit(key: string, v: number | null | undefined, unit: string): string {
  const s = fmtMetric(key, v)
  return s === "—" || s === "未收录" ? s : `${s}${unit}`
}

export function CountyDetail({
  code,
  mode = "drawer",
  weights,
  climateMode = "all",
  clusters,
  comparedCodes = [],
  compareFull = false,
  onToggleCompare,
  onLocateMap,
  onSelectCounty,
  onOpenFullPage,
  onExitFullPage,
  onClose,
}: {
  code: string | null
  mode?: "drawer" | "page"
  weights?: Weights
  climateMode?: ClimateMode
  clusters?: ClusterSummary[]
  comparedCodes?: string[]
  compareFull?: boolean
  onToggleCompare?: (item: CountyItem) => void
  onLocateMap?: (pt: { code: string; name: string; lat: number; lng: number }) => void
  onSelectCounty: (code: string) => void
  onOpenFullPage?: () => void
  onExitFullPage?: () => void
  onClose: () => void
}) {
  const [state, setState] = useState<{ code: string; detail?: Detail; error?: string } | null>(null)
  const [retry, setRetry] = useState(0)
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle")
  const contentRef = useRef<HTMLDivElement>(null)
  const detail = state?.code === code ? (state.detail ?? null) : null
  const error = state?.code === code ? (state.error ?? "") : ""
  const isPage = mode === "page"

  useEffect(() => {
    if (!code) return
    if (isPage) {
      window.scrollTo({ top: 0, behavior: "auto" })
    } else {
      contentRef.current?.scrollTo({ top: 0, behavior: "auto" })
    }
    const controller = new AbortController()
    fetchDetail(code, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setState({ code, detail: d })
      })
      .catch((e) => {
        if (e.name !== "AbortError") setState({ code, error: String(e) })
      })
    return () => controller.abort()
  }, [code, isPage, retry])

  if (!code) return null

  const modeLabel = CLIMATE_MODES.find((m) => m.value === climateMode)?.label || "全年均衡"
  const currentScore = detail ? (weights ? matchScore(detail, weights, climateMode) : detail.lying_index) : null
  const tags = detail && Array.isArray(detail.insight_tags) ? detail.insight_tags : []
  const isCompared = detail ? comparedCodes.includes(detail.code) : false

  const renderScoreAndCalibration = (d: Detail) => (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-semibold">六维正交生活评分</h3>
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Badge variant="secondary" className="font-normal">气候口径：{modeLabel}</Badge>
            {d.score_climate != null && (
              <span className="tabular-nums">
                全年 {fmtMetric("score_climate", d.score_climate)} / 避寒 {fmtMetric("score_climate_winter", d.score_climate_winter)} / 避暑 {fmtMetric("score_climate_summer", d.score_climate_summer)}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          {SIX_DIMENSIONS.map((dim) => {
            const v =
              dim.scoreKey === "score_climate"
                ? climateScoreByMode(d, climateMode)
                : (d[dim.scoreKey] as number | null)
            const label = dim.scoreKey === "score_climate" ? `气候体感(${modeLabel.slice(0, 2)})` : dim.label
            return (
              <Tooltip key={dim.scoreKey}>
                <TooltipTrigger asChild>
                  <div
                    tabIndex={0}
                    className="flex items-center gap-2 sm:gap-3 text-sm cursor-help rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="w-28 sm:w-32 text-muted-foreground shrink-0 text-xs sm:text-sm truncate">{label}</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%`, background: scoreColor(v) }}
                      />
                    </div>
                    <span className="w-9 sm:w-10 text-right font-medium tabular-nums shrink-0">{fmtMetric(dim.scoreKey, v)}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs leading-5">
                  {dim.hint}
                </TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </section>

      <section className="rounded-xl border bg-muted/30 p-3.5 text-xs leading-5 text-muted-foreground flex flex-col gap-1.5">
        <div className="flex items-center gap-2 flex-wrap text-foreground font-medium">
          <span>居住成本口径说明</span>
          {d.cost_tier && <Badge variant="outline">{d.cost_tier}</Badge>}
          <Badge variant="secondary">{d.cost_is_imputed ? "区域分层回归推算分档" : "县域原生实测样本"}</Badge>
        </div>
        <p className="break-words">
          {d.cost_is_imputed
            ? `该县暂无原生二手房均价挂牌样本（主表字段保持缺失，绝不伪造实测值）；模型综合属地市房价、常住人口、文旅溢价与枢纽邻近度推算属「${d.cost_tier || "—"}」区间参与性价比评分。`
            : `县域原生实测二手房均价 ${fmtWithUnit("housing_price_county", d.housing_price_county, " 元/㎡")}${d.housing_price_city != null ? `（属地市背景 ${fmtMetric("housing_price_city", d.housing_price_city)} 元/㎡）` : ""}，直接计入居住性价比评分。`}
          {d.osm_completeness != null && !Number.isNaN(d.osm_completeness) && d.osm_completeness < 0.6
            ? ` 另：开放地图商业收录完备度约 ${Math.round(d.osm_completeness * 100)}%，已做防漏采经验贝叶斯平滑。`
            : ""}
        </p>
      </section>
    </div>
  )

  const renderMetaLine = (d: Detail) => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs sm:text-sm text-muted-foreground">
      <span className="break-words">
        {d.province_name} · {d.city_name} · 区划代码 {d.code}
      </span>
      {d.lat != null && d.lng != null && Number.isFinite(d.lat) && Number.isFinite(d.lng) && (
        <span className="inline-flex items-center gap-1.5 flex-wrap">
          <span aria-hidden="true">·</span>
          <span className="tabular-nums font-mono text-xs text-foreground/80">
            {d.lat.toFixed(3)}°N, {d.lng.toFixed(3)}°E
          </span>
          {d.coord_scope && <span className="text-xs">({d.coord_scope})</span>}
          {onLocateMap && (
            <Button
              size="xs"
              variant="outline"
              className="border-primary/35 text-primary hover:bg-primary/10 hover:text-primary"
              onClick={() => onLocateMap({ code: d.code, name: d.name, lat: d.lat!, lng: d.lng! })}
            >
              <MapPin data-icon="inline-start" aria-hidden="true" />
              地图定位
            </Button>
          )}
        </span>
      )}
    </div>
  )

  const renderBadges = (d: Detail) => (
    <>
      <Badge variant="outline">{d.type}</Badge>
      {d.cluster_name && (
        <Badge variant="outline" className="gap-1.5 font-normal max-w-full">
          <span
            className="size-2 rounded-full shrink-0"
            style={{ backgroundColor: clusterColor(d.cluster_id, clusters) }}
            aria-hidden="true"
          />
          <span className="truncate">{d.cluster_name}</span>
        </Badge>
      )}
      {d.is_pareto === 1 && (
        <Badge variant="secondary" className="gap-1 bg-amber-500/15 text-amber-900 border-amber-500/30">
          <Sparkles size={11} aria-hidden="true" />
          帕累托前沿
        </Badge>
      )}
      {d.elevation_m != null && d.elevation_m >= 2500 && <Badge variant="destructive">高原 ≥2500m</Badge>}
    </>
  )

  if (isPage) {
    return (
      <article className="flex flex-col gap-5 pb-8">
        <div className="flex items-center justify-between gap-3 flex-wrap border-b pb-3.5">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <Button variant="outline" size="sm" onClick={onClose}>
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              返回列表
            </Button>
            {detail && (
              <span className="text-xs text-muted-foreground break-words">
                {detail.province_name} / {detail.city_name} / <strong className="text-foreground">{detail.name}</strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {detail && onToggleCompare && (
              <Button
                size="sm"
                variant={isCompared ? "secondary" : "outline"}
                aria-pressed={isCompared}
                disabled={!isCompared && compareFull}
                onClick={() => onToggleCompare(detail)}
              >
                {isCompared ? <Check data-icon="inline-start" aria-hidden="true" /> : <Plus data-icon="inline-start" aria-hidden="true" />}
                {isCompared ? "已在对比清单" : "加入对比"}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href)
                  setCopyState("copied")
                } catch {
                  setCopyState("error")
                }
                setTimeout(() => setCopyState("idle"), 2200)
              }}
            >
              <Share2 data-icon="inline-start" aria-hidden="true" />
              {copyState === "copied" ? "已复制页面链接" : copyState === "error" ? "请复制地址栏链接" : "分享此城页面"}
            </Button>
            {onExitFullPage && (
              <Button size="sm" variant="ghost" onClick={onExitFullPage}>
                <Minimize2 data-icon="inline-start" aria-hidden="true" />
                收起为侧栏
              </Button>
            )}
          </div>
        </div>

        {!detail ? (
          error ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-destructive flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <Button variant="outline" size="sm" onClick={() => { setState(null); setRetry((v) => v + 1) }}>
                重新加载
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-4" role="status" aria-busy="true" aria-label="正在加载县域详情">
              <Skeleton className="h-32 w-full rounded-xl" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
              </div>
              <Skeleton className="h-72 w-full rounded-xl" />
            </div>
          )
        ) : (
          <>
            <header className="rounded-2xl border bg-card p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <h1 className="text-2xl sm:text-3xl font-semibold font-serif tracking-wide break-words">{detail.name}</h1>
                  {renderBadges(detail)}
                </div>
                {renderMetaLine(detail)}
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="border-primary/40 bg-primary/5 text-primary">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border bg-muted/35 px-4 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
                <div>
                  <div className="text-xs text-muted-foreground">当前六维偏好匹配分</div>
                  <div className="text-3xl font-bold tabular-nums mt-0.5" style={{ color: scoreColor(currentScore) }}>
                    {fmtMetric("weighted_index", currentScore)}
                  </div>
                </div>
                <div className="border-l pl-4 sm:pl-5 text-xs text-muted-foreground leading-5">
                  <div>
                    康养基准：<strong className="text-foreground tabular-nums">{fmtMetric("lying_index", detail.lying_index)}</strong>
                    {detail.lying_index != null ? " 分" : ""}
                  </div>
                  <div>气候口径：{modeLabel}</div>
                </div>
              </div>
            </header>

            <CoreSnapshotGrid detail={detail} isPage />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-5 flex flex-col gap-4 min-w-0">
                {renderScoreAndCalibration(detail)}
                <AccessAndMedicalCard detail={detail} />
              </div>
              <div className="lg:col-span-7 flex flex-col gap-4 min-w-0">
                <MonthlyClimateCard detail={detail} tall />
                <MiniLocationCard detail={detail} onLocateMap={onLocateMap} />
              </div>
            </div>

            <SimilarCounties
              climate={detail.similar_climate ?? []}
              alt={detail.similar_alt ?? []}
              layout="split"
              onSelect={onSelectCounty}
            />

            <MetricCategoryCards detail={detail} isPage />
            <EvidenceSection detail={detail} isPage />
          </>
        )}
      </article>
    )
  }

  return (
    <Sheet open={!!code} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        ref={contentRef}
        showCloseButton={false}
        className="w-full sm:max-w-[820px] lg:max-w-[880px] overflow-y-auto p-0 gap-0"
      >
        <div className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-popover/95 backdrop-blur px-4 sm:px-6 py-2.5 sm:py-3">
          <span className="text-xs text-muted-foreground truncate min-w-0">
            {detail ? `${detail.province_name} · ${detail.city_name} · ${detail.name}` : "县域详情"}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {detail && onToggleCompare && (
              <Button
                size="xs"
                variant={isCompared ? "secondary" : "outline"}
                aria-pressed={isCompared}
                disabled={!isCompared && compareFull}
                onClick={() => onToggleCompare(detail)}
              >
                {isCompared ? <Check data-icon="inline-start" aria-hidden="true" /> : <Plus data-icon="inline-start" aria-hidden="true" />}
                {isCompared ? "已对比" : "加入对比"}
              </Button>
            )}
            {onOpenFullPage && (
              <Button size="xs" variant="outline" onClick={onOpenFullPage}>
                <Maximize2 data-icon="inline-start" aria-hidden="true" />
                全屏<span className="hidden sm:inline">页面查看</span>
              </Button>
            )}
            <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="关闭详情">
              <X />
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-6 flex flex-col gap-4">
          {!detail ? (
            <>
              <SheetHeader className="p-0">
                <SheetTitle>县域详情</SheetTitle>
                <SheetDescription>正在读取县域六维画像、相似平替与溯源依据</SheetDescription>
              </SheetHeader>
              {error ? (
                <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-destructive">
                  <span>{error}</span>
                  <Button variant="outline" size="sm" onClick={() => { setState(null); setRetry((v) => v + 1) }}>
                    重新加载
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3 mt-2" role="status" aria-busy="true">
                  <Skeleton className="h-8 w-2/3" />
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-56 w-full" />
                </div>
              )}
            </>
          ) : (
            <>
              <SheetHeader className="p-0 gap-2">
                <SheetTitle className="flex items-center flex-wrap gap-2 text-xl break-words">
                  <span>{detail.name}</span>
                  {renderBadges(detail)}
                </SheetTitle>
                <SheetDescription asChild>{renderMetaLine(detail)}</SheetDescription>
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="border-primary/40 bg-primary/5 text-primary">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </SheetHeader>

              <div className="rounded-xl border p-3.5 sm:p-4 bg-muted/30 flex items-center justify-between gap-3 sm:gap-4 flex-wrap">
                <div>
                  <div className="text-xs text-muted-foreground">当前六维偏好匹配分</div>
                  <div className="flex items-baseline gap-2.5 mt-0.5">
                    <span className="text-3xl font-bold tabular-nums" style={{ color: scoreColor(currentScore) }}>
                      {fmtMetric("weighted_index", currentScore)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      康养基准 {fmtMetric("lying_index", detail.lying_index)}
                    </span>
                  </div>
                </div>
                <div className="text-left sm:text-right text-xs text-muted-foreground leading-5">
                  气候: {detail.climate_source || "气象站/再分析"} · {detail.climate_period || "2015–2024"}
                  <br />
                  海拔: {fmtWithUnit("elevation_m", detail.elevation_m, " m")} · PM2.5:{" "}
                  {fmtWithUnit("pm25_chap", detail.pm25_chap, " μg/m³")}
                </div>
              </div>

              <CoreSnapshotGrid detail={detail} isPage={false} />
              {renderScoreAndCalibration(detail)}
              <AccessAndMedicalCard detail={detail} />
              <MonthlyClimateCard detail={detail} />
              <SimilarCounties
                climate={detail.similar_climate ?? []}
                alt={detail.similar_alt ?? []}
                layout="tabs"
                onSelect={onSelectCounty}
              />
              <MetricCategoryCards detail={detail} isPage={false} />
              <EvidenceSection detail={detail} isPage={false} />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

export default CountyDetail
