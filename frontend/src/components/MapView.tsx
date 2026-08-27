import { useEffect, useState } from "react"
import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet"
import "leaflet/dist/leaflet.css"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchPoints, type MapPoint } from "@/lib/api"
import { scoreColor } from "@/lib/metrics"

export default function MapView({ onSelect }: { onSelect: (code: string) => void }) {
  const [points, setPoints] = useState<MapPoint[] | null>(null)

  useEffect(() => {
    fetchPoints().then((d) => setPoints(d.points)).catch(() => setPoints([]))
  }, [])

  if (!points) return <Skeleton className="h-[70vh] w-full" />

  return (
    <div className="rounded-lg overflow-hidden border h-[72vh]">
      <MapContainer
        center={[35.5, 105]}
        zoom={4}
        className="h-full w-full"
        scrollWheelZoom
      >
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
                <div>躺平指数: {p.lying_index ?? "—"}</div>
                <div className="text-gray-500">点击查看详情</div>
              </div>
            </Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  )
}
