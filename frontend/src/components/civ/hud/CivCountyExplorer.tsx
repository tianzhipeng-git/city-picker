import { useMemo, useState } from "react"
import { ArrowDownUp, ScatterChart, Search, Table2, X } from "lucide-react"
import type { CivCity, CivCityTier, CivDistrict, CivMapData, CivPersonaId } from "@/lib/civTypes"
import { getPersonaPreset, scoreCityForPersona, sumYields } from "@/lib/civData"
import { CITY_TIER_STYLES, DISTRICT_TOKENS, YIELD_TOKENS } from "@/components/civ/civTheme"
import { CivDistrictIcon, CivYieldIcon, ExplorerIcon } from "@/components/civ/civIcons"
import CivExplorerScatter from "./CivExplorerScatter"
import { EXPLORER_METRICS } from "./explorerMetrics"

export interface CivCountyExplorerProps {
  data: CivMapData
  activePersona: CivPersonaId
  onClose: () => void
  onFlyToCity: (city: CivCity) => void
}

type ExplorerTab = "table" | "scatter"

const TABLE_COLUMNS = [
  "personaScore",
  "lyingIndex",
  "totalYield",
  "gdpPc",
  "housingPrice",
  "comfortDays",
  "hsrKm",
] as const

export default function CivCountyExplorer({
  data,
  activePersona,
  onClose,
  onFlyToCity,
}: CivCountyExplorerProps) {
  const [tab, setTab] = useState<ExplorerTab>("table")
  const [search, setSearch] = useState("")
  const [province, setProvince] = useState("ALL")
  const [tier, setTier] = useState<CivCityTier | "ALL">("ALL")
  const [district, setDistrict] = useState<CivDistrict | "ALL">("ALL")
  const [sortBy, setSortBy] = useState("personaScore")
  const [sortAsc, setSortAsc] = useState(false)

  const preset = useMemo(() => getPersonaPreset(activePersona), [activePersona])

  const provinces = useMemo(
    () => Array.from(new Set(data.cities.map((c) => c.province))).sort((a, b) => a.localeCompare(b, "zh-CN")),
    [data.cities],
  )

  const scoredCities = useMemo(
    () =>
      data.cities.map((city) => ({
        city,
        personaScore: scoreCityForPersona(city, preset),
      })),
    [data.cities, preset],
  )

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const metric = EXPLORER_METRICS.find((m) => m.id === sortBy) ?? EXPLORER_METRICS[0]
    return scoredCities
      .filter(({ city }) => {
        if (province !== "ALL" && city.province !== province) return false
        if (tier !== "ALL" && city.tier !== tier) return false
        if (district !== "ALL" && !city.districts.includes(district)) return false
        if (
          q &&
          !city.name.toLowerCase().includes(q) &&
          !city.fullName.toLowerCase().includes(q) &&
          !city.province.toLowerCase().includes(q) &&
          !city.epithet.toLowerCase().includes(q)
        ) {
          return false
        }
        return true
      })
      .sort((a, b) => {
        const va = metric.get(a.city, a.personaScore)
        const vb = metric.get(b.city, b.personaScore)
        if (va === null && vb === null) return 0
        if (va === null) return 1
        if (vb === null) return -1
        return sortAsc ? va - vb : vb - va
      })
  }, [scoredCities, search, province, tier, district, sortBy, sortAsc])

  const handleSort = (metricId: string) => {
    const def = EXPLORER_METRICS.find((m) => m.id === metricId)
    if (sortBy === metricId) {
      setSortAsc((v) => !v)
    } else {
      setSortBy(metricId)
      setSortAsc(Boolean(def?.defaultAsc))
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="华夏城邦探索器"
      onClick={onClose}
      className="civ-animate-fade fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-2 backdrop-blur-[3px] md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="civ-panel civ-panel-ornate civ-animate-slide flex h-full max-h-[calc(100dvh-16px)] w-full flex-col overflow-hidden p-3 md:h-[min(82vh,720px)] md:w-[min(94vw,1080px)] md:p-4"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9a45c]/30 pb-3">
          <div className="flex items-center gap-2.5">
            <ExplorerIcon size={20} className="text-[#ecd08e]" />
            <div>
              <h2 className="civ-title text-lg leading-none">华夏城邦探索器</h2>
              <p className="mt-1 text-xs text-[#b5a786]">
                {data.meta.projection.hexRadiusKm} km 精度 · {data.meta.hexCount.toLocaleString("zh-CN")} 地块 ·{" "}
                {data.cities.length} 座代表城邦 · 当前画像：{preset.name} · 点击立即飞跃定位
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-md border border-[#c9a45c]/40 bg-[#0a1420] p-0.5">
              <button
                type="button"
                onClick={() => setTab("table")}
                data-active={tab === "table" ? "true" : undefined}
                className="civ-lens-btn !px-3 !py-1"
              >
                <Table2 className="size-3.5" />
                <span>城邦排行表</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("scatter")}
                data-active={tab === "scatter" ? "true" : undefined}
                className="civ-lens-btn !px-3 !py-1"
              >
                <ScatterChart className="size-3.5" />
                <span>指标散点图</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭探索器"
              className="civ-icon-btn"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative w-full md:w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#b5a786]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="筛选城邦、省份、雅号…"
              className="civ-input !h-[34px] !pl-8 text-xs md:!h-[28px]"
            />
          </div>

          <select
            value={province}
            onChange={(e) => setProvince(e.target.value)}
            aria-label="按省筛选"
            className="h-[34px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6] md:h-[28px]"
          >
            <option value="ALL">全部省区</option>
            {provinces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={tier}
            onChange={(e) => setTier(e.target.value as CivCityTier | "ALL")}
            aria-label="按城邦等级筛选"
            className="h-[34px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6] md:h-[28px]"
          >
            <option value="ALL">全部等级</option>
            {(["capital", "metropolis", "city", "town"] as const).map((t) => (
              <option key={t} value={t}>
                {CITY_TIER_STYLES[t].label}
              </option>
            ))}
          </select>

          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value as CivDistrict | "ALL")}
            aria-label="按特色区域筛选"
            className="h-[34px] rounded border border-[#c9a45c]/40 bg-[#0b1623] px-2 text-xs text-[#efe4c6] md:h-[28px]"
          >
            <option value="ALL">全部区域</option>
            {(Object.keys(DISTRICT_TOKENS) as CivDistrict[]).map((d) => (
              <option key={d} value={d}>
                {DISTRICT_TOKENS[d].label}
              </option>
            ))}
          </select>

          <span className="ml-auto text-xs text-[#b5a786]">
            匹配 <b className="civ-mono text-[#ecd08e]">{filteredRows.length}</b> 座城邦
          </span>
        </div>

        {/* Tab Body */}
        {tab === "table" ? (
          <div className="civ-scroll mt-3 flex-1 overflow-auto rounded-md border border-[#c9a45c]/25 bg-[#09131e]/75">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#172536] text-[11px] text-[#ecd08e] shadow-sm">
                <tr className="border-b border-[#c9a45c]/35">
                  <th className="px-2.5 py-2 font-semibold">#</th>
                  <th className="px-2.5 py-2 font-semibold">城邦 / 省区</th>
                  <th className="px-2 py-2 font-semibold">特色区域</th>
                  {TABLE_COLUMNS.map((id) => {
                    const m = EXPLORER_METRICS.find((x) => x.id === id)!
                    const active = sortBy === id
                    return (
                      <th key={id} className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSort(id)}
                          className={`inline-flex items-center gap-1 cursor-pointer ${
                            active ? "text-[#fff3cc]" : "text-[#cbb993] hover:text-[#ecd08e]"
                          }`}
                        >
                          <span>{m.short}</span>
                          <ArrowDownUp className="size-3 opacity-75" />
                        </button>
                      </th>
                    )
                  })}
                  <th className="px-2.5 py-2 text-right font-semibold">六维产出</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map(({ city, personaScore }, idx) => {
                  const tierStyle = CITY_TIER_STYLES[city.tier]
                  return (
                    <tr
                      key={city.code}
                      onClick={() => onFlyToCity(city)}
                      className="cursor-pointer border-b border-[#c9a45c]/12 transition-colors hover:bg-[#c9a45c]/14"
                    >
                      <td className="civ-mono px-2.5 py-2 text-[#8f846b]">{idx + 1}</td>
                      <td className="px-2.5 py-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold"
                            style={{
                              background: tierStyle.popBg,
                              borderColor: tierStyle.popBorder,
                              color: tierStyle.popText,
                            }}
                          >
                            {city.civPop}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#faf3df]">
                              {city.name}
                              <span className="ml-1.5 text-[10px] font-normal text-[#b5a786]">
                                {city.province}
                              </span>
                            </div>
                            <div className="truncate text-[10px] text-[#9e9176]">{city.epithet}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-1">
                          {city.districts.slice(0, 3).map((d) => (
                            <span key={d} title={DISTRICT_TOKENS[d].label}>
                              <CivDistrictIcon district={d} size={15} />
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="civ-mono px-2 py-2 text-right font-bold text-[#ecd08e]">
                        {personaScore.toFixed(1)}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#efe4c6]">
                        {city.metrics.lyingIndex?.toFixed(1) ?? "—"}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#6ad19e]">
                        {sumYields(city.yields).toFixed(1)}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#efe4c6]">
                        {city.metrics.gdpPc !== null ? `${(city.metrics.gdpPc / 10000).toFixed(1)}万` : "—"}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#f2c649]">
                        {city.metrics.housingPrice !== null
                          ? `¥${Math.round(city.metrics.housingPrice).toLocaleString("zh-CN")}`
                          : "—"}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#efe4c6]">
                        {city.metrics.comfortDays !== null ? `${Math.round(city.metrics.comfortDays)}天` : "—"}
                      </td>
                      <td className="civ-mono px-2 py-2 text-right text-[#b5a786]">
                        {city.metrics.hsrKm !== null ? `${city.metrics.hsrKm.toFixed(0)}km` : "—"}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex items-center justify-end gap-1.5 text-[10px]">
                          <span className="inline-flex items-center gap-0.5" style={{ color: YIELD_TOKENS.gold.color }}>
                            <CivYieldIcon yieldKey="gold" size={12} />
                            {city.yields.gold.toFixed(0)}
                          </span>
                          <span className="inline-flex items-center gap-0.5" style={{ color: YIELD_TOKENS.culture.color }}>
                            <CivYieldIcon yieldKey="culture" size={12} />
                            {city.yields.culture.toFixed(0)}
                          </span>
                          <span className="inline-flex items-center gap-0.5" style={{ color: YIELD_TOKENS.appeal.color }}>
                            <CivYieldIcon yieldKey="appeal" size={12} />
                            {city.yields.appeal.toFixed(0)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <CivExplorerScatter
            rows={filteredRows}
            clusters={data.meta.clusters}
            onFlyToCity={onFlyToCity}
          />
        )}
      </div>
    </div>
  )
}
