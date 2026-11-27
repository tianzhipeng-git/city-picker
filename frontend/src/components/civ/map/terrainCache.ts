import type { CivLensId } from "@/lib/civTypes"
import {
  drawHexBorderEdges,
  drawHexReliefAndFeature,
  drawHexRiverEdges,
  drawHexTerrain,
  drawLandExtrusion,
  drawSpriteWithShadow,
  selectTerrainStamp,
  tileHash,
} from "@/components/civ/civCanvasArt"
import {
  computeViewportWorld,
  hexScreenRadius,
  worldToScreen,
  type CivMapCameraState,
} from "./camera"
import type { PreparedMapData, PreparedTile } from "./prepareMap"

export interface StaticTerrainBakeParams {
  prepared: PreparedMapData
  camera: CivMapCameraState
  activeLens: CivLensId
  lensColors: Map<string, string>
  showProvinceBorders: boolean
  showWonders: boolean
  spriteAtlas: HTMLImageElement | null
}

interface CacheSnapshot {
  prepared: PreparedMapData
  activeLens: CivLensId
  lensColors: Map<string, string>
  showProvinceBorders: boolean
  showWonders: boolean
  spriteAtlas: HTMLImageElement | null
  camera: CivMapCameraState
  cssW: number
  cssH: number
  dpr: number
}

const MAX_BACKING_DIM = 2800

/**
 * Offscreen padded canvas cache for the static 7,006-hex diorama base:
 * terrain fills, 2.5D coastal cliffs, rivers, borders, and depth-sorted 2.5D terrain stamps.
 * Enables 60fps panning, zooming, hovering, and animated overlays with <1ms blits.
 */
export class StaticTerrainCache {
  private canvas: HTMLCanvasElement | null = null
  private snap: CacheSnapshot | null = null

  private ensureCanvas(): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null
    if (!this.canvas) {
      this.canvas = document.createElement("canvas")
    }
    return this.canvas
  }

  private canReuse(
    params: StaticTerrainBakeParams,
    viewW: number,
    viewH: number,
    dpr: number,
    isMoving: boolean,
  ): boolean {
    const s = this.snap
    if (!s || !this.canvas) return false
    if (
      s.prepared !== params.prepared ||
      s.activeLens !== params.activeLens ||
      s.lensColors !== params.lensColors ||
      s.showProvinceBorders !== params.showProvinceBorders ||
      s.showWonders !== params.showWonders ||
      s.spriteAtlas !== params.spriteAtlas
    ) {
      return false
    }

    const zoomRatio = params.camera.zoom / s.camera.zoom
    if (isMoving) {
      if (zoomRatio < 0.68 || zoomRatio > 1.48) return false
    } else {
      if (Math.abs(zoomRatio - 1) > 0.004 || Math.abs(s.dpr - dpr) > 0.01) return false
    }

    // Check that the current viewport lies completely inside the baked offscreen world rectangle
    const curView = computeViewportWorld(params.camera, viewW, viewH)
    const bakedView = computeViewportWorld(s.camera, s.cssW, s.cssH)
    const eps = 0.25
    return (
      curView.minX >= bakedView.minX - eps &&
      curView.maxX <= bakedView.maxX + eps &&
      curView.minY >= bakedView.minY - eps &&
      curView.maxY <= bakedView.maxY + eps
    )
  }

  private bake(
    params: StaticTerrainBakeParams,
    viewW: number,
    viewH: number,
    dpr: number,
  ): void {
    const off = this.ensureCanvas()
    if (!off) return
    const ctx = off.getContext("2d")
    if (!ctx) return

    // Bake with a 1.38x pan cushion so small drags never trigger rebakes
    const marginFactor = 1.38
    const cssW = Math.ceil(viewW * marginFactor)
    const cssH = Math.ceil(viewH * marginFactor)
    const effDpr = Math.min(dpr, MAX_BACKING_DIM / Math.max(cssW, cssH))

    off.width = Math.max(1, Math.round(cssW * effDpr))
    off.height = Math.max(1, Math.round(cssH * effDpr))

    ctx.save()
    ctx.setTransform(effDpr, 0, 0, effDpr, 0, 0)
    ctx.clearRect(0, 0, cssW, cssH)

    const { prepared, camera, activeLens, lensColors, showProvinceBorders, showWonders, spriteAtlas } =
      params
    const hexRadius = hexScreenRadius(camera.zoom)
    const view = computeViewportWorld(camera, cssW, cssH)
    const cullPad = 2.6
    const isLensMode = activeLens !== "terrain"
    const showGrid = hexRadius >= 4.4

    const visibleWater: { item: PreparedTile; sx: number; sy: number }[] = []
    const visibleLand: { item: PreparedTile; sx: number; sy: number }[] = []

    // prepared.tiles is already sorted back-to-front by r ascending (wy ascending)
    for (const item of prepared.tiles) {
      if (
        item.wx < view.minX - cullPad ||
        item.wx > view.maxX + cullPad ||
        item.wy < view.minY - cullPad ||
        item.wy > view.maxY + cullPad
      ) {
        continue
      }
      const sc = worldToScreen(item.wx, item.wy, camera, cssW, cssH)
      if (item.tile.isLand) {
        visibleLand.push({ item, sx: sc.x, sy: sc.y })
      } else {
        visibleWater.push({ item, sx: sc.x, sy: sc.y })
      }
    }

    // 1. Ocean & coastal water hexes
    for (const { item, sx, sy } of visibleWater) {
      drawHexTerrain(ctx, sx, sy, hexRadius, item.tile, { showGrid })
    }

    // 2. Land hexes + 2.5D beveled coastal cliffs (north-to-south Painter's Algorithm)
    for (const { item, sx, sy } of visibleLand) {
      const lensColor = isLensMode ? (lensColors.get(item.tile.id) ?? null) : null
      drawHexTerrain(ctx, sx, sy, hexRadius, item.tile, {
        lensColor,
        lensOpacity: 0.84,
        showGrid,
      })
      if (item.coastEdgeMask && hexRadius >= 4.2) {
        drawLandExtrusion(
          ctx,
          sx,
          sy,
          Math.max(5.05, hexRadius),
          item.coastEdgeMask,
          isLensMode ? 0.85 : 1,
        )
      }
    }

    // 3. Rivers
    for (const { item, sx, sy } of visibleLand) {
      if (item.drawRiverEdges) {
        drawHexRiverEdges(ctx, sx, sy, hexRadius, item.drawRiverEdges)
      }
    }

    // 4. Provincial & national borders
    if (showProvinceBorders) {
      for (const { item, sx, sy } of visibleLand) {
        if (item.provinceBorderEdges) {
          drawHexBorderEdges(ctx, sx, sy, hexRadius, item.provinceBorderEdges, false)
        }
      }
      for (const { item, sx, sy } of visibleLand) {
        if (item.nationalBorderEdges) {
          drawHexBorderEdges(ctx, sx, sy, hexRadius, item.nationalBorderEdges, true)
        }
      }
    }

    // 5. Depth-sorted 2.5D terrain & biome feature stamps (back-to-front)
    for (const { item, sx, sy } of visibleLand) {
      const tile = item.tile
      // Keep city & wonder hexes clean so 2.5D palaces/landmarks sit prominently
      if (prepared.cityByHex.has(tile.id)) continue
      if (showWonders && prepared.wonderByHex.has(tile.id)) continue

      if (hexRadius >= 8) {
        drawHexReliefAndFeature(ctx, sx, sy, hexRadius, tile, isLensMode, spriteAtlas)
      } else if (spriteAtlas && hexRadius >= 4.0) {
        // Overview LOD: sample 2.5D miniature stamps for rich Himalayas/forests/karst/dunes
        const stamp = selectTerrainStamp(tile)
        if (!stamp) continue
        const isHeroTerrain =
          tile.terrain === "mountain" ||
          tile.feature === "karst" ||
          tile.feature === "oasis" ||
          tile.feature === "bamboo"
        if (!isHeroTerrain && tileHash(tile.q, tile.r, 211) > 0.44) continue
        drawSpriteWithShadow(
          ctx,
          spriteAtlas,
          stamp.id,
          sx,
          sy + hexRadius * stamp.yOffset,
          Math.max(8.5, hexRadius * stamp.scale * 1.18),
          {
            alpha: isLensMode ? 0.34 : 0.92,
            shadow: false,
            flipX: stamp.flipX,
          },
        )
      }
    }

    ctx.restore()
    this.snap = {
      prepared,
      activeLens,
      lensColors,
      showProvinceBorders,
      showWonders,
      spriteAtlas,
      camera: { ...camera },
      cssW,
      cssH,
      dpr: effDpr,
    }
  }

  /** Draw (or reuse cached) static terrain diorama onto target viewport context */
  draw(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    dpr: number,
    params: StaticTerrainBakeParams,
    isMoving: boolean,
  ): void {
    if (!this.canReuse(params, viewW, viewH, dpr, isMoving)) {
      this.bake(params, viewW, viewH, dpr)
    }
    const s = this.snap
    const off = this.canvas
    if (!s || !off) return

    const curScale = hexScreenRadius(params.camera.zoom)
    const bakedScale = hexScreenRadius(s.camera.zoom)
    const ratio = curScale / bakedScale

    // Project baked offscreen canvas center into current screen space
    const centerOnScreen = worldToScreen(s.camera.cx, s.camera.cy, params.camera, viewW, viewH)
    const dw = s.cssW * ratio
    const dh = s.cssH * ratio
    const dx = centerOnScreen.x - dw * 0.5
    const dy = centerOnScreen.y - dh * 0.5

    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = isMoving ? "low" : "high"
    ctx.drawImage(off, dx, dy, dw, dh)
    ctx.restore()
  }
}
