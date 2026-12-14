// 县域详情指标全国排位分档计算（基于已加载的全量县域静态表，零额外请求）
import type { CountiesStore, CountyFullRow } from "./staticDb.ts"

export type MetricRankTier = "top1" | "top3" | "top5" | "top10" | "top20" | "below_median"
export type MetricDirection = "higher" | "lower"

export const METRIC_RANK_LABELS: Record<MetricRankTier, string> = {
  top1: "Top 1%",
  top3: "Top 3%",
  top5: "Top 5%",
  top10: "Top 10%",
  top20: "Top 20%",
  below_median: "低于中位值",
}

// 与 metrics.ts fmtMetric 保持一致：OSM/Wikidata 存量线索 0 表示“未收录”，不参与优劣排位
const ZERO_UNRECORDED_KEYS = new Set<string>([
  "hospitals",
  "chain_stores",
  "attractions",
  "rail_stations",
])

// 与 04_compute_metrics.py 对齐：全国全量官方名录未命中县在全量基准分布中计 0（但空值本身不展示徽章）
const CATALOG_ZERO_IF_NULL_KEYS = new Set<string>([
  "scenic_5a",
  "scenic_4a_plus",
  "scenic_a_count",
  "heritage_count",
  "food_heritage_count",
  "gi_products",
  "traditional_villages",
])

const MIN_SAMPLE_SIZE = 30

// 单调优劣方向定义（与 backend/pipeline/04_compute_metrics.py 方向对齐；中性规模/地理指标不列入）
export const METRIC_DIRECTIONS: Record<string, MetricDirection> = {
  // 数值越大越优 ("higher")
  aqi_good_days: "higher",
  aqi_good_pct: "higher",
  comfort_days: "higher",
  sunshine_hours: "higher",
  temp_jan: "higher",
  temp_extreme_cold: "higher",
  gdp_county: "higher",
  gdp_pc_county: "higher",
  gdp_pc_city: "higher",
  disp_income_urban_county: "higher",
  fiscal_rev_county: "higher",
  deposit_county: "higher",
  hospital_beds_county: "higher",
  chain_stores: "higher",
  ntl_dn_city: "higher",
  osm_completeness: "higher",
  urban_rate_county: "higher",
  urban_rate_city: "higher",
  tertiary_hospitals: "higher",
  hospitals: "higher",
  rail_stations: "higher",
  hsr_daily_trains: "higher",
  hsr_direct_cities: "higher",
  airport_throughput_pax: "higher",
  scenic_5a: "higher",
  scenic_4a_plus: "higher",
  scenic_a_count: "higher",
  heritage_count: "higher",
  food_heritage_count: "higher",
  gi_products: "higher",
  traditional_villages: "higher",
  attractions: "higher",
  lying_index: "higher",
  score_climate: "higher",
  score_climate_winter: "higher",
  score_climate_summer: "higher",
  score_medical: "higher",
  score_transport: "higher",
  score_cost: "higher",
  score_livability: "higher",
  score_safety: "higher",

  // 数值越小越优 ("lower")
  pm25_chap: "lower",
  pm25_annual: "lower",
  cnemc_station_dist_km: "lower",
  muggy_days: "lower",
  damp_cold_days: "lower",
  hot_days: "lower",
  cold_days: "lower",
  temp_jul: "lower",
  temp_extreme_hot: "lower",
  heatwave_days: "lower",
  heavy_rain_days: "lower",
  dry_spell_days: "lower",
  housing_price_county: "lower",
  new_housing_price_county: "lower",
  housing_price_city: "lower",
  hsr_distance_km: "lower",
  hsr_drive_min: "lower",
  rail_distance_km: "lower",
  airport_distance_km: "lower",
  airport_drive_min: "lower",
  highway_distance_km: "lower",
  highway_drive_min: "lower",
  nearest_airport_km: "lower",
  tertiary_hospital_km: "lower",
  relief_5km_m: "lower",
  seismic_intensity: "lower",
  seismic_pga: "lower",
  typhoon_count_50y: "lower",
  typhoon_max_wind_ms: "lower",
  eq_count_50y: "lower",
}

interface MetricRefDist {
  vals: Float64Array
  median: number
  direction: MetricDirection
  zeroUnrecorded: boolean
}

const storeDistCache = new WeakMap<CountiesStore, Map<string, MetricRefDist>>()

function lowerBound(vals: Float64Array, target: number): number {
  let lo = 0
  let hi = vals.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (vals[mid] < target) lo = mid + 1
    else hi = mid
  }
  return lo
}

function upperBound(vals: Float64Array, target: number): number {
  let lo = 0
  let hi = vals.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (vals[mid] <= target) lo = mid + 1
    else hi = mid
  }
  return lo
}

function getMetricRefDists(store: CountiesStore): Map<string, MetricRefDist> {
  const cached = storeDistCache.get(store)
  if (cached) return cached

  const dists = new Map<string, MetricRefDist>()
  const rows = store.rows
  const rowCount = rows.length

  for (const [key, direction] of Object.entries(METRIC_DIRECTIONS)) {
    const zeroUnrecorded = ZERO_UNRECORDED_KEYS.has(key)
    const catalogZeroIfNull = CATALOG_ZERO_IF_NULL_KEYS.has(key)
    const buf: number[] = []
    let finiteCount = 0
    for (let i = 0; i < rowCount; i++) {
      const raw = rows[i][key]
      if (typeof raw === "number" && Number.isFinite(raw)) {
        if (zeroUnrecorded && raw <= 0) continue
        finiteCount++
        buf.push(raw)
      } else if (catalogZeroIfNull) {
        buf.push(0)
      }
    }
    if (finiteCount === 0 || buf.length < MIN_SAMPLE_SIZE) continue

    const vals = new Float64Array(buf)
    vals.sort()
    const n = vals.length
    const mid = n >>> 1
    const median = n % 2 === 1 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2
    dists.set(key, { vals, median, direction, zeroUnrecorded })
  }

  storeDistCache.set(store, dists)
  return dists
}

function evaluateTier(dist: MetricRefDist, v: number): MetricRankTier | undefined {
  if (dist.zeroUnrecorded && v <= 0) return undefined
  const n = dist.vals.length
  if (n < MIN_SAMPLE_SIZE) return undefined

  // 并列安全计数：包含所有“至少同样优”的样本，防止离散/零膨胀指标误判 Top 1%
  const atLeastAsGood =
    dist.direction === "higher" ? n - lowerBound(dist.vals, v) : upperBound(dist.vals, v)
  const pct = (atLeastAsGood / n) * 100

  if (pct <= 1) return "top1"
  if (pct <= 3) return "top3"
  if (pct <= 5) return "top5"
  if (pct <= 10) return "top10"
  if (pct <= 20) return "top20"

  if (dist.direction === "higher" ? v < dist.median : v > dist.median) {
    return "below_median"
  }
  return undefined
}

export function computeCountyMetricRanks(
  store: CountiesStore,
  row: CountyFullRow,
): Record<string, MetricRankTier> {
  const dists = getMetricRefDists(store)
  const ranks: Record<string, MetricRankTier> = {}

  for (const [key, dist] of dists) {
    const raw = row[key]
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue
    const tier = evaluateTier(dist, raw)
    if (tier) ranks[key] = tier
  }
  return ranks
}
