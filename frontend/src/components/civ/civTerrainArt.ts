import type { CivTile } from "@/lib/civTypes"
import { FEATURE_STYLES, MAP_STYLES, TERRAIN_PALETTES } from "./civTheme"
import { drawSpriteWithShadow, selectTerrainStamp } from "./civSpriteDraw"

export interface HexPoint {
  x: number
  y: number
}

export interface HexTerrainDrawOptions {
  /** Optional lens color override for choropleth mode; keeps subtle relief lighting */
  lensColor?: string | null
  /** 0..1 strength of lens tint over base terrain (default 0.84) */
  lensOpacity?: number
  /** Draw subtle hex hairline border */
  showGrid?: boolean
}

const SQRT3_HALF = Math.sqrt(3) / 2
const HEX_UNIT_VERTS: readonly [number, number][] = [
  [SQRT3_HALF, -0.5], // v0 (-30°, NE)
  [SQRT3_HALF, 0.5], // v1 (+30°, SE)
  [0, 1], // v2 (+90°, S)
  [-SQRT3_HALF, 0.5], // v3 (+150°, SW)
  [-SQRT3_HALF, -0.5], // v4 (+210°, NW)
  [0, -1], // v5 (+270°, N)
]

let cachedGrainPattern: CanvasPattern | null | undefined

/** Deterministic fast hash (0..1) from axial coordinates */
export function tileHash(q: number, r: number, salt = 0): number {
  let n = Math.imul(q, 374761393) ^ Math.imul(r, 668265263) ^ Math.imul(salt, 1442695041)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

/** Pointy-top hex vertices matching civTypes.ts edge convention 0..5 */
export function getHexVertices(cx: number, cy: number, radius: number): HexPoint[] {
  return HEX_UNIT_VERTS.map(([ux, uy]) => ({ x: cx + ux * radius, y: cy + uy * radius }))
}

export function traceHexPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const [ux, uy] = HEX_UNIT_VERTS[i]
    const vx = cx + ux * radius
    const vy = cy + uy * radius
    if (i === 0) ctx.moveTo(vx, vy)
    else ctx.lineTo(vx, vy)
  }
  ctx.closePath()
}

/** Cached subtle hand-painted canvas grain texture */
export function getParchmentGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (cachedGrainPattern !== undefined) return cachedGrainPattern
  if (typeof document === "undefined") {
    cachedGrainPattern = null
    return null
  }
  const tile = document.createElement("canvas")
  tile.width = 96
  tile.height = 96
  const g = tile.getContext("2d")
  if (!g) {
    cachedGrainPattern = null
    return null
  }
  for (let y = 0; y < 96; y += 2) {
    for (let x = 0; x < 96; x += 2) {
      const h = tileHash(x, y, 7)
      if (h > 0.56) {
        g.fillStyle = `rgba(255, 244, 214, ${(h - 0.56) * 0.14})`
        g.fillRect(x, y, 2, 2)
      } else if (h < 0.36) {
        g.fillStyle = `rgba(8, 12, 18, ${(0.36 - h) * 0.16})`
        g.fillRect(x, y, 2, 2)
      }
    }
  }
  cachedGrainPattern = ctx.createPattern(tile, "repeat")
  return cachedGrainPattern
}

/** Hand-painted base terrain hex with painterly sun bevel, coastal ripples, and optional lens tint */
export function drawHexTerrain(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  tile: CivTile,
  options: HexTerrainDrawOptions = {},
): void {
  const pal = TERRAIN_PALETTES[tile.terrain]
  const { lensColor = null, lensOpacity = 0.84, showGrid = true } = options
  traceHexPath(ctx, cx, cy, radius + 0.45)

  if (lensColor && tile.isLand) {
    ctx.fillStyle = pal.base
    ctx.fill()
    ctx.save()
    ctx.globalAlpha = lensOpacity
    ctx.fillStyle = lensColor
    ctx.fill()
    ctx.restore()
  } else {
    const grad = ctx.createRadialGradient(
      cx - radius * 0.28,
      cy - radius * 0.32,
      radius * 0.08,
      cx + radius * 0.12,
      cy + radius * 0.18,
      radius * 1.15,
    )
    grad.addColorStop(0, pal.highlight)
    grad.addColorStop(0.58, pal.base)
    grad.addColorStop(1, pal.shadow)
    ctx.fillStyle = grad
    ctx.fill()
  }

  if (radius >= 12) {
    const grain = getParchmentGrainPattern(ctx)
    if (grain) {
      ctx.save()
      ctx.globalAlpha = tile.isLand ? 0.42 : 0.2
      ctx.fillStyle = grain
      ctx.fill()
      ctx.restore()
    }
  }

  if (!tile.isLand && radius >= 10) {
    const waveSeed = tileHash(tile.q, tile.r, 11)
    if (tile.terrain === "coast" || waveSeed > 0.58) {
      ctx.save()
      ctx.strokeStyle =
        tile.terrain === "coast" ? "rgba(176, 232, 248, 0.22)" : "rgba(112, 174, 224, 0.12)"
      ctx.lineWidth = Math.max(0.8, radius * 0.04)
      ctx.lineCap = "round"
      const wy = cy + (waveSeed - 0.5) * radius * 0.55
      const wx = cx + (tileHash(tile.q, tile.r, 19) - 0.5) * radius * 0.3
      const span = radius * 0.34
      ctx.beginPath()
      ctx.moveTo(wx - span, wy)
      ctx.quadraticCurveTo(wx - span * 0.5, wy - radius * 0.1, wx, wy)
      ctx.quadraticCurveTo(wx + span * 0.5, wy + radius * 0.1, wx + span, wy)
      ctx.stroke()
      ctx.restore()
    }
  }

  if (tile.isLand && radius >= 9) {
    const verts = getHexVertices(cx, cy, radius * 0.96)
    ctx.beginPath()
    ctx.moveTo(verts[3].x, verts[3].y)
    ctx.lineTo(verts[4].x, verts[4].y)
    ctx.lineTo(verts[5].x, verts[5].y)
    ctx.lineTo(verts[0].x, verts[0].y)
    ctx.strokeStyle = lensColor ? "rgba(255, 248, 226, 0.12)" : "rgba(255, 245, 214, 0.17)"
    ctx.lineWidth = Math.max(0.7, radius * 0.045)
    ctx.stroke()
  }

  if (tile.hasLake && tile.isLand && radius >= 8) {
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(cx + radius * 0.05, cy + radius * 0.06, radius * 0.38, radius * 0.24, -0.22, 0, Math.PI * 2)
    ctx.fillStyle = MAP_STYLES.lake.fill
    ctx.fill()
    ctx.strokeStyle = MAP_STYLES.lake.rim
    ctx.lineWidth = Math.max(0.7, radius * 0.04)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(cx - radius * 0.04, cy, radius * 0.16, radius * 0.07, -0.22, 0, Math.PI * 2)
    ctx.fillStyle = MAP_STYLES.lake.sheen
    ctx.fill()
    ctx.restore()
  }

  if (showGrid) {
    traceHexPath(ctx, cx, cy, radius)
    ctx.strokeStyle = !tile.isLand
      ? MAP_STYLES.hexGrid.water
      : lensColor
        ? MAP_STYLES.hexGrid.lensLand
        : MAP_STYLES.hexGrid.land
    ctx.lineWidth = Math.max(0.55, Math.min(1.15, radius * 0.032))
    ctx.stroke()
  }
}

/** Procedural & 2.5D sprite relief (mountains, hills, plateau, dunes) and biome features */
export function drawHexReliefAndFeature(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  tile: CivTile,
  mutedForLens = false,
  spriteAtlas?: HTMLImageElement | null,
): void {
  if (!tile.isLand || radius < 6.5) return

  // Try crisp 2.5D sprite stamp first when atlas is loaded
  if (spriteAtlas && radius >= 8) {
    const stamp = selectTerrainStamp(tile)
    if (stamp) {
      const jitterX = (tileHash(tile.q, tile.r, 101) - 0.5) * radius * 0.14
      const jitterY = (tileHash(tile.q, tile.r, 103) - 0.5) * radius * 0.1
      const drew = drawSpriteWithShadow(
        ctx,
        spriteAtlas,
        stamp.id,
        cx + jitterX,
        cy + radius * stamp.yOffset + jitterY,
        radius * stamp.scale,
        {
          alpha: mutedForLens ? 0.36 : 0.96,
          shadow: !mutedForLens && radius >= 12,
          shadowAlpha: 0.24,
          flipX: stamp.flipX,
        },
      )
      if (drew) return
    }
  }

  ctx.save()
  if (mutedForLens) ctx.globalAlpha = 0.42

  if (tile.terrain === "mountain") drawMountainCluster(ctx, cx, cy, radius, tile.q, tile.r)
  else if (tile.terrain === "hills") drawRollingHills(ctx, cx, cy, radius, tile.q, tile.r)
  else if (tile.terrain === "plateau") drawPlateauRidges(ctx, cx, cy, radius, tile.q, tile.r)
  else if (tile.terrain === "desert") drawDesertDunes(ctx, cx, cy, radius, tile.q, tile.r)

  if (tile.feature !== "none" && tile.terrain !== "mountain") {
    switch (tile.feature) {
      case "forest":
        drawForestCluster(ctx, cx, cy, radius, tile.q, tile.r, false)
        break
      case "rainforest":
        drawForestCluster(ctx, cx, cy, radius, tile.q, tile.r, true)
        break
      case "bamboo":
        drawBambooGrove(ctx, cx, cy, radius, tile.q, tile.r)
        break
      case "karst":
        drawKarstSpires(ctx, cx, cy, radius, tile.q, tile.r)
        break
      case "marsh":
        drawMarshPools(ctx, cx, cy, radius, tile.q, tile.r)
        break
      case "oasis":
        drawOasisSpring(ctx, cx, cy, radius)
        break
    }
  }
  ctx.restore()
}

function drawMountainCluster(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const jitter = (tileHash(q, row, 3) - 0.5) * r * 0.14
  const peaks: [number, number, number, number][] = [
    [cx - r * 0.32 + jitter, cy + r * 0.24, r * 0.34, r * 0.52],
    [cx + r * 0.3 + jitter * 0.6, cy + r * 0.26, r * 0.32, r * 0.48],
    [cx + jitter * 0.5, cy + r * 0.34, r * 0.44, r * 0.78],
  ]
  for (const [px, baseY, halfW, h] of peaks) {
    const tipY = baseY - h
    ctx.beginPath()
    ctx.moveTo(px + halfW * 0.1, baseY)
    ctx.lineTo(px + halfW * 1.15, baseY + r * 0.08)
    ctx.lineTo(px + halfW * 0.55, baseY - h * 0.2)
    ctx.closePath()
    ctx.fillStyle = "rgba(14, 18, 24, 0.26)"
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(px, tipY)
    ctx.lineTo(px - halfW, baseY)
    ctx.lineTo(px + halfW * 0.06, baseY)
    ctx.closePath()
    ctx.fillStyle = "#8a857b"
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(px, tipY)
    ctx.lineTo(px + halfW * 0.06, baseY)
    ctx.lineTo(px + halfW, baseY)
    ctx.closePath()
    ctx.fillStyle = "#4d4b47"
    ctx.fill()

    if (h >= r * 0.5) {
      ctx.beginPath()
      ctx.moveTo(px, tipY)
      ctx.lineTo(px - halfW * 0.34, tipY + h * 0.34)
      ctx.lineTo(px - halfW * 0.08, tipY + h * 0.27)
      ctx.lineTo(px + halfW * 0.08, tipY + h * 0.36)
      ctx.lineTo(px + halfW * 0.34, tipY + h * 0.32)
      ctx.closePath()
      ctx.fillStyle = "#edf4fa"
      ctx.fill()
    }
  }
}

function drawRollingHills(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const dx = (tileHash(q, row, 5) - 0.5) * r * 0.16
  const mounds: [number, number, number, number][] = [
    [cx - r * 0.24 + dx, cy + r * 0.12, r * 0.34, r * 0.2],
    [cx + r * 0.22 + dx, cy + r * 0.18, r * 0.32, r * 0.18],
    [cx + dx * 0.5, cy + r * 0.3, r * 0.4, r * 0.22],
  ]
  for (const [mx, my, w, h] of mounds) {
    ctx.beginPath()
    ctx.moveTo(mx - w, my)
    ctx.quadraticCurveTo(mx, my - h * 1.65, mx + w, my)
    ctx.closePath()
    ctx.fillStyle = "rgba(63, 76, 38, 0.45)"
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(mx - w * 0.85, my - h * 0.08)
    ctx.quadraticCurveTo(mx - w * 0.1, my - h * 1.48, mx + w * 0.35, my - h * 0.6)
    ctx.strokeStyle = "rgba(218, 224, 152, 0.38)"
    ctx.lineWidth = Math.max(0.8, r * 0.045)
    ctx.stroke()
  }
}

function drawPlateauRidges(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const shift = (tileHash(q, row, 9) - 0.5) * r * 0.14
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.42 + shift, cy + r * 0.18)
  ctx.lineTo(cx - r * 0.28 + shift, cy - r * 0.14)
  ctx.lineTo(cx + r * 0.24 + shift, cy - r * 0.14)
  ctx.lineTo(cx + r * 0.44 + shift, cy + r * 0.18)
  ctx.closePath()
  ctx.fillStyle = "rgba(116, 90, 58, 0.45)"
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.28 + shift, cy - r * 0.14)
  ctx.lineTo(cx + r * 0.24 + shift, cy - r * 0.14)
  ctx.strokeStyle = "rgba(240, 219, 180, 0.5)"
  ctx.lineWidth = Math.max(0.9, r * 0.055)
  ctx.stroke()
}

function drawDesertDunes(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const off = (tileHash(q, row, 13) - 0.5) * r * 0.16
  ctx.strokeStyle = "rgba(130, 96, 46, 0.42)"
  ctx.lineWidth = Math.max(0.85, r * 0.048)
  ctx.lineCap = "round"
  for (const dy of [-r * 0.16, r * 0.16]) {
    ctx.beginPath()
    ctx.moveTo(cx - r * 0.42 + off, cy + dy)
    ctx.bezierCurveTo(cx - r * 0.14 + off, cy + dy - r * 0.14, cx + r * 0.14 + off, cy + dy + r * 0.14, cx + r * 0.42 + off, cy + dy - r * 0.04)
    ctx.stroke()
  }
}

function drawForestCluster(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number, isRainforest: boolean): void {
  const style = FEATURE_STYLES[isRainforest ? "rainforest" : "forest"]
  const count = r >= 22 ? 6 : 4
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + tileHash(q, row, i + 21) * 0.8
    const dist = r * (0.14 + tileHash(q, row, i + 41) * 0.28)
    const tx = cx + Math.cos(a) * dist
    const ty = cy + Math.sin(a) * dist * 0.82
    const tr = r * (isRainforest ? 0.17 : 0.145)
    ctx.beginPath()
    ctx.ellipse(tx + tr * 0.25, ty + tr * 0.45, tr * 0.9, tr * 0.45, 0, 0, Math.PI * 2)
    ctx.fillStyle = "rgba(12, 24, 14, 0.28)"
    ctx.fill()
    if (isRainforest) {
      ctx.beginPath()
      ctx.arc(tx, ty, tr, 0, Math.PI * 2)
      ctx.fillStyle = i % 2 === 0 ? style.primary : style.secondary
      ctx.fill()
      ctx.beginPath()
      ctx.arc(tx - tr * 0.26, ty - tr * 0.26, tr * 0.42, 0, Math.PI * 2)
      ctx.fillStyle = style.highlight
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.moveTo(tx, ty - tr * 1.45)
      ctx.lineTo(tx - tr * 0.9, ty + tr * 0.45)
      ctx.lineTo(tx + tr * 0.9, ty + tr * 0.45)
      ctx.closePath()
      ctx.fillStyle = i % 2 === 0 ? style.primary : style.secondary
      ctx.fill()
    }
  }
}

function drawBambooGrove(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const style = FEATURE_STYLES.bamboo
  const stalks = [-0.26, -0.05, 0.15, 0.3]
  for (let i = 0; i < stalks.length; i++) {
    const sx = cx + stalks[i] * r + (tileHash(q, row, i + 60) - 0.5) * r * 0.08
    const baseY = cy + r * 0.34
    const topY = cy - r * (0.24 + (i % 2) * 0.16)
    ctx.beginPath()
    ctx.moveTo(sx, baseY)
    ctx.quadraticCurveTo(sx + r * 0.06, (baseY + topY) / 2, sx + r * 0.03, topY)
    ctx.strokeStyle = i % 2 === 0 ? style.primary : style.secondary
    ctx.lineWidth = Math.max(1.1, r * 0.06)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(sx + r * 0.09, topY + r * 0.05, r * 0.14, r * 0.045, -0.45, 0, Math.PI * 2)
    ctx.fillStyle = style.highlight
    ctx.fill()
  }
}

function drawKarstSpires(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const style = FEATURE_STYLES.karst
  const jitter = (tileHash(q, row, 71) - 0.5) * r * 0.1
  const spires: [number, number, number, number][] = [
    [cx - r * 0.28 + jitter, cy + r * 0.24, r * 0.16, r * 0.48],
    [cx + r * 0.24 + jitter, cy + r * 0.26, r * 0.15, r * 0.44],
    [cx + jitter * 0.5, cy + r * 0.3, r * 0.18, r * 0.62],
  ]
  for (const [sx, baseY, w, h] of spires) {
    ctx.beginPath()
    ctx.moveTo(sx - w, baseY)
    ctx.quadraticCurveTo(sx - w * 0.8, baseY - h, sx, baseY - h)
    ctx.quadraticCurveTo(sx + w * 0.8, baseY - h, sx + w, baseY)
    ctx.closePath()
    ctx.fillStyle = style.primary
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(sx, baseY - h)
    ctx.quadraticCurveTo(sx + w * 0.78, baseY - h, sx + w, baseY)
    ctx.lineTo(sx, baseY)
    ctx.closePath()
    ctx.fillStyle = style.shadow
    ctx.fill()
  }
}

function drawMarshPools(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, q: number, row: number): void {
  const style = FEATURE_STYLES.marsh
  const shift = (tileHash(q, row, 83) - 0.5) * r * 0.12
  ctx.fillStyle = style.primary
  ctx.beginPath()
  ctx.ellipse(cx - r * 0.14 + shift, cy + r * 0.08, r * 0.28, r * 0.14, 0.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = style.secondary
  ctx.beginPath()
  ctx.ellipse(cx + r * 0.18 + shift, cy - r * 0.1, r * 0.22, r * 0.11, -0.2, 0, Math.PI * 2)
  ctx.fill()
}

function drawOasisSpring(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const style = FEATURE_STYLES.oasis
  ctx.beginPath()
  ctx.ellipse(cx, cy + r * 0.06, r * 0.32, r * 0.2, 0, 0, Math.PI * 2)
  ctx.fillStyle = style.primary
  ctx.fill()
  ctx.strokeStyle = style.secondary
  ctx.lineWidth = Math.max(1.2, r * 0.08)
  ctx.stroke()
}

/** Draw glowing sapphire rivers along hex edges 0..5 matching civTypes.ts bitmask */
export function drawHexRiverEdges(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  riverEdges: number,
): void {
  if (!riverEdges) return
  const verts = getHexVertices(cx, cy, radius)
  const baseW = Math.max(1.6, radius * 0.125)
  ctx.save()
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  for (let e = 0; e < 6; e++) {
    if ((riverEdges & (1 << e)) === 0) continue
    const a = verts[e]
    const b = verts[(e + 1) % 6]
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(mx + (cx - mx) * 0.1, my + (cy - my) * 0.1, b.x, b.y)
    ctx.strokeStyle = MAP_STYLES.river.glow
    ctx.lineWidth = baseW * 1.75
    ctx.stroke()
    ctx.strokeStyle = MAP_STYLES.river.channel
    ctx.lineWidth = baseW
    ctx.stroke()
    ctx.strokeStyle = MAP_STYLES.river.highlight
    ctx.lineWidth = Math.max(0.65, baseW * 0.34)
    ctx.stroke()
  }
  ctx.restore()
}

/** Draw provincial or national frontier borders along hex edges 0..5 */
export function drawHexBorderEdges(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  borderEdges: number,
  isNational = false,
): void {
  if (!borderEdges) return
  const verts = getHexVertices(cx, cy, radius)
  ctx.save()
  ctx.lineCap = "round"
  for (let e = 0; e < 6; e++) {
    if ((borderEdges & (1 << e)) === 0) continue
    const a = verts[e]
    const b = verts[(e + 1) % 6]
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    if (isNational) {
      ctx.strokeStyle = MAP_STYLES.border.nationalHalo
      ctx.lineWidth = Math.max(2.6, radius * 0.13)
      ctx.stroke()
      ctx.strokeStyle = MAP_STYLES.border.nationalStroke
      ctx.lineWidth = Math.max(1.2, radius * 0.055)
      ctx.stroke()
    } else {
      ctx.setLineDash([Math.max(2.5, radius * 0.15), Math.max(2, radius * 0.11)])
      ctx.strokeStyle = MAP_STYLES.border.provinceStroke
      ctx.lineWidth = Math.max(0.95, radius * 0.045)
      ctx.stroke()
    }
  }
  ctx.restore()
}
