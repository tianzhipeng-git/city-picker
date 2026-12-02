import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from "react"
import type {
  CivCity,
  CivLensId,
  CivMapData,
  CivPersonaId,
  CivTile,
  CivWonder,
} from "@/lib/civTypes"
import { useCivSpriteAtlas } from "@/components/civ/civSpriteLoader"
import {
  axialToWorld,
  camerasNearlyEqual,
  clampCamera,
  clampZoom,
  computeFitCamera,
  computeViewportWorld,
  hexScreenRadius,
  lerpCamera,
  zoomAroundScreenPoint,
  type CivMapCameraState,
  type CivMapController,
  type CivViewportWorld,
} from "./camera"
import { evaluateTileLens } from "./lensMetric"
import { prepareMapData } from "./prepareMap"
import { renderCivMapFrame, type FrameHitTargets } from "./renderLayers"
import { StaticTerrainCache } from "./terrainCache"
import {
  useMapInteractions,
  type MapCallbacks,
  type MapHoverState,
} from "./useMapInteractions"

export interface CivHexMapProps {
  data: CivMapData
  activeLens: CivLensId
  activePersona: CivPersonaId
  selectedTileId: string | null
  selectedCityCode: string | null
  selectedWonderId: string | null
  highlightedCityCodes?: Set<string>
  showYieldIcons: boolean
  showTradeRoutes: boolean
  showWonders: boolean
  showProvinceBorders: boolean
  onSelectTile: (tile: CivTile | null) => void
  onSelectCity: (city: CivCity) => void
  onSelectWonder: (wonder: CivWonder) => void
  onHoverTile?: (tile: CivTile | null, screenPos: { x: number; y: number } | null) => void
  onCameraChange?: (cam: CivMapCameraState, viewportWorld: CivViewportWorld) => void
  controllerRef?: MutableRefObject<CivMapController | null>
}

export function CivHexMap(props: CivHexMapProps) {
  const {
    data,
    activeLens,
    activePersona,
    selectedTileId,
    selectedCityCode,
    selectedWonderId,
    highlightedCityCodes,
    showYieldIcons,
    showTradeRoutes,
    showWonders,
    showProvinceBorders,
    onSelectTile,
    onSelectCity,
    onSelectWonder,
    onHoverTile,
    onCameraChange,
    controllerRef,
  } = props

  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const terrainCacheRef = useRef<StaticTerrainCache | null>(null)

  const { image: spriteAtlas } = useCivSpriteAtlas()
  const prepared = useMemo(() => prepareMapData(data), [data])

  const lensColors = useMemo(() => {
    const map = new Map<string, string>()
    if (activeLens === "terrain") return map
    const scales = data.meta.lensScales
    for (const tile of data.tiles) {
      if (!tile.isLand) continue
      const res = evaluateTileLens(tile, activeLens, activePersona, scales)
      if (res.color) map.set(tile.id, res.color)
    }
    return map
  }, [data, activeLens, activePersona])

  const preparedRef = useRef(prepared)
  const renderStateRef = useRef({
    prepared,
    spriteAtlas,
    activeLens,
    lensColors,
    selectedTileId,
    selectedCityCode,
    selectedWonderId,
    highlightedCityCodes,
    showYieldIcons,
    showTradeRoutes,
    showWonders,
    showProvinceBorders,
  })
  const callbacksRef = useRef<MapCallbacks>({
    onSelectTile,
    onSelectCity,
    onSelectWonder,
    onHoverTile,
  })
  const onCameraChangeRef = useRef(onCameraChange)

  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 })
  const initializedRef = useRef(false)
  const cameraRef = useRef<CivMapCameraState>({ cx: 0, cy: 0, zoom: 1 })
  const targetCameraRef = useRef<CivMapCameraState>({ cx: 0, cy: 0, zoom: 1 })
  const velocityRef = useRef({ vx: 0, vy: 0 })
  const isDraggingRef = useRef(false)
  const lastReportedCamRef = useRef<CivMapCameraState | null>(null)
  const lastReportTsRef = useRef(0)

  const hitTargetsRef = useRef<FrameHitTargets>({ wonders: [], banners: [] })
  const hoveredRef = useRef<MapHoverState>({
    tileId: null,
    cityCode: null,
    wonderId: null,
  })
  const dirtyRef = useRef(true)

  // Sync latest props & loaded sprite atlas into refs inside effects (React Compiler safe)
  useEffect(() => {
    preparedRef.current = prepared
    renderStateRef.current = {
      prepared,
      spriteAtlas,
      activeLens,
      lensColors,
      selectedTileId,
      selectedCityCode,
      selectedWonderId,
      highlightedCityCodes,
      showYieldIcons,
      showTradeRoutes,
      showWonders,
      showProvinceBorders,
    }
    dirtyRef.current = true
  }, [
    prepared,
    spriteAtlas,
    activeLens,
    lensColors,
    selectedTileId,
    selectedCityCode,
    selectedWonderId,
    highlightedCityCodes,
    showYieldIcons,
    showTradeRoutes,
    showWonders,
    showProvinceBorders,
  ])

  useEffect(() => {
    callbacksRef.current = {
      onSelectTile,
      onSelectCity,
      onSelectWonder,
      onHoverTile,
    }
    onCameraChangeRef.current = onCameraChange
  }, [onSelectTile, onSelectCity, onSelectWonder, onHoverTile, onCameraChange])

  const reportCamera = useCallback((cam: CivMapCameraState, force = false) => {
    const cb = onCameraChangeRef.current
    const { width, height } = sizeRef.current
    if (!cb || width <= 0 || height <= 0) return
    const now = performance.now()
    const prev = lastReportedCamRef.current
    if (!force && prev && camerasNearlyEqual(prev, cam)) return
    if (!force && now - lastReportTsRef.current < 32) return
    lastReportedCamRef.current = { ...cam }
    lastReportTsRef.current = now
    cb({ ...cam }, computeViewportWorld(cam, width, height))
  }, [])

  // Expose imperative CivMapController to parent
  useEffect(() => {
    if (!controllerRef) return
    controllerRef.current = {
      flyToHex: (q: number, r: number, zoom?: number) => {
        const world = axialToWorld(q, r)
        // Zoom close enough (~23px hex radius) to showcase 2.5D palaces, districts & wonders
        const nextZoom = zoom ?? Math.max(targetCameraRef.current.zoom, 4.2)
        // Mobile inspector is a bottom sheet: land the hex in the upper, unobscured part of the map
        const { width, height } = sizeRef.current
        const offsetY = width < 768 ? (height * 0.24) / hexScreenRadius(clampZoom(nextZoom)) : 0
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = clampCamera(
          { cx: world.x, cy: world.y + offsetY, zoom: nextZoom },
          data.meta.bounds,
        )
        dirtyRef.current = true
      },
      panToWorld: (wx: number, wy: number) => {
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = clampCamera(
          { cx: wx, cy: wy, zoom: targetCameraRef.current.zoom },
          data.meta.bounds,
        )
        dirtyRef.current = true
      },
      zoomBy: (factor: number) => {
        const { width, height } = sizeRef.current
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = zoomAroundScreenPoint(
          targetCameraRef.current,
          targetCameraRef.current.zoom * factor,
          width * 0.5,
          height * 0.5,
          width || 1280,
          height || 720,
          data.meta.bounds,
        )
        dirtyRef.current = true
      },
      resetView: () => {
        const { width, height } = sizeRef.current
        if (width <= 0 || height <= 0) return
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = computeFitCamera(data.meta.bounds, width, height)
        dirtyRef.current = true
      },
    }
    return () => {
      controllerRef.current = null
    }
  }, [controllerRef, data.meta.bounds])

  // ResizeObserver & High-DPI canvas sizing
  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const updateSize = () => {
      const rect = container.getBoundingClientRect()
      const w = Math.max(1, Math.round(rect.width))
      const h = Math.max(1, Math.round(rect.height))
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      sizeRef.current = { width: w, height: h, dpr }
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`

      if (!initializedRef.current && w > 20 && h > 20) {
        const fit = computeFitCamera(data.meta.bounds, w, h)
        cameraRef.current = fit
        targetCameraRef.current = { ...fit }
        initializedRef.current = true
      }
      dirtyRef.current = true
      reportCamera(cameraRef.current, true)
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(container)
    return () => observer.disconnect()
  }, [data.meta.bounds, reportCamera])

  useMapInteractions({
    canvasRef,
    bounds: data.meta.bounds,
    preparedRef,
    sizeRef,
    cameraRef,
    targetCameraRef,
    velocityRef,
    isDraggingRef,
    hitTargetsRef,
    hoveredRef,
    callbacksRef,
    dirtyRef,
    reportCamera,
  })

  // Main 60fps animation & rendering loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    if (!terrainCacheRef.current) {
      terrainCacheRef.current = new StaticTerrainCache()
    }
    const terrainCache = terrainCacheRef.current

    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
    let rafId = 0
    let lastTs = performance.now()
    let animPhase = 0
    let wasMoving = false

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick)
      if (document.hidden) {
        lastTs = now
        return
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000))
      lastTs = now

      const rs = renderStateRef.current
      let needsDraw = dirtyRef.current
      let isMoving = isDraggingRef.current

      if (
        !isDraggingRef.current &&
        (Math.abs(velocityRef.current.vx) > 0.05 || Math.abs(velocityRef.current.vy) > 0.05)
      ) {
        const decay = Math.exp(-7.5 * dt)
        const scale = hexScreenRadius(cameraRef.current.zoom)
        const nextCam = clampCamera(
          {
            cx: cameraRef.current.cx - (velocityRef.current.vx * dt) / scale,
            cy: cameraRef.current.cy - (velocityRef.current.vy * dt) / scale,
            zoom: cameraRef.current.zoom,
          },
          data.meta.bounds,
        )
        cameraRef.current = nextCam
        targetCameraRef.current = { ...nextCam }
        velocityRef.current.vx *= decay
        velocityRef.current.vy *= decay
        if (Math.hypot(velocityRef.current.vx, velocityRef.current.vy) < 4) {
          velocityRef.current = { vx: 0, vy: 0 }
        } else {
          isMoving = true
        }
        needsDraw = true
        reportCamera(cameraRef.current)
      }

      if (!camerasNearlyEqual(cameraRef.current, targetCameraRef.current)) {
        const alpha = reducedMotion ? 1 : 1 - Math.exp(-11 * dt)
        const { camera, settled } = lerpCamera(
          cameraRef.current,
          targetCameraRef.current,
          alpha,
        )
        cameraRef.current = camera
        if (!settled) isMoving = true
        needsDraw = true
        reportCamera(camera, settled)
      }

      // Guarantee one crisp high-DPI rebake frame immediately when motion settles
      if (wasMoving && !isMoving) {
        needsDraw = true
      }
      wasMoving = isMoving

      const hasAmbientAnim =
        !reducedMotion &&
        (rs.showTradeRoutes ||
          rs.showWonders ||
          Boolean(rs.selectedTileId || rs.selectedCityCode || rs.selectedWonderId))
      if (hasAmbientAnim) {
        animPhase = (animPhase + dt * 0.42) % 1000
        needsDraw = true
      }

      if (!needsDraw) return
      dirtyRef.current = false

      const { width, height, dpr } = sizeRef.current
      if (width <= 0 || height <= 0) return

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      hitTargetsRef.current = renderCivMapFrame(ctx, width, height, {
        prepared: rs.prepared,
        camera: cameraRef.current,
        dpr,
        isMoving,
        terrainCache,
        spriteAtlas: rs.spriteAtlas,
        activeLens: rs.activeLens,
        lensColors: rs.lensColors,
        selectedTileId: rs.selectedTileId,
        selectedCityCode: rs.selectedCityCode,
        selectedWonderId: rs.selectedWonderId,
        hoveredTileId: hoveredRef.current.tileId,
        hoveredCityCode: hoveredRef.current.cityCode,
        hoveredWonderId: hoveredRef.current.wonderId,
        highlightedCityCodes: rs.highlightedCityCodes,
        showYieldIcons: rs.showYieldIcons,
        showTradeRoutes: rs.showTradeRoutes,
        showWonders: rs.showWonders,
        showProvinceBorders: rs.showProvinceBorders,
        animPhase,
      })
      ctx.restore()
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [data.meta.bounds, reportCamera])

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="华夏文明六角沙盘地图"
      />
    </div>
  )
}

export default CivHexMap
