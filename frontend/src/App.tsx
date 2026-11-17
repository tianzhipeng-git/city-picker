import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { Compass, SlidersHorizontal, ArrowRight, X, Share2 } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import FilterPanel from "@/components/FilterPanel"
import { emptyFilters, type Filters } from "@/lib/filters"
import CountyCards from "@/components/CountyCards"
const CountyDetail = lazy(() => import("@/components/CountyDetail"))
import CompareView from "@/components/CompareView"
import { fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { SORT_OPTIONS } from "@/lib/metrics"
import { readPreferences, queryParams, matchScore } from "@/lib/preferences"
const MapView = lazy(() => import("@/components/MapView"))
const StatsView = lazy(() => import("@/components/StatsView"))
const SourcesView = lazy(() => import("@/components/SourcesView"))
import { useCountySearch } from "@/hooks/useCountySearch"
const PAGE_SIZE = 12
const PRESETS = [
  {
    id: "balanced",
    label: "四季均衡",
    note: "温暖与凉爽，刚刚好",
    weights: { w_winter: 0.3, w_summer: 0.3, w_comfort: 0.25, w_scale: 0.15 },
  },
  {
    id: "winter",
    label: "向暖而居",
    note: "把冬天过得温暖一点",
    weights: { w_winter: 0.65, w_summer: 0.1, w_comfort: 0.15, w_scale: 0.1 },
  },
  {
    id: "summer",
    label: "寻找清凉",
    note: "留住山间的夏日微风",
    weights: { w_winter: 0.1, w_summer: 0.65, w_comfort: 0.15, w_scale: 0.1 },
  },
  {
    id: "comfort",
    label: "慢享日常",
    note: "更多舒适的平凡日子",
    weights: { w_winter: 0.15, w_summer: 0.15, w_comfort: 0.5, w_scale: 0.2 },
  },
]
export default function App() {
  const [meta, setMeta] = useState<MetaInfo | null>(null)
  const [filters, setFilters] = useState<Filters>(readPreferences)
  const [sort, setSort] = useState("lying_index")
  const [order, setOrder] = useState<"asc" | "desc">("desc")
  const [page, setPage] = useState(1)
  const [notice, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [detailCode, setDetailCode] = useState<string | null>(null)
  const [compare, setCompare] = useState<CountyItem[]>([])
  const [compareOpen, setCompareOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState(() =>
    ["rank", "map", "stats", "sources"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "rank",
  )
  useEffect(() => {
    fetchMeta()
      .then(setMeta)
      .catch((e) => setError(String(e)))
  }, [retry])
  const params = useMemo(
    () => ({ ...queryParams(filters), page, page_size: PAGE_SIZE, sort, order }),
    [filters, page, sort, order],
  )
  const { items, total, loading, error: searchError } = useCountySearch(params, retry)
  const error = searchError || notice
  useEffect(() => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({
      ...filters.weights,
      ...filters.ranges,
      q: filters.q,
      province: filters.province,
      type: filters.type,
    }))
      if (v !== undefined && v !== "") p.set(k, String(v))
    history.replaceState(null, "", `?${p}#${tab}`)
  }, [filters, tab])
  const changeFilters = (next: Filters) => {
    setFilters(next)
    setPage(1)
  }
  const toggleCompare = (item: CountyItem) =>
    setCompare((prev) =>
      prev.some((v) => v.code === item.code)
        ? prev.filter((v) => v.code !== item.code)
        : prev.length < 4
          ? [...prev, item]
          : prev,
    )
  const compared = compare.map((it) => ({ ...it, weighted_index: matchScore(it, filters.weights) }))
  const activePreset =
    PRESETS.find((p) =>
      Object.keys(p.weights).every(
        (k) => p.weights[k as keyof typeof p.weights] === filters.weights[k as keyof typeof filters.weights],
      ),
    )?.id || ""
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  return (
    <div className="app-shell">
      <header className="site-header">
        <a href="#rank" className="brand" onClick={() => setTab("rank")}>
          <Compass size={28} />
          <strong>栖居</strong>
          <span>找到生活的另一种可能</span>
        </a>
        <div className="flex items-center gap-3">
          <Badge variant="outline">县域生活探索计划</Badge>
          <Button variant="ghost" size="sm" onClick={() => setTab("sources")}>
            数据说明 <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </header>
      <main className="main-shell">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">A PLACE TO CALL YOUR OWN</p>
            <h1>
              换一种节奏，
              <br />
              找一座<span>心安的小城。</span>
            </h1>
            <p className="hero-description">
              从气候到日常，从山川到烟火。
              <br />
              用公开数据，慢慢靠近适合你的生活。
            </p>
            <div className="hero-stats">
              <div>
                <strong>{meta?.total.toLocaleString() ?? "—"}</strong>
                <span>个县级目的地</span>
              </div>
              <div>
                <strong>8</strong>
                <span>生活观察维度</span>
              </div>
              <div>
                <strong>可溯源</strong>
                <span>把依据放在眼前</span>
              </div>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="sun-disc" />
            <div className="mountain mountain-back" />
            <div className="mountain mountain-mid" />
            <div className="mountain mountain-front" />
            <div className="lake-lines" />
            <span className="art-caption">
              山川之间，自有日常
              <br />
              <small>EXPLORE A SLOWER LIFE</small>
            </span>
          </div>
        </section>
        <Tabs value={tab} onValueChange={setTab}>
          <div className="workspace-nav">
            <TabsList>
              <TabsTrigger value="rank">探索小城</TabsTrigger>
              <TabsTrigger value="map">地图漫游</TabsTrigger>
              <TabsTrigger value="stats">指标分布</TabsTrigger>
              <TabsTrigger value="sources">数据来源</TabsTrigger>
            </TabsList>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.href)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                } catch {
                  setError("复制失败，请从地址栏复制当前链接")
                }
              }}
            >
              <Share2 data-icon="inline-start" />
              {copied ? "已复制链接" : "分享偏好"}
            </Button>
          </div>
          <TabsContent value="rank">
            <section className="preference-intro">
              <div>
                <p className="eyebrow">START WITH WHAT MATTERS</p>
                <h2>你向往怎样的生活？</h2>
              </div>
              <ToggleGroup
                type="single"
                value={activePreset}
                onValueChange={(v) => {
                  const p = PRESETS.find((p) => p.id === v)
                  if (p) changeFilters({ ...filters, weights: p.weights })
                }}
                className="preset-group"
              >
                {PRESETS.map((p) => (
                  <ToggleGroupItem key={p.id} value={p.id} className="preset-option">
                    <strong>{p.label}</strong>
                    <span>{p.note}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </section>
            <div className="explore-layout">
              <aside className="filter-sidebar">
                <details open className="filter-disclosure">
                  <summary>
                    <SlidersHorizontal size={17} />
                    筛选与偏好
                  </summary>
                  <FilterPanel meta={meta} filters={filters} onChange={changeFilters} />
                </details>
              </aside>
              <section className="results-section">
                <div className="results-toolbar">
                  <div>
                    <h2>
                      发现你的下一站 <span>{loading ? "…" : total.toLocaleString()}</span>
                    </h2>
                    <p>匹配分仅衡量气候与规模偏好，更多生活条件请查看详情。</p>
                  </div>
                  <div className="flex gap-2">
                    <Select
                      value={sort}
                      onValueChange={(v) => {
                        setSort(v)
                        setOrder(
                          [
                            "temp_jul",
                            "elevation_m",
                            "pm25_chap",
                            "muggy_days",
                            "housing_price_county",
                            "hsr_distance_km",
                            "tertiary_hospital_km",
                            "airport_distance_km",
                            "nearest_airport_km",
                            "typhoon_count_50y",
                            "eq_count_50y",
                          ].includes(v)
                            ? "asc"
                            : "desc",
                        )
                        setPage(1)
                      }}
                    >
                      <SelectTrigger aria-label="排序指标">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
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
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setOrder(order === "asc" ? "desc" : "asc")
                        setPage(1)
                      }}
                    >
                      {order === "asc" ? "升序 ↑" : "降序 ↓"}
                    </Button>
                  </div>
                </div>
                {(filters.q ||
                  filters.province ||
                  filters.type ||
                  Object.keys(filters.ranges).length > 0) && (
                  <div className="flex gap-2 flex-wrap mb-4">
                    <Badge variant="secondary">
                      {[filters.q, filters.province, filters.type].filter(Boolean).join(" · ") ||
                        "自定义条件"}{" "}
                      · {Object.keys(filters.ranges).length} 项数值条件
                    </Badge>
                    <Button size="sm" variant="ghost" onClick={() => changeFilters(emptyFilters())}>
                      清除筛选
                    </Button>
                  </div>
                )}
                {error ? (
                  <Alert variant="destructive">
                    <AlertTitle>暂时无法加载</AlertTitle>
                    <AlertDescription>
                      {error}
                      <Button
                        variant="outline"
                        onClick={() => {
                          setError("")
                          setRetry((v) => v + 1)
                        }}
                      >
                        重新加载
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <CountyCards
                    items={items}
                    loading={loading}
                    selected={compare.map((v) => v.code)}
                    onSelect={setDetailCode}
                    onCompare={toggleCompare}
                  />
                )}
                <div className="pagination">
                  <span>每页 {PAGE_SIZE} 个目的地</span>
                  <div className="flex items-center gap-3">
                    <Button
                      variant="outline"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage(page - 1)}
                    >
                      上一页
                    </Button>
                    <span>
                      {page} / {pages}
                    </span>
                    <Button
                      variant="outline"
                      disabled={page >= pages || loading}
                      onClick={() => setPage(page + 1)}
                    >
                      下一页
                    </Button>
                  </div>
                </div>
              </section>
            </div>
          </TabsContent>
          <TabsContent value="map">
            <Suspense fallback={<Skeleton className="h-96" />}>
              <MapView onSelect={setDetailCode} params={params} />
            </Suspense>
          </TabsContent>
          <TabsContent value="stats">
            <Suspense fallback={<Skeleton className="h-96" />}>
              <StatsView />
            </Suspense>
          </TabsContent>
          <TabsContent value="sources">
            <Suspense fallback={<Skeleton className="h-96" />}>
              <SourcesView />
            </Suspense>
          </TabsContent>
        </Tabs>
      </main>
      {compare.length > 0 && (
        <div className="compare-dock">
          <span>
            候选清单 <b>{compare.length}/4</b>
          </span>
          <div className="flex flex-wrap gap-2">
            {compare.map((it) => (
              <Button key={it.code} size="sm" variant="secondary" onClick={() => toggleCompare(it)}>
                {it.name}
                <X data-icon="inline-end" />
              </Button>
            ))}
          </div>
          <Button onClick={() => setCompareOpen(true)}>
            开始对比 <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      )}
      {detailCode && (
        <Suspense fallback={<div role="status">正在加载详情…</div>}>
          <CountyDetail key={detailCode} code={detailCode} onClose={() => setDetailCode(null)} />
        </Suspense>
      )}
      <CompareView
        items={compared}
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        onRemove={toggleCompare}
      />
      <footer className="site-footer">
        <span>栖居 / 留一点时间，寻找喜欢的生活。</span>
        <span>公开数据辅助初筛 · 实地体验才能了解日常</span>
      </footer>
    </div>
  )
}
