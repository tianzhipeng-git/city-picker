import { BookOpen, ExternalLink, X } from "lucide-react"
import type { CivDataSource, CivMapMeta } from "@/lib/civTypes"

export interface CivSourcesModalProps {
  meta: CivMapMeta
  onClose: () => void
}

const KIND_BADGE: Record<CivDataSource["kind"], { label: string; color: string }> = {
  existing: { label: "项目既有核心数据", color: "#6ad19e" },
  new_public_1: { label: "新增公开数据源 #1", color: "#5ec2f5" },
  new_public_2: { label: "新增公开数据源 #2", color: "#f2c649" },
}

export default function CivSourcesModal({ meta, onClose }: CivSourcesModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="华夏文明沙盘数据来源与归属"
      onClick={onClose}
      className="civ-animate-fade fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-4 backdrop-blur-[3px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="civ-panel civ-panel-ornate civ-animate-slide flex max-h-[82vh] w-[min(92vw,660px)] flex-col overflow-hidden p-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#c9a45c]/30 pb-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="size-5 text-[#ecd08e]" />
            <div>
              <h2 className="civ-title text-lg leading-none">数据来源与制图说明</h2>
              <p className="mt-1 text-xs text-[#b5a786]">
                {meta.projection.hexRadiusKm} km 等面积阿尔伯斯网格 ·{" "}
                {meta.hexCount.toLocaleString("zh-CN")} 六边形地块（{meta.landHexCount.toLocaleString("zh-CN")} 陆地）·{" "}
                {meta.countyCount.toLocaleString("zh-CN")} 县域 · {meta.cityCount} 代表城邦 ·{" "}
                {meta.wonderCount} 处奇观
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭数据源说明"
            className="civ-icon-btn"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="civ-scroll mt-3 space-y-2.5 overflow-y-auto pr-0.5">
          {meta.sourcesUsed.map((src) => {
            const badge = KIND_BADGE[src.kind]
            return (
              <div
                key={src.id}
                className="rounded-md border border-[#c9a45c]/26 bg-[#0b1623]/80 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="civ-heading text-sm">{src.name}</h3>
                  <span
                    className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      color: badge.color,
                      borderColor: `${badge.color}66`,
                      background: `${badge.color}1a`,
                    }}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#d9ceb1]">{src.description}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9b8f74]">
                  <span>归属：{src.attribution}</span>
                  {src.url && (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#ecd08e] hover:underline"
                    >
                      <span>查看出处</span>
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              </div>
            )
          })}

          <div className="rounded-md border border-[#c9a45c]/18 bg-[#09131f]/70 p-2.5 text-[11px] leading-relaxed text-[#b5a786]">
            六维“文明产出”（粮秣/工造/府库/格物/人文/栖居）均由栖居 2,978 县域真实统计指标与六维正交评分透明映射生成，仅用于空间格局洞察与跨城初筛。
          </div>
        </div>
      </div>
    </div>
  )
}
