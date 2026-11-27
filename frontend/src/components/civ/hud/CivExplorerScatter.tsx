import { useMemo, useState } from "react"
import type { CivCity, CivClusterLegend } from "@/lib/civTypes"
import { CITY_TIER_STYLES } from "@/components/civ/civTheme"
import { EXPLORER_METRICS, TIER_DOT_COLORS } from "./explorerMetrics"

export interface CivExplorerScatterProps {
  rows: { city: CivCity; personaScore: number }[]
  clusters: CivClusterLegend[]
  onFlyToCity: (city: CivCity) => void
}

export default function CivExplorerScatter({
  rows,
  clusters,
  onFlyToCity,
}: CivExplorerScatterProps) {
  const [xMetricId, setXMetricId] = useState("gdpPc")
  const [yMetricId, setYMetricId] = useState("housingPrice")
  const [colorBy, setColorBy] = useState<"tier" | "cluster">("tier")
  const [hoveredCity, setHoveredCity] = useState<{
    city: CivCity
    xVal: number
    yVal: number
    px: number
    py: number
  } | null>(null)

  const clusterColorMap = useMemo(() => {
    const m = new Map<number, string>()
    for (const c of clusters) m.set(c.id, c.color)
    return m
  }, [clusters])

  const xMetric = EXPLORER_METRICS.find((m) => m.id === xMetricId) ?? EXPLORER_METRICS[3]
  const yMetric = EXPLORER_METRICS.find((m) => m.id === yMetricId) ?? EXPLORER_METRICS[4]

  const scatterData = useMemo(() => {
    const pts: { city: CivCity; xVal: number; yVal: number; color: string }[] = []
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity

    for (const { city, personaScore } of rows) {
      const xv = xMetric.get(city, personaScore)
      const yv = yMetric.get(city, personaScore)
      if (xv === null || yv === null || !Number.isFinite(xv) || !Number.isFinite(yv)) continue
      if (xv < minX) minX = xv
      if (xv > maxX) maxX = xv
      if (yv < minY) minY = yv
      if (yv > maxY) maxY = yv
      const color =
        colorBy === "tier"
          ? TIER_DOT_COLORS[city.tier]
          : (city.clusterId !== null ? clusterColorMap.get(city.clusterId) : null) ?? "#c9a45c"
      pts.push({ city, xVal: xv, yVal: yv, color })
    }

    if (!pts.length) return { pts, minX: 0, maxX: 1, minY: 0, maxY: 1, visibleLabels: new Set<string>() }
    const padX = (maxX - minX || 1) * 0.06
    const padY = (maxY - minY || 1) * 0.08
    const clampedMinX = minX >= 0 ? Math.max(0, minX - padX) : minX - padX
    const clampedMinY = minY >= 0 ? Math.max(0, minY - padY) : minY - padY
    const boundMaxX = maxX + padX
    const boundMaxY = maxY + padY

    // Lightweight AABB decluttering for capital labels so dense clusters stay readable
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = []
    const visibleLabels = new Set<string>()
    for (const pt of pts) {
      if (pt.city.tier !== "capital") continue
      const cx = 70 + ((pt.xVal - clampedMinX) / (boundMaxX - clampedMinX || 1)) * 810
      const cy = 390 - ((pt.yVal - clampedMinY) / (boundMaxY - clampedMinY || 1)) * 355
      const labelW = pt.city.name.length * 10 + 4
      const box = { x1: cx + 7, y1: cy - 6, x2: cx + 7 + labelW, y2: cy + 6 }
      if (box.x2 > 878 || box.y1 < 36 || box.y2 > 388) continue
      const overlaps = placedBoxes.some(
        (b) => !(box.x2 + 2 < b.x1 || box.x1 > b.x2 + 2 || box.y2 + 1 < b.y1 || box.y1 > b.y2 + 1),
      )
      if (!overlaps) {
        placedBoxes.push(box)
        visibleLabels.add(pt.city.code)
      }
    }

    return {
      pts,
      minX: clampedMinX,
      maxX: boundMaxX,
      minY: clampedMinY,
      maxY: boundMaxY,
      visibleLabels,
    }
  }, [rows, xMetric, yMetric, colorBy, clusterColorMap])

  return (
    <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1.5 text-[#b5a786]">
          <span>X 轴：</span>
          <select
            value={xMetricId}
            onChange={(e) => setXMetricId(e.target.value)}
            className="h-[26px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6]"
          >
            {EXPLORER_METRICS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-[#b5a786]">
          <span>Y 轴：</span>
          <select
            value={yMetricId}
            onChange={(e) => setYMetricId(e.target.value)}
            className="h-[26px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6]"
          >
            {EXPLORER_METRICS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-1.5 text-[#b5a786]">
          <span>着色：</span>
          <select
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value as "tier" | "cluster")}
            className="h-[26px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6]"
          >
            <option value="tier">城邦等级</option>
            <option value="cluster">生活原型聚类</option>
          </select>
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-2 text-[11px] text-[#b5a786]">
          {colorBy === "tier"
            ? (["capital", "metropolis", "city", "town"] as const).map((t) => (
                <span key={t} className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full" style={{ background: TIER_DOT_COLORS[t] }} />
                  {CITY_TIER_STYLES[t].label}
                </span>
              ))
            : clusters.slice(0, 6).map((cl) => (
                <span key={cl.id} className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full" style={{ background: cl.color }} />
                  {cl.name}
                </span>
              ))}
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden rounded-md border border-[#c9a45c]/25 bg-[#08121d]/90">
        <svg
          viewBox="0 0 920 440"
          className="h-full w-full"
          onMouseLeave={() => setHoveredCity(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const x = 70 + t * 810
            const y = 390 - t * 355
            const xTick = scatterData.minX + t * (scatterData.maxX - scatterData.minX)
            const yTick = scatterData.minY + t * (scatterData.maxY - scatterData.minY)
            return (
              <g key={t}>
                <line x1={x} y1={35} x2={x} y2={390} stroke="rgba(201,164,92,0.14)" strokeDasharray="3 4" />
                <line x1={70} y1={y} x2={880} y2={y} stroke="rgba(201,164,92,0.14)" strokeDasharray="3 4" />
                <text x={x} y={408} textAnchor="middle" fill="#9b8f74" fontSize="10">
                  {xMetric.format(xTick)}
                </text>
                <text x={62} y={y + 3} textAnchor="end" fill="#9b8f74" fontSize="10">
                  {yMetric.format(yTick)}
                </text>
              </g>
            )
          })}

          <text x={475} y={430} textAnchor="middle" fill="#ecd08e" fontSize="11" fontWeight="600">
            {xMetric.label} {xMetric.unit ? `(${xMetric.unit})` : ""}
          </text>
          <text
            x={18}
            y={212}
            textAnchor="middle"
            fill="#ecd08e"
            fontSize="11"
            fontWeight="600"
            transform="rotate(-90 18 212)"
          >
            {yMetric.label} {yMetric.unit ? `(${yMetric.unit})` : ""}
          </text>

          {scatterData.pts.map((pt) => {
            const cx =
              70 + ((pt.xVal - scatterData.minX) / (scatterData.maxX - scatterData.minX || 1)) * 810
            const cy =
              390 - ((pt.yVal - scatterData.minY) / (scatterData.maxY - scatterData.minY || 1)) * 355
            const isHover = hoveredCity?.city.code === pt.city.code
            const r = pt.city.tier === "capital" ? 6 : pt.city.tier === "metropolis" ? 5 : 4
            return (
              <g key={pt.city.code}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHover ? r + 2.5 : r}
                  fill={pt.color}
                  fillOpacity={isHover ? 1 : 0.78}
                  stroke={isHover ? "#fff5d6" : "#0b1420"}
                  strokeWidth={isHover ? 1.8 : 0.9}
                  className="cursor-pointer transition-all"
                  onMouseEnter={() =>
                    setHoveredCity({ city: pt.city, xVal: pt.xVal, yVal: pt.yVal, px: cx, py: cy })
                  }
                  onClick={() => onFlyToCity(pt.city)}
                />
                {scatterData.visibleLabels.has(pt.city.code) && (
                  <text
                    x={cx + 8}
                    y={cy + 3}
                    fill="#dfd3b6"
                    fillOpacity={0.85}
                    fontSize="9.5"
                    pointerEvents="none"
                  >
                    {pt.city.name}
                  </text>
                )}
              </g>
            )
          })}
        </svg>

        {hoveredCity && (
          <div
            className="civ-tooltip pointer-events-none absolute z-20 px-2.5 py-2"
            style={{
              left: `${Math.min(76, Math.max(4, (hoveredCity.px / 920) * 100 + 2))}%`,
              top: `${Math.min(72, Math.max(4, (hoveredCity.py / 440) * 100 - 8))}%`,
            }}
          >
            <div className="font-semibold text-[#faf3df]">
              {hoveredCity.city.name}
              <span className="ml-1 text-[10px] text-[#b5a786]">{hoveredCity.city.province}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#ecd08e]">{hoveredCity.city.epithet}</div>
            <div className="civ-mono mt-1 space-y-0.5 text-[11px] text-[#d9ceb1]">
              <div>
                {xMetric.short}：{xMetric.format(hoveredCity.xVal)}
              </div>
              <div>
                {yMetric.short}：{yMetric.format(hoveredCity.yVal)}
              </div>
            </div>
            <div className="mt-1 text-[10px] text-[#9b8f74]">点击圆点立即飞赴该城</div>
          </div>
        )}
      </div>
    </div>
  )
}
