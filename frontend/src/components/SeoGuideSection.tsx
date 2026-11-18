import { useEffect } from "react"
import { Badge } from "@/components/ui/badge"
import type { MetaInfo } from "@/lib/api"
import { PERSONAS, type Weights } from "@/lib/filters"
import { SIX_DIMENSIONS } from "@/lib/metrics"

const DEFAULT_TITLE = "栖居 · 养老城市选择器与躺平小城六维评分 | 中国县域康养旅居探索"
const DEFAULT_DESCRIPTION =
  "栖居是中国县域养老城市选择器与躺平城市评分工具，覆盖全国 2,978 个县级宜居小城。内置常年康养定居、低成本躺平、冬季南飞避寒、夏季清凉避暑、山水古村旅居五大默认生活画像，基于六维正交公开数据客观探索康养旅居与避寒避暑目的地。"

export interface DocumentSeoOptions {
  county?: {
    name: string
    province_name: string
    city_name: string
    lying_index: number | null
  } | null
  isCompare?: boolean
  personaLabel?: string
  disabled?: boolean
}

function setMetaContent(selector: string, content: string) {
  const el = document.querySelector<HTMLMetaElement>(selector)
  if (el) el.setAttribute("content", content)
}

// oxlint-disable-next-line react/only-export-components
export function useDocumentSeo(opts: DocumentSeoOptions): void {
  const countyName = opts.county?.name
  const provinceName = opts.county?.province_name
  const cityName = opts.county?.city_name
  const lyingIndex = opts.county?.lying_index ?? null
  const isCompare = Boolean(opts.isCompare)
  const personaLabel = opts.personaLabel
  const disabled = Boolean(opts.disabled)

  useEffect(() => {
    if (disabled) return
    let title = DEFAULT_TITLE
    let description = DEFAULT_DESCRIPTION

    if (countyName) {
      const region = [provinceName, cityName].filter(Boolean).join("·")
      const scoreText = lyingIndex != null && Number.isFinite(lyingIndex) ? ` ${lyingIndex.toFixed(1)}分` : ""
      title = `${countyName}${region ? `（${region}）` : ""}宜居养老与躺平六维评分${scoreText} | 栖居`
      description = `查看${provinceName ?? ""}${cityName ?? ""}${countyName}的六维正交城市评分：涵盖温湿呼吸体感、三甲医院距离、高铁机场联通、县域二手房均价、山水非遗风物与自然灾害低暴露度数据。`
    } else if (isCompare) {
      title = "候选小城六维横向对比 · 养老与躺平城市选择器 | 栖居"
      description =
        "横向对比多座中国县域小城的六维正交评分、冬夏体感气温、县域房价、三甲医疗与高铁可达性，辅助养老康养与低成本躺平决策。"
    } else if (personaLabel && personaLabel !== "常年康养定居") {
      title = `栖居 · ${personaLabel}小城推荐 | 养老城市选择器与躺平六维评分`
    }

    document.title = title
    setMetaContent('meta[name="description"]', description)
    setMetaContent('meta[property="og:title"]', title)
    setMetaContent('meta[property="og:description"]', description)
    setMetaContent('meta[name="twitter:title"]', title)
    setMetaContent('meta[name="twitter:description"]', description)
  }, [countyName, provinceName, cityName, lyingIndex, isCompare, personaLabel, disabled])
}

function topWeightSummary(weights: Weights): string {
  return [...SIX_DIMENSIONS]
    .sort((a, b) => weights[b.weightKey as keyof Weights] - weights[a.weightKey as keyof Weights])
    .slice(0, 2)
    .map((d) => `${d.short} ${Math.round(weights[d.weightKey as keyof Weights] * 100)}%`)
    .join(" · ")
}

export function SeoGuideSection({
  meta,
  onSelectPersona,
}: {
  meta: MetaInfo | null
  onSelectPersona?: (personaId: string) => void
}) {
  const totalCount = meta?.total?.toLocaleString("zh-CN") ?? "2,978"
  const paretoCount = meta?.pareto_count?.toLocaleString("zh-CN") ?? "501"
  const clusterCount = meta?.clusters?.length ?? 7

  return (
    <section
      aria-labelledby="seo-guide-title"
      className="mt-10 border-t border-border pt-10 flex flex-col gap-8"
    >
      <div className="max-w-3xl">
        <p className="eyebrow">METHODOLOGY &amp; LIFESTYLE GUIDE</p>
        <h2 id="seo-guide-title" className="font-serif text-2xl text-foreground">
          养老城市选择器与躺平小城六维评分指南
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed">
          栖居收录全国 {totalCount} 个县、县级市、市辖区与旗的多源公开数据，归纳出 {clusterCount}{" "}
          类客观生活原型与 {paretoCount}{" "}
          个无明显短板的帕累托前沿小城。无论你在寻找退休后的常年康养定居地、数字游民低成本躺平小城，还是冬夏候鸟式的避寒避暑旅居目的地，都可以按真实生活权重自由组合筛选。
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-foreground">五大默认生活偏好画像</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {PERSONAS.map((p) => {
            const seasonTag =
              p.climate_mode === "winter" ? "冬季避寒" : p.climate_mode === "summer" ? "夏季避暑" : "全年均衡"
            const content = (
              <>
                <div className="flex items-center justify-between gap-2 w-full">
                  <strong className="text-sm font-medium text-foreground">{p.label}</strong>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {seasonTag}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{p.note}</p>
                <span className="text-[11px] text-primary font-medium mt-auto pt-1">
                  侧重：{topWeightSummary(p.weights)}
                </span>
              </>
            )

            if (onSelectPersona) {
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPersona(p.id)
                    document.querySelector(".preference-intro")?.scrollIntoView({ behavior: "smooth", block: "nearest" })
                  }}
                  className="flex flex-col items-start text-left gap-2 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/60 hover:bg-secondary/40"
                >
                  {content}
                </button>
              )
            }

            return (
              <article
                key={p.id}
                className="flex flex-col items-start gap-2 rounded-xl border border-border bg-card p-3.5"
              >
                {content}
              </article>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-foreground">六维正交躺平与养老城市评分体系</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {SIX_DIMENSIONS.map((d) => (
            <article
              key={d.scoreKey}
              className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4"
            >
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[11px] text-primary border-primary/30">
                  {d.short}
                </Badge>
                <h4 className="text-sm font-medium text-foreground">{d.label}</h4>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{d.hint}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card/70 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-muted-foreground leading-relaxed">
        <div>
          <strong className="text-foreground block mb-1">缺失不补零 · 权重自动重分配</strong>
          部分县域若缺乏二手房挂牌样本，系统仅在有实测值的维度上按比例归一计算匹配分，避免把“未收录”误判为低分。
        </div>
        <div>
          <strong className="text-foreground block mb-1">帕累托前沿与七类生活原型</strong>
          结合多维无支配前沿算法与无监督聚类，客观呈现高原清凉净空、华南暖冬湿润、低纬温和常春等差异化宜居小城。
        </div>
        <div>
          <strong className="text-foreground block mb-1">数据辅助初筛 · 实地验证日常</strong>
          公开指标能高效过滤极端湿冷、高海拔缺氧或医疗盲区；定居养老或长期躺平前，建议在最冷或最热月份实地小住体验。
        </div>
      </div>
    </section>
  )
}
