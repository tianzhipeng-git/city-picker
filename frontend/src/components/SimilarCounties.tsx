import { ArrowUpRight, Compass, Coins } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { SimilarCountyItem } from "@/lib/api"
import { fmtMetric, scoreColor } from "@/lib/metrics"

function SimilarList({
  items,
  emptyText,
  onSelect,
}: {
  items: SimilarCountyItem[]
  emptyText: string
  onSelect: (code: string) => void
}) {
  if (!items.length) {
    return <p className="text-xs text-muted-foreground rounded-lg border border-dashed p-3">{emptyText}</p>
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      {items.map((it, idx) => {
        const priceLabel =
          it.housing_price_county != null
            ? `${fmtMetric("housing_price_county", it.housing_price_county)} 元/㎡${it.cost_tier ? ` · ${it.cost_tier}` : ""}`
            : `${it.cost_tier || "—"}（推算分档）`
        return (
          <button
            key={it.code}
            type="button"
            onClick={() => onSelect(it.code)}
            className="group w-full text-left rounded-xl border bg-card hover:border-primary/50 hover:bg-secondary/35 transition-colors p-3 flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">#{idx + 1}</span>
                <strong className="text-sm font-semibold group-hover:text-primary inline-flex items-center gap-1 truncate">
                  {it.name}
                  <ArrowUpRight size={14} className="shrink-0 opacity-65 group-hover:opacity-100" />
                </strong>
                <span className="text-xs text-muted-foreground truncate">
                  {it.province_name} · {it.city_name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge variant="secondary" className="text-[11px] tabular-nums">
                  相似 {it.similarity.toFixed(1)}%
                </Badge>
                <span
                  className="text-xs font-semibold tabular-nums"
                  style={{ color: scoreColor(it.lying_index) }}
                >
                  {fmtMetric("lying_index", it.lying_index)}分
                </span>
              </div>
            </div>

            <p className="text-xs text-foreground/85 leading-4">{it.reason}</p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span>居住成本：{priceLabel}</span>
              <span>海拔 {fmtMetric("elevation_m", it.elevation_m)}m</span>
              {it.hsr_distance_km != null && <span>高铁 {fmtMetric("hsr_distance_km", it.hsr_distance_km)}km</span>}
              {it.tertiary_hospital_km != null && (
                <span>三甲 {fmtMetric("tertiary_hospital_km", it.tertiary_hospital_km)}km</span>
              )}
            </div>
          </button>
        )
      })}
    </div>
  )
}

export default function SimilarCounties({
  climate,
  alt,
  layout = "tabs",
  onSelect,
}: {
  climate: SimilarCountyItem[]
  alt: SimilarCountyItem[]
  layout?: "tabs" | "split"
  onSelect: (code: string) => void
}) {
  const altEmpty =
    "该县本身已属低成本区间（<5000 元/㎡），或暂无同时满足气候高相似、医疗交通达标且成本显著更低的异地平替县。"
  const climateEmpty = "该县缺少完整月度气候序列，暂无法计算气候相似推荐。"

  if (layout === "split") {
    return (
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border bg-card p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
              <Coins size={15} className="text-primary" />
              高性价比平替 Top 5
            </h3>
            <span className="text-xs text-muted-foreground">点击直接切换城市</span>
          </div>
          <p className="text-xs text-muted-foreground -mt-1">
            筛选异地气候体感相近、三甲医疗与高铁达标，且居住成本显著更低的候选县域。
          </p>
          <SimilarList items={alt} emptyText={altEmpty} onSelect={onSelect} />
        </div>

        <div className="rounded-xl border bg-card p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
              <Compass size={15} className="text-primary" />
              气候体感最相似 Top 5
            </h3>
            <span className="text-xs text-muted-foreground">17维马氏距离匹配</span>
          </div>
          <p className="text-xs text-muted-foreground -mt-1">
            基于12个月均温、年降水、湿度、桑拿天、海拔与PM2.5匹配（已排除同城辖区）。
          </p>
          <SimilarList items={climate} emptyText={climateEmpty} onSelect={onSelect} />
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-xl border bg-card p-4 flex flex-col gap-3">
      <Tabs defaultValue={alt.length > 0 ? "alt" : "climate"}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <TabsList>
            <TabsTrigger value="alt" className="gap-1.5 text-xs">
              <Coins size={13} />
              高性价比平替 ({alt.length})
            </TabsTrigger>
            <TabsTrigger value="climate" className="gap-1.5 text-xs">
              <Compass size={13} />
              气候相似推荐 ({climate.length})
            </TabsTrigger>
          </TabsList>
          <span className="text-xs text-muted-foreground">点击卡片直接切换查看</span>
        </div>

        <TabsContent value="alt" className="mt-2.5 flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            筛选异地气候体感相近、三甲医疗与高铁达标，且居住成本显著更低的候选县域。
          </p>
          <SimilarList items={alt} emptyText={altEmpty} onSelect={onSelect} />
        </TabsContent>

        <TabsContent value="climate" className="mt-2.5 flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            基于12个月均温、年降水、湿度、桑拿天、海拔与PM2.5构建17维正则化马氏距离匹配（排除同城辖区）。
          </p>
          <SimilarList items={climate} emptyText={climateEmpty} onSelect={onSelect} />
        </TabsContent>
      </Tabs>
    </section>
  )
}
