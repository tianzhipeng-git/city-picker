import { emptyFilters, type Filters } from "@/lib/filters"
import { RANGE_FILTERS } from "@/lib/metrics"
import type { CountyItem } from "@/lib/api"
export function readPreferences(): Filters {
  const p = new URLSearchParams(location.search)
  const f = emptyFilters()
  f.q = p.get("q") || ""
  f.province = p.get("province") || ""
  f.type = p.get("type") || ""
  for (const d of RANGE_FILTERS) {
    const raw = p.get(d.metric)
    if (raw !== null && Number.isFinite(+raw) && +raw >= d.min && +raw <= d.max) f.ranges[d.metric] = +raw
  }
  for (const k of Object.keys(f.weights) as (keyof Filters["weights"])[]) {
    const raw = p.get(k)
    if (raw !== null && Number.isFinite(+raw) && +raw >= 0 && +raw <= 1) f.weights[k] = +raw
  }
  if (!Object.values(f.weights).some((v) => v > 0)) f.weights = emptyFilters().weights
  return f
}
export function queryParams(filters: Filters): Record<string, string | number> {
  const p: Record<string, string | number> = { ...filters.weights }
  if (filters.q) p.q = filters.q
  if (filters.province) p.province = filters.province
  if (filters.type) p.type = filters.type
  for (const d of RANGE_FILTERS) {
    const v = filters.ranges[d.metric]
    if (v !== undefined)
      p[`${d.metric}_${d.bound}`] = v * (["population", "gdp_pc_city"].includes(d.metric) ? 10000 : 1)
  }
  return p
}
export function matchScore(item: CountyItem, weights: Filters["weights"]) {
  let sum = 0,
    denominator = 0
  for (const key of Object.keys(weights) as (keyof Filters["weights"])[]) {
    const value = item[key.replace("w_", "score_") as keyof CountyItem]
    if (typeof value === "number") {
      sum += value * weights[key]
      denominator += weights[key]
    }
  }
  return denominator ? Math.round((sum / denominator) * 10) / 10 : null
}
