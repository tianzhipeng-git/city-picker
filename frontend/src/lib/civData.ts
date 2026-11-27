/**
 * Static loader, spatial index, hex math, lens scaling, advisor/persona scoring,
 * and search utilities for the Civ VI-style China Hex Map (#civ).
 */
import { getJson } from "./api.ts"
import {
  HEX_DIRS,
  type CivAdvisorId,
  type CivAdvisorReport,
  type CivCity,
  type CivLensId,
  type CivLensScale,
  type CivMapData,
  type CivMapWirePayload,
  type CivNumericLensId,
  type CivPersonaId,
  type CivPersonaMatch,
  type CivPersonaPreset,
  type CivSearchResult,
  type CivTile,
  type CivTileMetrics,
  type CivTilesColumnar,
  type CivWonder,
  type CivYields,
} from "./civTypes.ts"

const SQRT3 = Math.sqrt(3)

let civMapPromise: Promise<CivMapData> | null = null

export function resetCivMapCache(): void {
  civMapPromise = null
}

/** Decode compact columnar wire format into standard CivTile[] */
export function decodeTilesColumnar(col: CivTilesColumnar): CivTile[] {
  const {
    count, provinces, terrains, features, resources, clusters, countyCatalog,
    q, r, lat, lng, flags, provinceIdx, terrainIdx, featureIdx, resourceIdx,
    riverEdges, borderEdges, primaryCountyIdx, countyCodesByTile, cityByTile,
    wonderByTile, landMetrics: lm, landYields: ly,
  } = col

  const tiles: CivTile[] = new Array(count)
  let li = 0
  for (let i = 0; i < count; i++) {
    const fl = flags[i]
    const isLand = (fl & 1) !== 0
    const hasLake = (fl & 2) !== 0
    const isFarmland = (fl & 4) !== 0
    const pIdx = provinceIdx[i]
    const rIdx = resourceIdx[i]
    const pcIdx = primaryCountyIdx[i]
    const key = String(i)
    const cIdxs = countyCodesByTile[key]
    const countyCodes = cIdxs ? cIdxs.map((idx) => countyCatalog[idx][0]) : []

    let metrics: CivTileMetrics | null = null
    let yields: CivYields | null = null
    if (isLand) {
      const ci = lm.clusterIdx[li]
      metrics = {
        elevation: lm.elevation[li], relief: lm.relief[li],
        tempAnnual: lm.tempAnnual[li], tempJan: lm.tempJan[li], tempJul: lm.tempJul[li],
        precip: lm.precip[li], comfortDays: lm.comfortDays[li], humidity: lm.humidity[li],
        pm25: lm.pm25[li], gdp: lm.gdp[li], gdpPc: lm.gdpPc[li],
        housingPrice: lm.housingPrice[li], population: lm.population[li],
        hsrKm: lm.hsrKm[li], airportKm: lm.airportKm[li], hospitalKm: lm.hospitalKm[li],
        scenic5a: lm.scenic5a[li], scenic4a: lm.scenic4a[li], heritage: lm.heritage[li],
        foodHeritage: lm.foodHeritage[li], giProducts: lm.giProducts[li], villages: lm.villages[li],
        disasterRisk: lm.disasterRisk[li], lyingIndex: lm.lyingIndex[li],
        scoreClimate: lm.scoreClimate[li], scoreMedical: lm.scoreMedical[li],
        scoreTransport: lm.scoreTransport[li], scoreCost: lm.scoreCost[li],
        scoreLivability: lm.scoreLivability[li], scoreSafety: lm.scoreSafety[li],
        clusterId: lm.clusterId[li], clusterName: ci >= 0 ? clusters[ci] : null,
      }
      yields = {
        food: ly.food[li], production: ly.production[li], gold: ly.gold[li],
        science: ly.science[li], culture: ly.culture[li], appeal: ly.appeal[li],
      }
      li++
    }

    tiles[i] = {
      id: `${q[i]},${r[i]}`, q: q[i], r: r[i], lat: lat[i], lng: lng[i],
      isLand, province: pIdx >= 0 ? provinces[pIdx] : null,
      terrain: terrains[terrainIdx[i]], feature: features[featureIdx[i]],
      resource: rIdx >= 0 ? resources[rIdx] : null,
      riverEdges: riverEdges[i], borderEdges: borderEdges[i], hasLake, isFarmland,
      primaryCountyCode: pcIdx >= 0 ? countyCatalog[pcIdx][0] : null,
      primaryCountyName: pcIdx >= 0 ? countyCatalog[pcIdx][1] : null,
      countyCodes, countyCount: countyCodes.length,
      cityId: cityByTile[key] ?? null, wonderId: wonderByTile[key] ?? null,
      metrics, yields,
    }
  }
  return tiles
}

export function decodeCivMapPayload(raw: CivMapWirePayload): CivMapData {
  const tiles = raw.tilesColumnar ? decodeTilesColumnar(raw.tilesColumnar) : (raw.tiles ?? [])
  return {
    meta: raw.meta,
    tiles,
    cities: raw.cities,
    wonders: raw.wonders,
    corridors: raw.corridors,
    rivers: raw.rivers,
    provinces: raw.provinces,
  }
}

function makeAbortErr(reason?: unknown): DOMException {
  return reason instanceof DOMException && reason.name === "AbortError"
    ? reason
    : new DOMException("Aborted", "AbortError")
}

/** Load, decode, and cache frontend/public/data/civ-map.json */
export function fetchCivMap(signal?: AbortSignal): Promise<CivMapData> {
  if (!civMapPromise) {
    civMapPromise = getJson<CivMapWirePayload>("/data/civ-map.json")
      .then(decodeCivMapPayload)
      .catch((err: unknown) => {
        civMapPromise = null
        throw err
      })
  }
  if (!signal) return civMapPromise
  if (signal.aborted) return Promise.reject(makeAbortErr(signal.reason))
  return new Promise<CivMapData>((resolve, reject) => {
    const onAbort = () => reject(makeAbortErr(signal.reason))
    signal.addEventListener("abort", onAbort, { once: true })
    civMapPromise!.then(
      (val) => {
        signal.removeEventListener("abort", onAbort)
        if (!signal.aborted) resolve(val)
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort)
        if (!signal.aborted) reject(err)
      },
    )
  })
}

// ---------------------------------------------------------------------------
// Pointy-top axial hex math (matches HEX_DIRS & backend/pipeline/civ_geo.py)
// ---------------------------------------------------------------------------

export function hexKey(q: number, r: number): string {
  return `${q},${r}`
}

export function axialToUnitXY(q: number, r: number): [number, number] {
  return [SQRT3 * (q + r * 0.5), 1.5 * r]
}

export function unitXYToAxial(x: number, y: number): [number, number] {
  const fq = (SQRT3 / 3) * x - (1 / 3) * y
  const fr = (2 / 3) * y
  const fs = -fq - fr
  let rq = Math.round(fq)
  let rr = Math.round(fr)
  const rs = Math.round(fs)
  const dq = Math.abs(rq - fq)
  const dr = Math.abs(rr - fr)
  const ds = Math.abs(rs - fs)
  if (dq > dr && dq > ds) {
    rq = -rr - rs
  } else if (dr > ds) {
    rr = -rq - rs
  }
  return [rq, rr]
}

export function hexDistance(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2
  const dr = r1 - r2
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2
}

/** 6 vertex coordinates in unit-radius space (clockwise from -30° NE) */
export function hexVerticesUnit(q: number, r: number): [number, number][] {
  const [cx, cy] = axialToUnitXY(q, r)
  const out: [number, number][] = []
  for (let i = 0; i < 6; i++) {
    const rad = ((60 * i - 30) * Math.PI) / 180
    out.push([cx + Math.cos(rad), cy + Math.sin(rad)])
  }
  return out
}

export function getNeighborCoords(q: number, r: number): [number, number][] {
  return HEX_DIRS.map(([dq, dr]) => [q + dq, r + dr])
}

// ---------------------------------------------------------------------------
// Spatial Index for O(1) tile / city / wonder / county lookup
// ---------------------------------------------------------------------------

export interface CivMapIndex {
  data: CivMapData
  tileByKey: Map<string, CivTile>
  cityByCode: Map<string, CivCity>
  cityByHex: Map<string, CivCity>
  wonderById: Map<string, CivWonder>
  wonderByHex: Map<string, CivWonder>
  countyToTile: Map<string, CivTile>
}

export function buildCivMapIndex(data: CivMapData): CivMapIndex {
  const tileByKey = new Map<string, CivTile>()
  const countyToTile = new Map<string, CivTile>()
  for (const tile of data.tiles) {
    tileByKey.set(tile.id, tile)
    for (const code of tile.countyCodes) {
      countyToTile.set(code, tile)
    }
  }

  const cityByCode = new Map<string, CivCity>()
  const cityByHex = new Map<string, CivCity>()
  for (const city of data.cities) {
    cityByCode.set(city.code, city)
    cityByHex.set(hexKey(city.hexQ, city.hexR), city)
  }

  const wonderById = new Map<string, CivWonder>()
  const wonderByHex = new Map<string, CivWonder>()
  for (const wonder of data.wonders) {
    wonderById.set(wonder.id, wonder)
    wonderByHex.set(hexKey(wonder.hexQ, wonder.hexR), wonder)
  }

  return { data, tileByKey, cityByCode, cityByHex, wonderById, wonderByHex, countyToTile }
}

// ---------------------------------------------------------------------------
// Lens value extraction & quantile-clamped 0..1 normalization
// ---------------------------------------------------------------------------

export function getTileLensValue(tile: CivTile, lens: CivLensId): number | null {
  if (!tile.isLand || lens === "terrain") return null
  const m = tile.metrics
  const y = tile.yields
  if (!m) return null
  switch (lens) {
    case "livability":
      return m.lyingIndex
    case "climate":
      return m.scoreClimate
    case "gold":
      return m.gdpPc
    case "housing":
      return m.housingPrice
    case "culture":
      return y ? y.culture : null
    case "transport":
      return m.scoreTransport
    case "medical":
      return m.scoreMedical
    case "safety":
      return m.scoreSafety
    case "population":
      return m.population !== null ? Math.round((m.population / 10000) * 10) / 10 : null
  }
}

/** Normalize raw tile lens value to [0, 1] using p10..p90 (with slight headroom to min/max) */
export function normalizeLensValue(
  raw: number | null,
  scale: CivLensScale | undefined,
): number | null {
  if (raw === null || !Number.isFinite(raw) || !scale) return null
  const lo = scale.p10
  const hi = scale.p90
  if (hi <= lo) return 0.5
  const clamped = Math.max(0, Math.min(1, (raw - lo) / (hi - lo)))
  return clamped
}

export function getTileLensNorm(
  tile: CivTile,
  lens: CivNumericLensId,
  scales: Record<CivNumericLensId, CivLensScale>,
): number | null {
  return normalizeLensValue(getTileLensValue(tile, lens), scales[lens])
}

export function sumYields(yields: CivYields | null): number {
  if (!yields) return 0
  return (
    Math.round(
      (yields.food + yields.production + yields.gold + yields.science + yields.culture + yields.appeal) * 10,
    ) / 10
  )
}

// ---------------------------------------------------------------------------
// Civ VI Personas (Victory Modes) & 4 Classic Council Advisors
// ---------------------------------------------------------------------------

export const CIV_PERSONA_PRESETS: readonly CivPersonaPreset[] = [
  {
    id: "balanced",
    name: "均衡栖居胜利",
    victoryTitle: "六维均衡 · 安居乐业",
    tagline: "兼顾气候、三甲医疗、高铁通达、房价成本与灾害安全的黄金平衡点",
    recommendedLens: "livability",
    advisorId: "domestic",
    yieldWeights: { food: 1.2, production: 0.9, gold: 1.0, science: 1.1, culture: 0.9, appeal: 1.3 },
    scoreWeights: { climate: 0.25, medical: 0.2, transport: 0.15, cost: 0.2, livability: 0.1, safety: 0.1 },
  },
  {
    id: "winter",
    name: "暖冬避寒胜利",
    victoryTitle: "候鸟南飞 · 温暖过冬",
    tagline: "寻觅一月均温温和、日照充足且湿冷极少的南方暖冬秘境",
    recommendedLens: "climate",
    advisorId: "domestic",
    yieldWeights: { food: 1.8, production: 0.6, gold: 0.9, science: 0.9, culture: 0.8, appeal: 1.5 },
    scoreWeights: { climate: 0.42, medical: 0.16, transport: 0.12, cost: 0.15, livability: 0.08, safety: 0.07 },
    climateBias: "winter",
  },
  {
    id: "summer",
    name: "清凉避暑胜利",
    victoryTitle: "盛夏消暑 · 高原海风",
    tagline: "逃离酷暑桑拿天，锁定七月均温清爽、空气洁净的高原或滨海夏都",
    recommendedLens: "climate",
    advisorId: "domestic",
    yieldWeights: { food: 1.7, production: 0.6, gold: 0.8, science: 0.9, culture: 0.9, appeal: 1.6 },
    scoreWeights: { climate: 0.4, medical: 0.14, transport: 0.12, cost: 0.16, livability: 0.1, safety: 0.08 },
    climateBias: "summer",
  },
  {
    id: "budget",
    name: "低成本躺平胜利",
    victoryTitle: "轻装简行 · 极致性价比",
    tagline: "低房价、高安全、基础高铁与医疗不掉线的宝藏性价比小城",
    recommendedLens: "housing",
    advisorId: "economic",
    yieldWeights: { food: 1.0, production: 0.7, gold: 1.8, science: 0.9, culture: 0.8, appeal: 1.2 },
    scoreWeights: { climate: 0.2, medical: 0.14, transport: 0.14, cost: 0.34, livability: 0.08, safety: 0.1 },
  },
  {
    id: "medical",
    name: "康养医疗胜利",
    victoryTitle: "三甲护航 · 安心养老",
    tagline: "三甲医院近在咫尺、PM2.5 洁净且自然灾害风险低的康养福地",
    recommendedLens: "medical",
    advisorId: "defense",
    yieldWeights: { food: 1.2, production: 0.7, gold: 0.9, science: 1.9, culture: 0.7, appeal: 1.3 },
    scoreWeights: { climate: 0.2, medical: 0.35, transport: 0.13, cost: 0.12, livability: 0.07, safety: 0.13 },
  },
  {
    id: "culture",
    name: "人文山水胜利",
    victoryTitle: "诗意栖居 · 文化奇观",
    tagline: "坐拥 5A 景区、非遗古村与地理标志风物的东方诗画慢城",
    recommendedLens: "culture",
    advisorId: "cultural",
    yieldWeights: { food: 1.0, production: 0.6, gold: 0.8, science: 0.7, culture: 2.0, appeal: 1.6 },
    scoreWeights: { climate: 0.2, medical: 0.1, transport: 0.12, cost: 0.13, livability: 0.35, safety: 0.1 },
  },
  {
    id: "metro",
    name: "都市高配胜利",
    victoryTitle: "枢纽霸权 · 科创商贸",
    tagline: "高铁机场三甲全满配、高人均产值与科创商业活力拉满的超级节点",
    recommendedLens: "gold",
    advisorId: "economic",
    yieldWeights: { food: 0.7, production: 1.7, gold: 1.6, science: 1.5, culture: 1.0, appeal: 0.8 },
    scoreWeights: { climate: 0.1, medical: 0.28, transport: 0.3, cost: 0.04, livability: 0.2, safety: 0.08 },
  },
] as const

export function getPersonaPreset(id: CivPersonaId): CivPersonaPreset {
  return CIV_PERSONA_PRESETS.find((p) => p.id === id) ?? CIV_PERSONA_PRESETS[0]
}

export function scoreCityForPersona(city: CivCity, preset: CivPersonaPreset): number {
  const m = city.metrics
  const w = preset.scoreWeights
  let num = 0
  let den = 0
  const pairs: [number, number | null][] = [
    [w.climate, m.scoreClimate],
    [w.medical, m.scoreMedical],
    [w.transport, m.scoreTransport],
    [w.cost, m.scoreCost],
    [w.livability, m.scoreLivability],
    [w.safety, m.scoreSafety],
  ]
  for (const [wt, val] of pairs) {
    if (val !== null && Number.isFinite(val)) {
      num += wt * val
      den += wt
    }
  }
  let base = den > 0 ? num / den : (m.lyingIndex ?? 50)
  if (preset.climateBias === "winter" && m.tempJan !== null) {
    base += Math.max(-10, Math.min(12, (m.tempJan - 6) * 0.9))
  } else if (preset.climateBias === "summer" && m.tempJul !== null) {
    base += Math.max(-10, Math.min(12, (25 - m.tempJul) * 1.1))
  }
  return Math.round(Math.max(0, Math.min(100, base)) * 10) / 10
}

export function rankCitiesForPersona(
  cities: CivCity[],
  personaId: CivPersonaId,
  limit = 10,
): CivPersonaMatch[] {
  const preset = getPersonaPreset(personaId)
  return cities
    .map((city) => {
      const score = scoreCityForPersona(city, preset)
      const parts: string[] = []
      if (preset.climateBias === "winter" && city.metrics.tempJan !== null) {
        parts.push(`1月 ${city.metrics.tempJan}°C`)
      } else if (preset.climateBias === "summer" && city.metrics.tempJul !== null) {
        parts.push(`7月 ${city.metrics.tempJul}°C`)
      }
      if (city.metrics.housingPrice !== null) {
        parts.push(`房价 ¥${Math.round(city.metrics.housingPrice).toLocaleString()}`)
      }
      if (city.metrics.hsrKm !== null && city.metrics.hsrKm <= 25) {
        parts.push(`高铁 ${Math.round(city.metrics.hsrKm)}km`)
      }
      if (city.metrics.scenic5a > 0) {
        parts.push(`${city.metrics.scenic5a}座5A`)
      }
      return {
        city,
        score,
        reason: parts.slice(0, 3).join(" · ") || city.epithet,
      }
    })
    .sort((a, b) => b.score - a.score || a.city.code.localeCompare(b.city.code))
    .slice(0, limit)
}

export function buildAdvisorReports(data: CivMapData): CivAdvisorReport[] {
  const cities = data.cities
  const topBy = (fn: (c: CivCity) => number) =>
    cities
      .slice()
      .sort((a, b) => fn(b) - fn(a) || a.code.localeCompare(b.code))
      .slice(0, 5)

  const reports: { id: CivAdvisorId; name: string; role: string; summary: string; lens: CivLensId; top: CivCity[] }[] = [
    {
      id: "domestic",
      name: "内政总管",
      role: "宜居与气候顾问",
      summary: "优先推荐六维综合评分与气候舒适天数拔尖的长期定居之城。",
      lens: "livability",
      top: topBy((c) => (c.metrics.lyingIndex ?? 0) * 0.65 + (c.metrics.scoreClimate ?? 0) * 0.35),
    },
    {
      id: "economic",
      name: "司农度支",
      role: "财政与性价比顾问",
      summary: "对比人均产值、高铁枢纽与居住成本，发掘低房价高配套价值洼地。",
      lens: "housing",
      top: topBy((c) => (c.metrics.scoreCost ?? 0) * 0.5 + c.yields.gold * 5.0),
    },
    {
      id: "cultural",
      name: "太史文宗",
      role: "奇观与风物顾问",
      summary: "聚焦世界遗产、5A 景区与古村非遗富集区，指引诗意山水慢城。",
      lens: "culture",
      top: topBy((c) => c.yields.culture * 7.5 + c.metrics.scenic5a * 6 + c.metrics.heritage * 1.2),
    },
    {
      id: "defense",
      name: "护疆太医",
      role: "安全与康养顾问",
      summary: "远离强震台风高发带，同时确保三甲医疗与洁净空气双重兜底。",
      lens: "safety",
      top: topBy((c) => (c.metrics.scoreSafety ?? 0) * 0.5 + (c.metrics.scoreMedical ?? 0) * 0.5),
    },
  ]

  return reports.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    summary: r.summary,
    recommendedLens: r.lens,
    topCities: r.top,
  }))
}

// ---------------------------------------------------------------------------
// Unified Search (cities, wonders, provinces, and county codes/names)
// ---------------------------------------------------------------------------

export function searchCivMap(
  index: CivMapIndex,
  rawQuery: string,
  limit = 12,
): CivSearchResult[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return []
  const results: CivSearchResult[] = []
  const seen = new Set<string>()

  const push = (item: CivSearchResult) => {
    const key = `${item.kind}:${item.id}`
    if (seen.has(key)) return
    seen.add(key)
    results.push(item)
  }

  for (const c of index.data.cities) {
    if (
      c.name.toLowerCase().includes(q) ||
      c.fullName.toLowerCase().includes(q) ||
      c.province.toLowerCase().includes(q) ||
      c.epithet.toLowerCase().includes(q) ||
      c.code === q
    ) {
      push({
        kind: "city",
        id: c.code,
        title: c.name,
        subtitle: `${c.province} · ${c.epithet}`,
        hexQ: c.hexQ,
        hexR: c.hexR,
        countyCode: c.code,
      })
      if (results.length >= limit) return results
    }
  }

  for (const w of index.data.wonders) {
    if (
      w.name.toLowerCase().includes(q) ||
      w.subtitle.toLowerCase().includes(q) ||
      w.province.toLowerCase().includes(q)
    ) {
      push({
        kind: "wonder",
        id: w.id,
        title: w.name,
        subtitle: `${w.province} · ${w.subtitle}`,
        hexQ: w.hexQ,
        hexR: w.hexR,
        countyCode: w.countyCode,
      })
      if (results.length >= limit) return results
    }
  }

  for (const p of index.data.provinces) {
    if (p.name.toLowerCase().includes(q) || p.shortName.toLowerCase().includes(q)) {
      push({
        kind: "province",
        id: p.name,
        title: p.name,
        subtitle: `${p.tileCount} 地块 · ${p.cityCount} 城池`,
        hexQ: p.centerQ,
        hexR: p.centerR,
      })
      if (results.length >= limit) return results
    }
  }

  for (const t of index.data.tiles) {
    if (!t.isLand) continue
    if (
      (t.primaryCountyName && t.primaryCountyName.toLowerCase().includes(q)) ||
      t.countyCodes.includes(q)
    ) {
      push({
        kind: "county",
        id: t.primaryCountyCode ?? t.id,
        title: t.primaryCountyName ?? t.id,
        subtitle: `${t.province ?? ""} · 地块 (${t.q}, ${t.r})`,
        hexQ: t.q,
        hexR: t.r,
        countyCode: t.primaryCountyCode,
      })
      if (results.length >= limit) return results
    }
  }

  return results
}
