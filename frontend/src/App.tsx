import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { Compass, SlidersHorizontal, ArrowRight, X, Share2, Maximize2 } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import FilterPanel from "@/components/FilterPanel"
import { CLIMATE_MODES, PERSONAS, emptyFilters, type Filters } from "@/lib/filters"
import CountyCards from "@/components/CountyCards"
const CountyDetail = lazy(() => import("@/components/CountyDetail"))
import CompareView from "@/components/CompareView"
import { fetchDetail, fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { SORT_OPTIONS } from "@/lib/metrics"
import { readPreferences, queryParams, matchScore } from "@/lib/preferences"
import type { MapFocusPoint } from "@/components/MapView"
const MapView = lazy(() => import("@/components/MapView"))
const StatsView = lazy(() => import("@/components/StatsView"))
const SourcesView = lazy(() => import("@/components/SourcesView"))
import { useCountySearch } from "@/hooks/useCountySearch"

const PAGE_SIZE = 12
const WORKSPACE_TABS = ["rank", "map", "stats", "sources"] as const
const ASC_SORTS = new Set([
  "temp_jul", "elevation_m", "pm25_chap", "muggy_days", "housing_price_county",
  "hsr_distance_km", "tertiary_hospital_km", "airport_distance_km", "typhoon_count_50y", "eq_count_50y",
])

type PageView = { kind: "detail"; code: string } | { kind: "compare" } | null

function parseLocationHash(rawHash: string): { tab?: string; pageView: PageView } {
  const h = rawHash.replace(/^#/, "")
  if (h.startsWith("county/")) {
    const code = decodeURIComponent(h.slice("county/".length)).trim()
    if (code) return { pageView: { kind: "detail", code } }
  }
  if (h === "compare") {
    return { pageView: { kind: "compare" } }
  }
  if ((WORKSPACE_TABS as readonly string[]).includes(h)) {
    return { tab: h, pageView: null }
  }
  return { tab: "rank", pageView: null }
}

function readInitialCompareCodes(): string[] {
  const raw = new URLSearchParams(location.search).get("cmp")
  if (!raw) return []
  return Array.from(new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))).slice(0, 4)
}

export default function App() {
  const initialRoute = useMemo(() => parseLocationHash(location.hash), [])
  const [meta, setMeta] = useState<MetaInfo | null>(null)
  const [filters, setFilters] = useState<Filters>(readPreferences)
  const [sort, setSort] = useState("lying_index")
  const [order, setOrder] = useState<"asc" | "desc">("desc")
  const [page, setPage] = useState(1)
  const [notice, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [detailCode, setDetailCode] = useState<string | null>(null)
  const [pageView, setPageView] = useState<PageView>(initialRoute.pageView)
  const [compare, setCompare] = useState<CountyItem[]>([])
  const [compareHydrating, setCompareHydrating] = useState(() => readInitialCompareCodes().length > 0)
  const [compareOpen, setCompareOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState(initialRoute.tab ?? "rank")
  const [mapFocus, setMapFocus] = useState<MapFocusPoint | null>(null)

  useEffect(() => {
    fetchMeta().then(setMeta).catch((e) => setError(String(e)))
  }, [retry])

  useEffect(() => {
    const codes = readInitialCompareCodes()
    if (!codes.length) return
    let cancelled = false
    Promise.all(codes.map((c) => fetchDetail(c).catch(() => null)))
      .then((list) => {
        if (cancelled) return
        const valid = list.filter((x): x is NonNullable<typeof x> => x !== null)
        if (valid.length) setCompare(valid)
      })
      .finally(() => {
        if (!cancelled) setCompareHydrating(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onHashOrPop = () => {
      const parsed = parseLocationHash(location.hash)
      setPageView(parsed.pageView)
      if (parsed.tab) setTab(parsed.tab)
    }
    window.addEventListener("popstate", onHashOrPop)
    window.addEventListener("hashchange", onHashOrPop)
    return () => {
      window.removeEventListener("popstate", onHashOrPop)
      window.removeEventListener("hashchange", onHashOrPop)
    }
  }, [])

  const buildSearchString = useMemo(() => {
    const p = new URLSearchParams()
    const entries: Record<string, string | number | undefined> = {
      ...filters.weights,
      climate_mode: filters.climate_mode,
      persona: filters.persona !== "custom" ? filters.persona : undefined,
      cluster_id: filters.cluster_id !== null ? filters.cluster_id : undefined,
      pareto_only: filters.pareto_only ? 1 : undefined,
      ...filters.ranges,
      q: filters.q,
      province: filters.province,
      type: filters.type,
      cmp: compareHydrating
        ? new URLSearchParams(location.search).get("cmp") || undefined
        : compare.length > 0
          ? compare.map((c) => c.code).join(",")
          : undefined,
    }
    for (const [k, v] of Object.entries(entries)) {
      if (v !== undefined && v !== "") p.set(k, String(v))
    }
    return p.toString()
  }, [filters, compare, compareHydrating])

  useEffect(() => {
    const targetHash =
      pageView?.kind === "detail"
        ? `county/${pageView.code}`
        : pageView?.kind === "compare"
          ? "compare"
          : tab
    history.replaceState(history.state, "", `?${buildSearchString}#${targetHash}`)
  }, [buildSearchString, tab, pageView])

  const openFullDetail = (code: string) => {
    setDetailCode(null)
    setCompareOpen(false)
    setPageView({ kind: "detail", code })
    history.pushState({ fullPage: true }, "", `?${buildSearchString}#county/${code}`)
  }

  const openFullCompare = () => {
    setDetailCode(null)
    setCompareOpen(false)
    setPageView({ kind: "compare" })
    history.pushState({ fullPage: true }, "", `?${buildSearchString}#compare`)
  }

  const closeFullPage = () => {
    if (history.state?.fullPage) {
      history.back()
    } else {
      setPageView(null)
      history.replaceState(null, "", `?${buildSearchString}#${tab}`)
    }
  }

  const locateOnMap = (pt: { code: string; name: string; lat: number; lng: number }) => {
    setDetailCode(null)
    setCompareOpen(false)
    setPageView(null)
    setTab("map")
    setMapFocus({ ...pt, seq: Date.now() })
    history.pushState(null, "", `?${buildSearchString}#map`)
  }

  const params = useMemo(
    () => ({ ...queryParams(filters), page, page_size: PAGE_SIZE, sort, order }),
    [filters, page, sort, order],
  )
  const { items, total, loading, error: searchError } = useCountySearch(params, retry)
  const error = searchError || notice

  const changeFilters = (next: Filters) => {
    setFilters(next)
    setPage(1)
  }

  const toggleCompare = (item: CountyItem) =>
    setCompare((prev) =>
      prev.some((v) => v.code === item.code)
        ? prev.filter((v) => v.code !== item.code)
        : prev.length < 4 ? [...prev, item] : prev,
    )

  const compared = compare.map((it) => ({
    ...it,
    weighted_index: matchScore(it, filters.weights, filters.climate_mode),
  }))

  const activePersonaLabel = PERSONAS.find((p) => p.id === filters.persona)?.label || "自定义偏好"
  const activeClimateLabel = CLIMATE_MODES.find((m) => m.value === filters.climate_mode)?.label || "全年均衡"
  const activeClusterName =
    filters.cluster_id !== null
      ? meta?.clusters?.find((c) => c.cluster_id === filters.cluster_id)?.cluster_name || `原型#${filters.cluster_id}`
      : ""
  const hasHardFilters = Boolean(
    filters.q || filters.province || filters.type || filters.cluster_id !== null || filters.pareto_only || Object.keys(filters.ranges).length > 0,
  )
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <TooltipProvider delayDuration={200}>
    <div className="app-shell">
      <header className="site-header">
        <a
          href="#rank"
          className="brand"
          onClick={(e) => {
            e.preventDefault()
            setPageView(null)
            setTab("rank")
          }}
        >
          <Compass size={28} />
          <strong>栖居</strong>
          <span>找到生活的另一种可能</span>
        </a>
        <div className="flex items-center gap-3">
          <Badge variant="outline">县域生活探索计划</Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setPageView(null)
              setTab("sources")
            }}
          >
            数据说明 <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </header>

      <main className="main-shell">
        {pageView?.kind === "detail" ? (
          <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
            <CountyDetail
              code={pageView.code}
              mode="page"
              weights={filters.weights}
              climateMode={filters.climate_mode}
              clusters={meta?.clusters}
              comparedCodes={compare.map((v) => v.code)}
              compareFull={compare.length >= 4}
              onToggleCompare={toggleCompare}
              onLocateMap={locateOnMap}
              onSelectCounty={openFullDetail}
              onExitFullPage={() => {
                const c = pageView.code
                setPageView(null)
                setDetailCode(c)
              }}
              onClose={closeFullPage}
            />
          </Suspense>
        ) : pageView?.kind === "compare" ? (
          <CompareView
            items={compared}
            open
            mode="page"
            climateMode={filters.climate_mode}
            clusters={meta?.clusters}
            onSelect={openFullDetail}
            onLocateMap={locateOnMap}
            onExitFullPage={() => {
              setPageView(null)
              setCompareOpen(true)
            }}
            onClose={closeFullPage}
            onRemove={toggleCompare}
          />
        ) : (
          <>
            <section className="hero">
              <div className="hero-copy">
                <p className="eyebrow">A PLACE TO CALL YOUR OWN</p>
                <h1>
                  换一种节奏，<br />找一座<span>心安的小城。</span>
                </h1>
                <p className="hero-description">
                  从温湿体感、三甲医疗、高铁联通到居住性价比与地方风物。<br />
                  用可溯源的公开数据与客观聚类，靠近适合你的县域日常。
                </p>
                <div className="hero-stats">
                  <div>
                    <strong>{meta?.total.toLocaleString() ?? "—"}</strong>
                    <span>个县级目的地</span>
                  </div>
                  <div>
                    <strong>6 维</strong>
                    <span>正交生活评分</span>
                  </div>
                  <div>
                    <strong>{meta?.pareto_count ?? 7}</strong>
                    <span>{meta?.pareto_count != null ? "个帕累托前沿县" : "类生活方式原型"}</span>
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
                  山川之间，自有日常<br /><small>EXPLORE A SLOWER LIFE</small>
                </span>
              </div>
            </section>

            <Tabs value={tab} onValueChange={setTab}>
              <div className="workspace-nav">
                <TabsList>
                  <TabsTrigger value="rank">探索小城</TabsTrigger>
                  <TabsTrigger value="map">地图漫游</TabsTrigger>
                  <TabsTrigger value="stats">原型与分布</TabsTrigger>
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
                  <div className="shrink-0">
                    <p className="eyebrow">START WITH WHAT MATTERS</p>
                    <h2>你向往怎样的生活？</h2>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <Badge variant={filters.persona === "custom" ? "default" : "secondary"}>{activePersonaLabel}</Badge>
                      <Badge variant="outline" className="text-[11px]">{activeClimateLabel}</Badge>
                    </div>
                  </div>
                  <ToggleGroup
                    type="single"
                    value={filters.persona === "custom" ? "" : filters.persona}
                    onValueChange={(v) => {
                      const p = PERSONAS.find((item) => item.id === v)
                      if (p) changeFilters({ ...filters, weights: { ...p.weights }, climate_mode: p.climate_mode, persona: p.id })
                    }}
                    className="preset-group"
                  >
                    {PERSONAS.map((p) => (
                      <ToggleGroupItem key={p.id} value={p.id} className="preset-option">
                        <div className="flex items-center justify-between w-full gap-1">
                          <strong>{p.label}</strong>
                          {p.climate_mode !== "all" && (
                            <span className="text-[10px] rounded bg-primary/10 text-primary px-1.5 py-0.5">
                              {p.climate_mode === "winter" ? "避寒" : "避暑"}
                            </span>
                          )}
                        </div>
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
                        筛选与六维偏好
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
                        <p>当前画像：{activePersonaLabel}（气候口径：{activeClimateLabel}）· 六维正交评分自动重分配缺失项权重。</p>
                      </div>
                      <div className="flex gap-2">
                        <Select
                          value={sort}
                          onValueChange={(v) => {
                            setSort(v)
                            setOrder(ASC_SORTS.has(v) ? "asc" : "desc")
                            setPage(1)
                          }}
                        >
                          <SelectTrigger aria-label="排序指标">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {SORT_OPTIONS.map((o) => (
                                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <Button variant="outline" size="sm" onClick={() => { setOrder(order === "asc" ? "desc" : "asc"); setPage(1) }}>
                          {order === "asc" ? "升序 ↑" : "降序 ↓"}
                        </Button>
                      </div>
                    </div>

                    {hasHardFilters && (
                      <div className="flex gap-2 flex-wrap mb-4 items-center">
                        <Badge variant="secondary">
                          {[
                            filters.q, filters.province, filters.type, activeClusterName,
                            filters.pareto_only ? "★ 帕累托前沿" : "",
                            Object.keys(filters.ranges).length > 0 ? `${Object.keys(filters.ranges).length} 项数值条件` : "",
                          ].filter(Boolean).join(" · ")}
                        </Badge>
                        <Button size="sm" variant="ghost" onClick={() => changeFilters(emptyFilters())}>清除筛选</Button>
                      </div>
                    )}

                    {error ? (
                      <Alert variant="destructive">
                        <AlertTitle>暂时无法加载</AlertTitle>
                        <AlertDescription>
                          {error}
                          <Button variant="outline" onClick={() => { setError(""); setRetry((v) => v + 1) }}>重新加载</Button>
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <CountyCards
                        items={items}
                        loading={loading}
                        selected={compare.map((v) => v.code)}
                        climateMode={filters.climate_mode}
                        clusters={meta?.clusters}
                        onSelect={setDetailCode}
                        onCompare={toggleCompare}
                      />
                    )}

                    <div className="pagination">
                      <span>每页 {PAGE_SIZE} 个目的地</span>
                      <div className="flex items-center gap-3">
                        <Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>上一页</Button>
                        <span>{page} / {pages}</span>
                        <Button variant="outline" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>下一页</Button>
                      </div>
                    </div>
                  </section>
                </div>
              </TabsContent>

              <TabsContent value="map">
                <Suspense fallback={<Skeleton className="h-96" />}>
                  <MapView
                    onSelect={setDetailCode}
                    params={params}
                    focusPoint={mapFocus}
                    onClearFocus={() => setMapFocus(null)}
                  />
                </Suspense>
              </TabsContent>

              <TabsContent value="stats">
                <Suspense fallback={<Skeleton className="h-96" />}>
                  <StatsView
                    onSelectCounty={setDetailCode}
                    onFilterCluster={(cid) => {
                      changeFilters({ ...filters, cluster_id: cid })
                      setTab("rank")
                    }}
                  />
                </Suspense>
              </TabsContent>

              <TabsContent value="sources">
                <Suspense fallback={<Skeleton className="h-96" />}>
                  <SourcesView />
                </Suspense>
              </TabsContent>
            </Tabs>
          </>
        )}
      </main>

      {compare.length > 0 && pageView?.kind !== "compare" && (
        <div className="compare-dock">
          <span>候选清单 <b>{compare.length}/4</b></span>
          <div className="flex flex-wrap gap-2">
            {compare.map((it) => (
              <Button key={it.code} size="sm" variant="secondary" onClick={() => toggleCompare(it)}>
                {it.name}<X data-icon="inline-end" />
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setCompareOpen(true)}>
              侧栏速比
            </Button>
            <Button size="sm" onClick={openFullCompare}>
              <Maximize2 data-icon="inline-start" />
              全屏对比
            </Button>
          </div>
        </div>
      )}

      {detailCode && !pageView && (
        <Suspense fallback={<div role="status">正在加载详情…</div>}>
          <CountyDetail
            code={detailCode}
            mode="drawer"
            weights={filters.weights}
            climateMode={filters.climate_mode}
            clusters={meta?.clusters}
            comparedCodes={compare.map((v) => v.code)}
            compareFull={compare.length >= 4}
            onToggleCompare={toggleCompare}
            onLocateMap={locateOnMap}
            onSelectCounty={setDetailCode}
            onOpenFullPage={() => openFullDetail(detailCode)}
            onClose={() => setDetailCode(null)}
          />
        </Suspense>
      )}

      {!pageView && (
        <CompareView
          items={compared}
          open={compareOpen}
          mode="drawer"
          climateMode={filters.climate_mode}
          clusters={meta?.clusters}
          onSelect={(code) => {
            setCompareOpen(false)
            setDetailCode(code)
          }}
          onLocateMap={locateOnMap}
          onOpenFullPage={openFullCompare}
          onClose={() => setCompareOpen(false)}
          onRemove={toggleCompare}
        />
      )}

      <footer className="site-footer">
        <span>栖居 / 留一点时间，寻找喜欢的生活。</span>
        <span>公开数据辅助初筛 · 实地体验才能了解日常</span>
      </footer>
    </div>
    </TooltipProvider>
  )
}
