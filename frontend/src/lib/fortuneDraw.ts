// 栖居一签：随机抽城池筛选、无重复抽样与数据驱动签文生成
import type { CountyItem } from "./api"
import type { ClimateMode } from "./filters"
import { climateScoreByMode, fmtMetric } from "./metrics"

export type DrawMode = "filtered" | "pareto" | "budget" | "climate" | "wild"

export interface DrawModeDef {
  id: DrawMode
  label: string
  hint: string
}

export const DRAW_MODES: readonly DrawModeDef[] = [
  { id: "filtered", label: "当前筛选", hint: "顺应你此刻设定的条件与画像" },
  { id: "pareto", label: "帕累托宝藏", hint: "六维均衡无明显短板的前沿小城" },
  { id: "budget", label: "低成本躺平", hint: "房价亲民、生活门槛更轻松" },
  { id: "climate", label: "四季宜人", hint: "气候体感出色，呼吸更舒展" },
  { id: "wild", label: "全国盲抽", hint: "抛开条件，从全国县域随机偶遇" },
]

export interface FortuneSlip {
  slipNumber: string
  sealText: string
  sealTone: "vermilion" | "jade" | "amber"
  headline: string
  reasons: string[]
  yi: string
  ji: string
}

const CN_DIGITS = ["零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"]

function toTraditionalNum(n: number): string {
  const num = ((n - 1) % 99) + 1
  if (num < 10) return `零${CN_DIGITS[num]}`
  const tens = Math.floor(num / 10)
  const ones = num % 10
  return `${tens === 1 ? "" : CN_DIGITS[tens]}拾${ones === 0 ? "" : CN_DIGITS[ones]}`
}

export function filterPoolByMode(
  allCounties: CountyItem[],
  filteredCounties: CountyItem[],
  mode: DrawMode,
  climateMode: ClimateMode,
): CountyItem[] {
  if (mode === "filtered") return filteredCounties
  if (mode === "wild") return allCounties
  if (mode === "pareto") {
    return allCounties.filter((c) => c.is_pareto === 1)
  }
  if (mode === "budget") {
    return allCounties.filter(
      (c) =>
        (c.housing_price_county != null && c.housing_price_county <= 5500) ||
        (c.score_cost != null && c.score_cost >= 72),
    )
  }
  return allCounties.filter((c) => {
    const cs = climateScoreByMode(c, climateMode)
    return cs != null && cs >= 72
  })
}

export function pickRandomCounty(
  pool: CountyItem[],
  recentCodes: readonly string[] = [],
): CountyItem | null {
  if (pool.length === 0) return null
  if (pool.length === 1) return pool[0]
  const recentSet = new Set(recentCodes.slice(0, Math.min(8, pool.length - 1)))
  const fresh = pool.filter((c) => !recentSet.has(c.code))
  const candidates = fresh.length > 0 ? fresh : pool
  return candidates[Math.floor(Math.random() * candidates.length)]
}

export function pickReelSamples(pool: CountyItem[], target: CountyItem, count = 11): CountyItem[] {
  if (pool.length <= 1) return [target]
  const samples: CountyItem[] = []
  for (let i = 0; i < count; i++) {
    let pick = pool[Math.floor(Math.random() * pool.length)]
    if (pick.code === target.code && pool.length > 1) {
      pick = pool[(pool.indexOf(target) + 1 + (i % (pool.length - 1))) % pool.length]
    }
    samples.push(pick)
  }
  samples.push(target)
  return samples
}

export function buildFortuneSlip(
  item: CountyItem,
  climateMode: ClimateMode,
  drawSeq: number,
): FortuneSlip {
  const climateScore = climateScoreByMode(item, climateMode)
  const score = item.weighted_index ?? item.lying_index ?? 0

  let sealText = "奇遇签"
  let sealTone: FortuneSlip["sealTone"] = "jade"
  let headline = "山河远阔，不如趁兴走一遭"

  if (score >= 76) {
    sealText = "上上签"
    sealTone = "vermilion"
    headline = "天时地利人和，此城与你甚是投缘"
  } else if (item.is_pareto === 1) {
    sealText = "宝藏签"
    sealTone = "amber"
    headline = "低调实力派，几乎找不到明显短板"
  } else if (item.temp_jan != null && item.temp_jan >= 13) {
    sealText = "避寒签"
    sealTone = "vermilion"
    headline = "冬日暖阳常驻，适合把羽绒服收进箱底"
  } else if (item.temp_jul != null && item.temp_jul <= 22) {
    sealText = "避暑签"
    sealTone = "jade"
    headline = "盛夏自带清风，天然空调房里听蝉鸣"
  } else if (
    (item.housing_price_county != null && item.housing_price_county <= 4800) ||
    (item.score_cost != null && item.score_cost >= 78)
  ) {
    sealText = "躺平签"
    sealTone = "amber"
    headline = "门槛温柔的小城，给钱包和心情一起放假"
  } else if (
    (item.traditional_villages ?? 0) >= 6 ||
    (item.food_heritage_count ?? 0) >= 2 ||
    (item.scenic_5a ?? 0) >= 1
  ) {
    sealText = "风物签"
    sealTone = "vermilion"
    headline = "烟火与山水俱全，日子越住越有滋味"
  } else if (item.elevation_m != null && item.elevation_m >= 2200) {
    sealText = "云端签"
    sealTone = "jade"
    headline = "离云很近的高原小城，抬头便是清冽星河"
  } else if ((climateScore ?? 0) >= 75) {
    sealText = "舒心签"
    sealTone = "jade"
    headline = "温润舒展的好气候，推窗就是慢生活"
  }

  const reasons: string[] = []
  if (item.temp_jan != null && item.temp_jan >= 12) {
    reasons.push(`1月均温 ${fmtMetric("temp_jan", item.temp_jan)}°C，冬天晒着太阳就能过活`)
  } else if (item.temp_jul != null && item.temp_jul <= 22) {
    reasons.push(`7月均温仅 ${fmtMetric("temp_jul", item.temp_jul)}°C，盛夏晚上还得盖薄被`)
  } else if (item.comfort_days != null && item.comfort_days >= 200) {
    reasons.push(`全年约 ${fmtMetric("comfort_days", item.comfort_days)} 天体感舒适，春秋像被拉长了`)
  }

  if (item.housing_price_county != null && item.housing_price_county <= 5000) {
    reasons.push(`县域均价约 ${fmtMetric("housing_price_county", item.housing_price_county)} 元/㎡，少卷几年也能安家`)
  } else if (item.housing_price_county != null && item.housing_price_county <= 8000) {
    reasons.push(`县域均价约 ${fmtMetric("housing_price_county", item.housing_price_county)} 元/㎡，旅居长住都从容`)
  }

  if (item.pm25_chap != null && item.pm25_chap <= 18) {
    reasons.push(`年均 PM2.5 仅 ${fmtMetric("pm25_chap", item.pm25_chap)} μg/m³，每天都是洗肺级深呼吸`)
  }

  if (item.hsr_distance_km != null && item.hsr_distance_km <= 20) {
    reasons.push(`距高铁站仅 ${fmtMetric("hsr_distance_km", item.hsr_distance_km)} km，说走就走、想回就回`)
  }

  if (item.tertiary_hospital_km != null && item.tertiary_hospital_km <= 15) {
    reasons.push(`三甲医院就在 ${fmtMetric("tertiary_hospital_km", item.tertiary_hospital_km)} km 内，慢生活也有托底`)
  }

  if ((item.traditional_villages ?? 0) >= 5) {
    reasons.push(`藏着 ${item.traditional_villages} 座传统村落，拐进巷口就是旧时光`)
  } else if ((item.food_heritage_count ?? 0) >= 2) {
    reasons.push(`坐拥 ${item.food_heritage_count} 项饮食非遗，早市和夜宵都不重样`)
  } else if ((item.scenic_5a ?? 0) >= 1) {
    reasons.push(`家门口就有 ${item.scenic_5a} 处 5A 景区，把风景过成日常`)
  } else if ((item.gi_products ?? 0) >= 4) {
    reasons.push(`手握 ${item.gi_products} 项地理标志风物，逛菜场像逛风土展`)
  }

  if (item.elevation_m != null && item.elevation_m >= 2500) {
    reasons.push(`海拔 ${fmtMetric("elevation_m", item.elevation_m)}m，初到记得放慢脚步适应高原`)
  }

  if (reasons.length === 0) {
    reasons.push(
      `位于${item.province_name}${item.city_name}，偏好匹配分 ${fmtMetric("weighted_index", item.weighted_index)}`,
    )
    if (item.cluster_name) {
      reasons.push(`属于「${item.cluster_name}」生活原型，值得点开细看它的独特一面`)
    }
  }

  const yiList: string[] = []
  if (item.temp_jan != null && item.temp_jan >= 12) yiList.push("冬日晒背")
  if (item.temp_jul != null && item.temp_jul <= 22) yiList.push("盛夏纳凉")
  if ((item.housing_price_county ?? 99999) <= 5500) yiList.push("低成本长住")
  if ((item.food_heritage_count ?? 0) >= 1 || (item.gi_products ?? 0) >= 3) yiList.push("早市寻鲜")
  if ((item.traditional_villages ?? 0) >= 3 || (item.scenic_4a_plus ?? 0) >= 2) yiList.push("漫步发呆")
  if ((item.hsr_distance_km ?? 999) <= 25) yiList.push("周末试住")
  if (yiList.length === 0) yiList.push("顺路一游", "换个节奏")

  let ji = "纠结太久"
  if (item.elevation_m != null && item.elevation_m >= 2500) {
    ji = "初到剧烈暴走"
  } else if (item.temp_jan != null && item.temp_jan <= -5) {
    ji = "冬天忘带厚羽绒"
  } else if (item.temp_jul != null && item.temp_jul >= 29) {
    ji = "盛夏正午暴晒"
  } else if ((item.hsr_distance_km ?? 0) >= 80) {
    ji = "赶时间走马观花"
  } else if ((item.sunshine_hours ?? 0) >= 2400) {
    ji = "出门不抹防晒"
  }

  return {
    slipNumber: `第 ${toTraditionalNum(drawSeq)} 签`,
    sealText,
    sealTone,
    headline,
    reasons: reasons.slice(0, 3),
    yi: yiList.slice(0, 2).join(" · "),
    ji,
  }
}
