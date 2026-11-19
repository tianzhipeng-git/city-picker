import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { Dices, SlidersHorizontal } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { AppFooter, AppHeader, CompareDock, HeroBanner } from "@/components/AppHeader"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import FilterPanel from "@/components/FilterPanel"
import CountyCards from "@/components/CountyCards"
import { SharePosterButton } from "@/components/ShareCardDialog"
import { SeoGuideSection, useDocumentSeo } from "@/components/SeoGuideSection"
import { CLIMATE_MODES, PERSONAS, emptyFilters, type Filters } from "@/lib/filters"
import { fetchDetail, fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { SORT_OPTIONS } from "@/lib/metrics"
import { readPreferences, queryParams, matchScore } from "@/lib/preferences"
import type { MapFocusPoint } from "@/components/MapView"
import { useCountySearch } from "@/hooks/useCountySearch"

const CountyDetail = lazy(() => import("@/components/CountyDetail"))
const CompareView = lazy(() => import("@/components/CompareView"))
const MapView = lazy(() => import("@/components/MapView"))
const StatsView = lazy(() => import("@/components/StatsView"))
const SourcesView = lazy(() => import("@/components/SourcesView"))
const RandomDrawDialog = lazy(() => import("@/components/RandomDrawDialog"))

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
  if (h === "compare") return { pageView: { kind: "compare" } }
  if ((WORKSPACE_TABS as readonly string[]).includes(h)) return { tab: h, pageView: null }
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
  const [metaError, setMetaError] = useState("")
  const [filters, setFilters] = useState<Filters>(readPreferences)
  const [sort, setSort] = useState("lying_index")
  const [order, setOrder] = useState<"asc" | "desc">("desc")
  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [detailCode, setDetailCode] = useState<string | null>(null)
  const [pageView, setPageView] = useState<PageView>(initialRoute.pageView)
  const [compare, setCompare] = useState<CountyItem[]>([])
  const [compareHydrating, setCompareHydrating] = useState(() => readInitialCompareCodes().length > 0)
  const [compareOpen, setCompareOpen] = useState(false)
  const [randomDrawOpen, setRandomDrawOpen] = useState(false)
  const [tab, setTab] = useState(initialRoute.tab ?? "rank")
  const [mapFocus, setMapFocus] = useState<MapFocusPoint | null>(null)

  useEffect(() => {
    if (meta) return
    const controller = new AbortController()
    fetchMeta(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setMeta(res)
          setMetaError("")
        }
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return
        setMetaError(String(e))
      })
    return () => controller.abort()
  }, [meta, retry])

  useEffect(() => {
    const codes = readInitialCompareCodes()
    if (!codes.length) return
    const controller = new AbortController()
    Promise.all(codes.map((c) => fetchDetail(c, controller.signal).catch(() => null)))
      .then((list) => {
        if (controller.signal.aborted) return
        const valid = list.filter((x): x is NonNullable<typeof x> => x !== null)
        if (valid.length) setCompare(valid)
      })
      .finally(() => {
        if (!controller.signal.aborted) setCompareHydrating(false)
      })
    return () => controller.abort()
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
  const error = searchError || (!items.length ? metaError : "")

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
  const filterSummary =
    [
      filters.q,
      filters.province,
      filters.type,
      activeClusterName,
      filters.pareto_only ? "★ 帕累托前沿" : "",
      Object.keys(filters.ranges).length > 0 ? `${Object.keys(filters.ranges).length} 项数值条件` : "",
    ]
      .filter(Boolean)
      .join(" · ") || undefined
  const hasHardFilters = Boolean(filterSummary)
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  useDocumentSeo({
    isCompare: pageView?.kind === "compare",
    personaLabel: activePersonaLabel,
    disabled: pageView?.kind === "detail" || Boolean(detailCode),
  })

  return (
    <TooltipProvider delayDuration={200}>
      <div className="app-shell">
        <AppHeader
          onNavigateHome={() => {
            setPageView(null)
            setTab("rank")
          }}
          onNavigateSources={() => {
            setPageView(null)
            setTab("sources")
          }}
        />

        <main className="main-shell">
          {pageView?.kind === "detail" ? (
            <ErrorBoundary key={pageView.code} inline onReset={closeFullPage}>
              <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
                <CountyDetail
                  code={pageView.code}
                  mode="page"
                  weights={filters.weights}
                  climateMode={filters.climate_mode}
                  personaLabel={activePersonaLabel}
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
            </ErrorBoundary>
          ) : pageView?.kind === "compare" ? (
            <ErrorBoundary key="compare-page" inline onReset={closeFullPage}>
              <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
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
              </Suspense>
            </ErrorBoundary>
          ) : (
            <>
              <HeroBanner meta={meta} onOpenRandomDraw={() => setRandomDrawOpen(true)} />

              <Tabs value={tab} onValueChange={setTab}>
                <div className="workspace-nav">
                  <TabsList>
                    <TabsTrigger value="rank">探索小城</TabsTrigger>
                    <TabsTrigger value="map">地图漫游</TabsTrigger>
                    <TabsTrigger value="stats">原型与分布</TabsTrigger>
                    <TabsTrigger value="sources">数据来源</TabsTrigger>
                  </TabsList>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setRandomDrawOpen(true)}
                      className="gap-1.5"
                    >
                      <Dices className="size-3.5" aria-hidden="true" />
                      栖居一签
                    </Button>
                    <SharePosterButton
                      payload={{
                        kind: "ranking",
                        personaLabel: activePersonaLabel,
                        climateLabel: activeClimateLabel,
                        filterSummary,
                        total,
                        items,
                        climateMode: filters.climate_mode,
                        shareUrl: "",
                      }}
                      label="带图分享偏好"
                      size="sm"
                      variant="outline"
                      disabled={loading || items.length === 0}
                    />
                  </div>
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
                          <Badge variant="secondary">{filterSummary}</Badge>
                          <Button size="sm" variant="ghost" onClick={() => changeFilters(emptyFilters())}>清除筛选</Button>
                        </div>
                      )}

                      {error ? (
                        <Alert variant="destructive">
                          <AlertTitle>暂时无法加载</AlertTitle>
                          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                            <span>{error}</span>
                            <Button size="sm" variant="outline" onClick={() => { setMetaError(""); setRetry((v) => v + 1) }}>
                              重新加载
                            </Button>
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

                  <SeoGuideSection
                    meta={meta}
                    onSelectPersona={(id) => {
                      const p = PERSONAS.find((x) => x.id === id)
                      if (p) {
                        changeFilters({ ...filters, weights: { ...p.weights }, climate_mode: p.climate_mode, persona: p.id })
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }
                    }}
                  />
                </TabsContent>

                <TabsContent value="map">
                  {tab === "map" && (
                    <ErrorBoundary key={`map-${retry}`} inline title="地图加载异常">
                      <Suspense fallback={<Skeleton className="h-[540px] w-full rounded-xl" />}>
                        <MapView
                          onSelect={setDetailCode}
                          params={params}
                          focusPoint={mapFocus}
                          onClearFocus={() => setMapFocus(null)}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </TabsContent>

                <TabsContent value="stats">
                  {tab === "stats" && (
                    <ErrorBoundary key={`stats-${retry}`} inline title="统计图表加载异常">
                      <Suspense fallback={<Skeleton className="h-[480px] w-full rounded-xl" />}>
                        <StatsView
                          onSelectCounty={setDetailCode}
                          onFilterCluster={(cid) => {
                            changeFilters({ ...filters, cluster_id: cid })
                            setTab("rank")
                          }}
                        />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </TabsContent>

                <TabsContent value="sources">
                  {tab === "sources" && (
                    <ErrorBoundary key={`sources-${retry}`} inline title="数据说明加载异常">
                      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
                        <SourcesView />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </TabsContent>
              </Tabs>
            </>
          )}
        </main>

        {compare.length > 0 && pageView?.kind !== "compare" && (
          <CompareDock
            items={compare}
            onRemove={toggleCompare}
            onOpenDrawer={() => setCompareOpen(true)}
            onOpenFull={openFullCompare}
          />
        )}

        {detailCode && !pageView && (
          <ErrorBoundary key={detailCode} inline onReset={() => setDetailCode(null)}>
            <Suspense
              fallback={
                <div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border bg-card px-4 py-2.5 text-xs shadow-md">
                  正在加载县域详情…
                </div>
              }
            >
              <CountyDetail
                code={detailCode}
                mode="drawer"
                weights={filters.weights}
                climateMode={filters.climate_mode}
                personaLabel={activePersonaLabel}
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
          </ErrorBoundary>
        )}

        {compareOpen && !pageView && (
          <ErrorBoundary key="compare-drawer" inline onReset={() => setCompareOpen(false)}>
            <Suspense
              fallback={
                <div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border bg-card px-4 py-2.5 text-xs shadow-md">
                  正在加载对比面板…
                </div>
              }
            >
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
            </Suspense>
          </ErrorBoundary>
        )}

        {randomDrawOpen && !pageView && (
          <ErrorBoundary key="random-draw" inline onReset={() => setRandomDrawOpen(false)}>
            <Suspense fallback={null}>
              <RandomDrawDialog
                open={randomDrawOpen}
                onOpenChange={setRandomDrawOpen}
                filters={filters}
                clusters={meta?.clusters}
                comparedCodes={compare.map((v) => v.code)}
                compareFull={compare.length >= 4}
                onSelectDetail={setDetailCode}
                onLocateMap={locateOnMap}
                onToggleCompare={toggleCompare}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        <AppFooter />
      </div>
    </TooltipProvider>
  )
}
