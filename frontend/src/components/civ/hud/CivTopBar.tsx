import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, BookOpen, Compass, Layers, Search, Users, X } from "lucide-react"
import { CIV_PERSONA_PRESETS, searchCivMap, type CivMapIndex } from "@/lib/civData"
import type { CivPersonaId, CivSearchResult } from "@/lib/civTypes"
import { ChinaEmblemIcon, ExplorerIcon, TradeRouteIcon } from "@/components/civ/civIcons"

export interface CivLayerToggles {
  showYieldIcons: boolean
  showTradeRoutes: boolean
  showWonders: boolean
  showProvinceBorders: boolean
}

export interface CivTopBarProps {
  mapIndex: CivMapIndex
  activePersona: CivPersonaId
  onChangePersona: (persona: CivPersonaId) => void
  layers: CivLayerToggles
  onToggleLayer: (key: keyof CivLayerToggles) => void
  onSelectSearchResult: (result: CivSearchResult) => void
  onOpenExplorer: () => void
  onOpenAdvisors: () => void
  onOpenSources: () => void
  onExitCiv: () => void
  explorerOpen: boolean
  advisorsOpen: boolean
  sourcesOpen: boolean
}

const PERSONA_SHORT_LABELS: Record<CivPersonaId, string> = {
  balanced: "均衡",
  winter: "避寒",
  summer: "避暑",
  budget: "躺平",
  medical: "康养",
  culture: "人文",
  metro: "都市",
}

const RESULT_KIND_LABELS: Record<CivSearchResult["kind"], { label: string; color: string }> = {
  city: { label: "城邦", color: "#ecd08e" },
  wonder: { label: "奇观", color: "#f0c869" },
  province: { label: "省区", color: "#6ad19e" },
  county: { label: "县域", color: "#8ad4f5" },
}

export default function CivTopBar({
  mapIndex,
  activePersona,
  onChangePersona,
  layers,
  onToggleLayer,
  onSelectSearchResult,
  onOpenExplorer,
  onOpenAdvisors,
  onOpenSources,
  onExitCiv,
  explorerOpen,
  advisorsOpen,
  sourcesOpen,
}: CivTopBarProps) {
  const [query, setQuery] = useState("")
  const [searchFocused, setSearchFocused] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const searchBoxRef = useRef<HTMLDivElement>(null)

  const results = useMemo(
    () => (query.trim() ? searchCivMap(mapIndex, query, 10) : []),
    [mapIndex, query],
  )

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false)
      }
    }
    window.addEventListener("mousedown", onPointerDown)
    return () => window.removeEventListener("mousedown", onPointerDown)
  }, [])

  const pickResult = (res: CivSearchResult) => {
    onSelectSearchResult(res)
    setQuery("")
    setSearchFocused(false)
  }

  return (
    <>
    <header className="civ-topbar fixed inset-x-0 top-0 z-30 flex h-[52px] items-center justify-between gap-1.5 px-2 md:gap-2 md:px-3">
      {/* Left: Back + Emblem + Search-to-Fly */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 md:flex-none md:gap-2">
        <button
          type="button"
          onClick={onExitCiv}
          className="civ-btn civ-btn-ghost h-[34px] shrink-0 px-2.5 text-xs md:h-[30px]"
          title="返回栖居主站"
          aria-label="返回栖居主站"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">返回栖居</span>
        </button>

        <div className="flex shrink-0 items-center gap-2 border-l border-[#c9a45c]/30 pl-1.5 md:pl-2">
          <ChinaEmblemIcon size={24} className="shrink-0" />
          <div className="hidden leading-none sm:block">
            <div className="civ-title text-[14px] whitespace-nowrap">华夏文明沙盘</div>
            <div className="hidden text-[10px] tracking-wider text-[#b5a786] xl:block">
              CHINA CIV HEX ATLAS
            </div>
          </div>
        </div>

        {/* Search-to-Fly Combobox */}
        <div ref={searchBoxRef} className="relative min-w-0 flex-1 md:ml-1 md:w-[165px] md:flex-none lg:w-[205px] xl:w-[230px]">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#b5a786]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIdx(0)
              setSearchFocused(true)
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSearchFocused(false)
                ;(e.target as HTMLInputElement).blur()
                return
              }
              if (!results.length) return
              if (e.key === "ArrowDown") {
                e.preventDefault()
                setActiveIdx((i) => (i + 1) % results.length)
              } else if (e.key === "ArrowUp") {
                e.preventDefault()
                setActiveIdx((i) => (i - 1 + results.length) % results.length)
              } else if (e.key === "Enter") {
                e.preventDefault()
                const hit = results[activeIdx] ?? results[0]
                if (hit) pickResult(hit)
              }
            }}
            placeholder="搜城邦、奇观、县域、省…"
            aria-label="搜索城邦、奇观、县域或省份并飞行定位"
            className="civ-input !h-[34px] !pl-8 !pr-7 text-xs md:!h-[30px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#b5a786] hover:text-[#faf3df]"
            >
              <X className="size-3.5" />
            </button>
          )}

          {searchFocused && query.trim() && (
            <div
              role="listbox"
              className="civ-panel civ-scroll civ-animate-fade absolute left-0 top-[40px] z-50 max-h-[min(320px,60dvh)] w-[min(280px,calc(100vw-16px))] overflow-y-auto p-1.5 md:top-[36px]"
            >
              {results.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[#b5a786]">
                  未找到与“{query.trim()}”匹配的地块或奇观
                </div>
              ) : (
                results.map((res, idx) => {
                  const meta = RESULT_KIND_LABELS[res.kind]
                  const isActive = idx === activeIdx
                  return (
                    <button
                      key={`${res.kind}:${res.id}`}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => pickResult(res)}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left transition-colors ${
                        isActive
                          ? "bg-[#c9a45c]/22 text-[#faf3df]"
                          : "text-[#efe4c6] hover:bg-[#c9a45c]/12"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{res.title}</div>
                        <div className="truncate text-[11px] text-[#b5a786]">{res.subtitle}</div>
                      </div>
                      <span
                        className="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          color: meta.color,
                          borderColor: `${meta.color}55`,
                          background: `${meta.color}18`,
                        }}
                      >
                        {meta.label}
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center: Persona Victory Mode Switcher */}
      <PersonaSwitcher
        activePersona={activePersona}
        onChangePersona={onChangePersona}
        className="hidden shadow-inner md:flex"
      />

      {/* Right: Layer Toggles + Modals */}
      <div className="flex shrink-0 items-center gap-1 md:gap-1.5">
        <LayerToggles layers={layers} onToggleLayer={onToggleLayer} className="hidden lg:flex" />

        <button
          type="button"
          onClick={onOpenExplorer}
          data-active={explorerOpen ? "true" : undefined}
          className="civ-btn h-[34px] px-2.5 text-xs md:h-[30px]"
          title="打开城邦探索器（排行表与散点图）"
          aria-label="城邦探索器"
        >
          <ExplorerIcon size={14} />
          <span className="hidden sm:inline">探索器</span>
        </button>

        <button
          type="button"
          onClick={onOpenAdvisors}
          data-active={advisorsOpen ? "true" : undefined}
          className="civ-btn h-[34px] px-2.5 text-xs md:h-[30px]"
          title="召见四位文明顾问"
          aria-label="文明顾问"
        >
          <Users className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">顾问</span>
        </button>

        <button
          type="button"
          onClick={onOpenSources}
          data-active={sourcesOpen ? "true" : undefined}
          className="civ-btn civ-btn-ghost h-[34px] px-2 text-xs md:h-[30px]"
          title="地图说明"
          aria-label="地图说明"
        >
          <BookOpen className="size-3.5" aria-hidden="true" />
          <span className="hidden xl:inline">说明</span>
        </button>
      </div>
    </header>

    {/* Mobile: persona + layer strip below the top bar */}
    <div className="civ-scroll-x fixed inset-x-0 top-[56px] z-20 flex items-center gap-1.5 overflow-x-auto px-2 py-1 md:hidden">
      <PersonaSwitcher
        activePersona={activePersona}
        onChangePersona={onChangePersona}
        className="flex shrink-0 shadow-md"
      />
      <LayerToggles layers={layers} onToggleLayer={onToggleLayer} className="flex shrink-0 shadow-md" />
    </div>
    </>
  )
}

function PersonaSwitcher({
  activePersona,
  onChangePersona,
  className,
}: {
  activePersona: CivPersonaId
  onChangePersona: (persona: CivPersonaId) => void
  className: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label="文明胜利画像模式"
      className={`items-center gap-0.5 rounded-full border border-[#c9a45c]/45 bg-[#09131f]/85 p-0.5 ${className}`}
    >
      {CIV_PERSONA_PRESETS.map((preset) => {
        const active = preset.id === activePersona
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChangePersona(preset.id)}
            title={`${preset.name}（${preset.victoryTitle}）— ${preset.tagline}`}
            className={`rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-all whitespace-nowrap cursor-pointer md:py-1 md:text-[11px] ${
              active
                ? "bg-gradient-to-b from-[#7a602b] to-[#4f3d1a] text-[#fff6dc] shadow-[inset_0_1px_0_rgba(255,244,210,0.34),0_0_8px_rgba(236,208,142,0.28)] ring-1 ring-[#ecd08e]"
                : "text-[#b5a786] hover:bg-[#c9a45c]/14 hover:text-[#faf3df]"
            }`}
          >
            {PERSONA_SHORT_LABELS[preset.id]}
          </button>
        )
      })}
    </div>
  )
}

function LayerToggles({
  layers,
  onToggleLayer,
  className,
}: {
  layers: CivLayerToggles
  onToggleLayer: (key: keyof CivLayerToggles) => void
  className: string
}) {
  return (
    <div
      className={`items-center gap-0.5 rounded-md border border-[#c9a45c]/32 bg-[#0a1420]/85 p-0.5 ${className}`}
      title="地图图层开关"
    >
      <LayerToggleBtn
        active={layers.showYieldIcons}
        label="产出"
        title="显示/隐藏地块六维产出徽章"
        onClick={() => onToggleLayer("showYieldIcons")}
      />
      <LayerToggleBtn
        active={layers.showTradeRoutes}
        label="商路"
        title="显示/隐藏国家高铁与丝路走廊"
        onClick={() => onToggleLayer("showTradeRoutes")}
        icon={<TradeRouteIcon size={12} />}
      />
      <LayerToggleBtn
        active={layers.showWonders}
        label="奇观"
        title="显示/隐藏世界遗产与地标奇观"
        onClick={() => onToggleLayer("showWonders")}
        icon={<Compass className="size-3" aria-hidden="true" />}
      />
      <LayerToggleBtn
        active={layers.showProvinceBorders}
        label="省界"
        title="显示/隐藏省域边界线"
        onClick={() => onToggleLayer("showProvinceBorders")}
        icon={<Layers className="size-3" aria-hidden="true" />}
      />
    </div>
  )
}

function LayerToggleBtn({
  active,
  label,
  title,
  icon,
  onClick,
}: {
  active: boolean
  label: string
  title: string
  icon?: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap md:py-1 md:text-[11px] ${
        active
          ? "bg-[#c9a45c]/26 text-[#faf3df] ring-1 ring-[#c9a45c]/65"
          : "text-[#8e846c] hover:text-[#efe4c6]"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}
