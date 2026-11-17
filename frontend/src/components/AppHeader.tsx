import { ArrowRight, Compass, Maximize2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { CountyItem, MetaInfo } from "@/lib/api"

export function AppHeader({
  onNavigateHome,
  onNavigateSources,
}: {
  onNavigateHome: () => void
  onNavigateSources: () => void
}) {
  return (
    <header className="site-header">
      <a
        href="#rank"
        className="brand"
        onClick={(e) => {
          e.preventDefault()
          onNavigateHome()
        }}
      >
        <Compass size={28} />
        <strong>栖居</strong>
        <span>找到生活的另一种可能</span>
      </a>
      <div className="flex items-center gap-3">
        <Badge variant="outline">县域生活探索计划</Badge>
        <Button variant="ghost" size="sm" onClick={onNavigateSources}>
          数据说明 <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </header>
  )
}

export function HeroBanner({ meta }: { meta: MetaInfo | null }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow">A PLACE TO CALL YOUR OWN</p>
        <h1>
          换一种节奏，
          <br />
          找一座<span>心安的小城。</span>
        </h1>
        <p className="hero-description">
          从温湿体感、三甲医疗、高铁联通到居住性价比与地方风物。
          <br />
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
          山川之间，自有日常
          <br />
          <small>EXPLORE A SLOWER LIFE</small>
        </span>
      </div>
    </section>
  )
}

export function CompareDock({
  items,
  onRemove,
  onOpenDrawer,
  onOpenFull,
}: {
  items: CountyItem[]
  onRemove: (item: CountyItem) => void
  onOpenDrawer: () => void
  onOpenFull: () => void
}) {
  return (
    <div className="compare-dock">
      <span>
        候选清单 <b>{items.length}/4</b>
      </span>
      <div className="flex flex-wrap gap-2">
        {items.map((it) => (
          <Button key={it.code} size="sm" variant="secondary" onClick={() => onRemove(it)}>
            {it.name}
            <X data-icon="inline-end" />
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onOpenDrawer}>
          侧栏速比
        </Button>
        <Button size="sm" onClick={onOpenFull}>
          <Maximize2 data-icon="inline-start" />
          全屏对比
        </Button>
      </div>
    </div>
  )
}

export function AppFooter() {
  return (
    <footer className="site-footer">
      <span>栖居 / 留一点时间，寻找喜欢的生活。</span>
      <span>公开数据辅助初筛 · 实地体验才能了解日常</span>
    </footer>
  )
}
