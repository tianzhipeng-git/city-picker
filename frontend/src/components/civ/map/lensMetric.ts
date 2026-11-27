import { getPersonaPreset, getTileLensValue } from "@/lib/civData"
import type {
  CivLensId,
  CivLensScale,
  CivNumericLensId,
  CivPersonaId,
  CivTile,
} from "@/lib/civTypes"
import {
  interpolateLensColor,
  LENS_CONFIGS,
  TERRAIN_PALETTES,
} from "@/components/civ/civTheme"

export interface TileLensEvaluation {
  /** Normalized 0..1 intensity along the lens color ramp (null for water/terrain/missing) */
  normalized: number | null
  /** Underlying numeric value used for display */
  rawValue: number | null
  /** Resolved choropleth hex fill color (null when terrain lens or water/missing) */
  color: string | null
  /** Concise formatted Chinese value string for hover tooltip & legends */
  formatted: string
  /** Short Chinese metric title (adapts when livability lens follows persona) */
  metricLabel: string
}

const LOG_SCALED_LENSES = new Set<CivNumericLensId>(["gold", "housing", "population"])

/** Compute persona-adapted 0..100 livability score for a land tile (mirrors civData.ts) */
export function computeTilePersonaScore(
  tile: CivTile,
  personaId: CivPersonaId,
): number | null {
  const m = tile.metrics
  if (!tile.isLand || !m) return null
  if (personaId === "balanced") return m.lyingIndex

  const preset = getPersonaPreset(personaId)
  const w = preset.scoreWeights
  const pairs: readonly [number, number | null][] = [
    [w.climate, m.scoreClimate],
    [w.medical, m.scoreMedical],
    [w.transport, m.scoreTransport],
    [w.cost, m.scoreCost],
    [w.livability, m.scoreLivability],
    [w.safety, m.scoreSafety],
  ]

  let num = 0
  let den = 0
  for (const [wt, val] of pairs) {
    if (val !== null && Number.isFinite(val)) {
      num += wt * val
      den += wt
    }
  }
  let score = den > 0 ? num / den : (m.lyingIndex ?? 50)
  if (preset.climateBias === "winter" && m.tempJan !== null) {
    score += Math.max(-10, Math.min(12, (m.tempJan - 6) * 0.9))
  } else if (preset.climateBias === "summer" && m.tempJul !== null) {
    score += Math.max(-10, Math.min(12, (25 - m.tempJul) * 1.1))
  }
  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10
}

function normalizeAgainstScale(
  lens: CivNumericLensId,
  raw: number | null,
  scale: CivLensScale | undefined,
): number | null {
  if (raw === null || !Number.isFinite(raw) || !scale) return null
  const lo = scale.p10
  const hi = scale.p90
  if (hi <= lo) return 0.5

  if (LOG_SCALED_LENSES.has(lens) && lo > 0 && hi > lo && raw > 0) {
    const lLo = Math.log(lo)
    const lHi = Math.log(hi)
    const lVal = Math.log(raw)
    return Math.max(0, Math.min(1, (lVal - lLo) / (lHi - lLo)))
  }

  return Math.max(0, Math.min(1, (raw - lo) / (hi - lo)))
}

/** Concise Chinese label for a numeric lens value */
export function formatLensValue(
  lens: CivLensId,
  rawValue: number | null,
  tile?: CivTile,
): string {
  if (lens === "terrain") {
    return tile ? TERRAIN_PALETTES[tile.terrain].label : "山河政区"
  }
  if (rawValue === null || !Number.isFinite(rawValue)) return "暂无数据"

  switch (lens) {
    case "livability":
      return `${rawValue.toFixed(1)} 分`
    case "climate": {
      const days = tile?.metrics?.comfortDays
      return days !== null && days !== undefined
        ? `${rawValue.toFixed(0)} 分 · 舒适 ${Math.round(days)} 天`
        : `${rawValue.toFixed(1)} 分`
    }
    case "gold":
      return rawValue >= 10000
        ? `¥${(rawValue / 10000).toFixed(1)} 万/人`
        : `¥${Math.round(rawValue).toLocaleString()}`
    case "housing":
      return `¥${Math.round(rawValue).toLocaleString()} /㎡`
    case "culture":
      return `${rawValue.toFixed(1)} 文脉值`
    case "transport": {
      const hsr = tile?.metrics?.hsrKm
      return hsr !== null && hsr !== undefined
        ? `${rawValue.toFixed(0)} 分 · 高铁 ${Math.round(hsr)}km`
        : `${rawValue.toFixed(1)} 分`
    }
    case "medical": {
      const hosp = tile?.metrics?.hospitalKm
      return hosp !== null && hosp !== undefined
        ? `${rawValue.toFixed(0)} 分 · 三甲 ${Math.round(hosp)}km`
        : `${rawValue.toFixed(1)} 分`
    }
    case "safety":
      return `${rawValue.toFixed(1)} 分`
    case "population":
      return rawValue >= 100
        ? `${Math.round(rawValue)} 万人`
        : `${rawValue.toFixed(1)} 万人`
  }
}

/** Evaluate normalized intensity, choropleth color, and Chinese label for a tile */
export function evaluateTileLens(
  tile: CivTile,
  lens: CivLensId,
  activePersona: CivPersonaId,
  scales: Record<CivNumericLensId, CivLensScale>,
): TileLensEvaluation {
  if (lens === "terrain") {
    return {
      normalized: null,
      rawValue: null,
      color: null,
      formatted: TERRAIN_PALETTES[tile.terrain].label,
      metricLabel: LENS_CONFIGS.terrain.label,
    }
  }

  if (!tile.isLand) {
    return {
      normalized: null,
      rawValue: null,
      color: null,
      formatted: TERRAIN_PALETTES[tile.terrain].label,
      metricLabel: LENS_CONFIGS[lens].label,
    }
  }

  const personaPreset = activePersona !== "balanced" ? getPersonaPreset(activePersona) : null
  const metricLabel =
    lens === "livability" && personaPreset
      ? `${personaPreset.name.replace("胜利", "")}契合度`
      : LENS_CONFIGS[lens].label

  const rawValue =
    lens === "livability"
      ? computeTilePersonaScore(tile, activePersona)
      : getTileLensValue(tile, lens)

  let normalized: number | null
  if (lens === "livability" && activePersona !== "balanced" && rawValue !== null) {
    // Persona-weighted composite scores span ~24..76 across China
    normalized = Math.max(0, Math.min(1, (rawValue - 24) / 52))
  } else {
    normalized = normalizeAgainstScale(lens, rawValue, scales[lens])
  }

  const color = normalized !== null ? interpolateLensColor(lens, normalized) : null
  return {
    normalized,
    rawValue,
    color,
    formatted: formatLensValue(lens, rawValue, tile),
    metricLabel,
  }
}
