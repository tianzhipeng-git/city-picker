import { DEFAULT_WEIGHTS, PERSONAS, detectPersona, emptyFilters, type ClimateMode, type Filters, type Weights } from "@/lib/filters"
import { RANGE_FILTERS } from "@/lib/metrics"
import type { CountyItem } from "@/lib/api"

export function readPreferences(): Filters {
  const p = new URLSearchParams(location.search)
  const f = emptyFilters()
  f.q = p.get("q") || ""
  const rawProvinces = p.get("provinces") || p.get("province") || ""
  f.provinces = Array.from(
    new Set(
      rawProvinces
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  )
  f.type = p.get("type") || ""
  const preset = PERSONAS.find((item) => item.id === p.get("persona"))
  if (preset) {
    f.weights = { ...preset.weights }
    f.climate_mode = preset.climate_mode
  }
  const mode = p.get("climate_mode")
  if (mode === "all" || mode === "winter" || mode === "summer") f.climate_mode = mode
  const cid = p.get("cluster_id")
  if (cid !== null && /^[0-6]$/.test(cid)) f.cluster_id = Number(cid)
  const pareto = p.get("pareto_only")
  if (pareto === "1" || pareto === "true") f.pareto_only = true

  for (const d of RANGE_FILTERS) {
    const raw = p.get(d.metric)
    if (raw !== null && Number.isFinite(+raw) && +raw >= d.min && +raw <= d.max) f.ranges[d.metric] = +raw
  }
  for (const k of Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[]) {
    const raw = p.get(k)
    if (raw !== null && Number.isFinite(+raw) && +raw >= 0 && +raw <= 1) f.weights[k] = +raw
  }
  if (!Object.values(f.weights).some((v) => v > 0)) f.weights = { ...DEFAULT_WEIGHTS }
  f.persona = detectPersona(f.weights, f.climate_mode)
  return f
}

export function queryParams(filters: Filters): Record<string, string | number> {
  const p: Record<string, string | number> = { ...filters.weights, climate_mode: filters.climate_mode }
  if (filters.q) p.q = filters.q
  if (filters.provinces.length > 0) p.provinces = filters.provinces.join(",")
  if (filters.type) p.type = filters.type
  if (filters.cluster_id !== null) p.cluster_id = filters.cluster_id
  if (filters.pareto_only) p.pareto_only = 1
  for (const d of RANGE_FILTERS) {
    const v = filters.ranges[d.metric]
    if (v !== undefined) p[`${d.metric}_${d.bound}`] = v * (["population", "gdp_pc_city"].includes(d.metric) ? 10000 : 1)
  }
  return p
}

export function matchScore(item: CountyItem, weights: Weights, climateMode: ClimateMode = "all"): number | null {
  const clim = climateMode === "winter" ? item.score_climate_winter : climateMode === "summer" ? item.score_climate_summer : item.score_climate
  const pairs: [number, number | null][] = [
    [weights.w_climate, clim], [weights.w_medical, item.score_medical], [weights.w_transport, item.score_transport],
    [weights.w_cost, item.score_cost], [weights.w_livability, item.score_livability], [weights.w_safety, item.score_safety],
  ]
  let sum = 0, den = 0
  for (const [w, val] of pairs) {
    if (w > 0 && typeof val === "number" && !Number.isNaN(val)) { sum += val * w; den += w }
  }
  return den > 0 ? Math.round((sum / den) * 10) / 10 : null
}
