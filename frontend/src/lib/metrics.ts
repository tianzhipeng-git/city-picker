// 指标元数据: 中文名/单位/格式化

export interface MetricMeta {
  key: string
  label: string
  unit: string
  fmt?: (v: number | null) => string
}

const num = (digits = 0) => (v: number | null) =>
  v === null || Number.isNaN(v) ? "—" : v.toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits })

export const METRICS: Record<string, MetricMeta> = {
  lying_index: { key: "lying_index", label: "躺平指数", unit: "分", fmt: num(1) },
  weighted_index: { key: "weighted_index", label: "躺平指数(自定义)", unit: "分", fmt: num(1) },
  score_winter: { key: "score_winter", label: "冬季温暖度", unit: "分", fmt: num(1) },
  score_summer: { key: "score_summer", label: "夏季凉爽度", unit: "分", fmt: num(1) },
  score_comfort: { key: "score_comfort", label: "全年舒适度", unit: "分", fmt: num(1) },
  score_scale: { key: "score_scale", label: "规模适宜度", unit: "分", fmt: num(1) },
  temp_annual: { key: "temp_annual", label: "年均气温", unit: "°C", fmt: num(1) },
  temp_jan: { key: "temp_jan", label: "1月均温", unit: "°C", fmt: num(1) },
  temp_jul: { key: "temp_jul", label: "7月均温", unit: "°C", fmt: num(1) },
  temp_extreme_hot: { key: "temp_extreme_hot", label: "极端高温(98分位)", unit: "°C", fmt: num(1) },
  temp_extreme_cold: { key: "temp_extreme_cold", label: "极端低温(2分位)", unit: "°C", fmt: num(1) },
  precip_annual: { key: "precip_annual", label: "年降水量", unit: "mm", fmt: num(0) },
  precip_days: { key: "precip_days", label: "年降水天数", unit: "天", fmt: num(0) },
  sunshine_hours: { key: "sunshine_hours", label: "年日照时数", unit: "小时", fmt: num(0) },
  comfort_days: { key: "comfort_days", label: "舒适天数", unit: "天/年", fmt: num(0) },
  hot_days: { key: "hot_days", label: "炎热天数(≥30°C)", unit: "天/年", fmt: num(0) },
  cold_days: { key: "cold_days", label: "严寒天数(≤0°C)", unit: "天/年", fmt: num(0) },
  population: { key: "population", label: "人口", unit: "人", fmt: (v) => v === null ? "—" : `${(v / 10000).toFixed(1)}万` },
  area_km2: { key: "area_km2", label: "面积", unit: "km²", fmt: num(0) },
  pop_density: { key: "pop_density", label: "人口密度", unit: "人/km²", fmt: num(1) },
  gdp_pc_city: { key: "gdp_pc_city", label: "人均GDP(属地级市)", unit: "元", fmt: (v) => v === null ? "—" : `${(v / 10000).toFixed(1)}万` },
  chain_stores: { key: "chain_stores", label: "连锁门店数", unit: "家", fmt: num(0) },
  hospitals: { key: "hospitals", label: "医院数", unit: "家", fmt: num(0) },
  rail_stations: { key: "rail_stations", label: "火车站数", unit: "个", fmt: num(0) },
  nearest_airport_km: { key: "nearest_airport_km", label: "最近机场距离", unit: "km", fmt: num(0) },
  attractions: { key: "attractions", label: "公园/博物馆/景区", unit: "处", fmt: num(0) },
}

export function fmtMetric(key: string, v: number | null): string {
  const m = METRICS[key]
  if (!m) return v === null ? "—" : String(v)
  return m.fmt ? m.fmt(v) : String(v)
}

export const SORT_OPTIONS = [
  { value: "lying_index", label: "躺平指数" },
  { value: "temp_jan", label: "1月均温(冬季温暖)" },
  { value: "temp_jul", label: "7月均温(夏季凉爽, 升序)" },
  { value: "comfort_days", label: "舒适天数" },
  { value: "sunshine_hours", label: "日照时数" },
  { value: "precip_annual", label: "年降水量" },
  { value: "population", label: "人口" },
  { value: "gdp_pc_city", label: "人均GDP(地级市口径)" },
  { value: "chain_stores", label: "连锁门店数(商业活力)" },
  { value: "hospitals", label: "医院数" },
  { value: "nearest_airport_km", label: "最近机场距离(升序)" },
]

// 范围筛选控件定义: param 前缀与后端 {metric}_min/_max 对齐
export interface RangeFilterDef {
  metric: string
  label: string
  min: number
  max: number
  step: number
  unit: string
  bound: "min" | "max" | "both"
  hint: string
}

export const RANGE_FILTERS: RangeFilterDef[] = [
  { metric: "temp_jan", label: "1月均温 ≥", min: -30, max: 25, step: 1, unit: "°C", bound: "min", hint: "冬天怕冷就往右拉" },
  { metric: "temp_jul", label: "7月均温 ≤", min: 15, max: 35, step: 1, unit: "°C", bound: "max", hint: "夏天怕热就往左拉" },
  { metric: "comfort_days", label: "舒适天数 ≥", min: 0, max: 330, step: 10, unit: "天", bound: "min", hint: "日均温 15-26°C 的天数" },
  { metric: "sunshine_hours", label: "日照时数 ≥", min: 0, max: 3400, step: 100, unit: "小时", bound: "min", hint: "" },
  { metric: "precip_annual", label: "年降水量 ≥", min: 0, max: 2500, step: 100, unit: "mm", bound: "min", hint: "" },
  { metric: "population", label: "人口规模 ≥", min: 0, max: 300, step: 5, unit: "万人", bound: "min", hint: "过滤掉太小的县城" },
  { metric: "gdp_pc_city", label: "人均GDP ≥", min: 0, max: 20, step: 1, unit: "万元", bound: "min", hint: "属地级市口径(2024)" },
  { metric: "chain_stores", label: "连锁门店 ≥", min: 0, max: 200, step: 5, unit: "家", bound: "min", hint: "蜜雪/瑞幸/KFC 等 OSM 口径" },
  { metric: "hospitals", label: "医院数 ≥", min: 0, max: 100, step: 5, unit: "家", bound: "min", hint: "OSM 口径" },
  { metric: "nearest_airport_km", label: "最近机场 ≤", min: 0, max: 500, step: 25, unit: "km", bound: "max", hint: "交通可达性" },
]

// 躺平指数 → 颜色(绿高红低)
export function scoreColor(score: number | null): string {
  if (score === null) return "#9ca3af"
  const t = Math.max(0, Math.min(1, score / 100))
  const hue = t * 130 // 0 红 → 130 绿
  return `hsl(${hue}, 65%, 45%)`
}
