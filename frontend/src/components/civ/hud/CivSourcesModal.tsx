import { BookOpen, ExternalLink, X } from "lucide-react"
import type { CivMapMeta } from "@/lib/civTypes"

export interface CivSourcesModalProps {
  meta: CivMapMeta
  onClose: () => void
}

const EXTERNAL_LINKS = [
  { label: "Natural Earth 地理底图", url: "https://www.naturalearthdata.com/" },
  { label: "联合国教科文组织 · 中国世界遗产", url: "https://whc.unesco.org/en/statesparties/cn" },
] as const

export default function CivSourcesModal({ meta, onClose }: CivSourcesModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="华夏文明沙盘地图说明"
      onClick={onClose}
      className="civ-animate-fade fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-2 backdrop-blur-[3px] md:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="civ-panel civ-panel-ornate civ-animate-slide flex max-h-[calc(100dvh-16px)] w-full flex-col overflow-hidden p-3 md:max-h-[82vh] md:w-[min(92vw,520px)] md:p-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#c9a45c]/30 pb-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="size-5 text-[#ecd08e]" />
            <div>
              <h2 className="civ-title text-lg leading-none">地图说明</h2>
              <p className="mt-1 text-xs text-[#b5a786]">
                {meta.projection.hexRadiusKm} km 六边形网格 · {meta.landHexCount.toLocaleString("zh-CN")} 陆地格 ·{" "}
                {meta.countyCount.toLocaleString("zh-CN")} 县域 · {meta.cityCount} 代表城 · {meta.wonderCount} 处地标
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭" className="civ-icon-btn">
            <X className="size-4" />
          </button>
        </div>

        <div className="civ-scroll mt-3 space-y-3 overflow-y-auto pr-0.5 text-sm leading-relaxed text-[#d9ceb1]">
          <p>
            这是栖居主站的<strong className="font-semibold text-[#ecd08e]">游戏化地图视图</strong>
            ：用六边形把中国县级生活指标、地形与河流叠在一起，方便按区域浏览和对比，并不是真实比例尺的政区图。
          </p>
          <p>
            格子上看到的宜居度、气候、房价、交通等数字，与主站列表用的是同一套全国县域统计与六维评分；山河、岸线、主要江河来自公开地理资料；地图上的奇观与名城点位选自常见公开名录，仅作游览标注。
          </p>
          <p className="text-xs text-[#b5a786]">
            沙盘里的「文明产出」等称谓是界面比喻，数值仍由真实指标换算而来，仅供探索与初筛，不构成行政、医疗或投资建议。更完整的指标定义与更新说明请回到主站「数据说明」页查看。
          </p>

          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-[#c9a45c]/18 pt-3 text-xs">
            <a
              href="#sources"
              onClick={onClose}
              className="text-[#ecd08e] hover:underline"
            >
              主站数据说明
            </a>
            {EXTERNAL_LINKS.map((item) => (
              <a
                key={item.url}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#ecd08e] hover:underline"
              >
                {item.label}
                <ExternalLink className="size-3 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
