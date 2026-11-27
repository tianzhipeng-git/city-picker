import type { CivCity, CivCorridorKind, CivResource, CivWonder } from "@/lib/civTypes"
import {
  CITY_TIER_STYLES,
  CIV_HUD,
  DISTRICT_TOKENS,
  MAP_STYLES,
  RESOURCE_TOKENS,
  WONDER_CATEGORY_TOKENS,
} from "./civTheme"
import type { HexPoint } from "./civTerrainArt"
import {
  cityTierSpriteId,
  districtSpriteId,
  drawSpriteWithShadow,
  wonderSpriteId,
} from "./civSpriteDraw"

export {
  drawHexBorderEdges,
  drawHexReliefAndFeature,
  drawHexRiverEdges,
  drawHexTerrain,
  getHexVertices,
  getParchmentGrainPattern,
  tileHash,
  traceHexPath,
} from "./civTerrainArt"
export type { HexPoint, HexTerrainDrawOptions } from "./civTerrainArt"
export {
  cityTierSpriteId,
  districtSpriteId,
  drawLandExtrusion,
  drawSpriteWithShadow,
  selectTerrainStamp,
  wonderSpriteId,
} from "./civSpriteDraw"
export type { SpriteDrawOptions } from "./civSpriteDraw"

export interface CityBannerOptions {
  scale?: number
  selected?: boolean
  hovered?: boolean
  showDistricts?: boolean
  showEpithet?: boolean
}

export interface BannerBounds {
  x: number
  y: number
  w: number
  h: number
}

/** Draw animated golden trade / HSR corridors through pixel waypoints */
export function drawCorridorPath(
  ctx: CanvasRenderingContext2D,
  points: readonly HexPoint[],
  kind: CivCorridorKind,
  animPhase = 0,
): void {
  if (points.length < 2) return
  const style = MAP_STYLES.corridors[kind]

  ctx.save()
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  const traceSmooth = () => {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2
      const my = (points[i].y + points[i + 1].y) / 2
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my)
    }
    const last = points[points.length - 1]
    ctx.lineTo(last.x, last.y)
  }

  traceSmooth()
  ctx.strokeStyle = style.glow
  ctx.lineWidth = style.width * 2.5
  ctx.stroke()

  traceSmooth()
  ctx.setLineDash([...style.dash])
  ctx.lineDashOffset = -animPhase * 18
  ctx.strokeStyle = style.stroke
  ctx.lineWidth = style.width
  ctx.stroke()
  ctx.restore()
}

/** Small Civ VI style resource medallion on a hex */
export function drawResourceBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  resource: CivResource,
): void {
  if (radius < 15) return
  const tok = RESOURCE_TOKENS[resource]
  const bx = cx + radius * 0.34
  const by = cy + radius * 0.32
  const br = Math.max(5.5, Math.min(9.5, radius * 0.25))

  ctx.save()
  ctx.beginPath()
  ctx.arc(bx, by, br, 0, Math.PI * 2)
  ctx.fillStyle = tok.bg
  ctx.fill()
  ctx.strokeStyle = tok.color
  ctx.lineWidth = 1.15
  ctx.stroke()

  ctx.fillStyle = tok.color
  ctx.font = `700 ${Math.round(br * 1.12)}px ${CIV_HUD.serifFont}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(tok.glyph, bx, by + 0.5)
  ctx.restore()
}

/** Radiant World Wonder 2.5D miniature (with diamond medallion fallback before atlas loads) */
export function drawWonderPin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  wonder: CivWonder,
  options: {
    selected?: boolean
    hovered?: boolean
    pulse?: number
    showLabel?: boolean
    spriteAtlas?: HTMLImageElement | null
    hexRadius?: number
  } = {},
): void {
  const {
    selected = false,
    hovered = false,
    pulse = 0,
    showLabel = false,
    spriteAtlas = null,
    hexRadius,
  } = options
  const cat = WONDER_CATEGORY_TOKENS[wonder.category]
  const r = Math.max(8, Math.min(16, 10.5 * scale))

  ctx.save()
  const haloR = r * (1.55 + Math.sin(pulse * Math.PI * 2) * 0.14 + (selected || hovered ? 0.3 : 0))
  const glow = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, haloR)
  glow.addColorStop(0, cat.glow)
  glow.addColorStop(1, "rgba(0, 0, 0, 0)")
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2)
  ctx.fill()

  const spriteSize = Math.max(22, Math.min(68, (hexRadius ?? 13 * scale) * 2.15))
  const drewSprite = drawSpriteWithShadow(
    ctx,
    spriteAtlas,
    wonderSpriteId(wonder.iconKey),
    cx,
    cy + spriteSize * 0.14,
    spriteSize,
    { shadow: true, shadowAlpha: 0.36 },
  )

  if (drewSprite) {
    if (selected || hovered) {
      ctx.beginPath()
      ctx.ellipse(cx, cy + spriteSize * 0.16, spriteSize * 0.38, spriteSize * 0.16, 0, 0, Math.PI * 2)
      ctx.strokeStyle = "#fff2c2"
      ctx.lineWidth = selected ? 2 : 1.4
      ctx.stroke()
    }
  } else {
    ctx.beginPath()
    ctx.moveTo(cx, cy - r * 1.12)
    ctx.lineTo(cx + r * 1.02, cy)
    ctx.lineTo(cx, cy + r * 1.12)
    ctx.lineTo(cx - r * 1.02, cy)
    ctx.closePath()
    ctx.fillStyle = cat.bg
    ctx.fill()
    ctx.strokeStyle = selected || hovered ? "#fff2c2" : cat.color
    ctx.lineWidth = selected || hovered ? 2 : 1.35
    ctx.stroke()
    drawWonderGlyph(ctx, cx, cy, r * 0.48, wonder.iconKey)
  }

  if (showLabel || hovered || selected) {
    ctx.font = `600 11px ${CIV_HUD.serifFont}`
    const boxW = ctx.measureText(wonder.name).width + 14
    const boxH = 19
    const bx = cx - boxW / 2
    const labelLift = drewSprite ? spriteSize * 0.72 : r * 1.18
    const by = cy - labelLift - boxH - 4
    roundRectPath(ctx, bx, by, boxW, boxH, 4)
    ctx.fillStyle = "rgba(17, 26, 37, 0.94)"
    ctx.fill()
    ctx.strokeStyle = cat.color
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = "#fcebc0"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(wonder.name, cx, by + boxH / 2 + 0.5)
  }
  ctx.restore()
}

/** Draw a 2.5D Chinese city miniature + optional satellite district miniatures at close zoom */
export function drawCityModel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hexRadius: number,
  city: CivCity,
  options: {
    spriteAtlas?: HTMLImageElement | null
    selected?: boolean
    hovered?: boolean
    showDistricts?: boolean
  } = {},
): void {
  const { spriteAtlas = null, selected = false, hovered = false, showDistricts = true } = options
  if (hexRadius < 5.5) return

  const tierScale =
    city.tier === "capital" ? 2.25 : city.tier === "metropolis" ? 2.0 : city.tier === "city" ? 1.78 : 1.56
  const size = Math.max(16, Math.min(76, hexRadius * tierScale))

  ctx.save()
  // Soft warm spotlight / selection ring beneath city base
  if (selected || hovered || city.tier === "capital") {
    ctx.beginPath()
    ctx.ellipse(cx, cy + hexRadius * 0.24, size * 0.38, size * 0.17, 0, 0, Math.PI * 2)
    ctx.strokeStyle = selected || hovered ? "#fff1be" : "rgba(240, 203, 120, 0.55)"
    ctx.lineWidth = selected ? 2.1 : 1.25
    ctx.stroke()
  }

  // Satellite mini district models around the city at close zoom
  if (showDistricts && spriteAtlas && hexRadius >= 20 && city.districts.length > 0) {
    const offsets: readonly [number, number][] = [
      [-0.68, 0.22],
      [0.68, 0.22],
      [-0.48, -0.34],
      [0.48, -0.34],
    ]
    const count = Math.min(city.districts.length, offsets.length)
    for (let i = 0; i < count; i++) {
      const [ox, oy] = offsets[i]
      drawSpriteWithShadow(
        ctx,
        spriteAtlas,
        districtSpriteId(city.districts[i]),
        cx + hexRadius * ox,
        cy + hexRadius * oy,
        hexRadius * 0.96,
        { shadow: true, shadowAlpha: 0.28 },
      )
    }
  }

  const drew = drawSpriteWithShadow(
    ctx,
    spriteAtlas,
    cityTierSpriteId(city.tier),
    cx,
    cy + hexRadius * 0.22,
    size,
    { shadow: true, shadowAlpha: 0.36 },
  )

  // Clean fortified citadel medallion fallback before atlas finishes loading
  if (!drew) {
    const tier = CITY_TIER_STYLES[city.tier]
    const r = Math.max(4, Math.min(9.5, hexRadius * 0.34))
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = tier.bannerTop
    ctx.fill()
    ctx.strokeStyle = selected || hovered ? "#fff1be" : tier.border
    ctx.lineWidth = 1.4
    ctx.stroke()
  }
  ctx.restore()
}

function drawWonderGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  iconKey: CivWonder["iconKey"],
): void {
  ctx.fillStyle = "#fce7ab"
  ctx.strokeStyle = "#fce7ab"
  ctx.lineWidth = 1.15
  if (iconKey === "mountain") {
    ctx.beginPath()
    ctx.moveTo(cx - s, cy + s * 0.7)
    ctx.lineTo(cx - s * 0.15, cy - s * 0.8)
    ctx.lineTo(cx + s * 0.3, cy + s * 0.1)
    ctx.lineTo(cx + s * 0.65, cy - s * 0.45)
    ctx.lineTo(cx + s, cy + s * 0.7)
    ctx.closePath()
    ctx.fill()
  } else if (iconKey === "great_wall") {
    ctx.fillRect(cx - s * 0.9, cy - s * 0.2, s * 1.8, s * 0.8)
    ctx.fillRect(cx - s * 0.9, cy - s * 0.6, s * 0.45, s * 0.45)
    ctx.fillRect(cx - s * 0.22, cy - s * 0.75, s * 0.44, s * 0.6)
    ctx.fillRect(cx + s * 0.45, cy - s * 0.6, s * 0.45, s * 0.45)
  } else if (iconKey === "observatory") {
    ctx.beginPath()
    ctx.arc(cx, cy + s * 0.35, s * 0.75, Math.PI, 0)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx, cy - s * 0.2)
    ctx.lineTo(cx + s * 0.8, cy - s * 0.85)
    ctx.stroke()
  } else if (iconKey === "dam") {
    ctx.fillRect(cx - s * 0.85, cy - s * 0.45, s * 1.7, s * 0.9)
    ctx.strokeStyle = "#76d5ff"
    ctx.beginPath()
    ctx.moveTo(cx - s * 0.3, cy - s * 0.2)
    ctx.lineTo(cx - s * 0.3, cy + s * 0.55)
    ctx.moveTo(cx + s * 0.3, cy - s * 0.2)
    ctx.lineTo(cx + s * 0.3, cy + s * 0.55)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.moveTo(cx, cy - s * 0.88)
    ctx.lineTo(cx + s * 0.88, cy - s * 0.05)
    ctx.lineTo(cx - s * 0.88, cy - s * 0.05)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(cx - s * 0.62, cy + s * 0.05, s * 1.24, s * 0.6)
  }
}

/** Authentic Civ VI city nameplate with population badge, tier crown/star, and mini district pips */
export function drawCityBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  city: CivCity,
  options: CityBannerOptions = {},
): BannerBounds {
  const { scale = 1, selected = false, hovered = false, showDistricts = false, showEpithet = false } = options
  const tier = CITY_TIER_STYLES[city.tier]
  const fontSize = Math.round(
    (city.tier === "capital" ? 13 : city.tier === "metropolis" ? 12 : 11) * scale,
  )
  const bannerH = Math.round(fontSize + 9)
  const popR = Math.round(bannerH * 0.52)

  ctx.save()
  ctx.font = `700 ${fontSize}px ${CIV_HUD.serifFont}`
  const nameText = city.tier === "capital" ? `★ ${city.name}` : city.name
  const padRight = Math.round(9 * scale)
  const padLeft = Math.round(popR * 1.35 + 6)
  const bannerW = Math.ceil(padLeft + ctx.measureText(nameText).width + padRight)
  const bx = Math.round(x - bannerW / 2)
  const by = Math.round(y - bannerH / 2)

  ctx.shadowColor = "rgba(0, 0, 0, 0.65)"
  ctx.shadowBlur = selected ? 12 : 6
  ctx.shadowOffsetY = 2

  const bg = ctx.createLinearGradient(bx, by, bx, by + bannerH)
  bg.addColorStop(0, tier.bannerTop)
  bg.addColorStop(1, tier.bannerBottom)
  roundRectPath(ctx, bx, by, bannerW, bannerH, bannerH / 2)
  ctx.fillStyle = bg
  ctx.fill()

  ctx.shadowColor = "transparent"
  ctx.strokeStyle = selected || hovered ? "#fff1be" : tier.border
  ctx.lineWidth = selected ? 1.85 : hovered ? 1.5 : 1.15
  ctx.stroke()

  const popCx = bx + popR * 0.85
  const popCy = by + bannerH / 2
  ctx.beginPath()
  ctx.arc(popCx, popCy, popR, 0, Math.PI * 2)
  ctx.fillStyle = tier.popBg
  ctx.fill()
  ctx.strokeStyle = selected ? "#fff1be" : tier.popBorder
  ctx.lineWidth = 1.3
  ctx.stroke()

  ctx.fillStyle = tier.popText
  ctx.font = `700 ${Math.max(9, fontSize - 2)}px ${CIV_HUD.sansFont}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(String(city.civPop), popCx, popCy + 0.5)

  ctx.font = `700 ${fontSize}px ${CIV_HUD.serifFont}`
  ctx.fillStyle = tier.textColor
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillText(nameText, bx + padLeft, by + bannerH / 2 + 0.5)

  let totalH = bannerH
  if (showDistricts && city.districts.length > 0) {
    const gap = 8.5
    const startX = x - ((city.districts.length - 1) * gap) / 2
    const pipY = by + bannerH + 6
    for (let i = 0; i < city.districts.length; i++) {
      ctx.beginPath()
      ctx.arc(startX + i * gap, pipY, 3.2, 0, Math.PI * 2)
      ctx.fillStyle = DISTRICT_TOKENS[city.districts[i]].color
      ctx.fill()
      ctx.strokeStyle = "#101a26"
      ctx.lineWidth = 1
      ctx.stroke()
    }
    totalH += 10
  }

  if (showEpithet && city.epithet) {
    ctx.font = `500 10px ${CIV_HUD.sansFont}`
    const ew = ctx.measureText(city.epithet).width + 10
    const ey = by + totalH + 3
    roundRectPath(ctx, x - ew / 2, ey, ew, 15, 3)
    ctx.fillStyle = "rgba(12, 20, 30, 0.88)"
    ctx.fill()
    ctx.fillStyle = CIV_HUD.goldBright
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(city.epithet, x, ey + 7.5)
    totalH += 18
  }

  ctx.restore()
  return { x: bx, y: by, w: bannerW, h: totalH }
}

/** Crisp procedural antique-gold compass rose overlay for map corners */
export function drawCompassRose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha = 0.78,
): void {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fillStyle = "rgba(14, 24, 36, 0.72)"
  ctx.fill()
  ctx.strokeStyle = "rgba(201, 164, 92, 0.56)"
  ctx.lineWidth = 1.1
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(cx, cy, radius * 0.76, 0, Math.PI * 2)
  ctx.setLineDash([2, 3])
  ctx.strokeStyle = "rgba(236, 208, 142, 0.35)"
  ctx.stroke()
  ctx.setLineDash([])

  const dirs: [number, string, string][] = [
    [-Math.PI / 2, "#f7e3ad", "#b4392c"],
    [0, "#d8b263", "#7d5e29"],
    [Math.PI / 2, "#d8b263", "#7d5e29"],
    [Math.PI, "#d8b263", "#7d5e29"],
  ]
  for (const [ang, light, dark] of dirs) {
    const tipX = cx + Math.cos(ang) * radius * 0.82
    const tipY = cy + Math.sin(ang) * radius * 0.82
    const lx = cx + Math.cos(ang - Math.PI / 2) * radius * 0.14
    const ly = cy + Math.sin(ang - Math.PI / 2) * radius * 0.14
    const rx = cx + Math.cos(ang + Math.PI / 2) * radius * 0.14
    const ry = cy + Math.sin(ang + Math.PI / 2) * radius * 0.14
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(tipX, tipY)
    ctx.lineTo(rx, ry)
    ctx.closePath()
    ctx.fillStyle = light
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(tipX, tipY)
    ctx.lineTo(lx, ly)
    ctx.closePath()
    ctx.fillStyle = dark
    ctx.fill()
  }

  ctx.beginPath()
  ctx.arc(cx, cy, radius * 0.16, 0, Math.PI * 2)
  ctx.fillStyle = "#132232"
  ctx.fill()
  ctx.strokeStyle = "#ecd08e"
  ctx.lineWidth = 1.1
  ctx.stroke()

  ctx.fillStyle = "#f7e3ad"
  ctx.font = `700 ${Math.max(9, Math.round(radius * 0.25))}px ${CIV_HUD.serifFont}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText("北", cx, cy - radius - 8)
  ctx.restore()
}

/** Atmospheric cartographic parchment-dark vignette framing the map canvas */
export function drawViewportVignette(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const outerR = Math.hypot(width, height) * 0.56
  const grad = ctx.createRadialGradient(width / 2, height / 2, outerR * 0.54, width / 2, height / 2, outerR)
  grad.addColorStop(0, "rgba(7, 16, 28, 0)")
  grad.addColorStop(1, "rgba(5, 12, 22, 0.48)")
  ctx.save()
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}
