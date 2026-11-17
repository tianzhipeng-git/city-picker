import { useEffect, useState } from "react"
import { ExternalLink, Database } from "lucide-react"
import { fetchSources, type SourceInfo } from "@/lib/api"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"

export function SourcesView() {
  const [items, setItems] = useState<SourceInfo[]>([])
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchSources(controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setItems(Array.isArray(d.items) ? d.items : [])
          setError("")
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && (e as Error)?.name !== "AbortError") setError(String(e))
      })
    return () => controller.abort()
  }, [retry])

  return (
    <section className="flex flex-col gap-6">
      <div>
        <p className="eyebrow">THE EVIDENCE BEHIND THE PLACE</p>
        <h2 className="section-title">每个数字，都有来处</h2>
        <p className="text-muted-foreground mt-2 text-sm sm:text-base">
          查看实际覆盖、统计口径与局限。覆盖率表示有值，不代表准确率或完整度。
        </p>
      </div>
      <Alert>
        <Database aria-hidden="true" />
        <AlertTitle>数据分层展示</AlertTitle>
        <AlertDescription>
          官方县级资料、地级市背景、站点近似和开放地图线索分别呈现。缺失不补零，历史灾害不转化为“安全分”。
        </AlertDescription>
      </Alert>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>数据加载失败</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>{error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError("")
                setRetry((v) => v + 1)
              }}
            >
              重新加载
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!items.length && !error && <Skeleton className="h-72" />}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((s) => {
          const cov = Number.isFinite(s.coverage) ? s.coverage : 0
          const avail = Number.isFinite(s.available) ? s.available.toLocaleString("zh-CN") : "—"
          const safeUrl = s.url && /^https?:\/\//i.test(s.url) ? s.url : ""
          return (
            <Card key={s.id} className="min-w-0">
              <CardHeader>
                <Badge variant="secondary">{s.dimension}</Badge>
                <CardTitle className="break-words">{s.title}</CardTitle>
                <CardDescription className="break-words">{s.source}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 min-w-0">
                <div className="flex justify-between items-baseline gap-2">
                  <strong className="tabular-nums">{cov}%</strong>
                  <span className="text-sm text-muted-foreground tabular-nums">{avail} 个县域有值</span>
                </div>
                <progress
                  className="coverage-bar"
                  max={100}
                  value={cov}
                  aria-label={`${s.title} 数据覆盖率 ${cov}%`}
                />
                <p className="text-sm break-words">
                  {s.scope} · {s.period}
                </p>
                <p className="text-sm leading-6 text-muted-foreground break-words">{s.note}</p>
              </CardContent>
              {safeUrl && (
                <CardFooter>
                  <a
                    className="source-link"
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`查看 ${s.title} 数据来源（新窗口打开）`}
                  >
                    查看来源 <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </CardFooter>
              )}
            </Card>
          )
        })}
      </div>
    </section>
  )
}

export default SourcesView
