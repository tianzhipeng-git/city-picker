import { Fragment } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import type { CountyItem } from "@/lib/api"
import { fmtMetric, METRICS } from "@/lib/metrics"

type RowDef =
  | { type: "metric"; key: keyof CountyItem }
  | { type: "custom"; label: string; unit?: string; render: (it: CountyItem) => string }

const GROUPS: { title: string; rows: RowDef[] }[] = [
  {
    title: "综合匹配与气候体感",
    rows: [
      { type: "metric", key: "weighted_index" },
      { type: "metric", key: "temp_jan" },
      { type: "metric", key: "temp_jul" },
      { type: "metric", key: "comfort_days" },
      { type: "metric", key: "pm25_chap" },
      { type: "metric", key: "aqi_good_days" },
      { type: "metric", key: "humidity_annual" },
      { type: "metric", key: "muggy_days" },
      { type: "metric", key: "damp_cold_days" },
      {
        type: "custom",
        label: "气候口径",
        render: (it) => it.climate_source || "气象站/再分析",
      },
    ],
  },
  {
    title: "地形与海拔",
    rows: [
      { type: "metric", key: "elevation_m" },
      { type: "metric", key: "relief_5km_m" },
      {
        type: "custom",
        label: "坐标空间口径",
        render: (it) => it.coord_scope || "—",
      },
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
      { type: "metric", key: "aging_rate_65_city" },
      { type: "metric", key: "urban_rate_county" },
      { type: "metric", key: "urban_rate_city" },
      { type: "metric", key: "gdp_county" },
      { type: "metric", key: "gdp_pc_county" },
      { type: "metric", key: "gdp_pc_city" },
      { type: "metric", key: "disp_income_urban_county" },
      { type: "metric", key: "hospital_beds_county" },
      { type: "metric", key: "ntl_dn_city" },
      { type: "metric", key: "chain_stores" },
    ],
  },
  {
    title: "交通与三甲医疗可达性",
    rows: [
      {
        type: "custom",
        label: "最近高铁/动车站",
        unit: "km",
        render: (it) =>
          it.hsr_distance_km == null
            ? "—"
            : `${it.hsr_distance_km.toFixed(1)}${it.nearest_hsr_name ? ` (${it.nearest_hsr_name})` : ""}`,
      },
      {
        type: "custom",
        label: "最近客运火车站",
        unit: "km",
        render: (it) =>
          it.rail_distance_km == null
            ? "—"
            : `${it.rail_distance_km.toFixed(1)}${it.nearest_rail_name ? ` (${it.nearest_rail_name})` : ""}`,
      },
      {
        type: "custom",
        label: "最近航班机场",
        unit: "km",
        render: (it) =>
          it.airport_distance_km == null
            ? "—"
            : `${it.airport_distance_km.toFixed(1)}${it.airport_name ? ` (${it.airport_name})` : ""}`,
      },
      {
        type: "custom",
        label: "本县三甲医院数",
        unit: "家",
        render: (it) => (it.tertiary_hospitals === null ? "待核验" : String(it.tertiary_hospitals)),
      },
      {
        type: "custom",
        label: "最近三甲医院",
        unit: "km",
        render: (it) =>
          it.tertiary_hospital_km == null
            ? "—"
            : `${it.tertiary_hospital_km.toFixed(1)}${it.nearest_tertiary_hospital ? ` (${it.nearest_tertiary_hospital})` : ""}`,
      },
      { type: "metric", key: "hospitals" },
    ],
  },
  {
    title: "灾害安全与工程设防",
    rows: [
      {
        type: "custom",
        label: "抗震设防烈度 / PGA",
        render: (it) =>
          it.seismic_intensity == null
            ? "—"
            : `${it.seismic_intensity}度${it.seismic_pga != null ? ` (${it.seismic_pga.toFixed(2)}g)` : ""}`,
      },
      { type: "metric", key: "typhoon_count_50y" },
      { type: "metric", key: "typhoon_max_wind_ms" },
      { type: "metric", key: "eq_count_50y" },
      { type: "metric", key: "heatwave_days" },
      { type: "metric", key: "heavy_rain_days" },
    ],
  },
  {
    title: "文旅景观与地方风物",
    rows: [
      { type: "metric", key: "scenic_5a" },
      { type: "metric", key: "scenic_4a_plus" },
      { type: "metric", key: "scenic_a_count" },
      { type: "metric", key: "heritage_count" },
      { type: "metric", key: "food_heritage_count" },
      { type: "metric", key: "gi_products" },
      { type: "metric", key: "traditional_villages" },
    ],
  },
]

export default function CompareView({
  items,
  open,
  onClose,
  onRemove,
}: {
  items: CountyItem[]
  open: boolean
  onClose: () => void
  onRemove: (it: CountyItem) => void
}) {
  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-4xl overflow-y-auto p-6">
        <SheetHeader>
          <SheetTitle>把理想生活，放在一起比较</SheetTitle>
          <SheetDescription>
            最多4个县域。分数使用当前偏好；“—”为缺失，县域原生与属地级市口径严格分列展示。
          </SheetDescription>
        </SheetHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-40">比较维度</TableHead>
              {items.map((it) => (
                <TableHead key={it.code}>
                  <div className="py-3 flex flex-col gap-1.5">
                    <strong>{it.name}</strong>
                    <span className="text-xs text-muted-foreground">
                      {it.province_name} · {it.city_name}
                    </span>
                    <Button size="sm" variant="ghost" className="w-fit px-2" onClick={() => onRemove(it)}>
                      移除
                    </Button>
                  </div>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {GROUPS.map((grp) => (
              <Fragment key={grp.title}>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableCell colSpan={items.length + 1} className="font-semibold text-xs py-2">
                    {grp.title}
                  </TableCell>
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
                          <TableCell key={it.code} className="tabular-nums">
                            {row.render(it)}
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
                      {items.map((it) => (
                        <TableCell key={it.code} className="tabular-nums">
                          {fmtMetric(row.key as string, it[row.key] as number | null | undefined)}
                        </TableCell>
                      ))}
                    </TableRow>
                  )
                })}
              </Fragment>
            ))}
          </TableBody>
        </Table>
        <p className="text-xs text-muted-foreground leading-5 mt-3">
          注：高铁/火车站、机场与三甲医院距离均为球面直线距离；台风与地震为50年历史记录而非风险预测；OSM收录数不代表真实设施总量。点击县域名称可查阅逐条官方依据与统计期。
        </p>
      </SheetContent>
    </Sheet>
  )
}
