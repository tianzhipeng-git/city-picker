import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { TooltipProvider } from "@/components/ui/tooltip"
import { AppFooter, AppHeader, CompareDock, HeroBanner } from "@/components/AppHeader"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import PersonaSection from "@/components/PersonaSection"
import FilterBar from "@/components/FilterBar"
import FilterDrawer from "@/components/FilterDrawer"
import CountyCards from "@/components/CountyCards"
import { SharePosterButton } from "@/components/ShareCardDialog"
import { SeoGuideSection, useDocumentSeo } from "@/components/SeoGuideSection"
import { PERSONAS, clearHardFilters, type Filters } from "@/lib/filters"
import { fetchDetail, fetchMeta, type CountyItem, type MetaInfo } from "@/lib/api"
import { matchScore, queryParams, readPreferences } from "@/lib/preferences"
import {
  buildAppSearchString,
  buildCivMapUrl,
  buildLocationUrl,
  describeActiveFilters,
  isLegacyCivHash,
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

const PAGE_SIZE = 12

function buildPageNumbers(current: number, totalPages: number): (number | "ellipsis")[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const items: (number | "ellipsis")[] = [1]
  if (current > 3) items.push("ellipsis")
  const start = Math.max(2, current - 1)
  const end = Math.min(totalPages - 1, current + 1)
  for (let i = start; i <= end; i++) items.push(i)
  if (current < totalPages - 2) items.push("ellipsis")
  items.push(totalPages)
  return items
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
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false)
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
      if (isLegacyCivHash(location.hash)) {
        const persona = new URLSearchParams(location.search).get("persona") ?? undefined
        location.replace(buildCivMapUrl(persona))
        return
      }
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
  const { items, total, loading, isPending, error: searchError } = useCountySearch(params, retry)
  const error = searchError || (!items.length ? metaError : "")

  const changeFilters = (next: Filters) => {
    setFilters(next)
    setPage(1)
  }

  const goToPage = (nextPage: number) => {
    setPage(nextPage)
    document.querySelector(".results-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" })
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
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageNumbers = useMemo(() => buildPageNumbers(page, pages), [page, pages])
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const rangeEnd = Math.min(total, page * PAGE_SIZE)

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
          civHref={buildCivMapUrl(filters.persona)}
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
                  <TabsList className="grid h-9 w-full grid-cols-4 rounded-xl bg-muted/90 p-1 sm:inline-flex sm:w-fit">
                    <TabsTrigger value="rank" className="rounded-lg px-2 text-xs sm:px-3.5 sm:text-sm">探索小城</TabsTrigger>
                    <TabsTrigger value="map" className="rounded-lg px-2 text-xs sm:px-3.5 sm:text-sm">地图漫游</TabsTrigger>
                    <TabsTrigger value="stats" className="rounded-lg px-2 text-xs sm:px-3.5 sm:text-sm">原型分布</TabsTrigger>
                    <TabsTrigger value="sources" className="rounded-lg px-2 text-xs sm:px-3.5 sm:text-sm">数据来源</TabsTrigger>
                  </TabsList>
                  <div className="hidden items-center gap-2 sm:flex">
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

                <TabsContent value="rank" className="flex flex-col gap-3 sm:gap-5">
                  <PersonaSection
                    filters={filters}
                    activePersonaLabel={activePersonaLabel}
                    activeClimateLabel={activeClimateLabel}
                    onChange={changeFilters}
                  />

                  <section className="results-anchor flex flex-col gap-4 scroll-mt-4">
                    <FilterBar
                      meta={meta}
                      filters={filters}
                      total={total}
                      loading={loading}
                      isPending={isPending}
                      sort={sort}
                      order={order}
                      onChangeFilters={changeFilters}
                      onChangeSort={(nextSort, nextOrder) => {
                        setSort(nextSort)
                        setOrder(nextOrder)
                        setPage(1)
                      }}
                      onToggleOrder={() => {
                        setOrder((prev) => (prev === "asc" ? "desc" : "asc"))
                        setPage(1)
                      }}
                      onOpenDrawer={() => setFilterDrawerOpen(true)}
                    />

                    {error ? (
                      <Alert variant="destructive">
                        <AlertTitle>暂时无法加载</AlertTitle>
                        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                          <span>{error}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setMetaError("")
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
                        climateMode={filters.climate_mode}
                        clusters={meta?.clusters}
                        onSelect={setDetailCode}
                        onCompare={toggleCompare}
                        onResetFilters={() => changeFilters(clearHardFilters(filters))}
                      />
                    )}

                    {total > 0 && (
                      <nav className="pagination" aria-label="分页导航">
                        <span className="tabular-nums">
                          第 {rangeStart.toLocaleString("zh-CN")}–{rangeEnd.toLocaleString("zh-CN")} 座 · 共{" "}
                          {total.toLocaleString("zh-CN")} 座
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 rounded-lg px-2.5"
                            disabled={page <= 1 || loading}
                            onClick={() => goToPage(page - 1)}
                          >
                            <ChevronLeft className="size-3.5" aria-hidden="true" />
                            上一页
                          </Button>
                          <div className="hidden items-center gap-1 sm:flex">
                            {pageNumbers.map((item, idx) =>
                              item === "ellipsis" ? (
                                <span key={`e-${idx}`} className="px-1.5 text-muted-foreground">
                                  …
                                </span>
                              ) : (
                                <Button
                                  key={item}
                                  variant={item === page ? "default" : "ghost"}
                                  size="sm"
                                  aria-current={item === page ? "page" : undefined}
                                  onClick={() => goToPage(item)}
                                  className="h-8 min-w-8 rounded-lg px-2 text-xs tabular-nums"
                                >
                                  {item}
                                </Button>
                              )
                            )}
                          </div>
                          <span className="px-2 text-xs tabular-nums sm:hidden">
                            {page} / {pages}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 rounded-lg px-2.5"
                            disabled={page >= pages || loading}
                            onClick={() => goToPage(page + 1)}
                          >
                            下一页
                            <ChevronRight className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </nav>
                    )}
                    {total > 0 && (
                      <div className="flex justify-center pt-1 sm:hidden">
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
                          label="生成偏好推荐海报"
                          size="sm"
                          variant="outline"
                          disabled={loading || items.length === 0}
                        />
                      </div>
                    )}
                  </section>

                  <FilterDrawer
                    open={filterDrawerOpen}
                    onOpenChange={setFilterDrawerOpen}
                    meta={meta}
                    filters={filters}
                    total={total}
                    loading={loading}
                    onChange={changeFilters}
                  />

                  <SeoGuideSection
                    meta={meta}
                    onSelectPersona={(id) => {
                      const p = PERSONAS.find((x) => x.id === id)
                      if (p) {
                        changeFilters({
                          ...filters,
                          weights: { ...p.weights },
                          climate_mode: p.climate_mode,
                          persona: p.id,
                        })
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
