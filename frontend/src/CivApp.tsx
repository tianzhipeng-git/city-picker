import { useRef } from "react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ErrorBoundary } from "@/components/ErrorBoundary"
import CivPage from "@/components/civ/CivPage"
import type { CivPersonaId } from "@/lib/civTypes"
import { civPersonaToMain, mainPersonaToCiv } from "@/lib/routing"

const CIV_PERSONA_IDS = new Set<CivPersonaId>([
  "balanced",
  "medical",
  "winter",
  "summer",
  "budget",
  "culture",
  "metro",
])

function readInitialCivPersona(): CivPersonaId {
  const raw = new URLSearchParams(location.search).get("persona")
  if (!raw) return "balanced"
  if (CIV_PERSONA_IDS.has(raw as CivPersonaId)) return raw as CivPersonaId
  return mainPersonaToCiv(raw)
}

function buildMainSiteUrl(persona: CivPersonaId, hash: string): string {
  const mainId = civPersonaToMain(persona)
  const search = mainId ? `?persona=${encodeURIComponent(mainId)}` : ""
  return `/${search}#${hash}`
}

export default function CivApp() {
  const initialPersona = readInitialCivPersona()
  const personaRef = useRef<CivPersonaId>(initialPersona)

  const handleExitCiv = () => {
    location.assign(buildMainSiteUrl(personaRef.current, "rank"))
  }

  const handleOpenCounty = (code: string) => {
    location.assign(buildMainSiteUrl(personaRef.current, `county/${encodeURIComponent(code)}`))
  }

  return (
    <TooltipProvider delayDuration={200}>
      <ErrorBoundary inline onReset={handleExitCiv} title="华夏文明沙盘加载异常">
        <CivPage
          initialPersona={initialPersona}
          onSyncPersona={(next) => {
            personaRef.current = next
          }}
          onOpenCounty={handleOpenCounty}
          onExitCiv={handleExitCiv}
        />
      </ErrorBoundary>
    </TooltipProvider>
  )
}
