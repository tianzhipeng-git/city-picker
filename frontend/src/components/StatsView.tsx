import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine,
} from "recharts"
import { fetchDistributions, type Distribution } from "@/lib/api"
import { METRICS } from "@/lib/metrics"

// 统计页展示顺序(挑选最有信息量的指标)
const SHOW_KEYS = [
  "airport_distance_km", "eq_count_50y", "heatwave_days", "heavy_rain_days", "lying_index", "temp_annual", "temp_jan", "temp_jul",
  "comfort_days", "hot_days", "cold_days",
  "precip_annual", "sunshine_hours", "population", "pop_density",
  "score_winter", "score_summer", "score_comfort", "score_scale",
]

export default function StatsView() {
  const [dist, setDist] = useState<Record<string, Distribution> | null>(null)

  const [error,setError] = useState("")
  useEffect(() => {
    fetchDistributions().then(setDist).catch(e => setError(String(e)))
  }, [])

  if (error) return <Alert variant="destructive"><AlertTitle>统计加载失败</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
  if (!dist) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 9 }).map((_, i) => (
          <Skeleton key={i} className="h-56" />
        ))}
      </div>
    )
  }

  const keys = SHOW_KEYS.filter((k) => dist[k])

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {keys.map((k) => {
        const d = dist[k]
        const meta = METRICS[k]
        const data = d.bins.map((b) => ({
          label: b.from,
          count: b.count,
          range: `${b.from} ~ ${b.to}`,
        }))
        return (
          <Card key={k}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-baseline justify-between">
                <span>{meta.label}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  n={d.n.toLocaleString()}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-32">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data} margin={{ top: 4, right: 0, left: -28, bottom: 0 }}>
                    <XAxis
                      dataKey="label" fontSize={10} interval={5}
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
                      x={d.bins.findIndex((b) => b.from <= d.median && d.median < b.to) >= 0
                        ? data[d.bins.findIndex((b) => b.from <= d.median && d.median < b.to)].label
                        : undefined}
                      stroke="#888" strokeDasharray="3 3"
                    />
                    <Bar dataKey="count" fill="var(--primary)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-4 gap-1 mt-2 text-center">
                {[
                  ["均值", d.mean], ["中位数", d.median],
                  ["P25", d.p25], ["P75", d.p75],
                ].map(([label, v]) => (
                  <div key={label as string} className="rounded bg-muted/50 py-1">
                    <div className="text-[10px] text-muted-foreground">{label}</div>
                    <div className="text-xs font-medium tabular-nums">
                      {Number(v).toLocaleString()}{meta.unit}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
