# Qiju · County Livability Explorer

> Find the small towns across China's **2,978 county-level destinations** that genuinely fit you — scored by climate, healthcare, transport, cost of living, local character, and natural safety.

Qiju is an open-source data explorer for county-level livability in China. An offline Python + SQLite pipeline collects multi-source data, computes a six-dimension weighted score and clustering, and exports pure static JSON. The web app is a React + Vite single-page application hosted on Cloudflare Workers Static Assets — with no server-side runtime.

**Live: <https://city-picker.anyfile.top>**

[中文说明 →](README.md)

---

## ✨ Highlights

- **Five living personas**: year-round wellness retirement, low-cost slow living, winter escape to the south, cool summer retreat, and landscape / ancient-village travel. Custom six-dimension weights with real-time recompute for annual / winter / summer climate modes.
- **Fine-grained filtering**: search by province, city, county or division code; filter by temperature, housing price, distance to high-speed rail / airport / top-tier (3A) hospitals, elevation, air quality and natural hazards, with Pareto-frontier and county-cluster filters.
- **Side-by-side comparison**: compare up to four counties at once; filters and weights sync into the URL for one-click sharing and restore.
- **Visualizations**: a map view linked to the current filters and weighted index; a stats page with national distributions and a PCA cluster chart.
- **County detail**: monthly climate curves, climate-similar and "affordable-swap" recommendations, individual observations and source links.
- **Data transparency**: a sources page reporting real coverage, periods, spatial scope and caveats for 28 data sources; missing values are shown as "—".
- **Civilization sandbox**: the `#civ` Civ VI–style China hex map — see the dedicated section below.

---

## 🏛 Civilization VI–Style China Map (`#civ`) — the flagship new experience

**Open: <https://city-picker.anyfile.top/#civ>**

This is not an ordinary map view — it projects every county into a playable, re-skinnable, "one more turn" Civilization VI–style hex board of China. It is a standalone full-screen experience: the address bar keeps only `#civ` and drops the main site's filter query.

### A real board built from China's terrain
- **25 km equal-area hex grid** built on a **China Albers Equal-Area Conic projection**, so every hex covers the same ground area and high-latitude distortion is avoided.
- **2,978 counties → 354 city-states**, projected onto hexes by their real geographic coordinates.
- **42 wonders**: the Great Wall, Forbidden City, Potala Palace, Terracotta Army, Dunhuang grottoes, dams, pagodas and mountains — placed by historical era and category.
- **21 corridors**: HSR backbones, regional rail and Silk Road routes, drawn as strategic lanes along real station-to-city paths.
- **15 rivers + 32 provincial regions**, with rivers and borders drawn along hex edges.

### Ten "strategic lenses" to reskin the board
Terrain, climate, GDP / housing price, culture, transport, healthcare, safety and population lenses flip the board into a real-time heatmap — the geographic pattern of any dimension at a glance.

### Seven "victory" personas
Balanced, winter, summer, budget, wellness, culture and metro modes each use their own yield weights and six-dimension score weights to re-lay city highlights, yield badges and recommended city-states.

### A council of four advisors
Domestic, Economic, Cultural and Defense advisors derive from real county metrics to recommend a lens, give a summary and rank top city-states.

### Yields, city-states and inspection
- Six Civ-style yields (food / production / gold / science / culture / appeal) derived from real indicators — climate comfort, clean air, GDP, infrastructure, healthcare access, heritage and A-grade scenic sites.
- Each city-state carries a Civ VI–style tier (capital / metropolis / city / town), a population badge, 1–4 specialty districts, a flavor epithet ("Land of Abundance", "Winter Spring City") and tags.
- A **city-state explorer**, **legend and layer toggles**, and a **single-city inspector**: click a city to see terrain, yields, wonders and metrics at a glance.
- Victory personas in the sandbox sync one-way with the main site's personas (metro / wellness bonuses apply only in the sandbox).

### Implementation notes
- Pure **Canvas 2D** layered rendering (terrain, rivers and borders, yield icons, city-states, wonders, corridors) with hand-drawn sprite sheets and a lazy texture cache for smooth zoom / pan.
- A **columnar** `civ-map.json` bundle stores per-hex metrics as parallel arrays, sharply reducing size and speeding up front-end parsing.
- A componentized HUD (top bar, lens dock, inspector, advisors, city explorer, sources modal) and a dedicated theme system — about 5,400 lines under `civ/`.

---

## 🏗 Architecture

```
        ┌──────────────────────── offline data pipeline ────────────────────────┐
        │  backend/pipeline/*  multi-source collection (divisions / Wikidata /  │
        │  climate / POI / housing / earthquakes / airports / heritage / rail,  │
        │  medical / culture-disaster …) → SQLite (data/city_picker.db)          │
        │  → six-dimension scoring & clustering (04_compute_metrics.py)          │
        │  → static export (export_static.py → frontend/public/data/*.json)      │
        │  → civ sandbox bundle (build_civ_map.py → civ-map.json)                │
        └───────────────────────────────────────────────────────────────────────┘
                                     │  static JSON
                                     ▼
        ┌───────────────────── pure-static web SPA ──────────────────────┐
        │  frontend/ (React + TypeScript + Vite)                          │
        │  static query & weighting engine lib/staticDb.ts · civ/ sandbox │
        └─────────────────────────────────────────────────────────────────┘
                                     │  build output frontend/dist
                                     ▼
        ┌─────────────── Cloudflare Workers Static Assets ───────────────┐
        │  wrangler.jsonc  → https://city-picker.anyfile.top              │
        └────────────────────────────────────────────────────────────────┘
```

All data work is offline; production serves only the built static assets — zero server-runtime cost, naturally cacheable and elastically scalable.

---

## 🚀 Quick Start

**Requirements**: Python 3.12+, [uv](https://docs.astral.sh/uv/), Node 22+, pnpm.

```sh
# 1. Export front-end static data from the local SQLite (data/city_picker.db)
bash scripts/run_pipeline.sh export

# 2. Start the front-end dev server (http://localhost:5173)
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

> This repo does not commit `data/` (the SQLite master DB and raw cache) or `frontend/public/data/` (exported static JSON); generate them locally.

If you have no `data/city_picker.db` yet, first run `bash scripts/run_pipeline.sh bootstrap` then `bash scripts/run_pipeline.sh enrich` (each step auto-refreshes the static data via `export_static.py`).

---

## 🔧 Offline Data Pipeline

```sh
# Recompute scores / clusters and re-export static JSON only
bash scripts/run_pipeline.sh score_and_mine

# Export static JSON from the current SQLite only (atomically replaces frontend/public/data/)
bash scripts/run_pipeline.sh export

# Build the civ sandbox bundle only (outputs frontend/public/data/civ-map.json; needs SQLite)
bash scripts/run_pipeline.sh civ_map

# Incrementally fetch external sources, recompute metrics and export
bash scripts/run_pipeline.sh enrich

# Fetch ERA5 climate for specific counties or a limited batch, then export
bash scripts/run_pipeline.sh climate_only --codes 530581,532901 --limit 8
```

---

## 🧱 Project Layout

```
backend/
  app/             SQLite access, six-dimension scoring & metric defs, source catalog & coverage
  pipeline/        multi-source collection + scoring/clustering + static export + civ map builder
  fixtures/        sourced official samples, wonders and province-border patch fixtures
  tests/           scoring, missing-aware weighting, hazards, DB rollback & export-consistency tests
frontend/
  src/             React SPA: lib/ static query & weighting engine, components/ views
  src/components/civ/   Civ VI–style China map (Canvas rendering / HUD / map interactions)
  public/civ-assets/    sandbox sprite sheets & decorations (committed)
  public/data/     exported static bundles (not committed; run export or civ_map before deploy)
scripts/           run_pipeline.sh and other orchestration scripts
docs/              design, data-source survey and deployment docs
wrangler.jsonc     Cloudflare Workers Static Assets routes and custom-domain config
```

---

## ✅ Verify

```sh
cd backend
uv run python -m unittest discover -s tests -v

cd ../frontend
pnpm lint
pnpm build
```

---

## ☁️ Build & Deploy

Production runs on **Cloudflare Workers Static Assets** (`wrangler.jsonc`, pure static hosting, no server runtime), bound to the custom domain `https://city-picker.anyfile.top`.

```sh
# Build the front-end (including copying the frontend/public/data/ bundle)
cd frontend && pnpm build

# Deploy to Cloudflare Workers Static Assets
cd .. && wrangler deploy
```

---

## 📊 Data Sources

The project integrates **28 public data sources** (ERA5 / Open-Meteo climate, ChinaHighPM2.5 air quality, Wikidata POI, high-speed rail and airports, top-tier hospitals, housing and socio-economics, World Heritage and 5A/4A scenic sites, traditional villages, geographical-indication products, and more). Each is documented on the in-app "Sources" page with coverage, period, spatial scope and caveats. Missing values are shown as "—" — never fabricated. See [`docs/data_sources_survey.md`](docs/data_sources_survey.md) and [`docs/scoring_and_mining_design.md`](docs/scoring_and_mining_design.md).

---

## 🔒 Repository & Sensitive-Data Policy

This repository **does not commit** any large, regenerable or private content. `.gitignore` excludes:

- `data/` — the SQLite master DB and raw collection cache;
- `frontend/public/data/`, `frontend/dist/` — exported static data and build output;
- `backend/.venv/` and all `node_modules/`;
- `promo/`, `civ-promo/` — Remotion promo-video projects (large rendered textures and audio, kept local only);
- `.env`, `.DS_Store`, logs and caches.

The repository contains no API keys, passwords or private keys.

---

## 📜 License & Credits

- The Civ VI–style map is an **homage** built independently and is not affiliated with Firaxis / 2K; game names and trademarks belong to their respective owners.
- Source data remains the property of each provider, used under its respective open license with attribution.
- Promo sound effects are from [Freesound](https://freesound.org/) (see credits inside `promo/`; those files are not committed).

Issues and pull requests are welcome.
