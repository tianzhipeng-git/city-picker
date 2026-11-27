import type { CivLensId, CivLensScale, CivNumericLensId } from "@/lib/civTypes"
import {
  getLensGradientCss,
  LENS_CONFIGS,
  LENS_ORDER,
} from "@/components/civ/civTheme"
import {
  LensIcon,
  ResetViewIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/civ/civIcons"

export interface CivLensDockProps {
  activeLens: CivLensId
  onChangeLens: (lens: CivLensId) => void
  lensScales: Record<CivNumericLensId, CivLensScale>
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onResetView: () => void
}

function formatScaleTick(lens: CivNumericLensId, value: number, unit: string): string {
  if (!Number.isFinite(value)) return "—"
  if (lens === "gold") {
    return `${(value / 10000).toFixed(1)}万`
  }
  if (lens === "housing") {
    return value >= 10000 ? `${(value / 10000).toFixed(1)}万` : `${Math.round(value)}`
  }
  if (lens === "population") {
    return `${Math.round(value)}万`
  }
  if (lens === "culture") {
    return value.toFixed(1)
  }
  const rounded = Math.round(value)
  return unit === "分" ? `${rounded}` : `${rounded}${unit}`
}

export default function CivLensDock({
  activeLens,
  onChangeLens,
  lensScales,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetView,
}: CivLensDockProps) {
  const cfg = LENS_CONFIGS[activeLens]
  const scale = activeLens !== "terrain" ? lensScales[activeLens] : null

  return (
    <>
      {/* Left Floating Vertical Lens Bar */}
      <aside
        aria-label="地图策略透镜"
        className="civ-panel-glass fixed left-3 top-[64px] z-20 flex w-[118px] flex-col gap-0.5 p-1.5"
      >
        <div className="mb-1 flex items-center gap-1.5 border-b border-[#c9a45c]/25 px-1.5 pb-1.5">
          <LensIcon size={13} className="text-[#ecd08e]" />
          <span className="civ-kicker !text-[10px]">战略透镜</span>
        </div>

        <div className="flex flex-col gap-0.5" role="radiogroup" aria-label="地图透镜选择">
          {LENS_ORDER.map((lensId) => {
            const item = LENS_CONFIGS[lensId]
            const active = lensId === activeLens
            return (
              <button
                key={lensId}
                type="button"
                role="radio"
                aria-checked={active}
                data-active={active ? "true" : undefined}
                onClick={() => onChangeLens(lensId)}
                title={`${item.label}：${item.description}`}
                className="civ-lens-btn w-full justify-start !px-2 !py-1 text-left"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full ring-1 ring-black/40"
                  style={{
                    background:
                      lensId === "terrain"
                        ? "conic-gradient(#5f854d 0 120deg, #c8a76b 120deg 240deg, #2d7599 240deg 360deg)"
                        : item.accent,
                    boxShadow: active ? `0 0 8px ${item.accent}` : undefined,
                  }}
                />
                <span className="truncate text-[12px]">{item.label}</span>
              </button>
            )
          })}
        </div>
      </aside>

      {/* Bottom-Left Zoom Controls + Active Lens Legend */}
      <div className="fixed bottom-3 left-3 z-20 flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <div className="civ-panel-glass flex items-center gap-1 p-1">
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="放大地图"
              title="放大 (+)"
              className="civ-icon-btn !size-7"
            >
              <ZoomInIcon size={14} />
            </button>
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="缩小地图"
              title="缩小 (-)"
              className="civ-icon-btn !size-7"
            >
              <ZoomOutIcon size={14} />
            </button>
            <button
              type="button"
              onClick={onResetView}
              aria-label="重置全国视角"
              title="重置全国视角 (0)"
              className="civ-icon-btn !size-7"
            >
              <ResetViewIcon size={14} />
            </button>
            <span className="civ-mono px-1.5 text-[11px] text-[#b5a786]">
              {Math.round(zoom * 100)}%
            </span>
          </div>
        </div>

        <div className="civ-panel-glass w-[280px] px-3 py-2">
          <div className="flex items-center justify-between gap-2 whitespace-nowrap">
            <span className="civ-heading text-xs">{cfg.label}</span>
            <span className="text-[10px] text-[#b5a786]">
              {scale ? `${cfg.lowLabel} → ${cfg.highLabel} (${scale.unit})` : "地貌与水系"}
            </span>
          </div>

          <div
            className="mt-1.5 h-2 w-full rounded-full border border-[#c9a45c]/35"
            style={{ background: getLensGradientCss(activeLens) }}
          />

          {scale && activeLens !== "terrain" ? (
            <div className="civ-mono mt-1 flex items-center justify-between gap-1.5 whitespace-nowrap text-[10px] text-[#b5a786]">
              <span>{formatScaleTick(activeLens, scale.p10, scale.unit)}</span>
              <span className="text-[#ecd08e]">
                中位 {formatScaleTick(activeLens, scale.p50, scale.unit)}
              </span>
              <span>{formatScaleTick(activeLens, scale.p90, scale.unit)}</span>
            </div>
          ) : (
            <div className="mt-1 flex items-center justify-between whitespace-nowrap text-[10px] text-[#b5a786]">
              <span>{cfg.lowLabel}</span>
              <span>平原丘陵</span>
              <span>{cfg.highLabel}</span>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
