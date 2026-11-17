import { useEffect, useRef, useState } from "react"
import { Sparkles } from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts"
import { fetchDetail, type ClusterSummary, type CountyDetail as Detail, type Observation } from "@/lib/api"
import { CLIMATE_MODES, type ClimateMode, type Weights } from "@/lib/filters"
import { matchScore } from "@/lib/preferences"
import { METRICS, SIX_DIMENSIONS, climateScoreByMode, clusterColor, fmtMetric, scoreColor } from "@/lib/metrics"
import SimilarCounties from "@/components/SimilarCounties"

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
      "pm25_chap", "pm25_annual", "aqi_good_days", "humidity_annual", "humidity_jan", "humidity_jul",
      "muggy_days", "damp_cold_days", "temp_annual", "temp_jan", "temp_jul", "temp_extreme_hot",
      "temp_extreme_cold", "comfort_days", "hot_days", "cold_days", "precip_annual", "precip_days", "sunshine_hours",
    ],
  },
  {
    title: "居住成本与人口经济",
    note: "严格区分县/区原生统计与所属地级市背景口径，无样本县保持缺失不伪造实测值。",
    keys: [
      "housing_price_county", "new_housing_price_county", "housing_price_city", "pop_census7",
      "pop_resident_wan", "population", "aging_rate_65_county", "aging_rate_65_city",
      "urban_rate_county", "urban_rate_city", "gdp_county", "gdp_pc_county", "gdp_pc_city",
      "disp_income_urban_county", "fiscal_rev_county", "hospital_beds_county", "ntl_dn_city",
      "chain_stores", "osm_completeness",
    ],
  },
  {
    title: "灾害安全与工程设防",
    note: "台风与地震为50年100km历史客观暴露记录，不代表未来预测；内陆台风0次为真实物理零值。",
    keys: ["seismic_intensity", "seismic_pga", "typhoon_count_50y", "typhoon_max_wind_ms", "eq_count_50y", "heatwave_days", "heavy_rain_days", "dry_spell_days"],
  },
  {
    title: "文旅与地方风物",
    note: "仅统计省市县明确归属的名录项目，市直统报不强派至下辖区。",
    keys: ["scenic_5a", "scenic_4a_plus", "scenic_a_count", "heritage_count", "food_heritage_count", "gi_products", "traditional_villages", "attractions"],
  },
]

function fmtDistWithName(km: number | null | undefined, name: string | null | undefined) {
  if (km == null) return "—"
  return name ? `${km.toFixed(1)} km · ${name}` : `${km.toFixed(1)} km`
}

export default function CountyDetail({
  code,
  weights,
  climateMode = "all",
  clusters,
  onSelectCounty,
  onClose,
}: {
  code: string | null
  weights?: Weights
  climateMode?: ClimateMode
  clusters?: ClusterSummary[]
  onSelectCounty: (code: string) => void
  onClose: () => void
}) {
  const [state, setState] = useState<{ code: string; detail?: Detail; error?: string } | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const detail = state?.code === code ? (state.detail ?? null) : null
  const error = state?.code === code ? (state.error ?? "") : ""

  useEffect(() => {
    if (!code) return
    contentRef.current?.scrollTo({ top: 0, behavior: "smooth" })
    const controller = new AbortController()
    fetchDetail(code, controller.signal)
      .then((d) => { if (!controller.signal.aborted) setState({ code, detail: d }) })
      .catch((e) => { if (e.name !== "AbortError") setState({ code, error: String(e) }) })
    return () => controller.abort()
  }, [code])

  const modeLabel = CLIMATE_MODES.find((m) => m.value === climateMode)?.label || "全年均衡"
  const currentScore = detail ? (weights ? matchScore(detail, weights, climateMode) : detail.lying_index) : null
  const tags = detail && Array.isArray(detail.insight_tags) ? detail.insight_tags : []
  const accessRows: [string, string, boolean?][] = detail
    ? [
        ["最近高铁/动车站", fmtDistWithName(detail.hsr_distance_km, detail.nearest_hsr_name)],
        ["最近客运火车站", fmtDistWithName(detail.rail_distance_km, detail.nearest_rail_name)],
        ["最近航班机场", fmtDistWithName(detail.airport_distance_km, detail.airport_name)],
        ["本县三甲医院数", detail.tertiary_hospitals === null ? "待核验(市辖区)" : `${detail.tertiary_hospitals} 家`],
        ["最近三甲医院", fmtDistWithName(detail.tertiary_hospital_km, detail.nearest_tertiary_hospital), true],
      ]
    : []

  return (
    <Sheet open={!!code} onOpenChange={(open) => !open && onClose()}>
      <SheetContent ref={contentRef} className="w-full sm:max-w-2xl overflow-y-auto p-6">
        {!detail ? (
          <>
            <SheetHeader>
              <SheetTitle>县域详情</SheetTitle>
              <SheetDescription>正在读取县域六维画像、相似平替与溯源依据</SheetDescription>
            </SheetHeader>
            {error ? (
              <div className="text-destructive mt-10">{error}</div>
            ) : (
              <div className="flex flex-col gap-3 mt-6">
                <Skeleton className="h-8 w-2/3" />
                <Skeleton className="h-44 w-full" />
                <Skeleton className="h-60 w-full" />
              </div>
            )}
          </>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center flex-wrap gap-2">
                <span>{detail.name}</span>
                <Badge variant="outline">{detail.type}</Badge>
                {detail.cluster_name && (
                  <Badge variant="outline" className="gap-1.5 font-normal">
                    <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: clusterColor(detail.cluster_id, clusters) }} />
                    {detail.cluster_name}
                  </Badge>
                )}
                {detail.is_pareto === 1 && (
                  <Badge variant="secondary" className="gap-1 bg-amber-500/15 text-amber-900 border-amber-500/30">
                    <Sparkles size={11} />帕累托前沿
                  </Badge>
                )}
                {detail.elevation_m != null && detail.elevation_m >= 2500 && <Badge variant="destructive">高原 ≥2500m</Badge>}
              </SheetTitle>
              <SheetDescription>
                {detail.province_name} · {detail.city_name} · 区划代码 {detail.code}
                {detail.lat !== null && ` · ${detail.lat.toFixed(3)}°N ${detail.lng!.toFixed(3)}°E`}
                {detail.coord_scope && ` · ${detail.coord_scope}`}
              </SheetDescription>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {tags.map((tag) => (
                    <Badge key={tag} variant="outline" className="border-primary/40 bg-primary/5 text-primary">{tag}</Badge>
                  ))}
                </div>
              )}
            </SheetHeader>

            <div className="mt-4 rounded-lg border p-4 bg-muted/30 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-muted-foreground">当前六维偏好匹配分</div>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold tabular-nums" style={{ color: scoreColor(currentScore) }}>
                    {fmtMetric("weighted_index", currentScore)}
                  </span>
                  <span className="text-xs text-muted-foreground">康养基准 {fmtMetric("lying_index", detail.lying_index)}</span>
                </div>
              </div>
              <div className="text-right text-xs text-muted-foreground leading-5">
                气候: {detail.climate_source || "气象站/再分析"} · {detail.climate_period || "2015–2024"}<br />
                海拔: {fmtMetric("elevation_m", detail.elevation_m)} m · PM2.5: {fmtMetric("pm25_chap", detail.pm25_chap)} μg/m³
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-sm font-medium">六维正交评分</span>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="font-normal">气候口径：{modeLabel}</Badge>
                  {detail.score_climate != null && (
                    <span className="tabular-nums">
                      全年{fmtMetric("score_climate", detail.score_climate)} / 避寒{fmtMetric("score_climate_winter", detail.score_climate_winter)} / 避暑{fmtMetric("score_climate_summer", detail.score_climate_summer)}
                    </span>
                  )}
                </div>
              </div>
              {SIX_DIMENSIONS.map((d) => {
                const v = d.scoreKey === "score_climate" ? climateScoreByMode(detail, climateMode) : (detail[d.scoreKey] as number | null)
                const label = d.scoreKey === "score_climate" ? `气候体感(${modeLabel.slice(0, 2)})` : d.label
                return (
                  <div key={d.scoreKey} className="flex items-center gap-2 text-sm">
                    <span className="w-32 text-muted-foreground shrink-0">{label}</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%`, background: scoreColor(v) }} />
                    </div>
                    <span className="w-10 text-right tabular-nums">{fmtMetric(d.scoreKey, v)}</span>
                  </div>
                )
              })}
            </div>

            <div className="mt-3 rounded-lg border bg-muted/25 p-3 text-xs leading-5 text-muted-foreground flex flex-col gap-1">
              <div className="flex items-center gap-2 text-foreground font-medium">
                <span>居住成本口径说明</span>
                {detail.cost_tier && <Badge variant="outline">{detail.cost_tier}</Badge>}
                <Badge variant="secondary">{detail.cost_is_imputed ? "区域分层回归推算分档" : "县域原生实测样本"}</Badge>
              </div>
              <p>
                {detail.cost_is_imputed
                  ? `该县暂无原生二手房均价挂牌样本（主表字段保持缺失，绝不伪造实测值）；模型综合属地市房价、常住人口、文旅溢价与枢纽邻近度推算属「${detail.cost_tier || "—"}」区间参与性价比评分。`
                  : `县域原生实测二手房均价 ${fmtMetric("housing_price_county", detail.housing_price_county)} 元/㎡（属地市背景 ${fmtMetric("housing_price_city", detail.housing_price_city)} 元/㎡），直接计入居住性价比评分。`}
                {detail.osm_completeness != null && detail.osm_completeness < 0.6
                  ? ` 另：开放地图商业收录完备度约 ${Math.round(detail.osm_completeness * 100)}%，已做防漏采经验贝叶斯平滑。`
                  : ""}
              </p>
            </div>

            {detail.monthly_climate.length > 0 && (
              <div className="mt-5">
                <div className="text-sm font-medium mb-2">月度气候(多年平均)</div>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={detail.monthly_climate} margin={{ top: 5, right: 0, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="month" tickFormatter={(m) => `${m}月`} fontSize={11} />
                      <YAxis yAxisId="temp" fontSize={11} unit="°" />
                      <YAxis yAxisId="precip" orientation="right" fontSize={11} hide />
                      <Tooltip formatter={(value, name) => [`${value}${name === "气温" ? "°C" : "mm"}`, name]} labelFormatter={(m) => `${m}月`} />
                      <Bar yAxisId="precip" dataKey="precip" name="降水" fill="#93c5fd" opacity={0.7} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                      <Line yAxisId="temp" dataKey="temp" name="气温" stroke="#ef4444" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <Separator className="my-5" />
            <SimilarCounties climate={detail.similar_climate ?? []} alt={detail.similar_alt ?? []} onSelect={onSelectCounty} />

            <Separator className="my-5" />
            <section className="flex flex-col gap-2.5">
              <div>
                <h3 className="font-semibold text-sm">交通与三甲医疗可达性</h3>
                <p className="text-xs text-muted-foreground mt-0.5">12306在营客运/高铁站与核验三甲医院球面直线距离（非驾车路网耗时）。</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-sm">
                {accessRows.map(([lbl, val, span2]) => (
                  <div key={lbl} className={`flex justify-between gap-2 ${span2 ? "sm:col-span-2" : ""}`}>
                    <span className="text-muted-foreground shrink-0">{lbl}</span>
                    <span className="tabular-nums text-right">{val}</span>
                  </div>
                ))}
              </div>
            </section>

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

function renderCard(o: Observation) {
  return (
    <article key={`${o.metric}-${o.source}`} className="rounded-lg bg-muted p-3 flex flex-col gap-1.5">
      <div><Badge variant="secondary">{badgeLabel(o.metric)}</Badge></div>
      <strong className="text-sm">
        {o.text_value || `${EVIDENCE_LABELS[o.metric] || o.metric}：${o.value?.toLocaleString()} ${o.unit}`}
      </strong>
      <p className="text-xs text-muted-foreground">{o.period} · {o.method}</p>
      <a className="source-link" href={o.source_url} target="_blank" rel="noreferrer">{o.source} ↗</a>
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
              <summary className="cursor-pointer text-sm font-medium">展开其余 {rest.length} 条名录记录</summary>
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
        <summary className="cursor-pointer text-sm font-medium">查看逐条取数依据（{detail.observations.length} 条）</summary>
        <div className="flex flex-col gap-3 mt-3">
          {detail.observations.map((o, idx) => (
            <div key={`${o.metric}-${o.source}-${idx}`} className="text-xs leading-5">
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
        <div className="flex flex-col gap-3 mt-3">
          {detail.source_notes.map((s) => (
            <p key={s.id} className="text-xs leading-5"><strong>{s.title}：</strong>{s.note}</p>
          ))}
        </div>
      </details>
    </section>
  )
}
