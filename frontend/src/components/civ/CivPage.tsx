import "./civ.css"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"
import {
  buildCivMapIndex,
  fetchCivMap,
  hexKey,
  rankCitiesForPersona,
  resetCivMapCache,
} from "@/lib/civData"
import type {
  CivCity,
  CivLensId,
  CivMapData,
  CivPersonaId,
  CivSearchResult,
  CivTile,
  CivWonder,
} from "@/lib/civTypes"
import {
  FEATURE_STYLES,
  RESOURCE_TOKENS,
  TERRAIN_PALETTES,
  YIELD_ORDER,
  YIELD_TOKENS,
} from "./civTheme"
import { ChinaEmblemIcon, CivYieldIcon } from "./civIcons"
import { CivHexMap } from "./map/CivHexMap"
import { CivMinimap } from "./map/CivMinimap"
import type { CivMapCameraState, CivMapController, CivViewportWorld } from "./map/camera"
import { evaluateTileLens } from "./map/lensMetric"
import CivTopBar, { type CivLayerToggles } from "./hud/CivTopBar"
import CivLensDock from "./hud/CivLensDock"
import CivInspectorPanel, { type CivSelection } from "./hud/CivInspectorPanel"
import CivCountyExplorer from "./hud/CivCountyExplorer"
import CivAdvisorsPanel from "./hud/CivAdvisorsPanel"
import CivSourcesModal from "./hud/CivSourcesModal"

export interface CivPageProps {
  initialPersona: CivPersonaId
  onSyncPersona?: (persona: CivPersonaId) => void
  onOpenCounty: (code: string) => void
  onExitCiv: () => void
}

type ActiveModal = "explorer" | "advisors" | "sources" | null

export default function CivPage({
  initialPersona,
  onSyncPersona,
  onOpenCounty,
  onExitCiv,
}: CivPageProps) {
  const [data, setData] = useState<CivMapData | null>(null)
  const [error, setError] = useState("")
  const [retryCount, setRetryCount] = useState(0)

  const [activeLens, setActiveLens] = useState<CivLensId>("terrain")
  const [activePersona, setActivePersona] = useState<CivPersonaId>(initialPersona)
  const [layers, setLayers] = useState<CivLayerToggles>({
    showYieldIcons: true,
    showTradeRoutes: true,
    showWonders: true,
    showProvinceBorders: true,
  })

  const [selection, setSelection] = useState<CivSelection | null>(null)
  const [activeModal, setActiveModal] = useState<ActiveModal>(null)
  const [hoverInfo, setHoverInfo] = useState<{
    tile: CivTile
    x: number
    y: number
  } | null>(null)

  const [cameraZoom, setCameraZoom] = useState(1)
  const [viewportWorld, setViewportWorld] = useState<CivViewportWorld | null>(null)
  const controllerRef = useRef<CivMapController | null>(null)

  useEffect(() => {
    const prevTitle = document.title
    document.title = "华夏文明沙盘 · 文明 VI 风格中国县域六边形地图 | 栖居"
    return () => {
      document.title = prevTitle
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchCivMap(controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) {
          setData(payload)
          setError("")
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return
        }
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => controller.abort()
  }, [retryCount])

  const activeModalRef = useRef(activeModal)
  const selectionRef = useRef(selection)
  useEffect(() => {
    activeModalRef.current = activeModal
    selectionRef.current = selection
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.code !== "Escape") return
      if (activeModalRef.current) {
        e.preventDefault()
        e.stopPropagation()
        setActiveModal(null)
        return
      }
      const el = document.activeElement
      const inEditable =
        el instanceof HTMLElement &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable)
      if (!inEditable && selectionRef.current) {
        e.preventDefault()
        setSelection(null)
      }
    }
    document.addEventListener("keydown", onKeyDown, true)
    return () => document.removeEventListener("keydown", onKeyDown, true)
  }, [])

  const mapIndex = useMemo(() => (data ? buildCivMapIndex(data) : null), [data])

  const highlightedCityCodes = useMemo(() => {
    if (!data) return undefined
    const top = rankCitiesForPersona(data.cities, activePersona, 12)
    return new Set(top.map((m) => m.city.code))
  }, [data, activePersona])

  const handlePersonaChange = useCallback(
    (next: CivPersonaId) => {
      setActivePersona(next)
      onSyncPersona?.(next)
    },
    [onSyncPersona],
  )

  const handleToggleLayer = useCallback((key: keyof CivLayerToggles) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const selectCity = useCallback(
    (city: CivCity, fly = false) => {
      if (!mapIndex) return
      const key = hexKey(city.hexQ, city.hexR)
      const tile = mapIndex.tileByKey.get(key) ?? null
      const hostWonder = mapIndex.wonderByHex.get(key) ?? null
      setSelection({ kind: "city", city, tile, hostWonder })
      if (fly) {
        controllerRef.current?.flyToHex(city.hexQ, city.hexR, 4.6)
      }
    },
    [mapIndex],
  )

  const selectWonder = useCallback(
    (wonder: CivWonder, fly = false) => {
      if (!mapIndex) return
      const key = hexKey(wonder.hexQ, wonder.hexR)
      const tile = mapIndex.tileByKey.get(key) ?? null
      const hostCity =
        (wonder.countyCode ? mapIndex.cityByCode.get(wonder.countyCode) : undefined) ??
        mapIndex.cityByHex.get(key) ??
        null
      setSelection({ kind: "wonder", wonder, tile, hostCity })
      if (fly) {
        controllerRef.current?.flyToHex(wonder.hexQ, wonder.hexR, 4.6)
      }
    },
    [mapIndex],
  )

  const selectTile = useCallback(
    (tile: CivTile | null) => {
      if (!tile || !mapIndex) {
        setSelection(null)
        return
      }
      const key = hexKey(tile.q, tile.r)
      const city = mapIndex.cityByHex.get(key) ?? null
      const wonder = mapIndex.wonderByHex.get(key) ?? null
      setSelection({ kind: "tile", tile, city, wonder })
    },
    [mapIndex],
  )

  const handleSearchResult = useCallback(
    (res: CivSearchResult) => {
      if (!mapIndex) return
      if (res.kind === "city") {
        const city = mapIndex.cityByCode.get(res.id)
        if (city) {
          selectCity(city, true)
          return
        }
      }
      if (res.kind === "wonder") {
        const wonder = mapIndex.wonderById.get(res.id)
        if (wonder) {
          selectWonder(wonder, true)
          return
        }
      }
      if (res.kind === "province") {
        controllerRef.current?.flyToHex(res.hexQ, res.hexR, 2.6)
        const tile = mapIndex.tileByKey.get(hexKey(res.hexQ, res.hexR)) ?? null
        if (tile) selectTile(tile)
        return
      }
      controllerRef.current?.flyToHex(res.hexQ, res.hexR, 4.4)
      const tile = mapIndex.tileByKey.get(hexKey(res.hexQ, res.hexR)) ?? null
      if (tile) selectTile(tile)
    },
    [mapIndex, selectCity, selectWonder, selectTile],
  )

  const handleHoverTile = useCallback(
    (tile: CivTile | null, screenPos: { x: number; y: number } | null) => {
      if (!tile || !screenPos) {
        setHoverInfo(null)
        return
      }
      setHoverInfo({ tile, x: screenPos.x, y: screenPos.y })
    },
    [],
  )

  const handleCameraChange = useCallback(
    (cam: CivMapCameraState, viewport: CivViewportWorld) => {
      setCameraZoom(cam.zoom)
      setViewportWorld(viewport)
    },
    [],
  )

  const selectedTileId =
    selection?.kind === "tile"
      ? selection.tile.id
      : selection?.tile?.id ?? null
  const selectedCityCode = selection?.kind === "city" ? selection.city.code : null
  const selectedWonderId = selection?.kind === "wonder" ? selection.wonder.id : null

  const selectedCityForAdvisor =
    selection?.kind === "city"
      ? selection.city
      : selection?.kind === "wonder"
        ? selection.hostCity
        : selection?.city ?? null

  const selectedProvinceForAdvisor =
    selection?.kind === "city"
      ? selection.city.province
      : selection?.kind === "wonder"
        ? selection.wonder.province
        : selection?.tile.province ?? null

  if (!data || !mapIndex) {
    return (
      <div className="civ-root fixed inset-0 z-40 flex items-center justify-center overflow-hidden">
        <div className="civ-panel civ-panel-ornate flex w-[min(90vw,420px)] flex-col items-center p-6 text-center">
          <ChinaEmblemIcon size={48} className={!error ? "civ-pulse-gold rounded-full" : ""} />
          <h1 className="civ-title mt-3 text-xl">华夏文明沙盘</h1>
          {error ? (
            <>
              <div className="mt-3 flex items-center gap-1.5 text-xs text-[#f08b7d]">
                <AlertTriangle className="size-4 shrink-0" />
                <span>沙盘地图数据加载失败</span>
              </div>
              <p className="mt-1.5 text-xs text-[#b5a786]">{error}</p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetCivMapCache()
                    setError("")
                    setRetryCount((n) => n + 1)
                  }}
                  className="civ-btn civ-btn-gold"
                >
                  <RefreshCw className="size-3.5" />
                  <span>重新加载</span>
                </button>
                <button type="button" onClick={onExitCiv} className="civ-btn civ-btn-ghost">
                  返回栖居
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-xs leading-relaxed text-[#b5a786]">
                正在绘就 25 km 高精度中国 2.5D 六边形山河沙盘、手绘奇观与 2,978 县域文明产出…
              </p>
              <div className="mt-4 h-1.5 w-52 overflow-hidden rounded-full bg-[#0a1522]">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-[#846835] via-[#ecd08e] to-[#846835]" />
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="civ-root fixed inset-0 z-40 overflow-hidden select-none">
      {/* Interactive Hex Canvas Map */}
      <div className="absolute inset-0 pt-[52px]">
        <CivHexMap
          data={data}
          activeLens={activeLens}
          activePersona={activePersona}
          selectedTileId={selectedTileId}
          selectedCityCode={selectedCityCode}
          selectedWonderId={selectedWonderId}
          highlightedCityCodes={highlightedCityCodes}
          showYieldIcons={layers.showYieldIcons}
          showTradeRoutes={layers.showTradeRoutes}
          showWonders={layers.showWonders}
          showProvinceBorders={layers.showProvinceBorders}
          onSelectTile={selectTile}
          onSelectCity={(city) => selectCity(city, false)}
          onSelectWonder={(wonder) => selectWonder(wonder, false)}
          onHoverTile={handleHoverTile}
          onCameraChange={handleCameraChange}
          controllerRef={controllerRef}
        />
      </div>

      {/* Top HUD Bar */}
      <CivTopBar
        mapIndex={mapIndex}
        activePersona={activePersona}
        onChangePersona={handlePersonaChange}
        layers={layers}
        onToggleLayer={handleToggleLayer}
        onSelectSearchResult={handleSearchResult}
        onOpenExplorer={() => setActiveModal((m) => (m === "explorer" ? null : "explorer"))}
        onOpenAdvisors={() => setActiveModal((m) => (m === "advisors" ? null : "advisors"))}
        onOpenSources={() => setActiveModal((m) => (m === "sources" ? null : "sources"))}
        onExitCiv={onExitCiv}
        explorerOpen={activeModal === "explorer"}
        advisorsOpen={activeModal === "advisors"}
        sourcesOpen={activeModal === "sources"}
      />

      {/* Left Lens Dock & Bottom-Left Zoom + Legend */}
      <CivLensDock
        activeLens={activeLens}
        onChangeLens={setActiveLens}
        lensScales={data.meta.lensScales}
        zoom={cameraZoom}
        onZoomIn={() => controllerRef.current?.zoomBy(1.3)}
        onZoomOut={() => controllerRef.current?.zoomBy(1 / 1.3)}
        onResetView={() => controllerRef.current?.resetView()}
      />

      {/* Right Floating Inspector */}
      <CivInspectorPanel
        selection={selection}
        onClose={() => setSelection(null)}
        onOpenCounty={onOpenCounty}
        onFocusCity={(city) => selectCity(city, true)}
        onFocusWonder={(wonder) => selectWonder(wonder, true)}
      />

      {/* Bottom-Right Framed Minimap (desktop only; mobile navigates by touch) */}
      <div className="fixed bottom-3 right-3 z-20 hidden md:block">
        <CivMinimap
          data={data}
          activeLens={activeLens}
          activePersona={activePersona}
          viewportWorld={viewportWorld}
          onNavigateWorld={(wx, wy) => controllerRef.current?.panToWorld(wx, wy)}
        />
      </div>

      {/* Floating Tile Hover Tooltip */}
      {hoverInfo && !activeModal && (
        <TileHoverTooltip
          tile={hoverInfo.tile}
          x={hoverInfo.x}
          y={hoverInfo.y}
          mapIndex={mapIndex}
          activeLens={activeLens}
          activePersona={activePersona}
        />
      )}

      {/* Modals */}
      {activeModal === "explorer" && (
        <CivCountyExplorer
          data={data}
          activePersona={activePersona}
          onClose={() => setActiveModal(null)}
          onFlyToCity={(city) => {
            setActiveModal(null)
            selectCity(city, true)
          }}
        />
      )}

      {activeModal === "advisors" && (
        <CivAdvisorsPanel
          data={data}
          activePersona={activePersona}
          selectedCity={selectedCityForAdvisor}
          selectedProvince={selectedProvinceForAdvisor}
          onClose={() => setActiveModal(null)}
          onFlyToCity={(city) => {
            setActiveModal(null)
            selectCity(city, true)
          }}
          onSwitchLens={(lens) => setActiveLens(lens)}
        />
      )}

      {activeModal === "sources" && (
        <CivSourcesModal meta={data.meta} onClose={() => setActiveModal(null)} />
      )}
    </div>
  )
}

function TileHoverTooltip({
  tile,
  x,
  y,
  mapIndex,
  activeLens,
  activePersona,
}: {
  tile: CivTile
  x: number
  y: number
  mapIndex: ReturnType<typeof buildCivMapIndex>
  activeLens: CivLensId
  activePersona: CivPersonaId
}) {
  const key = hexKey(tile.q, tile.r)
  const city = mapIndex.cityByHex.get(key)
  const wonder = mapIndex.wonderByHex.get(key)
  const terrain = TERRAIN_PALETTES[tile.terrain]
  const feature = tile.feature !== "none" ? FEATURE_STYLES[tile.feature].label : null
  const resource = tile.resource ? RESOURCE_TOKENS[tile.resource].label : null
  const lensEval = evaluateTileLens(tile, activeLens, activePersona, mapIndex.data.meta.lensScales)

  const vw = typeof window !== "undefined" ? window.innerWidth : 1440
  const vh = typeof window !== "undefined" ? window.innerHeight : 900
  const left = Math.min(vw - 245, Math.max(12, x + 18))
  const top = Math.min(vh - 140, Math.max(62, y + 66))

  return (
    <div
      className="civ-tooltip fixed z-30 w-[228px] px-2.5 py-2"
      style={{ left, top }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-[#faf3df]">
          {city ? city.name : wonder ? wonder.name : tile.primaryCountyName ?? terrain.label}
        </span>
        {tile.province && (
          <span className="shrink-0 text-[10px] text-[#b5a786]">{tile.province}</span>
        )}
      </div>

      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#c7b999]">
        <span>{terrain.label}</span>
        {feature && <span>· {feature}</span>}
        {tile.isFarmland && <span className="text-[#9ee070]">· 农田</span>}
        {tile.riverEdges > 0 && <span className="text-[#7fd4ff]">· 临河</span>}
        {resource && <span className="text-[#ecd08e]">· {resource}</span>}
      </div>

      {activeLens !== "terrain" && tile.isLand && (
        <div className="mt-1 flex items-center justify-between rounded bg-[#0c1a2a] px-1.5 py-0.5 text-[11px]">
          <span className="text-[#b5a786]">{lensEval.metricLabel}</span>
          <span className="civ-mono font-semibold text-[#ecd08e]">{lensEval.formatted}</span>
        </div>
      )}

      {tile.yields && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
          {YIELD_ORDER.map((yk) => (
            <span
              key={yk}
              className="inline-flex items-center gap-0.5 font-semibold"
              style={{ color: YIELD_TOKENS[yk].color }}
            >
              <CivYieldIcon yieldKey={yk} size={11} />
              {tile.yields![yk].toFixed(0)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
