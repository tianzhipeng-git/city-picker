// 纯静态数据包客户端与类型定义
import type { ClimateMode } from "./filters.ts"
import { computeCountyMetricRanks, type MetricRankTier } from "./metricPercentiles.ts"
import {
  ApiError,
  buildCountyDetail,
  decodeCountiesPayload,
  parseCountyQuery,
  queryAllScoredCounties,
  queryCountiesList,
  queryCountyPoints,
  type ColumnarCountiesPayload,
  type CountiesStore,
  type CountyDetailPayload,
} from "./staticDb.ts"

export { ApiError, type MetricRankTier }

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
  hsr_hub_name: string | null
  hsr_drive_min: number | null
  hsr_daily_trains: number | null
  hsr_direct_cities: number | null
  airport_distance_km: number | null
  airport_name: string | null
  airport_hub_name: string | null
  airport_drive_min: number | null
  airport_throughput_pax: number | null
  highway_distance_km: number | null
  highway_drive_min: number | null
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
  metric_ranks?: Record<string, MetricRankTier>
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

export interface MapPoint {
  code: string
  name: string
  lat: number
  lng: number
  lying_index: number | null
  cluster_id?: number | null
  is_pareto?: number | null
}

export interface Bin { from: number; to: number; count: number }
export interface Distribution { n: number; min: number; max: number; mean: number; median: number; p25: number; p75: number; bins: Bin[] }
export interface Observation { metric: string; value: number | null; text_value: string | null; unit: string; source: string; source_url: string; period: string; scope: string; method: string; retrieved_at: string }
export interface SourceInfo { id: string; title: string; dimension: string; source: string; url: string; scope: string; period: string; note: string; available: number; coverage: number; zeros: number }

const RAW_BASE_URL = ((import.meta as { env?: Record<string, string | undefined> }).env?.BASE_URL ?? "/").replace(/\/+$/, "")
const REQUEST_TIMEOUT_MS = 15_000

function resolveStaticUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  const normalized = url.startsWith("/") ? url : `/${url}`
  return `${RAW_BASE_URL}${normalized}`
}

function toAbortError(reason?: unknown): DOMException {
  return reason instanceof DOMException && reason.name === "AbortError"
    ? reason
    : new DOMException("Aborted", "AbortError")
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw toAbortError(signal.reason)
}

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(toAbortError(signal.reason))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(toAbortError(signal.reason))
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        if (signal.aborted) {
          reject(toAbortError(signal.reason))
        } else {
          resolve(value)
        }
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort)
        if (signal.aborted) {
          reject(toAbortError(signal.reason))
        } else {
          reject(err)
        }
      },
    )
  })
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  throwIfAborted(signal)

  const timeoutController = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    timeoutController.abort()
  }, REQUEST_TIMEOUT_MS)
  const onCallerAbort = () => timeoutController.abort()
  signal?.addEventListener("abort", onCallerAbort, { once: true })

  try {
    const resp = await fetch(resolveStaticUrl(url), { signal: timeoutController.signal })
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

    const contentType = (resp.headers?.get?.("content-type") ?? "").toLowerCase()
    if (
      contentType.includes("html") ||
      (contentType !== "" && !contentType.includes("json") && !contentType.includes("text/plain"))
    ) {
      throw new ApiError("未找到对应数据", 404)
    }

    let parsed: T
    try {
      parsed = (await resp.json()) as T
    } catch {
      throw new ApiError("未找到对应数据", 404)
    }
    throwIfAborted(signal)
    return parsed
  } catch (err) {
    if (signal?.aborted) {
      throw err instanceof DOMException && err.name === "AbortError"
        ? err
        : toAbortError(signal.reason)
    }
    if (timedOut) {
      throw new ApiError("请求响应超时，请检查网络连接后重试")
    }
    if (err instanceof ApiError) throw err
    throw new ApiError("网络连接失败，请检查网络连接后重试")
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", onCallerAbort)
  }
}

let countiesStoreCache: CountiesStore | null = null
let countiesStorePromise: Promise<CountiesStore> | null = null
let metaPromise: Promise<MetaInfo> | null = null
let sourcesPromise: Promise<{ total: number; items: SourceInfo[] }> | null = null
let distributionsPromise: Promise<Record<string, Distribution>> | null = null
let clustersPromise: Promise<ClustersResponse> | null = null
const detailPromiseCache = new Map<string, Promise<CountyDetailPayload>>()

export function resetStaticDataCache(): void {
  countiesStoreCache = null
  countiesStorePromise = null
  metaPromise = null
  sourcesPromise = null
  distributionsPromise = null
  clustersPromise = null
  detailPromiseCache.clear()
}

function loadCountiesStore(): Promise<CountiesStore> {
  if (!countiesStorePromise) {
    countiesStorePromise = getJson<ColumnarCountiesPayload>("/data/counties.json")
      .then((payload) => {
        const store = decodeCountiesPayload(payload)
        countiesStoreCache = store
        return store
      })
      .catch((err: unknown) => {
        countiesStorePromise = null
        throw err
      })
  }
  return countiesStorePromise
}

/** 静态索引已就绪时同步执行内存查询，避免筛选与滑块拖动产生闪烁或延迟 */
export function queryCountiesSync(
  params: Record<string, string | number | undefined>,
): ListResponse | null {
  if (!countiesStoreCache) return null
  const parsed = parseCountyQuery(params)
  return queryCountiesList(countiesStoreCache, parsed)
}

function loadMeta(): Promise<MetaInfo> {
  if (!metaPromise) {
    metaPromise = getJson<MetaInfo>("/data/meta.json").catch((err: unknown) => {
      metaPromise = null
      throw err
    })
  }
  return metaPromise
}

function loadSources(): Promise<{ total: number; items: SourceInfo[] }> {
  if (!sourcesPromise) {
    sourcesPromise = getJson<{ total: number; items: SourceInfo[] }>("/data/sources.json").catch((err: unknown) => {
      sourcesPromise = null
      throw err
    })
  }
  return sourcesPromise
}

function loadDistributions(): Promise<Record<string, Distribution>> {
  if (!distributionsPromise) {
    distributionsPromise = getJson<Record<string, Distribution>>("/data/distributions.json").catch((err: unknown) => {
      distributionsPromise = null
      throw err
    })
  }
  return distributionsPromise
}

function loadClusters(): Promise<ClustersResponse> {
  if (!clustersPromise) {
    clustersPromise = getJson<ClustersResponse>("/data/clusters.json").catch((err: unknown) => {
      clustersPromise = null
      throw err
    })
  }
  return clustersPromise
}

function loadDetailPayload(code: string): Promise<CountyDetailPayload> {
  let pending = detailPromiseCache.get(code)
  if (!pending) {
    pending = getJson<CountyDetailPayload>(`/data/detail/${encodeURIComponent(code)}.json`).catch((err: unknown) => {
      detailPromiseCache.delete(code)
      throw err
    })
    detailPromiseCache.set(code, pending)
  }
  return pending
}

export async function fetchCounties(
  params: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<ListResponse> {
  throwIfAborted(signal)
  const parsed = parseCountyQuery(params)
  const store = await withAbortSignal(loadCountiesStore(), signal)
  throwIfAborted(signal)
  return queryCountiesList(store, parsed)
}

export async function fetchScoredPool(
  params: Record<string, string | number | undefined> = {},
  signal?: AbortSignal,
): Promise<CountyItem[]> {
  throwIfAborted(signal)
  const parsed = parseCountyQuery(params)
  const store = await withAbortSignal(loadCountiesStore(), signal)
  throwIfAborted(signal)
  return queryAllScoredCounties(store, parsed)
}

export async function fetchPoints(
  params: Record<string, string | number | undefined> = {},
  signal?: AbortSignal,
): Promise<{ points: MapPoint[] }> {
  throwIfAborted(signal)
  const parsed = parseCountyQuery(params)
  const store = await withAbortSignal(loadCountiesStore(), signal)
  throwIfAborted(signal)
  return queryCountyPoints(store, parsed)
}

export async function fetchDetail(code: string, signal?: AbortSignal): Promise<CountyDetail> {
  throwIfAborted(signal)
  if (!code || code.length > 32) {
    throw new ApiError("未找到该县级单元", 404)
  }
  const [store, sourcesResp] = await withAbortSignal(
    Promise.all([loadCountiesStore(), loadSources()]),
    signal,
  )
  const base = store.byCode.get(code)
  if (!base) {
    throw new ApiError("未找到该县级单元", 404)
  }
  const detailJson = await withAbortSignal(loadDetailPayload(code), signal)
  throwIfAborted(signal)
  return {
    ...buildCountyDetail(base, detailJson, sourcesResp.items),
    metric_ranks: computeCountyMetricRanks(store, base),
  }
}

export async function fetchMeta(signal?: AbortSignal): Promise<MetaInfo> {
  return withAbortSignal(loadMeta(), signal)
}

export async function fetchDistributions(signal?: AbortSignal): Promise<Record<string, Distribution>> {
  return withAbortSignal(loadDistributions(), signal)
}

export async function fetchClusters(signal?: AbortSignal): Promise<ClustersResponse> {
  return withAbortSignal(loadClusters(), signal)
}

export async function fetchSources(signal?: AbortSignal): Promise<{ total: number; items: SourceInfo[] }> {
  return withAbortSignal(loadSources(), signal)
}
