import { Fragment, type ReactNode } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import type { ClusterSummary, CountyItem } from "@/lib/api"
import { clusterColor, fmtMetric, METRICS, scoreColor } from "@/lib/metrics"

type RowDef =
  | { type: "metric"; key: keyof CountyItem; colorScore?: boolean }
  | { type: "custom"; label: string; unit?: string; render: (it: CountyItem, clusters?: ClusterSummary[]) => ReactNode }

const distRow = (label: string, kmKey: keyof CountyItem, nameKey: keyof CountyItem): RowDef => ({
  type: "custom",
  label,
  unit: "km",
  render: (it) => {
    const km = it[kmKey] as number | null
    const name = it[nameKey] as string | null
    return km == null ? "—" : `${km.toFixed(1)}${name ? ` (${name})` : ""}`
  },
})

const GROUPS: { title: string; rows: RowDef[] }[] = [
  {
    title: "六维正交评分、生活原型与亮点画像",
    rows: [
      { type: "metric", key: "weighted_index", colorScore: true },
      { type: "metric", key: "lying_index", colorScore: true },
      {
        type: "custom",
        label: "县域生活方式原型",
        render: (it, clusters) =>
          it.cluster_name ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: clusterColor(it.cluster_id, clusters) }} />
              {it.cluster_name}
            </span>
          ) : "—",
      },
      { type: "custom", label: "帕累托高性价比前沿", render: (it) => (it.is_pareto === 1 ? "★ 帕累托前沿" : "—") },
      {
        type: "custom",
        label: "客观微气候与亮点",
        render: (it) => (Array.isArray(it.insight_tags) && it.insight_tags.length ? it.insight_tags.join(" · ") : "—"),
      },
      {
        type: "custom",
        label: "综合居住成本分档",
        render: (it) => (it.cost_tier ? `${it.cost_tier}（${it.cost_is_imputed ? "区域推算" : "县域实测"}）` : "—"),
      },
      { type: "metric", key: "score_climate", colorScore: true },
      { type: "metric", key: "score_climate_winter", colorScore: true },
      { type: "metric", key: "score_climate_summer", colorScore: true },
      { type: "metric", key: "score_medical", colorScore: true },
      { type: "metric", key: "score_transport", colorScore: true },
      { type: "metric", key: "score_cost", colorScore: true },
      { type: "metric", key: "score_livability", colorScore: true },
      { type: "metric", key: "score_safety", colorScore: true },
    ],
  },
  {
    title: "气候体感与空气质量",
    rows: [
      { type: "metric", key: "temp_jan" },
      { type: "metric", key: "temp_jul" },
      { type: "metric", key: "comfort_days" },
      { type: "metric", key: "pm25_chap" },
      { type: "metric", key: "aqi_good_days" },
      { type: "metric", key: "humidity_annual" },
      { type: "metric", key: "muggy_days" },
      { type: "metric", key: "damp_cold_days" },
      { type: "custom", label: "气候口径", render: (it) => it.climate_source || "气象站/再分析" },
    ],
  },
  {
    title: "地形与海拔",
    rows: [
      { type: "metric", key: "elevation_m" },
      { type: "metric", key: "relief_5km_m" },
      { type: "custom", label: "坐标空间口径", render: (it) => it.coord_scope || "—" },
    ],
  },
  {
    title: "居住成本与人口经济（区分县域 vs 地市口径）",
    rows: [
      { type: "metric", key: "housing_price_county" },
      { type: "metric", key: "new_housing_price_county" },
      { type: "metric", key: "housing_price_city" },
      { type: "metric", key: "pop_census7" },
      { type: "metric", key: "aging_rate_65_county" },
      { type: "metric", key: "urban_rate_county" },
      { type: "metric", key: "gdp_county" },
      { type: "metric", key: "gdp_pc_county" },
      { type: "metric", key: "gdp_pc_city" },
      { type: "metric", key: "disp_income_urban_county" },
      { type: "metric", key: "hospital_beds_county" },
      { type: "metric", key: "chain_stores" },
    ],
  },
  {
    title: "交通与三甲医疗可达性",
    rows: [
      distRow("最近高铁/动车站", "hsr_distance_km", "nearest_hsr_name"),
      distRow("最近客运火车站", "rail_distance_km", "nearest_rail_name"),
      distRow("最近航班机场", "airport_distance_km", "airport_name"),
      { type: "custom", label: "本县三甲医院数", unit: "家", render: (it) => (it.tertiary_hospitals === null ? "待核验" : String(it.tertiary_hospitals)) },
      distRow("最近三甲医院", "tertiary_hospital_km", "nearest_tertiary_hospital"),
    ],
  },
  {
    title: "灾害设防与文旅风物",
    rows: [
      {
        type: "custom",
        label: "抗震设防烈度 / PGA",
        render: (it) => (it.seismic_intensity == null ? "—" : `${it.seismic_intensity}度${it.seismic_pga != null ? ` (${it.seismic_pga.toFixed(2)}g)` : ""}`),
      },
      { type: "metric", key: "typhoon_count_50y" },
      { type: "metric", key: "eq_count_50y" },
      { type: "metric", key: "scenic_4a_plus" },
      { type: "metric", key: "scenic_a_count" },
      { type: "metric", key: "heritage_count" },
      { type: "metric", key: "gi_products" },
      { type: "metric", key: "traditional_villages" },
    ],
  },
]

export default function CompareView({
  items,
  open,
  clusters,
  onSelect,
  onClose,
  onRemove,
}: {
  items: CountyItem[]
  open: boolean
  clusters?: ClusterSummary[]
  onSelect?: (code: string) => void
  onClose: () => void
  onRemove: (it: CountyItem) => void
}) {
  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-4xl overflow-y-auto p-6">
        <SheetHeader>
          <SheetTitle>把理想生活，放在一起比较</SheetTitle>
          <SheetDescription>
            最多4个县域。顶部展示当前六维偏好分、生活原型、帕累托前沿与成本分档；县域原生与属地级市口径严格分列。
          </SheetDescription>
        </SheetHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-44">比较维度</TableHead>
              {items.map((it) => (
                <TableHead key={it.code}>
                  <div className="py-3 flex flex-col gap-1.5">
                    {onSelect ? (
                      <button
                        type="button"
                        className="text-left font-bold hover:text-primary underline-offset-4 hover:underline"
                        onClick={() => { onClose(); onSelect(it.code) }}
                      >
                        {it.name}
                      </button>
                    ) : (
                      <strong>{it.name}</strong>
                    )}
                    <span className="text-xs text-muted-foreground">{it.province_name} · {it.city_name}</span>
                    <Button size="sm" variant="ghost" className="w-fit px-2" onClick={() => onRemove(it)}>移除</Button>
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {GROUPS.map((grp) => (
              <Fragment key={grp.title}>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableCell colSpan={items.length + 1} className="font-semibold text-xs py-2">{grp.title}</TableCell>
                </TableRow>
                {grp.rows.map((row) => {
                  if (row.type === "custom") {
                    return (
                      <TableRow key={row.label}>
                        <TableCell>
                          {row.label}
                          {row.unit && <span className="text-muted-foreground text-xs"> {row.unit}</span>}
                        </TableCell>
                        {items.map((it) => (
                          <TableCell key={it.code} className="tabular-nums text-xs sm:text-sm">
                            {row.render(it, clusters)}
                          </TableCell>
                        ))}
                      </TableRow>
                    )
                  }
                  const m = METRICS[row.key as string]
                  return (
                    <TableRow key={row.key as string}>
                      <TableCell>
                        {m?.label || String(row.key)}
                        {m?.unit && <span className="text-muted-foreground text-xs"> {m.unit}</span>}
                      </TableCell>
                      {items.map((it) => {
                        const raw = it[row.key] as number | null | undefined
                        return (
                          <TableCell
                            key={it.code}
                            className="tabular-nums font-medium"
                            style={row.colorScore ? { color: scoreColor(raw) } : undefined}
                          >
                            {fmtMetric(row.key as string, raw)}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  )
                })}
              </Fragment>
            ))}
          </TableBody>
        </Table>
        <p className="text-xs text-muted-foreground leading-5 mt-3">
          注：高铁/火车站、机场与三甲医院距离均为球面直线距离；台风与地震为50年历史记录而非风险预测；点击表头县名可打开完整详情与平替推荐。
        </p>
      </SheetContent>
    </Sheet>
  )
}
