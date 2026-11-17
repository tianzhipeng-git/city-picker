// API 客户端与类型定义

export interface CountyItem {
  code: string
  name: string
  type: string
  province_name: string
  city_name: string
  lat: number | null
  lng: number | null
  coord_scope: string | null
  elevation_m: number | null
  relief_5km_m: number | null

  // 气候与空气质量
  climate_source: string | null
  climate_period: string | null
  temp_annual: number | null
  temp_jan: number | null
  temp_jul: number | null
  precip_annual: number | null
  sunshine_hours: number | null
  comfort_days: number | null
  hot_days: number | null
  cold_days: number | null
  pm25_chap: number | null
  pm25_annual: number | null
  aqi_good_days: number | null
  humidity_annual: number | null
  muggy_days: number | null
  damp_cold_days: number | null
  heatwave_days: number | null
  heavy_rain_days: number | null
  dry_spell_days: number | null

  // 偏好匹配评分
  score_winter: number | null
  score_summer: number | null
  score_comfort: number | null
  score_scale: number | null
  lying_index: number | null
  weighted_index: number | null

  // 居住成本、人口与社会经济
  population: number | null
  pop_census7: number | null
  housing_price_county: number | null
  new_housing_price_county: number | null
  housing_price_city: number | null
  aging_rate_65_county: number | null
  aging_rate_65_city: number | null
  urban_rate_county: number | null
  urban_rate_city: number | null
  gdp_county: number | null
  gdp_pc_county: number | null
  gdp_pc_city: number | null
  disp_income_urban_county: number | null
  hospital_beds_county: number | null
  ntl_dn_city: number | null
  chain_stores: number | null

  // 交通与三甲医疗可达性
  rail_distance_km: number | null
  nearest_rail_name: string | null
  hsr_distance_km: number | null
  nearest_hsr_name: string | null
  airport_distance_km: number | null
  airport_name: string | null
  nearest_airport_km: number | null
  rail_stations: number | null
  tertiary_hospitals: number | null
  tertiary_hospital_km: number | null
  nearest_tertiary_hospital: string | null
  hospitals: number | null

  // 自然灾害与设防
  eq_count_50y: number | null
  typhoon_count_50y: number | null
  typhoon_max_wind_ms: number | null
  seismic_intensity: number | null
  seismic_pga: number | null

  // 文旅景观与地方风物
  scenic_5a: number | null
  scenic_4a_plus: number | null
  scenic_a_count: number | null
  heritage_count: number | null
  food_heritage_count: number | null
  gi_products: number | null
  traditional_villages: number | null
  attractions: number | null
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
  aqi_good_pct?: number | null
  cnemc_station_dist_km?: number | null
  humidity_jan?: number | null
  humidity_jul?: number | null
  pop_resident_wan?: number | null
  fiscal_rev_county?: number | null
  deposit_county?: number | null
  province_code: string
  city_code: string
  observations: Observation[]
  source_notes: SourceInfo[]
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

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(url, { signal })
  if (!resp.ok) throw new Error(`请求失败: ${resp.status}`)
  return resp.json()
}

export function fetchCounties(params: Record<string, string | number | undefined>, signal?: AbortSignal) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v))
  }
  return getJson<ListResponse>(`/api/counties?${qs}`, signal)
}

export const fetchDetail = (code: string) => getJson<CountyDetail>(`/api/counties/${code}`)

export const fetchMeta = () => getJson<MetaInfo>("/api/meta")

export const fetchPoints = (params: Record<string, string | number> = {}, signal?: AbortSignal) =>
  getJson<{ points: MapPoint[] }>(
    `/api/counties/points?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`,
    signal,
  )

export const fetchDistributions = () => getJson<Record<string, Distribution>>("/api/stats/distributions")

export interface Observation {
  metric: string
  value: number | null
  text_value: string | null
  unit: string
  source: string
  source_url: string
  period: string
  scope: string
  method: string
  retrieved_at: string
}

export interface SourceInfo {
  id: string
  title: string
  dimension: string
  source: string
  url: string
  scope: string
  period: string
  note: string
  available: number
  coverage: number
  zeros: number
}

export const fetchSources = () => getJson<{ total: number; items: SourceInfo[] }>("/api/sources")
