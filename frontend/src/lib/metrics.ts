// 指标元数据: 中文名/单位/格式化/六维评分配置与范围筛选定义
import type { ClimateMode } from "@/lib/filters"

export interface MetricMeta {
  key: string
  label: string
  unit: string
  fmt?: (v: number | null) => string
}

const num =
  (digits = 0) =>
  (v: number | null) =>
    v == null || Number.isNaN(v)
      ? "—"
      : v.toLocaleString("zh-CN", { maximumFractionDigits: digits, minimumFractionDigits: digits })

const wan = (v: number | null) => (v == null || Number.isNaN(v) ? "—" : `${(v / 10000).toFixed(1)}万`)

export const SIX_DIMENSIONS = [
  {
    weightKey: "w_climate",
    scoreKey: "score_climate",
    label: "气候与呼吸体感",
    short: "气候",
    hint: "主要关联：1月/7月均温、舒适天数、年湿度、桑拿/湿冷天数、热浪天数、PM2.5 与县城驻地海拔。",
  },
  {
    weightKey: "w_medical",
    scoreKey: "score_medical",
    label: "医疗安全感",
    short: "医疗",
    hint: "主要关联：最近三甲医院距离、本县三甲医院数，以及每千人医疗床位数（床位÷常住人口）。",
  },
  {
    weightKey: "w_transport",
    scoreKey: "score_transport",
    label: "交通连接度",
    short: "交通",
    hint: "主要关联：候选高铁枢纽车次与直达城市数、航班机场年吞吐量、高速出入口可达性，以及实际驾车耗时。",
  },
  {
    weightKey: "w_cost",
    scoreKey: "score_cost",
    label: "居住性价比",
    short: "成本",
    hint: "主要关联：二手房/新房均价亲民度，以及常住人口规模（约 35 万适中县城最优）。",
  },
  {
    weightKey: "w_livability",
    scoreKey: "score_livability",
    label: "生活与风物丰盈度",
    short: "风物",
    hint: "主要关联：A/4A/5A 景区、地理标志产品、非遗与美食、传统村落，以及夜间灯光与连锁门店商业烟火。",
  },
  {
    weightKey: "w_safety",
    scoreKey: "score_safety",
    label: "灾害低暴露度",
    short: "安全",
    hint: "主要关联：抗震设防烈度/地震加速度、邻近地震次数、台风次数与最大风速、地形起伏度、暴雨与热浪天数。",
  },
] as const

export const FALLBACK_CLUSTER_COLORS = [
  "#0284c7",
  "#ea580c",
  "#16a34a",
  "#4f46e5",
  "#0891b2",
  "#b45309",
  "#24644f",
]

export function clusterColor(
  clusterId: number | null | undefined,
  clusters?: { cluster_id: number; color: string }[],
): string {
  if (clusterId == null) return "#6f7d74"
  const matched = clusters?.find((c) => c.cluster_id === clusterId)?.color
  return matched || FALLBACK_CLUSTER_COLORS[clusterId % FALLBACK_CLUSTER_COLORS.length] || "#24644f"
}

export function climateScoreByMode(
  item: { score_climate: number | null; score_climate_winter?: number | null; score_climate_summer?: number | null },
  mode: ClimateMode = "all",
): number | null {
  if (mode === "winter") return item.score_climate_winter ?? item.score_climate
  if (mode === "summer") return item.score_climate_summer ?? item.score_climate
  return item.score_climate
}

export const METRICS: Record<string, MetricMeta> = {
  // 六维正交评分与偏好指数
  lying_index: { key: "lying_index", label: "康养基准综合分", unit: "分", fmt: num(1) },
  weighted_index: { key: "weighted_index", label: "当前偏好匹配分", unit: "分", fmt: num(1) },
  score_climate: { key: "score_climate", label: "气候体感(全年均衡)", unit: "分", fmt: num(1) },
  score_climate_winter: { key: "score_climate_winter", label: "气候体感(冬季避寒)", unit: "分", fmt: num(1) },
  score_climate_summer: { key: "score_climate_summer", label: "气候体感(夏季避暑)", unit: "分", fmt: num(1) },
  score_medical: { key: "score_medical", label: "医疗安全感", unit: "分", fmt: num(1) },
  score_transport: { key: "score_transport", label: "交通连接度", unit: "分", fmt: num(1) },
  score_cost: { key: "score_cost", label: "居住性价比", unit: "分", fmt: num(1) },
  score_livability: { key: "score_livability", label: "生活与风物丰盈度", unit: "分", fmt: num(1) },
  score_safety: { key: "score_safety", label: "灾害低暴露度", unit: "分", fmt: num(1) },
  osm_completeness: { key: "osm_completeness", label: "商业地图完备度", unit: "", fmt: num(2) },

  // 地理地形
  elevation_m: { key: "elevation_m", label: "县城驻地海拔", unit: "m", fmt: num(0) },
  relief_5km_m: { key: "relief_5km_m", label: "5km地形起伏度", unit: "m", fmt: num(0) },
  area_km2: { key: "area_km2", label: "辖区面积", unit: "km²", fmt: num(0) },

  // 空气与温湿气候
  pm25_chap: { key: "pm25_chap", label: "年均PM2.5(CHAP 1km)", unit: "μg/m³", fmt: num(1) },
  pm25_annual: { key: "pm25_annual", label: "年均PM2.5(CAMS网格)", unit: "μg/m³", fmt: num(1) },
  aqi_good_days: { key: "aqi_good_days", label: "空气优良天数", unit: "天", fmt: num(0) },
  aqi_good_pct: { key: "aqi_good_pct", label: "空气优良率", unit: "%", fmt: num(1) },
  cnemc_station_dist_km: { key: "cnemc_station_dist_km", label: "最近国控空气站距离", unit: "km", fmt: num(1) },
  humidity_annual: { key: "humidity_annual", label: "年均相对湿度", unit: "%", fmt: num(1) },
  humidity_jan: { key: "humidity_jan", label: "1月平均湿度", unit: "%", fmt: num(1) },
  humidity_jul: { key: "humidity_jul", label: "7月平均湿度", unit: "%", fmt: num(1) },
  muggy_days: { key: "muggy_days", label: "湿热桑拿天数", unit: "天", fmt: num(1) },
  damp_cold_days: { key: "damp_cold_days", label: "冬季湿冷天数", unit: "天", fmt: num(1) },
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

  // 居住成本、人口与社会经济
  housing_price_county: { key: "housing_price_county", label: "二手房均价(县域原生)", unit: "元/㎡", fmt: num(0) },
  new_housing_price_county: { key: "new_housing_price_county", label: "新房均价(县域原生)", unit: "元/㎡", fmt: num(0) },
  housing_price_city: { key: "housing_price_city", label: "二手房均价(属地级市)", unit: "元/㎡", fmt: num(0) },
  pop_census7: { key: "pop_census7", label: "七普常住人口(2020)", unit: "人", fmt: wan },
  pop_resident_wan: { key: "pop_resident_wan", label: "近年公报常住人口", unit: "万人", fmt: num(1) },
  population: { key: "population", label: "人口(综合口径)", unit: "人", fmt: wan },
  pop_density: { key: "pop_density", label: "人口密度", unit: "人/km²", fmt: num(1) },
  aging_rate_65_county: { key: "aging_rate_65_county", label: "65岁+老龄化率(县域)", unit: "%", fmt: num(1) },
  aging_rate_65_city: { key: "aging_rate_65_city", label: "65岁+老龄化率(属地市)", unit: "%", fmt: num(1) },
  urban_rate_county: { key: "urban_rate_county", label: "城镇化率(县域)", unit: "%", fmt: num(1) },
  urban_rate_city: { key: "urban_rate_city", label: "城镇化率(属地市)", unit: "%", fmt: num(1) },
  gdp_county: { key: "gdp_county", label: "县域地区生产总值", unit: "亿元", fmt: num(1) },
  gdp_pc_county: { key: "gdp_pc_county", label: "人均GDP(县域原生)", unit: "元", fmt: wan },
  gdp_pc_city: { key: "gdp_pc_city", label: "人均GDP(属地级市)", unit: "元", fmt: wan },
  disp_income_urban_county: { key: "disp_income_urban_county", label: "城镇人均可支配收入", unit: "元", fmt: num(0) },
  fiscal_rev_county: { key: "fiscal_rev_county", label: "一般公共预算收入", unit: "亿元", fmt: num(1) },
  deposit_county: { key: "deposit_county", label: "金融机构存款余额", unit: "亿元", fmt: num(1) },
  hospital_beds_county: { key: "hospital_beds_county", label: "医疗机构床位数(县域)", unit: "张", fmt: num(0) },
  ntl_dn_city: { key: "ntl_dn_city", label: "夜间灯光均值(属地市)", unit: "DN", fmt: num(1) },
  chain_stores: { key: "chain_stores", label: "连锁门店数(OSM)", unit: "家", fmt: num(0) },

  // 交通与三甲医疗
  hsr_distance_km: { key: "hsr_distance_km", label: "最近高铁/动车站距离", unit: "km", fmt: num(1) },
  hsr_drive_min: { key: "hsr_drive_min", label: "优选高铁枢纽驾车耗时", unit: "分钟", fmt: num(0) },
  hsr_daily_trains: { key: "hsr_daily_trains", label: "高铁枢纽日均车次(G/D/C)", unit: "班", fmt: num(0) },
  hsr_direct_cities: { key: "hsr_direct_cities", label: "高铁枢纽直达城市数", unit: "城", fmt: num(0) },
  rail_distance_km: { key: "rail_distance_km", label: "最近客运火车站距离", unit: "km", fmt: num(1) },
  airport_distance_km: { key: "airport_distance_km", label: "航班机场直线距离", unit: "km", fmt: num(1) },
  airport_drive_min: { key: "airport_drive_min", label: "优选机场驾车耗时", unit: "分钟", fmt: num(0) },
  airport_throughput_pax: { key: "airport_throughput_pax", label: "优选机场年旅客吞吐量", unit: "人次", fmt: wan },
  highway_distance_km: { key: "highway_distance_km", label: "最近高速出入口距离", unit: "km", fmt: num(1) },
  highway_drive_min: { key: "highway_drive_min", label: "最近高速出入口驾车耗时", unit: "分钟", fmt: num(0) },
  nearest_airport_km: { key: "nearest_airport_km", label: "最近机场距离(旧口径)", unit: "km", fmt: num(0) },
  rail_stations: { key: "rail_stations", label: "火车站收录数(Wikidata)", unit: "个", fmt: num(0) },
  tertiary_hospitals: { key: "tertiary_hospitals", label: "本县三甲医院数", unit: "家", fmt: num(0) },
  tertiary_hospital_km: { key: "tertiary_hospital_km", label: "最近三甲医院距离", unit: "km", fmt: num(1) },
  hospitals: { key: "hospitals", label: "医院收录数(OSM)", unit: "家", fmt: num(0) },

  // 灾害安全
  seismic_intensity: { key: "seismic_intensity", label: "抗震设防烈度", unit: "度", fmt: num(0) },
  seismic_pga: { key: "seismic_pga", label: "设计基本地震加速度", unit: "g", fmt: num(2) },
  typhoon_count_50y: { key: "typhoon_count_50y", label: "50年台风经过次数", unit: "次", fmt: num(0) },
  typhoon_max_wind_ms: { key: "typhoon_max_wind_ms", label: "50年台风最大风速", unit: "m/s", fmt: num(1) },
  eq_count_50y: { key: "eq_count_50y", label: "50年邻近地震(M≥4.5)", unit: "次", fmt: num(0) },
  heatwave_days: { key: "heatwave_days", label: "年均热浪天数", unit: "天", fmt: num(1) },
  heavy_rain_days: { key: "heavy_rain_days", label: "年均暴雨天数", unit: "天", fmt: num(1) },
  dry_spell_days: { key: "dry_spell_days", label: "最长连续无雨", unit: "天", fmt: num(0) },

  // 文旅与地方风物
  scenic_5a: { key: "scenic_5a", label: "国家5A级景区数", unit: "家", fmt: num(0) },
  scenic_4a_plus: { key: "scenic_4a_plus", label: "4A及5A级景区数", unit: "家", fmt: num(0) },
  scenic_a_count: { key: "scenic_a_count", label: "A级旅游景区总数", unit: "家", fmt: num(0) },
  heritage_count: { key: "heritage_count", label: "国家级非遗项目数(1–5批)", unit: "项", fmt: num(0) },
  food_heritage_count: { key: "food_heritage_count", label: "饮食类非遗项目数", unit: "项", fmt: num(0) },
  gi_products: { key: "gi_products", label: "国家地理标志特产数", unit: "个", fmt: num(0) },
  traditional_villages: { key: "traditional_villages", label: "中国传统村落数", unit: "个", fmt: num(0) },
  attractions: { key: "attractions", label: "公园/博物馆/景区(OSM)", unit: "处", fmt: num(0) },
}

export function fmtMetric(key: string, v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—"
  if (["hospitals", "chain_stores", "attractions", "rail_stations"].includes(key) && v === 0) return "未收录"
  const m = METRICS[key]
  if (!m) return String(v)
  return m.fmt ? m.fmt(v) : String(v)
}

export const SORT_OPTIONS = [
  { value: "lying_index", label: "偏好匹配分" },
  { value: "score_climate", label: "气候体感评分" },
  { value: "score_medical", label: "医疗安全感评分" },
  { value: "score_transport", label: "交通连接度评分" },
  { value: "score_cost", label: "居住性价比评分" },
  { value: "score_livability", label: "风物丰盈度评分" },
  { value: "score_safety", label: "灾害低暴露评分" },
  { value: "elevation_m", label: "县城驻地海拔" },
  { value: "pm25_chap", label: "年均PM2.5(CHAP 1km)" },
  { value: "muggy_days", label: "湿热桑拿天数" },
  { value: "housing_price_county", label: "县域二手房均价" },
  { value: "hsr_distance_km", label: "最近高铁站距离" },
  { value: "hsr_drive_min", label: "高铁枢纽驾车耗时" },
  { value: "hsr_daily_trains", label: "高铁枢纽日均车次" },
  { value: "tertiary_hospital_km", label: "最近三甲医院距离" },
  { value: "airport_distance_km", label: "航班机场距离" },
  { value: "typhoon_count_50y", label: "50年台风经过次数" },
  { value: "eq_count_50y", label: "50年邻近地震次数" },
  { value: "scenic_a_count", label: "A级旅游景区总数" },
  { value: "traditional_villages", label: "中国传统村落数" },
  { value: "temp_jan", label: "1月均温(冬季温暖)" },
  { value: "temp_jul", label: "7月均温(夏季凉爽)" },
  { value: "comfort_days", label: "舒适天数" },
  { value: "pop_census7", label: "七普常住人口" },
  { value: "gdp_county", label: "县域GDP" },
]

export const DIMENSION_COLORS: Record<string, string> = {
  w_climate: "#24644f",
  w_medical: "#2f7d8b",
  w_transport: "#4f6d9a",
  w_cost: "#c48a3a",
  w_livability: "#7a689b",
  w_safety: "#4c8a62",
}

export interface RangeFilterDef {
  metric: string
  label: string
  min: number
  max: number
  step: number
  unit: string
  bound: "min" | "max" | "both"
  hint: string
  group: "climate" | "access" | "socio" | "hazard"
  presets?: { label: string; value: number }[]
}

export const RANGE_FILTERS: RangeFilterDef[] = [
  { metric: "temp_jan", label: "1月均温 ≥", min: -30, max: 25, step: 1, unit: "°C", bound: "min", hint: "冬天怕冷就往右拉", group: "climate", presets: [{ label: "5°C 温和", value: 5 }, { label: "10°C 暖冬", value: 10 }, { label: "15°C 温暖", value: 15 }] },
  { metric: "temp_jul", label: "7月均温 ≤", min: 15, max: 35, step: 1, unit: "°C", bound: "max", hint: "夏天怕热就往左拉", group: "climate", presets: [{ label: "22°C 极凉", value: 22 }, { label: "24°C 避暑", value: 24 }, { label: "27°C 适中", value: 27 }] },
  { metric: "comfort_days", label: "舒适天数 ≥", min: 0, max: 330, step: 10, unit: "天", bound: "min", hint: "日均温 15–26°C 的天数", group: "climate", presets: [{ label: "150天", value: 150 }, { label: "200天", value: 200 }, { label: "250天", value: 250 }] },
  { metric: "elevation_m", label: "驻地海拔 ≤", min: 0, max: 4500, step: 100, unit: "m", bound: "max", hint: "≥2500m进入高原缺氧关注线，心肺敏感建议≤2000m", group: "climate", presets: [{ label: "500m 平原", value: 500 }, { label: "1500m 舒适", value: 1500 }, { label: "2000m 线", value: 2000 }] },
  { metric: "pm25_chap", label: "年均PM2.5 ≤", min: 10, max: 80, step: 5, unit: "μg/m³", bound: "max", hint: "CHAP 1km卫星融合 · 国标二级≤35，一级优≤15", group: "climate", presets: [{ label: "15 一级优", value: 15 }, { label: "25 洁净", value: 25 }, { label: "35 国标", value: 35 }] },
  { metric: "muggy_days", label: "湿热桑拿天 ≤", min: 0, max: 200, step: 10, unit: "天", bound: "max", hint: "日均≥26°C且湿度≥75%，怕闷热往左拉", group: "climate", presets: [{ label: "0天 无桑拿", value: 0 }, { label: "20天", value: 20 }, { label: "40天", value: 40 }] },
  { metric: "damp_cold_days", label: "冬季湿冷天 ≤", min: 0, max: 80, step: 5, unit: "天", bound: "max", hint: "0~8°C且湿度≥75%，怕南方阴冷往左拉", group: "climate", presets: [{ label: "5天", value: 5 }, { label: "15天", value: 15 }, { label: "30天", value: 30 }] },
  { metric: "hsr_distance_km", label: "高铁站距离 ≤", min: 0, max: 200, step: 10, unit: "km", bound: "max", hint: "12306在营G/D/C停靠站球面直线距离", group: "access", presets: [{ label: "10km 本城", value: 10 }, { label: "30km 半小时", value: 30 }, { label: "60km", value: 60 }] },
  { metric: "tertiary_hospital_km", label: "三甲医院距离 ≤", min: 0, max: 300, step: 10, unit: "km", bound: "max", hint: "经空间核验三甲医院球面直线距离", group: "access", presets: [{ label: "10km 就近", value: 10 }, { label: "20km", value: 20 }, { label: "50km", value: 50 }] },
  { metric: "airport_distance_km", label: "航班机场距离 ≤", min: 0, max: 500, step: 25, unit: "km", bound: "max", hint: "OurAirports · 直线距离非驾车时间", group: "access", presets: [{ label: "50km", value: 50 }, { label: "100km", value: 100 }, { label: "150km", value: 150 }] },
  { metric: "highway_distance_km", label: "高速出入口距离 ≤", min: 0, max: 100, step: 5, unit: "km", bound: "max", hint: "最近高速公路出入口距离(OSM)", group: "access", presets: [{ label: "10km", value: 10 }, { label: "20km", value: 20 }] },
  { metric: "housing_price_county", label: "县域二手房均价 ≤", min: 2000, max: 50000, step: 1000, unit: "元/㎡", bound: "max", hint: "县区原生口径(启用后无样本冷门县会被排除)", group: "socio", presets: [{ label: "4千", value: 4000 }, { label: "6千", value: 6000 }, { label: "1万", value: 10000 }] },
  { metric: "population", label: "人口规模 ≥", min: 0, max: 300, step: 5, unit: "万人", bound: "min", hint: "过滤掉太小的县城", group: "socio", presets: [{ label: "20万", value: 20 }, { label: "50万", value: 50 }, { label: "100万", value: 100 }] },
  { metric: "gdp_pc_city", label: "属地市人均GDP ≥", min: 0, max: 20, step: 1, unit: "万元", bound: "min", hint: "属地级市口径(2024)", group: "socio", presets: [{ label: "6万", value: 6 }, { label: "10万", value: 10 }] },
  { metric: "chain_stores", label: "连锁门店 ≥", min: 0, max: 200, step: 5, unit: "家", bound: "min", hint: "蜜雪/瑞幸/KFC 等 OSM 口径", group: "socio", presets: [{ label: "10家", value: 10 }, { label: "30家", value: 30 }] },
  { metric: "hospitals", label: "医院收录数 ≥", min: 0, max: 100, step: 5, unit: "家", bound: "min", hint: "OSM 口径", group: "socio" },
  { metric: "typhoon_count_50y", label: "50年台风次数 ≤", min: 0, max: 60, step: 5, unit: "次", bound: "max", hint: "1975–2024 · 100km内热带风暴级及以上", group: "hazard", presets: [{ label: "0次 无台风", value: 0 }, { label: "5次", value: 5 }] },
  { metric: "seismic_intensity", label: "抗震设防烈度 ≤", min: 6, max: 9, step: 1, unit: "度", bound: "max", hint: "GB 18306/50011国标 · 6度最低，9度最高", group: "hazard", presets: [{ label: "6度 最低", value: 6 }, { label: "7度", value: 7 }] },
  { metric: "eq_count_50y", label: "邻近地震次数 ≤", min: 0, max: 1000, step: 10, unit: "次", bound: "max", hint: "1975–2024 · 100km · M≥4.5，非风险预测", group: "hazard", presets: [{ label: "0次", value: 0 }, { label: "10次", value: 10 }] },
  { metric: "sunshine_hours", label: "日照时数 ≥", min: 0, max: 3400, step: 100, unit: "小时", bound: "min", hint: "", group: "hazard", presets: [{ label: "1800h", value: 1800 }, { label: "2200h", value: 2200 }] },
  { metric: "precip_annual", label: "年降水量 ≥", min: 0, max: 2500, step: 100, unit: "mm", bound: "min", hint: "", group: "hazard" },
]

export function scoreColor(score: number | null | undefined): string {
  if (score == null || Number.isNaN(score)) return "#a7b2aa"
  if (score >= 82) return "#24644f"
  if (score >= 68) return "#3d8768"
  if (score >= 54) return "#998f46"
  if (score >= 40) return "#c48a3a"
  return "#c26a4f"
}
