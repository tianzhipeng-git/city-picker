import { useEffect, useState } from "react"
import { CIV_SPRITE_ATLAS_URL } from "./civSpriteManifest"

export interface CivSpriteAtlasState {
  image: HTMLImageElement | null
  ready: boolean
  failed: boolean
}

let cachedImage: HTMLImageElement | null = null
let cachedStatus: "idle" | "loading" | "ready" | "failed" = "idle"
let loadPromise: Promise<HTMLImageElement | null> | null = null
const listeners = new Set<() => void>()

function notifyListeners(): void {
  for (const fn of listeners) fn()
}

/** Synchronously read the cached sprite atlas image (null while loading or on failure). */
export function getCivSpriteAtlasImage(): HTMLImageElement | null {
  return cachedStatus === "ready" ? cachedImage : null
}

/** Preload the 2.5D Civ VI WebP sprite atlas once per browser session. */
export function preloadCivSpriteAtlas(): Promise<HTMLImageElement | null> {
  if (cachedStatus === "ready") return Promise.resolve(cachedImage)
  if (cachedStatus === "failed") return Promise.resolve(null)
  if (loadPromise) return loadPromise
  if (typeof Image === "undefined") return Promise.resolve(null)

  cachedStatus = "loading"
  loadPromise = new Promise((resolve) => {
    const img = new Image()
    img.decoding = "async"
    img.onload = () => {
      cachedImage = img
      cachedStatus = "ready"
      notifyListeners()
      resolve(img)
    }
    img.onerror = () => {
      cachedImage = null
      cachedStatus = "failed"
      notifyListeners()
      resolve(null)
    }
    img.src = CIV_SPRITE_ATLAS_URL
  })
  return loadPromise
}

/** React hook that triggers a single re-render once the 2.5D WebP sprite atlas is ready. */
export function useCivSpriteAtlas(): CivSpriteAtlasState {
  const [, setTick] = useState(0)

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1)
    listeners.add(onChange)
    if (cachedStatus === "idle") {
      void preloadCivSpriteAtlas()
    }
    return () => {
      listeners.delete(onChange)
    }
  }, [])

  return {
    image: cachedStatus === "ready" ? cachedImage : null,
    ready: cachedStatus === "ready",
    failed: cachedStatus === "failed",
  }
}
