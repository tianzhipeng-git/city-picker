import { useEffect, useState } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts"
import { fetchDetail, type CountyDetail as Detail, type Observation } from "@/lib/api"
import { METRICS, fmtMetric, scoreColor } from "@/lib/metrics"

const SCORE_KEYS = ["score_winter", "score_summer", "score_comfort", "score_scale"]

const SECTIONS: { title: string; note?: string; keys: string[] }[] = [
  {
    title: "地形与海拔",
    note: "驻地海拔≥2500m进入高原缺氧关注区间；5km起伏度刻画城区周边坡度与峡谷地形。",
    keys: ["elevation_m", "relief_5km_m", "area_km2", "pop_density"],
  },
  {
    title: "空气与温湿体感",
    note: "PM2.5优先参考CHAP 1km卫星+国控融合值；CAMS全球网格在华北/川盆偏高。",
    keys: [
      "pm25_chap",
      "pm25_annual",
      "aqi_good_days",
      "humidity_annual",
      "humidity_jan",
      "humidity_jul",
      "muggy_days",
      "damp_cold_days",
      "temp_annual",
      "temp_jan",
      "temp_jul",
      "temp_extreme_hot",
      "temp_extreme_cold",
      "comfort_days",
      "hot_days",
      "cold_days",
      "precip_annual",
      "precip_days",
      "sunshine_hours",
    ],
  },
  {
    title: "居住成本与人口经济",
    note: "严格区分县/区原生统计与所属地级市背景口径，无样本县保持缺失不混填。",
    keys: [
      "housing_price_county",
      "new_housing_price_county",
      "housing_price_city",
      "pop_census7",
      "pop_resident_wan",
      "population",
      "aging_rate_65_county",
      "aging_rate_65_city",
      "urban_rate_county",
      "urban_rate_city",
      "gdp_county",
      "gdp_pc_county",
      "gdp_pc_city",
      "disp_income_urban_county",
      "fiscal_rev_county",
      "hospital_beds_county",
      "ntl_dn_city",
      "chain_stores",
    ],
  },
  {
    title: "灾害安全与工程设防",
    note: "台风与地震为50年100km历史客观暴露记录，不代表未来预测；内陆台风0次为真实物理零值。",
    keys: [
      "seismic_intensity",
      "seismic_pga",
      "typhoon_count_50y",
      "typhoon_max_wind_ms",
      "eq_count_50y",
      "heatwave_days",
      "heavy_rain_days",
      "dry_spell_days",
    ],
  },
  {
    title: "文旅与地方风物",
    note: "仅统计省市县明确归属的名录项目，市直统报不强派至下辖区。",
    keys: [
      "scenic_5a",
      "scenic_4a_plus",
      "scenic_a_count",
      "heritage_count",
      "food_heritage_count",
      "gi_products",
      "traditional_villages",
      "attractions",
    ],
  },
]

function fmtDistWithName(km: number | null | undefined, name: string | null | undefined) {
  if (km == null) return "—"
  const dist = `${km.toFixed(1)} km`
  return name ? `${dist} · ${name}` : dist
}

export default function CountyDetail({ code, onClose }: { code: string | null; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!code) return
    let active = true
    fetchDetail(code)
      .then((d) => {
        if (active) setDetail(d)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [code])

  return (
    <Sheet open={!!code} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto p-6">
        {!detail && (
          <SheetHeader>
            <SheetTitle>县域详情</SheetTitle>
            <SheetDescription>正在读取县域数据与来源</SheetDescription>
          </SheetHeader>
        )}
        {!detail ? (
          error ? (
            <div className="text-destructive mt-10">{error}</div>
          ) : (
            <div className="flex flex-col gap-3 mt-6">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-60 w-full" />
            </div>
          )
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center flex-wrap gap-2">
                {detail.name}
                <Badge variant="outline">{detail.type}</Badge>
                {detail.coord_scope && <Badge variant="secondary">{detail.coord_scope}</Badge>}
                {detail.elevation_m != null && detail.elevation_m >= 2500 && (
                  <Badge variant="destructive">高原 ≥2500m</Badge>
                )}
              </SheetTitle>
              <SheetDescription>
                {detail.province_name} · {detail.city_name} · 区划代码 {detail.code}
                {detail.lat !== null && ` · ${detail.lat.toFixed(3)}°N ${detail.lng!.toFixed(3)}°E`}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 rounded-lg border p-4 bg-muted/30 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-muted-foreground">气候与规模匹配（默认偏好）</div>
                <div
                  className="text-3xl font-bold tabular-nums"
                  style={{ color: scoreColor(detail.lying_index) }}
                >
                  {fmtMetric("lying_index", detail.lying_index)}
                </div>
              </div>
              <div className="text-right text-xs text-muted-foreground leading-5">
                气候: {detail.climate_source || "气象站/再分析"} · {detail.climate_period || "2015–2024"}
                <br />
                驻地海拔: {fmtMetric("elevation_m", detail.elevation_m)} m · PM2.5(CHAP):{" "}
                {fmtMetric("pm25_chap", detail.pm25_chap)} μg/m³
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <div className="text-sm font-medium">四维评分</div>
              {SCORE_KEYS.map((k) => {
                const v = (detail as unknown as Record<string, number | null>)[k]
                return (
                  <div key={k} className="flex items-center gap-2 text-sm">
                    <span className="w-24 text-muted-foreground">{METRICS[k].label}</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${v ?? 0}%`, background: scoreColor(v) }}
                      />
                    </div>
                    <span className="w-10 text-right tabular-nums">{fmtMetric(k, v)}</span>
                  </div>
                )
              })}
            </div>

            {detail.monthly_climate.length > 0 && (
              <div className="mt-5">
                <div className="text-sm font-medium mb-2">月度气候(多年平均)</div>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={detail.monthly_climate}
                      margin={{ top: 5, right: 0, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="month" tickFormatter={(m) => `${m}月`} fontSize={11} />
                      <YAxis yAxisId="temp" fontSize={11} unit="°" />
                      <YAxis yAxisId="precip" orientation="right" fontSize={11} hide />
                      <Tooltip
                        formatter={(value, name) => [`${value}${name === "气温" ? "°C" : "mm"}`, name]}
                        labelFormatter={(m) => `${m}月`}
                      />
                      <Bar
                        yAxisId="precip"
                        dataKey="precip"
                        name="降水"
                        fill="#93c5fd"
                        opacity={0.7}
                        radius={[2, 2, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="temp"
                        dataKey="temp"
                        name="气温"
                        stroke="#ef4444"
                        strokeWidth={2}
                        dot={{ r: 2.5 }}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <Separator className="my-5" />

            {/* 交通与三甲医疗（含最近站点/医院名称） */}
            <section className="flex flex-col gap-2.5">
              <div>
                <h3 className="font-semibold text-sm">交通与三甲医疗可达性</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  12306在营客运/高铁站与核验三甲医院球面直线距离（非驾车路网耗时）。
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">最近高铁/动车站</span>
                  <span className="tabular-nums text-right">
                    {fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">最近客运火车站</span>
                  <span className="tabular-nums text-right">
                    {fmtDistWithName(detail.rail_distance_km, detail.nearest_rail_name)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">最近航班机场</span>
                  <span className="tabular-nums text-right">
                    {fmtDistWithName(detail.airport_distance_km, detail.airport_name)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">本县三甲医院数</span>
                  <span className="tabular-nums text-right">
                    {detail.tertiary_hospitals === null
                      ? "待核验(市辖区)"
                      : `${detail.tertiary_hospitals} 家`}
                  </span>
                </div>
                <div className="flex justify-between gap-2 sm:col-span-2">
                  <span className="text-muted-foreground shrink-0">最近三甲医院</span>
                  <span className="tabular-nums text-right">
                    {fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital)}
                  </span>
                </div>
              </div>
            </section>

            {/* 其余五维结构化面板 */}
            {SECTIONS.map((sec) => (
              <div key={sec.title}>
                <Separator className="my-5" />
                <section className="flex flex-col gap-2.5">
                  <div>
                    <h3 className="font-semibold text-sm">{sec.title}</h3>
                    {sec.note && <p className="text-xs text-muted-foreground mt-0.5">{sec.note}</p>}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                    {sec.title === "地形与海拔" && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">坐标空间口径</span>
                        <span>{detail.coord_scope || "—"}</span>
                      </div>
                    )}
                    {sec.keys.map((k) => {
                      const raw = (detail as unknown as Record<string, number | null | undefined>)[k]
                      return (
                        <div key={k} className="flex justify-between text-sm gap-2">
                          <span className="text-muted-foreground">{METRICS[k]?.label || k}</span>
                          <span className="tabular-nums text-right">
                            {fmtMetric(k, raw)}
                            {raw != null && METRICS[k]?.unit && fmtMetric(k, raw) !== "未收录" && (
                              <span className="text-xs text-muted-foreground ml-0.5">{METRICS[k].unit}</span>
                            )}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </section>
              </div>
            ))}

            <Separator className="my-5" />
            <Evidence detail={detail} />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

const EVIDENCE_LABELS: Record<string, string> = {
  medical_institutions: "医疗卫生机构",
  hospital_beds: "开放病床",
  doctors: "执业（助理）医师",
}

function badgeLabel(metric: string): string {
  if (metric.startsWith("scenic_5a_spot:")) return "5A级景区"
  if (metric.startsWith("food_heritage:")) return "饮食文化非遗"
  if (metric === "gi_products_list") return "地理标志特产"
  if (metric.startsWith("time_honored_brand:")) return "中华老字号"
  if (metric.startsWith("heritage:")) return "国家级非遗"
  if (metric.startsWith("tertiary_hospital:")) return "本县三甲医院"
  return "官方统计"
}

function isCuratedEntry(o: Observation): boolean {
  return (
    o.metric in EVIDENCE_LABELS ||
    o.metric === "gi_products_list" ||
    o.metric.startsWith("scenic_5a_spot:") ||
    o.metric.startsWith("food_heritage:") ||
    o.metric.startsWith("time_honored_brand:") ||
    o.metric.startsWith("heritage:") ||
    o.metric.startsWith("tertiary_hospital:")
  )
}

function renderCard(o: Observation) {
  return (
    <article key={`${o.metric}-${o.source}`} className="rounded-lg bg-muted p-3 flex flex-col gap-1.5">
      <div>
        <Badge variant="secondary">{badgeLabel(o.metric)}</Badge>
      </div>
      <strong className="text-sm">
        {o.text_value || `${EVIDENCE_LABELS[o.metric] || o.metric}：${o.value?.toLocaleString()} ${o.unit}`}
      </strong>
      <p className="text-xs text-muted-foreground">
        {o.period} · {o.method}
      </p>
      <a className="source-link" href={o.source_url} target="_blank" rel="noreferrer">
        {o.source} ↗
      </a>
    </article>
  )
}

function Evidence({ detail }: { detail: Detail }) {
  const curated = detail.observations.filter(isCuratedEntry)
  const preview = curated.slice(0, 8)
  const rest = curated.slice(8)

  return (
    <section className="flex flex-col gap-4">
      <h3 className="font-semibold text-sm">地方名录与官方资料</h3>
      {preview.length ? (
        <>
          <div className="flex flex-col gap-2.5">{preview.map(renderCard)}</div>
          {rest.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                展开其余 {rest.length} 条名录记录
              </summary>
              <div className="flex flex-col gap-2.5 mt-2.5">{rest.map(renderCard)}</div>
            </details>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          该县暂无单独列出的 5A 景区、国家级非遗、地理标志特产或三甲医院条目，不用推测内容填充。
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-sm font-medium">
          查看逐条取数依据（{detail.observations.length} 条）
        </summary>
        <div className="flex flex-col gap-3 mt-3">
          {detail.observations.map((o, idx) => (
            <div key={`${o.metric}-${o.source}-${idx}`} className="text-xs leading-5">
              <strong>
                {METRICS[o.metric]?.label || EVIDENCE_LABELS[o.metric] || o.metric} ·{" "}
                {o.value !== null ? `${o.value} ${o.unit}` : o.text_value || "记录"}
              </strong>
              <p>
                {o.text_value ? `${o.text_value} · ` : ""}
                {o.period} · {o.scope}
              </p>
              <p className="text-muted-foreground">{o.method}</p>
              <a className="source-link" href={o.source_url} target="_blank" rel="noreferrer">
                {o.source} ↗
              </a>
            </div>
          ))}
        </div>
      </details>

      <details>
        <summary className="cursor-pointer text-sm font-medium">指标口径与缺失说明</summary>
        <div className="flex flex-col gap-3 mt-3">
          {detail.source_notes.map((s) => (
            <p key={s.id} className="text-xs leading-5">
              <strong>{s.title}：</strong>
              {s.note}
            </p>
          ))}
        </div>
      </details>
    </section>
  )
}
