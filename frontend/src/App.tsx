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
import { PERSONAS, emptyFilters, type Filters } from "@/lib/filters"
import { fetchDetail, fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { SORT_OPTIONS } from "@/lib/metrics"
import { readPreferences, queryParams, matchScore } from "@/lib/preferences"
import {
  ASC_SORTS,
  buildAppSearchString,
  buildLocationUrl,
  civPersonaToMain,
  describeActiveFilters,
  mainPersonaToCiv,
  parseLocationHash,
  readInitialCompareCodes,
  type PageView,
} from "@/lib/routing"
import type { MapFocusPoint } from "@/components/MapView"
import { useCountySearch } from "@/hooks/useCountySearch"

const CountyDetail = lazy(() => import("@/components/CountyDetail"))
const CompareView = lazy(() => import("@/components/CompareView"))
const MapView = lazy(() => import("@/components/MapView"))
const StatsView = lazy(() => import("@/components/StatsView"))
const SourcesView = lazy(() => import("@/components/SourcesView"))
const RandomDrawDialog = lazy(() => import("@/components/RandomDrawDialog"))
const CivPage = lazy(() => import("@/components/civ/CivPage"))

const PAGE_SIZE = 12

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
  const [mainReturnTab, setMainReturnTab] = useState(() =>
    initialRoute.pageView?.kind === "civ" ? "rank" : (initialRoute.tab ?? "rank"),
  )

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

  const buildSearchString = useMemo(
    () => buildAppSearchString(filters, compare.map((c) => c.code), compareHydrating),
    [filters, compare, compareHydrating],
  )

  useEffect(() => {
    history.replaceState(history.state, "", buildLocationUrl(pageView, tab, buildSearchString))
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

  const openCivMap = () => {
    setMainReturnTab(tab)
    setDetailCode(null)
    setCompareOpen(false)
    setPageView({ kind: "civ" })
    history.pushState({ fullPage: true, civEntry: true }, "", buildLocationUrl({ kind: "civ" }, tab, buildSearchString))
  }

  const exitCivMap = () => {
    const returnTab = mainReturnTab
    setPageView(null)
    setTab(returnTab)
    if (history.state?.fullPage) {
      history.back()
      return
    }
    history.replaceState(null, "", buildLocationUrl(null, returnTab, buildSearchString))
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

  const { activePersonaLabel, activeClimateLabel, filterSummary } = describeActiveFilters(filters, meta)
  const hasHardFilters = Boolean(filterSummary)
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  useDocumentSeo({
    isCompare: pageView?.kind === "compare",
    personaLabel: activePersonaLabel,
    disabled: pageView?.kind === "detail" || pageView?.kind === "civ" || Boolean(detailCode),
  })

  const syncCivPersona = (civId: Parameters<typeof civPersonaToMain>[0]) => {
    const mainId = civPersonaToMain(civId)
    const p = mainId ? PERSONAS.find((item) => item.id === mainId) : undefined
    if (p && filters.persona !== p.id) {
      changeFilters({ ...filters, weights: { ...p.weights }, climate_mode: p.climate_mode, persona: p.id })
    }
  }

  if (pageView?.kind === "civ") {
    return (
      <TooltipProvider delayDuration={200}>
        <ErrorBoundary key="civ-page" inline onReset={exitCivMap} title="华夏文明沙盘加载异常">
          <Suspense
            fallback={
              <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c233a] text-[#ecd08e]">
                正在展开华夏文明沙盘…
              </div>
            }
          >
            <CivPage
              initialPersona={mainPersonaToCiv(filters.persona)}
              onSyncPersona={syncCivPersona}
              onOpenCounty={openFullDetail}
              onExitCiv={exitCivMap}
            />
          </Suspense>
        </ErrorBoundary>
      </TooltipProvider>
    )
  }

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
          onNavigateCiv={openCivMap}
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
            <Suspense fallback={<div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border bg-card px-4 py-2.5 text-xs shadow-md">正在加载县域详情…</div>}>
              <CountyDetail
                code={detailCode} mode="drawer" weights={filters.weights} climateMode={filters.climate_mode}
                personaLabel={activePersonaLabel} clusters={meta?.clusters} comparedCodes={compare.map((v) => v.code)}
                compareFull={compare.length >= 4} onToggleCompare={toggleCompare} onLocateMap={locateOnMap}
                onSelectCounty={setDetailCode} onOpenFullPage={() => openFullDetail(detailCode)} onClose={() => setDetailCode(null)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {compareOpen && !pageView && (
          <ErrorBoundary key="compare-drawer" inline onReset={() => setCompareOpen(false)}>
            <Suspense fallback={<div role="status" className="fixed bottom-6 right-6 z-50 rounded-lg border bg-card px-4 py-2.5 text-xs shadow-md">正在加载对比面板…</div>}>
              <CompareView
                items={compared} open={compareOpen} mode="drawer" climateMode={filters.climate_mode} clusters={meta?.clusters}
                onSelect={(code) => { setCompareOpen(false); setDetailCode(code) }} onLocateMap={locateOnMap}
                onOpenFullPage={openFullCompare} onClose={() => setCompareOpen(false)} onRemove={toggleCompare}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {randomDrawOpen && !pageView && (
          <ErrorBoundary key="random-draw" inline onReset={() => setRandomDrawOpen(false)}>
            <Suspense fallback={null}>
              <RandomDrawDialog
                open={randomDrawOpen} onOpenChange={setRandomDrawOpen} filters={filters} clusters={meta?.clusters}
                comparedCodes={compare.map((v) => v.code)} compareFull={compare.length >= 4}
                onSelectDetail={setDetailCode} onLocateMap={locateOnMap} onToggleCompare={toggleCompare}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        <AppFooter />
      </div>
    </TooltipProvider>
  )
}
