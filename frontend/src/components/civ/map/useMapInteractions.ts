import { useEffect, type MutableRefObject } from "react"
import type { CivCity, CivMapBounds, CivTile, CivWonder } from "@/lib/civTypes"
import {
  clampCamera,
  computeFitCamera,
  hexScreenRadius,
  pixelToAxial,
  zoomAroundScreenPoint,
  type CivMapCameraState,
} from "./camera"
import type { PreparedMapData } from "./prepareMap"
import type { FrameHitTargets } from "./renderLayers"

export interface MapHoverState {
  tileId: string | null
  cityCode: string | null
  wonderId: string | null
}

export interface MapCallbacks {
  onSelectTile: (tile: CivTile | null) => void
  onSelectCity: (city: CivCity) => void
  onSelectWonder: (wonder: CivWonder) => void
  onHoverTile?: (tile: CivTile | null, screenPos: { x: number; y: number } | null) => void
}

export interface UseMapInteractionsArgs {
  canvasRef: MutableRefObject<HTMLCanvasElement | null>
  bounds: CivMapBounds
  preparedRef: MutableRefObject<PreparedMapData>
  sizeRef: MutableRefObject<{ width: number; height: number; dpr: number }>
  cameraRef: MutableRefObject<CivMapCameraState>
  targetCameraRef: MutableRefObject<CivMapCameraState>
  velocityRef: MutableRefObject<{ vx: number; vy: number }>
  isDraggingRef: MutableRefObject<boolean>
  hitTargetsRef: MutableRefObject<FrameHitTargets>
  hoveredRef: MutableRefObject<MapHoverState>
  callbacksRef: MutableRefObject<MapCallbacks>
  dirtyRef: MutableRefObject<boolean>
  reportCamera: (cam: CivMapCameraState, force?: boolean) => void
}

interface DragState {
  pointerId: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  lastTime: number
  moved: boolean
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable
}

export function useMapInteractions(args: UseMapInteractionsArgs): void {
  const {
    canvasRef,
    bounds,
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
  } = args

  // Keyboard shortcuts (+/-/0), ignored when focus is in an input/textarea/select
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableElement(e.target)) return
      const { width, height } = sizeRef.current
      if (e.key === "+" || e.key === "=") {
        e.preventDefault()
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = zoomAroundScreenPoint(
          targetCameraRef.current,
          targetCameraRef.current.zoom * 1.3,
          width * 0.5,
          height * 0.5,
          width || 1280,
          height || 720,
          bounds,
        )
        dirtyRef.current = true
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault()
        velocityRef.current = { vx: 0, vy: 0 }
        targetCameraRef.current = zoomAroundScreenPoint(
          targetCameraRef.current,
          targetCameraRef.current.zoom / 1.3,
          width * 0.5,
          height * 0.5,
          width || 1280,
          height || 720,
          bounds,
        )
        dirtyRef.current = true
      } else if (e.key === "0") {
        e.preventDefault()
        if (width > 0 && height > 0) {
          velocityRef.current = { vx: 0, vy: 0 }
          targetCameraRef.current = computeFitCamera(bounds, width, height)
          dirtyRef.current = true
        }
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [bounds, dirtyRef, sizeRef, targetCameraRef, velocityRef])

  // Mouse pan, inertia, wheel zoom, double-click zoom, touch pinch, and picking
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let drag: DragState | null = null
    const touches = new Map<number, { x: number; y: number }>()
    let pinch: { dist: number; midX: number; midY: number } | null = null

    const getLocalPos = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      return { x: clientX - rect.left, y: clientY - rect.top }
    }

    const hitTest = (sx: number, sy: number) => {
      const { wonders, banners } = hitTargetsRef.current
      for (let i = wonders.length - 1; i >= 0; i--) {
        const w = wonders[i]
        if (Math.hypot(sx - w.x, sy - w.y) <= w.radius + 3) {
          return { kind: "wonder" as const, wonder: w.wonder }
        }
      }
      for (let i = banners.length - 1; i >= 0; i--) {
        const { city, bounds: b } = banners[i]
        if (sx >= b.x - 2 && sx <= b.x + b.w + 2 && sy >= b.y - 2 && sy <= b.y + b.h + 2) {
          return { kind: "city" as const, city }
        }
      }
      const { width, height } = sizeRef.current
      const { q, r } = pixelToAxial(sx, sy, cameraRef.current, width, height)
      const tile = preparedRef.current.tileByKey.get(`${q},${r}`) ?? null
      return { kind: "tile" as const, tile }
    }

    const updateHover = (sx: number, sy: number) => {
      const hit = hitTest(sx, sy)
      const prev = hoveredRef.current
      let nextTile: CivTile | null = null
      let nextCityCode: string | null = null
      let nextWonderId: string | null = null

      if (hit.kind === "wonder") {
        nextWonderId = hit.wonder.id
        nextTile =
          preparedRef.current.tileByKey.get(`${hit.wonder.hexQ},${hit.wonder.hexR}`) ?? null
      } else if (hit.kind === "city") {
        nextCityCode = hit.city.code
        nextTile = preparedRef.current.tileByKey.get(`${hit.city.hexQ},${hit.city.hexR}`) ?? null
      } else if (hit.tile) {
        nextTile = hit.tile
      }

      const nextTileId = nextTile?.id ?? null
      if (
        prev.tileId !== nextTileId ||
        prev.cityCode !== nextCityCode ||
        prev.wonderId !== nextWonderId
      ) {
        hoveredRef.current = {
          tileId: nextTileId,
          cityCode: nextCityCode,
          wonderId: nextWonderId,
        }
        dirtyRef.current = true
      }

      canvas.style.cursor =
        nextWonderId || nextCityCode || nextTile?.cityId
          ? "pointer"
          : drag
            ? "grabbing"
            : "grab"

      callbacksRef.current.onHoverTile?.(nextTile, nextTile ? { x: sx, y: sy } : null)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return
      canvas.setPointerCapture(e.pointerId)
      const pt = getLocalPos(e.clientX, e.clientY)
      velocityRef.current = { vx: 0, vy: 0 }

      if (e.pointerType === "touch") {
        touches.set(e.pointerId, pt)
        if (touches.size === 2) {
          const pts = Array.from(touches.values())
          pinch = {
            dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
            midX: (pts[0].x + pts[1].x) * 0.5,
            midY: (pts[0].y + pts[1].y) * 0.5,
          }
          drag = null
          isDraggingRef.current = true
          return
        }
      }

      drag = {
        pointerId: e.pointerId,
        startX: pt.x,
        startY: pt.y,
        lastX: pt.x,
        lastY: pt.y,
        lastTime: performance.now(),
        moved: false,
      }
      isDraggingRef.current = true
      canvas.style.cursor = "grabbing"
    }

    const onPointerMove = (e: PointerEvent) => {
      const pt = getLocalPos(e.clientX, e.clientY)

      if (e.pointerType === "touch" && touches.has(e.pointerId)) {
        touches.set(e.pointerId, pt)
        if (touches.size === 2 && pinch) {
          const pts = Array.from(touches.values())
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y))
          const midX = (pts[0].x + pts[1].x) * 0.5
          const midY = (pts[0].y + pts[1].y) * 0.5
          const factor = dist / pinch.dist
          const { width, height } = sizeRef.current
          const scale = hexScreenRadius(cameraRef.current.zoom)
          const panned = clampCamera(
            {
              cx: cameraRef.current.cx - (midX - pinch.midX) / scale,
              cy: cameraRef.current.cy - (midY - pinch.midY) / scale,
              zoom: cameraRef.current.zoom,
            },
            bounds,
          )
          const zoomed = zoomAroundScreenPoint(
            panned,
            panned.zoom * factor,
            midX,
            midY,
            width,
            height,
            bounds,
          )
          cameraRef.current = zoomed
          targetCameraRef.current = { ...zoomed }
          pinch = { dist, midX, midY }
          dirtyRef.current = true
          reportCamera(zoomed)
          return
        }
      }

      if (drag && drag.pointerId === e.pointerId) {
        const dx = pt.x - drag.lastX
        const dy = pt.y - drag.lastY
        if (!drag.moved && Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 5) {
          drag.moved = true
        }
        if (drag.moved) {
          const now = performance.now()
          const dt = Math.max(0.004, (now - drag.lastTime) / 1000)
          const scale = hexScreenRadius(cameraRef.current.zoom)
          const next = clampCamera(
            {
              cx: cameraRef.current.cx - dx / scale,
              cy: cameraRef.current.cy - dy / scale,
              zoom: cameraRef.current.zoom,
            },
            bounds,
          )
          cameraRef.current = next
          targetCameraRef.current = { ...next }
          velocityRef.current = {
            vx: velocityRef.current.vx * 0.45 + (dx / dt) * 0.55,
            vy: velocityRef.current.vy * 0.45 + (dy / dt) * 0.55,
          }
          drag.lastTime = now
          dirtyRef.current = true
          reportCamera(next)
          callbacksRef.current.onHoverTile?.(null, null)
        }
        drag.lastX = pt.x
        drag.lastY = pt.y
        return
      }

      if (e.pointerType !== "touch") {
        updateHover(pt.x, pt.y)
      }
    }

    const onPointerUp = (e: PointerEvent) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId)
      }
      if (e.pointerType === "touch") {
        touches.delete(e.pointerId)
        if (touches.size < 2) pinch = null
      }

      if (!drag || drag.pointerId !== e.pointerId) {
        if (touches.size === 0) isDraggingRef.current = false
        return
      }
      const ended = drag
      drag = null
      isDraggingRef.current = false
      canvas.style.cursor = "grab"

      if (!ended.moved) {
        velocityRef.current = { vx: 0, vy: 0 }
        const pt = getLocalPos(e.clientX, e.clientY)
        const hit = hitTest(pt.x, pt.y)
        if (hit.kind === "wonder") {
          callbacksRef.current.onSelectWonder(hit.wonder)
        } else if (hit.kind === "city") {
          callbacksRef.current.onSelectCity(hit.city)
        } else if (hit.tile) {
          const cityOnTile = hit.tile.cityId
            ? preparedRef.current.cityByCode.get(hit.tile.cityId)
            : undefined
          if (cityOnTile) {
            callbacksRef.current.onSelectCity(cityOnTile)
          } else {
            callbacksRef.current.onSelectTile(hit.tile)
          }
        } else {
          callbacksRef.current.onSelectTile(null)
        }
      } else if (performance.now() - ended.lastTime > 90) {
        velocityRef.current = { vx: 0, vy: 0 }
      }
    }

    const onPointerLeave = () => {
      if (!drag) {
        if (
          hoveredRef.current.tileId ||
          hoveredRef.current.cityCode ||
          hoveredRef.current.wonderId
        ) {
          hoveredRef.current = { tileId: null, cityCode: null, wonderId: null }
          dirtyRef.current = true
        }
        callbacksRef.current.onHoverTile?.(null, null)
      }
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const pt = getLocalPos(e.clientX, e.clientY)
      const { width, height } = sizeRef.current
      velocityRef.current = { vx: 0, vy: 0 }
      const rawDelta =
        e.deltaMode === 1 ? e.deltaY * 18 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY
      const factor = Math.exp(-Math.max(-240, Math.min(240, rawDelta)) * 0.0018)
      targetCameraRef.current = zoomAroundScreenPoint(
        targetCameraRef.current,
        targetCameraRef.current.zoom * factor,
        pt.x,
        pt.y,
        width,
        height,
        bounds,
      )
      dirtyRef.current = true
    }

    const onDoubleClick = (e: MouseEvent) => {
      const pt = getLocalPos(e.clientX, e.clientY)
      const { width, height } = sizeRef.current
      velocityRef.current = { vx: 0, vy: 0 }
      targetCameraRef.current = zoomAroundScreenPoint(
        targetCameraRef.current,
        targetCameraRef.current.zoom * 1.55,
        pt.x,
        pt.y,
        width,
        height,
        bounds,
      )
      dirtyRef.current = true
    }

    canvas.addEventListener("pointerdown", onPointerDown)
    canvas.addEventListener("pointermove", onPointerMove)
    canvas.addEventListener("pointerup", onPointerUp)
    canvas.addEventListener("pointercancel", onPointerUp)
    canvas.addEventListener("pointerleave", onPointerLeave)
    canvas.addEventListener("wheel", onWheel, { passive: false })
    canvas.addEventListener("dblclick", onDoubleClick)

    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown)
      canvas.removeEventListener("pointermove", onPointerMove)
      canvas.removeEventListener("pointerup", onPointerUp)
      canvas.removeEventListener("pointercancel", onPointerUp)
      canvas.removeEventListener("pointerleave", onPointerLeave)
      canvas.removeEventListener("wheel", onWheel)
      canvas.removeEventListener("dblclick", onDoubleClick)
    }
  }, [
    bounds,
    callbacksRef,
    cameraRef,
    canvasRef,
    dirtyRef,
    hitTargetsRef,
    hoveredRef,
    isDraggingRef,
    preparedRef,
    reportCamera,
    sizeRef,
    targetCameraRef,
    velocityRef,
  ])
}
