import type { CivCityTier, CivDistrict, CivTile, CivWonderIconKey } from "@/lib/civTypes"
import { CIV_SPRITE_RECTS, type CivSpriteId } from "./civSpriteManifest"
import { getHexVertices, tileHash } from "./civTerrainArt"

export interface SpriteDrawOptions {
  /** 0..1 opacity multiplier (e.g. muted under data lenses) */
  alpha?: number
  /** Draw soft oblique Civ VI ground shadow beneath the sprite */
  shadow?: boolean
  /** Shadow opacity multiplier (default 0.34) */
  shadowAlpha?: number
  /** Slight horizontal flip for organic tile variety */
  flipX?: boolean
}

/**
 * Draw an anchored 2.5D sprite from the packed WebP atlas with a warm oblique ground shadow.
 * Returns true if the sprite was drawn; false if atlas/rect is unavailable (caller falls back).
 */
export function drawSpriteWithShadow(
  ctx: CanvasRenderingContext2D,
  atlas: HTMLImageElement | null | undefined,
  spriteId: CivSpriteId,
  cx: number,
  cy: number,
  targetSize: number,
  options: SpriteDrawOptions = {},
): boolean {
  if (!atlas || !atlas.complete || atlas.naturalWidth === 0) return false
  const rect = CIV_SPRITE_RECTS[spriteId]
  if (!rect || rect.w <= 0 || rect.h <= 0) return false

  const { alpha = 1, shadow = true, shadowAlpha = 0.34, flipX = false } = options
  const scale = targetSize / Math.max(rect.w, rect.h)
  const dw = rect.w * scale
  const dh = rect.h * scale
  const drawX = cx - dw * rect.anchorX
  const drawY = cy - dh * rect.anchorY

  ctx.save()
  ctx.globalAlpha = alpha

  if (shadow) {
    ctx.save()
    ctx.globalAlpha = alpha * shadowAlpha
    ctx.fillStyle = "#0b141f"
    ctx.beginPath()
    ctx.ellipse(
      cx + dw * 0.08,
      cy + dh * 0.04,
      dw * 0.38,
      Math.max(2.5, dh * 0.14),
      0.08,
      0,
      Math.PI * 2,
    )
    ctx.fill()
    ctx.restore()
  }

  if (flipX) {
    ctx.translate(cx, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, -dw * rect.anchorX, drawY, dw, dh)
  } else {
    ctx.drawImage(atlas, rect.x, rect.y, rect.w, rect.h, drawX, drawY, dw, dh)
  }
  ctx.restore()
  return true
}

/**
 * Draw a 2.5D beveled coastal cliff & landmass depth skirt along ocean-facing hex edges.
 * `coastEdgeMask` uses civTypes.ts bitmask 0..63 where bit e means neighbor in HEX_DIRS[e] is water.
 */
export function drawLandExtrusion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  coastEdgeMask: number,
  depthScale = 1,
): void {
  if (!coastEdgeMask || radius < 5) return
  const verts = getHexVertices(cx, cy, radius + 0.4)
  const drop = Math.max(2.2, Math.min(11, radius * 0.24 * depthScale))

  ctx.save()
  // South-facing edges (SE=1, SW=2) show full 2.5D cliff skirt; E=0 & W=3 show subtle bevel
  const skirtEdges: readonly [number, string, string][] = [
    [1, "#4c3e2e", "#2b241c"],
    [2, "#63513a", "#3a2f22"],
    [0, "rgba(70, 58, 44, 0.72)", "rgba(38, 31, 24, 0.72)"],
    [3, "rgba(92, 76, 56, 0.68)", "rgba(50, 41, 31, 0.68)"],
  ]

  for (const [edge, topCol, botCol] of skirtEdges) {
    if ((coastEdgeMask & (1 << edge)) === 0) continue
    const a = verts[edge]
    const b = verts[(edge + 1) % 6]
    const edgeDrop = edge === 1 || edge === 2 ? drop : drop * 0.55

    const grad = ctx.createLinearGradient(0, Math.min(a.y, b.y), 0, Math.max(a.y, b.y) + edgeDrop)
    grad.addColorStop(0, topCol)
    grad.addColorStop(1, botCol)

    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.lineTo(b.x, b.y + edgeDrop)
    ctx.lineTo(a.x, a.y + edgeDrop)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()

    // Coastal surf foam line along base of cliff
    ctx.beginPath()
    ctx.moveTo(a.x, a.y + edgeDrop + 0.6)
    ctx.lineTo(b.x, b.y + edgeDrop + 0.6)
    ctx.strokeStyle = "rgba(182, 232, 248, 0.42)"
    ctx.lineWidth = Math.max(0.8, radius * 0.045)
    ctx.lineCap = "round"
    ctx.stroke()
  }

  // Subtle pale shoreline highlight on north/all coast edges
  for (let e = 0; e < 6; e++) {
    if ((coastEdgeMask & (1 << e)) === 0) continue
    const a = verts[e]
    const b = verts[(e + 1) % 6]
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.strokeStyle = "rgba(232, 220, 186, 0.36)"
    ctx.lineWidth = Math.max(0.75, radius * 0.04)
    ctx.stroke()
  }
  ctx.restore()
}

/** Pick the best 2.5D terrain/feature stamp sprite for a land tile (or null if none). */
export function selectTerrainStamp(
  tile: CivTile,
): { id: CivSpriteId; scale: number; yOffset: number; flipX: boolean } | null {
  if (!tile.isLand) return null
  const flipX = tileHash(tile.q, tile.r, 91) > 0.5

  if (tile.terrain === "mountain") {
    const elev = tile.metrics?.elevation ?? 0
    const isSnowy = elev >= 3000 || tile.lat >= 36 || tileHash(tile.q, tile.r, 17) > 0.52
    return { id: isSnowy ? "stamp_mountain_snow" : "stamp_mountain_rock", scale: 1.98, yOffset: 0.24, flipX }
  }
  if (tile.feature === "karst") {
    return { id: "stamp_karst_peaks", scale: 1.75, yOffset: 0.22, flipX }
  }
  if (tile.feature === "bamboo") {
    return { id: "stamp_forest_bamboo", scale: 1.62, yOffset: 0.2, flipX }
  }
  if (tile.feature === "oasis") {
    return { id: "stamp_oasis", scale: 1.5, yOffset: 0.16, flipX }
  }
  if (tile.feature === "rainforest") {
    return { id: "stamp_forest_broad", scale: 1.66, yOffset: 0.18, flipX }
  }
  if (tile.feature === "forest") {
    const isNorth = tile.lat >= 34 || tile.terrain === "tundra" || (tile.metrics?.elevation ?? 0) >= 1600
    return { id: isNorth ? "stamp_forest_pine" : "stamp_forest_broad", scale: 1.62, yOffset: 0.18, flipX }
  }
  if (tile.terrain === "hills") {
    return { id: "stamp_hills_terraced", scale: 1.62, yOffset: 0.18, flipX }
  }
  if (tile.terrain === "desert") {
    return { id: "stamp_desert_dunes", scale: 1.54, yOffset: 0.16, flipX }
  }
  if (tile.isFarmland && (tile.terrain === "grassland" || tile.terrain === "plains")) {
    return { id: "stamp_farmland_rice", scale: 1.52, yOffset: 0.16, flipX }
  }
  return null
}

export function cityTierSpriteId(tier: CivCityTier): CivSpriteId {
  return `city_${tier}`
}

export function districtSpriteId(district: CivDistrict): CivSpriteId {
  return `dist_${district}`
}

export function wonderSpriteId(iconKey: CivWonderIconKey): CivSpriteId {
  return `wonder_${iconKey}`
}
