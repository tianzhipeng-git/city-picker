import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUpRight, Filter, Sparkles } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { fetchClusters, type ClusterPoint, type ClustersResponse, type ClusterSummary } from "@/lib/api"
import { SIX_DIMENSIONS, clusterColor, scoreColor } from "@/lib/metrics"

const PAD = { left: 42, right: 20, top: 20, bottom: 32 }

function readAvgScore(avg: Record<string, number> | undefined, scoreKey: string): number | null {
  if (!avg) return null
  const shortKey = scoreKey.replace(/^score_/, "")
  const v = avg[scoreKey] ?? avg[shortKey]
  return typeof v === "number" && !Number.isNaN(v) ? v : null
}

export default function ClusterExplorer({
  onSelectCounty,
  onFilterCluster,
}: {
  onSelectCounty: (code: string) => void
  onFilterCluster?: (clusterId: number) => void
}) {
  const [data, setData] = useState<ClustersResponse | null>(null)
  const [error, setError] = useState("")
  const [activeCluster, setActiveCluster] = useState<number | null>(null)
  const [paretoOnly, setParetoOnly] = useState(false)
  const [hovered, setHovered] = useState<{ pt: ClusterPoint; x: number; y: number } | null>(null)
  const [boxWidth, setBoxWidth] = useState(760)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const height = 420

  useEffect(() => {
    const controller = new AbortController()
    fetchClusters(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setData(res)
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(String(e))
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w && w > 120) setBoxWidth(Math.floor(w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [data])

  const validPoints = useMemo(
    () => (data?.points ?? []).filter((p) => typeof p.pca_x === "number" && typeof p.pca_y === "number"),
    [data],
  )

  const bounds = useMemo(() => {
    if (!validPoints.length) return { minX: -4, maxX: 4, minY: -4, maxY: 4 }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    for (const p of validPoints) {
      if (p.pca_x < minX) minX = p.pca_x
      if (p.pca_x > maxX) maxX = p.pca_x
      if (p.pca_y < minY) minY = p.pca_y
      if (p.pca_y > maxY) maxY = p.pca_y
    }
    const dx = (maxX - minX || 1) * 0.06
    const dy = (maxY - minY || 1) * 0.06
    return { minX: minX - dx, maxX: maxX + dx, minY: minY - dy, maxY: maxY + dy }
  }, [validPoints])

  const project = useMemo(() => {
    const plotW = Math.max(80, boxWidth - PAD.left - PAD.right)
    const plotH = height - PAD.top - PAD.bottom
    return (px: number, py: number) => ({
      x: PAD.left + ((px - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * plotW,
      y: PAD.top + (1 - (py - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * plotH,
    })
  }, [boxWidth, bounds])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !data) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = boxWidth * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, boxWidth, height)

    // 坐标网格线与零轴
    ctx.strokeStyle = "rgba(111, 125, 116, 0.16)"
    ctx.lineWidth = 1
    for (let i = 0; i <= 4; i++) {
      const gx = PAD.left + ((boxWidth - PAD.left - PAD.right) * i) / 4
      const gy = PAD.top + ((height - PAD.top - PAD.bottom) * i) / 4
      ctx.beginPath()
      ctx.moveTo(gx, PAD.top)
      ctx.lineTo(gx, height - PAD.bottom)
      ctx.moveTo(PAD.left, gy)
      ctx.lineTo(boxWidth - PAD.right, gy)
      ctx.stroke()
    }

    // 先绘制弱化点，再绘制高亮/帕累托点保证前景清晰
    const drawPoint = (p: ClusterPoint, emphasized: boolean) => {
      const { x, y } = project(p.pca_x, p.pca_y)
      const color = clusterColor(p.cluster_id, data.clusters)
      ctx.beginPath()
      const r = hovered?.pt.code === p.code ? 6 : p.is_pareto === 1 && emphasized ? 4.2 : emphasized ? 3.1 : 2.2
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.globalAlpha = emphasized ? 0.84 : 0.1
      ctx.fill()
      if ((p.is_pareto === 1 && emphasized) || hovered?.pt.code === p.code) {
        ctx.globalAlpha = 1
        ctx.lineWidth = hovered?.pt.code === p.code ? 2 : 1.1
        ctx.strokeStyle = hovered?.pt.code === p.code ? "#1f2937" : "#d97706"
        ctx.stroke()
      }
    }

    for (const p of validPoints) {
      const matchCluster = activeCluster === null || p.cluster_id === activeCluster
      const matchPareto = !paretoOnly || p.is_pareto === 1
      if (!(matchCluster && matchPareto)) drawPoint(p, false)
    }
    for (const p of validPoints) {
      const matchCluster = activeCluster === null || p.cluster_id === activeCluster
      const matchPareto = !paretoOnly || p.is_pareto === 1
      if (matchCluster && matchPareto) drawPoint(p, true)
    }

    ctx.globalAlpha = 1
    ctx.fillStyle = "#6f7d74"
    ctx.font = "11px sans-serif"
    ctx.fillText("PCA 第一主成分（气候温湿 — 海拔梯度）→", PAD.left, height - 10)
    ctx.save()
    ctx.translate(14, height - PAD.bottom)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText("PCA 第二主成分（都市配套 — 风物梯度）→", 0, 0)
    ctx.restore()
  }, [data, validPoints, boxWidth, activeCluster, paretoOnly, hovered, project])

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    let best: ClusterPoint | null = null
    let bestDist2 = 100
    for (const p of validPoints) {
      if (activeCluster !== null && p.cluster_id !== activeCluster) continue
      if (paretoOnly && p.is_pareto !== 1) continue
      const { x, y } = project(p.pca_x, p.pca_y)
      const d2 = (x - mx) * (x - mx) + (y - my) * (y - my)
      if (d2 < bestDist2) {
        bestDist2 = d2
        best = p
      }
    }
    setHovered(best ? { pt: best, x: mx, y: my } : null)
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>生活方式原型加载失败</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-[440px] w-full" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-52" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">全国 {validPoints.length.toLocaleString()} 县域生活方式原型投影（10维特征 PCA + GMM K=7）</CardTitle>
              <CardDescription className="mt-1">
                融合冬夏气温、湿度、桑拿天、海拔、PM2.5、高铁/三甲衰减可达性、房价先验与风物丰盈度；悬停看县、点击圆点直达详情。
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant={paretoOnly ? "default" : "outline"}
              onClick={() => setParetoOnly((v) => !v)}
            >
              <Sparkles size={14} />
              仅高亮帕累托前沿
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            <Button
              size="sm"
              variant={activeCluster === null ? "secondary" : "ghost"}
              className="h-7 text-xs"
              onClick={() => setActiveCluster(null)}
            >
              全部原型 ({validPoints.length})
            </Button>
            {data.clusters.map((c) => {
              const on = activeCluster === c.cluster_id
              return (
                <button
                  key={c.cluster_id}
                  type="button"
                  onClick={() => setActiveCluster(on ? null : c.cluster_id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    on ? "border-primary bg-secondary font-medium" : "border-border bg-card hover:bg-muted/60"
                  }`}
                >
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                  <span>{c.cluster_name}</span>
                  <span className="text-muted-foreground tabular-nums">{c.county_count}</span>
                </button>
              )
            })}
          </div>
        </CardHeader>
        <CardContent>
          <div ref={wrapRef} className="relative w-full rounded-xl border bg-background/70 overflow-hidden">
            <canvas
              ref={canvasRef}
              style={{ width: "100%", height: `${height}px` }}
              className={hovered ? "cursor-pointer block" : "cursor-crosshair block"}
              onMouseMove={handlePointerMove}
              onMouseLeave={() => setHovered(null)}
              onClick={() => hovered && onSelectCounty(hovered.pt.code)}
            />
            {hovered && (
              <div
                className="pointer-events-none absolute z-10 rounded-lg border bg-popover/95 px-3 py-2 text-xs shadow-md"
                style={{
                  left: Math.min(boxWidth - 210, Math.max(12, hovered.x + 12)),
                  top: Math.max(12, hovered.y - 68),
                }}
              >
                <div className="font-semibold flex items-center gap-1.5">
                  <span>{hovered.pt.name}</span>
                  <span className="text-muted-foreground font-normal">{hovered.pt.province_name}</span>
                </div>
                <div className="text-muted-foreground mt-0.5">{hovered.pt.cluster_name}</div>
                <div className="mt-1 flex items-center gap-2">
                  <span>康养基准分：{hovered.pt.lying_index ?? "—"}</span>
                  {hovered.pt.is_pareto === 1 && <span className="text-amber-700 font-medium">★ 帕累托前沿</span>}
                </div>
                <div className="text-[11px] text-primary mt-0.5">点击打开县域详情</div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.clusters.map((c: ClusterSummary) => {
          const highlighted = activeCluster === c.cluster_id
          return (
            <Card
              key={c.cluster_id}
              className={`transition-colors ${highlighted ? "border-primary ring-1 ring-primary/30" : ""}`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <span className="size-3 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                    <button
                      type="button"
                      className="text-left hover:text-primary"
                      onClick={() => setActiveCluster(highlighted ? null : c.cluster_id)}
                    >
                      {c.cluster_name}
                    </button>
                  </CardTitle>
                  <Badge variant="secondary" className="tabular-nums">
                    {c.county_count} 县
                  </Badge>
                </div>
                <CardDescription className="text-xs leading-5 pt-1">{c.summary}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 rounded-lg bg-muted/45 p-2.5">
                  {SIX_DIMENSIONS.map((d) => {
                    const val = readAvgScore(c.avg_scores, d.scoreKey)
                    return (
                      <div key={d.scoreKey} className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-muted-foreground">{d.short}</span>
                          <span className="tabular-nums font-medium">{val != null ? val.toFixed(1) : "—"}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-background overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${Math.max(0, Math.min(100, val ?? 0))}%`, background: scoreColor(val) }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                {c.top_codes && c.top_codes.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] text-muted-foreground">典型代表县（点击查看详情）</span>
                    <div className="flex flex-wrap gap-1.5">
                      {c.top_codes.map((rep) => (
                        <button
                          key={rep.code}
                          type="button"
                          onClick={() => onSelectCounty(rep.code)}
                          className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-0.5 text-xs hover:border-primary hover:text-primary transition-colors"
                        >
                          <span>{rep.name}</span>
                          <span className="text-[10px] text-muted-foreground">{rep.province_name}</span>
                          <ArrowUpRight size={11} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onFilterCluster && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-fit px-2 text-xs self-end"
                    onClick={() => onFilterCluster(c.cluster_id)}
                  >
                    <Filter size={12} />
                    在探索列表中筛选该类
                  </Button>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
