import { useEffect, useState } from "react"
import { ExternalLink, Database } from "lucide-react"
import { fetchSources, type SourceInfo } from "@/lib/api"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
export default function SourcesView() {
  const [items, setItems] = useState<SourceInfo[]>([])
  const [error, setError] = useState("")
  useEffect(() => {
    fetchSources()
      .then((d) => setItems(d.items))
      .catch((e) => setError(String(e)))
  }, [])
  return (
    <section className="flex flex-col gap-6">
      <div>
        <p className="eyebrow">THE EVIDENCE BEHIND THE PLACE</p>
        <h2 className="section-title">每个数字，都有来处</h2>
        <p className="text-muted-foreground mt-2">
          查看实际覆盖、统计口径与局限。覆盖率表示有值，不代表准确率或完整度。
        </p>
      </div>
      <Alert>
        <Database />
        <AlertTitle>数据分层展示</AlertTitle>
        <AlertDescription>
          官方县级资料、地级市背景、站点近似和开放地图线索分别呈现。缺失不补零，历史灾害不转化为“安全分”。
        </AlertDescription>
      </Alert>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>数据加载失败</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!items.length && !error && <Skeleton className="h-72" />}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((s) => (
          <Card key={s.id}>
            <CardHeader>
              <Badge variant="secondary">{s.dimension}</Badge>
              <CardTitle>{s.title}</CardTitle>
              <CardDescription>{s.source}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex justify-between">
                <strong>{s.coverage}%</strong>
                <span className="text-sm text-muted-foreground">
                  {s.available.toLocaleString()} 个县域有值
                </span>
              </div>
              <progress className="coverage-bar" max={100} value={s.coverage} />
              <p className="text-sm">
                {s.scope} · {s.period}
              </p>
              <p className="text-sm leading-6 text-muted-foreground">{s.note}</p>
            </CardContent>
            <CardFooter>
              <a className="source-link" href={s.url} target="_blank" rel="noreferrer">
                查看来源 <ExternalLink size={13} />
              </a>
            </CardFooter>
          </Card>
        ))}
      </div>
    </section>
  )
}
