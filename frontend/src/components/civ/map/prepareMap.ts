import type {
  CivCity,
  CivCityTier,
  CivCorridor,
  CivMapData,
  CivRiverInfo,
  CivTile,
  CivWonder,
} from "@/lib/civTypes"
import { HEX_DIRS } from "@/lib/civTypes"
import { axialToWorld, type WorldPoint } from "./camera"

export interface PreparedTile {
  tile: CivTile
  wx: number
  wy: number
  drawRiverEdges: number
  provinceBorderEdges: number
  nationalBorderEdges: number
  /** Water-neighbor bitmask 0..63 for 2.5D beveled coastal cliffs */
  coastEdgeMask: number
}

export interface PreparedCorridor {
  corridor: CivCorridor
  worldPoints: WorldPoint[]
}

export interface PreparedCity {
  city: CivCity
  wx: number
  wy: number
}

export interface PreparedWonder {
  wonder: CivWonder
  wx: number
  wy: number
}

export interface PreparedRiver {
  river: CivRiverInfo
  wx: number
  wy: number
}

export interface PreparedMapData {
  /** Tiles sorted back-to-front by r ascending (wy ascending) for 2.5D Painter's Algorithm */
  tiles: PreparedTile[]
  tileByKey: Map<string, CivTile>
  cityByCode: Map<string, CivCity>
  cityByHex: Map<string, CivCity>
  wonderById: Map<string, CivWonder>
  wonderByHex: Map<string, CivWonder>
  corridors: PreparedCorridor[]
  citiesSorted: PreparedCity[]
  wonders: PreparedWonder[]
  rivers: PreparedRiver[]
}

const TIER_PRIORITY: Record<CivCityTier, number> = {
  capital: 0,
  metropolis: 1,
  city: 2,
  town: 3,
}

/** Precompute world coords, coastal cliff masks, deduplicated river/border masks & depth order */
export function prepareMapData(data: CivMapData): PreparedMapData {
  const tileByKey = new Map<string, CivTile>()
  for (const tile of data.tiles) {
    tileByKey.set(tile.id, tile)
  }

  const tiles: PreparedTile[] = data.tiles
    .map((tile) => {
      const pos = axialToWorld(tile.q, tile.r)
      let drawRiverEdges = 0
      let provinceBorderEdges = 0
      let nationalBorderEdges = 0
      let coastEdgeMask = 0

      for (let e = 0; e < 6; e++) {
        const bit = 1 << e
        const [dq, dr] = HEX_DIRS[e]
        const nb = tileByKey.get(`${tile.q + dq},${tile.r + dr}`)
        const oppBit = 1 << ((e + 3) % 6)

        if (tile.isLand && nb && !nb.isLand) {
          coastEdgeMask |= bit
        }

        if ((tile.riverEdges & bit) !== 0) {
          if (e < 3 || !nb || (nb.riverEdges & oppBit) === 0) {
            drawRiverEdges |= bit
          }
        }

        if (tile.isLand && (tile.borderEdges & bit) !== 0) {
          if (!nb) {
            nationalBorderEdges |= bit
          } else if (nb.isLand && nb.province !== tile.province) {
            if (e < 3 || (nb.borderEdges & oppBit) === 0) {
              provinceBorderEdges |= bit
            }
          }
        }
      }

      return {
        tile,
        wx: pos.x,
        wy: pos.y,
        drawRiverEdges,
        provinceBorderEdges,
        nationalBorderEdges,
        coastEdgeMask,
      }
    })
    // Strict north-to-south (wy ascending) sort for 2.5D Painter's Algorithm overlap
    .sort((a, b) => a.tile.r - b.tile.r || a.tile.q - b.tile.q)

  const cityByCode = new Map<string, CivCity>()
  const cityByHex = new Map<string, CivCity>()
  for (const city of data.cities) {
    cityByCode.set(city.code, city)
    cityByHex.set(`${city.hexQ},${city.hexR}`, city)
  }

  const wonderById = new Map<string, CivWonder>()
  const wonderByHex = new Map<string, CivWonder>()
  const wonders: PreparedWonder[] = data.wonders.map((wonder) => {
    wonderById.set(wonder.id, wonder)
    wonderByHex.set(`${wonder.hexQ},${wonder.hexR}`, wonder)
    const pos = axialToWorld(wonder.hexQ, wonder.hexR)
    return { wonder, wx: pos.x, wy: pos.y }
  })

  const citiesSorted: PreparedCity[] = data.cities
    .slice()
    .sort(
      (a, b) =>
        TIER_PRIORITY[a.tier] - TIER_PRIORITY[b.tier] ||
        b.civPop - a.civPop ||
        a.code.localeCompare(b.code),
    )
    .map((city) => {
      const pos = axialToWorld(city.hexQ, city.hexR)
      return { city, wx: pos.x, wy: pos.y }
    })

  const corridors: PreparedCorridor[] = data.corridors.map((corridor) => ({
    corridor,
    worldPoints: corridor.path.map(([q, r]) => axialToWorld(q, r)),
  }))

  const rivers: PreparedRiver[] = data.rivers.map((river) => {
    const pos = axialToWorld(river.labelQ, river.labelR)
    return { river, wx: pos.x, wy: pos.y }
  })

  return {
    tiles,
    tileByKey,
    cityByCode,
    cityByHex,
    wonderById,
    wonderByHex,
    corridors,
    citiesSorted,
    wonders,
    rivers,
  }
}
