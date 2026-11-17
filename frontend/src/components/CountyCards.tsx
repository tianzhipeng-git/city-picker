import { memo } from "react"
import { ArrowUpRight, Plus, Check, Thermometer, TrainFront, Hospital, Mountain, Home, Sparkles } from "lucide-react"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty"
import type { ClusterSummary, CountyItem } from "@/lib/api"
import type { ClimateMode } from "@/lib/filters"
import { SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, scoreColor } from "@/lib/metrics"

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
    <Card className="city-card min-w-0">
      <CardHeader className="pb-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5 min-w-0">
            <CardDescription className="truncate">
              {item.province_name} / {item.city_name} · {item.type}
            </CardDescription>
            <CardTitle className="min-w-0">
              <button
                type="button"
                className="city-name break-words"
                aria-label={`查看 ${item.name} 详情`}
                onClick={() => onSelect(item.code)}
              >
                <span>{item.name}</span>
                <ArrowUpRight size={18} className="shrink-0" aria-hidden="true" />
              </button>
            </CardTitle>
          </div>
          <div className="match-score shrink-0">
            <strong className="tabular-nums">{fmtMetric("weighted_index", item.weighted_index)}</strong>
            <span>偏好匹配</span>
          </div>
        </div>
        {hasBadges && (
          <div className="city-tags">
            {item.cluster_name && (
              <Badge variant="outline" className="gap-1.5 font-normal max-w-full">
                <span
                  className="size-2 rounded-full shrink-0"
                  style={{ backgroundColor: clusterColor(item.cluster_id, clusters) }}
                  aria-hidden="true"
                />
                <span className="truncate">{item.cluster_name}</span>
              </Badge>
            )}
            {item.is_pareto === 1 && (
              <Badge variant="secondary" className="gap-1 bg-amber-500/15 text-amber-900 border-amber-500/30">
                <Sparkles size={11} aria-hidden="true" />
                帕累托前沿
              </Badge>
            )}
            {tags.map((tag) => (
              <Badge key={tag} variant="outline" className="border-primary/35 bg-primary/5 text-primary">
                {tag}
              </Badge>
            ))}
            {hasHighAlt && (
              <Badge variant="destructive">高原 {fmtMetric("elevation_m", item.elevation_m)}m</Badge>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-3 min-w-0">
        <div className="grid grid-cols-3 gap-x-2.5 sm:gap-x-3 gap-y-2 rounded-lg bg-muted/50 p-2.5">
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
              <div key={d.scoreKey} className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-muted-foreground truncate">{shortLabel}</span>
                  <span className="font-medium tabular-nums shrink-0">{fmtMetric(d.scoreKey, val)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-background overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(0, Math.min(100, val ?? 0))}%`, background: scoreColor(val) }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div className="weather-pair !mb-0">
          <div>
            <span>
              <Thermometer size={14} aria-hidden="true" />
              1月均温
            </span>
            <strong className="tabular-nums">
              {fmtMetric("temp_jan", item.temp_jan)}
              {item.temp_jan != null && !Number.isNaN(item.temp_jan) && <small>°C</small>}
            </strong>
          </div>
          <div>
            <span>7月均温</span>
            <strong className="tabular-nums">
              {fmtMetric("temp_jul", item.temp_jul)}
              {item.temp_jul != null && !Number.isNaN(item.temp_jul) && <small>°C</small>}
            </strong>
          </div>
        </div>

        <div className="city-facts max-[400px]:!grid-cols-1">
          <span>
            <Home size={13} className="shrink-0" aria-hidden="true" />
            成本 <b className="tabular-nums">{housingText}</b>
          </span>
          <span>
            <Mountain size={13} className="shrink-0" aria-hidden="true" />
            海拔 / PM2.5{" "}
            <b className="tabular-nums">
              {fmtWithUnit("elevation_m", item.elevation_m, "m")} · {fmtMetric("pm25_chap", item.pm25_chap)}
            </b>
          </span>
          <span>
            <TrainFront size={13} className="shrink-0" aria-hidden="true" />
            高铁站 <b className="tabular-nums">{fmtWithUnit("hsr_distance_km", item.hsr_distance_km, " km")}</b>
          </span>
          <span>
            <Hospital size={13} className="shrink-0" aria-hidden="true" />
            三甲医院 <b className="tabular-nums">{fmtWithUnit("tertiary_hospital_km", item.tertiary_hospital_km, " km")}</b>
          </span>
        </div>
      </CardContent>

      <CardFooter className="justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => onSelect(item.code)}>
          了解这里 <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
        </Button>
        <Button
          variant={picked ? "secondary" : "outline"}
          size="sm"
          aria-pressed={picked}
          aria-label={picked ? `将 ${item.name} 移出对比` : `将 ${item.name} 加入对比`}
          disabled={!picked && compareFull}
          onClick={() => onCompare(item)}
        >
          {picked ? <Check data-icon="inline-start" aria-hidden="true" /> : <Plus data-icon="inline-start" aria-hidden="true" />}
          {picked ? "已选" : "加入对比"}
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
}: {
  items: CountyItem[]
  loading: boolean
  selected: string[]
  climateMode?: ClimateMode
  clusters?: ClusterSummary[]
  onSelect: (code: string) => void
  onCompare: (item: CountyItem) => void
}) {
  if (loading)
    return (
      <div className="city-grid" role="status" aria-busy="true" aria-label="正在加载县域列表">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
    )
  if (!items.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>暂时没有符合条件的县域</EmptyTitle>
          <EmptyDescription>试着放宽温度、海拔、生活原型、帕累托前沿或距离条件；缺失数据也会被硬性筛选排除。</EmptyDescription>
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
