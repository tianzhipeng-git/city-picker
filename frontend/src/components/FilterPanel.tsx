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
import { Slider } from "@/components/ui/slider"
import { Separator } from "@/components/ui/separator"
import type { MetaInfo } from "@/lib/api"
import { RANGE_FILTERS, type RangeFilterDef } from "@/lib/metrics"
import { emptyFilters, type Filters } from "@/lib/filters"

const LABELS = { w_winter: "冬季温暖", w_summer: "夏季凉爽", w_comfort: "全年舒适", w_scale: "适中规模" }

const FILTER_GROUPS: { id: RangeFilterDef["group"]; title: string; defaultOpen?: boolean }[] = [
  { id: "climate", title: "气候、空气与海拔", defaultOpen: true },
  { id: "access", title: "高铁、机场与三甲医疗", defaultOpen: true },
  { id: "socio", title: "房价、人口与配套" },
  { id: "hazard", title: "灾害设防与更多气象" },
]

export default function FilterPanel({
  meta,
  filters,
  onChange,
}: {
  meta: MetaInfo | null
  filters: Filters
  onChange: (f: Filters) => void
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const weightSum = Object.values(filters.weights).reduce((a, b) => a + b, 0)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">你的理想生活</h2>
        <Button variant="ghost" size="sm" onClick={() => onChange(emptyFilters())}>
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
              <SelectTrigger id={key} className="w-full">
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
      </FieldGroup>

      <Separator />

      {FILTER_GROUPS.map((grp) => {
        const defs = RANGE_FILTERS.filter((d) => d.group === grp.id)
        const activeCount = defs.filter((d) => filters.ranges[d.metric] !== undefined).length
        return (
          <details key={grp.id} open={grp.defaultOpen}>
            <summary className="cursor-pointer font-semibold mb-4 flex items-center justify-between">
              <span>{grp.title}</span>
              {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
            </summary>
            <FieldGroup>{defs.map((def) => renderRange(def))}</FieldGroup>
          </details>
        )
      })}

      <Separator />

      <details>
        <summary className="cursor-pointer font-semibold mb-4">调整匹配偏好</summary>
        <FieldGroup>
          {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
            <Field key={k}>
              <FieldLabel htmlFor={k} className="justify-between">
                {LABELS[k]}
                <span>{Math.round((filters.weights[k] / weightSum) * 100)}%</span>
              </FieldLabel>
              <Slider
                id={k}
                aria-label={LABELS[k]}
                min={0}
                max={1}
                step={0.05}
                value={[filters.weights[k]]}
                onValueChange={([v]) => {
                  const weights = { ...filters.weights, [k]: v }
                  if (Object.values(weights).some((n) => n > 0)) set({ weights })
                }}
              />
            </Field>
          ))}
          <FieldDescription>
            权重自动归一；缺失维度不当作零分，其余维度重新分配权重。医疗与灾害不参与此分数。
          </FieldDescription>
        </FieldGroup>
      </details>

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
        <FieldLabel htmlFor={def.metric} className="justify-between">
          {def.label}
          <span>{value === undefined ? "不限" : `${value.toLocaleString("zh-CN")}${def.unit}`}</span>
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
