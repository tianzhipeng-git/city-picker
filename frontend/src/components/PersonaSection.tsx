import { useState } from "react"
import {
  Check,
  ChevronDown,
  Coffee,
  HeartHandshake,
  Info,
  Landmark,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sun,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  CLIMATE_MODES,
  DEFAULT_WEIGHTS,
  PERSONAS,
  detectPersona,
  type ClimateMode,
  type Filters,
  type Weights,
} from "@/lib/filters"
import { DIMENSION_COLORS, SIX_DIMENSIONS } from "@/lib/metrics"
import { cn } from "@/lib/utils"

const PERSONA_ICONS: Record<string, LucideIcon> = {
  retirement: HeartHandshake,
  nomad: Coffee,
  winter_sun: Sun,
  summer_cool: Snowflake,
  cultural: Landmark,
}

export function PersonaSection({
  filters,
  activePersonaLabel,
  activeClimateLabel,
  onChange,
}: {
  filters: Filters
  activePersonaLabel: string
  activeClimateLabel: string
  onChange: (next: Filters) => void
}) {
  const [mixerOpen, setMixerOpen] = useState(false)
  const weightSum = Object.values(filters.weights).reduce((a, b) => a + b, 0) || 1
  const isCustom = filters.persona === "custom"

  const applyPersona = (id: string) => {
    const p = PERSONAS.find((item) => item.id === id)
    if (!p) return
    onChange({
      ...filters,
      weights: { ...p.weights },
      climate_mode: p.climate_mode,
      persona: p.id,
    })
  }

  const updateWeight = (key: keyof Weights, value: number) => {
    const nextWeights = { ...filters.weights, [key]: value }
    if (!Object.values(nextWeights).some((n) => n > 0)) return
    onChange({
      ...filters,
      weights: nextWeights,
      persona: detectPersona(nextWeights, filters.climate_mode),
    })
  }

  const updateClimateMode = (v: string) => {
    if (!v) return
    const nextMode = v as ClimateMode
    onChange({
      ...filters,
      climate_mode: nextMode,
      persona: detectPersona(filters.weights, nextMode),
    })
  }

  const resetWeights = () => {
    onChange({
      ...filters,
      weights: { ...DEFAULT_WEIGHTS },
      climate_mode: "all",
      persona: "retirement",
    })
  }

  return (
    <section className="preference-intro flex flex-col gap-2.5 pb-2 sm:gap-3.5 sm:pb-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-serif text-base font-medium tracking-wide text-foreground sm:text-xl">
            选择理想生活画像
          </h2>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            一键套用五类典型权重，或展开下方六维调音台实时微调排序
          </span>
        </div>

        {/* 桌面端显示当前画像徽标 */}
        <div className="hidden items-center gap-1.5 sm:flex">
          <Badge variant={isCustom ? "default" : "secondary"} className="font-medium">
            {activePersonaLabel}
          </Badge>
          <Badge variant="outline" className="text-[11px] font-normal">
            {activeClimateLabel}
          </Badge>
        </div>

        {/* 移动端收口：直接放精简「微调权重」按钮，省去下方 100px 权重图例卡片 */}
        <div className="flex items-center gap-1 sm:hidden">
          {isCustom && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetWeights}
              className="h-7 px-2 text-[11px] text-muted-foreground"
            >
              重置
            </Button>
          )}
          <Button
            type="button"
            variant={mixerOpen || isCustom ? "secondary" : "outline"}
            size="sm"
            aria-expanded={mixerOpen}
            onClick={() => setMixerOpen((v) => !v)}
            className="h-7 gap-1 rounded-full px-2.5 text-[11px]"
          >
            <SlidersHorizontal className="size-3" aria-hidden="true" />
            <span>{mixerOpen ? "收起权重" : isCustom ? "自定义权重" : "调权重"}</span>
            <ChevronDown
              className={cn("size-3 transition-transform duration-200", mixerOpen && "rotate-180")}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      {/* 五大生活画像：移动端单行横向滑动，桌面端五列网格 */}
      <ToggleGroup
        type="single"
        value={isCustom ? "" : filters.persona}
        onValueChange={(v) => {
          if (v) applyPersona(v)
        }}
        className="no-scrollbar -mx-4 flex w-auto flex-nowrap justify-start gap-2 overflow-x-auto overscroll-x-contain px-4 pb-0.5 snap-x snap-mandatory sm:mx-0 sm:grid sm:w-full sm:grid-cols-3 sm:gap-2.5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-5"
      >
        {PERSONAS.map((p) => {
          const Icon = PERSONA_ICONS[p.id] ?? HeartHandshake
          const active = filters.persona === p.id
          return (
            <ToggleGroupItem
              key={p.id}
              value={p.id}
              className={cn(
                "persona-card group relative flex h-auto w-[148px] shrink-0 snap-start flex-col items-start justify-between gap-1.5 rounded-2xl border px-3 py-2.5 text-left whitespace-normal transition-all sm:w-auto sm:gap-2 sm:px-3.5 sm:py-3",
                active
                  ? "border-primary bg-primary/[0.06] text-foreground shadow-[0_2px_12px_rgba(36,100,79,0.10)] hover:bg-primary/[0.08]"
                  : "border-border/90 bg-card text-foreground hover:border-primary/40 hover:bg-card hover:shadow-xs"
              )}
            >
              <div className="flex w-full items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-lg transition-colors sm:size-7",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/80 text-primary group-hover:bg-secondary"
                    )}
                    aria-hidden="true"
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <strong className="whitespace-nowrap text-[12.5px] font-semibold tracking-tight sm:truncate sm:text-[13px]">
                    {p.label}
                  </strong>
                </div>
                {active ? (
                  <span
                    className="hidden size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground sm:flex"
                    aria-hidden="true"
                  >
                    <Check className="size-2.5 stroke-[3]" />
                  </span>
                ) : p.climate_mode !== "all" ? (
                  <span
                    className={cn(
                      "hidden shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none sm:inline-block",
                      p.climate_mode === "winter"
                        ? "bg-amber-500/12 text-amber-800"
                        : "bg-sky-500/12 text-sky-800"
                    )}
                  >
                    {p.climate_mode === "winter" ? "避寒" : "避暑"}
                  </span>
                ) : null}
              </div>
              <span className="line-clamp-1 text-[11px] leading-relaxed text-muted-foreground sm:line-clamp-2">
                {p.note}
              </span>
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>

      {/* 六维权重 DNA 条 + 可展开调音台（移动端未展开时隐藏大卡片，保持首屏清爽） */}
      <div
        className={cn(
          "rounded-2xl border border-border/80 bg-card/85 px-4 py-3 shadow-[0_1px_4px_rgba(36,60,54,0.03)]",
          !mixerOpen && "hidden sm:block"
        )}
      >
        <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {/* 6段占比彩条 */}
            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-muted/70"
              role="img"
              aria-label="六维评分权重占比分布"
            >
              {SIX_DIMENSIONS.map((d) => {
                const pct = (filters.weights[d.weightKey] / weightSum) * 100
                return (
                  <div
                    key={d.weightKey}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: DIMENSION_COLORS[d.weightKey],
                    }}
                    title={`${d.label}: ${Math.round(pct)}%`}
                    className="h-full transition-[width] duration-200 ease-out first:rounded-l-full last:rounded-r-full"
                  />
                )
              })}
            </div>

            {/* 紧凑图例 */}
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px]">
              {SIX_DIMENSIONS.map((d) => {
                const pct = Math.round((filters.weights[d.weightKey] / weightSum) * 100)
                return (
                  <span key={d.weightKey} className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: DIMENSION_COLORS[d.weightKey] }}
                      aria-hidden="true"
                    />
                    <span>{d.short}</span>
                    <strong className="font-medium tabular-nums text-foreground">{pct}%</strong>
                  </span>
                )
              })}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isCustom && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetWeights}
                className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                恢复默认
              </Button>
            )}
            <Button
              type="button"
              variant={mixerOpen ? "secondary" : "outline"}
              size="sm"
              aria-expanded={mixerOpen}
              onClick={() => setMixerOpen((v) => !v)}
              className="h-8 gap-1.5 rounded-full px-3 text-xs"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              {mixerOpen ? "收起权重" : "微调六维权重"}
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform duration-200",
                  mixerOpen && "rotate-180"
                )}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>

        {/* 平滑展开的六维权重调音台 */}
        <div
          aria-hidden={!mixerOpen}
          inert={!mixerOpen}
          className={cn(
            "weight-mixer-collapse grid transition-[grid-template-rows,opacity] duration-250 ease-out",
            mixerOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
          )}
        >
          <div className="overflow-hidden">
            <div className="flex flex-col gap-3 sm:mt-3.5 sm:gap-3.5 sm:border-t sm:border-border/70 sm:pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-foreground">气候口径</span>
                  <ToggleGroup
                    type="single"
                    value={filters.climate_mode}
                    onValueChange={updateClimateMode}
                    className="rounded-lg bg-muted/80 p-0.5"
                  >
                    {CLIMATE_MODES.map((m) => (
                      <ToggleGroupItem
                        key={m.value}
                        value={m.value}
                        className="h-7 rounded-md px-2.5 text-xs data-[state=on]:bg-card data-[state=on]:text-primary data-[state=on]:shadow-xs"
                      >
                        {m.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                  拖动滑块即时重排下方小城 · 权重自动归一化，缺失维度自动重分配
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-3">
                {SIX_DIMENSIONS.map((d) => {
                  const k = d.weightKey
                  const pct = Math.round((filters.weights[k] / weightSum) * 100)
                  const color = DIMENSION_COLORS[k]
                  return (
                    <div
                      key={k}
                      className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background/60 px-3 py-2 sm:gap-2 sm:py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          <label htmlFor={`weight-${k}`} className="truncate text-xs font-medium text-foreground">
                            {d.label}
                          </label>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                className="text-muted-foreground/70 transition-colors hover:text-foreground"
                                aria-label={`${d.label}说明`}
                              >
                                <Info className="size-3" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-64 text-xs leading-relaxed">
                              {d.hint}
                            </TooltipContent>
                          </Tooltip>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                          {pct}%
                        </span>
                      </div>
                      <Slider
                        id={`weight-${k}`}
                        aria-label={d.label}
                        min={0}
                        max={1}
                        step={0.02}
                        accentColor={color}
                        value={[filters.weights[k]]}
                        onValueChange={([v]) => updateWeight(k, v)}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default PersonaSection
