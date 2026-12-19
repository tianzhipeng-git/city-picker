import { Compass, Dices, Hexagon, Maximize2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { CountyItem, MetaInfo } from "@/lib/api"

export function AppHeader({
  onNavigateHome,
  civHref,
}: {
  onNavigateHome: () => void
  civHref?: string
}) {
  return (
    <header className="site-header">
      <a
        href="#rank"
        className="brand group"
        onClick={(e) => {
          e.preventDefault()
          onNavigateHome()
        }}
      >
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary/[0.09] text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
          <Compass size={20} strokeWidth={1.9} />
        </span>
        <strong>栖居</strong>
        <span className="brand-sub">养老与躺平小城探索</span>
      </a>
      <div className="flex items-center gap-2.5">
        {civHref && (
          <a
            href={civHref}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c9a45c]/70 bg-gradient-to-b from-[#25374b] to-[#142130] px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#ecd08e] shadow-sm transition-all hover:border-[#ecd08e] hover:from-[#304760] hover:to-[#1b2c40] hover:text-[#faf3df]"
            title="进入文明游戏风中国六边形地图"
          >
            <Hexagon className="size-3.5 text-[#f2c649]" aria-hidden="true" />
            文明游戏风地图
          </a>
        )}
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
        <p className="eyebrow hidden sm:block">A PLACE TO CALL YOUR OWN · 中国县域康养与躺平选择器</p>
        <h1>
          换一种节奏，找一座<span>心安的小城。</span>
        </h1>
        <p className="hero-description hidden sm:block">
          汇集全国县域温湿体感、三甲医疗、高铁联通、居住房价与山水风物，基于可溯源公开数据与六维正交评分，帮你轻松筛出理想的养老、躺平与候鸟旅居目的地。
        </p>

        {/* 移动端精简元信息 + 摇一签单行布局 */}
        <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
          <p className="text-[11px] tabular-nums text-foreground/75">
            <strong className="font-semibold text-foreground">{meta?.total.toLocaleString("zh-CN") ?? "2,978"}</strong> 县域 · 6维评分 ·{" "}
            <strong className="font-semibold text-primary">{meta?.pareto_count?.toLocaleString("zh-CN") ?? "609"}</strong> 前沿
          </p>
          <Button
            size="sm"
            onClick={onOpenRandomDraw}
            className="h-7 shrink-0 gap-1.5 rounded-full px-3 text-[11px] font-medium shadow-xs"
          >
            <Dices className="size-3.5" aria-hidden="true" />
            摇一签
          </Button>
        </div>

        {/* 桌面端统计与 CTA */}
        <div className="mt-5 hidden flex-wrap items-center gap-x-7 gap-y-4 sm:flex">
          <div className="hero-stats">
            <div>
              <strong className="tabular-nums">{meta?.total.toLocaleString("zh-CN") ?? "2,978"}</strong>
              <span>县域目的地</span>
            </div>
            <div className="border-l border-border/90 pl-6">
              <strong>6 维</strong>
              <span>正交宜居评分</span>
            </div>
            <div className="border-l border-border/90 pl-6">
              <strong className="tabular-nums">{meta?.pareto_count?.toLocaleString("zh-CN") ?? "609"}</strong>
              <span>帕累托前沿小城</span>
            </div>
          </div>

          <Button
            onClick={onOpenRandomDraw}
            className="h-9 gap-2 rounded-full px-4.5 text-xs font-medium shadow-xs sm:text-[13px]"
          >
            <Dices className="size-4" aria-hidden="true" />
            摇一签 · 偶遇一城
          </Button>
        </div>
      </div>

      {/* 现代青绿山水矢量题图 */}
      <div className="hero-art" aria-hidden="true">
        <svg
          viewBox="0 0 640 320"
          preserveAspectRatio="xMidYMid slice"
          className="block size-full"
        >
          <defs>
            <linearGradient id="qiju-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e8efe3" />
              <stop offset="58%" stopColor="#d7e4d4" />
              <stop offset="100%" stopColor="#bfd3c4" />
            </linearGradient>
            <radialGradient id="qiju-sun" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fbf2d0" stopOpacity="0.98" />
              <stop offset="55%" stopColor="#f5e6ba" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#f5e6ba" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="qiju-m1" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a7c0ae" />
              <stop offset="100%" stopColor="#8eab97" />
            </linearGradient>
            <linearGradient id="qiju-m2" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6c957e" />
              <stop offset="100%" stopColor="#527d67" />
            </linearGradient>
            <linearGradient id="qiju-m3" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#356953" />
              <stop offset="100%" stopColor="#244f3e" />
            </linearGradient>
            <linearGradient id="qiju-mist" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#eef3ea" stopOpacity="0" />
              <stop offset="60%" stopColor="#eef3ea" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#eef3ea" stopOpacity="0" />
            </linearGradient>
          </defs>

          <rect width="640" height="320" fill="url(#qiju-sky)" />
          <circle cx="476" cy="82" r="88" fill="url(#qiju-sun)" />
          <circle cx="476" cy="82" r="34" fill="#faf1cf" opacity="0.95" />

          {/* 远山 */}
          <path
            d="M-20 220 C80 148, 175 118, 280 156 C385 192, 465 98, 575 130 C615 142, 645 154, 660 162 L660 320 L-20 320 Z"
            fill="url(#qiju-m1)"
          />
          {/* 轻岚云带 */}
          <rect x="0" y="150" width="640" height="68" fill="url(#qiju-mist)" />

          {/* 中景青黛山脊 */}
          <path
            d="M-20 184 C78 136, 152 146, 248 202 C336 252, 438 164, 540 184 C595 195, 635 208, 660 218 L660 320 L-20 320 Z"
            fill="url(#qiju-m2)"
          />
          {/* 近景深松青 */}
          <path
            d="M120 320 C225 236, 330 222, 446 250 C525 268, 588 228, 660 214 L660 320 Z"
            fill="url(#qiju-m3)"
          />
          {/* 水面微澜 */}
          <g stroke="#eef4ea" strokeOpacity="0.22" strokeWidth="1.2">
            <line x1="28" y1="252" x2="210" y2="252" />
            <line x1="76" y1="268" x2="288" y2="268" />
            <line x1="150" y1="284" x2="368" y2="284" />
            <line x1="242" y1="300" x2="462" y2="300" />
          </g>
        </svg>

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
      <span className="shrink-0 font-medium text-foreground">
        候选清单 <b className="ml-0.5 tabular-nums text-primary">{items.length}/4</b>
      </span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) => (
          <Button
            key={it.code}
            size="sm"
            variant="secondary"
            className="h-7 rounded-full px-2.5 text-xs"
            onClick={() => onRemove(it)}
          >
            {it.name}
            <X data-icon="inline-end" />
          </Button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" size="sm" className="h-8 rounded-lg" onClick={onOpenDrawer}>
          侧栏速比
        </Button>
        <Button size="sm" className="h-8 rounded-lg" onClick={onOpenFull}>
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
