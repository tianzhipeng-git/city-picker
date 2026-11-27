import type { CivMapBounds } from "@/lib/civTypes"

export const SQRT3 = Math.sqrt(3)
/** Screen hex radius (CSS px) at zoom = 1.0 (calibrated for 25 km high-density grid) */
export const BASE_HEX_RADIUS = 5.5
export const MIN_ZOOM = 0.55
export const MAX_ZOOM = 11.5

export interface WorldPoint {
  x: number
  y: number
}

export interface AxialCoord {
  q: number
  r: number
}

export interface CivMapCameraState {
  /** World X (unit hex space) at viewport center */
  cx: number
  /** World Y (unit hex space) at viewport center */
  cy: number
  /** Relative zoom factor (1.0 = BASE_HEX_RADIUS px per unit hex radius) */
  zoom: number
}

export interface CivViewportWorld {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface CivMapController {
  flyToHex: (q: number, r: number, zoom?: number) => void
  panToWorld: (wx: number, wy: number) => void
  zoomBy: (factor: number) => void
  resetView: () => void
}

/** Pointy-top axial (q, r) to unit-radius world space matching HEX_DIRS in civTypes.ts */
export function axialToWorld(q: number, r: number): WorldPoint {
  return {
    x: SQRT3 * (q + r * 0.5),
    y: 1.5 * r,
  }
}

/** Fractional world coordinates (unit hex space) rounded to nearest pointy-top axial hex */
export function worldToAxial(wx: number, wy: number): AxialCoord {
  const fq = (SQRT3 / 3) * wx - (1 / 3) * wy
  const fr = (2 / 3) * wy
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
  return { q: rq, r: rr }
}

export function hexScreenRadius(zoom: number): number {
  return zoom * BASE_HEX_RADIUS
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom))
}

export function worldToScreen(
  wx: number,
  wy: number,
  cam: CivMapCameraState,
  width: number,
  height: number,
): WorldPoint {
  const scale = hexScreenRadius(cam.zoom)
  return {
    x: width * 0.5 + (wx - cam.cx) * scale,
    y: height * 0.5 + (wy - cam.cy) * scale,
  }
}

export function screenToWorld(
  sx: number,
  sy: number,
  cam: CivMapCameraState,
  width: number,
  height: number,
): WorldPoint {
  const scale = hexScreenRadius(cam.zoom)
  return {
    x: cam.cx + (sx - width * 0.5) / scale,
    y: cam.cy + (sy - height * 0.5) / scale,
  }
}

/** Screen pixel (CSS px relative to canvas) to nearest axial hex (q, r) */
export function pixelToAxial(
  sx: number,
  sy: number,
  cam: CivMapCameraState,
  width: number,
  height: number,
): AxialCoord {
  const world = screenToWorld(sx, sy, cam, width, height)
  return worldToAxial(world.x, world.y)
}

export function computeViewportWorld(
  cam: CivMapCameraState,
  width: number,
  height: number,
): CivViewportWorld {
  const scale = Math.max(1e-4, hexScreenRadius(cam.zoom))
  const halfW = (width * 0.5) / scale
  const halfH = (height * 0.5) / scale
  return {
    minX: cam.cx - halfW,
    maxX: cam.cx + halfW,
    minY: cam.cy - halfH,
    maxY: cam.cy + halfH,
  }
}

/** Fit China map bounds generously inside viewport with breathing room for HUD docks */
export function computeFitCamera(
  bounds: CivMapBounds,
  width: number,
  height: number,
): CivMapCameraState {
  // Trim outer water-ring slack slightly so mainland + Hainan + Taiwan fill the viewport richly
  const spanX = Math.max(1, (bounds.maxX - bounds.minX) * 0.94)
  const spanY = Math.max(1, (bounds.maxY - bounds.minY) * 0.92)
  const safeW = Math.max(240, width - (width >= 960 ? 156 : 44))
  const safeH = Math.max(200, height - (height >= 640 ? 92 : 64))
  const pxPerUnit = Math.min(safeW / spanX, safeH / spanY)
  const zoom = clampZoom(pxPerUnit / BASE_HEX_RADIUS)

  return {
    cx: (bounds.minX + bounds.maxX) * 0.5 + 1.5,
    cy: (bounds.minY + bounds.maxY) * 0.5 - 1.5,
    zoom,
  }
}

/** Keep camera center within generous margins around map bounds so user never gets lost */
export function clampCamera(
  cam: CivMapCameraState,
  bounds: CivMapBounds,
): CivMapCameraState {
  const padX = Math.max(18, (bounds.maxX - bounds.minX) * 0.16)
  const padY = Math.max(16, (bounds.maxY - bounds.minY) * 0.16)
  return {
    cx: Math.max(bounds.minX - padX, Math.min(bounds.maxX + padX, cam.cx)),
    cy: Math.max(bounds.minY - padY, Math.min(bounds.maxY + padY, cam.cy)),
    zoom: clampZoom(cam.zoom),
  }
}

/** Compute next camera state zooming toward a specific screen point (e.g. mouse cursor) */
export function zoomAroundScreenPoint(
  cam: CivMapCameraState,
  nextZoomRaw: number,
  sx: number,
  sy: number,
  width: number,
  height: number,
  bounds: CivMapBounds,
): CivMapCameraState {
  const nextZoom = clampZoom(nextZoomRaw)
  if (Math.abs(nextZoom - cam.zoom) < 1e-5) return cam
  const anchor = screenToWorld(sx, sy, cam, width, height)
  const nextScale = hexScreenRadius(nextZoom)
  const cx = anchor.x - (sx - width * 0.5) / nextScale
  const cy = anchor.y - (sy - height * 0.5) / nextScale
  return clampCamera({ cx, cy, zoom: nextZoom }, bounds)
}

/** Frame-rate independent smooth exponential camera lerp */
export function lerpCamera(
  current: CivMapCameraState,
  target: CivMapCameraState,
  alpha: number,
): { camera: CivMapCameraState; settled: boolean } {
  const t = Math.max(0, Math.min(1, alpha))
  const dx = target.cx - current.cx
  const dy = target.cy - current.cy
  const dz = target.zoom - current.zoom

  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(dz) < 0.002) {
    return { camera: { ...target }, settled: true }
  }

  return {
    camera: {
      cx: current.cx + dx * t,
      cy: current.cy + dy * t,
      zoom: current.zoom + dz * t,
    },
    settled: false,
  }
}

export function camerasNearlyEqual(a: CivMapCameraState, b: CivMapCameraState): boolean {
  return (
    Math.abs(a.cx - b.cx) < 0.006 &&
    Math.abs(a.cy - b.cy) < 0.006 &&
    Math.abs(a.zoom - b.zoom) < 0.0015
  )
}
