import {
  CIV_SPRITE_ATLAS_SIZE,
  CIV_SPRITE_ATLAS_URL,
  CIV_SPRITE_RECTS,
  type CivSpriteId,
} from "@/components/civ/civSpriteManifest"

export interface CivSpritePreviewProps {
  spriteId: CivSpriteId
  size?: number
  className?: string
  label?: string
}

export default function CivSpritePreview({
  spriteId,
  size = 56,
  className = "",
  label,
}: CivSpritePreviewProps) {
  const rect = CIV_SPRITE_RECTS[spriteId]
  if (!rect || rect.w <= 0 || rect.h <= 0) return null

  const scale = size / Math.max(rect.w, rect.h)
  const dw = rect.w * scale
  const dh = rect.h * scale

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <span
        style={{
          display: "block",
          width: `${dw}px`,
          height: `${dh}px`,
          backgroundImage: `url("${CIV_SPRITE_ATLAS_URL}")`,
          backgroundRepeat: "no-repeat",
          backgroundSize: `${CIV_SPRITE_ATLAS_SIZE.width * scale}px ${CIV_SPRITE_ATLAS_SIZE.height * scale}px`,
          backgroundPosition: `${-rect.x * scale}px ${-rect.y * scale}px`,
          filter: "drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55))",
        }}
      />
    </span>
  )
}
