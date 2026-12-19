import { memo } from "react"
import {
  ArrowUpRight,
  Check,
  Home,
  Hospital,
  Mountain,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Thermometer,
  TrainFront,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import type { ClusterSummary, CountyItem } from "@/lib/api"
import type { ClimateMode } from "@/lib/filters"
import { SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, scoreColor } from "@/lib/metrics"
import { cn } from "@/lib/utils"

function fmtWithUnit(key: string, v: number | null | undefined, unit: string): string {
  const s = fmtMetric(key, v)
  return s === "—" || s === "未收录" ? s : `${s}${unit}`
}

const CountyCardItem = memo(function CountyCardItem({
  item,
  picked,
  compareFull,
  climateMode,
  clusters,
  onSelect,
  onCompare,
}: {
  item: CountyItem
  picked: boolean
  compareFull: boolean
  climateMode: ClimateMode
  clusters?: ClusterSummary[]
  onSelect: (code: string) => void
  onCompare: (item: CountyItem) => void
}) {
  const tags = Array.isArray(item.insight_tags) ? item.insight_tags : []
  const housingText =
    item.housing_price_county != null
      ? `${fmtMetric("housing_price_county", item.housing_price_county)} 元/㎡`
      : item.cost_tier
        ? `${item.cost_tier}${item.housing_price_city != null ? ` · 地市${fmtMetric("housing_price_city", item.housing_price_city)}` : " (推算)"}`
        : item.housing_price_city != null
          ? `地市 ${fmtMetric("housing_price_city", item.housing_price_city)}`
          : "—"
  const hasHighAlt = item.elevation_m != null && item.elevation_m >= 2500
  const hasBadges = Boolean(item.cluster_name || item.is_pareto === 1 || tags.length > 0 || hasHighAlt)

  return (
    <Card className="city-card group/card min-w-0 border-border/80 ring-0 border transition-all hover:border-primary/35">
      <CardHeader className="pb-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardDescription className="truncate text-xs">
              {item.province_name} · {item.city_name} · {item.type}
            </CardDescription>
            <CardTitle className="min-w-0">
              <button
                type="button"
                className="city-name group/title break-words text-foreground transition-colors hover:text-primary"
                aria-label={`查看 ${item.name} 详情`}
                onClick={() => onSelect(item.code)}
              >
                <span>{item.name}</span>
                <ArrowUpRight
                  size={17}
                  className="shrink-0 text-muted-foreground transition-transform duration-150 group-hover/title:translate-x-0.5 group-hover/title:-translate-y-0.5 group-hover/title:text-primary"
                  aria-hidden="true"
                />
              </button>
            </CardTitle>
          </div>

          <div className="match-score shrink-0 rounded-xl bg-primary/[0.06] px-2.5 py-1.5">
            <strong className="tabular-nums">{fmtMetric("weighted_index", item.weighted_index)}</strong>
            <span>偏好匹配</span>
          </div>
        </div>

        {hasBadges && (
          <div className="city-tags">
            {item.cluster_name && (
              <Badge variant="outline" className="max-w-full gap-1.5 border-border/80 bg-background/60 font-normal">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: clusterColor(item.cluster_id, clusters) }}
                  aria-hidden="true"
                />
                <span className="truncate">{item.cluster_name}</span>
              </Badge>
            )}
            {item.is_pareto === 1 && (
              <Badge variant="secondary" className="gap-1 border border-amber-500/30 bg-amber-500/12 text-amber-900">
                <Sparkles size={11} aria-hidden="true" />
                帕累托前沿
              </Badge>
            )}
            {tags.slice(0, 3).map((tag) => (
              <Badge key={tag} variant="outline" className="border-primary/25 bg-primary/[0.04] font-normal text-primary">
                {tag}
              </Badge>
            ))}
            {hasHighAlt && (
              <Badge variant="destructive">高原 {fmtMetric("elevation_m", item.elevation_m)}m</Badge>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="flex min-w-0 flex-col gap-3">
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-2 rounded-xl bg-muted/55 p-2.5 sm:gap-x-3">
          {SIX_DIMENSIONS.map((d) => {
            const val =
              d.scoreKey === "score_climate"
                ? climateScoreByMode(item, climateMode)
                : (item[d.scoreKey] as number | null)
            const shortLabel =
              d.scoreKey === "score_climate" && climateMode !== "all"
                ? climateMode === "winter"
                  ? "避寒"
                  : "避暑"
                : d.short
            return (
              <div key={d.scoreKey} className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="truncate text-muted-foreground">{shortLabel}</span>
                  <span className="shrink-0 font-medium tabular-nums text-foreground">
                    {fmtMetric(d.scoreKey, val)}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-background/90">
                  <div
                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                    style={{
                      width: `${Math.max(0, Math.min(100, val ?? 0))}%`,
                      background: scoreColor(val),
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div className="weather-pair !mb-0">
          <div>
            <span>
              <Thermometer size={13} className="text-sky-700/80" aria-hidden="true" />
              1月均温
            </span>
            <strong className="tabular-nums">
              {fmtMetric("temp_jan", item.temp_jan)}
              {item.temp_jan != null && !Number.isNaN(item.temp_jan) && <small>°C</small>}
            </strong>
          </div>
          <div>
            <span>
              <Sun size={13} className="text-amber-700/80" aria-hidden="true" />
              7月均温
            </span>
            <strong className="tabular-nums">
              {fmtMetric("temp_jul", item.temp_jul)}
              {item.temp_jul != null && !Number.isNaN(item.temp_jul) && <small>°C</small>}
            </strong>
          </div>
        </div>

        <div className="city-facts max-[400px]:!grid-cols-1">
          <span>
            <Home size={13} className="shrink-0 text-muted-foreground/80" aria-hidden="true" />
            成本 <b className="tabular-nums">{housingText}</b>
          </span>
          <span>
            <Mountain size={13} className="shrink-0 text-muted-foreground/80" aria-hidden="true" />
            海拔/PM2.5{" "}
            <b className="tabular-nums">
              {fmtWithUnit("elevation_m", item.elevation_m, "m")} · {fmtMetric("pm25_chap", item.pm25_chap)}
            </b>
          </span>
          <span>
            <TrainFront size={13} className="shrink-0 text-muted-foreground/80" aria-hidden="true" />
            高铁站 <b className="tabular-nums">{fmtWithUnit("hsr_distance_km", item.hsr_distance_km, " km")}</b>
          </span>
          <span>
            <Hospital size={13} className="shrink-0 text-muted-foreground/80" aria-hidden="true" />
            三甲医院 <b className="tabular-nums">{fmtWithUnit("tertiary_hospital_km", item.tertiary_hospital_km, " km")}</b>
          </span>
        </div>
      </CardContent>

      <CardFooter className="justify-between gap-2 bg-muted/30 py-2.5">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2.5 text-xs font-medium text-foreground/85 hover:text-primary"
          onClick={() => onSelect(item.code)}
        >
          了解这里 <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
        </Button>
        <Button
          variant={picked ? "secondary" : "outline"}
          size="sm"
          aria-pressed={picked}
          aria-label={picked ? `将 ${item.name} 移出对比` : `将 ${item.name} 加入对比`}
          disabled={!picked && compareFull}
          onClick={() => onCompare(item)}
          className={cn("h-8 rounded-lg px-2.5 text-xs", picked && "border border-primary/25 text-primary")}
        >
          {picked ? (
            <Check data-icon="inline-start" aria-hidden="true" />
          ) : (
            <Plus data-icon="inline-start" aria-hidden="true" />
          )}
          {picked ? "已入对比" : "加入对比"}
        </Button>
      </CardFooter>
    </Card>
  )
})

export function CountyCards({
  items,
  loading,
  selected,
  climateMode = "all",
  clusters,
  onSelect,
  onCompare,
  onResetFilters,
}: {
  items: CountyItem[]
  loading: boolean
  selected: string[]
  climateMode?: ClimateMode
  clusters?: ClusterSummary[]
  onSelect: (code: string) => void
  onCompare: (item: CountyItem) => void
  onResetFilters?: () => void
}) {
  if (loading)
    return (
      <div className="city-grid" role="status" aria-busy="true" aria-label="正在加载县域列表">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-[340px] rounded-2xl" />
        ))}
      </div>
    )
  if (!items.length)
    return (
      <Empty className="rounded-2xl border border-dashed border-border bg-card/60 py-14">
        <EmptyHeader>
          <EmptyTitle>暂时没有符合全部条件的小城</EmptyTitle>
          <EmptyDescription>
            可以尝试放宽温度、海拔、高铁或三甲距离等硬性门槛；缺失某项实测指标的县域在启用该条件时也会被排除。
          </EmptyDescription>
          {onResetFilters && (
            <div className="mt-4">
              <Button variant="outline" size="sm" onClick={onResetFilters} className="gap-1.5 rounded-full">
                <RotateCcw className="size-3.5" aria-hidden="true" />
                清空硬性筛选条件
              </Button>
            </div>
          )}
        </EmptyHeader>
      </Empty>
    )

  const compareFull = selected.length >= 4
  return (
    <div className="city-grid">
      {items.map((item) => (
        <CountyCardItem
          key={item.code}
          item={item}
          picked={selected.includes(item.code)}
          compareFull={compareFull}
          climateMode={climateMode}
          clusters={clusters}
          onSelect={onSelect}
          onCompare={onCompare}
        />
      ))}
    </div>
  )
}

export default CountyCards
