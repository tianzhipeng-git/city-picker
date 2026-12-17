import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App.tsx"
import { ErrorBoundary } from "./components/ErrorBoundary.tsx"
import { buildCivMapUrl, isLegacyCivHash } from "./lib/routing.ts"

if (isLegacyCivHash(location.hash)) {
  const persona = new URLSearchParams(location.search).get("persona") ?? undefined
  location.replace(buildCivMapUrl(persona))
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}
