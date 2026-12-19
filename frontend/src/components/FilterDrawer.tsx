import { useState } from "react"
import { RotateCcw, Sparkles, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { RegionProvinceMatrix } from "@/components/RegionProvincePicker"
import type { MetaInfo } from "@/lib/api"
import { clearHardFilters, countHardFilters, type Filters } from "@/lib/filters"
import { RANGE_FILTERS, type RangeFilterDef } from "@/lib/metrics"
import { cn } from "@/lib/utils"

type CategoryId = "all" | RangeFilterDef["group"]

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "climate", label: "气候空气" },
  { id: "access", label: "交通医疗" },
  { id: "socio", label: "房价配套" },
  { id: "hazard", label: "灾害气象" },
]

export function FilterDrawer({
  open,
  onOpenChange,
  meta,
  filters,
  total,
  loading,
  onChange,
}: {
  open: boolean
  onOpenChange: (next: boolean) => void
  meta: MetaInfo | null
  filters: Filters
  total: number
  loading: boolean
  onChange: (next: Filters) => void
}) {
  const [category, setCategory] = useState<CategoryId>("all")
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const hardCount = countHardFilters(filters)

  const visibleDefs =
    category === "all"
      ? RANGE_FILTERS
      : RANGE_FILTERS.filter((d) => d.group === category)

  const countInGroup = (group: CategoryId) => {
    const defs = group === "all" ? RANGE_FILTERS : RANGE_FILTERS.filter((d) => d.group === group)
    return defs.filter((d) => filters.ranges[d.metric] !== undefined).length
  }

  const updateRange = (metric: string, val: number | undefined) => {
    const nextRanges = { ...filters.ranges }
    if (val === undefined) delete nextRanges[metric]
    else nextRanges[metric] = val
    set({ ranges: nextRanges })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-[500px]"
      >
        <SheetHeader className="border-b border-border/80 bg-card px-5 py-4 pr-12">
          <div className="flex items-center gap-2">
            <SheetTitle className="font-serif text-lg font-medium">全部筛选条件</SheetTitle>
            {hardCount > 0 && (
              <Badge variant="default" className="h-5 px-2 text-[11px] tabular-nums">
                已设 {hardCount} 项
              </Badge>
            )}
          </div>
          <SheetDescription className="text-xs leading-relaxed">
            设定硬性门槛后，缺失对应指标的县域会被排除；所有距离为球面直线距离。
          </SheetDescription>
        </SheetHeader>

        {/* 分类导航胶囊 */}
        <div
          role="tablist"
          aria-label="筛选指标分组"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-border/70 bg-background/70 px-5 py-2.5"
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat.id
            const cnt = countInGroup(cat.id)
            return (
              <button
                key={cat.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium transition-all",
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-card text-muted-foreground ring-1 ring-border/80 hover:bg-secondary/60 hover:text-foreground"
                )}
              >
                <span>{cat.label}</span>
                {cnt > 0 && (
                  <span
                    className={cn(
                      "inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] tabular-nums leading-4",
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-primary/12 text-primary"
                    )}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* 滚动筛选主体 */}
        <div className="filter-drawer-scroll flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-background/45 px-5 py-4">
          {/* 窄屏同步展示区域省份多选/类型/原型/帕累托，确保移动端完整可控 */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-3.5 xl:hidden">
            <RegionProvinceMatrix
              compact
              selected={filters.provinces}
              availableProvinces={meta?.provinces}
              onChange={(next) => set({ provinces: next })}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-muted-foreground">县域类型</span>
                <Select
                  value={filters.type || "all"}
                  onValueChange={(v) => set({ type: v === "all" ? "" : v })}
                >
                  <SelectTrigger className="h-8 w-full rounded-lg text-xs [&_[data-slot=select-value]]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      <SelectItem value="all">全部类型</SelectItem>
                      {meta?.types?.map((v) => (
                        <SelectItem key={v} value={v}>
                          {v}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-muted-foreground">生活方式原型</span>
                <Select
                  value={filters.cluster_id === null ? "all" : String(filters.cluster_id)}
                  onValueChange={(v) => set({ cluster_id: v === "all" ? null : Number(v) })}
                >
                  <SelectTrigger className="h-8 w-full rounded-lg text-xs [&_[data-slot=select-value]]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectGroup>
                      <SelectItem value="all">全部原型（7类）</SelectItem>
                      {meta?.clusters?.map((c) => (
                        <SelectItem key={c.cluster_id} value={String(c.cluster_id)}>
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <span
                              className="size-2 shrink-0 rounded-full"
                              style={{ backgroundColor: c.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{c.cluster_name}</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <button
              type="button"
              aria-pressed={filters.pareto_only}
              onClick={() => set({ pareto_only: !filters.pareto_only })}
              className={cn(
                "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                filters.pareto_only
                  ? "border-amber-600/50 bg-amber-500/12 text-amber-950"
                  : "border-border bg-background/70 text-foreground"
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                仅看帕累托前沿小城
              </span>
              <Badge variant={filters.pareto_only ? "default" : "secondary"} className="text-[10px]">
                {meta?.pareto_count != null ? `${meta.pareto_count} 县` : "前沿"}
              </Badge>
            </button>
          </div>

          {/* 数值区间滑块卡片列表 */}
          <div className="flex flex-col gap-3">
            {visibleDefs.map((def) => {
              const value = filters.ranges[def.metric]
              const isActive = value !== undefined
              const fallback = def.bound === "max" ? def.max : def.min
              const sliderRangeMode = !isActive
                ? "none"
                : def.bound === "min"
                  ? "end"
                  : "start"

              return (
                <div
                  key={def.metric}
                  className={cn(
                    "flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors",
                    isActive
                      ? "border-primary/45 bg-card shadow-[0_2px_10px_rgba(36,100,79,0.06)]"
                      : "border-border/80 bg-card/85 hover:border-border"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <label
                        htmlFor={`drawer-${def.metric}`}
                        className="text-sm font-medium text-foreground"
                      >
                        {def.label}
                      </label>
                      {def.hint && (
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {def.hint}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums",
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {isActive ? `${value.toLocaleString("zh-CN")}${def.unit}` : "不限"}
                      </span>
                      {isActive && (
                        <button
                          type="button"
                          aria-label={`重置 ${def.label}`}
                          onClick={() => updateRange(def.metric, undefined)}
                          className="flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Slider
                      id={`drawer-${def.metric}`}
                      aria-label={def.label}
                      min={def.min}
                      max={def.max}
                      step={def.step}
                      rangeMode={sliderRangeMode}
                      value={[value ?? fallback]}
                      onValueChange={([v]) => {
                        if (v === fallback) updateRange(def.metric, undefined)
                        else updateRange(def.metric, v)
                      }}
                    />
                    <div className="flex items-center justify-between text-[10px] tabular-nums text-muted-foreground/80">
                      <span>
                        {def.min.toLocaleString("zh-CN")}
                        {def.unit}
                      </span>
                      <span>
                        {def.max.toLocaleString("zh-CN")}
                        {def.unit}
                      </span>
                    </div>
                  </div>

                  {def.presets && def.presets.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {def.presets.map((p) => {
                        const hit = value === p.value
                        return (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => updateRange(def.metric, hit ? undefined : p.value)}
                            className={cn(
                              "rounded-full border px-2.5 py-0.5 text-[11px] transition-colors",
                              hit
                                ? "border-primary bg-primary/12 font-medium text-primary"
                                : "border-border/80 bg-background/70 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                            )}
                          >
                            {p.label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* 吸底操作栏 */}
        <SheetFooter className="flex-row items-center justify-between gap-3 border-t border-border/80 bg-card px-5 py-3.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={hardCount === 0}
            onClick={() => onChange(clearHardFilters(filters))}
            className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            重置全部条件
          </Button>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="min-w-[156px] rounded-xl px-5 font-medium tabular-nums shadow-xs"
          >
            查看 {loading ? "…" : total.toLocaleString("zh-CN")} 座小城
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

export default FilterDrawer
