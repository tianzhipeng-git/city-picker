import type { CivCity, CivLensId, CivTile, CivWonder, CivYieldKey } from "@/lib/civTypes"
import {
  cityTierSpriteId,
  drawCityBanner,
  drawCityModel,
  drawCompassRose,
  drawCorridorPath,
  drawResourceBadge,
  drawSpriteWithShadow,
  drawViewportVignette,
  drawWonderPin,
  getParchmentGrainPattern,
  traceHexPath,
  type BannerBounds,
  type HexPoint,
} from "@/components/civ/civCanvasArt"
import {
  CITY_TIER_STYLES,
  CIV_HUD,
  MAP_STYLES,
  YIELD_ORDER,
  YIELD_TOKENS,
} from "@/components/civ/civTheme"
import {
  axialToWorld,
  computeViewportWorld,
  hexScreenRadius,
  worldToScreen,
  type CivMapCameraState,
} from "./camera"
import type { PreparedCity, PreparedMapData, PreparedWonder } from "./prepareMap"
import type { StaticTerrainCache } from "./terrainCache"

export interface HitWonder {
  wonder: CivWonder
  x: number
  y: number
  radius: number
}

export interface HitBanner {
  city: CivCity
  bounds: BannerBounds
}

export interface FrameHitTargets {
  wonders: HitWonder[]
  banners: HitBanner[]
}

export interface RenderFrameParams {
  prepared: PreparedMapData
  camera: CivMapCameraState
  dpr: number
  isMoving: boolean
  terrainCache: StaticTerrainCache
  spriteAtlas: HTMLImageElement | null
  activeLens: CivLensId
  lensColors: Map<string, string>
  selectedTileId: string | null
  selectedCityCode: string | null
  selectedWonderId: string | null
  hoveredTileId: string | null
  hoveredCityCode: string | null
  hoveredWonderId: string | null
  highlightedCityCodes?: Set<string>
  showYieldIcons: boolean
  showTradeRoutes: boolean
  showWonders: boolean
  showProvinceBorders: boolean
  animPhase: number
}

type DioramaActor =
  | { kind: "city"; sortY: number; item: PreparedCity }
  | { kind: "wonder"; sortY: number; item: PreparedWonder }

function boxesOverlap(a: BannerBounds, b: BannerBounds, pad = 6): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  )
}

function estimateBannerBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  city: CivCity,
  scale: number,
  showDistricts: boolean,
  showEpithet: boolean,
): BannerBounds {
  const fontSize = Math.round(
    (city.tier === "capital" ? 13 : city.tier === "metropolis" ? 12 : 11) * scale,
  )
  const bannerH = Math.round(fontSize + 9)
  const popR = Math.round(bannerH * 0.52)
  ctx.font = `700 ${fontSize}px ${CIV_HUD.serifFont}`
  const nameText = city.tier === "capital" ? `★ ${city.name}` : city.name
  const padRight = Math.round(9 * scale)
  const padLeft = Math.round(popR * 1.35 + 6)
  const w = Math.ceil(padLeft + ctx.measureText(nameText).width + padRight)
  let h = bannerH
  if (showDistricts && city.districts.length > 0) h += 10
  if (showEpithet && city.epithet) h += 18
  return { x: Math.round(x - w / 2), y: Math.round(y - bannerH / 2), w, h }
}

function drawYieldPips(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hexRadius: number,
  tile: CivTile,
): void {
  const y = tile.yields
  if (!tile.isLand || !y) return

  const ranked: { key: CivYieldKey; val: number }[] = []
  for (const key of YIELD_ORDER) {
    const val = y[key]
    if (val >= 4.2) ranked.push({ key, val })
  }
  if (ranked.length === 0) return
  ranked.sort((a, b) => b.val - a.val)
  const top = ranked.slice(0, hexRadius >= 26 ? 3 : 2)

  const showNums = hexRadius >= 31
  const pipR = showNums
    ? Math.min(7.5, hexRadius * 0.2)
    : Math.max(3.1, Math.min(4.8, hexRadius * 0.145))
  const step = showNums ? pipR * 2.28 : pipR * 2.45
  const startX = sx - ((top.length - 1) * step) / 2
  const py = sy + hexRadius * 0.44

  ctx.save()
  for (let i = 0; i < top.length; i++) {
    const px = startX + i * step
    const tok = YIELD_TOKENS[top[i].key]
    ctx.beginPath()
    ctx.arc(px, py, pipR, 0, Math.PI * 2)
    ctx.fillStyle = "rgba(10, 18, 28, 0.86)"
    ctx.fill()
    ctx.strokeStyle = tok.color
    ctx.lineWidth = showNums ? 1.2 : 1.35
    ctx.stroke()

    if (showNums) {
      ctx.fillStyle = tok.color
      ctx.font = `700 ${Math.round(pipR * 1.15)}px ${CIV_HUD.sansFont}`
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(String(Math.round(top[i].val)), px, py + 0.5)
    } else {
      ctx.beginPath()
      ctx.arc(px, py, pipR * 0.48, 0, Math.PI * 2)
      ctx.fillStyle = tok.color
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawOceanBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CivMapCameraState,
): void {
  const grad = ctx.createRadialGradient(
    width * 0.5, height * 0.46, Math.min(width, height) * 0.08,
    width * 0.5, height * 0.5, Math.hypot(width, height) * 0.65,
  )
  grad.addColorStop(0, "#133554")
  grad.addColorStop(0.55, "#0c243c")
  grad.addColorStop(1, "#071626")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)

  const grain = getParchmentGrainPattern(ctx)
  if (grain) {
    ctx.save()
    ctx.globalAlpha = 0.2
    ctx.fillStyle = grain
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  const scale = hexScreenRadius(camera.zoom)
  const step = 24
  const view = computeViewportWorld(camera, width, height)
  ctx.save()
  ctx.strokeStyle = "rgba(130, 186, 224, 0.06)"
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let wx = Math.floor(view.minX / step) * step; wx <= view.maxX; wx += step) {
    const sx = width * 0.5 + (wx - camera.cx) * scale
    ctx.moveTo(sx, 0)
    ctx.lineTo(sx, height)
  }
  for (let wy = Math.floor(view.minY / step) * step; wy <= view.maxY; wy += step) {
    const sy = height * 0.5 + (wy - camera.cy) * scale
    ctx.moveTo(0, sy)
    ctx.lineTo(width, sy)
  }
  ctx.stroke()
  ctx.restore()
}

function drawHexSelectionRing(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radius: number,
  kind: "selected" | "hover" | "highlighted",
  animPhase: number,
): void {
  ctx.save()
  traceHexPath(ctx, sx, sy, radius * 0.98)
  if (kind === "selected") {
    ctx.fillStyle = "rgba(255, 240, 188, 0.14)"
    ctx.fill()
    ctx.shadowColor = MAP_STYLES.selection.selectedGlow
    ctx.shadowBlur = 10 + Math.sin(animPhase * Math.PI * 2) * 3
    ctx.strokeStyle = MAP_STYLES.selection.selectedStroke
    ctx.lineWidth = Math.max(2, radius * 0.095)
  } else if (kind === "hover") {
    ctx.fillStyle = MAP_STYLES.selection.hoverFill
    ctx.fill()
    ctx.strokeStyle = MAP_STYLES.selection.hoverStroke
    ctx.lineWidth = Math.max(1.3, radius * 0.065)
  } else {
    ctx.strokeStyle = "rgba(242, 205, 116, 0.72)"
    ctx.lineWidth = Math.max(1.5, radius * 0.075)
    ctx.setLineDash([4, 3])
  }
  ctx.stroke()
  ctx.restore()
}

function inWorldView(wx: number, wy: number, view: { minX: number; maxX: number; minY: number; maxY: number }, pad: number): boolean {
  return wx >= view.minX - pad && wx <= view.maxX + pad && wy >= view.minY - pad && wy <= view.maxY + pad
}

function shouldRenderCityModel(
  city: CivCity,
  hexRadius: number,
  isFocused: boolean,
  isHighlighted: boolean,
): boolean {
  if (isFocused || isHighlighted) return true
  if (city.tier === "capital") return true
  if (city.tier === "metropolis") return hexRadius >= 6.8
  if (city.tier === "city") return hexRadius >= 11.5
  return hexRadius >= 16.5
}

/** Execute all V2 2.5D Civ VI layered Canvas 2D passes and return frame hit targets */
export function renderCivMapFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: RenderFrameParams,
): FrameHitTargets {
  const {
    prepared,
    camera,
    dpr,
    isMoving,
    terrainCache,
    spriteAtlas,
    activeLens,
    lensColors,
    selectedTileId,
    selectedCityCode,
    selectedWonderId,
    hoveredTileId,
    hoveredCityCode,
    hoveredWonderId,
    highlightedCityCodes,
    showYieldIcons,
    showTradeRoutes,
    showWonders,
    showProvinceBorders,
    animPhase,
  } = params

  const hexRadius = hexScreenRadius(camera.zoom)
  const view = computeViewportWorld(camera, width, height)
  const isLensMode = activeLens !== "terrain"

  // Layer 0: Deep ocean & cartographic backdrop
  drawOceanBackdrop(ctx, width, height, camera)

  // Layers 1-4: Cached static 7,006-hex diorama (terrain, 2.5D coastal cliffs, rivers, borders, 2.5D terrain stamps)
  terrainCache.draw(
    ctx,
    width,
    height,
    dpr,
    {
      prepared,
      camera,
      activeLens,
      lensColors,
      showProvinceBorders,
      showWonders,
      spriteAtlas,
    },
    isMoving,
  )

  // Layer 5a: Cartographic river calligraphy labels
  if (hexRadius >= 5.5 && (!isLensMode || camera.zoom >= 2.2)) {
    ctx.save()
    ctx.font = `italic 600 ${Math.max(10, Math.min(13, Math.round(hexRadius * 0.72)))}px ${CIV_HUD.serifFont}`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    for (const rItem of prepared.rivers) {
      if (rItem.river.edgeCount < 35 && camera.zoom < 1.8) continue
      if (!inWorldView(rItem.wx, rItem.wy, view, 3)) continue
      const sc = worldToScreen(rItem.wx, rItem.wy, camera, width, height)
      ctx.lineWidth = 2.6
      ctx.strokeStyle = "rgba(8, 22, 38, 0.74)"
      ctx.strokeText(rItem.river.name, sc.x, sc.y)
      ctx.fillStyle = "rgba(155, 222, 255, 0.85)"
      ctx.fillText(rItem.river.name, sc.x, sc.y)
    }
    ctx.restore()
  }

  // Layer 5b: Animated Trade / Rail corridors
  if (showTradeRoutes) {
    for (const { corridor, worldPoints } of prepared.corridors) {
      const screenPts: HexPoint[] = worldPoints.map((pt) =>
        worldToScreen(pt.x, pt.y, camera, width, height),
      )
      drawCorridorPath(ctx, screenPts, corridor.kind, animPhase)
    }
  }

  // Layer 6: Yield pips & resource medallions (close/medium zoom only)
  const showResources = hexRadius >= 15.5
  const showPips = showYieldIcons && hexRadius >= 16.5
  if (showResources || showPips) {
    for (const item of prepared.tiles) {
      if (!item.tile.isLand || !inWorldView(item.wx, item.wy, view, 2.2)) continue
      const sc = worldToScreen(item.wx, item.wy, camera, width, height)
      if (showResources && item.tile.resource) {
        drawResourceBadge(ctx, sc.x, sc.y, hexRadius, item.tile.resource)
      }
      if (showPips) {
        drawYieldPips(ctx, sc.x, sc.y, hexRadius, item.tile)
      }
    }
  }

  // Layer 7: Highlighted, hovered, and selected hex rings
  if (highlightedCityCodes && highlightedCityCodes.size > 0) {
    for (const code of highlightedCityCodes) {
      const city = prepared.cityByCode.get(code)
      if (!city) continue
      const pos = axialToWorld(city.hexQ, city.hexR)
      const sc = worldToScreen(pos.x, pos.y, camera, width, height)
      drawHexSelectionRing(ctx, sc.x, sc.y, hexRadius, "highlighted", animPhase)
    }
  }

  const activeHexKeys = new Set<string>()
  if (selectedTileId) activeHexKeys.add(selectedTileId)
  if (selectedCityCode) {
    const c = prepared.cityByCode.get(selectedCityCode)
    if (c) activeHexKeys.add(`${c.hexQ},${c.hexR}`)
  }
  if (selectedWonderId) {
    const w = prepared.wonderById.get(selectedWonderId)
    if (w) activeHexKeys.add(`${w.hexQ},${w.hexR}`)
  }

  if (hoveredTileId && !activeHexKeys.has(hoveredTileId)) {
    const tile = prepared.tileByKey.get(hoveredTileId)
    if (tile) {
      const pos = axialToWorld(tile.q, tile.r)
      const sc = worldToScreen(pos.x, pos.y, camera, width, height)
      drawHexSelectionRing(ctx, sc.x, sc.y, hexRadius, "hover", animPhase)
    }
  }

  for (const key of activeHexKeys) {
    const tile = prepared.tileByKey.get(key)
    if (!tile) continue
    const pos = axialToWorld(tile.q, tile.r)
    const sc = worldToScreen(pos.x, pos.y, camera, width, height)
    drawHexSelectionRing(ctx, sc.x, sc.y, hexRadius, "selected", animPhase)
  }

  // Layer 8: Painter's Algorithm depth-sorted 2.5D Cities & Wonders (wy ascending)
  const hitWonders: HitWonder[] = []
  const actors: DioramaActor[] = []
  const actorPad = 4

  for (const item of prepared.citiesSorted) {
    if (!inWorldView(item.wx, item.wy, view, actorPad)) continue
    const isFocused = item.city.code === selectedCityCode || item.city.code === hoveredCityCode
    const isHighlighted = highlightedCityCodes?.has(item.city.code) ?? false
    if (!shouldRenderCityModel(item.city, hexRadius, isFocused, isHighlighted)) continue
    actors.push({ kind: "city", sortY: item.wy, item })
  }

  const deferredWonders: PreparedWonder[] = []
  if (showWonders) {
    for (const item of prepared.wonders) {
      if (!inWorldView(item.wx, item.wy, view, actorPad)) continue
      if (item.wonder.id === selectedWonderId || item.wonder.id === hoveredWonderId) {
        deferredWonders.push(item)
      } else {
        actors.push({ kind: "wonder", sortY: item.wy + 0.05, item })
      }
    }
  }

  actors.sort((a, b) => a.sortY - b.sortY)

  const pinScale = Math.max(0.75, Math.min(1.45, hexRadius / 13))
  const showAllWonderLabels = hexRadius >= 22

  const drawWonderActor = (item: PreparedWonder) => {
    const sc = worldToScreen(item.wx, item.wy, camera, width, height)
    const key = `${item.wonder.hexQ},${item.wonder.hexR}`
    const sharesCity = prepared.cityByHex.has(key)
    const wxOff = sharesCity ? Math.max(7, hexRadius * 0.42) : 0
    const wyOff = sharesCity ? Math.max(3, hexRadius * 0.15) : 0
    const isSelected = item.wonder.id === selectedWonderId
    const isHovered = item.wonder.id === hoveredWonderId

    drawWonderPin(ctx, sc.x + wxOff, sc.y + wyOff, pinScale, item.wonder, {
      selected: isSelected,
      hovered: isHovered,
      pulse: animPhase,
      showLabel: showAllWonderLabels || isHovered || isSelected,
      spriteAtlas,
      hexRadius,
    })
    const hitR = Math.max(12, Math.min(28, Math.max(12 * pinScale, hexRadius * 0.85)))
    hitWonders.push({ wonder: item.wonder, x: sc.x + wxOff, y: sc.y + wyOff, radius: hitR })
  }

  for (const actor of actors) {
    if (actor.kind === "city") {
      const { city, wx, wy } = actor.item
      const sc = worldToScreen(wx, wy, camera, width, height)
      const sharesWonder = showWonders && prepared.wonderByHex.has(`${city.hexQ},${city.hexR}`)
      const cxOff = sharesWonder ? -Math.max(5, hexRadius * 0.28) : 0
      const isSelected = city.code === selectedCityCode
      const isHovered = city.code === hoveredCityCode

      if (hexRadius >= 5.5) {
        drawCityModel(ctx, sc.x + cxOff, sc.y, hexRadius, city, {
          spriteAtlas,
          selected: isSelected,
          hovered: isHovered,
          showDistricts: hexRadius >= 20,
        })
      } else {
        drawSpriteWithShadow(
          ctx,
          spriteAtlas,
          cityTierSpriteId(city.tier),
          sc.x + cxOff,
          sc.y + hexRadius * 0.22,
          Math.max(15, hexRadius * 2.55),
          { shadow: true, shadowAlpha: 0.32 },
        )
      }
    } else {
      drawWonderActor(actor.item)
    }
  }
  for (const item of deferredWonders) {
    drawWonderActor(item)
  }

  // Layer 9: Smart zoom-dependent AABB-decluttered City Banners (positioned cleanly below 2.5D city base)
  const hitBanners: HitBanner[] = []
  const placedBoxes: BannerBounds[] = []
  const bannerScale = Math.max(0.84, Math.min(1.12, 0.82 + Math.min(camera.zoom, 4) * 0.08))
  const showDistrictPips = hexRadius >= 15
  const showEpithet = hexRadius >= 26

  const orderedCities: PreparedCity[] = []
  const seenCodes = new Set<string>()
  const pushCity = (item: PreparedCity) => {
    if (seenCodes.has(item.city.code)) return
    seenCodes.add(item.city.code)
    orderedCities.push(item)
  }

  for (const item of prepared.citiesSorted) {
    if (item.city.code === selectedCityCode || item.city.code === hoveredCityCode) {
      pushCity(item)
    }
  }
  for (const item of prepared.citiesSorted) {
    if (item.city.tier === "capital") pushCity(item)
  }
  if (highlightedCityCodes && highlightedCityCodes.size > 0) {
    for (const item of prepared.citiesSorted) {
      if (highlightedCityCodes.has(item.city.code)) pushCity(item)
    }
  }
  for (const item of prepared.citiesSorted) {
    pushCity(item)
  }

  for (const item of orderedCities) {
    const { city } = item
    const isFocused = city.code === selectedCityCode || city.code === hoveredCityCode
    const isHighlighted = highlightedCityCodes?.has(city.code) ?? false

    if (!isFocused && !isHighlighted && camera.zoom < CITY_TIER_STYLES[city.tier].minZoom) {
      continue
    }
    if (!inWorldView(item.wx, item.wy, view, 4)) continue

    const sc = worldToScreen(item.wx, item.wy, camera, width, height)
    // Place nameplate cleanly beneath the 2.5D city base so palace roofs stay unobstructed
    const by = sc.y + Math.max(13, Math.min(34, hexRadius * 0.62))
    const itemShowDistricts = showDistrictPips || city.code === selectedCityCode
    const itemShowEpithet = showEpithet || city.code === selectedCityCode

    const estBox = estimateBannerBox(
      ctx,
      sc.x,
      by,
      city,
      bannerScale,
      itemShowDistricts,
      itemShowEpithet,
    )

    if (!isFocused && placedBoxes.some((b) => boxesOverlap(b, estBox, 6))) {
      continue
    }

    const bounds = drawCityBanner(ctx, sc.x, by, city, {
      scale: bannerScale,
      selected: city.code === selectedCityCode,
      hovered: city.code === hoveredCityCode,
      showDistricts: itemShowDistricts,
      showEpithet: itemShowEpithet,
    })
    placedBoxes.push(bounds)
    hitBanners.push({ city, bounds })
  }

  // Layer 10: Ornate compass rose & atmospheric cartographic vignette
  if (width >= 760 && height >= 480) {
    drawCompassRose(ctx, width - 268, height - 56, 25, 0.76)
  } else if (width >= 420 && height >= 360) {
    drawCompassRose(ctx, width - 44, height - 44, 20, 0.68)
  }
  drawViewportVignette(ctx, width, height)

  return { wonders: hitWonders, banners: hitBanners }
}
