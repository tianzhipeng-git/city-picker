/**
 * Locked TypeScript schema for the Civilization VI-style China Hex Map (#civ).
 *
 * Coordinate & Edge Convention (Pointy-Top Axial Hexes, Screen Y-Down):
 * - Axial coordinates (q, r) live in China Albers Equal-Area Conic space so every hex
 *   represents equal ground area (no high-latitude distortion).
 * - Unit-radius (size = 1) pointy-top center:
 *     x = Math.sqrt(3) * (q + r / 2)   // East (+x right)
 *     y = 1.5 * r                      // South (+y down; North is -r)
 * - Vertices i = 0..5 at angle (60 * i - 30) degrees clockwise in screen space:
 *     v0 (-30°, NE), v1 (+30°, SE), v2 (+90°, S),
 *     v3 (+150°, SW), v4 (+210°, NW), v5 (+270°, N)
 * - Edge e = 0..5 connects vertex e to vertex (e + 1) % 6 and faces neighbor HEX_DIRS[e]:
 *     0: E  (+1,  0)   1: SE ( 0, +1)   2: SW (-1, +1)
 *     3: W  (-1,  0)   4: NW ( 0, -1)   5: NE (+1, -1)
 * - Bitmasks (riverEdges, borderEdges): bit e is `(mask & (1 << e)) !== 0`.
 */

export const HEX_DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const

export type CivTerrain =
  | "ocean"
  | "coast"
  | "grassland"
  | "plains"
  | "desert"
  | "tundra"
  | "snow"
  | "hills"
  | "mountain"
  | "plateau"

export type CivFeature =
  | "none"
  | "forest"
  | "rainforest"
  | "marsh"
  | "bamboo"
  | "oasis"
  | "karst"

export type CivResource =
  | "rice"
  | "wheat"
  | "tea"
  | "silk"
  | "spices"
  | "citrus"
  | "jade"
  | "fish"
  | "horses"
  | "wine"
  | "porcelain"

export type CivYieldKey =
  | "food"
  | "production"
  | "gold"
  | "science"
  | "culture"
  | "appeal"

export interface CivYields {
  /** 0..10 derived from climate comfort, clean air, precipitation & river fertility */
  food: number
  /** 0..10 derived from GDP scale, rail/HSR/airport infrastructure & urbanization */
  production: number
  /** 0..10 derived from per-capita GDP, purchasing power & cost advantage */
  gold: number
  /** 0..10 derived from tertiary medical access, livability & top university adjacency */
  science: number
  /** 0..10 derived from heritage sites, 5A/4A scenic spots, traditional villages & GI/food heritage */
  culture: number
  /** 0..10 derived from safety, air quality, natural relief/waterfront & overall lying_index */
  appeal: number
}

export interface CivTileMetrics {
  elevation: number | null
  relief: number | null
  tempAnnual: number | null
  tempJan: number | null
  tempJul: number | null
  precip: number | null
  comfortDays: number | null
  humidity: number | null
  pm25: number | null
  gdp: number | null
  gdpPc: number | null
  housingPrice: number | null
  population: number | null
  hsrKm: number | null
  airportKm: number | null
  hospitalKm: number | null
  scenic5a: number
  scenic4a: number
  heritage: number
  foodHeritage: number
  giProducts: number
  villages: number
  /** 0..100 higher means higher earthquake/typhoon risk (100 - scoreSafety) */
  disasterRisk: number | null
  lyingIndex: number | null
  scoreClimate: number | null
  scoreMedical: number | null
  scoreTransport: number | null
  scoreCost: number | null
  scoreLivability: number | null
  scoreSafety: number | null
  clusterId: number | null
  clusterName: string | null
}

export interface CivTile {
  /** Deterministic axial key `${q},${r}` */
  id: string
  q: number
  r: number
  lat: number
  lng: number
  isLand: boolean
  province: string | null
  terrain: CivTerrain
  feature: CivFeature
  resource: CivResource | null
  /** Bitmask 0..63 for river segments along hex edges 0..5 */
  riverEdges: number
  /** Bitmask 0..63 for province & national land borders along hex edges 0..5 */
  borderEdges: number
  hasLake: boolean
  /** True on fertile agricultural lowlands (North China / Yangtze / Sichuan / Northeast plains) */
  isFarmland?: boolean
  primaryCountyCode: string | null
  primaryCountyName: string | null
  countyCodes: string[]
  countyCount: number
  /** Matching CivCity.code if a city is founded on this hex */
  cityId: string | null
  /** Matching CivWonder.id if a wonder sits on this hex */
  wonderId: string | null
  metrics: CivTileMetrics | null
  yields: CivYields | null
}

export type CivCityTier = "capital" | "metropolis" | "city" | "town"

export type CivDistrict =
  | "campus"
  | "commercial"
  | "industrial"
  | "theater"
  | "harbor"
  | "preserve"
  | "holy_site"
  | "aerodrome"

export interface CivCityMetrics {
  lyingIndex: number | null
  housingPrice: number | null
  gdpPc: number | null
  population: number | null
  tempJan: number | null
  tempJul: number | null
  comfortDays: number | null
  pm25: number | null
  hsrKm: number | null
  hospitalKm: number | null
  elevation: number | null
  scenic5a: number
  heritage: number
  scoreClimate: number | null
  scoreMedical: number | null
  scoreTransport: number | null
  scoreCost: number | null
  scoreLivability: number | null
  scoreSafety: number | null
}

export interface CivCity {
  code: string
  /** Concise map banner label, e.g. "成都", "大理", "威海" */
  name: string
  /** Exact county-level unit name from city_picker.db */
  fullName: string
  province: string
  hexQ: number
  hexR: number
  lat: number
  lng: number
  tier: CivCityTier
  /** Civ VI style population badge (1..25) */
  civPop: number
  /** 1..4 specialized districts derived from real county strengths */
  districts: CivDistrict[]
  yields: CivYields
  metrics: CivCityMetrics
  clusterId: number | null
  clusterName: string | null
  /** Flavor epithet, e.g. "天府之国", "避寒春城", "低成本躺平港" */
  epithet: string
  tags: string[]
}

export type CivWonderCategory = "natural" | "cultural" | "scientific" | "engineering"

export type CivWonderIconKey =
  | "great_wall"
  | "forbidden_city"
  | "potala"
  | "terracotta"
  | "grotto"
  | "dam"
  | "pagoda"
  | "mountain"
  | "observatory"
  | "bridge"

export type CivWonderEra =
  | "ancient"
  | "classical"
  | "medieval"
  | "renaissance"
  | "industrial"
  | "modern"
  | "information"

export interface CivWonder {
  id: string
  name: string
  subtitle: string
  category: CivWonderCategory
  era: CivWonderEra
  hexQ: number
  hexR: number
  lat: number
  lng: number
  countyCode: string | null
  province: string
  iconKey: CivWonderIconKey
  yieldBonus: Partial<CivYields>
  description: string
}

export type CivCorridorKind = "hsr_backbone" | "regional_rail" | "silk_road"

export interface CivCorridor {
  id: string
  name: string
  kind: CivCorridorKind
  fromCityCode: string
  toCityCode: string
  /** Ordered axial [q, r] hexes along the corridor */
  path: [number, number][]
  /** Average nearest-HSR distance (km) along corridor counties */
  avgHsrKm: number
}

export interface CivRiverInfo {
  id: string
  name: string
  labelQ: number
  labelR: number
  edgeCount: number
}

export interface CivProvinceSummary {
  name: string
  shortName: string
  centerQ: number
  centerR: number
  tileCount: number
  cityCount: number
  avgLyingIndex: number | null
  avgYields: CivYields
}

export type CivNumericLensId =
  | "livability"
  | "climate"
  | "gold"
  | "housing"
  | "culture"
  | "transport"
  | "medical"
  | "safety"
  | "population"

export type CivLensId = "terrain" | CivNumericLensId

export interface CivLensScale {
  min: number
  p10: number
  p50: number
  p90: number
  max: number
  unit: string
  higherIsBetter: boolean
}

export interface CivDataSource {
  id: string
  name: string
  kind: "existing" | "new_public_1" | "new_public_2"
  description: string
  attribution: string
  url: string
}

export interface CivProjectionMeta {
  name: "albers_equal_area_china"
  hexRadiusKm: number
  lon0: number
  lat0: number
  lat1: number
  lat2: number
  originXKm: number
  originYKm: number
}

export interface CivMapBounds {
  minQ: number
  maxQ: number
  minR: number
  maxR: number
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
  /** Unit hex space bounds (radius = 1) for initial camera fit */
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface CivClusterLegend {
  id: number
  name: string
  color: string
  count: number
  summary: string
}

export interface CivMapMeta {
  version: string
  generatedAt: string
  hexCount: number
  landHexCount: number
  waterHexCount: number
  riverEdgeCount: number
  countyCount: number
  cityCount: number
  wonderCount: number
  corridorCount: number
  projection: CivProjectionMeta
  bounds: CivMapBounds
  sourcesUsed: CivDataSource[]
  lensScales: Record<CivNumericLensId, CivLensScale>
  clusters: CivClusterLegend[]
}

export interface CivTilesColumnar {
  count: number
  landCount: number
  provinces: string[]
  terrains: CivTerrain[]
  features: CivFeature[]
  resources: CivResource[]
  clusters: string[]
  /** Deduplicated [code, name] catalog for primaryCounty & countyCodes */
  countyCatalog: [string, string][]
  q: number[]
  r: number[]
  lat: number[]
  lng: number[]
  /** Bitmask per tile: bit0=isLand, bit1=hasLake, bit2=isFarmland */
  flags: number[]
  provinceIdx: number[]
  terrainIdx: number[]
  featureIdx: number[]
  resourceIdx: number[]
  riverEdges: number[]
  borderEdges: number[]
  primaryCountyIdx: number[]
  /** Sparse map: tileIndex -> countyCatalog indices for hexes containing >=1 county centroid */
  countyCodesByTile: Record<string, number[]>
  /** Sparse map: tileIndex -> CivCity.code */
  cityByTile: Record<string, string>
  /** Sparse map: tileIndex -> CivWonder.id */
  wonderByTile: Record<string, string>
  /** Parallel arrays of length `landCount` in land-tile scan order */
  landMetrics: {
    elevation: (number | null)[]
    relief: (number | null)[]
    tempAnnual: (number | null)[]
    tempJan: (number | null)[]
    tempJul: (number | null)[]
    precip: (number | null)[]
    comfortDays: (number | null)[]
    humidity: (number | null)[]
    pm25: (number | null)[]
    gdp: (number | null)[]
    gdpPc: (number | null)[]
    housingPrice: (number | null)[]
    population: (number | null)[]
    hsrKm: (number | null)[]
    airportKm: (number | null)[]
    hospitalKm: (number | null)[]
    scenic5a: number[]
    scenic4a: number[]
    heritage: number[]
    foodHeritage: number[]
    giProducts: number[]
    villages: number[]
    disasterRisk: (number | null)[]
    lyingIndex: (number | null)[]
    scoreClimate: (number | null)[]
    scoreMedical: (number | null)[]
    scoreTransport: (number | null)[]
    scoreCost: (number | null)[]
    scoreLivability: (number | null)[]
    scoreSafety: (number | null)[]
    clusterId: (number | null)[]
    clusterIdx: number[]
  }
  landYields: {
    food: number[]
    production: number[]
    gold: number[]
    science: number[]
    culture: number[]
    appeal: number[]
  }
}

export interface CivMapWirePayload {
  meta: CivMapMeta
  tilesColumnar?: CivTilesColumnar
  tiles?: CivTile[]
  cities: CivCity[]
  wonders: CivWonder[]
  corridors: CivCorridor[]
  rivers: CivRiverInfo[]
  provinces: CivProvinceSummary[]
}

export interface CivMapData {
  meta: CivMapMeta
  tiles: CivTile[]
  cities: CivCity[]
  wonders: CivWonder[]
  corridors: CivCorridor[]
  rivers: CivRiverInfo[]
  provinces: CivProvinceSummary[]
}

/** 4 classic Civ VI council advisors */
export type CivAdvisorId = "domestic" | "economic" | "cultural" | "defense"

export interface CivAdvisorReport {
  id: CivAdvisorId
  name: string
  role: string
  summary: string
  recommendedLens: CivLensId
  topCities: CivCity[]
}

/** Victory / livability persona modes synced with city_picker's 6 dimensions */
export type CivPersonaId =
  | "balanced"
  | "winter"
  | "summer"
  | "budget"
  | "medical"
  | "culture"
  | "metro"

export interface CivPersonaPreset {
  id: CivPersonaId
  name: string
  victoryTitle: string
  tagline: string
  recommendedLens: CivLensId
  advisorId: CivAdvisorId
  yieldWeights: CivYields
  scoreWeights: {
    climate: number
    medical: number
    transport: number
    cost: number
    livability: number
    safety: number
  }
  climateBias?: "winter" | "summer"
}

export interface CivPersonaMatch {
  city: CivCity
  score: number
  reason: string
}

export interface CivSearchResult {
  kind: "city" | "wonder" | "county" | "province"
  id: string
  title: string
  subtitle: string
  hexQ: number
  hexR: number
  countyCode?: string | null
}
