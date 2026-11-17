import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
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
  "tertiary_hospital_km",
  "airport_distance_km",
  "typhoon_count_50y",
  "eq_count_50y",
]

export default function StatsView({
  onSelectCounty,
  onFilterCluster,
}: {
  onSelectCounty: (code: string) => void
  onFilterCluster?: (clusterId: number) => void
}) {
  const [mode, setMode] = useState<"clusters" | "distributions">("clusters")
  const [dist, setDist] = useState<Record<string, Distribution> | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (mode !== "distributions" || dist) return
    fetchDistributions()
      .then(setDist)
      .catch((e) => setError(String(e)))
  }, [mode, dist])

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">DATA MINING & DISTRIBUTIONS</p>
          <h2 className="section-title">生活方式原型与全国分布</h2>
          <p className="text-sm text-muted-foreground mt-1">
            探索 7 大客观聚类生活原型空间，或检视六维评分与核心物理指标的全国分位数分布。
          </p>
        </div>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(v) => {
            if (v === "clusters" || v === "distributions") setMode(v)
          }}
          className="border rounded-lg p-1 bg-card"
        >
          <ToggleGroupItem value="clusters" className="px-3 text-xs h-8">
            7大生活方式原型探索
          </ToggleGroupItem>
          <ToggleGroupItem value="distributions" className="px-3 text-xs h-8">
            单指标分布直方图
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {mode === "clusters" ? (
        <ClusterExplorer onSelectCounty={onSelectCounty} onFilterCluster={onFilterCluster} />
      ) : error ? (
        <Alert variant="destructive">
          <AlertTitle>统计加载失败</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : !dist ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-56" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {SHOW_KEYS.filter((k) => dist[k] && METRICS[k]).map((k) => {
            const d = dist[k]
            const meta = METRICS[k]
            const data = d.bins.map((b) => ({
              label: b.from,
              count: b.count,
              range: `${b.from} ~ ${b.to}`,
            }))
            const medianIdx = d.bins.findIndex((b) => b.from <= d.median && d.median < b.to)
            return (
              <Card key={k}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-baseline justify-between">
                    <span>{meta.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">n={d.n.toLocaleString()}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="h-32">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data} margin={{ top: 4, right: 0, left: -28, bottom: 0 }}>
                        <XAxis
                          dataKey="label"
                          fontSize={10}
                          interval={5}
                          tickFormatter={(v) => Number(v).toLocaleString()}
                        />
                        <YAxis fontSize={10} />
                        <Tooltip
                          formatter={(value, _name, item) => [
                            `${value} 个县`,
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
                  <div className="grid grid-cols-4 gap-1 mt-2 text-center">
                    {[
                      ["均值", d.mean],
                      ["中位数", d.median],
                      ["P25", d.p25],
                      ["P75", d.p75],
                    ].map(([label, v]) => (
                      <div key={label as string} className="rounded bg-muted/50 py-1">
                        <div className="text-[10px] text-muted-foreground">{label}</div>
                        <div className="text-xs font-medium tabular-nums">
                          {Number(v).toLocaleString()}
                          {meta.unit}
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
