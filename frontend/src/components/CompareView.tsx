import { Fragment, useState, type ReactNode } from "react"
import { ArrowLeft, Maximize2, Minimize2, Share2, Sparkles, MapPin, X } from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty"
import type { ClusterSummary, CountyItem } from "@/lib/api"
import type { ClimateMode } from "@/lib/filters"
import { SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, METRICS, scoreColor } from "@/lib/metrics"

type BetterDir = "high" | "low"

type RowDef =
  | { type: "metric"; key: keyof CountyItem; colorScore?: boolean; better?: BetterDir }
  | {
      type: "custom"
      label: string
      unit?: string
      better?: BetterDir
      numVal?: (it: CountyItem) => number | null
      render: (it: CountyItem, clusters?: ClusterSummary[]) => ReactNode
    }

const distRow = (label: string, kmKey: keyof CountyItem, nameKey: keyof CountyItem): RowDef => ({
  type: "custom",
  label,
  unit: "km",
  better: "low",
  numVal: (it) => (it[kmKey] as number | null) ?? null,
  render: (it) => {
    const km = it[kmKey] as number | null
    const name = it[nameKey] as string | null
    return km == null || Number.isNaN(km) ? "—" : `${km.toFixed(1)}${name ? ` (${name})` : ""}`
  },
})

const driveRow = (label: string, minKey: keyof CountyItem, nameKey: keyof CountyItem): RowDef => ({
  type: "custom",
  label,
  unit: "分钟",
  better: "low",
  numVal: (it) => (it[minKey] as number | null) ?? null,
  render: (it) => {
    const min = it[minKey] as number | null
    const name = it[nameKey] as string | null
    return min == null || Number.isNaN(min) ? "—" : `${Math.round(min)}${name ? ` (${name})` : ""}`
  },
})

const GROUPS: { title: string; rows: RowDef[] }[] = [
  {
    title: "六维正交评分、生活原型与亮点画像",
    rows: [
      { type: "metric", key: "weighted_index", colorScore: true, better: "high" },
      { type: "metric", key: "lying_index", colorScore: true, better: "high" },
      {
        type: "custom",
        label: "县域生活方式原型",
        render: (it, clusters) =>
          it.cluster_name ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: clusterColor(it.cluster_id, clusters) }} aria-hidden="true" />
              {it.cluster_name}
            </span>
          ) : (
            "—"
          ),
      },
      { type: "custom", label: "帕累托高性价比前沿", render: (it) => (it.is_pareto === 1 ? "★ 帕累托前沿" : "—") },
      {
        type: "custom",
        label: "客观微气候与亮点",
        render: (it) => (Array.isArray(it.insight_tags) && it.insight_tags.length ? it.insight_tags.join(" · ") : "—"),
      },
      {
        type: "custom",
        label: "综合居住成本分档",
        render: (it) => (it.cost_tier ? `${it.cost_tier}（${it.cost_is_imputed ? "区域推算" : "县域实测"}）` : "—"),
      },
      { type: "metric", key: "score_climate", colorScore: true, better: "high" },
      { type: "metric", key: "score_climate_winter", colorScore: true, better: "high" },
      { type: "metric", key: "score_climate_summer", colorScore: true, better: "high" },
      { type: "metric", key: "score_medical", colorScore: true, better: "high" },
      { type: "metric", key: "score_transport", colorScore: true, better: "high" },
      { type: "metric", key: "score_cost", colorScore: true, better: "high" },
      { type: "metric", key: "score_livability", colorScore: true, better: "high" },
      { type: "metric", key: "score_safety", colorScore: true, better: "high" },
    ],
  },
  {
    title: "气候体感与空气质量",
    rows: [
      { type: "metric", key: "temp_jan" },
      { type: "metric", key: "temp_jul" },
      { type: "metric", key: "comfort_days", better: "high" },
      { type: "metric", key: "pm25_chap", better: "low" },
      { type: "metric", key: "aqi_good_days", better: "high" },
      { type: "metric", key: "humidity_annual" },
      { type: "metric", key: "muggy_days", better: "low" },
      { type: "metric", key: "damp_cold_days", better: "low" },
      { type: "custom", label: "气候口径", render: (it) => it.climate_source || "气象站/再分析" },
    ],
  },
  {
    title: "地形与海拔",
    rows: [
      { type: "metric", key: "elevation_m" },
      { type: "metric", key: "relief_5km_m" },
      { type: "custom", label: "坐标空间口径", render: (it) => it.coord_scope || "—" },
    ],
  },
  {
    title: "居住成本与人口经济（区分县域 vs 地市口径）",
    rows: [
      { type: "metric", key: "housing_price_county", better: "low" },
      { type: "metric", key: "new_housing_price_county", better: "low" },
      { type: "metric", key: "housing_price_city", better: "low" },
      { type: "metric", key: "pop_census7" },
      { type: "metric", key: "aging_rate_65_county" },
      { type: "metric", key: "urban_rate_county" },
      { type: "metric", key: "gdp_county" },
      { type: "metric", key: "gdp_pc_county" },
      { type: "metric", key: "gdp_pc_city" },
      { type: "metric", key: "disp_income_urban_county", better: "high" },
      { type: "metric", key: "hospital_beds_county", better: "high" },
      { type: "metric", key: "chain_stores", better: "high" },
    ],
  },
  {
    title: "交通与三甲医疗可达性",
    rows: [
      driveRow("优选高铁枢纽(驾车)", "hsr_drive_min", "hsr_hub_name"),
      { type: "metric", key: "hsr_daily_trains", better: "high" },
      { type: "metric", key: "hsr_direct_cities", better: "high" },
      distRow("最近高铁/动车站", "hsr_distance_km", "nearest_hsr_name"),
      distRow("最近客运火车站", "rail_distance_km", "nearest_rail_name"),
      driveRow("优选民航机场(驾车)", "airport_drive_min", "airport_hub_name"),
      { type: "metric", key: "airport_throughput_pax", better: "high" },
      distRow("最近航班机场", "airport_distance_km", "airport_name"),
      {
        type: "custom",
        label: "最近高速出入口",
        unit: "分钟",
        better: "low",
        numVal: (it) => it.highway_drive_min,
        render: (it) => {
          const min = it.highway_drive_min
          const km = it.highway_distance_km
          if (min == null || Number.isNaN(min)) return km == null || Number.isNaN(km) ? "—" : `${km.toFixed(1)} km`
          return km != null && !Number.isNaN(km) ? `${Math.round(min)} (${km.toFixed(1)}km)` : `${Math.round(min)}`
        },
      },
      {
        type: "custom",
        label: "本县三甲医院数",
        unit: "家",
        better: "high",
        numVal: (it) => it.tertiary_hospitals,
        render: (it) => (it.tertiary_hospitals == null ? "待核验(市辖区)" : String(it.tertiary_hospitals)),
      },
      distRow("最近三甲医院", "tertiary_hospital_km", "nearest_tertiary_hospital"),
    ],
  },
  {
    title: "灾害设防与文旅风物",
    rows: [
      {
        type: "custom",
        label: "抗震设防烈度 / PGA",
        better: "low",
        numVal: (it) => it.seismic_intensity,
        render: (it) =>
          it.seismic_intensity == null || Number.isNaN(it.seismic_intensity)
            ? "—"
            : `${it.seismic_intensity}度${it.seismic_pga != null && !Number.isNaN(it.seismic_pga) ? ` (${it.seismic_pga.toFixed(2)}g)` : ""}`,
      },
      { type: "metric", key: "typhoon_count_50y", better: "low" },
      { type: "metric", key: "eq_count_50y", better: "low" },
      { type: "metric", key: "scenic_4a_plus", better: "high" },
      { type: "metric", key: "scenic_a_count", better: "high" },
      { type: "metric", key: "heritage_count", better: "high" },
      { type: "metric", key: "gi_products", better: "high" },
      { type: "metric", key: "traditional_villages", better: "high" },
    ],
  },
]

function bestValueForRow(items: CountyItem[], row: RowDef): number | null {
  if (items.length < 2 || !row.better) return null
  const vals = items
    .map((it) => (row.type === "metric" ? (it[row.key] as number | null) : (row.numVal?.(it) ?? null)))
    .filter((v): v is number => v != null && !Number.isNaN(v))
  if (vals.length < 2) return null
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  if (min === max) return null
  return row.better === "high" ? max : min
}

function rowHasDifference(items: CountyItem[], row: RowDef, clusters?: ClusterSummary[]): boolean {
  if (items.length < 2) return true
  const formatted = items.map((it) => {
    if (row.type === "metric") return fmtMetric(row.key as string, it[row.key] as number | null)
    const node = row.render(it, clusters)
    return typeof node === "string" ? node : (it.cluster_name ?? "")
  })
  return new Set(formatted).size > 1
}

export function CompareView({
  items,
  open,
  mode = "drawer",
  climateMode = "all",
  clusters,
  onSelect,
  onLocateMap,
  onOpenFullPage,
  onExitFullPage,
  onClose,
  onRemove,
}: {
  items: CountyItem[]
  open: boolean
  mode?: "drawer" | "page"
  climateMode?: ClimateMode
  clusters?: ClusterSummary[]
  onSelect?: (code: string) => void
  onLocateMap?: (pt: { code: string; name: string; lat: number; lng: number }) => void
  onOpenFullPage?: () => void
  onExitFullPage?: () => void
  onClose: () => void
  onRemove: (it: CountyItem) => void
}) {
  const [diffOnly, setDiffOnly] = useState(false)
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle")
  const isPage = mode === "page"

  const renderTable = (maxHeightClass: string) => (
    <div
      tabIndex={0}
      role="region"
      aria-label="县域多维指标对比表"
      className={`w-full overflow-auto rounded-xl border bg-card ${maxHeightClass}`}
    >
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-20 bg-card shadow-[0_1px_0_var(--border)]">
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-30 w-32 min-w-32 max-w-36 sm:w-auto sm:min-w-44 sm:max-w-none bg-card px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-left font-semibold border-r border-border/60 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]"
            >
              <div className="flex flex-col gap-0.5">
                <span className="text-xs sm:text-sm">比较维度</span>
                <span className="text-[10px] sm:text-[11px] font-normal text-muted-foreground leading-tight">
                  绿底代表同行相对占优
                </span>
              </div>
            </th>
            {items.map((it) => (
              <th
                key={it.code}
                scope="col"
                className="min-w-36 sm:min-w-44 px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-left align-top bg-card"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-1.5">
                    {onSelect ? (
                      <button
                        type="button"
                        className="text-left font-semibold text-sm sm:text-base hover:text-primary underline-offset-4 hover:underline break-words"
                        onClick={() => onSelect(it.code)}
                      >
                        {it.name}
                      </button>
                    ) : (
                      <strong className="text-sm sm:text-base break-words">{it.name}</strong>
                    )}
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`从对比中移除 ${it.name}`}
                      className="text-muted-foreground shrink-0 px-1.5"
                      onClick={() => onRemove(it)}
                    >
                      移除
                    </Button>
                  </div>
                  <span className="text-[11px] sm:text-xs font-normal text-muted-foreground break-words">
                    {it.province_name} · {it.city_name}
                  </span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GROUPS.map((grp) => {
            const visibleRows = diffOnly ? grp.rows.filter((r) => rowHasDifference(items, r, clusters)) : grp.rows
            if (!visibleRows.length) return null
            return (
              <Fragment key={grp.title}>
                <tr className="bg-muted/55">
                  <th
                    colSpan={items.length + 1}
                    scope="colgroup"
                    className="px-2.5 sm:px-3.5 py-2 text-left text-xs font-semibold text-foreground border-y border-border/70"
                  >
                    <span className="sticky left-2.5 sm:left-3.5">{grp.title}</span>
                  </th>
                </tr>
                {visibleRows.map((row) => {
                  const best = bestValueForRow(items, row)
                  const label = row.type === "custom" ? row.label : METRICS[row.key as string]?.label || String(row.key)
                  const unit = row.type === "custom" ? row.unit : METRICS[row.key as string]?.unit
                  return (
                    <tr key={label} className="hover:bg-muted/30 transition-colors">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 w-32 min-w-32 max-w-36 sm:w-auto sm:min-w-44 sm:max-w-none bg-card px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-left font-normal text-xs sm:text-sm leading-snug border-b border-r border-border/50 whitespace-normal sm:whitespace-nowrap shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]"
                      >
                        {label}
                        {unit && <span className="text-muted-foreground text-[11px] sm:text-xs ml-1">{unit}</span>}
                      </th>
                      {items.map((it) => {
                        const raw =
                          row.type === "metric"
                            ? (it[row.key] as number | null | undefined)
                            : (row.numVal?.(it) ?? null)
                        const isBest = best !== null && raw != null && raw === best
                        return (
                          <td
                            key={it.code}
                            className={`px-2.5 sm:px-3.5 py-2 sm:py-2.5 border-b border-border/50 tabular-nums text-xs sm:text-sm break-words ${
                              isBest ? "bg-primary/8 font-semibold" : row.type === "metric" ? "font-medium" : ""
                            }`}
                            style={row.type === "metric" && row.colorScore ? { color: scoreColor(raw) } : undefined}
                          >
                            {row.type === "custom" ? row.render(it, clusters) : fmtMetric(row.key as string, raw)}
                            {isBest && <span className="ml-1.5 text-[10px] text-primary font-semibold">优选</span>}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  if (isPage) {
    return (
      <section className="flex flex-col gap-5 pb-8">
        <div className="flex items-center justify-between gap-3 flex-wrap border-b pb-3.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button variant="outline" size="sm" onClick={onClose}>
              <ArrowLeft data-icon="inline-start" aria-hidden="true" />
              返回探索列表
            </Button>
            <div>
              <h1 className="text-lg font-semibold">多城深度对比工作台</h1>
              <p className="text-xs text-muted-foreground">已选 {items.length}/4 个候选县域 · 县域原生与属地级市口径严格分列</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant={diffOnly ? "secondary" : "outline"}
              aria-pressed={diffOnly}
              onClick={() => setDiffOnly((v) => !v)}
            >
              {diffOnly ? "✓ 仅看差异项" : "仅看差异项"}
            </Button>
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
              {copyState === "copied" ? "已复制对比链接" : copyState === "error" ? "请复制地址栏链接" : "分享对比页面"}
            </Button>
            {onExitFullPage && (
              <Button size="sm" variant="ghost" onClick={onExitFullPage}>
                <Minimize2 data-icon="inline-start" aria-hidden="true" />
                收起为侧栏
              </Button>
            )}
          </div>
        </div>

        {items.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>对比清单还是空的</EmptyTitle>
              <EmptyDescription>返回探索列表或城市详情，将最多 4 座感兴趣的小城加入对比清单。</EmptyDescription>
            </EmptyHeader>
            <Button onClick={onClose}>去挑选城市</Button>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {items.map((it) => (
                <div key={it.code} className="rounded-xl border bg-card p-4 flex flex-col gap-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs text-muted-foreground block truncate">
                        {it.province_name} · {it.city_name} · {it.type}
                      </span>
                      <h2 className="text-lg font-semibold font-serif mt-0.5 break-words">
                        {onSelect ? (
                          <button type="button" className="text-left hover:text-primary hover:underline" onClick={() => onSelect(it.code)}>
                            {it.name}
                          </button>
                        ) : (
                          it.name
                        )}
                      </h2>
                    </div>
                    <div className="text-right shrink-0">
                      <strong className="text-2xl font-bold tabular-nums" style={{ color: scoreColor(it.weighted_index) }}>
                        {fmtMetric("weighted_index", it.weighted_index)}
                      </strong>
                      <div className="text-[10px] text-muted-foreground">匹配分</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {it.cluster_name && (
                      <Badge variant="outline" className="gap-1.5 font-normal text-[11px] max-w-full">
                        <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: clusterColor(it.cluster_id, clusters) }} aria-hidden="true" />
                        <span className="truncate">{it.cluster_name}</span>
                      </Badge>
                    )}
                    {it.is_pareto === 1 && (
                      <Badge variant="secondary" className="gap-1 bg-amber-500/15 text-amber-900 border-amber-500/30 text-[11px]">
                        <Sparkles size={10} aria-hidden="true" />帕累托
                      </Badge>
                    )}
                    {it.cost_tier && <Badge variant="outline" className="text-[11px]">{it.cost_tier}</Badge>}
                  </div>
                  <div className="mt-auto pt-1 flex items-center justify-between gap-2 border-t border-border/50">
                    <div className="flex items-center gap-1">
                      {onSelect && (
                        <Button size="xs" variant="ghost" onClick={() => onSelect(it.code)}>
                          查看详情
                        </Button>
                      )}
                      {onLocateMap && it.lat != null && it.lng != null && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => onLocateMap({ code: it.code, name: it.name, lat: it.lat!, lng: it.lng! })}
                        >
                          <MapPin data-icon="inline-start" aria-hidden="true" />
                          地图
                        </Button>
                      )}
                    </div>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`从对比中移除 ${it.name}`}
                      className="text-muted-foreground"
                      onClick={() => onRemove(it)}
                    >
                      移除
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-sm font-semibold">六维正交能力直观对比</h2>
                <span className="text-xs text-muted-foreground">长条越长代表该维度客观评分越高（0–100）</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
                {SIX_DIMENSIONS.map((dim) => (
                  <div key={dim.scoreKey} className="rounded-lg bg-muted/35 p-3 flex flex-col gap-2 min-w-0">
                    <span className="text-xs font-semibold">{dim.label}</span>
                    {items.map((it) => {
                      const val =
                        dim.scoreKey === "score_climate"
                          ? climateScoreByMode(it, climateMode)
                          : (it[dim.scoreKey] as number | null)
                      return (
                        <div key={it.code} className="flex items-center gap-2 text-xs min-w-0">
                          <span className="w-20 truncate text-muted-foreground shrink-0">{it.name}</span>
                          <div className="flex-1 h-2 rounded-full bg-background overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.max(0, Math.min(100, val ?? 0))}%`, background: scoreColor(val) }}
                            />
                          </div>
                          <span className="w-8 text-right font-medium tabular-nums shrink-0">{fmtMetric(dim.scoreKey, val)}</span>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </section>

            {renderTable("max-h-[75dvh]")}

            <p className="text-xs text-muted-foreground leading-5">
              注：优选高铁/机场及高速出入口耗时为路网驾车估算，最近站点与三甲医院距离为球面直线距离；台风与地震为50年历史记录而非风险预测；点击城市名可打开完整详情与平替推荐。
            </p>
          </>
        )}
      </section>
    )
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        showCloseButton={false}
        className="w-full sm:max-w-[94vw] lg:max-w-[1080px] xl:max-w-[1160px] overflow-y-auto p-0 gap-0"
      >
        <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b bg-popover/95 backdrop-blur px-4 sm:px-6 py-2.5 sm:py-3">
          <span className="text-xs text-muted-foreground truncate min-w-0">候选城市对比（{items.length}/4）</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="xs"
              variant={diffOnly ? "secondary" : "outline"}
              aria-pressed={diffOnly}
              onClick={() => setDiffOnly((v) => !v)}
            >
              {diffOnly ? "✓ 差异项" : "仅差异项"}
            </Button>
            {onOpenFullPage && (
              <Button size="xs" variant="outline" onClick={onOpenFullPage}>
                <Maximize2 data-icon="inline-start" aria-hidden="true" />
                全屏<span className="hidden sm:inline">页面对比</span>
              </Button>
            )}
            <Button size="icon-xs" variant="ghost" onClick={onClose} aria-label="关闭对比">
              <X />
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-6 flex flex-col gap-4">
          <SheetHeader className="p-0">
            <SheetTitle>把理想生活，放在一起比较</SheetTitle>
            <SheetDescription>
              最多4个县域。表头与左侧指标列在滚动时保持固定；绿底标注同行相对占优项，县域原生与属地级市口径严格分列。
            </SheetDescription>
          </SheetHeader>

          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">已移除全部候选城市。</p>
          ) : (
            renderTable("max-h-[calc(100dvh-190px)]")
          )}

          <p className="text-xs text-muted-foreground leading-5">
            注：优选高铁/机场及高速出入口耗时为路网驾车估算，最近站点与三甲医院距离为球面直线距离；台风与地震为50年历史记录而非风险预测；点击表头县名可打开完整详情。
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export default CompareView
