import { useMemo } from "react"
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import RegionProvincePicker from "@/components/RegionProvincePicker"
import type { MetaInfo } from "@/lib/api"
import {
  QUICK_FILTER_PRESETS,
  buildActiveFilterChips,
  clearHardFilters,
  countHardFilters,
  countRangeFilters,
  type Filters,
} from "@/lib/filters"
import { RANGE_FILTERS, SORT_OPTIONS } from "@/lib/metrics"
import { ASC_SORTS } from "@/lib/routing"
import { cn } from "@/lib/utils"

export function FilterBar({
  meta,
  filters,
  total,
  loading,
  isPending,
  sort,
  order,
  onChangeFilters,
  onChangeSort,
  onToggleOrder,
  onOpenDrawer,
}: {
  meta: MetaInfo | null
  filters: Filters
  total: number
  loading: boolean
  isPending: boolean
  sort: string
  order: "asc" | "desc"
  onChangeFilters: (next: Filters) => void
  onChangeSort: (nextSort: string, nextOrder: "asc" | "desc") => void
  onToggleOrder: () => void
  onOpenDrawer: () => void
}) {
  const set = (patch: Partial<Filters>) => onChangeFilters({ ...filters, ...patch })
  const rangeCount = countRangeFilters(filters)
  const hardCount = countHardFilters(filters)

  const activeChips = useMemo(
    () => buildActiveFilterChips(filters, meta?.clusters, RANGE_FILTERS),
    [filters, meta?.clusters],
  )

  const activeCluster = useMemo(
    () =>
      filters.cluster_id !== null
        ? meta?.clusters?.find((c) => c.cluster_id === filters.cluster_id)
        : undefined,
    [filters.cluster_id, meta?.clusters],
  )

  const activeSortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label ?? "偏好匹配分"

  const toggleQuickPreset = (metric: string, value: number) => {
    const nextRanges = { ...filters.ranges }
    if (nextRanges[metric] === value) {
      delete nextRanges[metric]
    } else {
      nextRanges[metric] = value
    }
    set({ ranges: nextRanges })
  }

  return (
    <div className="flex flex-col gap-2.5 sm:gap-3">
      {/* 吸顶主筛选控制条：移动端严守单行紧凑高度 */}
      <div className="filter-command-bar sticky top-2 z-30 rounded-2xl border border-border/85 bg-card/94 p-2 shadow-[0_6px_22px_rgba(36,60,54,0.07)] backdrop-blur-md sm:top-3 sm:p-2.5">
        <div className="flex flex-nowrap items-center gap-1.5 sm:flex-wrap sm:gap-2 lg:flex-nowrap">
          {/* 即时搜索框 */}
          <div className="relative min-w-0 flex-1 sm:min-w-[180px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground sm:left-3"
              aria-hidden="true"
            />
            <Input
              id="county-search"
              type="search"
              aria-label="搜索县市、省份或区划代码"
              placeholder="搜县市、省份或代码…"
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
              className="h-9 rounded-xl border-border/80 bg-background/75 pl-8 pr-7 text-xs shadow-none focus-visible:bg-card sm:pl-9 sm:pr-8 sm:text-sm"
            />
            {filters.q && (
              <button
                type="button"
                aria-label="清空搜索关键词"
                onClick={() => set({ q: "" })}
                className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:right-2"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* 地理大区 & 省份多选 */}
          <RegionProvincePicker
            selected={filters.provinces}
            availableProvinces={meta?.provinces}
            onChange={(next) => set({ provinces: next })}
          />

          {/* 生活方式原型 */}
          <Select
            value={filters.cluster_id === null ? "all" : String(filters.cluster_id)}
            onValueChange={(v) => set({ cluster_id: v === "all" ? null : Number(v) })}
          >
            <SelectTrigger
              aria-label="筛选生活方式原型"
              className={cn(
                "hidden h-9 w-[166px] shrink-0 rounded-xl border-border/80 bg-background/70 text-xs sm:flex sm:text-sm [&_[data-slot=select-value]]:truncate",
                filters.cluster_id !== null && "border-primary/50 bg-primary/[0.07] font-medium text-primary"
              )}
            >
              <SelectValue>
                {activeCluster ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: activeCluster.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{activeCluster.cluster_name}</span>
                  </span>
                ) : (
                  "全部生活原型"
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectGroup>
                <SelectItem value="all">全部生活原型（7类）</SelectItem>
                {meta?.clusters?.map((c) => (
                  <SelectItem key={c.cluster_id} value={String(c.cluster_id)}>
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: c.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.cluster_name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">({c.county_count})</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          {/* 县域类型（宽屏直出，小屏收纳于高级抽屉） */}
          <Select
            value={filters.type || "all"}
            onValueChange={(v) => set({ type: v === "all" ? "" : v })}
          >
            <SelectTrigger
              aria-label="筛选县域类型"
              className={cn(
                "hidden h-9 w-[112px] shrink-0 rounded-xl border-border/80 bg-background/70 text-xs xl:flex xl:text-sm [&_[data-slot=select-value]]:truncate",
                filters.type && "border-primary/50 bg-primary/[0.07] font-medium text-primary"
              )}
            >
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

          {/* 帕累托前沿一键切换（桌面端直出，移动端并入下方单行快捷胶囊） */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-pressed={filters.pareto_only}
                onClick={() => set({ pareto_only: !filters.pareto_only })}
                className={cn(
                  "hidden h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-all sm:inline-flex sm:text-[13px]",
                  filters.pareto_only
                    ? "border-amber-600/50 bg-amber-500/14 text-amber-950 shadow-xs"
                    : "border-border/80 bg-background/70 text-foreground hover:border-primary/40 hover:bg-secondary/50"
                )}
              >
                <Sparkles
                  className={cn(
                    "size-3.5 shrink-0",
                    filters.pareto_only ? "text-amber-700" : "text-primary"
                  )}
                  aria-hidden="true"
                />
                <span>帕累托前沿</span>
                {meta?.pareto_count != null && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums leading-none",
                      filters.pareto_only
                        ? "bg-amber-600/20 text-amber-950"
                        : "bg-secondary text-secondary-foreground"
                    )}
                  >
                    {meta.pareto_count}
                  </span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-64 text-xs leading-relaxed">
              仅看六维评分无明显短板、不被任何其他县全面碾压的帕累托最优小城
            </TooltipContent>
          </Tooltip>

          {/* 打开全部筛选抽屉 */}
          <Button
            type="button"
            variant={rangeCount > 0 ? "default" : "outline"}
            onClick={onOpenDrawer}
            className="h-9 shrink-0 gap-1 rounded-xl px-2.5 text-xs sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span className="sm:hidden">筛选</span>
            <span className="hidden sm:inline">全部筛选</span>
            {(rangeCount > 0 || hardCount > 0) && (
              <span
                className={cn(
                  "inline-flex min-w-4.5 items-center justify-center rounded-full px-1 py-0.5 text-[10px] font-semibold tabular-nums leading-none sm:min-w-5 sm:px-1.5",
                  rangeCount > 0
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-primary/12 text-primary"
                )}
              >
                {rangeCount > 0 ? rangeCount : hardCount}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* 一键场景快捷门槛：移动端单行横向滑动，桌面端自动换行 */}
      <div className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <span className="mr-1 hidden text-[11px] font-medium text-muted-foreground sm:inline">快捷门槛</span>
        {/* 移动端专属帕累托前沿快捷胶囊 */}
        <button
          type="button"
          aria-pressed={filters.pareto_only}
          onClick={() => set({ pareto_only: !filters.pareto_only })}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-all sm:hidden",
            filters.pareto_only
              ? "border-amber-600/60 bg-amber-500/15 text-amber-950 shadow-xs"
              : "border-border/80 bg-card text-foreground/85"
          )}
        >
          <Sparkles className={cn("size-3", filters.pareto_only ? "text-amber-700" : "text-primary")} aria-hidden="true" />
          <span>帕累托前沿</span>
        </button>
        {QUICK_FILTER_PRESETS.map((preset) => {
          const active = filters.ranges[preset.metric] === preset.value
          return (
            <Tooltip key={preset.id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleQuickPreset(preset.metric, preset.value)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs whitespace-nowrap transition-all",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border/80 bg-card text-foreground/85 hover:border-primary/45 hover:bg-secondary/50 hover:text-foreground"
                  )}
                >
                  {active && <Check className="size-3 stroke-[2.5]" aria-hidden="true" />}
                  <span>{preset.label}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent className="text-xs">{preset.hint}</TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      {/* 已生效硬条件标签条（支持逐项移除） */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-primary/15 bg-primary/[0.035] px-3 py-2">
          <span className="mr-1 text-[11px] font-medium text-primary/80">已选条件</span>
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onChangeFilters(chip.remove(filters))}
              className="group inline-flex items-center gap-1 rounded-full border border-primary/25 bg-card px-2.5 py-0.5 text-xs font-medium text-primary transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
              aria-label={`移除筛选条件：${chip.label}`}
            >
              <span>{chip.label}</span>
              <X className="size-3 opacity-70 group-hover:opacity-100" aria-hidden="true" />
            </button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChangeFilters(clearHardFilters(filters))}
            className="ml-auto h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            清空全部条件
          </Button>
        </div>
      )}

      {/* 结果统计与排序栏：移动端单行左右对齐 */}
      <div className="flex items-center justify-between gap-2 pt-0.5 sm:pt-1">
        <div className="flex min-w-0 items-baseline gap-x-2">
          <h2 className="truncate text-sm font-semibold text-foreground sm:text-lg">
            <span className="hidden sm:inline">发现你的下一站</span>
            <span className="sm:hidden">匹配</span>
            <span
              className={cn(
                "mx-1 inline-block font-semibold tabular-nums text-primary transition-opacity sm:ml-2 sm:mr-0",
                isPending && "opacity-60"
              )}
            >
              {loading ? "…" : total.toLocaleString("zh-CN")}
            </span>
            <span className="text-xs font-normal text-muted-foreground sm:ml-1">座小城</span>
          </h2>
          <span className="hidden text-xs text-muted-foreground md:inline">
            · 按 {activeSortLabel}{order === "desc" ? "由高到低" : "由低到高"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Select
            value={sort}
            onValueChange={(v) => onChangeSort(v, ASC_SORTS.has(v) ? "asc" : "desc")}
          >
            <SelectTrigger
              aria-label="排序指标"
              className="h-8 max-w-[132px] rounded-lg border-border/85 bg-card text-xs sm:max-w-none sm:text-sm [&_[data-slot=select-value]]:truncate"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="end" className="max-h-80">
              <SelectGroup>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleOrder}
            aria-label={order === "asc" ? "当前升序，点击切换为降序" : "当前降序，点击切换为升序"}
            className="h-8 gap-1 rounded-lg bg-card px-2 text-xs sm:gap-1.5 sm:px-2.5"
          >
            {order === "asc" ? (
              <>
                <ArrowUpNarrowWide className="size-3.5 text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">升序</span>
              </>
            ) : (
              <>
                <ArrowDownWideNarrow className="size-3.5 text-primary" aria-hidden="true" />
                <span className="hidden sm:inline">降序</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default FilterBar
