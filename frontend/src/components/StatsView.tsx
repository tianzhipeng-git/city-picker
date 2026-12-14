import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts"
import { fetchDistributions, type Distribution } from "@/lib/api"
import { METRICS } from "@/lib/metrics"
import ClusterExplorer from "@/components/ClusterExplorer"

const SHOW_KEYS = [
  "lying_index",
  "score_climate",
  "score_medical",
  "score_transport",
  "score_cost",
  "score_livability",
  "score_safety",
  "elevation_m",
  "pm25_chap",
  "temp_jan",
  "temp_jul",
  "comfort_days",
  "muggy_days",
  "housing_price_county",
  "hsr_distance_km",
  "hsr_drive_min",
  "hsr_daily_trains",
  "tertiary_hospital_km",
  "airport_distance_km",
  "airport_drive_min",
  "highway_distance_km",
  "typhoon_count_50y",
  "eq_count_50y",
]

function fmtStatValue(v: unknown, unit: string): string {
  const n = typeof v === "number" ? v : Number(v)
  if (v == null || !Number.isFinite(n)) return "—"
  const formatted = n.toLocaleString("zh-CN", { maximumFractionDigits: 1 })
  return unit ? `${formatted}${unit}` : formatted
}

export function StatsView({
  onSelectCounty,
  onFilterCluster,
}: {
  onSelectCounty: (code: string) => void
  onFilterCluster?: (clusterId: number) => void
}) {
  const [mode, setMode] = useState<"clusters" | "distributions">("clusters")
  const [dist, setDist] = useState<Record<string, Distribution> | null>(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (mode !== "distributions" || dist) return
    const controller = new AbortController()
    fetchDistributions(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDist(res)
          setError("")
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && (e as Error)?.name !== "AbortError") setError(String(e))
      })
    return () => controller.abort()
  }, [mode, dist, retry])

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">DATA MINING & DISTRIBUTIONS</p>
          <h2 className="section-title">生活方式原型与全国分布</h2>
          <p className="text-sm text-muted-foreground mt-1">
            探索 7 大客观聚类生活原型空间，或检视六维评分与核心物理指标的全国分位数分布。
          </p>
        </div>
        <ToggleGroup
          type="single"
          aria-label="统计视图模式切换"
          value={mode}
          onValueChange={(v) => {
            if (v === "clusters" || v === "distributions") setMode(v)
          }}
          className="border rounded-lg p-1 bg-card w-full sm:w-auto"
        >
          <ToggleGroupItem value="clusters" className="flex-1 sm:flex-initial px-2.5 sm:px-3 text-xs h-8 min-w-0 truncate">
            7大生活方式原型探索
          </ToggleGroupItem>
          <ToggleGroupItem value="distributions" className="flex-1 sm:flex-initial px-2.5 sm:px-3 text-xs h-8 min-w-0 truncate">
            单指标分布直方图
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {mode === "clusters" ? (
        <ClusterExplorer onSelectCounty={onSelectCounty} onFilterCluster={onFilterCluster} />
      ) : error ? (
        <Alert variant="destructive">
          <AlertTitle>统计加载失败</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError("")
                setRetry((v) => v + 1)
              }}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      ) : !dist ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" role="status" aria-busy="true" aria-label="正在加载分布直方图">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {SHOW_KEYS.filter((k) => dist[k] && METRICS[k]).map((k) => {
            const d = dist[k]
            const meta = METRICS[k]
            const bins = Array.isArray(d.bins) ? d.bins : []
            const data = bins.map((b) => ({
              label: b.from,
              count: b.count,
              range: `${b.from} ~ ${b.to}`,
            }))
            const medianIdx = bins.findIndex(
              (b, idx) =>
                b.from <= d.median && (d.median < b.to || (idx === bins.length - 1 && d.median <= b.to)),
            )
            return (
              <Card key={k} className="min-w-0">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-baseline justify-between gap-2">
                    <span className="truncate">{meta.label}</span>
                    <span className="text-xs font-normal text-muted-foreground tabular-nums shrink-0">
                      n={Number.isFinite(d.n) ? d.n.toLocaleString("zh-CN") : "—"}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="min-w-0">
                  {data.length > 0 && d.n > 0 ? (
                    <div className="h-32 w-full min-w-0">
                      <ResponsiveContainer width="100%" height={128} minWidth={1} debounce={50}>
                        <BarChart data={data} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                          <XAxis
                            dataKey="label"
                            fontSize={10}
                            interval={5}
                            tickFormatter={(v) =>
                              v != null && Number.isFinite(Number(v))
                                ? Number(v).toLocaleString("zh-CN", { maximumFractionDigits: 1 })
                                : ""
                            }
                          />
                          <YAxis fontSize={10} width={44} />
                          <Tooltip
                            formatter={(value, _name, item) => [
                              value != null && Number.isFinite(Number(value))
                                ? `${Number(value).toLocaleString("zh-CN")} 个县`
                                : "—",
                              `${meta.label} ${(item?.payload as { range?: string })?.range ?? ""}${meta.unit}`,
                            ]}
                          />
                          <ReferenceLine
                            x={medianIdx >= 0 ? data[medianIdx].label : undefined}
                            stroke="#888"
                            strokeDasharray="3 3"
                          />
                          <Bar dataKey="count" fill="var(--primary)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="h-32 flex items-center justify-center rounded-lg bg-muted/35 text-xs text-muted-foreground">
                      暂无有效分布样本
                    </p>
                  )}
                  <div className="grid grid-cols-4 gap-1 mt-2 text-center">
                    {(
                      [
                        ["均值", d.mean],
                        ["中位数", d.median],
                        ["P25", d.p25],
                        ["P75", d.p75],
                      ] as const
                    ).map(([label, v]) => (
                      <div key={label} className="rounded bg-muted/50 py-1 px-0.5 min-w-0">
                        <div className="text-[10px] text-muted-foreground">{label}</div>
                        <div className="text-[11px] sm:text-xs font-medium tabular-nums truncate">
                          {fmtStatValue(v, meta.unit)}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </section>
  )
}

export default StatsView
