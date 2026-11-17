import { Thermometer, Mountain, Home, TrainFront, MapPin, ShieldCheck, Compass } from "lucide-react"
import { MapContainer, TileLayer, CircleMarker, Tooltip as MapTooltip } from "react-leaflet"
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
import type { CountyDetail as Detail, Observation } from "@/lib/api"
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

function fmtDistWithName(km: number | null | undefined, name: string | null | undefined) {
  if (km == null) return "—"
  return name ? `${km.toFixed(1)} km · ${name}` : `${km.toFixed(1)} km`
}

export function CoreSnapshotGrid({ detail, isPage }: { detail: Detail; isPage: boolean }) {
  const housingPrimary =
    detail.housing_price_county != null
      ? `${fmtMetric("housing_price_county", detail.housing_price_county)} 元/㎡`
      : detail.cost_tier
        ? `${detail.cost_tier}（推算）`
        : "—"

  const cards = [
    {
      icon: Thermometer,
      title: "冬夏均温与舒适期",
      primary: `1月 ${fmtMetric("temp_jan", detail.temp_jan)}°C / 7月 ${fmtMetric("temp_jul", detail.temp_jul)}°C`,
      sub: `舒适 ${fmtMetric("comfort_days", detail.comfort_days)} 天 · 桑拿 ${fmtMetric("muggy_days", detail.muggy_days)} 天 · 湿冷 ${fmtMetric("damp_cold_days", detail.damp_cold_days)} 天`,
    },
    {
      icon: Mountain,
      title: "空气呼吸与海拔",
      primary: `PM2.5 ${fmtMetric("pm25_chap", detail.pm25_chap)} μg/m³`,
      sub: `空气优良 ${fmtMetric("aqi_good_days", detail.aqi_good_days)} 天 · 海拔 ${fmtMetric("elevation_m", detail.elevation_m)} m (起伏 ${fmtMetric("relief_5km_m", detail.relief_5km_m)} m)`,
    },
    {
      icon: Home,
      title: "居住成本与商业",
      primary: housingPrimary,
      sub: `属地市 ${fmtMetric("housing_price_city", detail.housing_price_city)} 元/㎡ · 连锁门店 ${fmtMetric("chain_stores", detail.chain_stores)}`,
    },
    {
      icon: TrainFront,
      title: "高铁与三甲医疗",
      primary: `高铁 ${fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name)}`,
      sub: `三甲 ${fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital)}`,
    },
  ]

  return (
    <div className={`grid gap-3 ${isPage ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4" : "grid-cols-1 sm:grid-cols-2"}`}>
      {cards.map((c) => {
        const Icon = c.icon
        return (
          <div key={c.title} className="rounded-xl border bg-card p-3.5 flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon size={14} className="text-primary shrink-0" />
              <span>{c.title}</span>
            </div>
            <div className="text-sm font-semibold tabular-nums leading-snug">{c.primary}</div>
            <div className="text-xs text-muted-foreground leading-relaxed">{c.sub}</div>
          </div>
        )
      })}
    </div>
  )
}

export function MonthlyClimateCard({ detail, tall }: { detail: Detail; tall?: boolean }) {
  if (!detail.monthly_climate.length) return null
  return (
    <section className="rounded-xl border bg-card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="font-semibold text-sm">月度温湿与降水节律（多年平均）</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            浅绿带为 15–26°C 日均温舒适区间 · 口径：{detail.climate_source || "气象站/再分析"}（{detail.climate_period || "2015–2024"}）
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
          <Badge variant="outline" className="font-normal">年均温 {fmtMetric("temp_annual", detail.temp_annual)}°C</Badge>
          <Badge variant="outline" className="font-normal">年降水 {fmtMetric("precip_annual", detail.precip_annual)}mm</Badge>
          <Badge variant="outline" className="font-normal">日照 {fmtMetric("sunshine_hours", detail.sunshine_hours)}h</Badge>
        </div>
      </div>
      <div className={tall ? "h-60" : "h-48"}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={detail.monthly_climate} margin={{ top: 8, right: -10, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <ReferenceArea yAxisId="temp" y1={15} y2={26} fill="#24644f" fillOpacity={0.08} />
            <XAxis dataKey="month" tickFormatter={(m) => `${m}月`} fontSize={11} />
            <YAxis yAxisId="temp" fontSize={11} unit="°" />
            <YAxis yAxisId="precip" orientation="right" fontSize={11} unit="mm" width={42} />
            <Tooltip
              formatter={(value, name) => [`${value}${name === "气温" ? " °C" : " mm"}`, name]}
              labelFormatter={(m) => `${m}月平均`}
            />
            <Bar yAxisId="precip" dataKey="precip" name="降水" fill="#93c5fd" opacity={0.72} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Line yAxisId="temp" dataKey="temp" name="气温" stroke="#dc2626" strokeWidth={2.2} dot={{ r: 2.8 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

export function MiniLocationCard({
  detail,
  onLocateMap,
}: {
  detail: Detail
  onLocateMap?: (pt: { code: string; name: string; lat: number; lng: number }) => void
}) {
  if (detail.lat == null || detail.lng == null) return null
  const pt = { code: detail.code, name: detail.name, lat: detail.lat, lng: detail.lng }
  return (
    <section className="rounded-xl border bg-card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
            <Compass size={15} className="text-primary" />
            地理位置与周边视野
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
            {detail.lat.toFixed(3)}°N, {detail.lng.toFixed(3)}°E
            {detail.coord_scope ? ` · ${detail.coord_scope}` : ""}
          </p>
        </div>
        {onLocateMap && (
          <Button size="xs" variant="outline" onClick={() => onLocateMap(pt)}>
            <MapPin data-icon="inline-start" />
            在漫游地图中展开
          </Button>
        )}
      </div>
      <div className="h-60 rounded-lg overflow-hidden border">
        <MapContainer
          key={detail.code}
          center={[detail.lat, detail.lng]}
          zoom={8}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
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

export function AccessAndMedicalCard({ detail }: { detail: Detail }) {
  const rows: [string, string, boolean?][] = [
    ["最近高铁 / 动车站", fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name)],
    ["最近普速 / 客运火车站", fmtDistWithName(detail.rail_distance_km, detail.nearest_rail_name)],
    ["最近民航航班机场", fmtDistWithName(detail.airport_distance_km, detail.airport_name)],
    ["本县核验三甲医院数", detail.tertiary_hospitals === null ? "待核验(市辖区)" : `${detail.tertiary_hospitals} 家`],
    ["最近核验三甲医院", fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital), true],
  ]
  return (
    <section className="rounded-xl border bg-card p-4 flex flex-col gap-3">
      <div>
        <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
          <ShieldCheck size={15} className="text-primary" />
          交通枢纽与三甲医疗可达性
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          12306在营客运/高铁站、民航机场与核验三甲医院球面直线距离（非驾车路网耗时）。
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {rows.map(([lbl, val, span2]) => (
          <div
            key={lbl}
            className={`flex items-baseline justify-between gap-3 border-b border-border/50 py-1.5 last:border-0 ${span2 ? "sm:col-span-2" : ""}`}
          >
            <span className="text-muted-foreground shrink-0 text-xs sm:text-sm">{lbl}</span>
            <span className="tabular-nums font-medium text-right">{val}</span>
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
        <section key={sec.title} className="rounded-xl border bg-card p-4 flex flex-col gap-3">
          <div>
            <h3 className="font-semibold text-sm">{sec.title}</h3>
            {sec.note && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{sec.note}</p>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
            {sec.title === "地形海拔与灾害设防" && (
              <div className="flex items-baseline justify-between gap-2 border-b border-border/50 py-1.5 text-sm">
                <span className="text-muted-foreground text-xs">坐标空间口径</span>
                <span className="font-medium text-right text-xs sm:text-sm">{detail.coord_scope || "—"}</span>
              </div>
            )}
            {sec.keys.map((k) => {
              const raw = (detail as unknown as Record<string, number | null | undefined>)[k]
              const formatted = fmtMetric(k, raw)
              return (
                <div key={k} className="flex items-baseline justify-between gap-2 border-b border-border/50 py-1.5 text-sm">
                  <span className="text-muted-foreground text-xs">{METRICS[k]?.label || k}</span>
                  <span className="tabular-nums font-medium text-right">
                    {formatted}
                    {raw != null && METRICS[k]?.unit && formatted !== "未收录" && (
                      <span className="text-xs font-normal text-muted-foreground ml-0.5">{METRICS[k].unit}</span>
                    )}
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

function renderEvidenceCard(o: Observation) {
  return (
    <article key={`${o.metric}-${o.source}`} className="rounded-lg border bg-muted/40 p-3 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="secondary" className="text-[11px]">{badgeLabel(o.metric)}</Badge>
        <span className="text-[11px] text-muted-foreground">{o.period}</span>
      </div>
      <strong className="text-sm leading-snug">
        {o.text_value || `${EVIDENCE_LABELS[o.metric] || o.metric}：${o.value?.toLocaleString()} ${o.unit}`}
      </strong>
      <p className="text-xs text-muted-foreground leading-relaxed">{o.method}</p>
      <a className="source-link mt-auto pt-1" href={o.source_url} target="_blank" rel="noreferrer">{o.source} ↗</a>
    </article>
  )
}

export function EvidenceSection({ detail, isPage }: { detail: Detail; isPage: boolean }) {
  const curated = detail.observations.filter(isCuratedEntry)
  const limit = isPage ? 12 : 8
  const preview = curated.slice(0, limit)
  const rest = curated.slice(limit)
  const gridCols = isPage ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"

  return (
    <section className="rounded-xl border bg-card p-4 flex flex-col gap-4">
      <div>
        <h3 className="font-semibold text-sm">地方名录与官方溯源资料</h3>
        <p className="text-xs text-muted-foreground mt-0.5">收录国家级非遗、5A景区、地理标志特产、老字号及统计公报可核验条目。</p>
      </div>
      {preview.length ? (
        <>
          <div className={`grid gap-2.5 ${gridCols}`}>{preview.map(renderEvidenceCard)}</div>
          {rest.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">展开其余 {rest.length} 条名录记录</summary>
              <div className={`grid gap-2.5 mt-2.5 ${gridCols}`}>{rest.map(renderEvidenceCard)}</div>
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
          <summary className="cursor-pointer text-sm font-medium">查看逐条取数依据（{detail.observations.length} 条）</summary>
          <div className={`grid gap-3 mt-3 ${isPage ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
            {detail.observations.map((o, idx) => (
              <div key={`${o.metric}-${o.source}-${idx}`} className="rounded-lg bg-muted/35 p-2.5 text-xs leading-5">
                <strong>
                  {METRICS[o.metric]?.label || EVIDENCE_LABELS[o.metric] || o.metric} · {o.value !== null ? `${o.value} ${o.unit}` : o.text_value || "记录"}
                </strong>
                <p>{o.text_value ? `${o.text_value} · ` : ""}{o.period} · {o.scope}</p>
                <p className="text-muted-foreground">{o.method}</p>
                <a className="source-link" href={o.source_url} target="_blank" rel="noreferrer">{o.source} ↗</a>
              </div>
            ))}
          </div>
        </details>
        <details>
          <summary className="cursor-pointer text-sm font-medium">指标口径与缺失说明</summary>
          <div className="flex flex-col gap-2.5 mt-3">
            {detail.source_notes.map((s) => (
              <p key={s.id} className="text-xs leading-5"><strong>{s.title}：</strong>{s.note}</p>
            ))}
          </div>
        </details>
      </div>
    </section>
  )
}
