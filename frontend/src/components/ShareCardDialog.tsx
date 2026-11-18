import { useEffect, useMemo, useState, type ComponentProps } from "react"
import { Check, Copy, Download, Image as ImageIcon, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { buildShareCopyText, getSharePosterTitle, renderSharePosterBlob, type SharePosterPayload } from "@/lib/sharePoster"

export type { SharePosterPayload }

export interface ShareCardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  payload: SharePosterPayload
}

export interface SharePosterButtonProps {
  payload: SharePosterPayload
  label?: string
  variant?: ComponentProps<typeof Button>["variant"]
  size?: ComponentProps<typeof Button>["size"]
  className?: string
  disabled?: boolean
}

type FeedbackState =
  | { kind: "idle" }
  | { kind: "ok"; target: "download" | "image" | "text" | "share"; message: string }
  | { kind: "error"; message: string }

function canSystemShareImage(blob: Blob | null, fileName: string): boolean {
  if (!blob || typeof navigator === "undefined") return false
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false
  try {
    const file = new File([blob], fileName, { type: "image/png" })
    return navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

export function ShareCardDialog({ open, onOpenChange, payload }: ShareCardDialogProps) {
  const [renderState, setRenderState] = useState<{
    payload: SharePosterPayload
    blob?: Blob
    url?: string
    error?: string
  } | null>(null)
  const [feedback, setFeedback] = useState<FeedbackState>({ kind: "idle" })

  const activePayload = useMemo<SharePosterPayload>(() => {
    if (!open) return payload
    const liveUrl = payload.shareUrl || (typeof window !== "undefined" ? window.location.href : "https://city-picker.anyfile.top/")
    return { ...payload, shareUrl: liveUrl }
  }, [open, payload])

  const current = renderState?.payload === activePayload ? renderState : null
  const posterBlob = current?.blob ?? null
  const posterUrl = current?.url ?? ""
  const renderError = current?.error ?? ""
  const rendering = open && !current

  const posterTitle = getSharePosterTitle(activePayload)
  const fileName = `栖居-${posterTitle}.png`
  const copyText = useMemo(() => buildShareCopyText(activePayload), [activePayload])
  const supportsNativeFileShare = useMemo(
    () => canSystemShareImage(posterBlob, fileName),
    [posterBlob, fileName],
  )

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let createdUrl = ""

    renderSharePosterBlob(activePayload)
      .then((blob) => {
        if (cancelled) return
        createdUrl = URL.createObjectURL(blob)
        setRenderState({ payload: activePayload, blob, url: createdUrl })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setRenderState({
          payload: activePayload,
          error: err instanceof Error ? err.message : "生成分享海报失败",
        })
      })

    return () => {
      cancelled = true
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [open, activePayload])

  const flashFeedback = (next: FeedbackState) => {
    setFeedback(next)
    window.setTimeout(() => {
      setFeedback((prev) => (prev === next ? { kind: "idle" } : prev))
    }, 2600)
  }

  const handleDownload = () => {
    if (!posterUrl) return
    const a = document.createElement("a")
    a.href = posterUrl
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    flashFeedback({ kind: "ok", target: "download", message: `已保存 ${fileName}` })
  }

  const handleCopyImage = async () => {
    if (!posterBlob) return
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      flashFeedback({ kind: "error", message: "当前浏览器不支持直接复制图片，请点击「保存海报图片」" })
      return
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": posterBlob })])
      flashFeedback({ kind: "ok", target: "image", message: "海报图片已复制，可直接粘贴到微信 / 小红书 / 即刻 / X" })
    } catch {
      flashFeedback({ kind: "error", message: "复制图片受浏览器权限限制，请使用「保存海报图片」" })
    }
  }

  const handleSystemShare = async () => {
    if (!posterBlob) return
    try {
      const file = new File([posterBlob], fileName, { type: "image/png" })
      await navigator.share({
        files: [file],
        title: `栖居 · ${posterTitle}`,
        text: copyText,
        url: activePayload.shareUrl,
      })
      flashFeedback({ kind: "ok", target: "share", message: "已唤起系统带图分享" })
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") return
      flashFeedback({ kind: "error", message: "系统分享未完成，可保存图片或复制文案分享" })
    }
  }

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(copyText)
      flashFeedback({ kind: "ok", target: "text", message: "已复制社媒分享文案与链接" })
    } catch {
      flashFeedback({ kind: "error", message: "复制失败，请手动长按或全选下方文案复制" })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[740px]">
        <DialogHeader>
          <DialogTitle>
            {activePayload.kind === "county" ? `分享「${activePayload.detail.name}」小城图鉴卡片` : "分享我的理想小城偏好榜单"}
          </DialogTitle>
          <DialogDescription>
            自动生成 3:4 高清图文海报与社媒推荐文案，适合发往小红书、微信朋友圈、微博、即刻或 X
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-6 flex items-center justify-center rounded-xl border bg-muted/40 p-3 min-h-[300px]">
            {rendering ? (
              <Skeleton className="w-full max-w-[255px] aspect-3/4 rounded-lg" />
            ) : renderError ? (
              <p className="text-xs text-destructive text-center px-4">{renderError}</p>
            ) : posterUrl ? (
              <img
                src={posterUrl}
                alt={`栖居分享海报：${posterTitle}`}
                className="w-full max-w-[265px] aspect-3/4 rounded-lg border shadow-sm object-contain bg-white"
              />
            ) : null}
          </div>

          <div className="md:col-span-6 flex flex-col gap-3 min-w-0">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">推荐配文预览（可全选复制）</span>
              <textarea
                readOnly
                value={copyText}
                rows={7}
                aria-label="社交媒体分享文案预览"
                onFocus={(e) => e.currentTarget.select()}
                className="w-full resize-none rounded-xl border bg-muted/30 p-3 text-xs leading-5 text-foreground outline-none focus-visible:border-ring"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button onClick={handleDownload} disabled={!posterUrl || rendering} className="w-full">
                {feedback.kind === "ok" && feedback.target === "download" ? (
                  <Check data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <Download data-icon="inline-start" aria-hidden="true" />
                )}
                保存海报图片
              </Button>

              <Button variant="secondary" onClick={handleCopyImage} disabled={!posterBlob || rendering} className="w-full">
                {feedback.kind === "ok" && feedback.target === "image" ? (
                  <Check data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <ImageIcon data-icon="inline-start" aria-hidden="true" />
                )}
                复制图片
              </Button>

              {supportsNativeFileShare && (
                <Button variant="outline" onClick={handleSystemShare} disabled={!posterBlob || rendering} className="w-full sm:col-span-2">
                  <Share2 data-icon="inline-start" aria-hidden="true" />
                  系统带图分享
                </Button>
              )}

              <Button variant="outline" onClick={handleCopyText} className="w-full sm:col-span-2">
                {feedback.kind === "ok" && feedback.target === "text" ? (
                  <Check data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <Copy data-icon="inline-start" aria-hidden="true" />
                )}
                复制分享文案与链接
              </Button>
            </div>

            {feedback.kind !== "idle" && (
              <p
                role="status"
                className={
                  feedback.kind === "ok"
                    ? "text-xs text-primary font-medium leading-4"
                    : "text-xs text-destructive leading-4"
                }
              >
                {feedback.message}
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function SharePosterButton({
  payload, label = "生成带图海报", variant = "outline", size = "sm", className, disabled,
}: SharePosterButtonProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} disabled={disabled} onClick={() => setOpen(true)}>
        <Share2 data-icon="inline-start" aria-hidden="true" />
        {label}
      </Button>
      {open && <ShareCardDialog open={open} onOpenChange={setOpen} payload={payload} />}
    </>
  )
}

export default ShareCardDialog
