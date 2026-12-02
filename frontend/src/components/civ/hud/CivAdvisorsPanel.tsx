import { useMemo } from "react"
import { Compass, Sparkles, X } from "lucide-react"
import type { CivAdvisorId, CivCity, CivLensId, CivMapData, CivPersonaId } from "@/lib/civTypes"
import { getPersonaPreset, rankCitiesForPersona, scoreCityForPersona } from "@/lib/civData"
import { ADVISOR_TOKENS, CITY_TIER_STYLES, LENS_CONFIGS } from "@/components/civ/civTheme"
import { CivAdvisorIcon } from "@/components/civ/civIcons"

export interface CivAdvisorsPanelProps {
  data: CivMapData
  activePersona: CivPersonaId
  selectedCity: CivCity | null
  selectedProvince: string | null
  onClose: () => void
  onFlyToCity: (city: CivCity) => void
  onSwitchLens: (lens: CivLensId) => void
}

interface AdvisorCardModel {
  id: CivAdvisorId
  name: string
  commentary: string
  recommendedLens: CivLensId
  picks: { city: CivCity; highlight: string }[]
}

function buildContextualAdvisors(
  data: CivMapData,
  activePersona: CivPersonaId,
  selectedCity: CivCity | null,
  selectedProvince: string | null,
): AdvisorCardModel[] {
  const preset = getPersonaPreset(activePersona)
  const cities = data.cities
  const focusNote = selectedCity
    ? `当前正视察 ${selectedCity.name}（${selectedCity.province}，画像契合 ${scoreCityForPersona(selectedCity, preset).toFixed(1)} 分）。`
    : selectedProvince
      ? `当前聚焦 ${selectedProvince} 疆域。`
      : ""

  const pickTop = (
    scorer: (c: CivCity) => number,
    formatter: (c: CivCity) => string,
  ): { city: CivCity; highlight: string }[] =>
    cities
      .slice()
      .sort((a, b) => scorer(b) - scorer(a) || a.code.localeCompare(b.code))
      .slice(0, 4)
      .map((city) => ({ city, highlight: formatter(city) }))

  const personaRankMap = new Map(
    rankCitiesForPersona(cities, activePersona, cities.length).map((m) => [m.city.code, m.score]),
  )
  const pScore = (c: CivCity) => personaRankMap.get(c.code) ?? 50

  return [
    {
      id: "domestic",
      name: "内政总管",
      recommendedLens: preset.climateBias ? "climate" : "livability",
      commentary:
        preset.id === "winter"
          ? `${focusNote}凛冬南迁重在 1 月均温与日照舒适度，建议优先在华南与西南干热河谷布局候鸟行宫。`
          : preset.id === "summer"
            ? `${focusNote}盛夏避暑需锁定 7 月清爽无闷热的高原盆地或北方海滨，兼顾空气质量与长期舒适天。`
            : `${focusNote}围绕“${preset.name}”目标，优先挑选四季体感温和、六维评分均衡的常驻福地。`,
      picks: pickTop(
        (c) => pScore(c) * 0.65 + (c.metrics.scoreClimate ?? 50) * 0.35,
        (c) =>
          preset.climateBias === "winter" && c.metrics.tempJan !== null
            ? `1月 ${c.metrics.tempJan.toFixed(1)}°C · 契合 ${pScore(c).toFixed(0)}`
            : preset.climateBias === "summer" && c.metrics.tempJul !== null
              ? `7月 ${c.metrics.tempJul.toFixed(1)}°C · 契合 ${pScore(c).toFixed(0)}`
              : `舒适 ${Math.round(c.metrics.comfortDays ?? 0)}天 · 契合 ${pScore(c).toFixed(0)}`,
      ),
    },
    {
      id: "economic",
      name: "司农度支",
      recommendedLens: preset.id === "metro" ? "gold" : "housing",
      commentary:
        preset.id === "metro"
          ? `${focusNote}都市高配路线看重人均产值、高铁空港双枢纽与商业活力，核心都市圈节点优势显著。`
          : `${focusNote}以“${preset.name}”计，宜兼顾居住房价成本与高铁联通效率，避开高溢价拥堵区以放大财力余量。`,
      picks: pickTop(
        (c) =>
          preset.id === "metro"
            ? c.yields.gold * 6 + c.yields.production * 4 + (c.metrics.scoreTransport ?? 50) * 0.4
            : (c.metrics.scoreCost ?? 50) * 0.55 + pScore(c) * 0.35 + (c.metrics.scoreTransport ?? 50) * 0.1,
        (c) =>
          c.metrics.housingPrice !== null
            ? `¥${Math.round(c.metrics.housingPrice).toLocaleString("zh-CN")}/㎡ · 高铁 ${Math.round(c.metrics.hsrKm ?? 0)}km`
            : `金币 ${c.yields.gold.toFixed(1)} · 产能 ${c.yields.production.toFixed(1)}`,
      ),
    },
    {
      id: "cultural",
      name: "太史文宗",
      recommendedLens: "culture",
      commentary: `${focusNote}世界遗产、5A 景区与千年古村构成城邦的精神底蕴，以下城池在“${preset.name}”语境下人文风物最为鼎盛。`,
      picks: pickTop(
        (c) => c.yields.culture * 6.5 + c.metrics.scenic5a * 5 + c.metrics.heritage * 1.1 + pScore(c) * 0.25,
        (c) => `人文 ${c.yields.culture.toFixed(1)} · ${c.metrics.scenic5a}座5A · ${c.metrics.heritage}项非遗`,
      ),
    },
    {
      id: "defense",
      name: "护疆太医",
      recommendedLens: preset.id === "medical" ? "medical" : "safety",
      commentary: `${focusNote}安居之本在于防灾低险与三甲医护双保险，以下城池远离强震台风带且医疗可达性优异。`,
      picks: pickTop(
        (c) =>
          (c.metrics.scoreMedical ?? 50) * (preset.id === "medical" ? 0.55 : 0.4) +
          (c.metrics.scoreSafety ?? 50) * 0.4 +
          pScore(c) * 0.2,
        (c) =>
          `三甲 ${c.metrics.hospitalKm !== null ? `${c.metrics.hospitalKm.toFixed(1)}km` : "—"} · 安全 ${Math.round(c.metrics.scoreSafety ?? 0)}分`,
      ),
    },
  ]
}

export default function CivAdvisorsPanel({
  data,
  activePersona,
  selectedCity,
  selectedProvince,
  onClose,
  onFlyToCity,
  onSwitchLens,
}: CivAdvisorsPanelProps) {
  const preset = useMemo(() => getPersonaPreset(activePersona), [activePersona])
  const advisors = useMemo(
    () => buildContextualAdvisors(data, activePersona, selectedCity, selectedProvince),
    [data, activePersona, selectedCity, selectedProvince],
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="华夏文明顾问团"
      onClick={onClose}
      className="civ-animate-fade fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-2 backdrop-blur-[3px] md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="civ-panel civ-panel-ornate civ-animate-slide flex max-h-[calc(100dvh-16px)] w-full flex-col overflow-hidden p-3 md:max-h-[86vh] md:w-[min(94vw,980px)] md:p-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#c9a45c]/30 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-[#f2c649]" />
              <h2 className="civ-title text-lg leading-none">四部文明顾问团</h2>
              <span className="civ-badge">{preset.name}</span>
            </div>
            <p className="mt-1.5 text-xs text-[#b5a786]">
              当前胜利路线：<b className="text-[#ecd08e]">{preset.victoryTitle}</b> — {preset.tagline}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭顾问团"
            className="civ-icon-btn shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* 2x2 Advisors Grid */}
        <div className="civ-scroll mt-3 grid flex-1 grid-cols-1 gap-3 overflow-y-auto pr-0.5 md:grid-cols-2">
          {advisors.map((adv) => {
            const token = ADVISOR_TOKENS[adv.id]
            const isLead = preset.advisorId === adv.id
            const lensLabel = LENS_CONFIGS[adv.recommendedLens].label

            return (
              <section
                key={adv.id}
                className="flex flex-col rounded-lg border p-3"
                style={{
                  borderColor: isLead ? "#ecd08e" : token.border,
                  background: `linear-gradient(180deg, ${token.bg}, rgba(11, 19, 30, 0.92))`,
                  boxShadow: isLead ? "0 0 16px rgba(236, 208, 142, 0.16)" : undefined,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CivAdvisorIcon advisor={adv.id} size={32} />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="civ-heading text-sm" style={{ color: token.color }}>
                          {adv.name} · {token.title}
                        </h3>
                        {isLead && (
                          <span className="rounded bg-[#ecd08e]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#ecd08e]">
                            首席推荐
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#b5a786]">{token.subtitle}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSwitchLens(adv.recommendedLens)
                      onClose()
                    }}
                    className="civ-btn civ-btn-ghost !px-2 !py-1 text-[11px]"
                    title={`切换至${lensLabel}透镜`}
                  >
                    <Compass className="size-3" />
                    <span>{lensLabel}</span>
                  </button>
                </div>

                <p className="mt-2.5 rounded border border-[#c9a45c]/18 bg-[#0a1420]/65 px-2.5 py-2 text-xs leading-relaxed text-[#dfd3b6]">
                  “{adv.commentary}”
                </p>

                <div className="mt-2.5 space-y-1.5">
                  <div className="civ-kicker !text-[10px]">荐举名城 TOP 4</div>
                  {adv.picks.map(({ city, highlight }) => {
                    const tier = CITY_TIER_STYLES[city.tier]
                    return (
                      <div
                        key={city.code}
                        className="flex items-center justify-between gap-2 rounded border border-[#c9a45c]/18 bg-[#0d1826]/80 px-2.5 py-1.5 transition-colors hover:border-[#c9a45c]/55"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                              style={{ background: tier.popBg, color: tier.popText }}
                            >
                              {city.civPop}
                            </span>
                            <span className="truncate text-xs font-semibold text-[#faf3df]">
                              {city.name}
                            </span>
                            <span className="text-[10px] text-[#9b8f74]">{city.province}</span>
                          </div>
                          <div className="civ-mono mt-0.5 truncate text-[10px] text-[#c7b999]">
                            {highlight}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onFlyToCity(city)}
                          className="civ-btn !px-2 !py-1 text-[11px] shrink-0"
                        >
                          视察城邦
                        </button>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}
