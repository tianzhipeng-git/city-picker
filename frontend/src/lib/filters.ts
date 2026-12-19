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

export interface ChinaRegionDef {
  id: string
  label: string
  provinces: readonly string[]
}

export const CHINA_REGIONS: ChinaRegionDef[] = [
  { id: "north", label: "华北", provinces: ["北京市", "天津市", "河北省", "山西省", "内蒙古自治区"] },
  { id: "northeast", label: "东北", provinces: ["辽宁省", "吉林省", "黑龙江省"] },
  { id: "east", label: "华东", provinces: ["上海市", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省"] },
  { id: "central", label: "华中", provinces: ["河南省", "湖北省", "湖南省"] },
  { id: "south", label: "华南", provinces: ["广东省", "广西壮族自治区", "海南省"] },
  { id: "southwest", label: "西南", provinces: ["重庆市", "四川省", "贵州省", "云南省", "西藏自治区"] },
  { id: "northwest", label: "西北", provinces: ["陕西省", "甘肃省", "青海省", "宁夏回族自治区", "新疆维吾尔自治区"] },
]

export function shortProvinceName(name: string): string {
  return name
    .replace(/(壮族|回族|维吾尔)?自治区$/, "")
    .replace(/[省市]$/, "")
}

/** 将已选省份压缩为“整区 + 零散省份”以便紧凑展示与一键移除 */
export function summarizeSelectedProvinces(selected: string[]): {
  fullRegions: ChinaRegionDef[]
  looseProvinces: string[]
} {
  const set = new Set(selected)
  const fullRegions: ChinaRegionDef[] = []
  const covered = new Set<string>()

  for (const region of CHINA_REGIONS) {
    if (region.provinces.every((p) => set.has(p))) {
      fullRegions.push(region)
      for (const p of region.provinces) covered.add(p)
    }
  }
  const looseProvinces = selected.filter((p) => !covered.has(p))
  return { fullRegions, looseProvinces }
}

export function formatProvinceSelectionTrigger(selected: string[]): string {
  if (selected.length === 0) return "区域 / 省份"
  const { fullRegions, looseProvinces } = summarizeSelectedProvinces(selected)
  const labels = [
    ...fullRegions.map((r) => r.label),
    ...looseProvinces.map(shortProvinceName),
  ]
  if (labels.length === 1) {
    return fullRegions.length === 1 ? `${fullRegions[0].label} (${fullRegions[0].provinces.length}省)` : selected[0]
  }
  if (labels.length === 2) return labels.join(" · ")
  return `${labels[0]} 等 ${selected.length} 省`
}

export function toggleRegionProvinces(selected: string[], region: ChinaRegionDef): string[] {
  const set = new Set(selected)
  const allIn = region.provinces.every((p) => set.has(p))
  if (allIn) {
    for (const p of region.provinces) set.delete(p)
  } else {
    for (const p of region.provinces) set.add(p)
  }
  return Array.from(set)
}

export function toggleSingleProvince(selected: string[], province: string): string[] {
  return selected.includes(province)
    ? selected.filter((p) => p !== province)
    : [...selected, province]
}

export interface Filters {
  q: string; provinces: string[]; type: string; climate_mode: ClimateMode
  persona: string; cluster_id: number | null; pareto_only: boolean
  ranges: Record<string, number | undefined>; weights: Weights
}

export function detectPersona(weights: Weights, climateMode: ClimateMode): string {
  const keys = Object.keys(DEFAULT_WEIGHTS) as (keyof Weights)[]
  const hit = PERSONAS.find((p) => p.climate_mode === climateMode && keys.every((k) => Math.abs(p.weights[k] - weights[k]) < 1e-4))
  return hit ? hit.id : "custom"
}

export const emptyFilters = (): Filters => ({
  q: "", provinces: [], type: "", climate_mode: "all", persona: "retirement",
  cluster_id: null, pareto_only: false, ranges: {}, weights: { ...DEFAULT_WEIGHTS },
})

/** 仅清空搜索/地域/原型/帕累托/数值硬条件，保留当前生活画像与六维权重 */
export const clearHardFilters = (filters: Filters): Filters => ({
  ...filters,
  q: "",
  provinces: [],
  type: "",
  cluster_id: null,
  pareto_only: false,
  ranges: {},
})

export interface QuickFilterPreset {
  id: string
  label: string
  hint: string
  metric: string
  value: number
}

export const QUICK_FILTER_PRESETS: QuickFilterPreset[] = [
  { id: "warm_winter", label: "暖冬 ≥10°C", hint: "1月均温不低于 10°C", metric: "temp_jan", value: 10 },
  { id: "cool_summer", label: "清凉 ≤24°C", hint: "7月均温不超过 24°C", metric: "temp_jul", value: 24 },
  { id: "low_alt", label: "低海拔 ≤1500m", hint: "远离高原缺氧，心肺更友好", metric: "elevation_m", value: 1500 },
  { id: "clean_air", label: "好空气 PM2.5≤25", hint: "年均 PM2.5 不超过 25 μg/m³", metric: "pm25_chap", value: 25 },
  { id: "near_hsr", label: "近高铁 ≤30km", hint: "距在营高铁站 30km 内", metric: "hsr_distance_km", value: 30 },
  { id: "near_hospital", label: "近三甲 ≤15km", hint: "距三甲医院 15km 内", metric: "tertiary_hospital_km", value: 15 },
  { id: "low_price", label: "亲民房价 ≤5000", hint: "县域二手房均价不超过 5,000 元/㎡", metric: "housing_price_county", value: 5000 },
]

export function countRangeFilters(filters: Filters): number {
  return Object.values(filters.ranges).filter((v) => v !== undefined).length
}

export function countHardFilters(filters: Filters): number {
  const { fullRegions, looseProvinces } = summarizeSelectedProvinces(filters.provinces)
  return (
    (filters.q.trim() ? 1 : 0) +
    fullRegions.length +
    looseProvinces.length +
    (filters.type ? 1 : 0) +
    (filters.cluster_id !== null ? 1 : 0) +
    (filters.pareto_only ? 1 : 0) +
    countRangeFilters(filters)
  )
}

export interface ActiveFilterChip {
  id: string
  label: string
  remove: (f: Filters) => Filters
}

export function buildActiveFilterChips(
  filters: Filters,
  clusters?: { cluster_id: number; cluster_name: string }[],
  rangeDefs?: { metric: string; label: string; unit: string }[],
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []
  if (filters.q.trim()) {
    chips.push({
      id: "q",
      label: `关键词「${filters.q.trim()}」`,
      remove: (f) => ({ ...f, q: "" }),
    })
  }
  const { fullRegions, looseProvinces } = summarizeSelectedProvinces(filters.provinces)
  for (const region of fullRegions) {
    chips.push({
      id: `region:${region.id}`,
      label: `${region.label} (${region.provinces.length}省)`,
      remove: (f) => ({
        ...f,
        provinces: f.provinces.filter((p) => !region.provinces.includes(p)),
      }),
    })
  }
  for (const prov of looseProvinces) {
    chips.push({
      id: `province:${prov}`,
      label: prov,
      remove: (f) => ({
        ...f,
        provinces: f.provinces.filter((p) => p !== prov),
      }),
    })
  }
  if (filters.type) {
    chips.push({
      id: "type",
      label: filters.type,
      remove: (f) => ({ ...f, type: "" }),
    })
  }
  if (filters.cluster_id !== null) {
    const cname =
      clusters?.find((c) => c.cluster_id === filters.cluster_id)?.cluster_name ??
      `原型#${filters.cluster_id}`
    chips.push({
      id: "cluster",
      label: cname,
      remove: (f) => ({ ...f, cluster_id: null }),
    })
  }
  if (filters.pareto_only) {
    chips.push({
      id: "pareto",
      label: "仅看帕累托前沿",
      remove: (f) => ({ ...f, pareto_only: false }),
    })
  }
  for (const [metric, val] of Object.entries(filters.ranges)) {
    if (val === undefined) continue
    const def = rangeDefs?.find((d) => d.metric === metric)
    const label = def
      ? `${def.label} ${val.toLocaleString("zh-CN")}${def.unit}`
      : `${metric}: ${val}`
    chips.push({
      id: `range:${metric}`,
      label,
      remove: (f) => {
        const next = { ...f.ranges }
        delete next[metric]
        return { ...f, ranges: next }
      },
    })
  }
  return chips
}
