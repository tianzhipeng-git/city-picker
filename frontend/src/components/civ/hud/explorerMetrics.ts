import type { CivCity, CivCityTier } from "@/lib/civTypes"
import { sumYields } from "@/lib/civData"

export interface ExplorerMetricDef {
  id: string
  label: string
  short: string
  unit: string
  get: (c: CivCity, personaScore: number) => number | null
  format: (v: number | null) => string
  defaultAsc?: boolean
}

export const EXPLORER_METRICS: readonly ExplorerMetricDef[] = [
  {
    id: "personaScore",
    label: "当前画像契合分",
    short: "画像分",
    unit: "分",
    get: (_c, ps) => ps,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "lyingIndex",
    label: "综合宜居分",
    short: "宜居分",
    unit: "分",
    get: (c) => c.metrics.lyingIndex,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "totalYield",
    label: "文明总产出",
    short: "总产出",
    unit: "",
    get: (c) => sumYields(c.yields),
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "gdpPc",
    label: "人均 GDP",
    short: "人均GDP",
    unit: "万元",
    get: (c) => (c.metrics.gdpPc !== null ? Math.round((c.metrics.gdpPc / 10000) * 10) / 10 : null),
    format: (v) => (v === null ? "—" : `${v.toFixed(1)}万`),
  },
  {
    id: "housingPrice",
    label: "县域房价",
    short: "房价",
    unit: "元/㎡",
    get: (c) => c.metrics.housingPrice,
    format: (v) => (v === null ? "—" : `¥${Math.round(v).toLocaleString("zh-CN")}`),
    defaultAsc: true,
  },
  {
    id: "comfortDays",
    label: "舒适天数",
    short: "舒适天",
    unit: "天",
    get: (c) => c.metrics.comfortDays,
    format: (v) => (v === null ? "—" : `${Math.round(v)}天`),
  },
  {
    id: "hsrKm",
    label: "最近高铁距离",
    short: "高铁",
    unit: "km",
    get: (c) => c.metrics.hsrKm,
    format: (v) => (v === null ? "—" : `${v.toFixed(1)}km`),
    defaultAsc: true,
  },
  {
    id: "population",
    label: "常住人口",
    short: "人口",
    unit: "万人",
    get: (c) => (c.metrics.population !== null ? Math.round((c.metrics.population / 10000) * 10) / 10 : null),
    format: (v) => (v === null ? "—" : `${v.toFixed(1)}万`),
  },
  {
    id: "gold",
    label: "府库财力产出",
    short: "金币产出",
    unit: "",
    get: (c) => c.yields.gold,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "culture",
    label: "人文风物产出",
    short: "文化产出",
    unit: "",
    get: (c) => c.yields.culture,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "science",
    label: "格物医科产出",
    short: "科研产出",
    unit: "",
    get: (c) => c.yields.science,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
  {
    id: "appeal",
    label: "栖居魅力产出",
    short: "魅力产出",
    unit: "",
    get: (c) => c.yields.appeal,
    format: (v) => (v === null ? "—" : v.toFixed(1)),
  },
] as const

export const TIER_DOT_COLORS: Record<CivCityTier, string> = {
  capital: "#f2c649",
  metropolis: "#5ec2f5",
  city: "#6ad19e",
  town: "#c077eb",
}
