import { ExternalLink, MapPin } from "lucide-react"
import type { CivCity, CivTile, CivWonder, CivYieldKey } from "@/lib/civTypes"
import {
  TERRAIN_PALETTES,
  WONDER_CATEGORY_TOKENS,
  WONDER_ERA_LABELS,
  YIELD_TOKENS,
} from "@/components/civ/civTheme"
import { CivYieldIcon } from "@/components/civ/civIcons"
import { wonderSpriteId } from "@/components/civ/civSpriteDraw"
import CivSpritePreview from "./CivSpritePreview"

export interface CivWonderInspectorProps {
  wonder: CivWonder
  tile: CivTile | null
  hostCity: CivCity | null
  onOpenCounty: (code: string) => void
  onFocusCity: (city: CivCity) => void
}

export default function CivWonderInspector({
  wonder,
  tile,
  hostCity,
  onOpenCounty,
  onFocusCity,
}: CivWonderInspectorProps) {
  const cat = WONDER_CATEGORY_TOKENS[wonder.category]
  const bonusEntries = Object.entries(wonder.yieldBonus).filter(
    (entry): entry is [CivYieldKey, number] => typeof entry[1] === "number" && entry[1] > 0,
  )

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-3 pr-7">
        <div
          className="flex size-[68px] shrink-0 items-center justify-center rounded-lg border"
          style={{
            background: `radial-gradient(circle at 50% 60%, ${cat.bg}, rgba(10, 18, 28, 0.96))`,
            borderColor: cat.color,
            boxShadow: `0 0 16px ${cat.glow}`,
          }}
        >
          <CivSpritePreview
            spriteId={wonderSpriteId(wonder.iconKey)}
            size={60}
            label={`${wonder.name} 2.5D 奇观模型`}
          />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
              style={{ background: cat.bg, color: cat.color, border: `1px solid ${cat.color}88` }}
            >
              {cat.label}
            </span>
            <span className="civ-badge">{WONDER_ERA_LABELS[wonder.era]}</span>
          </div>
          <h2 className="civ-title mt-1 text-lg leading-tight">{wonder.name}</h2>
          <div className="mt-0.5 text-xs text-[#b5a786]">
            {wonder.province} · {wonder.subtitle}
          </div>
        </div>
      </div>

      <p className="rounded-md border border-[#c9a45c]/22 bg-[#0b1522]/70 p-2.5 text-xs leading-relaxed text-[#dfd3b6]">
        {wonder.description}
      </p>

      {bonusEntries.length > 0 && (
        <div>
          <div className="civ-kicker mb-1.5">奇观产出加成</div>
          <div className="flex flex-wrap gap-1.5">
            {bonusEntries.map(([key, val]) => {
              const token = YIELD_TOKENS[key]
              return (
                <span
                  key={key}
                  className="civ-yield-chip !px-2 !py-1"
                  style={{ borderColor: token.border, background: token.bg }}
                >
                  <CivYieldIcon yieldKey={key} size={14} />
                  <span className="text-[11px] text-[#efe4c6]">{token.label}</span>
                  <span className="civ-mono text-xs font-bold" style={{ color: token.color }}>
                    +{val}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      )}

      {tile && (
        <div className="flex items-center gap-1.5 text-[11px] text-[#b5a786]">
          <MapPin className="size-3.5 text-[#c9a45c]" />
          <span>
            坐标 ({wonder.hexQ}, {wonder.hexR}) · {TERRAIN_PALETTES[tile.terrain].label}
            {tile.primaryCountyName ? ` · ${tile.primaryCountyName}` : ""}
          </span>
        </div>
      )}

      <div className="civ-divider" />

      <div className="flex flex-col gap-2">
        {hostCity && (
          <button
            type="button"
            onClick={() => onFocusCity(hostCity)}
            className="civ-btn w-full justify-center py-1.5 text-xs"
          >
            <span>视察所在城邦：{hostCity.name}</span>
          </button>
        )}
        {wonder.countyCode && (
          <button
            type="button"
            onClick={() => onOpenCounty(wonder.countyCode!)}
            className="civ-btn civ-btn-gold w-full justify-center py-2 text-xs"
          >
            <span>查看所在地县域档案 →</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  )
}
