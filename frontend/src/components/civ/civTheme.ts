import type {
  CivAdvisorId,
  CivCityTier,
  CivCorridorKind,
  CivDistrict,
  CivFeature,
  CivLensId,
  CivNumericLensId,
  CivResource,
  CivTerrain,
  CivWonderCategory,
  CivWonderEra,
  CivYieldKey,
} from "@/lib/civTypes"

export interface TerrainPalette {
  label: string
  base: string
  highlight: string
  shadow: string
  edge: string
  accent: string
  textureHint: "water" | "lush" | "arid" | "alpine" | "frost" | "terrace"
}

export interface FeatureStyle {
  label: string
  primary: string
  secondary: string
  highlight: string
  shadow: string
}

export interface YieldToken {
  key: CivYieldKey
  label: string
  short: string
  color: string
  bg: string
  border: string
  description: string
}

export interface DistrictToken {
  id: CivDistrict
  label: string
  short: string
  color: string
  bg: string
  border: string
}

export interface ResourceToken {
  id: CivResource
  label: string
  color: string
  bg: string
  glyph: string
}

export interface WonderCategoryToken {
  id: CivWonderCategory
  label: string
  color: string
  glow: string
  bg: string
}

export interface CityTierStyle {
  label: string
  bannerTop: string
  bannerBottom: string
  border: string
  popBg: string
  popBorder: string
  popText: string
  textColor: string
  minZoom: number
}

export interface AdvisorToken {
  id: CivAdvisorId
  title: string
  subtitle: string
  color: string
  bg: string
  border: string
}

export interface LensConfig {
  id: CivLensId
  label: string
  shortLabel: string
  description: string
  accent: string
  stops: readonly [string, string, string, string, string]
  lowLabel: string
  highLabel: string
  invertRamp?: boolean
}

export const CIV_HUD = {
  oceanBg: "#0c233a",
  ink: "#efe4c6",
  inkBright: "#faf3df",
  inkDim: "#b5a786",
  inkMuted: "#7f7763",
  gold: "#c9a45c",
  goldBright: "#ecd08e",
  goldDim: "#846835",
  crimson: "#9e2f26",
  crimsonBright: "#d44d3f",
  panelTop: "rgba(30, 44, 60, 0.96)",
  panelBottom: "rgba(14, 23, 34, 0.97)",
  border: "rgba(201, 164, 92, 0.54)",
  serifFont:
    '"Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", "Palatino Linotype", Georgia, serif',
  sansFont:
    '"Geist Variable", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif',
} as const

export const TERRAIN_PALETTES: Record<CivTerrain, TerrainPalette> = {
  ocean: { label: "深海", base: "#103252", highlight: "#17436b", shadow: "#0a2138", edge: "rgba(104,166,214,0.14)", accent: "#29608c", textureHint: "water" },
  coast: { label: "近海", base: "#1f5a7a", highlight: "#2d7599", shadow: "#15425c", edge: "rgba(144,212,238,0.24)", accent: "#6fc3d9", textureHint: "water" },
  grassland: { label: "江南沃野", base: "#5f854d", highlight: "#769c5d", shadow: "#48693b", edge: "rgba(32,49,25,0.28)", accent: "#90b56d", textureHint: "lush" },
  plains: { label: "中原平川", base: "#9f9459", highlight: "#b8ac6d", shadow: "#807543", edge: "rgba(56,48,22,0.28)", accent: "#cfc27e", textureHint: "lush" },
  desert: { label: "戈壁大漠", base: "#c8a76b", highlight: "#dec084", shadow: "#a4844e", edge: "rgba(92,68,34,0.30)", accent: "#e8cf97", textureHint: "arid" },
  tundra: { label: "寒原林苔", base: "#7a857b", highlight: "#909b91", shadow: "#5e6960", edge: "rgba(34,42,38,0.30)", accent: "#aeb8ae", textureHint: "frost" },
  snow: { label: "雪域冰峰", base: "#cdd7e0", highlight: "#e8eff5", shadow: "#a7b5c4", edge: "rgba(74,92,112,0.30)", accent: "#f7fbff", textureHint: "frost" },
  hills: { label: "丘陵起伏", base: "#7a8a4f", highlight: "#93a361", shadow: "#5d6b3b", edge: "rgba(38,46,22,0.30)", accent: "#aebc78", textureHint: "lush" },
  mountain: { label: "峻岭山脉", base: "#6b675f", highlight: "#868178", shadow: "#4d4a44", edge: "rgba(28,26,23,0.36)", accent: "#e9eff5", textureHint: "alpine" },
  plateau: { label: "雪域高原", base: "#a68a64", highlight: "#bfa37b", shadow: "#83694a", edge: "rgba(58,44,28,0.32)", accent: "#d6bd98", textureHint: "terrace" },
}

export const FEATURE_STYLES: Record<CivFeature, FeatureStyle> = {
  none: { label: "无地貌", primary: "transparent", secondary: "transparent", highlight: "transparent", shadow: "transparent" },
  forest: { label: "针阔林海", primary: "#2f5732", secondary: "#3f6e3e", highlight: "#5e8f53", shadow: "#1b361e" },
  rainforest: { label: "热带雨林", primary: "#1f5437", secondary: "#2d6f49", highlight: "#4b9662", shadow: "#123623" },
  bamboo: { label: "翠竹林海", primary: "#3f7d4d", secondary: "#5ea165", highlight: "#86c47f", shadow: "#234d2d" },
  marsh: { label: "水乡泽国", primary: "#356c69", secondary: "#4f8c7f", highlight: "#7bb5a2", shadow: "#1f4547" },
  oasis: { label: "绿洲泉眼", primary: "#2d9299", secondary: "#4b9e57", highlight: "#8ce0dc", shadow: "#1c5b63" },
  karst: { label: "喀斯特峰林", primary: "#587562", secondary: "#748f7b", highlight: "#a4baa6", shadow: "#364b3f" },
}

export const MAP_STYLES = {
  river: { glow: "rgba(18, 63, 108, 0.56)", channel: "#3a94d6", highlight: "#8dd8ff" },
  lake: { fill: "#26729c", rim: "rgba(162, 224, 245, 0.48)", sheen: "rgba(218, 246, 255, 0.32)" },
  border: {
    nationalHalo: "rgba(146, 42, 34, 0.55)",
    nationalStroke: "#e4be70",
    provinceStroke: "rgba(238, 214, 158, 0.44)",
    provinceShadow: "rgba(14, 20, 28, 0.42)",
  },
  hexGrid: {
    land: "rgba(14, 20, 27, 0.24)",
    water: "rgba(116, 178, 224, 0.13)",
    lensLand: "rgba(10, 16, 24, 0.34)",
  },
  corridors: {
    hsr_backbone: { label: "国家高铁主干网", stroke: "#f2cd74", glow: "rgba(242, 205, 116, 0.34)", dash: [7, 5] as const, width: 2.2 },
    regional_rail: { label: "区域铁路联络线", stroke: "#c99f54", glow: "rgba(201, 159, 84, 0.22)", dash: [4, 5] as const, width: 1.5 },
    silk_road: { label: "丝路商贸走廊", stroke: "#df914f", glow: "rgba(223, 145, 79, 0.28)", dash: [3, 6] as const, width: 1.8 },
  } satisfies Record<
    CivCorridorKind,
    { label: string; stroke: string; glow: string; dash: readonly [number, number]; width: number }
  >,
  selection: {
    hoverStroke: "rgba(236, 208, 142, 0.85)",
    hoverFill: "rgba(236, 208, 142, 0.14)",
    selectedStroke: "#fff1c2",
    selectedGlow: "rgba(236, 208, 142, 0.55)",
  },
} as const

export const YIELD_ORDER: readonly CivYieldKey[] = [
  "food",
  "production",
  "gold",
  "science",
  "culture",
  "appeal",
] as const

export const YIELD_TOKENS: Record<CivYieldKey, YieldToken> = {
  food: { key: "food", label: "粮秣气候", short: "食", color: "#76c95b", bg: "rgba(118,201,91,0.14)", border: "rgba(118,201,91,0.42)", description: "气候舒适度、洁净空气与水土丰饶度" },
  production: { key: "production", label: "工造产能", short: "产", color: "#df8b3e", bg: "rgba(223,139,62,0.14)", border: "rgba(223,139,62,0.42)", description: "经济体量、高铁航空基建与城镇承载力" },
  gold: { key: "gold", label: "府库财力", short: "金", color: "#f2c649", bg: "rgba(242,198,73,0.15)", border: "rgba(242,198,73,0.46)", description: "人均 GDP、购买力与居住性价比综合表现" },
  science: { key: "science", label: "格物医科", short: "科", color: "#4dbbf0", bg: "rgba(77,187,240,0.14)", border: "rgba(77,187,240,0.44)", description: "三甲医疗可达性、高校科研与现代服务底蕴" },
  culture: { key: "culture", label: "人文风物", short: "文", color: "#c077eb", bg: "rgba(192,119,235,0.14)", border: "rgba(192,119,235,0.44)", description: "5A/4A 景区、非遗古村与地标风物丰盈度" },
  appeal: { key: "appeal", label: "栖居魅力", short: "居", color: "#55d4a9", bg: "rgba(85,212,169,0.14)", border: "rgba(85,212,169,0.44)", description: "灾害低暴露、清朗呼吸与综合躺平宜居魅力" },
}

export const DISTRICT_TOKENS: Record<CivDistrict, DistrictToken> = {
  campus: { id: "campus", label: "学院区", short: "学", color: "#4dbbf0", bg: "rgba(77,187,240,0.18)", border: "rgba(77,187,240,0.52)" },
  commercial: { id: "commercial", label: "商业中心", short: "商", color: "#f2c649", bg: "rgba(242,198,73,0.18)", border: "rgba(242,198,73,0.54)" },
  industrial: { id: "industrial", label: "工业区", short: "工", color: "#df8b3e", bg: "rgba(223,139,62,0.18)", border: "rgba(223,139,62,0.52)" },
  theater: { id: "theater", label: "剧院广场", short: "文", color: "#c077eb", bg: "rgba(192,119,235,0.18)", border: "rgba(192,119,235,0.52)" },
  harbor: { id: "harbor", label: "港口区", short: "港", color: "#54a5de", bg: "rgba(84,165,222,0.18)", border: "rgba(84,165,222,0.52)" },
  preserve: { id: "preserve", label: "自然保护区", short: "林", color: "#55d4a9", bg: "rgba(85,212,169,0.18)", border: "rgba(85,212,169,0.52)" },
  holy_site: { id: "holy_site", label: "圣地古刹", short: "禅", color: "#e8ddba", bg: "rgba(232,221,186,0.16)", border: "rgba(232,221,186,0.48)" },
  aerodrome: { id: "aerodrome", label: "航空枢纽", short: "航", color: "#9aaec4", bg: "rgba(154,174,196,0.18)", border: "rgba(154,174,196,0.52)" },
}

export const RESOURCE_TOKENS: Record<CivResource, ResourceToken> = {
  rice: { id: "rice", label: "稻米", color: "#9ee070", bg: "#1c331e", glyph: "稻" },
  wheat: { id: "wheat", label: "小麦", color: "#e6c665", bg: "#332a14", glyph: "麦" },
  tea: { id: "tea", label: "名茶", color: "#68d18a", bg: "#143022", glyph: "茶" },
  silk: { id: "silk", label: "丝绸", color: "#e89be0", bg: "#301930", glyph: "丝" },
  spices: { id: "spices", label: "香料", color: "#e8784d", bg: "#361a14", glyph: "椒" },
  citrus: { id: "citrus", label: "柑橘", color: "#f5a945", bg: "#362312", glyph: "橘" },
  jade: { id: "jade", label: "美玉", color: "#5cd9b5", bg: "#13332b", glyph: "玉" },
  fish: { id: "fish", label: "渔产", color: "#6ac4f0", bg: "#122a3b", glyph: "渔" },
  horses: { id: "horses", label: "良驹", color: "#d6a874", bg: "#302317", glyph: "马" },
  wine: { id: "wine", label: "佳酿", color: "#cf6b8a", bg: "#331622", glyph: "酒" },
  porcelain: { id: "porcelain", label: "青瓷", color: "#8ad4f5", bg: "#162b3b", glyph: "瓷" },
}

export const WONDER_CATEGORY_TOKENS: Record<CivWonderCategory, WonderCategoryToken> = {
  natural: { id: "natural", label: "自然奇观", color: "#5cd4a2", glow: "rgba(92,212,162,0.45)", bg: "rgba(21,61,47,0.9)" },
  cultural: { id: "cultural", label: "人文遗产", color: "#f0c869", glow: "rgba(240,200,105,0.5)", bg: "rgba(69,49,19,0.92)" },
  scientific: { id: "scientific", label: "科教重器", color: "#5ec2f5", glow: "rgba(94,194,245,0.48)", bg: "rgba(19,46,68,0.92)" },
  engineering: { id: "engineering", label: "超级工程", color: "#ec9a52", glow: "rgba(236,154,82,0.48)", bg: "rgba(66,39,18,0.92)" },
}

export const WONDER_ERA_LABELS: Record<CivWonderEra, string> = {
  ancient: "远古时代",
  classical: "古典时代",
  medieval: "中世纪",
  renaissance: "文艺复兴",
  industrial: "工业时代",
  modern: "现代",
  information: "信息时代",
}

export const CITY_TIER_STYLES: Record<CivCityTier, CityTierStyle> = {
  capital: { label: "首都 / 省会", bannerTop: "rgba(128,36,28,0.95)", bannerBottom: "rgba(74,20,16,0.96)", border: "#f0cb78", popBg: "#f2cc74", popBorder: "#6b4714", popText: "#1f1407", textColor: "#fff6df", minZoom: 0.3 },
  metropolis: { label: "大都会", bannerTop: "rgba(33,55,82,0.95)", bannerBottom: "rgba(18,31,48,0.96)", border: "#d8b466", popBg: "#2e4f78", popBorder: "#ecd08e", popText: "#faf1d6", textColor: "#f7ecd0", minZoom: 0.72 },
  city: { label: "名城", bannerTop: "rgba(27,41,56,0.92)", bannerBottom: "rgba(15,24,34,0.94)", border: "rgba(201,164,92,0.78)", popBg: "#23364a", popBorder: "#c9a45c", popText: "#efe4c6", textColor: "#efe4c6", minZoom: 1.25 },
  town: { label: "宜居小城", bannerTop: "rgba(24,38,46,0.88)", bannerBottom: "rgba(14,23,29,0.90)", border: "rgba(176,152,102,0.65)", popBg: "#1d333b", popBorder: "#9ab59f", popText: "#e5ebd8", textColor: "#e6dec8", minZoom: 1.9 },
}

export const ADVISOR_TOKENS: Record<CivAdvisorId, AdvisorToken> = {
  domestic: { id: "domestic", title: "内政宜居顾问", subtitle: "四季气候 · 躺平性价比", color: "#6ad19e", bg: "rgba(32,74,58,0.35)", border: "rgba(106,209,158,0.45)" },
  economic: { id: "economic", title: "财政交通顾问", subtitle: "GDP 财税 · 高铁枢纽", color: "#f2c649", bg: "rgba(92,71,24,0.35)", border: "rgba(242,198,73,0.48)" },
  cultural: { id: "cultural", title: "文旅风物顾问", subtitle: "遗产景区 · 古村美食", color: "#c47eed", bg: "rgba(74,38,96,0.35)", border: "rgba(196,126,237,0.45)" },
  defense: { id: "defense", title: "安防康养顾问", subtitle: "灾害低险 · 三甲守护", color: "#5ab9ed", bg: "rgba(24,62,88,0.35)", border: "rgba(90,185,237,0.45)" },
}

export const LENS_ORDER: readonly CivLensId[] = [
  "terrain",
  "livability",
  "climate",
  "gold",
  "housing",
  "culture",
  "transport",
  "medical",
  "safety",
  "population",
] as const

export const LENS_CONFIGS: Record<CivLensId, LensConfig> = {
  terrain: {
    id: "terrain",
    label: "山河政区",
    shortLabel: "山河",
    description: "经典文明 VI 手绘地貌、水系、省界与地标奇观",
    accent: "#c9a45c",
    stops: ["#1f5a7a", "#5f854d", "#9f9459", "#c8a76b", "#cdd7e0"],
    lowLabel: "海川平原",
    highLabel: "高原雪峰",
  },
  livability: {
    id: "livability",
    label: "栖居总评",
    shortLabel: "总评",
    description: "六维综合栖居与画像契合度分布",
    accent: "#55d4a9",
    stops: ["#2b2438", "#3a4d6b", "#2e7f7c", "#5bb884", "#f0d473"],
    lowLabel: "偏低",
    highLabel: "理想栖居",
  },
  climate: {
    id: "climate",
    label: "气候宜居",
    shortLabel: "气候",
    description: "全年舒适天数、温湿体感与清朗呼吸",
    accent: "#6ad19e",
    stops: ["#2c3e66", "#396e8c", "#4aa38b", "#89c973", "#f2dc7e"],
    lowLabel: "严寒/酷暑",
    highLabel: "四季如春",
  },
  gold: {
    id: "gold",
    label: "财税 GDP",
    shortLabel: "GDP",
    description: "人均 GDP 与区域经济繁荣度",
    accent: "#f2c649",
    stops: ["#232638", "#4d3c36", "#8c6131", "#cc993d", "#fae07a"],
    lowLabel: "低产值",
    highLabel: "富庶高地",
  },
  housing: {
    id: "housing",
    label: "房价成本",
    shortLabel: "房价",
    description: "县域居住房价水平（翡翠色亲民，赤红为高房价）",
    accent: "#e38b52",
    stops: ["#2b8a6e", "#6ab06e", "#d4be63", "#db7c44", "#a83333"],
    lowLabel: "亲民低价",
    highLabel: "高房价",
  },
  culture: {
    id: "culture",
    label: "人文非遗",
    shortLabel: "人文",
    description: "5A/4A 景区、非遗、古村与风物聚集度",
    accent: "#c077eb",
    stops: ["#221d33", "#4c2c66", "#7d459c", "#b56ad1", "#f2b8ef"],
    lowLabel: "稀少",
    highLabel: "文脉鼎盛",
  },
  transport: {
    id: "transport",
    label: "高铁联通",
    shortLabel: "交通",
    description: "高铁枢纽能级、机场吞吐、高速与驾车通达评分",
    accent: "#e8a848",
    stops: ["#212836", "#354e6b", "#4e7c94", "#c99b4f", "#f7d97e"],
    lowLabel: "偏远",
    highLabel: "核心枢纽",
  },
  medical: {
    id: "medical",
    label: "医疗守护",
    shortLabel: "医疗",
    description: "三甲医院距离、数量与每千人床位保障",
    accent: "#4dbbf0",
    stops: ["#1d2536", "#25486e", "#2d77a8", "#50b3de", "#b3ecff"],
    lowLabel: "薄弱",
    highLabel: "三甲齐备",
  },
  safety: {
    id: "safety",
    label: "灾害安全",
    shortLabel: "安全",
    description: "地震、台风与极端气象综合低暴露安全评分",
    accent: "#6ec98c",
    stops: ["#8c2d2d", "#c76138", "#cfa84e", "#6eb372", "#348a78"],
    lowLabel: "高风险",
    highLabel: "安稳低险",
  },
  population: {
    id: "population",
    label: "人口密度",
    shortLabel: "人口",
    description: "县域常住人口规模空间分布",
    accent: "#e37e5b",
    stops: ["#1c2536", "#3b3a5c", "#7d4a64", "#c96f55", "#f7c474"],
    lowLabel: "地广人稀",
    highLabel: "人口稠密",
  },
}

function parseHexColor(hex: string): [number, number, number] {
  const num = Number.parseInt(hex.replace("#", ""), 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function toHexColor(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return `#${((1 << 24) + (c(r) << 16) + (c(g) << 8) + c(b)).toString(16).slice(1)}`
}

/** Smoothly interpolate a 0..1 value along a numeric lens's 5-stop Civ ramp */
export function interpolateLensColor(lensId: CivNumericLensId, t: number): string {
  const stops = LENS_CONFIGS[lensId].stops
  const scaled = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const idx = Math.min(stops.length - 2, Math.floor(scaled))
  const frac = scaled - idx
  const [r1, g1, b1] = parseHexColor(stops[idx])
  const [r2, g2, b2] = parseHexColor(stops[idx + 1])
  return toHexColor(r1 + (r2 - r1) * frac, g1 + (g2 - g1) * frac, b1 + (b2 - b1) * frac)
}

/** CSS linear-gradient string for rendering a lens legend strip */
export function getLensGradientCss(lensId: CivLensId): string {
  return `linear-gradient(90deg, ${LENS_CONFIGS[lensId].stops.join(", ")})`
}
