import { useEffect, useState } from "react"
import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchPoints, type MapPoint } from "@/lib/api"
import { scoreColor } from "@/lib/metrics"

export default function MapView({
  onSelect,
  params,
}: {
  onSelect: (code: string) => void
  params: Record<string, string | number>
}) {
  const [result, setResult] = useState<{ params: typeof params; points: MapPoint[]; error?: string } | null>(
    null,
  )
  const points = result?.params === params ? result.points : null
  const error = result?.params === params ? result.error : ""

  useEffect(() => {
    const controller = new AbortController()
    fetchPoints(params, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setResult({ params, points: d.points })
      })
      .catch((e) => {
        if (e.name !== "AbortError") setResult({ params, points: [], error: String(e) })
      })
    return () => controller.abort()
  }, [params])
  if (error)
    return (
      <Alert variant="destructive">
        <AlertTitle>地图数据加载失败</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )

  if (!points) return <Skeleton className="h-[70vh] w-full" />

  return (
    <section>
      <p className="text-sm text-muted-foreground mb-4">
        当前偏好与筛选下共 {points.length} 个有坐标的县域 · 分数颜色从红（低）到绿（高）· 灰色为缺失 ·
        底图需联网
      </p>
      <div className="rounded-lg overflow-hidden border h-[72vh]">
        <MapContainer center={[35.5, 105]} zoom={4} className="h-full w-full" scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {points.map((p) => (
            <CircleMarker
              key={p.code}
              center={[p.lat, p.lng]}
              radius={5}
              pathOptions={{
                color: scoreColor(p.lying_index),
                fillColor: scoreColor(p.lying_index),
                fillOpacity: 0.75,
                weight: 1,
              }}
              eventHandlers={{ click: () => onSelect(p.code) }}
            >
              <Tooltip direction="top" offset={[0, -4]}>
                <div className="text-xs">
                  <div className="font-semibold">{p.name}</div>
                  <div>当前偏好匹配分: {p.lying_index ?? "—"}</div>
                  <div className="text-muted-foreground">点击查看详情</div>
                </div>
              </Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
    </section>
  )
}
