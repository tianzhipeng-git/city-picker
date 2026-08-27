import { useCallback, useEffect, useMemo, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import FilterPanel, { DEFAULT_WEIGHTS, type Filters } from "@/components/FilterPanel"
import CountyTable from "@/components/CountyTable"
import CountyDetail from "@/components/CountyDetail"
import MapView from "@/components/MapView"
import StatsView from "@/components/StatsView"
import { fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { RANGE_FILTERS, SORT_OPTIONS } from "@/lib/metrics"

const PAGE_SIZE = 50

export default function App() {
  const [meta, setMeta] = useState<MetaInfo | null>(null)
  const [filters, setFilters] = useState<Filters>({
    q: "", province: "", type: "", ranges: {}, weights: { ...DEFAULT_WEIGHTS },
  })
  const [sort, setSort] = useState("lying_index")
  const [order, setOrder] = useState<"asc" | "desc">("desc")
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<CountyItem[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [detailCode, setDetailCode] = useState<string | null>(null)
  // 标签页支持 URL hash 深链(#rank / #map / #stats)
  const [tab, setTab] = useState(() => {
    const h = window.location.hash.replace("#", "")
    return ["rank", "map", "stats"].includes(h) ? h : "rank"
  })
  const onTabChange = useCallback((v: string) => {
    setTab(v)
    window.history.replaceState(null, "", `#${v}`)
  }, [])

  useEffect(() => { fetchMeta().then(setMeta).catch(() => {}) }, [])

  // 查询参数组装
  const params = useMemo(() => {
    const p: Record<string, string | number> = {
      page, page_size: PAGE_SIZE, sort, order,
      ...filters.weights,
    }
    if (filters.q) p.q = filters.q
    if (filters.province) p.province = filters.province
    if (filters.type) p.type = filters.type
    for (const [metric, v] of Object.entries(filters.ranges)) {
      if (v === undefined) continue
      // 人口/人均GDP 筛选 UI 单位是万, 后端是元
      if (metric === "population" || metric === "gdp_pc_city") {
        p[`${metric}_min`] = v * 10000
      } else {
        // RANGE_FILTERS 中 bound 决定 min/max 参数名
        const def = RANGE_FILTERS.find((r) => r.metric === metric)?.bound === "max" ? "max" : "min"
        p[`${metric}_${def}`] = v
      }
    }
    return p
  }, [filters, page, sort, order])

  useEffect(() => {
    setLoading(true)
    const qs = new URLSearchParams(
      Object.entries(params).map(([k, v]) => [k, String(v)]),
    )
    fetch(`/api/counties?${qs}`)
      .then((r) => r.json())
      .then((d) => { setItems(d.items); setTotal(d.total) })
      .catch(() => { setItems([]); setTotal(0) })
      .finally(() => setLoading(false))
  }, [params])

  // 筛选变化时回到第一页
  const onFiltersChange = useCallback((f: Filters) => {
    setFilters(f)
    setPage(1)
  }, [])
  const onSortChange = useCallback((v: string) => {
    setSort(v)
    setOrder(v === "temp_jul" || v === "nearest_airport_km" ? "asc" : "desc")
    setPage(1)
  }, [])

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">养老躺平城市选择器</h1>
            <p className="text-sm text-muted-foreground">
              全国 {meta?.total?.toLocaleString() ?? "…"} 个县级单元 ·
              已评分 {meta?.scored?.toLocaleString() ?? "…"} 个 ·
              气候 观测站 2015–2024
            </p>
          </div>
          <Badge variant="secondary" className="hidden sm:inline-flex">
            数据已预跑入库 · 查询零外部依赖
          </Badge>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-5">
        <Tabs value={tab} onValueChange={onTabChange}>
          <TabsList>
            <TabsTrigger value="rank">筛选排行</TabsTrigger>
            <TabsTrigger value="map">地图总览</TabsTrigger>
            <TabsTrigger value="stats">数据分布</TabsTrigger>
          </TabsList>

          <TabsContent value="rank" className="mt-4">
            <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-5">
              <Card className="h-fit lg:sticky lg:top-4">
                <CardContent className="pt-5">
                  <FilterPanel meta={meta} filters={filters} onChange={onFiltersChange} />
                </CardContent>
              </Card>

              <div>
                <div className="flex flex-wrap items-center gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">排序</span>
                    <Select value={sort} onValueChange={onSortChange}>
                      <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {SORT_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Select value={order} onValueChange={(v) => setOrder(v as "asc" | "desc")}>
                    <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="desc">降序</SelectItem>
                      <SelectItem value="asc">升序</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <CountyTable
                  items={items} total={total} page={page} pageSize={PAGE_SIZE}
                  loading={loading} onPageChange={setPage}
                  onSelect={setDetailCode}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="map" className="mt-4">
            <MapView onSelect={setDetailCode} />
          </TabsContent>

          <TabsContent value="stats" className="mt-4">
            <StatsView />
          </TabsContent>
        </Tabs>
      </main>

      <CountyDetail code={detailCode} onClose={() => setDetailCode(null)} />

      <footer className="max-w-7xl mx-auto px-4 pb-6 text-xs text-muted-foreground">
        数据来源: 行政区划 modood(统计局口径) · 人口/面积/坐标 Wikidata ·
        气候 最近观测站 2015–2024 月值多年平均 · 人均GDP 属地级市口径(维基 2024) ·
        医院/连锁门店 OSM 开放口径(覆盖有限, 反映相对水平) · 火车站/机场/公园博物馆景区 Wikidata。
        躺平指数为气候舒适度与城市规模的加权评分, 仅供选城参考。
      </footer>
    </div>
  )
}
