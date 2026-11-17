export type ClimateMode = "all" | "winter" | "summer"

export interface Weights {
  w_climate: number; w_medical: number; w_transport: number
  w_cost: number; w_livability: number; w_safety: number
}

export interface PersonaDef {
  id: string; label: string; note: string; climate_mode: ClimateMode; weights: Weights
}

export const DEFAULT_WEIGHTS: Weights = {
  w_climate: 0.28, w_medical: 0.22, w_transport: 0.14, w_cost: 0.14, w_livability: 0.1, w_safety: 0.12,
}

export const PERSONAS: PersonaDef[] = [
  { id: "retirement", label: "常年康养定居", note: "四季体感、三甲医疗与低风险均衡", climate_mode: "all",
    weights: { w_climate: 0.28, w_medical: 0.22, w_transport: 0.14, w_cost: 0.14, w_livability: 0.1, w_safety: 0.12 } },
  { id: "nomad", label: "低成本躺平", note: "房价亲民、高铁便利与低生活门槛", climate_mode: "all",
    weights: { w_climate: 0.22, w_medical: 0.1, w_transport: 0.18, w_cost: 0.32, w_livability: 0.1, w_safety: 0.08 } },
  { id: "winter_sun", label: "冬季南飞避寒", note: "暖冬干爽、呼吸洁净与旅居配套", climate_mode: "winter",
    weights: { w_climate: 0.45, w_medical: 0.15, w_transport: 0.15, w_cost: 0.1, w_livability: 0.1, w_safety: 0.05 } },
  { id: "summer_cool", label: "夏季清凉避暑", note: "盛夏清凉无桑拿、生态氧吧与安全", climate_mode: "summer",
    weights: { w_climate: 0.45, w_medical: 0.12, w_transport: 0.13, w_cost: 0.1, w_livability: 0.12, w_safety: 0.08 } },
  { id: "cultural", label: "山水古村旅居", note: "景区古村、非遗饮食风物与好气候", climate_mode: "all",
    weights: { w_climate: 0.25, w_medical: 0.08, w_transport: 0.12, w_cost: 0.12, w_livability: 0.33, w_safety: 0.1 } },
]

export const CLIMATE_MODES: { value: ClimateMode; label: string; short: string }[] = [
  { value: "all", label: "全年均衡", short: "全年" },
  { value: "winter", label: "冬季避寒", short: "避寒" },
  { value: "summer", label: "夏季避暑", short: "避暑" },
]

export interface Filters {
  q: string; province: string; type: string; climate_mode: ClimateMode
  persona: string; cluster_id: number | null; pareto_only: boolean
  ranges: Record<string, number | undefined>; weights: Weights
}

export function detectPersona(weights: Weights, climateMode: ClimateMode): string {
  const keys = Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[]
  const hit = PERSONAS.find((p) => p.climate_mode === climateMode && keys.every((k) => Math.abs(p.weights[k] - weights[k]) < 1e-4))
  return hit ? hit.id : "custom"
}

export const emptyFilters = (): Filters => ({
  q: "", province: "", type: "", climate_mode: "all", persona: "retirement",
  cluster_id: null, pareto_only: false, ranges: {}, weights: { ...DEFAULT_WEIGHTS },
})
