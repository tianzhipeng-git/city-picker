import { ArrowRight, Compass, Dices, Hexagon, Maximize2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { CountyItem, MetaInfo } from "@/lib/api"

export function AppHeader({
  onNavigateHome,
  onNavigateSources,
  onNavigateCiv,
}: {
  onNavigateHome: () => void
  onNavigateSources: () => void
  onNavigateCiv?: () => void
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
        <span>养老与躺平小城探索</span>
      </a>
      <div className="flex items-center gap-2.5">
        {onNavigateCiv && (
          <a
            href="#civ"
            onClick={(e) => {
              e.preventDefault()
              onNavigateCiv()
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c9a45c]/70 bg-gradient-to-b from-[#25374b] to-[#142130] px-3 py-1.5 text-xs font-semibold tracking-wide text-[#ecd08e] shadow-sm transition-all hover:border-[#ecd08e] hover:from-[#304760] hover:to-[#1b2c40] hover:text-[#faf3df]"
            title="进入文明 VI 风格中国六边形沙盘地图"
          >
            <Hexagon className="size-3.5 text-[#f2c649]" aria-hidden="true" />
            文明地图
          </a>
        )}
        <Badge variant="outline" className="hidden sm:inline-flex">县域六维评分计划</Badge>
        <Button variant="ghost" size="sm" onClick={onNavigateSources}>
          数据说明 <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
    </header>
  )
}

export function HeroBanner({
  meta,
  onOpenRandomDraw,
}: {
  meta: MetaInfo | null
  onOpenRandomDraw: () => void
}) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow">A PLACE TO CALL YOUR OWN · 养老与躺平小城选择器</p>
        <h1>
          换一种节奏，
          <br />
          找一座<span>心安的小城。</span>
        </h1>
        <p className="hero-description">
          面向养老康养、低成本躺平与避寒避暑旅居，汇集温湿体感、三甲医疗、高铁联通、居住房价与地方风物。
          <br />
          基于可溯源公开数据、五大默认生活画像与六维城市评分，靠近适合你的宜居县域日常。
        </p>
        <div className="hero-stats">
          <div>
            <strong>{meta?.total.toLocaleString() ?? "2,978"}</strong>
            <span>个县域宜居目的地</span>
          </div>
          <div>
            <strong>6 维</strong>
            <span>正交养老与躺平评分</span>
          </div>
          <div>
            <strong>{meta?.pareto_count ?? 501}</strong>
            <span>{meta?.pareto_count != null ? "个帕累托前沿小城" : "类客观生活原型"}</span>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button onClick={onOpenRandomDraw} className="gap-2 rounded-full px-5 shadow-sm">
            <Dices className="size-4" aria-hidden="true" />
            摇一签 · 随机偶遇一城
          </Button>
          <span className="text-[11px] text-muted-foreground">拿不定主意？把下一站交给缘分</span>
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
      <span>栖居 · 养老城市选择器与躺平小城六维评分 / 留一点时间，寻找喜欢的生活。</span>
      <span>覆盖养老康养、低成本躺平与避寒避暑旅居 · 公开数据辅助初筛，实地体验方知日常</span>
    </footer>
  )
}
