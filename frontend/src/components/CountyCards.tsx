import { ArrowUpRight, Plus, Check, Thermometer, TrainFront, Hospital, Mountain, Home } from "lucide-react"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty"
import type { CountyItem } from "@/lib/api"
import { fmtMetric } from "@/lib/metrics"

export default function CountyCards({
  items,
  loading,
  selected,
  onSelect,
  onCompare,
}: {
  items: CountyItem[]
  loading: boolean
  selected: string[]
  onSelect: (code: string) => void
  onCompare: (item: CountyItem) => void
}) {
  if (loading)
    return (
      <div className="city-grid" aria-label="加载县域">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    )
  if (!items.length)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>暂时没有符合条件的县域</EmptyTitle>
          <EmptyDescription>试着放宽温度、海拔、房价或距离条件；缺失数据也会被硬性筛选排除。</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  return (
    <div className="city-grid">
      {items.map((item) => {
        const picked = selected.includes(item.code)
        const housingText =
          item.housing_price_county != null
            ? `${fmtMetric("housing_price_county", item.housing_price_county)} 元/㎡`
            : item.housing_price_city != null
              ? `地市 ${fmtMetric("housing_price_city", item.housing_price_city)}`
              : "—"
        return (
          <Card key={item.code} className="city-card">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <CardDescription>
                    {item.province_name} / {item.city_name}
                  </CardDescription>
                  <CardTitle>
                    <button className="city-name" onClick={() => onSelect(item.code)}>
                      {item.name}
                      <ArrowUpRight size={18} />
                    </button>
                  </CardTitle>
                </div>
                <div className="match-score">
                  <strong>{fmtMetric("weighted_index", item.weighted_index)}</strong>
                  <span>偏好匹配</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="secondary">{item.type}</Badge>
                {item.elevation_m != null && (
                  <Badge variant={item.elevation_m >= 2500 ? "destructive" : "outline"}>
                    海拔 {fmtMetric("elevation_m", item.elevation_m)}m
                  </Badge>
                )}
                {item.pm25_chap != null && (
                  <Badge variant="outline">PM2.5 {fmtMetric("pm25_chap", item.pm25_chap)}</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="weather-pair">
                <div>
                  <span>
                    <Thermometer size={14} />
                    1月均温
                  </span>
                  <strong>
                    {fmtMetric("temp_jan", item.temp_jan)}
                    <small>°C</small>
                  </strong>
                </div>
                <div>
                  <span>7月均温</span>
                  <strong>
                    {fmtMetric("temp_jul", item.temp_jul)}
                    <small>°C</small>
                  </strong>
                </div>
              </div>
              <div className="city-facts">
                <span>
                  舒适 / 桑拿天{" "}
                  <b>
                    {fmtMetric("comfort_days", item.comfort_days)} / {fmtMetric("muggy_days", item.muggy_days)}天
                  </b>
                </span>
                <span>
                  <Home size={13} />
                  二手房 <b>{housingText}</b>
                </span>
                <span>
                  <TrainFront size={13} />
                  高铁站 <b>{fmtMetric("hsr_distance_km", item.hsr_distance_km)} km</b>
                </span>
                <span>
                  <Hospital size={13} />
                  三甲医院 <b>{fmtMetric("tertiary_hospital_km", item.tertiary_hospital_km)} km</b>
                </span>
                <span>
                  七普人口 <b>{fmtMetric("pop_census7", item.pop_census7 ?? item.population)}</b>
                </span>
                <span>
                  <Mountain size={13} />
                  台风 / 抗震{" "}
                  <b>
                    {fmtMetric("typhoon_count_50y", item.typhoon_count_50y)}次 ·{" "}
                    {item.seismic_intensity != null ? `${item.seismic_intensity}度` : "—"}
                  </b>
                </span>
              </div>
            </CardContent>
            <CardFooter className="justify-between gap-2">
              <Button variant="ghost" size="sm" onClick={() => onSelect(item.code)}>
                了解这里 <ArrowUpRight data-icon="inline-end" />
              </Button>
              <Button
                variant={picked ? "secondary" : "outline"}
                size="sm"
                disabled={!picked && selected.length >= 4}
                onClick={() => onCompare(item)}
              >
                {picked ? <Check data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                {picked ? "已选" : "加入对比"}
              </Button>
            </CardFooter>
          </Card>
        )
      })}
    </div>
  )
}
