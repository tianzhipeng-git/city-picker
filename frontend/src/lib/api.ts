// API 客户端与类型定义

export interface CountyItem {
  code: string
  name: string
  type: string
  province_name: string
  city_name: string
  lat: number | null
  lng: number | null
  population: number | null
  temp_annual: number | null
  temp_jan: number | null
  temp_jul: number | null
  precip_annual: number | null
  sunshine_hours: number | null
  comfort_days: number | null
  hot_days: number | null
  cold_days: number | null
  score_winter: number | null
  score_summer: number | null
  score_comfort: number | null
  score_scale: number | null
  lying_index: number | null
  weighted_index: number | null
  hospitals: number | null
  rail_stations: number | null
  nearest_airport_km: number | null
  attractions: number | null
  chain_stores: number | null
  gdp_pc_city: number | null
}

export interface ListResponse {
  total: number
  page: number
  page_size: number
  weights: Record<string, number>
  items: CountyItem[]
}

export interface CountyDetail extends CountyItem {
  area_km2: number | null
  pop_density: number | null
  temp_extreme_hot: number | null
  temp_extreme_cold: number | null
  precip_days: number | null
  gdp_county: number | null
  province_code: string
  city_code: string
  monthly_climate: { month: number; temp: number; precip: number }[]
}

export interface MetaInfo {
  provinces: string[]
  types: string[]
  total: number
  scored: number
  pipeline: Record<string, { detail: string; updated_at: string }>
  default_weights: Record<string, number>
}

export interface MapPoint {
  code: string
  name: string
  lat: number
  lng: number
  lying_index: number | null
}

export interface Bin {
  from: number
  to: number
  count: number
}

export interface Distribution {
  n: number
  min: number
  max: number
  mean: number
  median: number
  p25: number
  p75: number
  bins: Bin[]
}

async function getJson<T>(url: string): Promise<T> {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`请求失败: ${resp.status}`)
  return resp.json()
}

export function fetchCounties(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v))
  }
  return getJson<ListResponse>(`/api/counties?${qs}`)
}

export const fetchDetail = (code: string) =>
  getJson<CountyDetail>(`/api/counties/${code}`)

export const fetchMeta = () => getJson<MetaInfo>("/api/meta")

export const fetchPoints = () =>
  getJson<{ points: MapPoint[] }>("/api/counties/points")

export const fetchDistributions = () =>
  getJson<Record<string, Distribution>>("/api/stats/distributions")
