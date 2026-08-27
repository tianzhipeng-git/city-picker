import { useEffect, useState } from "react"
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from "@/components/ui/sheet"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ComposedChart, Bar, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from "recharts"
import { fetchDetail, type CountyDetail as Detail } from "@/lib/api"
import { METRICS, fmtMetric, scoreColor } from "@/lib/metrics"

const SCORE_KEYS = ["score_winter", "score_summer", "score_comfort", "score_scale"]
const FACT_KEYS = [
  "temp_annual", "temp_extreme_hot", "temp_extreme_cold", "precip_annual",
  "precip_days", "sunshine_hours", "comfort_days", "hot_days", "cold_days",
  "population", "area_km2", "pop_density",
  "gdp_pc_city", "chain_stores", "hospitals", "rail_stations",
  "nearest_airport_km", "attractions",
]

export default function CountyDetail({
  code, onClose,
}: {
  code: string | null
  onClose: () => void
}) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!code) return
    setDetail(null)
    setError("")
    fetchDetail(code)
      .then(setDetail)
      .catch((e) => setError(String(e)))
  }, [code])

  return (
    <Sheet open={!!code} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        {!detail ? (
          error ? (
            <div className="text-destructive mt-10">{error}</div>
          ) : (
            <div className="space-y-3 mt-6">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-60 w-full" />
            </div>
          )
        ) : (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                {detail.name}
                <Badge variant="outline">{detail.type}</Badge>
              </SheetTitle>
              <SheetDescription>
                {detail.province_name} · {detail.city_name} · 区划代码 {detail.code}
                {detail.lat !== null &&
                  ` · ${detail.lat.toFixed(2)}°N ${detail.lng!.toFixed(2)}°E`}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 rounded-lg border p-4 bg-muted/30 flex items-center justify-between">
              <div>
                <div className="text-xs text-muted-foreground">躺平指数(默认权重)</div>
                <div className="text-3xl font-bold tabular-nums"
                  style={{ color: scoreColor(detail.lying_index) }}>
                  {fmtMetric("lying_index", detail.lying_index)}
                </div>
              </div>
              <div className="text-right text-xs text-muted-foreground leading-5">
                气候: 最近气象观测站 2015–2024 月值多年平均<br />人口/面积: Wikidata 公开数据
              </div>
            </div>

            <div className="mt-4 space-y-2">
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
                    <ComposedChart data={detail.monthly_climate} margin={{ top: 5, right: 0, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="month" tickFormatter={(m) => `${m}月`} fontSize={11} />
                      <YAxis yAxisId="temp" fontSize={11} unit="°" />
                      <YAxis yAxisId="precip" orientation="right" fontSize={11} hide />
                      <Tooltip
                        formatter={(value, name) => [
                          `${value}${name === "气温" ? "°C" : "mm"}`, name,
                        ]}
                        labelFormatter={(m) => `${m}月`}
                      />
                      <Bar yAxisId="precip" dataKey="precip" name="降水"
                        fill="#93c5fd" opacity={0.7} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                      <Line yAxisId="temp" dataKey="temp" name="气温"
                        stroke="#ef4444" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <Separator className="my-4" />

            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              {FACT_KEYS.map((k) => (
                <div key={k} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{METRICS[k].label}</span>
                  <span className="tabular-nums">
                    {fmtMetric(k, (detail as unknown as Record<string, number | null>)[k])}
                    <span className="text-xs text-muted-foreground ml-0.5">{METRICS[k].unit}</span>
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
