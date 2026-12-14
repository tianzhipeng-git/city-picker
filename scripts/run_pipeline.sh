#!/usr/bin/env bash
# Incremental entry points; existing SQLite is retained.
set -euo pipefail
cd "$(dirname "$0")/../backend"
mode="${1:-enrich}"

apply_phase4_step() {
  local step_num="$1"
  uv run python - "$step_num" <<'PY'
import importlib.util, sys
from pathlib import Path
from app.db import connection, init_db, log_step

sys.path.insert(0, str(Path("pipeline").resolve()))
init_db()

def load_mod(pattern: str):
    path = next(Path("pipeline").glob(pattern))
    spec = importlib.util.spec_from_file_location(path.stem, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return path.stem, mod

mode = sys.argv[1]
patterns = ["11_*.py"] if mode == "11" else ["12_*.py", "13_*.py", "14_*.py", "15_*.py"]
for pat in patterns:
    stem, mod = load_mod(pat)
    with connection() as conn:
        res = mod.apply_to_db(conn)
    log_step(stem, f"已入库 {res if res else '完成'}")
    print(f"[apply] {stem}: {res}", flush=True)

if mode != "11":
    with connection() as conn:
        conn.execute("UPDATE counties SET population = COALESCE(population, pop_census7) WHERE population IS NULL")
PY
}

checkpoint_wal() {
  uv run python -c "from app.db import get_conn; c=get_conn(); c.execute('PRAGMA wal_checkpoint(TRUNCATE)'); c.close()"
}

export_static() {
  uv run python pipeline/export_static.py "$@"
}

build_civ_map() {
  uv run python pipeline/build_civ_map.py "$@"
}

case "$mode" in
  bootstrap)
    uv run python pipeline/01_fetch_divisions.py
    uv run python pipeline/02_fetch_wikidata.py
    uv run python pipeline/02b_city_coord_fallback.py
    uv run python pipeline/03b_fetch_climate_meteostat.py
    uv run python pipeline/04_compute_metrics.py
    checkpoint_wal
    export_static
    build_civ_map
    ;;
  enrich)
    apply_phase4_step 11
    uv run python pipeline/03b_fetch_climate_meteostat.py
    uv run python pipeline/07_fetch_earthquakes.py
    uv run python pipeline/08_fetch_airports.py
    uv run python pipeline/09_fetch_heritage.py
    uv run python pipeline/10_import_official.py fixtures/official.json
    apply_phase4_step 12_15
    uv run python pipeline/04_compute_metrics.py
    checkpoint_wal
    export_static
    build_civ_map
    ;;
  apply_phase4)
    apply_phase4_step 11
    uv run python pipeline/03b_fetch_climate_meteostat.py
    uv run python pipeline/07_fetch_earthquakes.py
    uv run python pipeline/08_fetch_airports.py
    apply_phase4_step 12_15
    uv run python pipeline/04_compute_metrics.py
    checkpoint_wal
    export_static
    build_civ_map
    ;;
  score_and_mine)
    uv run python pipeline/03b_fetch_climate_meteostat.py
    uv run python pipeline/04_compute_metrics.py
    checkpoint_wal
    export_static
    build_civ_map
    ;;
  export)
    shift
    export_static "$@"
    build_civ_map
    ;;
  civ_map)
    shift
    build_civ_map "$@"
    ;;
  fetch_phase4)
    uv run python pipeline/11_fetch_geo_elevation.py
    uv run python pipeline/12_fetch_air_climate.py --skip-aq
    uv run python pipeline/13_fetch_housing_socio.py --skip-remote
    uv run python pipeline/14_fetch_rail_medical.py
    uv run python pipeline/15_fetch_culture_disaster.py
    ;;
  climate_only)
    shift
    uv run python pipeline/03_fetch_climate.py "$@"
    uv run python pipeline/04_compute_metrics.py
    checkpoint_wal
    export_static
    build_civ_map
    ;;
  legacy_poi)
    uv run python pipeline/05_fetch_poi_wikidata.py
    uv run python pipeline/06b_retry_osm.py
    ;;
  *) echo 'Usage: run_pipeline.sh [bootstrap|enrich|apply_phase4|score_and_mine|export|civ_map|fetch_phase4|climate_only [--limit N] [--codes CODE,...]|legacy_poi]' >&2; exit 2 ;;
esac
