import { useEffect, useMemo, useRef, useState } from "react"
import L from "leaflet"
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { MapPin, RotateCcw, ArrowUpRight, AlertTriangle } from "lucide-react"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchPoints, type MapPoint } from "@/lib/api"
import { fmtMetric, scoreColor } from "@/lib/metrics"

export interface MapFocusPoint {
  code: string
  name: string
  lat: number
  lng: number
  seq: number
}

const DEFAULT_CENTER: [number, number] = [35.5, 105]
const DEFAULT_ZOOM = 4
const CHINA_BOUNDS: L.LatLngBoundsExpression = [
  [3, 65],
  [58, 145],
]
const LIST_ONLY_KEYS = new Set(["page", "page_size", "sort", "order"])

function buildTooltipNode(p: MapPoint): HTMLElement {
  const wrap = document.createElement("div")
  wrap.className = "text-xs"
  const title = document.createElement("div")
  title.className = "font-semibold"
  title.textContent = p.name
  const score = document.createElement("div")
  score.textContent = `当前偏好匹配分: ${fmtMetric("lying_index", p.lying_index)}`
  const hint = document.createElement("div")
  hint.className = "text-muted-foreground"
  hint.textContent = "点击查看详情"
  wrap.append(title, score, hint)
  return wrap
}

function MapViewportController({
  focusPoint,
  resetSeq,
}: {
  focusPoint?: MapFocusPoint | null
  resetSeq: number
}) {
  const map = useMap()

  useEffect(() => {
    const container = map.getContainer()
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(container)
    return () => ro.disconnect()
  }, [map])

  useEffect(() => {
    if (!focusPoint || !Number.isFinite(focusPoint.lat) || !Number.isFinite(focusPoint.lng)) return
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

function PointsCanvasLayer({
  points,
  onSelect,
}: {
  points: MapPoint[]
  onSelect: (code: string) => void
}) {
  const map = useMap()
  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    const group = L.layerGroup()
    const sharedTooltip = L.tooltip({ direction: "top", offset: [0, -6] })

    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue
      const color = scoreColor(p.lying_index)
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: 5,
        color,
        fillColor: color,
        fillOpacity: 0.78,
        weight: 1,
      })
      marker.on("mouseover", () => {
        sharedTooltip.setContent(buildTooltipNode(p)).setLatLng([p.lat, p.lng]).openOn(map)
      })
      marker.on("mouseout", () => {
        map.closeTooltip(sharedTooltip)
      })
      marker.on("click", () => {
        map.closeTooltip(sharedTooltip)
        onSelectRef.current(p.code)
      })
      group.addLayer(marker)
    }

    group.addTo(map)
    return () => {
      map.closeTooltip(sharedTooltip)
      group.remove()
    }
  }, [map, points])

  return null
}

export function MapView({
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
  const mapQueryKey = useMemo(() => {
    const entries = Object.entries(params)
      .filter(([k, v]) => !LIST_ONLY_KEYS.has(k) && v !== undefined && v !== "")
      .sort(([a], [b]) => a.localeCompare(b))
    return JSON.stringify(entries)
  }, [params])

  const mapParams = useMemo<Record<string, string | number>>(() => {
    const entries: [string, string | number][] = JSON.parse(mapQueryKey)
    return Object.fromEntries(entries)
  }, [mapQueryKey])

  const [state, setState] = useState<{
    key: string
    points: MapPoint[] | null
    error?: string
  }>({ key: "", points: null })
  const [retry, setRetry] = useState(0)
  const [resetSeq, setResetSeq] = useState(0)
  const [tileError, setTileError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchPoints(mapParams, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setState({ key: mapQueryKey, points: Array.isArray(d.points) ? d.points : [] })
        }
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setState((prev) => ({ key: mapQueryKey, points: prev.points, error: String(e) }))
        }
      })
    return () => controller.abort()
  }, [mapParams, mapQueryKey, retry])

  const refreshing = state.key !== mapQueryKey

  if (state.error && !state.points) {
    return (
      <Alert variant="destructive">
        <AlertTitle>地图数据加载失败</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center gap-3">
          <span>{state.error}</span>
          <Button variant="outline" size="sm" onClick={() => setRetry((v) => v + 1)}>
            重新加载
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (!state.points) return <Skeleton className="h-[62vh] sm:h-[70vh] min-h-[360px] w-full rounded-lg" />

  const points = state.points
  const hasFocus = Boolean(focusPoint && Number.isFinite(focusPoint.lat) && Number.isFinite(focusPoint.lng))
  const initialCenter: [number, number] = hasFocus ? [focusPoint!.lat, focusPoint!.lng] : DEFAULT_CENTER
  const initialZoom = hasFocus ? 9 : DEFAULT_ZOOM

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
          当前偏好与筛选下共 <strong className="text-foreground font-medium tabular-nums">{points.length.toLocaleString()}</strong> 个有坐标的县域
          {refreshing ? "（更新中…）" : ""} · 分数颜色从红（低）到绿（高）· 灰色为缺失
        </p>
        {hasFocus && focusPoint && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs max-w-full">
            <span className="inline-flex items-center gap-1.5 font-medium text-primary min-w-0 break-words">
              <MapPin size={14} className="shrink-0" aria-hidden="true" />
              <span>
                已定位：{focusPoint.name}（{focusPoint.lat.toFixed(3)}°N, {focusPoint.lng.toFixed(3)}°E）
              </span>
            </span>
            <Button size="xs" variant="outline" onClick={() => onSelect(focusPoint.code)}>
              查看详情 <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setResetSeq((v) => v + 1)
                onClearFocus?.()
              }}
            >
              <RotateCcw data-icon="inline-start" aria-hidden="true" />
              重置全国视野
            </Button>
          </div>
        )}
      </div>

      {tileError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-950"
        >
          <AlertTriangle size={14} className="shrink-0 text-amber-700" aria-hidden="true" />
          <span>在线底图瓦片加载受限，县域圆点坐标、悬停评分与点击查看详情仍可正常使用。</span>
        </div>
      )}

      <div className="relative rounded-lg overflow-hidden border h-[62vh] sm:h-[72vh] min-h-[360px] bg-muted/40">
        <MapContainer
          preferCanvas
          center={initialCenter}
          zoom={initialZoom}
          minZoom={3}
          maxZoom={15}
          maxBounds={CHINA_BOUNDS}
          maxBoundsViscosity={0.75}
          className="h-full w-full bg-muted/40"
          scrollWheelZoom
        >
          <MapViewportController focusPoint={focusPoint} resetSeq={resetSeq} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            eventHandlers={{
              tileerror: () => setTileError(true),
              tileload: () => setTileError(false),
            }}
          />
          <PointsCanvasLayer points={points} onSelect={onSelect} />
          {hasFocus && focusPoint && (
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

        {points.length === 0 && !refreshing && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="rounded-xl border bg-popover/95 px-4 py-3 text-center text-xs sm:text-sm shadow-sm">
              <p className="font-medium text-foreground">当前筛选条件下暂无符合条件的县域</p>
              <p className="text-muted-foreground mt-1">可返回「探索小城」放宽温度、海拔、距离或生活原型条件</p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

export default MapView
