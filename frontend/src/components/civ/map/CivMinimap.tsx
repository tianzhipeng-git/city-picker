import { useCallback, useEffect, useMemo, useRef } from "react"
import type { CivLensId, CivMapData, CivPersonaId } from "@/lib/civTypes"
import { LENS_CONFIGS, TERRAIN_PALETTES } from "@/components/civ/civTheme"
import {
  axialToWorld,
  worldToAxial,
  type CivViewportWorld,
} from "./camera"
import { evaluateTileLens } from "./lensMetric"

export interface CivMinimapProps {
  data: CivMapData
  activeLens: CivLensId
  activePersona: CivPersonaId
  viewportWorld: CivViewportWorld | null
  onNavigateHex?: (q: number, r: number) => void
  onNavigateWorld?: (wx: number, wy: number) => void
  className?: string
}

const CANVAS_W = 216
const CANVAS_H = 148
const PAD = 8

export function CivMinimap({
  data,
  activeLens,
  activePersona,
  viewportWorld,
  onNavigateHex,
  onNavigateWorld,
  className = "",
}: CivMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const offscreenRef = useRef<HTMLCanvasElement | null>(null)
  const draggingRef = useRef(false)

  const transform = useMemo(() => {
    const { minX, maxX, minY, maxY } = data.meta.bounds
    const spanX = Math.max(1, maxX - minX + 3)
    const spanY = Math.max(1, maxY - minY + 3)
    const scale = Math.min((CANVAS_W - PAD * 2) / spanX, (CANVAS_H - PAD * 2) / spanY)
    const cx = (minX + maxX) * 0.5
    const cy = (minY + maxY) * 0.5
    return { scale, cx, cy }
  }, [data.meta.bounds])

  const worldToMini = useCallback(
    (wx: number, wy: number) => ({
      x: CANVAS_W * 0.5 + (wx - transform.cx) * transform.scale,
      y: CANVAS_H * 0.5 + (wy - transform.cy) * transform.scale,
    }),
    [transform],
  )

  const miniToWorld = useCallback(
    (mx: number, my: number) => ({
      wx: transform.cx + (mx - CANVAS_W * 0.5) / transform.scale,
      wy: transform.cy + (my - CANVAS_H * 0.5) / transform.scale,
    }),
    [transform],
  )

  // Pre-render crisp 7,006-hex China silhouette whenever data/lens/persona changes
  useEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let off = offscreenRef.current
    if (!off) {
      off = document.createElement("canvas")
      offscreenRef.current = off
    }
    off.width = Math.round(CANVAS_W * dpr)
    off.height = Math.round(CANVAS_H * dpr)
    const ctx = off.getContext("2d")
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const bg = ctx.createRadialGradient(
      CANVAS_W * 0.5,
      CANVAS_H * 0.5,
      10,
      CANVAS_W * 0.5,
      CANVAS_H * 0.5,
      CANVAS_W * 0.72,
    )
    bg.addColorStop(0, "#102d48")
    bg.addColorStop(1, "#071525")
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)

    // Fast crisp micro-quad stamps calibrated for 25km high-density grid (~7,006 hexes)
    const cellW = Math.max(1.5, transform.scale * 1.92)
    const cellH = Math.max(1.5, transform.scale * 1.92)
    const halfW = cellW * 0.5
    const halfH = cellH * 0.5
    const scales = data.meta.lensScales
    const isLens = activeLens !== "terrain"

    // Draw water ring first so coastlines stay razor-sharp
    for (const tile of data.tiles) {
      if (tile.isLand) continue
      const pos = axialToWorld(tile.q, tile.r)
      const pt = worldToMini(pos.x, pos.y)
      ctx.fillStyle =
        tile.terrain === "coast" ? "rgba(44, 114, 152, 0.52)" : "rgba(18, 52, 84, 0.36)"
      ctx.fillRect(pt.x - halfW, pt.y - halfH, cellW, cellH)
    }

    for (const tile of data.tiles) {
      if (!tile.isLand) continue
      const pos = axialToWorld(tile.q, tile.r)
      const pt = worldToMini(pos.x, pos.y)

      let fill = TERRAIN_PALETTES[tile.terrain].base
      if (isLens) {
        const res = evaluateTileLens(tile, activeLens, activePersona, scales)
        if (res.color) fill = res.color
      }
      ctx.fillStyle = fill
      ctx.fillRect(pt.x - halfW, pt.y - halfH, cellW, cellH)
    }

    // Subtle antique-gold dots for provincial capitals
    ctx.fillStyle = "#f4d78a"
    for (const city of data.cities) {
      if (city.tier !== "capital") continue
      const pos = axialToWorld(city.hexQ, city.hexR)
      const pt = worldToMini(pos.x, pos.y)
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, 1.45, 0, Math.PI * 2)
      ctx.fill()
    }
  }, [data, activeLens, activePersona, transform, worldToMini])

  // Blit cached silhouette + draw live gold viewport rectangle
  useEffect(() => {
    const canvas = canvasRef.current
    const off = offscreenRef.current
    if (!canvas || !off) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(CANVAS_W * dpr)
    canvas.height = Math.round(CANVAS_H * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
    ctx.drawImage(off, 0, 0, CANVAS_W, CANVAS_H)

    if (!viewportWorld) return

    const tl = worldToMini(viewportWorld.minX, viewportWorld.minY)
    const br = worldToMini(viewportWorld.maxX, viewportWorld.maxY)
    const rx = Math.max(1, Math.min(CANVAS_W - 6, tl.x))
    const ry = Math.max(1, Math.min(CANVAS_H - 6, tl.y))
    const rw = Math.max(8, Math.min(CANVAS_W - rx - 1, br.x - rx))
    const rh = Math.max(6, Math.min(CANVAS_H - ry - 1, br.y - ry))

    ctx.save()
    ctx.fillStyle = "rgba(236, 208, 142, 0.14)"
    ctx.fillRect(rx, ry, rw, rh)
    ctx.strokeStyle = "#f2d282"
    ctx.lineWidth = 1.4
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1)

    const tick = Math.min(5, rw * 0.25, rh * 0.25)
    ctx.strokeStyle = "#fff5d2"
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(rx, ry + tick)
    ctx.lineTo(rx, ry)
    ctx.lineTo(rx + tick, ry)
    ctx.moveTo(rx + rw - tick, ry)
    ctx.lineTo(rx + rw, ry)
    ctx.lineTo(rx + rw, ry + tick)
    ctx.moveTo(rx, ry + rh - tick)
    ctx.lineTo(rx, ry + rh)
    ctx.lineTo(rx + tick, ry + rh)
    ctx.moveTo(rx + rw - tick, ry + rh)
    ctx.lineTo(rx + rw, ry + rh)
    ctx.lineTo(rx + rw, ry + rh - tick)
    ctx.stroke()
    ctx.restore()
  }, [data, activeLens, activePersona, viewportWorld, worldToMini])

  const navigateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const mx = ((clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_W
      const my = ((clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_H
      const { wx, wy } = miniToWorld(mx, my)
      onNavigateWorld?.(wx, wy)
      if (onNavigateHex) {
        const { q, r } = worldToAxial(wx, wy)
        onNavigateHex(q, r)
      }
    },
    [miniToWorld, onNavigateHex, onNavigateWorld],
  )

  return (
    <div
      className={`civ-panel civ-panel-ornate overflow-hidden p-1.5 ${className}`}
      style={{ width: CANVAS_W + 14 }}
    >
      <div className="mb-1 flex items-center justify-between px-1 text-[10px]">
        <span className="civ-serif font-semibold tracking-wider text-[#ecd08e]">
          神州舆图
        </span>
        <span className="text-[#b5a786]">{LENS_CONFIGS[activeLens].shortLabel}</span>
      </div>
      <div className="relative overflow-hidden rounded-[4px] border border-[rgba(201,164,92,0.45)]">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          style={{ width: CANVAS_W, height: CANVAS_H }}
          className="block cursor-crosshair touch-none"
          aria-label="华夏沙盘小地图，点击或拖动可快速跳转视野"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            draggingRef.current = true
            navigateFromClient(e.clientX, e.clientY)
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return
            navigateFromClient(e.clientX, e.clientY)
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
            draggingRef.current = false
          }}
          onPointerCancel={() => {
            draggingRef.current = false
          }}
        />
      </div>
    </div>
  )
}

export default CivMinimap
