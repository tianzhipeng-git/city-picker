import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Slider } from "@/components/ui/slider"
import { Separator } from "@/components/ui/separator"
import type { MetaInfo } from "@/lib/api"
import { RANGE_FILTERS, SIX_DIMENSIONS, type RangeFilterDef } from "@/lib/metrics"
import { CLIMATE_MODES, detectPersona, emptyFilters, type ClimateMode, type Filters } from "@/lib/filters"

const FILTER_GROUPS: { id: RangeFilterDef["group"]; title: string; defaultOpen?: boolean }[] = [
  { id: "climate", title: "气候、空气与海拔", defaultOpen: true },
  { id: "access", title: "高铁、机场与三甲医疗", defaultOpen: true },
  { id: "socio", title: "房价、人口与配套" },
  { id: "hazard", title: "灾害设防与更多气象" },
]

export function FilterPanel({
  meta,
  filters,
  onChange,
}: {
  meta: MetaInfo | null
  filters: Filters
  onChange: (f: Filters) => void
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const weightSum = Object.values(filters.weights).reduce((a, b) => a + b, 0) || 1

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">你的理想生活</h2>
        <Button
          variant="ghost"
          size="sm"
          aria-label="重置全部筛选与偏好权重"
          onClick={() => onChange(emptyFilters())}
        >
          重置
        </Button>
      </div>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="search">目的地</FieldLabel>
          <Input
            id="search"
            placeholder="搜县市、省份或区划代码"
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
          />
        </Field>
        {(["province", "type"] as const).map((key) => (
          <Field key={key}>
            <FieldLabel htmlFor={key}>{key === "province" ? "省份" : "县域类型"}</FieldLabel>
            <Select value={filters[key] || "all"} onValueChange={(v) => set({ [key]: v === "all" ? "" : v })}>
              <SelectTrigger id={key} className="w-full min-w-0 [&_[data-slot=select-value]]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">{key === "province" ? "全国范围" : "全部类型"}</SelectItem>
                  {(key === "province" ? meta?.provinces : meta?.types)?.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        ))}

        <Field>
          <FieldLabel htmlFor="cluster-select">县域生活方式原型</FieldLabel>
          <Select
            value={filters.cluster_id === null ? "all" : String(filters.cluster_id)}
            onValueChange={(v) => set({ cluster_id: v === "all" ? null : Number(v) })}
          >
            <SelectTrigger id="cluster-select" className="w-full min-w-0 [&_[data-slot=select-value]]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">全部生活原型（7类）</SelectItem>
                {meta?.clusters?.map((c) => (
                  <SelectItem key={c.cluster_id} value={String(c.cluster_id)}>
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="size-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{c.cluster_name}</span>
                      <span className="text-xs text-muted-foreground shrink-0">({c.county_count})</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <button
          type="button"
          aria-pressed={filters.pareto_only}
          onClick={() => set({ pareto_only: !filters.pareto_only })}
          className={`w-full rounded-xl border p-3 text-left transition-colors ${
            filters.pareto_only
              ? "border-primary bg-secondary/70"
              : "border-border bg-muted/30 hover:bg-muted/60"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium min-w-0">
              <Sparkles size={14} className="text-primary shrink-0" aria-hidden="true" />
              <span className="truncate">仅看帕累托前沿县</span>
            </span>
            <Badge variant={filters.pareto_only ? "default" : "secondary"} className="shrink-0">
              {meta?.pareto_count != null ? `${meta.pareto_count} 县` : "前沿"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1 leading-4">
            筛选六维评分无明显短板、不被任何其他县全面碾压的高性价比目的地
          </p>
        </button>
      </FieldGroup>

      <Separator />

      <details open>
        <summary className="cursor-pointer font-semibold mb-3 flex items-center justify-between gap-2">
          <span>六维偏好与季节口径</span>
          {filters.persona === "custom" && <Badge variant="outline">自定义</Badge>}
        </summary>
        <FieldGroup>
          <Field>
            <FieldLabel id="climate-mode-label">气候体感子模式</FieldLabel>
            <ToggleGroup
              type="single"
              aria-labelledby="climate-mode-label"
              value={filters.climate_mode}
              onValueChange={(v) => {
                if (!v) return
                const nextMode = v as ClimateMode
                set({ climate_mode: nextMode, persona: detectPersona(filters.weights, nextMode) })
              }}
              className="grid grid-cols-3 gap-1 w-full"
            >
              {CLIMATE_MODES.map((m) => (
                <ToggleGroupItem
                  key={m.value}
                  value={m.value}
                  className="text-[11px] sm:text-xs px-1 h-8 border min-w-0 truncate"
                >
                  {m.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>

          {SIX_DIMENSIONS.map((d) => {
            const k = d.weightKey
            return (
              <Field key={k}>
                <FieldLabel htmlFor={k} className="justify-between gap-2">
                  <span className="truncate">{d.label}</span>
                  <span className="tabular-nums shrink-0">{Math.round((filters.weights[k] / weightSum) * 100)}%</span>
                </FieldLabel>
                <Slider
                  id={k}
                  aria-label={d.label}
                  min={0}
                  max={1}
                  step={0.02}
                  value={[filters.weights[k]]}
                  onValueChange={([v]) => {
                    const weights = { ...filters.weights, [k]: v }
                    if (Object.values(weights).some((n) => n > 0)) {
                      set({ weights, persona: detectPersona(weights, filters.climate_mode) })
                    }
                  }}
                />
              </Field>
            )
          })}
          <FieldDescription>
            权重自动归一化；手动微调滑块将自动切为“自定义偏好”，缺失维度重分配其余权重。
          </FieldDescription>
        </FieldGroup>
      </details>

      <Separator />

      {FILTER_GROUPS.map((grp) => {
        const defs = RANGE_FILTERS.filter((d) => d.group === grp.id)
        const activeCount = defs.filter((d) => filters.ranges[d.metric] !== undefined).length
        return (
          <details key={grp.id} open={grp.defaultOpen}>
            <summary className="cursor-pointer font-semibold mb-4 flex items-center justify-between gap-2">
              <span>{grp.title}</span>
              {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
            </summary>
            <FieldGroup>{defs.map((def) => renderRange(def))}</FieldGroup>
          </details>
        )
      })}

      <p className="text-xs leading-5 text-muted-foreground">
        设置硬性条件后，该指标缺失的县域会被排除。距离指标均为球面直线距离。
      </p>
    </div>
  )

  function renderRange(def: RangeFilterDef) {
    const value = filters.ranges[def.metric]
    const fallback = def.bound === "max" ? def.max : def.min
    return (
      <Field key={def.metric}>
        <FieldLabel htmlFor={def.metric} className="justify-between gap-2">
          <span className="truncate">{def.label}</span>
          <span className="tabular-nums shrink-0">
            {value === undefined ? "不限" : `${value.toLocaleString("zh-CN")}${def.unit}`}
          </span>
        </FieldLabel>
        <Slider
          id={def.metric}
          aria-label={def.label}
          min={def.min}
          max={def.max}
          step={def.step}
          value={[value ?? fallback]}
          onValueChange={([v]) => {
            const ranges = { ...filters.ranges }
            if (v === fallback) delete ranges[def.metric]
            else ranges[def.metric] = v
            set({ ranges })
          }}
        />
        {def.hint && <FieldDescription>{def.hint}</FieldDescription>}
      </Field>
    )
  }
}

export default FilterPanel
