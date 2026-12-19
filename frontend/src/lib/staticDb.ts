// 纯前端静态索引解码与内存查询引擎（对齐离线 SQLite 评分与筛选语义）
import { DEFAULT_WEIGHTS, type ClimateMode, type Weights } from "./filters.ts"
import type {
  CountyDetail,
  CountyItem,
  ListResponse,
  MapPoint,
  Observation,
  SimilarCountyItem,
  SourceInfo,
} from "./api.ts"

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

export interface ColumnarCountiesPayload {
  columns: string[]
  rows: unknown[][]
}

export interface CountyDetailPayload {
  monthly_climate: { month: number; temp: number; precip: number }[]
  similar_climate: SimilarCountyItem[]
  similar_alt: SimilarCountyItem[]
  observations: Observation[]
}

export type CountyFullRow = Omit<
  CountyDetail,
  "weighted_index" | "observations" | "source_notes" | "monthly_climate" | "similar_climate" | "similar_alt"
> &
  Record<string, unknown>

export interface CountiesStore {
  rows: CountyFullRow[]
  byCode: Map<string, CountyFullRow>
}

interface RangeFilterPredicate {
  metric: string
  op: "min" | "max"
  value: number
}

export interface ParsedCountyQuery {
  q: string
  qLower: string
  provinces: Set<string>
  type: string
  climateMode: ClimateMode
  page: number
  pageSize: number
  weights: Weights
  clusterId: number | null
  paretoOnly: boolean
  rangeFilters: RangeFilterPredicate[]
  sort: string
  order: "asc" | "desc"
}

const CLIMATE_SCORE_COLUMN: Record<ClimateMode, keyof CountyItem> = {
  all: "score_climate",
  winter: "score_climate_winter",
  summer: "score_climate_summer",
}

const WEIGHT_KEYS: readonly (keyof Weights)[] = [
  "w_climate",
  "w_medical",
  "w_transport",
  "w_cost",
  "w_livability",
  "w_safety",
]

export const QUERYABLE_METRICS = new Set<string>([
  "temp_annual", "temp_jan", "temp_jul", "temp_extreme_hot", "temp_extreme_cold",
  "precip_annual", "precip_days", "sunshine_hours", "comfort_days", "hot_days", "cold_days",
  "population", "area_km2", "pop_density",
  "score_climate", "score_climate_winter", "score_climate_summer",
  "score_medical", "score_transport", "score_cost", "score_livability", "score_safety",
  "lying_index", "osm_completeness",
  "hospitals", "rail_stations", "nearest_airport_km", "attractions",
  "chain_stores", "gdp_pc_city", "gdp_county",
  "eq_count_50y", "eq_max_magnitude", "airport_distance_km",
  "heatwave_days", "heavy_rain_days", "dry_spell_days", "elevation_m", "relief_5km_m",
  "pm25_chap", "pm25_annual", "aqi_good_days", "aqi_good_pct", "cnemc_station_dist_km",
  "humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days",
  "precip_days_station", "heatwave_days_station", "heavy_rain_days_station",
  "dry_spell_days_station", "humidity_station", "wmo_station_dist_km",
  "housing_price_county", "new_housing_price_county", "housing_price_city",
  "pop_census7", "pop_resident_wan", "aging_rate_65_county", "aging_rate_65_city",
  "urban_rate_county", "urban_rate_city", "gdp_pc_county",
  "disp_income_urban_county", "fiscal_rev_county", "deposit_county",
  "hospital_beds_county", "ntl_dn_city",
  "rail_distance_km", "hsr_distance_km", "hsr_drive_min", "hsr_daily_trains", "hsr_direct_cities",
  "airport_drive_min", "airport_throughput_pax", "highway_distance_km", "highway_drive_min",
  "tertiary_hospitals", "tertiary_hospital_km",
  "typhoon_count_50y", "typhoon_max_wind_ms", "seismic_intensity", "seismic_pga",
  "scenic_5a", "scenic_4a_plus", "scenic_a_count",
  "heritage_count", "food_heritage_count", "gi_products", "traditional_villages",
])

function parseInsightTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((x): x is string => typeof x === "string")
  if (typeof raw === "string" && raw) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string")
    } catch {
      return []
    }
  }
  return []
}

export function decodeCountiesPayload(payload: ColumnarCountiesPayload): CountiesStore {
  if (!payload || !Array.isArray(payload.columns) || !Array.isArray(payload.rows)) {
    throw new ApiError("县域静态索引格式无效", 500)
  }
  const cols = payload.columns
  const colCount = cols.length
  const rows: CountyFullRow[] = new Array(payload.rows.length)

  for (let i = 0; i < payload.rows.length; i++) {
    const tuple = payload.rows[i]
    const obj: Record<string, unknown> = {}
    for (let c = 0; c < colCount; c++) {
      obj[cols[c]] = tuple[c] ?? null
    }
    obj.insight_tags = parseInsightTags(obj.insight_tags)
    rows[i] = obj as CountyFullRow
  }

  rows.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
  const byCode = new Map<string, CountyFullRow>()
  for (const row of rows) {
    byCode.set(row.code, row)
  }
  return { rows, byCode }
}

export function normalizeWeights(rawWeights: Record<keyof Weights, number>): Weights {
  let total = 0
  for (const k of WEIGHT_KEYS) {
    const v = rawWeights[k]
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      throw new ApiError("权重必须是有限非负数", 400)
    }
    total += v
  }
  if (!Number.isFinite(total) || total <= 0) {
    throw new ApiError("至少保留一个正权重，且权重总和必须有限", 400)
  }
  return {
    w_climate: rawWeights.w_climate / total,
    w_medical: rawWeights.w_medical / total,
    w_transport: rawWeights.w_transport / total,
    w_cost: rawWeights.w_cost / total,
    w_livability: rawWeights.w_livability / total,
    w_safety: rawWeights.w_safety / total,
  }
}

export function computeWeightedIndex(
  row: CountyFullRow,
  weights: Weights,
  climateMode: ClimateMode = "all",
): number | null {
  const climateCol = CLIMATE_SCORE_COLUMN[climateMode]
  const pairs: [number, unknown][] = [
    [weights.w_climate, row[climateCol]],
    [weights.w_medical, row.score_medical],
    [weights.w_transport, row.score_transport],
    [weights.w_cost, row.score_cost],
    [weights.w_livability, row.score_livability],
    [weights.w_safety, row.score_safety],
  ]

  let numerator = 0
  let denominator = 0
  for (const [w, rawVal] of pairs) {
    if (w > 0) {
      const hasVal = typeof rawVal === "number" && Number.isFinite(rawVal)
      numerator += w * (hasVal ? rawVal : 0)
      if (hasVal) denominator += w
    }
  }
  return denominator === 0 ? null : Math.round((numerator / denominator) * 10) / 10
}

function readRawParam(
  params: Record<string, string | number | undefined>,
  key: string,
): string | undefined {
  const val = params[key]
  if (val === undefined || val === null || val === "") return undefined
  return String(val)
}

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^-?\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isSafeInteger(num) ? num : null
}

function parseStrictFloat(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

export function parseCountyQuery(
  params: Record<string, string | number | undefined> = {},
): ParsedCountyQuery {
  const q = (readRawParam(params, "q") ?? "").trim()
  if (q.length > 100) {
    throw new ApiError("搜索关键词不能超过 100 个字符", 400)
  }

  const rawProvinces = readRawParam(params, "provinces") ?? readRawParam(params, "province") ?? ""
  const provinces = new Set(
    rawProvinces
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  )
  const type = readRawParam(params, "type") ?? ""
  const sort = readRawParam(params, "sort") ?? "lying_index"
  const orderRaw = (readRawParam(params, "order") ?? "desc").toLowerCase()

  const climateModeRaw = readRawParam(params, "climate_mode") ?? "all"
  if (climateModeRaw !== "all" && climateModeRaw !== "winter" && climateModeRaw !== "summer") {
    throw new ApiError(`不支持的 climate_mode: ${climateModeRaw}`, 400)
  }

  const rawPage = readRawParam(params, "page")
  const rawPageSize = readRawParam(params, "page_size")
  const page = rawPage === undefined ? 1 : parseStrictInt(rawPage)
  const parsedPageSize = rawPageSize === undefined ? 50 : parseStrictInt(rawPageSize)
  if (page === null || parsedPageSize === null || page < 1 || page > 1_000_000 || parsedPageSize < 1) {
    throw new ApiError("page/page_size 必须是正整数，page 不超过 1000000", 400)
  }
  const pageSize = Math.min(500, parsedPageSize)

  const rawWeights = {} as Record<keyof Weights, number>
  for (const k of WEIGHT_KEYS) {
    const raw = readRawParam(params, k)
    if (raw === undefined) {
      rawWeights[k] = DEFAULT_WEIGHTS[k]
    } else {
      const parsed = parseStrictFloat(raw)
      if (parsed === null) throw new ApiError("权重必须是有限非负数", 400)
      rawWeights[k] = parsed
    }
  }
  const weights = normalizeWeights(rawWeights)

  let clusterId: number | null = null
  const rawCluster = readRawParam(params, "cluster_id")
  if (rawCluster !== undefined) {
    const trimmed = rawCluster.trim()
    if (!/^[0-6]$/.test(trimmed)) {
      throw new ApiError("cluster_id 必须是 0..6 的整数", 400)
    }
    clusterId = Number(trimmed)
  }

  const rawPareto = (readRawParam(params, "pareto_only") ?? "").trim().toLowerCase()
  let paretoOnly = false
  if (rawPareto === "1" || rawPareto === "true") {
    paretoOnly = true
  } else if (rawPareto !== "" && rawPareto !== "0" && rawPareto !== "false") {
    throw new ApiError("pareto_only 仅支持 true/false/1/0", 400)
  }

  const rangeFilters: RangeFilterPredicate[] = []
  for (const [key, rawVal] of Object.entries(params)) {
    if (rawVal === undefined || rawVal === null || rawVal === "") continue
    const isMin = key.endsWith("_min")
    const isMax = key.endsWith("_max")
    if (!isMin && !isMax) continue
    const metric = key.slice(0, -4)
    if (!QUERYABLE_METRICS.has(metric)) {
      throw new ApiError(`不支持的筛选指标: ${metric}`, 400)
    }
    const num = parseStrictFloat(String(rawVal))
    if (num === null) {
      throw new ApiError(`${key} 必须是数值`, 400)
    }
    rangeFilters.push({ metric, op: isMin ? "min" : "max", value: num })
  }

  if (sort !== "weighted" && sort !== "lying_index" && !QUERYABLE_METRICS.has(sort)) {
    throw new ApiError(`不支持的排序字段: ${sort}`, 400)
  }
  if (orderRaw !== "asc" && orderRaw !== "desc") {
    throw new ApiError("order 仅支持 asc/desc", 400)
  }

  return {
    q,
    qLower: q.toLowerCase(),
    provinces,
    type,
    climateMode: climateModeRaw,
    page,
    pageSize,
    weights,
    clusterId,
    paretoOnly,
    rangeFilters,
    sort,
    order: orderRaw,
  }
}

function filterCountyRows(rows: CountyFullRow[], q: ParsedCountyQuery): CountyFullRow[] {
  return rows.filter((row) => {
    if (q.q) {
      const hit =
        row.code === q.q ||
        (typeof row.name === "string" && row.name.toLowerCase().includes(q.qLower)) ||
        (typeof row.city_name === "string" && row.city_name.toLowerCase().includes(q.qLower)) ||
        (typeof row.province_name === "string" && row.province_name.toLowerCase().includes(q.qLower))
      if (!hit) return false
    }
    if (q.provinces.size > 0 && !q.provinces.has(row.province_name)) return false
    if (q.type && row.type !== q.type) return false
    if (q.clusterId !== null && row.cluster_id !== q.clusterId) return false
    if (q.paretoOnly && row.is_pareto !== 1) return false

    for (let i = 0; i < q.rangeFilters.length; i++) {
      const rf = q.rangeFilters[i]
      const val = row[rf.metric]
      if (typeof val !== "number" || !Number.isFinite(val)) return false
      if (rf.op === "min" ? val < rf.value : val > rf.value) return false
    }
    return true
  })
}

function compareMetricNullsLast(
  aVal: unknown,
  bVal: unknown,
  aCode: string,
  bCode: string,
  order: "asc" | "desc",
): number {
  const aValid = typeof aVal === "number" && Number.isFinite(aVal)
  const bValid = typeof bVal === "number" && Number.isFinite(bVal)
  if (!aValid && !bValid) return aCode < bCode ? -1 : aCode > bCode ? 1 : 0
  if (!aValid) return 1
  if (!bValid) return -1
  if (aVal !== bVal) return order === "asc" ? aVal - bVal : bVal - aVal
  return aCode < bCode ? -1 : aCode > bCode ? 1 : 0
}

export function queryCountiesList(store: CountiesStore, q: ParsedCountyQuery): ListResponse {
  const filtered = filterCountyRows(store.rows, q)
  const total = filtered.length
  const start = (q.page - 1) * q.pageSize
  const end = start + q.pageSize

  let items: CountyItem[]
  if (q.sort === "weighted" || q.sort === "lying_index") {
    const scored = filtered.map((row) => ({
      row,
      weighted: computeWeightedIndex(row, q.weights, q.climateMode),
    }))
    scored.sort((a, b) =>
      compareMetricNullsLast(a.weighted, b.weighted, a.row.code, b.row.code, q.order),
    )
    items = scored.slice(start, end).map(({ row, weighted }) => ({
      ...(row as unknown as CountyItem),
      weighted_index: weighted,
    }))
  } else {
    const sorted = filtered.slice()
    sorted.sort((a, b) =>
      compareMetricNullsLast(a[q.sort], b[q.sort], a.code, b.code, q.order),
    )
    items = sorted.slice(start, end).map((row) => ({
      ...(row as unknown as CountyItem),
      weighted_index: computeWeightedIndex(row, q.weights, q.climateMode),
    }))
  }

  return {
    total,
    page: q.page,
    page_size: q.pageSize,
    weights: { ...q.weights },
    climate_mode: q.climateMode,
    items,
  }
}

export function queryAllScoredCounties(
  store: CountiesStore,
  q: ParsedCountyQuery,
): CountyItem[] {
  const filtered = filterCountyRows(store.rows, q)
  return filtered.map((row) => ({
    ...(row as unknown as CountyItem),
    weighted_index: computeWeightedIndex(row, q.weights, q.climateMode),
  }))
}

export function queryCountyPoints(
  store: CountiesStore,
  q: ParsedCountyQuery,
): { points: MapPoint[] } {
  const filtered = filterCountyRows(store.rows, q)
  const points: MapPoint[] = []

  for (const row of filtered) {
    if (typeof row.lat !== "number" || !Number.isFinite(row.lat)) continue
    if (typeof row.lng !== "number" || !Number.isFinite(row.lng)) continue
    points.push({
      code: row.code,
      name: row.name,
      lat: row.lat,
      lng: row.lng,
      lying_index: computeWeightedIndex(row, q.weights, q.climateMode),
      cluster_id: row.cluster_id ?? null,
      is_pareto: row.is_pareto ?? null,
    })
  }
  return { points }
}

export function buildCountyDetail(
  base: CountyFullRow,
  detail: CountyDetailPayload,
  sources: SourceInfo[],
): CountyDetail {
  return {
    ...(base as unknown as CountyDetail),
    weighted_index: base.lying_index ?? null,
    monthly_climate: Array.isArray(detail.monthly_climate) ? detail.monthly_climate : [],
    similar_climate: Array.isArray(detail.similar_climate) ? detail.similar_climate : [],
    similar_alt: Array.isArray(detail.similar_alt) ? detail.similar_alt : [],
    observations: Array.isArray(detail.observations) ? detail.observations : [],
    source_notes: Array.isArray(sources) ? sources : [],
  }
}
