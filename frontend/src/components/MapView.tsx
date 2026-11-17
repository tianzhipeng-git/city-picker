import { useEffect, useState } from "react"
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { MapPin, RotateCcw, ArrowUpRight } from "lucide-react"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchPoints, type MapPoint } from "@/lib/api"
import { scoreColor } from "@/lib/metrics"

export interface MapFocusPoint {
  code: string
  name: string
  lat: number
  lng: number
  seq: number
}

const DEFAULT_CENTER: [number, number] = [35.5, 105]
const DEFAULT_ZOOM = 4

function MapFlyController({
  focusPoint,
  resetSeq,
}: {
  focusPoint?: MapFocusPoint | null
  resetSeq: number
}) {
  const map = useMap()

  useEffect(() => {
    if (!focusPoint) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const frame = requestAnimationFrame(() => {
      map.invalidateSize()
      if (reduced) {
        map.setView([focusPoint.lat, focusPoint.lng], 9, { animate: false })
      } else {
        map.flyTo([focusPoint.lat, focusPoint.lng], 9, { duration: 1.0 })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [map, focusPoint])

  useEffect(() => {
    if (!resetSeq) return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: false })
    } else {
      map.flyTo(DEFAULT_CENTER, DEFAULT_ZOOM, { duration: 0.8 })
    }
  }, [map, resetSeq])

  return null
}

export default function MapView({
  onSelect,
  params,
  focusPoint,
  onClearFocus,
}: {
  onSelect: (code: string) => void
  params: Record<string, string | number>
  focusPoint?: MapFocusPoint | null
  onClearFocus?: () => void
}) {
  const [result, setResult] = useState<{ params: typeof params; points: MapPoint[]; error?: string } | null>(
    null,
  )
  const [resetSeq, setResetSeq] = useState(0)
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

  const initialCenter: [number, number] = focusPoint ? [focusPoint.lat, focusPoint.lng] : DEFAULT_CENTER
  const initialZoom = focusPoint ? 9 : DEFAULT_ZOOM

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          当前偏好与筛选下共 {points.length} 个有坐标的县域 · 分数颜色从红（低）到绿（高）· 灰色为缺失 ·
          底图需联网
        </p>
        {focusPoint && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-primary">
              <MapPin size={14} />
              已定位：{focusPoint.name}（{focusPoint.lat.toFixed(3)}°N, {focusPoint.lng.toFixed(3)}°E）
            </span>
            <Button size="xs" variant="outline" onClick={() => onSelect(focusPoint.code)}>
              查看详情 <ArrowUpRight data-icon="inline-end" />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setResetSeq((v) => v + 1)
                onClearFocus?.()
              }}
            >
              <RotateCcw data-icon="inline-start" />
              重置全国视野
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-lg overflow-hidden border h-[72vh]">
        <MapContainer center={initialCenter} zoom={initialZoom} className="h-full w-full" scrollWheelZoom>
          <MapFlyController focusPoint={focusPoint} resetSeq={resetSeq} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {points.map((p) => {
            const isFocused = focusPoint?.code === p.code
            return (
              <CircleMarker
                key={p.code}
                center={[p.lat, p.lng]}
                radius={isFocused ? 8 : 5}
                pathOptions={{
                  color: isFocused ? "#1f2937" : scoreColor(p.lying_index),
                  fillColor: scoreColor(p.lying_index),
                  fillOpacity: isFocused ? 0.95 : 0.75,
                  weight: isFocused ? 2.5 : 1,
                }}
                eventHandlers={{ click: () => onSelect(p.code) }}
              >
                <Tooltip direction="top" offset={[0, -6]}>
                  <div className="text-xs">
                    <div className="font-semibold">{p.name}</div>
                    <div>当前偏好匹配分: {p.lying_index ?? "—"}</div>
                    <div className="text-muted-foreground">点击查看详情</div>
                  </div>
                </Tooltip>
              </CircleMarker>
            )
          })}
          {focusPoint && (
            <>
              <CircleMarker
                center={[focusPoint.lat, focusPoint.lng]}
                radius={18}
                interactive={false}
                pathOptions={{
                  color: "#24644f",
                  fillColor: "#24644f",
                  fillOpacity: 0.14,
                  weight: 2,
                  dashArray: "4 4",
                }}
              />
              <CircleMarker
                center={[focusPoint.lat, focusPoint.lng]}
                radius={7}
                pathOptions={{
                  color: "#ffffff",
                  fillColor: "#24644f",
                  fillOpacity: 1,
                  weight: 2.5,
                }}
                eventHandlers={{ click: () => onSelect(focusPoint.code) }}
              >
                <Tooltip direction="top" offset={[0, -10]} permanent>
                  <span className="text-xs font-semibold text-primary">📍 {focusPoint.name}</span>
                </Tooltip>
              </CircleMarker>
            </>
          )}
        </MapContainer>
      </div>
    </section>
  )
}
