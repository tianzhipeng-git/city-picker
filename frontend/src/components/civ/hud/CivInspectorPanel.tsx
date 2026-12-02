import { ExternalLink, Mountain, Sparkles, Waves, X } from "lucide-react"
import type { CivCity, CivTile, CivWonder, CivYields } from "@/lib/civTypes"
import { sumYields } from "@/lib/civData"
import {
  CITY_TIER_STYLES,
  DISTRICT_TOKENS,
  FEATURE_STYLES,
  RESOURCE_TOKENS,
  TERRAIN_PALETTES,
  YIELD_ORDER,
  YIELD_TOKENS,
} from "@/components/civ/civTheme"
import {
  CivResourceIcon,
  CivYieldIcon,
} from "@/components/civ/civIcons"
import {
  cityTierSpriteId,
  districtSpriteId,
  selectTerrainStamp,
  wonderSpriteId,
} from "@/components/civ/civSpriteDraw"
import CivSpritePreview from "./CivSpritePreview"
import CivWonderInspector from "./CivWonderInspector"

export type CivSelection =
  | { kind: "city"; city: CivCity; tile: CivTile | null; hostWonder: CivWonder | null }
  | { kind: "wonder"; wonder: CivWonder; tile: CivTile | null; hostCity: CivCity | null }
  | { kind: "tile"; tile: CivTile; city: CivCity | null; wonder: CivWonder | null }

export interface CivInspectorPanelProps {
  selection: CivSelection | null
  onClose: () => void
  onOpenCounty: (code: string) => void
  onFocusCity: (city: CivCity) => void
  onFocusWonder: (wonder: CivWonder) => void
}

function fmtNum(v: number | null | undefined, suffix = "", digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—"
  const str = digits > 0 ? v.toFixed(digits) : Math.round(v).toLocaleString("zh-CN")
  return `${str}${suffix}`
}

function fmtWan(v: number | null | undefined, suffix = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—"
  return `${(v / 10000).toFixed(1)}万${suffix}`
}

export default function CivInspectorPanel({
  selection,
  onClose,
  onOpenCounty,
  onFocusCity,
  onFocusWonder,
}: CivInspectorPanelProps) {
  if (!selection) return null

  return (
    <aside
      aria-label="地块与城邦详情检视器"
      className="civ-panel civ-panel-ornate civ-scroll civ-animate-slide fixed bottom-0 left-0 right-0 z-25 max-h-[50dvh] overflow-y-auto rounded-b-none p-3.5 pb-[max(14px,env(safe-area-inset-bottom))] md:bottom-auto md:left-auto md:right-3 md:top-[64px] md:max-h-[calc(100vh-272px)] md:w-[340px] md:rounded-b-[7px] md:pb-3.5"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="关闭详情面板"
        className="civ-icon-btn absolute right-3 top-3 z-10 !size-7 md:!size-6"
      >
        <X className="size-3.5" />
      </button>

      {selection.kind === "city" && (
        <CityInspectorView
          city={selection.city}
          tile={selection.tile}
          hostWonder={selection.hostWonder}
          onOpenCounty={onOpenCounty}
          onFocusWonder={onFocusWonder}
        />
      )}

      {selection.kind === "wonder" && (
        <CivWonderInspector
          wonder={selection.wonder}
          tile={selection.tile}
          hostCity={selection.hostCity}
          onOpenCounty={onOpenCounty}
          onFocusCity={onFocusCity}
        />
      )}

      {selection.kind === "tile" && (
        <TileInspectorView
          tile={selection.tile}
          city={selection.city}
          wonder={selection.wonder}
          onOpenCounty={onOpenCounty}
          onFocusCity={onFocusCity}
          onFocusWonder={onFocusWonder}
        />
      )}
    </aside>
  )
}

function YieldGrid({ yields }: { yields: CivYields }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {YIELD_ORDER.map((key) => {
        const token = YIELD_TOKENS[key]
        const val = yields[key]
        return (
          <div
            key={key}
            className="civ-yield-chip justify-between !px-2 !py-1.5"
            style={{ borderColor: token.border, background: token.bg }}
            title={`${token.label}：${token.description}`}
          >
            <span className="flex items-center gap-1">
              <CivYieldIcon yieldKey={key} size={15} />
              <span className="text-[11px] text-[#d9ceb1]">{token.short}</span>
            </span>
            <span className="civ-mono text-xs font-bold" style={{ color: token.color }}>
              {val.toFixed(1)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function MetricCell({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded border border-[#c9a45c]/18 bg-[#0b1522]/65 px-2 py-1.5">
      <div className="text-[10px] text-[#9b8f74]">{label}</div>
      <div
        className={`civ-mono mt-0.5 truncate text-xs font-semibold ${
          highlight ? "text-[#ecd08e]" : "text-[#efe4c6]"
        }`}
      >
        {value}
      </div>
    </div>
  )
}

function CityInspectorView({
  city,
  tile,
  hostWonder,
  onOpenCounty,
  onFocusWonder,
}: {
  city: CivCity
  tile: CivTile | null
  hostWonder: CivWonder | null
  onOpenCounty: (code: string) => void
  onFocusWonder: (wonder: CivWonder) => void
}) {
  const tier = CITY_TIER_STYLES[city.tier]
  const m = city.metrics
  const tm = tile?.metrics
  const totalYield = sumYields(city.yields)

  return (
    <div className="space-y-3">
      {/* Crest Header with 2.5D City Miniature */}
      <div className="flex items-start gap-2.5 pr-7">
        <div
          className="relative flex size-[62px] shrink-0 items-center justify-center rounded-lg border shadow-md"
          style={{
            background: "radial-gradient(circle at 50% 62%, rgba(44, 65, 86, 0.92), rgba(12, 22, 34, 0.96))",
            borderColor: tier.border,
          }}
        >
          <CivSpritePreview
            spriteId={cityTierSpriteId(city.tier)}
            size={54}
            label={`${city.name} 2.5D 城邦模型`}
          />
          <span
            className="absolute -bottom-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border-2 text-[11px] font-bold shadow"
            style={{
              background: tier.popBg,
              borderColor: tier.popBorder,
              color: tier.popText,
            }}
            title={`文明人口规模：${city.civPop}`}
          >
            {city.civPop}
          </span>
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="civ-title text-lg leading-tight">{city.name}</h2>
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                background: tier.bannerTop,
                border: `1px solid ${tier.border}`,
                color: tier.textColor,
              }}
            >
              {tier.label}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[#b5a786]">
            {city.province} · {city.fullName}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#ecd08e]">
            <Sparkles className="size-3 shrink-0" />
            <span>{city.epithet}</span>
          </div>
        </div>
      </div>

      {/* Yields */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="civ-kicker">六维文明产出</span>
          <span className="civ-mono text-[11px] text-[#ecd08e]">总产出 {totalYield.toFixed(1)}</span>
        </div>
        <YieldGrid yields={city.yields} />
      </div>

      {/* Districts */}
      {city.districts.length > 0 && (
        <div>
          <div className="civ-kicker mb-1.5">已建特色区域</div>
          <div className="flex flex-wrap gap-1.5">
            {city.districts.map((dist) => {
              const dt = DISTRICT_TOKENS[dist]
              return (
                <span
                  key={dist}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold"
                  style={{ borderColor: dt.border, background: dt.bg, color: dt.color }}
                >
                  <CivSpritePreview spriteId={districtSpriteId(dist)} size={22} />
                  {dt.label}
                </span>
              )
            })}
          </div>
        </div>
      )}

      {/* Host Wonder if any */}
      {hostWonder && (
        <button
          type="button"
          onClick={() => onFocusWonder(hostWonder)}
          className="flex w-full items-center gap-2.5 rounded-md border border-[#f0c869]/45 bg-[#3c2d12]/50 px-2.5 py-2 text-left transition-colors hover:border-[#f0c869] hover:bg-[#4e3a16]/65 cursor-pointer"
        >
          <CivSpritePreview spriteId={wonderSpriteId(hostWonder.iconKey)} size={32} />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold text-[#f0c869]">城邦奇观</div>
            <div className="truncate text-xs font-semibold text-[#faf3df]">{hostWonder.name}</div>
          </div>
          <span className="text-[11px] text-[#ecd08e]">查看 →</span>
        </button>
      )}

      <div className="civ-divider civ-divider-diamond" />

      {/* Real County Metrics Grid */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="civ-kicker">真实县域指标档案</span>
          {m.lyingIndex !== null && (
            <span className="civ-badge">宜居总分 {m.lyingIndex.toFixed(1)}</span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <MetricCell
            label="1月 / 7月均温"
            value={`${fmtNum(m.tempJan, "°C", 1)} / ${fmtNum(m.tempJul, "°C", 1)}`}
          />
          <MetricCell
            label="年均温 / 舒适天"
            value={`${fmtNum(tm?.tempAnnual, "°C", 1)} · ${fmtNum(m.comfortDays, "天")}`}
          />
          <MetricCell label="县域二手房价" value={fmtNum(m.housingPrice, " 元/㎡")} highlight />
          <MetricCell label="人均 GDP" value={fmtWan(m.gdpPc, "元")} />
          <MetricCell label="海拔高度" value={fmtNum(m.elevation, " m")} />
          <MetricCell label="PM2.5 年均" value={fmtNum(m.pm25, " μg/m³", 1)} />
          <MetricCell label="最近高铁站" value={fmtNum(m.hsrKm, " km", 1)} />
          <MetricCell label="最近三甲医院" value={fmtNum(m.hospitalKm, " km", 1)} />
          <MetricCell
            label="5A景区 / 非遗 / 古村"
            value={`${m.scenic5a} / ${m.heritage} / ${tm?.villages ?? 0}`}
          />
          <MetricCell
            label="灾害低险评分"
            value={m.scoreSafety !== null ? `${Math.round(m.scoreSafety)} 分` : "—"}
          />
        </div>
      </div>

      {city.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {city.tags.slice(0, 5).map((tag) => (
            <span
              key={tag}
              className="rounded border border-[#c9a45c]/25 bg-[#121f2e] px-1.5 py-0.5 text-[10px] text-[#c7b999]"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Gold CTA */}
      <button
        type="button"
        onClick={() => onOpenCounty(city.code)}
        className="civ-btn civ-btn-gold w-full justify-center py-2 text-sm"
      >
        <span>查看县域完整档案 →</span>
        <ExternalLink className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

function TileInspectorView({
  tile,
  city,
  wonder,
  onOpenCounty,
  onFocusCity,
  onFocusWonder,
}: {
  tile: CivTile
  city: CivCity | null
  wonder: CivWonder | null
  onOpenCounty: (code: string) => void
  onFocusCity: (city: CivCity) => void
  onFocusWonder: (wonder: CivWonder) => void
}) {
  const terrain = TERRAIN_PALETTES[tile.terrain]
  const feature = FEATURE_STYLES[tile.feature]
  const resource = tile.resource ? RESOURCE_TOKENS[tile.resource] : null
  const terrainStamp = selectTerrainStamp(tile)
  const m = tile.metrics

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2.5 pr-7">
        {terrainStamp && (
          <div
            className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-[#c9a45c]/35"
            style={{ background: `${terrain.shadow}aa` }}
          >
            <CivSpritePreview spriteId={terrainStamp.id} size={42} />
          </div>
        )}
        <div className="min-w-0">
          <div className="civ-kicker">
            {tile.province ?? (tile.isLand ? "华夏疆域" : "海域地块")} · ({tile.q}, {tile.r})
          </div>
          <h2 className="civ-title mt-0.5 text-base">
            {tile.primaryCountyName ?? terrain.label}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold"
              style={{
                background: `${terrain.base}66`,
                borderColor: terrain.accent,
                color: "#faf3df",
              }}
            >
              <Mountain className="size-3" />
              {terrain.label}
            </span>
            {tile.feature !== "none" && (
              <span
                className="rounded border px-2 py-0.5 text-[11px] font-medium"
                style={{
                  background: `${feature.primary}77`,
                  borderColor: feature.highlight,
                  color: "#efe4c6",
                }}
              >
                {feature.label}
              </span>
            )}
            {tile.isFarmland && (
              <span className="rounded border border-[#8ad167]/55 bg-[#203b1d] px-2 py-0.5 text-[11px] text-[#c5f09e]">
                沃土农田
              </span>
            )}
            {tile.riverEdges > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[#54a5de]/55 bg-[#122e47] px-2 py-0.5 text-[11px] text-[#9be0ff]">
                <Waves className="size-3" />
                临河水脉
              </span>
            )}
            {tile.hasLake && (
              <span className="rounded border border-[#6fc3d9]/55 bg-[#123347] px-2 py-0.5 text-[11px] text-[#b4ecff]">
                湖泊水泽
              </span>
            )}
            {tile.terrain === "coast" && (
              <span className="rounded border border-[#6fc3d9]/55 bg-[#123347] px-2 py-0.5 text-[11px] text-[#b4ecff]">
                近海浅滩
              </span>
            )}
          </div>
        </div>
      </div>

      {resource && tile.resource && (
        <div className="flex items-center gap-2 rounded-md border border-[#c9a45c]/30 bg-[#0d1927]/80 px-2.5 py-1.5">
          <CivResourceIcon resource={tile.resource} size={20} />
          <div>
            <div className="text-[10px] text-[#9b8f74]">地块物产资源</div>
            <div className="text-xs font-semibold" style={{ color: resource.color }}>
              {resource.label}
            </div>
          </div>
        </div>
      )}

      {tile.yields && (
        <div>
          <div className="civ-kicker mb-1.5">地块产出</div>
          <YieldGrid yields={tile.yields} />
        </div>
      )}

      {(city || wonder) && (
        <div className="flex flex-col gap-1.5">
          {city && (
            <button
              type="button"
              onClick={() => onFocusCity(city)}
              className="civ-btn w-full justify-between text-xs"
            >
              <span>城邦：{city.name}（{city.epithet}）</span>
              <span>检视 →</span>
            </button>
          )}
          {wonder && (
            <button
              type="button"
              onClick={() => onFocusWonder(wonder)}
              className="civ-btn civ-btn-gold w-full justify-between text-xs"
            >
              <span>奇观：{wonder.name}</span>
              <span>检视 →</span>
            </button>
          )}
        </div>
      )}

      {m && (
        <>
          <div className="civ-divider" />
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="civ-kicker">聚合县域实测（{tile.countyCount} 县）</span>
              {m.lyingIndex !== null && (
                <span className="civ-badge">宜居 {m.lyingIndex.toFixed(1)}</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <MetricCell label="年均温" value={fmtNum(m.tempAnnual, "°C", 1)} />
              <MetricCell label="舒适天数" value={fmtNum(m.comfortDays, " 天")} />
              <MetricCell label="1月 / 7月温" value={`${fmtNum(m.tempJan, "°", 1)} / ${fmtNum(m.tempJul, "°", 1)}`} />
              <MetricCell label="平均海拔" value={fmtNum(m.elevation, " m")} />
              <MetricCell label="县域房价" value={fmtNum(m.housingPrice, " 元/㎡")} highlight />
              <MetricCell label="人均 GDP" value={fmtWan(m.gdpPc, "元")} />
              <MetricCell label="高铁 / 三甲" value={`${fmtNum(m.hsrKm, "km")} · ${fmtNum(m.hospitalKm, "km")}`} />
              <MetricCell label="5A / 古村" value={`${m.scenic5a} 处 · ${m.villages} 村`} />
            </div>
          </div>
        </>
      )}

      {tile.primaryCountyCode && (
        <button
          type="button"
          onClick={() => onOpenCounty(tile.primaryCountyCode!)}
          className="civ-btn civ-btn-gold w-full justify-center py-2 text-xs"
        >
          <span>查看 {tile.primaryCountyName ?? "主县域"} 完整档案 →</span>
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
