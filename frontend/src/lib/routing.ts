import {
  CLIMATE_MODES,
  PERSONAS,
  summarizeSelectedProvinces,
  type Filters,
} from "@/lib/filters"
import type { MetaInfo } from "@/lib/api"
import type { CivPersonaId } from "@/lib/civTypes"

export const WORKSPACE_TABS = ["rank", "map", "stats", "sources"] as const

export const ASC_SORTS = new Set([
  "temp_jul",
  "elevation_m",
  "pm25_chap",
  "muggy_days",
  "housing_price_county",
  "hsr_distance_km",
  "tertiary_hospital_km",
  "airport_distance_km",
  "typhoon_count_50y",
  "eq_count_50y",
])

export const CIV_MAP_PATH = "/civ-map/"

export type PageView =
  | { kind: "detail"; code: string }
  | { kind: "compare" }
  | null

export function isLegacyCivHash(rawHash: string): boolean {
  const h = rawHash.replace(/^#/, "")
  return h === "civ" || h.startsWith("civ/")
}

export function buildCivMapUrl(personaId?: string): string {
  if (!personaId || personaId === "custom") return CIV_MAP_PATH
  return `${CIV_MAP_PATH}?persona=${encodeURIComponent(personaId)}`
}

export function parseLocationHash(rawHash: string): { tab?: string; pageView: PageView } {
  const h = rawHash.replace(/^#/, "")
  if (h.startsWith("county/")) {
    const code = decodeURIComponent(h.slice("county/".length)).trim()
    if (code) return { pageView: { kind: "detail", code } }
  }
  if (h === "compare") return { pageView: { kind: "compare" } }
  if ((WORKSPACE_TABS as readonly string[]).includes(h)) return { tab: h, pageView: null }
  return { tab: "rank", pageView: null }
}

export function getTargetHash(pageView: PageView, tab: string): string {
  if (pageView?.kind === "detail") return `county/${pageView.code}`
  if (pageView?.kind === "compare") return "compare"
  return tab
}

export function buildLocationUrl(pageView: PageView, tab: string, search: string): string {
  const hash = getTargetHash(pageView, tab)
  return search ? `?${search}#${hash}` : `#${hash}`
}

export function readInitialCompareCodes(): string[] {
  const raw = new URLSearchParams(location.search).get("cmp")
  if (!raw) return []
  return Array.from(new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))).slice(0, 4)
}

export function buildAppSearchString(
  filters: Filters,
  compareCodes: string[],
  compareHydrating: boolean,
): string {
  const p = new URLSearchParams()
  const entries: Record<string, string | number | undefined> = {
    ...filters.weights,
    climate_mode: filters.climate_mode,
    persona: filters.persona !== "custom" ? filters.persona : undefined,
    cluster_id: filters.cluster_id !== null ? filters.cluster_id : undefined,
    pareto_only: filters.pareto_only ? 1 : undefined,
    ...filters.ranges,
    q: filters.q,
    provinces: filters.provinces.length > 0 ? filters.provinces.join(",") : undefined,
    type: filters.type,
    cmp: compareHydrating
      ? new URLSearchParams(location.search).get("cmp") || undefined
      : compareCodes.length > 0
        ? compareCodes.join(",")
        : undefined,
  }
  for (const [k, v] of Object.entries(entries)) {
    if (v !== undefined && v !== "") p.set(k, String(v))
  }
  return p.toString()
}

export function mainPersonaToCiv(personaId: string): CivPersonaId {
  switch (personaId) {
    case "winter_sun":
      return "winter"
    case "summer_cool":
      return "summer"
    case "nomad":
      return "budget"
    case "cultural":
      return "culture"
    case "retirement":
    default:
      return "balanced"
  }
}

/** Maps civ victory mode → main-site persona id. `metro` / `medical` have no 1:1 main preset (see syncCivPersona). */
export function civPersonaToMain(personaId: CivPersonaId): string | null {
  switch (personaId) {
    case "balanced":
      return "retirement"
    case "medical":
      return null
    case "winter":
      return "winter_sun"
    case "summer":
      return "summer_cool"
    case "budget":
      return "nomad"
    case "culture":
      return "cultural"
    case "metro":
      return null
  }
}

export function describeActiveFilters(filters: Filters, meta: MetaInfo | null) {
  const activePersonaLabel = PERSONAS.find((p) => p.id === filters.persona)?.label || "自定义偏好"
  const activeClimateLabel = CLIMATE_MODES.find((m) => m.value === filters.climate_mode)?.label || "全年均衡"
  const activeClusterName =
    filters.cluster_id !== null
      ? meta?.clusters?.find((c) => c.cluster_id === filters.cluster_id)?.cluster_name || `原型#${filters.cluster_id}`
      : ""
  const { fullRegions, looseProvinces } = summarizeSelectedProvinces(filters.provinces)
  const regionSummary = [
    ...fullRegions.map((r) => r.label),
    ...looseProvinces,
  ].join("、")
  const filterSummary =
    [
      filters.q,
      regionSummary,
      filters.type,
      activeClusterName,
      filters.pareto_only ? "★ 帕累托前沿" : "",
      Object.keys(filters.ranges).length > 0 ? `${Object.keys(filters.ranges).length} 项数值条件` : "",
    ]
      .filter(Boolean)
      .join(" · ") || undefined
  return { activePersonaLabel, activeClimateLabel, filterSummary }
}
