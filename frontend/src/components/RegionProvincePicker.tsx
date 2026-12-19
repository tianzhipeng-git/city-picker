import { useMemo, useState } from "react"
import { Check, ChevronDown, MapPin, Minus, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  CHINA_REGIONS,
  formatProvinceSelectionTrigger,
  shortProvinceName,
  toggleRegionProvinces,
  toggleSingleProvince,
  type ChinaRegionDef,
} from "@/lib/filters"
import { cn } from "@/lib/utils"

function getRegionState(selectedSet: Set<string>, region: ChinaRegionDef) {
  let count = 0
  for (const p of region.provinces) {
    if (selectedSet.has(p)) count++
  }
  return {
    count,
    total: region.provinces.length,
    all: count === region.provinces.length,
    partial: count > 0 && count < region.provinces.length,
  }
}

export function RegionProvinceMatrix({
  selected,
  availableProvinces,
  onChange,
  compact = false,
  showClear = true,
}: {
  selected: string[]
  availableProvinces?: string[]
  onChange: (next: string[]) => void
  compact?: boolean
  showClear?: boolean
}) {
  const selectedSet = useMemo(() => new Set(selected), [selected])

  const extraProvinces = useMemo(() => {
    if (!availableProvinces?.length) return []
    const known = new Set(CHINA_REGIONS.flatMap((r) => r.provinces))
    return availableProvinces.filter((p) => !known.has(p))
  }, [availableProvinces])

  return (
    <div className="flex flex-col gap-3">
      {/* 快捷大区多选胶囊 */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">按地理大区快选（可多选）</span>
          {showClear && selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              清空 ({selected.length})
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CHINA_REGIONS.map((region) => {
            const st = getRegionState(selectedSet, region)
            return (
              <button
                key={region.id}
                type="button"
                aria-pressed={st.all}
                onClick={() => onChange(toggleRegionProvinces(selected, region))}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all",
                  st.all
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : st.partial
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border/85 bg-background/80 text-foreground hover:border-primary/45 hover:bg-secondary/60"
                )}
              >
                {st.all ? (
                  <Check className="size-3 stroke-[2.6]" aria-hidden="true" />
                ) : st.partial ? (
                  <Minus className="size-3 stroke-[2.6]" aria-hidden="true" />
                ) : null}
                <span>{region.label}</span>
                {st.partial && (
                  <span className="text-[10px] tabular-nums opacity-80">
                    {st.count}/{st.total}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* 按大区分组的省份矩阵 */}
      <div
        className={cn(
          "filter-drawer-scroll flex flex-col divide-y divide-border/60 rounded-xl border border-border/75 bg-background/45",
          compact ? "max-h-60 overflow-y-auto overscroll-contain" : "max-h-[360px] overflow-y-auto overscroll-contain"
        )}
      >
        {CHINA_REGIONS.map((region) => {
          const st = getRegionState(selectedSet, region)
          return (
            <div
              key={region.id}
              className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-start sm:gap-2.5"
            >
              <button
                type="button"
                onClick={() => onChange(toggleRegionProvinces(selected, region))}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 pt-0.5 text-left text-xs font-semibold transition-colors sm:w-[74px]",
                  st.all || st.partial ? "text-primary" : "text-foreground/85 hover:text-primary"
                )}
                title={st.all ? `取消全选${region.label}` : `全选${region.label} (${region.provinces.length}省)`}
              >
                <span
                  className={cn(
                    "flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                    st.all
                      ? "border-primary bg-primary text-primary-foreground"
                      : st.partial
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-input bg-card"
                  )}
                  aria-hidden="true"
                >
                  {st.all ? (
                    <Check className="size-2.5 stroke-[3]" />
                  ) : st.partial ? (
                    <Minus className="size-2.5 stroke-[3]" />
                  ) : null}
                </span>
                <span>{region.label}</span>
              </button>

              <div className="flex flex-1 flex-wrap gap-1.5">
                {region.provinces.map((prov) => {
                  const active = selectedSet.has(prov)
                  return (
                    <button
                      key={prov}
                      type="button"
                      aria-pressed={active}
                      title={prov}
                      onClick={() => onChange(toggleSingleProvince(selected, prov))}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition-all",
                        active
                          ? "border-primary/60 bg-primary/12 font-medium text-primary"
                          : "border-border/75 bg-card text-foreground/85 hover:border-primary/40 hover:bg-secondary/50 hover:text-foreground"
                      )}
                    >
                      {active && <Check className="size-2.5 shrink-0 stroke-[2.8]" aria-hidden="true" />}
                      <span>{shortProvinceName(prov)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}

        {extraProvinces.length > 0 && (
          <div className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-start sm:gap-2.5">
            <span className="shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground sm:w-[74px]">其他</span>
            <div className="flex flex-1 flex-wrap gap-1.5">
              {extraProvinces.map((prov) => {
                const active = selectedSet.has(prov)
                return (
                  <button
                    key={prov}
                    type="button"
                    aria-pressed={active}
                    title={prov}
                    onClick={() => onChange(toggleSingleProvince(selected, prov))}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs transition-all",
                      active
                        ? "border-primary/60 bg-primary/12 font-medium text-primary"
                        : "border-border/75 bg-card text-foreground/85 hover:border-primary/40 hover:bg-secondary/50"
                    )}
                  >
                    {active && <Check className="size-2.5 shrink-0 stroke-[2.8]" aria-hidden="true" />}
                    <span>{shortProvinceName(prov)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function RegionProvincePicker({
  selected,
  availableProvinces,
  onChange,
  className,
}: {
  selected: string[]
  availableProvinces?: string[]
  onChange: (next: string[]) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerText = formatProvinceSelectionTrigger(selected)
  const hasSelection = selected.length > 0

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="按区域或省份多选筛选"
          aria-expanded={open}
          className={cn(
            "inline-flex h-9 shrink-0 items-center justify-between gap-1 rounded-xl border border-border/80 bg-background/70 px-2.5 text-xs transition-all outline-none select-none hover:border-primary/40 hover:bg-secondary/45 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:gap-1.5 sm:px-3 sm:text-sm",
            hasSelection && "border-primary/55 bg-primary/[0.08] font-medium text-primary hover:bg-primary/[0.11]",
            className
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-1 sm:gap-1.5">
            <MapPin
              className={cn("size-3.5 shrink-0", hasSelection ? "text-primary" : "text-muted-foreground")}
              aria-hidden="true"
            />
            <span className="max-w-[78px] truncate sm:max-w-[140px]">
              {hasSelection ? triggerText : (
                <>
                  <span className="sm:hidden">区域</span>
                  <span className="hidden sm:inline">{triggerText}</span>
                </>
              )}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[468px] max-w-[calc(100vw-2rem)] p-0">
        <div className="flex items-center justify-between border-b border-border/75 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-foreground">区域与省份筛选</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium tabular-nums text-secondary-foreground">
              {hasSelection ? `已选 ${selected.length} 省` : "全国范围"}
            </span>
          </div>
          {hasSelection && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange([])}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              恢复全国
            </Button>
          )}
        </div>

        <div className="p-4">
          <RegionProvinceMatrix
            selected={selected}
            availableProvinces={availableProvinces}
            onChange={onChange}
            showClear={false}
          />
        </div>

        <div className="flex items-center justify-between border-t border-border/75 bg-muted/35 px-4 py-2.5">
          <span className="text-[11px] text-muted-foreground">
            支持跨大区自由组合多选，结果实时刷新
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => setOpen(false)}
            className="h-7 rounded-lg px-3.5 text-xs"
          >
            完成
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export default RegionProvincePicker
