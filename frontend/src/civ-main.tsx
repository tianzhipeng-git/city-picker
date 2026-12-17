import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import CivApp from "./CivApp.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CivApp />
  </StrictMode>,
)
