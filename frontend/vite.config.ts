import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": process.env.VITE_DEV_API_PROXY || "http://localhost:8100",
    },
  },
  build: {
    target: "es2022",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|clsx|tailwind-merge|class-variance-authority)[\\/]/,
              priority: 30,
            },
            {
              name: "vendor-map",
              test: /[\\/]node_modules[\\/](leaflet|react-leaflet|@react-leaflet)[\\/]/,
              priority: 20,
              entriesAware: true,
            },
            {
              name: "vendor-charts",
              test: /[\\/]node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/,
              priority: 20,
              entriesAware: true,
            },
          ],
        },
      },
    },
  },
})
