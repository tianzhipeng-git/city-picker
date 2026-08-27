import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Separator } from "@/components/ui/separator"
import type { MetaInfo } from "@/lib/api"
import { RANGE_FILTERS } from "@/lib/metrics"

export interface Filters {
  q: string
  province: string
  type: string
  ranges: Record<string, number | undefined>
  weights: { w_winter: number; w_summer: number; w_comfort: number; w_scale: number }
}

export const DEFAULT_WEIGHTS = { w_winter: 0.3, w_summer: 0.3, w_comfort: 0.25, w_scale: 0.15 }

const WEIGHT_LABELS: Record<string, string> = {
  w_winter: "冬季温暖",
  w_summer: "夏季凉爽",
  w_comfort: "全年舒适",
  w_scale: "城市规模",
}

export default function FilterPanel({
  meta, filters, onChange,
}: {
  meta: MetaInfo | null
  filters: Filters
  onChange: (f: Filters) => void
}) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const [qDraft, setQDraft] = useState(filters.q)

  // 搜索防抖; 重置时同步清空输入框
  useEffect(() => {
    const t = setTimeout(() => {
      if (qDraft !== filters.q) set({ q: qDraft })
    }, 350)
    return () => clearTimeout(t)
  }, [qDraft]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setQDraft(filters.q) }, [filters.q])

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Label className="text-xs text-muted-foreground">搜索县/市/区名称</Label>
          <Input
            className="mt-1"
            placeholder="如: 大理、腾冲…"
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">省份</Label>
          <Select
            value={filters.province || "all"}
            onValueChange={(v) => set({ province: v === "all" ? "" : v })}
          >
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部省份</SelectItem>
              {meta?.provinces.map((p) => (
                <SelectItem key={p} value={p}>{p}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">类型</Label>
          <Select
            value={filters.type || "all"}
            onValueChange={(v) => set({ type: v === "all" ? "" : v })}
          >
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部类型</SelectItem>
              {meta?.types.map((t) => (
                <SelectItem key={t} value={t}>{t}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="text-sm font-medium">硬性条件筛选</div>
        {RANGE_FILTERS.map((def) => {
          const val = filters.ranges[def.metric]
          const isDefault = val === undefined
          const display = isDefault
            ? (def.bound === "max" ? def.max : def.min)
            : val!
          return (
            <div key={def.metric}>
              <div className="flex justify-between text-xs mb-1">
                <span className={isDefault ? "text-muted-foreground" : "font-medium"}>
                  {def.label}
                </span>
                <span className={isDefault ? "text-muted-foreground" : "font-medium"}>
                  {isDefault ? "不限" : `${display}${def.unit}`}
                </span>
              </div>
              <Slider
                min={def.min} max={def.max} step={def.step}
                value={[display]}
                onValueChange={([v]) => {
                  const ranges = { ...filters.ranges }
                  // 拉到端点视为取消该条件
                  if ((def.bound === "min" && v === def.min) ||
                      (def.bound === "max" && v === def.max)) {
                    delete ranges[def.metric]
                  } else {
                    ranges[def.metric] = v
                  }
                  set({ ranges })
                }}
              />
              {def.hint && <p className="text-[11px] text-muted-foreground mt-0.5">{def.hint}</p>}
            </div>
          )
        })}
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="text-sm font-medium">躺平指数权重</div>
        {(Object.keys(WEIGHT_LABELS) as (keyof typeof filters.weights)[]).map((k) => (
          <div key={k}>
            <div className="flex justify-between text-xs mb-1">
              <span>{WEIGHT_LABELS[k]}</span>
              <span className="text-muted-foreground">{Math.round(filters.weights[k] * 100)}%</span>
            </div>
            <Slider
              min={0} max={1} step={0.05}
              value={[filters.weights[k]]}
              onValueChange={([v]) =>
                set({ weights: { ...filters.weights, [k]: v } })}
            />
          </div>
        ))}
      </div>

      <Button
        variant="outline" className="w-full"
        onClick={() => onChange({
          q: "", province: "", type: "", ranges: {}, weights: { ...DEFAULT_WEIGHTS },
        })}
      >
        重置全部筛选
      </Button>
    </div>
  )
}
