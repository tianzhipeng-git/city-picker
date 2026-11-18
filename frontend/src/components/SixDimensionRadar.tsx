import { useState } from "react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ClimateMode } from "@/lib/filters"
import { SIX_DIMENSIONS, climateScoreByMode, fmtMetric, scoreColor } from "@/lib/metrics"

export interface SixDimensionScores {
  score_climate: number | null
  score_climate_winter?: number | null
  score_climate_summer?: number | null
  score_medical: number | null
  score_transport: number | null
  score_cost: number | null
  score_livability: number | null
  score_safety: number | null
}

const VIEW_W = 340
const VIEW_H = 276
const CX = 170
const CY = 138
const RADIUS = 82
const GRID_LEVELS = [25, 50, 75, 100] as const

const SHORT_AXIS_LABELS: Record<(typeof SIX_DIMENSIONS)[number]["scoreKey"], string> = {
  score_climate: "气候体感",
  score_medical: "医疗安全感",
  score_transport: "交通连接度",
  score_cost: "居住性价比",
  score_livability: "生活风物",
  score_safety: "灾害低暴露",
}

// [tx, labelY, scoreY, textAnchor, boxX, boxY, boxW, boxH, tooltipSide]
const LABEL_SLOTS: readonly [number, number, number, "start" | "middle" | "end", number, number, number, number, "top" | "bottom"][] = [
  [170, 21, 39, "middle", 116, 5, 108, 41, "top"],
  [251, 92, 109, "start", 245, 76, 78, 40, "top"],
  [251, 175, 192, "start", 245, 159, 78, 40, "bottom"],
  [170, 243, 260, "middle", 122, 227, 96, 40, "bottom"],
  [89, 175, 192, "end", 17, 159, 78, 40, "bottom"],
  [89, 92, 109, "end", 17, 76, 78, 40, "top"],
]

function polarPoint(index: number, ratio: number): [number, number] {
  const angle = -Math.PI / 2 + (index * Math.PI) / 3
  return [CX + RADIUS * ratio * Math.cos(angle), CY + RADIUS * ratio * Math.sin(angle)]
}

const fmtPt = ([x, y]: [number, number]) => `${x.toFixed(2)},${y.toFixed(2)}`
const hexagonPoints = (ratio: number) => SIX_DIMENSIONS.map((_, i) => fmtPt(polarPoint(i, ratio))).join(" ")

export function SixDimensionRadar({
  detail,
  climateMode = "all",
  modeLabel = "全年均衡",
}: {
  detail: SixDimensionScores
  climateMode?: ClimateMode
  modeLabel?: string
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null)
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null)
  const climateTag = climateMode === "winter" ? "避寒" : climateMode === "summer" ? "避暑" : "全年"

  const items = SIX_DIMENSIONS.map((dim, idx) => {
    const raw = dim.scoreKey === "score_climate" ? climateScoreByMode(detail, climateMode) : detail[dim.scoreKey]
    const hasValue = typeof raw === "number" && Number.isFinite(raw)
    const val = hasValue ? raw : null
    const ratio = val != null ? Math.max(0, Math.min(100, val)) / 100 : 0
    return {
      scoreKey: dim.scoreKey,
      hint: dim.hint,
      shortLabel: dim.scoreKey === "score_climate" ? `气候体感(${climateTag})` : SHORT_AXIS_LABELS[dim.scoreKey],
      fullLabel: dim.scoreKey === "score_climate" ? `${dim.label}（${modeLabel}）` : dim.label,
      hasValue,
      scoreText: fmtMetric(dim.scoreKey, val),
      color: scoreColor(val),
      vertex: polarPoint(idx, ratio),
      outerTip: polarPoint(idx, 1),
      slot: LABEL_SLOTS[idx],
    }
  })

  const polygonPoints = items.map((it) => fmtPt(it.vertex)).join(" ")
  const hasAnyScore = items.some((it) => it.hasValue)

  const renderTip = (it: (typeof items)[number]) => (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3 font-medium">
        <span>{it.fullLabel}</span>
        <span className="tabular-nums">{it.hasValue ? `${it.scoreText} 分` : "—"}</span>
      </div>
      <p className="opacity-90">{it.hint}</p>
    </div>
  )

  return (
    <div className="flex flex-col items-center gap-1.5">
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={`六维正交生活能力雷达图（气候口径：${modeLabel}）`}
        className="w-full h-auto max-w-[380px] select-none overflow-visible"
      >
        <polygon points={hexagonPoints(1)} fill="var(--muted)" fillOpacity="0.38" />

        {GRID_LEVELS.map((level) => {
          const isRef = level === 50
          return (
            <polygon
              key={level}
              points={hexagonPoints(level / 100)}
              fill="none"
              stroke={isRef ? "var(--ring)" : "var(--border)"}
              strokeOpacity={isRef ? 0.65 : 0.9}
              strokeWidth={isRef ? 1.15 : 1}
              strokeDasharray={isRef ? "3.5 3" : undefined}
            />
          )
        })}

        {items.map((it, idx) => (
          <line
            key={it.scoreKey}
            x1={CX}
            y1={CY}
            x2={it.outerTip[0].toFixed(2)}
            y2={it.outerTip[1].toFixed(2)}
            stroke={activeIdx === idx ? "#24644f" : "var(--border)"}
            strokeOpacity={activeIdx === idx ? 0.65 : 0.9}
            strokeWidth={activeIdx === idx ? 1.35 : 1}
          />
        ))}

        <text
          x={CX + 4}
          y={(CY - RADIUS * 0.5 + 9).toFixed(2)}
          fontSize="8.5"
          fill="var(--muted-foreground)"
          opacity="0.8"
          pointerEvents="none"
          aria-hidden="true"
        >
          50
        </text>

        {hasAnyScore && (
          <polygon
            points={polygonPoints}
            fill="#24644f"
            fillOpacity="0.18"
            stroke="#24644f"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}

        {items.map((it, idx) => {
          const [vx, vy] = [it.vertex[0].toFixed(2), it.vertex[1].toFixed(2)]
          if (!it.hasValue) {
            return (
              <circle
                key={it.scoreKey}
                cx={vx}
                cy={vy}
                r="3.4"
                fill="var(--card)"
                stroke="#9ca3af"
                strokeWidth="1.4"
                strokeDasharray="2 1.5"
                pointerEvents="none"
              />
            )
          }
          return (
            <Tooltip key={it.scoreKey}>
              <TooltipTrigger asChild>
                <g
                  className="cursor-help"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx((c) => (c === idx ? null : c))}
                >
                  <circle cx={vx} cy={vy} r="10" fill="transparent" />
                  <circle cx={vx} cy={vy} r={activeIdx === idx ? "5.3" : "4.2"} fill={it.color} stroke="var(--card)" strokeWidth="1.75" />
                </g>
              </TooltipTrigger>
              <TooltipContent side={it.slot[8]} className="max-w-xs leading-5">
                {renderTip(it)}
              </TooltipContent>
            </Tooltip>
          )
        })}

        {items.map((it, idx) => {
          const [tx, labelY, scoreY, anchor, bx, by, bw, bh, side] = it.slot
          const isActive = activeIdx === idx
          return (
            <Tooltip key={it.scoreKey}>
              <TooltipTrigger asChild>
                <g
                  tabIndex={0}
                  role="group"
                  aria-label={`${it.fullLabel}：${it.hasValue ? `${it.scoreText}分` : "暂无数据"}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseLeave={() => setActiveIdx((c) => (c === idx ? null : c))}
                  onFocus={() => { setActiveIdx(idx); setFocusedIdx(idx) }}
                  onBlur={() => { setActiveIdx((c) => (c === idx ? null : c)); setFocusedIdx((c) => (c === idx ? null : c)) }}
                  className="cursor-help outline-none"
                >
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx="6"
                    fill={isActive ? "var(--secondary)" : "transparent"}
                    fillOpacity={isActive ? "0.75" : "0"}
                    stroke={focusedIdx === idx ? "var(--ring)" : "transparent"}
                    strokeWidth="1.5"
                  />
                  <text x={tx} y={labelY} textAnchor={anchor} fontSize="12" fontWeight={isActive ? "600" : "500"} fill={isActive ? "var(--primary)" : "var(--muted-foreground)"}>
                    {it.shortLabel}
                  </text>
                  <text x={tx} y={scoreY} textAnchor={anchor} fontSize="13.5" fontWeight="600" className="tabular-nums" fill={it.hasValue ? "var(--foreground)" : "var(--muted-foreground)"}>
                    {it.scoreText}
                  </text>
                </g>
              </TooltipTrigger>
              <TooltipContent side={side} className="max-w-xs leading-5">
                {renderTip(it)}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </svg>

      <div className="flex items-center justify-center flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3.5 border-t border-dashed border-muted-foreground/75" aria-hidden="true" />
          50分参考环
        </span>
        <span>悬停或聚焦维度查看指标构成</span>
      </div>

      <ul className="sr-only">
        {items.map((it) => (
          <li key={it.scoreKey}>
            {it.fullLabel}：{it.hasValue ? `${it.scoreText} 分` : "暂无数据"}（{it.hint}）
          </li>
        ))}
      </ul>
    </div>
  )
}

export default SixDimensionRadar
