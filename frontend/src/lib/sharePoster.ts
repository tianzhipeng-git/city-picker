import { CLIMATE_MODES, type ClimateMode } from "@/lib/filters"
import type { CountyItem } from "@/lib/api"
import { SIX_DIMENSIONS, climateScoreByMode, fmtMetric } from "@/lib/metrics"

export type SharePosterPayload =
  | {
      kind: "county"
      detail: CountyItem
      currentScore: number | null
      personaLabel?: string
      climateMode: ClimateMode
      shareUrl: string
    }
  | {
      kind: "ranking"
      personaLabel: string
      climateLabel: string
      filterSummary?: string
      total: number
      items: CountyItem[]
      climateMode: ClimateMode
      shareUrl: string
    }

const W = 600
const H = 800
const SCALE = 2 // 1200x1600 (3:4 retina PNG)
const SANS = "'Geist Variable', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif"
const SERIF = "'Songti SC', 'Noto Serif SC', 'STSong', Georgia, serif"

const C = {
  paper: "#f7f8f4", paperTint: "#eef2ea", card: "#ffffff", cardBorder: "#e0e6dd",
  subtleBg: "#fafbf8", subtleBorder: "#e5ebe2", primary: "#24644f", primarySoft: "#e8eee6",
  primaryBorder: "#bfd3c7", ink: "#1b2420", inkSec: "#375b4d", muted: "#6f7d74",
  divider: "#e4eae1", paretoBg: "#fef6e4", paretoFg: "#854d0e", paretoBorder: "#f1d48b",
} as const

const fmtUnit = (key: string, v: number | null | undefined, unit: string) => {
  const s = fmtMetric(key, v)
  return s === "—" || s === "未收录" ? s : `${s}${unit}`
}
const fmtTemp = (v: number | null | undefined) => fmtUnit("temp_annual", v, "°C")
const fmtDist = (v: number | null | undefined) => fmtUnit("hsr_distance_km", v, "km")
const formatShortCost = (item: CountyItem) =>
  item.housing_price_county != null
    ? `${fmtMetric("housing_price_county", item.housing_price_county)}元/㎡`
    : item.cost_tier || (item.housing_price_city != null ? `属地市${fmtMetric("housing_price_city", item.housing_price_city)}元/㎡` : "成本待补")

export function getSharePosterTitle(payload: SharePosterPayload): string {
  return payload.kind === "county"
    ? `${payload.detail.province_name}-${payload.detail.name}`
    : `${payload.personaLabel}-理想小城榜单`
}

export function buildShareCopyText(payload: SharePosterPayload): string {
  const hashtags = "#养老城市选择器 #躺平小城 #宜居城市 #县域探索"
  if (payload.kind === "county") {
    const d = payload.detail
    const modeLabel = CLIMATE_MODES.find((m) => m.value === payload.climateMode)?.label || "全年均衡"
    const score = fmtMetric("weighted_index", payload.currentScore ?? d.weighted_index ?? d.lying_index)
    const base = fmtMetric("lying_index", d.lying_index)
    const tags = d.insight_tags?.length ? ` · ${d.insight_tags.slice(0, 4).join(" / ")}` : ""
    return [
      `📍 栖居小城图鉴｜${d.province_name}·${d.city_name}·${d.name}`,
      `🌿 偏好匹配 ${score} 分（康养基准 ${base} 分 · ${modeLabel}）${tags}`,
      `🌡️ 1月 ${fmtTemp(d.temp_jan)} / 7月 ${fmtTemp(d.temp_jul)}｜舒适期 ${fmtUnit("comfort_days", d.comfort_days, "天")}｜PM2.5 ${fmtUnit("pm25_chap", d.pm25_chap ?? d.pm25_annual, "μg/m³")}`,
      `🏡 居住成本 ${formatShortCost(d)}｜高铁 ${fmtDist(d.hsr_distance_km)}｜三甲 ${fmtDist(d.tertiary_hospital_km)}`,
      `🔗 查看六维评分详情：${payload.shareUrl}`,
      hashtags,
    ].join("\n")
  }
  const topLines = payload.items.slice(0, 6).map((it, i) => {
    const sc = fmtMetric("weighted_index", it.weighted_index ?? it.lying_index)
    return `${i + 1}. ${it.name}（${it.province_name}·${it.city_name}）${sc}分｜1月${fmtTemp(it.temp_jan)}/7月${fmtTemp(it.temp_jul)}｜${formatShortCost(it)}`
  })
  return [
    `📋 栖居 · 我的理想小城偏好榜单｜${payload.personaLabel} · ${payload.climateLabel}`,
    `全国共匹配 ${payload.total} 座县域小城${payload.filterSummary ? `（${payload.filterSummary}）` : ""}：`,
    ...topLines,
    `🔗 定制你的专属养老与躺平小城榜单：${payload.shareUrl}`,
    hashtags,
  ].join("\n")
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

function txt(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left", maxW?: number): number {
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = "middle"
  let out = str
  if (maxW && ctx.measureText(out).width > maxW) {
    let lo = 1, hi = out.length
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if (ctx.measureText(`${out.slice(0, mid)}…`).width <= maxW) lo = mid
      else hi = mid - 1
    }
    out = `${out.slice(0, lo)}…`
  }
  ctx.fillText(out, x, y)
  return Math.ceil(ctx.measureText(out).width)
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, bg: string, fg: string, border?: string, h = 22, fontSize = 11, padX = 9): number {
  ctx.font = `500 ${fontSize}px ${SANS}`
  const w = Math.ceil(ctx.measureText(label).width + padX * 2)
  box(ctx, x, y, w, h, h / 2, bg, border)
  txt(ctx, label, x + padX, y + h / 2 + 0.5, `500 ${fontSize}px ${SANS}`, fg)
  return w
}

function drawShell(ctx: CanvasRenderingContext2D, subtitle: string, rightPill: string) {
  ctx.fillStyle = C.paper
  ctx.fillRect(0, 0, W, H)
  const grad = ctx.createLinearGradient(0, 0, W, 220)
  grad.addColorStop(0, C.paperTint)
  grad.addColorStop(1, "rgba(247, 248, 244, 0)")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, 220)

  ctx.save()
  ctx.shadowColor = "rgba(36, 60, 54, 0.06)"
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 6
  box(ctx, 26, 24, 548, 752, 22, C.card, C.cardBorder)
  ctx.restore()

  txt(ctx, "栖居", 48, 58, `700 21px ${SERIF}`, C.primary)
  ctx.strokeStyle = C.cardBorder
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(102, 48)
  ctx.lineTo(102, 68)
  ctx.stroke()
  txt(ctx, subtitle, 114, 58.5, `500 12px ${SANS}`, C.muted)

  ctx.font = `500 11px ${SANS}`
  const rw = Math.ceil(ctx.measureText(rightPill).width + 20)
  pill(ctx, 552 - rw, 47, rightPill, C.primarySoft, C.primary, C.primaryBorder, 22, 11, 10)

  ctx.strokeStyle = C.divider
  ctx.beginPath()
  ctx.moveTo(48, 84)
  ctx.lineTo(552, 84)
  ctx.moveTo(48, 718)
  ctx.lineTo(552, 718)
  ctx.stroke()

  txt(ctx, "公开数据六维正交评分 · 探索适合你的心安小城", 48, 746, `400 11.5px ${SANS}`, C.muted)
  const domain = "city-picker.anyfile.top"
  ctx.font = `600 11.5px ${SANS}`
  const dw = Math.ceil(ctx.measureText(domain).width + 22)
  pill(ctx, 552 - dw, 734, domain, C.primarySoft, C.primary, undefined, 24, 11.5, 11)
}

function drawHexagonRadar(ctx: CanvasRenderingContext2D, detail: CountyItem, climateMode: ClimateMode) {
  const modeShort = CLIMATE_MODES.find((m) => m.value === climateMode)?.label || "全年均衡"
  box(ctx, 48, 246, 504, 266, 16, C.subtleBg, C.subtleBorder)
  txt(ctx, "六维正交能力雷达", 64, 268, `600 12.5px ${SANS}`, C.ink)
  txt(ctx, `气候口径：${modeShort} · 0–100 分位标准化`, 536, 268, `400 11px ${SANS}`, C.muted, "right")

  const cx = 300
  const cy = 390
  const R = 78
  const angles = SIX_DIMENSIONS.map((_, i) => -Math.PI / 2 + (i * Math.PI) / 3)

  for (const ratio of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath()
    angles.forEach((a, i) => {
      const x = cx + Math.cos(a) * R * ratio
      const y = cy + Math.sin(a) * R * ratio
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
    ctx.strokeStyle = ratio === 1 ? "#cbd6c7" : "#e2e8df"
    ctx.lineWidth = ratio === 1 ? 1.2 : 1
    ctx.stroke()
  }

  ctx.strokeStyle = "#dfe6dc"
  ctx.lineWidth = 1
  angles.forEach((a) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
    ctx.stroke()
  })

  const values = SIX_DIMENSIONS.map((dim) =>
    dim.scoreKey === "score_climate" ? climateScoreByMode(detail, climateMode) : (detail[dim.scoreKey] as number | null),
  )

  ctx.beginPath()
  values.forEach((val, i) => {
    const norm = val == null || Number.isNaN(val) ? 0 : Math.max(0.06, Math.min(1, val / 100))
    const x = cx + Math.cos(angles[i]) * R * norm
    const y = cy + Math.sin(angles[i]) * R * norm
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.fillStyle = "rgba(36, 100, 79, 0.20)"
  ctx.fill()
  ctx.strokeStyle = C.primary
  ctx.lineWidth = 2.2
  ctx.stroke()

  SIX_DIMENSIONS.forEach((dim, i) => {
    const val = values[i]
    const norm = val == null || Number.isNaN(val) ? 0 : Math.max(0.06, Math.min(1, val / 100))
    const cos = Math.cos(angles[i])
    const sin = Math.sin(angles[i])
    ctx.beginPath()
    ctx.arc(cx + cos * R * norm, cy + sin * R * norm, 3.8, 0, Math.PI * 2)
    ctx.fillStyle = val == null ? C.muted : C.primary
    ctx.fill()
    ctx.strokeStyle = "#ffffff"
    ctx.lineWidth = 1.5
    ctx.stroke()

    const lx = cx + cos * (R + (Math.abs(cos) > 0.4 ? 16 : 0))
    const ly = cy + sin * (R + (Math.abs(sin) > 0.8 ? 18 : 6))
    const align: CanvasTextAlign = Math.abs(cos) < 0.25 ? "center" : cos > 0 ? "left" : "right"
    const shortTitle =
      dim.scoreKey === "score_climate"
        ? climateMode === "winter" ? "冬季避寒" : climateMode === "summer" ? "夏季避暑" : "气候体感"
        : dim.label.slice(0, 5)
    txt(ctx, `${shortTitle} ${fmtMetric(dim.scoreKey, val)}`, lx, ly, `500 11.5px ${SANS}`, C.inkSec, align)
  })
}

function drawCountyPoster(ctx: CanvasRenderingContext2D, payload: Extract<SharePosterPayload, { kind: "county" }>) {
  const { detail: d, currentScore, personaLabel, climateMode } = payload
  const modeLabel = CLIMATE_MODES.find((m) => m.value === climateMode)?.label || "全年均衡"
  drawShell(ctx, "养老与躺平小城图鉴", personaLabel ? `${personaLabel} · ${modeLabel}` : `气候口径 · ${modeLabel}`)

  let bx = 48 + txt(ctx, `${d.province_name} · ${d.city_name}`, 48, 108, `500 12.5px ${SANS}`, C.muted) + 10
  bx += pill(ctx, bx, 97, d.type, C.subtleBg, C.inkSec, C.cardBorder) + 6
  if (d.cluster_name && bx < 430) {
    const label = d.cluster_name.length > 10 ? `${d.cluster_name.slice(0, 9)}…` : d.cluster_name
    bx += pill(ctx, bx, 97, label, C.subtleBg, C.inkSec, C.cardBorder) + 6
  }
  if (d.is_pareto === 1 && bx < 470) pill(ctx, bx, 97, "✦ 帕累托前沿", C.paretoBg, C.paretoFg, C.paretoBorder)

  const nameSize = d.name.length > 9 ? 22 : d.name.length > 6 ? 27 : 34
  txt(ctx, d.name, 48, 152, `700 ${nameSize}px ${SERIF}`, C.ink, "left", 332)

  const tags = (d.insight_tags ?? []).slice(0, 4)
  if (tags.length > 0) {
    let tx = 48
    for (const tag of tags) {
      ctx.font = `500 11px ${SANS}`
      if (tx + ctx.measureText(tag).width + 20 > 384) break
      tx += pill(ctx, tx, 188, tag, C.primarySoft, C.primary, C.primaryBorder) + 6
    }
  } else {
    txt(ctx, `行政区划代码 ${d.code}`, 48, 199, `400 12px ${SANS}`, C.muted)
  }

  box(ctx, 396, 128, 156, 98, 14, "#f2f6f1", C.primaryBorder)
  txt(ctx, "当前偏好匹配分", 412, 148, `500 11px ${SANS}`, C.muted)
  txt(ctx, fmtMetric("weighted_index", currentScore ?? d.weighted_index ?? d.lying_index), 412, 180, `700 34px ${SANS}`, C.primary)
  txt(ctx, `康养基准 ${fmtMetric("lying_index", d.lying_index)} 分`, 412, 209, `500 11px ${SANS}`, C.inkSec)

  drawHexagonRadar(ctx, d, climateMode)

  const cards = [
    ["冬夏均温与舒适期", `1月 ${fmtTemp(d.temp_jan)} / 7月 ${fmtTemp(d.temp_jul)}`, `舒适天数 ${fmtUnit("comfort_days", d.comfort_days, " 天/年")} · 年均 ${fmtTemp(d.temp_annual)}`],
    ["呼吸质量与驻地海拔", `PM2.5 ${fmtUnit("pm25_chap", d.pm25_chap ?? d.pm25_annual, " μg/m³")}`, `海拔 ${fmtUnit("elevation_m", d.elevation_m, " m")}${d.aqi_good_days != null ? ` · 优良 ${fmtMetric("aqi_good_days", d.aqi_good_days)} 天` : ""}`],
    [
      "居住成本参考",
      d.housing_price_county != null ? `${fmtMetric("housing_price_county", d.housing_price_county)} 元/㎡` : d.cost_tier || "成本待补",
      d.housing_price_county != null ? `县域二手房均价${d.cost_tier ? ` · ${d.cost_tier}` : ""}` : `区域成本分档${d.housing_price_city != null ? ` · 属地市 ${fmtMetric("housing_price_city", d.housing_price_city)}元/㎡` : ""}`,
    ],
    ["高铁与三甲医疗距离", `高铁 ${fmtDist(d.hsr_distance_km)} · 三甲 ${fmtDist(d.tertiary_hospital_km)}`, `${d.nearest_hsr_name ? `近${d.nearest_hsr_name}` : "最近高铁直线"} · ${d.tertiary_hospitals ? `本县三甲 ${d.tertiary_hospitals} 家` : d.nearest_tertiary_hospital || "最近三甲直线"}`],
  ] as const

  cards.forEach(([title, main, sub], idx) => {
    const x = 48 + (idx % 2) * 258
    const y = 526 + Math.floor(idx / 2) * 88
    box(ctx, x, y, 246, 76, 13, C.subtleBg, C.subtleBorder)
    txt(ctx, title, x + 14, y + 18, `500 10.5px ${SANS}`, C.muted)
    txt(ctx, main, x + 14, y + 41, `600 15px ${SANS}`, C.ink, "left", 218)
    txt(ctx, sub, x + 14, y + 61, `400 10.5px ${SANS}`, C.muted, "left", 218)
  })
}

function drawRankingPoster(ctx: CanvasRenderingContext2D, payload: Extract<SharePosterPayload, { kind: "ranking" }>) {
  drawShell(ctx, "我的理想小城偏好榜单", `共匹配 ${payload.total.toLocaleString("zh-CN")} 城`)

  box(ctx, 48, 98, 504, 78, 14, "#f2f6f1", C.primaryBorder)
  txt(ctx, `画像：${payload.personaLabel}`, 64, 123, `700 19px ${SERIF}`, C.ink, "left", 340)
  const climateTag = `气候口径 · ${payload.climateLabel}`
  ctx.font = `500 11px ${SANS}`
  const cw = Math.ceil(ctx.measureText(climateTag).width + 20)
  pill(ctx, 536 - cw, 112, climateTag, "#ffffff", C.primary, C.primaryBorder)

  const summary = payload.filterSummary || "六维正交公开数据加权排序 · 兼顾气候呼吸、三甲医疗、交通、居住成本与风物安全"
  txt(ctx, summary, 64, 153, `400 11.5px ${SANS}`, C.inkSec, "left", 472)

  const top = payload.items.slice(0, 6)
  if (top.length === 0) {
    box(ctx, 48, 196, 504, 140, 14, C.subtleBg, C.subtleBorder)
    txt(ctx, "当前筛选条件下暂无匹配县域", 300, 266, `500 14px ${SANS}`, C.muted, "center")
    return
  }

  top.forEach((item, idx) => {
    const y = 192 + idx * 85
    box(ctx, 48, y, 504, 75, 13, idx === 0 ? "#f4f8f3" : C.subtleBg, idx === 0 ? C.primaryBorder : C.subtleBorder)
    const isPodium = idx < 3
    box(ctx, 60, y + 16, 36, 43, 9, isPodium ? C.primary : C.primarySoft)
    txt(ctx, `#${idx + 1}`, 78, y + 38, `700 14px ${SANS}`, isPodium ? "#ffffff" : C.primary, "center")

    const nw = txt(ctx, item.name, 108, y + 26, `700 16.5px ${SERIF}`, C.ink, "left", 165)
    const lw = txt(ctx, `${item.province_name} · ${item.city_name}`, 116 + nw, y + 26.5, `400 11.5px ${SANS}`, C.muted, "left", 150)
    const tag = item.insight_tags?.[0] || (item.is_pareto === 1 ? "帕累托前沿" : "")
    const tagX = 124 + nw + lw
    if (tag && tagX < 395) pill(ctx, tagX, y + 16, tag.slice(0, 8), C.primarySoft, C.primary, undefined, 20, 10, 7)

    const line = `1月 ${fmtTemp(item.temp_jan)} / 7月 ${fmtTemp(item.temp_jul)}  ·  ${formatShortCost(item)}  ·  高铁 ${fmtDist(item.hsr_distance_km)}`
    txt(ctx, line, 108, y + 52, `400 11.5px ${SANS}`, C.inkSec, "left", 356)
    txt(ctx, fmtMetric("weighted_index", item.weighted_index ?? item.lying_index), 538, y + 31, `700 22px ${SANS}`, C.primary, "right")
    txt(ctx, "匹配分", 538, y + 53, `400 10px ${SANS}`, C.muted, "right")
  })
}

export async function renderSharePosterBlob(payload: SharePosterPayload): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 400))])
  }
  const canvas = document.createElement("canvas")
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("浏览器不支持 Canvas 绘图")
  ctx.scale(SCALE, SCALE)
  if (payload.kind === "county") drawCountyPoster(ctx, payload)
  else drawRankingPoster(ctx, payload)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("生成分享海报失败"))), "image/png")
  })
}
