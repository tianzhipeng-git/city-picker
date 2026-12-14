import { useEffect } from "react"
import { Thermometer, Mountain, Home, TrainFront, MapPin, ShieldCheck, Compass } from "lucide-react"
import { MapContainer, TileLayer, CircleMarker, Tooltip as MapTooltip, useMap } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceArea,
} from "recharts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { CountyDetail as Detail, MetricRankTier, Observation } from "@/lib/api"
import { METRIC_RANK_LABELS } from "@/lib/metricPercentiles"
import { METRICS, fmtMetric } from "@/lib/metrics"

const DETAIL_SECTIONS: { title: string; note?: string; keys: string[] }[] = [
  {
    title: "空气与温湿细项",
    note: "PM2.5优先参考CHAP 1km卫星+国控融合值；CAMS全球网格在华北/川盆偏高。",
    keys: [
      "pm25_chap", "aqi_good_days", "aqi_good_pct", "pm25_annual", "cnemc_station_dist_km",
      "humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days",
      "comfort_days", "hot_days", "cold_days", "temp_annual", "temp_jan", "temp_jul",
      "temp_extreme_hot", "temp_extreme_cold", "precip_annual", "precip_days", "sunshine_hours",
    ],
  },
  {
    title: "居住成本与人口经济",
    note: "严格区分县域原生统计与属地级市背景口径，无样本县保持缺失不伪造实测值。",
    keys: [
      "housing_price_county", "new_housing_price_county", "housing_price_city",
      "pop_census7", "pop_resident_wan", "pop_density",
      "aging_rate_65_county", "aging_rate_65_city",
      "urban_rate_county", "urban_rate_city",
      "gdp_county", "gdp_pc_county", "gdp_pc_city",
      "disp_income_urban_county", "fiscal_rev_county", "deposit_county",
      "hospital_beds_county", "chain_stores", "ntl_dn_city", "osm_completeness",
    ],
  },
  {
    title: "地形海拔与灾害设防",
    note: "海拔≥2500m进入高原缺氧关注线；台风与地震为50年100km历史客观记录，非未来风险预测。",
    keys: [
      "elevation_m", "relief_5km_m", "area_km2",
      "seismic_intensity", "seismic_pga",
      "typhoon_count_50y", "typhoon_max_wind_ms", "eq_count_50y",
      "heatwave_days", "heavy_rain_days", "dry_spell_days",
    ],
  },
  {
    title: "文旅景区与地方风物",
    note: "仅统计省市县明确归属的名录项目，市直统报不强派至下辖区。",
    keys: [
      "scenic_5a", "scenic_4a_plus", "scenic_a_count",
      "heritage_count", "food_heritage_count", "gi_products",
      "traditional_villages", "attractions",
    ],
  },
]

function fmtWithUnit(key: string, v: number | null | undefined, unit: string): string {
  const s = fmtMetric(key, v)
  return s === "—" || s === "未收录" ? s : `${s}${unit}`
}

function fmtDistWithName(km: number | null | undefined, name: string | null | undefined) {
  if (km == null || Number.isNaN(km)) return "—"
  return name ? `${km.toFixed(1)} km · ${name}` : `${km.toFixed(1)} km`
}

function fmtHubSummary(
  min: number | null | undefined,
  name: string | null | undefined,
  extras: string[],
) {
  const parts: string[] = []
  if (min != null && !Number.isNaN(min)) parts.push(`约 ${Math.round(min)} 分钟`)
  if (name) parts.push(name)
  if (!parts.length) return "—"
  const base = parts.join(" · ")
  return extras.length ? `${base}（${extras.join(" · ")}）` : base
}

function fmtHighwayAccess(min: number | null | undefined, km: number | null | undefined) {
  const parts: string[] = []
  if (min != null && !Number.isNaN(min)) parts.push(`约 ${Math.round(min)} 分钟`)
  if (km != null && !Number.isNaN(km)) parts.push(`${km.toFixed(1)} km`)
  return parts.length ? parts.join(" · ") : "—"
}

export function CoreSnapshotGrid({ detail, isPage }: { detail: Detail; isPage: boolean }) {
  const housingPrimary =
    detail.housing_price_county != null && !Number.isNaN(detail.housing_price_county)
      ? `${fmtMetric("housing_price_county", detail.housing_price_county)} 元/㎡`
      : detail.cost_tier
        ? `${detail.cost_tier}（推算）`
        : "—"

  const cards = [
    {
      icon: Thermometer,
      title: "冬夏均温与舒适期",
      primary: `1月 ${fmtWithUnit("temp_jan", detail.temp_jan, "°C")} / 7月 ${fmtWithUnit("temp_jul", detail.temp_jul, "°C")}`,
      sub: `舒适 ${fmtWithUnit("comfort_days", detail.comfort_days, " 天")} · 桑拿 ${fmtWithUnit("muggy_days", detail.muggy_days, " 天")} · 湿冷 ${fmtWithUnit("damp_cold_days", detail.damp_cold_days, " 天")}`,
    },
    {
      icon: Mountain,
      title: "空气呼吸与海拔",
      primary: `PM2.5 ${fmtWithUnit("pm25_chap", detail.pm25_chap, " μg/m³")}`,
      sub: `空气优良 ${fmtWithUnit("aqi_good_days", detail.aqi_good_days, " 天")} · 海拔 ${fmtWithUnit("elevation_m", detail.elevation_m, " m")} (起伏 ${fmtWithUnit("relief_5km_m", detail.relief_5km_m, " m")})`,
    },
    {
      icon: Home,
      title: "居住成本与商业",
      primary: housingPrimary,
      sub: `属地市 ${fmtWithUnit("housing_price_city", detail.housing_price_city, " 元/㎡")} · 连锁门店 ${fmtWithUnit("chain_stores", detail.chain_stores, " 家")}`,
    },
    {
      icon: TrainFront,
      title: "高铁与三甲医疗",
      primary:
        detail.hsr_drive_min != null && !Number.isNaN(detail.hsr_drive_min) && detail.hsr_hub_name
          ? `高铁 约${Math.round(detail.hsr_drive_min)}分钟 · ${detail.hsr_hub_name}`
          : `高铁 ${fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name)}`,
      sub: `三甲 ${fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital)}`,
    },
  ]

  return (
    <div className={`grid gap-3 ${isPage ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4" : "grid-cols-1 sm:grid-cols-2"}`}>
      {cards.map((c) => {
        const Icon = c.icon
        return (
          <div key={c.title} className="rounded-xl border bg-card p-3.5 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon size={14} className="text-primary shrink-0" aria-hidden="true" />
              <span>{c.title}</span>
            </div>
            <div className="text-sm font-semibold tabular-nums leading-snug break-words">{c.primary}</div>
            <div className="text-xs text-muted-foreground leading-relaxed break-words">{c.sub}</div>
          </div>
        )
      })}
    </div>
  )
}

export function MonthlyClimateCard({ detail, tall }: { detail: Detail; tall?: boolean }) {
  const monthly = Array.isArray(detail.monthly_climate) ? detail.monthly_climate : []
  const chartHeight = tall ? 240 : 192

  return (
    <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="font-semibold text-sm">月度温湿与降水节律（多年平均）</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            浅绿带为 15–26°C 日均温舒适区间 · 口径：{detail.climate_source || "气象站/再分析"}（{detail.climate_period || "2015–2024"}）
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
          <Badge variant="outline" className="font-normal">年均温 {fmtWithUnit("temp_annual", detail.temp_annual, "°C")}</Badge>
          <Badge variant="outline" className="font-normal">年降水 {fmtWithUnit("precip_annual", detail.precip_annual, "mm")}</Badge>
          <Badge variant="outline" className="font-normal">日照 {fmtWithUnit("sunshine_hours", detail.sunshine_hours, "h")}</Badge>
        </div>
      </div>
      {monthly.length > 0 ? (
        <div className={`${tall ? "h-60" : "h-48"} w-full min-w-0`}>
          <ResponsiveContainer width="100%" height={chartHeight} minWidth={1} debounce={50}>
            <ComposedChart data={monthly} margin={{ top: 8, right: -8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <ReferenceArea yAxisId="temp" y1={15} y2={26} fill="#24644f" fillOpacity={0.08} />
              <XAxis dataKey="month" tickFormatter={(m) => `${m}月`} fontSize={11} />
              <YAxis yAxisId="temp" fontSize={11} unit="°" />
              <YAxis yAxisId="precip" orientation="right" fontSize={11} unit="mm" width={44} />
              <Tooltip
                formatter={(value, name) => [
                  value != null && Number.isFinite(Number(value))
                    ? `${Number(value).toFixed(1)}${name === "气温" ? " °C" : " mm"}`
                    : "—",
                  name,
                ]}
                labelFormatter={(m) => `${m}月平均`}
              />
              <Bar yAxisId="precip" dataKey="precip" name="降水" fill="#93c5fd" opacity={0.72} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Line yAxisId="temp" dataKey="temp" name="气温" stroke="#dc2626" strokeWidth={2.2} dot={{ r: 2.8 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="rounded-lg bg-muted/35 py-6 text-center text-xs text-muted-foreground">
          该县暂无完整月度温湿序列记录
        </p>
      )}
    </section>
  )
}

function MiniMapResizeObserver() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(el)
    return () => ro.disconnect()
  }, [map])
  return null
}

export function MiniLocationCard({
  detail,
  onLocateMap,
}: {
  detail: Detail
  onLocateMap?: (pt: { code: string; name: string; lat: number; lng: number }) => void
}) {
  if (detail.lat == null || detail.lng == null || !Number.isFinite(detail.lat) || !Number.isFinite(detail.lng)) return null
  const pt = { code: detail.code, name: detail.name, lat: detail.lat, lng: detail.lng }
  return (
    <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
            <Compass size={15} className="text-primary shrink-0" aria-hidden="true" />
            地理位置与周边视野
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
            {detail.lat.toFixed(3)}°N, {detail.lng.toFixed(3)}°E
            {detail.coord_scope ? ` · ${detail.coord_scope}` : ""}
          </p>
        </div>
        {onLocateMap && (
          <Button size="xs" variant="outline" onClick={() => onLocateMap(pt)}>
            <MapPin data-icon="inline-start" aria-hidden="true" />
            在漫游地图中展开
          </Button>
        )}
      </div>
      <div className="h-56 sm:h-60 rounded-lg overflow-hidden border bg-muted/40">
        <MapContainer
          key={detail.code}
          preferCanvas
          center={[detail.lat, detail.lng]}
          zoom={8}
          minZoom={4}
          maxZoom={15}
          scrollWheelZoom={false}
          className="h-full w-full bg-muted/40"
        >
          <MiniMapResizeObserver />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <CircleMarker
            center={[detail.lat, detail.lng]}
            radius={8}
            pathOptions={{ color: "#ffffff", fillColor: "#24644f", fillOpacity: 0.95, weight: 2.5 }}
          >
            <MapTooltip direction="top" offset={[0, -8]} permanent>
              <span className="text-xs font-semibold">{detail.name}</span>
            </MapTooltip>
          </CircleMarker>
        </MapContainer>
      </div>
    </section>
  )
}

const RANK_TIER_STYLES: Record<MetricRankTier, string> = {
  top1: "bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 dark:text-emerald-300",
  top3: "bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 dark:text-emerald-300",
  top5: "bg-emerald-500/15 text-emerald-800 border border-emerald-500/30 dark:text-emerald-300",
  top10: "bg-primary/10 text-primary",
  top20: "bg-primary/10 text-primary",
  below_median: "bg-muted text-muted-foreground",
}

export function MetricRankBadge({ tier }: { tier?: MetricRankTier }) {
  if (!tier) return null
  const label = METRIC_RANK_LABELS[tier]
  const tip = tier === "below_median" ? "该项优劣排序弱于全国同口径中位水平" : `全国同口径优向排位 ${label}`
  return (
    <span
      title={tip}
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium leading-none whitespace-nowrap shrink-0 tabular-nums ${RANK_TIER_STYLES[tier]}`}
    >
      {label}
    </span>
  )
}

export function AccessAndMedicalCard({ detail }: { detail: Detail }) {
  const hsrExtras: string[] = []
  if (detail.hsr_daily_trains != null && !Number.isNaN(detail.hsr_daily_trains)) {
    hsrExtras.push(`${Math.round(detail.hsr_daily_trains)} 班/日`)
  }
  if (detail.hsr_direct_cities != null && !Number.isNaN(detail.hsr_direct_cities)) {
    hsrExtras.push(`直达 ${Math.round(detail.hsr_direct_cities)} 城`)
  }
  const airportExtras: string[] = []
  if (detail.airport_throughput_pax != null && !Number.isNaN(detail.airport_throughput_pax)) {
    airportExtras.push(`年吞吐 ${fmtMetric("airport_throughput_pax", detail.airport_throughput_pax)}人次`)
  }

  const rows: { key: string; label: string; value: string; span2?: boolean }[] = [
    {
      key: "hsr_drive_min",
      label: "优选高铁枢纽",
      value: fmtHubSummary(detail.hsr_drive_min, detail.hsr_hub_name, hsrExtras),
    },
    { key: "hsr_distance_km", label: "最近高铁 / 动车站", value: fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name) },
    { key: "rail_distance_km", label: "最近普速 / 客运火车站", value: fmtDistWithName(detail.rail_distance_km, detail.nearest_rail_name) },
    {
      key: "airport_drive_min",
      label: "优选民航机场",
      value: fmtHubSummary(detail.airport_drive_min, detail.airport_hub_name, airportExtras),
    },
    { key: "airport_distance_km", label: "最近民航航班机场", value: fmtDistWithName(detail.airport_distance_km, detail.airport_name) },
    {
      key: "highway_drive_min",
      label: "最近高速出入口",
      value: fmtHighwayAccess(detail.highway_drive_min, detail.highway_distance_km),
    },
    {
      key: "tertiary_hospitals",
      label: "本县核验三甲医院数",
      value:
        detail.tertiary_hospitals == null || Number.isNaN(detail.tertiary_hospitals)
          ? "待核验(市辖区)"
          : `${detail.tertiary_hospitals} 家`,
    },
    {
      key: "tertiary_hospital_km",
      label: "最近核验三甲医院",
      value: fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital),
    },
  ]
  return (
    <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
      <div>
        <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
          <ShieldCheck size={15} className="text-primary shrink-0" aria-hidden="true" />
          交通枢纽与三甲医疗可达性
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          交通连接度综合优选高铁枢纽车次与直达能力、机场吞吐量、高速出入口实际驾车耗时；最近站点与三甲医院为球面直线距离。
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {rows.map((r) => (
          <div
            key={r.key}
            className={`flex items-baseline justify-between gap-2.5 border-b border-border/50 py-1.5 last:border-0 min-w-0 ${r.span2 ? "sm:col-span-2" : ""}`}
          >
            <span className="text-muted-foreground shrink-0 text-xs sm:text-sm">{r.label}</span>
            <span className="inline-flex flex-wrap items-center justify-end gap-1.5 tabular-nums font-medium text-right break-words min-w-0">
              <MetricRankBadge tier={detail.metric_ranks?.[r.key]} />
              <span className="min-w-0 break-words">{r.value}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

export function MetricCategoryCards({ detail, isPage }: { detail: Detail; isPage: boolean }) {
  return (
    <div className={`grid gap-4 ${isPage ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
      {DETAIL_SECTIONS.map((sec) => (
        <section key={sec.title} className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
          <div>
            <h3 className="font-semibold text-sm">{sec.title}</h3>
            {sec.note && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{sec.note}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
            {sec.title === "地形海拔与灾害设防" && (
              <div className="flex items-baseline justify-between gap-2 border-b border-border/50 py-1.5 text-sm min-w-0">
                <span className="text-muted-foreground text-xs shrink-0">坐标空间口径</span>
                <span className="font-medium text-right text-xs sm:text-sm break-words min-w-0">{detail.coord_scope || "—"}</span>
              </div>
            )}
            {sec.keys.map((k) => {
              const raw = (detail as unknown as Record<string, number | null | undefined>)[k]
              const formatted = fmtMetric(k, raw)
              const showUnit = raw != null && !Number.isNaN(raw) && Boolean(METRICS[k]?.unit) && formatted !== "未收录" && formatted !== "—"
              const label = METRICS[k]?.label || k
              return (
                <div key={k} className="flex items-center justify-between gap-2 border-b border-border/50 py-1.5 text-sm min-w-0">
                  <span className="text-muted-foreground text-xs min-w-0 truncate" title={label}>{label}</span>
                  <span className="inline-flex items-center justify-end gap-1.5 shrink-0">
                    <MetricRankBadge tier={detail.metric_ranks?.[k]} />
                    <span className="tabular-nums font-medium text-right">
                      {formatted}
                      {showUnit && (
                        <span className="text-xs font-normal text-muted-foreground ml-0.5">{METRICS[k].unit}</span>
                      )}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

const EVIDENCE_LABELS: Record<string, string> = {
  medical_institutions: "医疗卫生机构",
  hospital_beds: "开放病床",
  doctors: "执业（助理）医师",
}
const PREFIX_BADGES: [string, string][] = [
  ["scenic_5a_spot:", "5A级景区"],
  ["food_heritage:", "饮食文化非遗"],
  ["time_honored_brand:", "中华老字号"],
  ["heritage:", "国家级非遗"],
  ["tertiary_hospital:", "本县三甲医院"],
]

function badgeLabel(metric: string): string {
  if (metric === "gi_products_list") return "地理标志特产"
  return PREFIX_BADGES.find(([p]) => metric.startsWith(p))?.[1] || "官方统计"
}

function isCuratedEntry(o: Observation): boolean {
  return o.metric in EVIDENCE_LABELS || o.metric === "gi_products_list" || PREFIX_BADGES.some(([p]) => o.metric.startsWith(p))
}

function formatObsValue(o: Observation): string {
  if (o.value != null && !Number.isNaN(o.value)) {
    return `${o.value.toLocaleString("zh-CN")}${o.unit ? ` ${o.unit}` : ""}`
  }
  return o.text_value || "—"
}

function renderSourceRef(o: Observation, className?: string) {
  const safeUrl = o.source_url && /^https?:\/\//i.test(o.source_url) ? o.source_url : ""
  if (!safeUrl) {
    return <span className={`text-xs text-muted-foreground ${className || ""}`}>{o.source || "官方资料"}</span>
  }
  return (
    <a
      className={`source-link ${className || ""}`}
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
    >
      {o.source} ↗
    </a>
  )
}

function renderEvidenceCard(o: Observation, idx: number) {
  const titleText = o.text_value || `${EVIDENCE_LABELS[o.metric] || o.metric}：${formatObsValue(o)}`
  return (
    <article key={`${o.metric}-${o.source}-${idx}`} className="rounded-lg border bg-muted/40 p-3 flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="secondary" className="text-[11px]">{badgeLabel(o.metric)}</Badge>
        <span className="text-[11px] text-muted-foreground shrink-0">{o.period}</span>
      </div>
      <strong className="text-sm leading-snug break-words">{titleText}</strong>
      <p className="text-xs text-muted-foreground leading-relaxed break-words">{o.method}</p>
      {renderSourceRef(o, "mt-auto pt-1")}
    </article>
  )
}

export function EvidenceSection({ detail, isPage }: { detail: Detail; isPage: boolean }) {
  const observations = Array.isArray(detail.observations) ? detail.observations : []
  const sourceNotes = Array.isArray(detail.source_notes) ? detail.source_notes : []
  const curated = observations.filter(isCuratedEntry)
  const limit = isPage ? 12 : 8
  const preview = curated.slice(0, limit)
  const rest = curated.slice(limit)
  const gridCols = isPage ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"

  return (
    <section className="rounded-xl border bg-card p-3.5 sm:p-4 flex flex-col gap-4 min-w-0">
      <div>
        <h3 className="font-semibold text-sm">地方名录与官方溯源资料</h3>
        <p className="text-xs text-muted-foreground mt-0.5">收录国家级非遗、5A景区、地理标志特产、老字号及统计公报可核验条目。</p>
      </div>
      {preview.length ? (
        <>
          <div className={`grid gap-2.5 ${gridCols}`}>{preview.map((o, i) => renderEvidenceCard(o, i))}</div>
          {rest.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">展开其余 {rest.length} 条名录记录</summary>
              <div className={`grid gap-2.5 mt-2.5 ${gridCols}`}>{rest.map((o, i) => renderEvidenceCard(o, limit + i))}</div>
            </details>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          该县暂无单独列出的 5A 景区、国家级非遗、地理标志特产或三甲医院条目，不用推测内容填充。
        </p>
      )}
      <div className="flex flex-col gap-2.5 border-t pt-3">
        <details>
          <summary className="cursor-pointer text-sm font-medium">查看逐条取数依据（{observations.length} 条）</summary>
          <div className={`grid gap-3 mt-3 ${isPage ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
            {observations.map((o, idx) => (
              <div key={`${o.metric}-${o.source}-${idx}`} className="rounded-lg bg-muted/35 p-2.5 text-xs leading-5 min-w-0 break-words">
                <strong>
                  {METRICS[o.metric]?.label || EVIDENCE_LABELS[o.metric] || o.metric} · {formatObsValue(o)}
                </strong>
                <p>{o.text_value ? `${o.text_value} · ` : ""}{o.period} · {o.scope}</p>
                <p className="text-muted-foreground">{o.method}</p>
                {renderSourceRef(o)}
              </div>
            ))}
          </div>
        </details>
        <details>
          <summary className="cursor-pointer text-sm font-medium">指标口径与缺失说明</summary>
          <div className="flex flex-col gap-2.5 mt-3">
            {sourceNotes.map((s) => (
              <p key={s.id} className="text-xs leading-5 break-words"><strong>{s.title}：</strong>{s.note}</p>
            ))}
          </div>
        </details>
      </div>
    </section>
  )
}
