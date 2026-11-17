// API 客户端与类型定义
import type { ClimateMode } from "@/lib/filters"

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
  // 六维正交评分与季节子评分
  score_climate: number | null
  score_climate_winter: number | null
  score_climate_summer: number | null
  score_medical: number | null
  score_transport: number | null
  score_cost: number | null
  score_livability: number | null
  score_safety: number | null
  lying_index: number | null
  weighted_index: number | null
  // 统计校准与数据挖掘标签
  cost_tier: string | null
  cost_is_imputed: number | null
  osm_completeness: number | null
  cluster_id: number | null
  cluster_name: string | null
  is_pareto: number | null
  insight_tags: string[]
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
  // 自然灾害与文旅风物
  eq_count_50y: number | null
  typhoon_count_50y: number | null
  typhoon_max_wind_ms: number | null
  seismic_intensity: number | null
  seismic_pga: number | null
  scenic_5a: number | null
  scenic_4a_plus: number | null
  scenic_a_count: number | null
  heritage_count: number | null
  food_heritage_count: number | null
  gi_products: number | null
  traditional_villages: number | null
  attractions: number | null
}

export interface PersonaInfo {
  id: string
  label: string
  note: string
  climate_mode: ClimateMode
  weights: Record<string, number>
}

export interface ClusterSummary {
  cluster_id: number
  cluster_name: string
  color: string
  county_count: number
  summary: string
  top_codes?: { code: string; name: string; province_name: string }[]
  avg_scores?: Record<string, number>
}

export interface SimilarCountyItem {
  code: string
  name: string
  province_name: string
  city_name: string
  similarity: number
  reason: string
  lying_index: number | null
  score_climate: number | null
  housing_price_county: number | null
  cost_tier: string | null
  elevation_m: number | null
  hsr_distance_km: number | null
  tertiary_hospital_km: number | null
}

export interface ListResponse {
  total: number
  page: number
  page_size: number
  weights: Record<string, number>
  climate_mode?: ClimateMode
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
  pca_x?: number | null
  pca_y?: number | null
  province_code: string
  city_code: string
  observations: Observation[]
  source_notes: SourceInfo[]
  monthly_climate: { month: number; temp: number; precip: number }[]
  similar_climate: SimilarCountyItem[]
  similar_alt: SimilarCountyItem[]
}

export interface MetaInfo {
  provinces: string[]
  types: string[]
  total: number
  scored: number
  pipeline: Record<string, { detail: string; updated_at: string }>
  default_weights: Record<string, number>
  personas: PersonaInfo[]
  clusters: ClusterSummary[]
  pareto_count: number
}

export interface ClusterPoint {
  code: string
  name: string
  province_name: string
  cluster_id: number
  cluster_name: string
  pca_x: number
  pca_y: number
  lying_index: number | null
  is_pareto: number
}

export interface ClustersResponse {
  clusters: ClusterSummary[]
  points: ClusterPoint[]
}

export interface MapPoint { code: string; name: string; lat: number; lng: number; lying_index: number | null }
export interface Bin { from: number; to: number; count: number }
export interface Distribution { n: number; min: number; max: number; mean: number; median: number; p25: number; p75: number; bins: Bin[] }
export interface Observation { metric: string; value: number | null; text_value: string | null; unit: string; source: string; source_url: string; period: string; scope: string; method: string; retrieved_at: string }
export interface SourceInfo { id: string; title: string; dimension: string; source: string; url: string; scope: string; period: string; note: string; available: number; coverage: number; zeros: number }

const RAW_API_BASE = (import.meta.env.VITE_API_BASE ?? "").trim().replace(/\/+$/, "")
const API_BASE = RAW_API_BASE
  ? RAW_API_BASE.endsWith("/api")
    ? RAW_API_BASE
    : `${RAW_API_BASE}/api`
  : "/api"
const REQUEST_TIMEOUT_MS = 15_000

export class ApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }

  override toString(): string {
    return this.message
  }
}

function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  if (url === "/api") return API_BASE
  if (url.startsWith("/api/")) return `${API_BASE}${url.slice(4)}`
  return `${API_BASE}${url.startsWith("/") ? url : `/${url}`}`
}

function toQueryString(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v))
  }
  const str = qs.toString()
  return str ? `?${str}` : ""
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    throw signal.reason instanceof DOMException && signal.reason.name === "AbortError"
      ? signal.reason
      : new DOMException("Aborted", "AbortError")
  }

  const timeoutController = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    timeoutController.abort()
  }, REQUEST_TIMEOUT_MS)
  const onCallerAbort = () => timeoutController.abort()
  signal?.addEventListener("abort", onCallerAbort, { once: true })

  try {
    const resp = await fetch(resolveApiUrl(url), { signal: timeoutController.signal })
    if (!resp.ok) {
      let detail = ""
      try {
        const body = (await resp.json()) as { detail?: unknown }
        if (typeof body?.detail === "string") detail = body.detail
      } catch {
        // Ignore non-JSON error bodies
      }
      if (resp.status === 404) throw new ApiError(detail || "未找到对应数据", 404)
      if (resp.status === 400 || resp.status === 422) {
        throw new ApiError(detail || "筛选条件参数无效，请调整或重置筛选后重试", resp.status)
      }
      if (resp.status >= 500) {
        throw new ApiError(detail || `服务暂时繁忙 (${resp.status})，请稍后重试`, resp.status)
      }
      throw new ApiError(detail || `请求失败 (${resp.status})`, resp.status)
    }
    return (await resp.json()) as T
  } catch (err) {
    if (signal?.aborted) {
      throw err instanceof DOMException && err.name === "AbortError"
        ? err
        : new DOMException("Aborted", "AbortError")
    }
    if (timedOut) {
      throw new ApiError("请求响应超时，请检查网络连接后重试")
    }
    if (err instanceof ApiError) throw err
    throw new ApiError("网络连接失败，请确认服务已启动或检查网络后重试")
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", onCallerAbort)
  }
}

export function fetchCounties(params: Record<string, string | number | undefined>, signal?: AbortSignal) {
  return getJson<ListResponse>(`/api/counties${toQueryString(params)}`, signal)
}

export const fetchDetail = (code: string, signal?: AbortSignal) =>
  getJson<CountyDetail>(`/api/counties/${encodeURIComponent(code)}`, signal)
export const fetchMeta = (signal?: AbortSignal) => getJson<MetaInfo>("/api/meta", signal)
export const fetchPoints = (params: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
  getJson<{ points: MapPoint[] }>(`/api/counties/points${toQueryString(params)}`, signal)
export const fetchDistributions = (signal?: AbortSignal) =>
  getJson<Record<string, Distribution>>("/api/stats/distributions", signal)
export const fetchClusters = (signal?: AbortSignal) => getJson<ClustersResponse>("/api/stats/clusters", signal)
export const fetchSources = (signal?: AbortSignal) =>
  getJson<{ total: number; items: SourceInfo[] }>("/api/sources", signal)
