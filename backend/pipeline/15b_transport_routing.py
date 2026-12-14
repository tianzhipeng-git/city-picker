"""Compute real driving-time routing and nearest highway-exit accessibility.

Outputs `data/processed/transport_routing.json` for all counties in
`data/city_picker.db`, using:
  1. OSM `highway=motorway_junction` nodes in China via QLever OSM Planet
     (cached at `data/raw/transport_routing/motorway_junctions.tsv`).
  2. Spatially clustered OSRM `/table/v1/driving/` requests with persistent
     JSONL caching (`data/raw/transport_routing/osrm_cache.jsonl`) and
     Valhalla `/sources_to_targets` fallback on batch failure.
"""

from __future__ import annotations

import json
import math
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import numpy as np
from sklearn.neighbors import BallTree

ROOT = Path(__file__).resolve().parents[2]
DB_PATH = ROOT / "data" / "city_picker.db"
RAIL_HUBS_PATH = ROOT / "data" / "processed" / "rail_hub_stats.json"
AIRPORT_HUBS_PATH = ROOT / "data" / "processed" / "airport_hub_stats.json"
CACHE_DIR = ROOT / "data" / "raw" / "transport_routing"
JUNCTIONS_TSV = CACHE_DIR / "motorway_junctions.tsv"
OSRM_CACHE_PATH = CACHE_DIR / "osrm_cache.jsonl"
OUTPUT_PATH = ROOT / "data" / "processed" / "transport_routing.json"

EARTH_RADIUS_KM = 6371.0088
HSR_RADIUS_KM = 180.0
RAIL_RADIUS_KM = 120.0
AIRPORT_RADIUS_KM = 250.0
MAX_SNAP_METERS = 30_000.0  # Reject open-ocean snaps (e.g. Nansha/Zhongsha)

MAX_SOURCES_PER_BATCH = 16
MAX_DESTS_PER_BATCH = 64
MAX_WORKERS = 2
REQUEST_DELAY_SEC = 0.25

OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving"
VALHALLA_MATRIX_URL = "https://valhalla1.openstreetmap.de/sources_to_targets"
QLEVER_URL = "https://qlever.dev/api/osm-planet"
QLEVER_JUNCTIONS_QUERY = """
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT ?lon ?lat WHERE {
  ?n osmkey:highway "motorway_junction" .
  ?n geo:hasGeometry/geo:asWKT ?geom .
  BIND(geof:longitude(?geom) AS ?lon)
  BIND(geof:latitude(?geom) AS ?lat)
  FILTER(?lon >= 73 && ?lon <= 136 && ?lat >= 18 && ?lat <= 54)
}
""".strip()


def _clean_num(val: float | None, digits: int) -> float | None:
    if val is None or not math.isfinite(val):
        return None
    return round(float(val), digits)


def fetch_or_load_junctions() -> list[tuple[str, float, float]]:
    """Return deduplicated list of (junc_id, lat, lng) for motorway junctions."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    if not JUNCTIONS_TSV.exists() or JUNCTIONS_TSV.stat().st_size < 1000:
        print("Fetching China highway=motorway_junction nodes from QLever...")
        with httpx.Client(timeout=90.0, follow_redirects=True) as client:
            resp = client.get(
                QLEVER_URL,
                params={"query": QLEVER_JUNCTIONS_QUERY},
                headers={"Accept": "text/tab-separated-values"},
            )
            resp.raise_for_status()
            JUNCTIONS_TSV.write_text(resp.text, encoding="utf-8")

    # Deduplicate nearby ramp nodes (~500m grid) so k=2 picks distinct exits.
    seen_cells: set[tuple[int, int]] = set()
    junctions: list[tuple[str, float, float]] = []
    with JUNCTIONS_TSV.open("r", encoding="utf-8") as f:
        header = next(f, "")
        if not header:
            raise RuntimeError("Empty motorway_junctions.tsv")
        for line in f:
            parts = line.strip().split("\t")
            if len(parts) < 2:
                continue
            lon, lat = float(parts[0]), float(parts[1])
            if not (math.isfinite(lat) and math.isfinite(lon)):
                continue
            cell = (round(lat * 200), round(lon * 200))  # ~0.005 deg (~500m)
            if cell in seen_cells:
                continue
            seen_cells.add(cell)
            jid = f"mwj_{lat:.4f}_{lon:.4f}"
            junctions.append((jid, lat, lon))
    print(f"Loaded {len(junctions)} deduplicated motorway junctions.")
    return junctions


def load_counties() -> list[dict[str, Any]]:
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT code, name, province_name, lat, lng FROM counties ORDER BY code"
    ).fetchall()
    conn.close()
    return [
        {"code": r[0], "name": r[1], "province": r[2], "lat": float(r[3]), "lng": float(r[4])}
        for r in rows
    ]


def load_hubs() -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    rail_data = json.loads(RAIL_HUBS_PATH.read_text(encoding="utf-8"))
    airport_data = json.loads(AIRPORT_HUBS_PATH.read_text(encoding="utf-8"))

    hsr_stations = [
        s for s in rail_data["stations"]
        if s.get("is_hsr") and math.isfinite(s["lat"]) and math.isfinite(s["lng"])
    ]
    conv_stations = [
        s for s in rail_data["stations"]
        if (not s.get("is_hsr") or (s.get("daily_total_trains", 0) > s.get("daily_hsr_trains", 0)))
        and math.isfinite(s["lat"]) and math.isfinite(s["lng"])
    ]
    airports = [
        a for a in airport_data["airports"]
        if math.isfinite(a["lat"]) and math.isfinite(a["lng"])
    ]
    print(
        f"Loaded hubs: {len(hsr_stations)} HSR, {len(conv_stations)} conv-rail, "
        f"{len(airports)} airports."
    )
    return hsr_stations, conv_stations, airports


def select_candidates(
    counties: list[dict[str, Any]],
    junctions: list[tuple[str, float, float]],
    hsr_stations: list[dict[str, Any]],
    conv_stations: list[dict[str, Any]],
    airports: list[dict[str, Any]],
) -> tuple[dict[str, dict[str, Any]], dict[str, tuple[float, float]]]:
    """Select candidate hubs & motorway junctions per county using BallTree."""
    c_rad = np.radians([(c["lat"], c["lng"]) for c in counties])

    j_tree = BallTree(np.radians([(j[1], j[2]) for j in junctions]), metric="haversine")
    hsr_tree = BallTree(np.radians([(s["lat"], s["lng"]) for s in hsr_stations]), metric="haversine")
    conv_tree = BallTree(np.radians([(s["lat"], s["lng"]) for s in conv_stations]), metric="haversine")
    air_tree = BallTree(np.radians([(a["lat"], a["lng"]) for a in airports]), metric="haversine")

    # k=2 nearest motorway junctions
    j_dists, j_idxs = j_tree.query(c_rad, k=2)

    # Radius queries for HSR, conv rail, airports
    hsr_idxs, hsr_dists = hsr_tree.query_radius(
        c_rad, r=HSR_RADIUS_KM / EARTH_RADIUS_KM, return_distance=True, sort_results=True
    )
    conv_idxs, conv_dists = conv_tree.query_radius(
        c_rad, r=RAIL_RADIUS_KM / EARTH_RADIUS_KM, return_distance=True, sort_results=True
    )
    air_idxs, air_dists = air_tree.query_radius(
        c_rad, r=AIRPORT_RADIUS_KM / EARTH_RADIUS_KM, return_distance=True, sort_results=True
    )

    dest_coords: dict[str, tuple[float, float]] = {}
    county_plan: dict[str, dict[str, Any]] = {}

    for i, c in enumerate(counties):
        code = c["code"]

        # 1. Motorway junctions (k=2)
        mw_cands = []
        for idx, rad in zip(j_idxs[i], j_dists[i]):
            jid, jlat, jlon = junctions[int(idx)]
            dest_coords[jid] = (jlat, jlon)
            mw_cands.append({"key": jid, "straight_km": float(rad * EARTH_RADIUS_KM)})

        # 2. HSR: 3 nearest + 2 best gravity-weighted remaining within 180km
        hsr_list = [
            (hsr_stations[int(idx)], float(rad * EARTH_RADIUS_KM))
            for idx, rad in zip(hsr_idxs[i], hsr_dists[i])
        ]
        chosen_hsr = hsr_list[:3]
        if len(hsr_list) > 3:
            rem = hsr_list[3:]
            rem.sort(
                key=lambda x: x[0].get("hub_weight", 0.5) * math.exp(-((x[1] / 80.0) ** 2)),
                reverse=True,
            )
            chosen_hsr.extend(rem[:2])
        chosen_hsr.sort(key=lambda x: x[1])
        hsr_cands = []
        for s, d_km in chosen_hsr:
            dkey = f"rail:{s['id']}"
            dest_coords[dkey] = (float(s["lat"]), float(s["lng"]))
            hsr_cands.append({"key": dkey, "id": s["id"], "name": s["name"], "straight_km": d_km})

        # 3. Conv rail: top 2 nearest within 120km
        conv_cands = []
        for idx, rad in list(zip(conv_idxs[i], conv_dists[i]))[:2]:
            s = conv_stations[int(idx)]
            dkey = f"rail:{s['id']}"
            dest_coords[dkey] = (float(s["lat"]), float(s["lng"]))
            conv_cands.append({
                "key": dkey,
                "id": s["id"],
                "name": s["name"],
                "straight_km": float(rad * EARTH_RADIUS_KM),
            })

        # 4. Airports: 2 nearest + 1 best gravity-weighted remaining within 250km
        air_list = [
            (airports[int(idx)], float(rad * EARTH_RADIUS_KM))
            for idx, rad in zip(air_idxs[i], air_dists[i])
        ]
        chosen_air = air_list[:2]
        if len(air_list) > 2:
            rem = air_list[2:]
            rem.sort(
                key=lambda x: x[0].get("hub_weight", 0.5) * math.exp(-((x[1] / 120.0) ** 2)),
                reverse=True,
            )
            chosen_air.extend(rem[:1])
        chosen_air.sort(key=lambda x: x[1])
        air_cands = []
        for a, d_km in chosen_air:
            dkey = f"air:{a['id']}"
            dest_coords[dkey] = (float(a["lat"]), float(a["lng"]))
            air_cands.append({"key": dkey, "id": a["id"], "name": a["name"], "straight_km": d_km})

        county_plan[code] = {
            "mw": mw_cands,
            "hsr": hsr_cands,
            "rail": conv_cands,
            "air": air_cands,
        }

    return county_plan, dest_coords


def load_cache() -> dict[str, tuple[float | None, float | None]]:
    cache: dict[str, tuple[float | None, float | None]] = {}
    if not OSRM_CACHE_PATH.exists():
        return cache
    with OSRM_CACHE_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            cache[rec["k"]] = (rec["t"], rec["d"])
    print(f"Loaded {len(cache)} cached O-D pairs from {OSRM_CACHE_PATH.name}.")
    return cache


def _query_osrm_batch(
    client: httpx.Client,
    sources: list[tuple[str, float, float]],
    dests: list[tuple[str, float, float]],
) -> dict[str, tuple[float | None, float | None]]:
    coords = ";".join(f"{lon:.5f},{lat:.5f}" for _, lat, lon in sources + dests)
    src_idx = ";".join(str(i) for i in range(len(sources)))
    dst_idx = ";".join(str(len(sources) + j) for j in range(len(dests)))
    url = f"{OSRM_TABLE_URL}/{coords}"
    params = {
        "sources": src_idx,
        "destinations": dst_idx,
        "annotations": "duration,distance",
    }
    resp = client.get(url, params=params)
    resp.raise_for_status()
    data = resp.json()
    if data.get("code") != "Ok":
        raise RuntimeError(f"OSRM error: {data.get('code')} {data.get('message')}")

    src_snaps = [s.get("distance", 0.0) for s in data.get("sources", [])]
    dst_snaps = [d.get("distance", 0.0) for d in data.get("destinations", [])]
    durations = data["durations"]
    distances = data["distances"]

    out: dict[str, tuple[float | None, float | None]] = {}
    for i, (scode, _, _) in enumerate(sources):
        src_bad = src_snaps[i] > MAX_SNAP_METERS if i < len(src_snaps) else False
        for j, (dkey, _, _) in enumerate(dests):
            dst_bad = dst_snaps[j] > MAX_SNAP_METERS if j < len(dst_snaps) else False
            dur = durations[i][j]
            dist = distances[i][j]
            if src_bad or dst_bad or dur is None or dist is None:
                out[f"{scode}|{dkey}"] = (None, None)
            else:
                out[f"{scode}|{dkey}"] = (float(dur), float(dist))
    return out


def _query_valhalla_fallback(
    client: httpx.Client,
    sources: list[tuple[str, float, float]],
    dests: list[tuple[str, float, float]],
) -> dict[str, tuple[float | None, float | None]]:
    out: dict[str, tuple[float | None, float | None]] = {}
    for s_start in range(0, len(sources), 8):
        s_chunk = sources[s_start : s_start + 8]
        for d_start in range(0, len(dests), 25):
            d_chunk = dests[d_start : d_start + 25]
            body = {
                "sources": [{"lat": lat, "lon": lon} for _, lat, lon in s_chunk],
                "targets": [{"lat": lat, "lon": lon} for _, lat, lon in d_chunk],
                "costing": "auto",
            }
            resp = client.post(VALHALLA_MATRIX_URL, json=body)
            resp.raise_for_status()
            mat = resp.json()["sources_to_targets"]
            for i, (scode, _, _) in enumerate(s_chunk):
                for j, (dkey, _, _) in enumerate(d_chunk):
                    cell = mat[i][j]
                    t_sec = cell.get("time")
                    d_km = cell.get("distance")
                    if t_sec is None or d_km is None:
                        out[f"{scode}|{dkey}"] = (None, None)
                    else:
                        out[f"{scode}|{dkey}"] = (float(t_sec), float(d_km) * 1000.0)
            time.sleep(0.3)
    return out


def build_batches(
    counties: list[dict[str, Any]],
    county_plan: dict[str, dict[str, Any]],
    dest_coords: dict[str, tuple[float, float]],
    cache: dict[str, tuple[float | None, float | None]],
) -> list[tuple[list[tuple[str, float, float]], list[tuple[str, float, float]]]]:
    """Sort counties into serpentine 1.5-deg lat bands and pack 16 per OSRM batch."""
    ordered = sorted(
        counties,
        key=lambda c: (
            int(math.floor(c["lat"] / 1.5)),
            c["lng"] if int(math.floor(c["lat"] / 1.5)) % 2 == 0 else -c["lng"],
        ),
    )

    batches: list[tuple[list[tuple[str, float, float]], list[tuple[str, float, float]]]] = []
    for start in range(0, len(ordered), MAX_SOURCES_PER_BATCH):
        chunk = ordered[start : start + MAX_SOURCES_PER_BATCH]
        needed_dests: set[str] = set()
        active_sources: list[tuple[str, float, float]] = []
        for c in chunk:
            code = c["code"]
            plan = county_plan[code]
            c_dests = (
                [x["key"] for x in plan["mw"]]
                + [x["key"] for x in plan["hsr"]]
                + [x["key"] for x in plan["rail"]]
                + [x["key"] for x in plan["air"]]
            )
            missing = [dk for dk in c_dests if f"{code}|{dk}" not in cache]
            if missing:
                active_sources.append((code, c["lat"], c["lng"]))
                needed_dests.update(missing)
        if not active_sources or not needed_dests:
            continue
        dest_list = [(dk, dest_coords[dk][0], dest_coords[dk][1]) for dk in sorted(needed_dests)]
        for d_start in range(0, len(dest_list), MAX_DESTS_PER_BATCH):
            batches.append((active_sources, dest_list[d_start : d_start + MAX_DESTS_PER_BATCH]))
    return batches


def run_routing(
    batches: list[tuple[list[tuple[str, float, float]], list[tuple[str, float, float]]]],
    cache: dict[str, tuple[float | None, float | None]],
) -> None:
    if not batches:
        print("All O-D pairs already cached!")
        return

    print(f"Dispatching {len(batches)} spatially clustered OSRM table batches...")
    lock = threading.Lock()
    done_count = 0
    fallback_count = 0
    t0 = time.time()

    def worker(batch: tuple[list[tuple[str, float, float]], list[tuple[str, float, float]]]) -> int:
        nonlocal done_count, fallback_count
        sources, dests = batch
        res: dict[str, tuple[float | None, float | None]] | None = None
        with httpx.Client(timeout=30.0) as client:
            for attempt in range(3):
                try:
                    time.sleep(REQUEST_DELAY_SEC)
                    res = _query_osrm_batch(client, sources, dests)
                    break
                except Exception as exc:
                    wait = 2.0 * (2**attempt)
                    if attempt == 2:
                        print(f"  OSRM batch failed ({exc}); trying Valhalla fallback...")
                    else:
                        time.sleep(wait)
            if res is None:
                try:
                    res = _query_valhalla_fallback(client, sources, dests)
                    with lock:
                        fallback_count += 1
                except Exception as exc:
                    print(f"  Valhalla fallback also failed ({exc}); marking batch null.")
                    res = {
                        f"{sc}|{dk}": (None, None)
                        for sc, _, _ in sources
                        for dk, _, _ in dests
                    }

        with lock:
            with OSRM_CACHE_PATH.open("a", encoding="utf-8") as f:
                for k, (t_sec, d_m) in res.items():
                    cache[k] = (t_sec, d_m)
                    f.write(json.dumps({"k": k, "t": t_sec, "d": d_m}) + "\n")
            done_count += 1
            if done_count % 25 == 0 or done_count == len(batches):
                elapsed = time.time() - t0
                rate = done_count / max(elapsed, 0.1)
                eta = (len(batches) - done_count) / max(rate, 0.01)
                print(
                    f"  Progress: {done_count}/{len(batches)} batches "
                    f"({elapsed:.0f}s elapsed, ETA {eta:.0f}s, valhalla_fallbacks={fallback_count})",
                    flush=True,
                )
        return len(res)

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = [pool.submit(worker, b) for b in batches]
        for fut in as_completed(futures):
            fut.result()


def assemble_output(
    counties: list[dict[str, Any]],
    county_plan: dict[str, dict[str, Any]],
    cache: dict[str, tuple[float | None, float | None]],
) -> dict[str, Any]:
    out_counties: dict[str, Any] = {}
    hw_ok = 0
    hsr_ok = 0
    rail_ok = 0
    air_ok = 0

    for c in counties:
        code = c["code"]
        plan = county_plan[code]

        # Best motorway junction (minimum drive_min among k=2 candidates)
        best_hw_min: float | None = None
        best_hw_km: float | None = None
        for mw in plan["mw"]:
            t_sec, d_m = cache.get(f"{code}|{mw['key']}", (None, None))
            if t_sec is not None and d_m is not None and math.isfinite(t_sec) and math.isfinite(d_m):
                d_min = t_sec / 60.0
                if best_hw_min is None or d_min < best_hw_min:
                    best_hw_min = d_min
                    best_hw_km = d_m / 1000.0
        if best_hw_min is not None:
            hw_ok += 1

        def format_cands(cands: list[dict[str, Any]]) -> list[dict[str, Any]]:
            items = []
            for cand in cands:
                t_sec, d_m = cache.get(f"{code}|{cand['key']}", (None, None))
                road_km = _clean_num(d_m / 1000.0, 2) if d_m is not None else None
                drive_min = _clean_num(t_sec / 60.0, 1) if t_sec is not None else None
                items.append({
                    "id": cand["id"],
                    "name": cand["name"],
                    "straight_km": _clean_num(cand["straight_km"], 2),
                    "road_km": road_km,
                    "drive_min": drive_min,
                })
            return items

        hsr_items = format_cands(plan["hsr"])
        rail_items = format_cands(plan["rail"])
        air_items = format_cands(plan["air"])

        if any(x["drive_min"] is not None for x in hsr_items):
            hsr_ok += 1
        if any(x["drive_min"] is not None for x in rail_items):
            rail_ok += 1
        if any(x["drive_min"] is not None for x in air_items):
            air_ok += 1

        out_counties[code] = {
            "highway_distance_km": _clean_num(best_hw_km, 2),
            "highway_drive_min": _clean_num(best_hw_min, 1),
            "hsr_candidates": hsr_items,
            "rail_candidates": rail_items,
            "airport_candidates": air_items,
        }

    total = len(counties)
    result = {
        "meta": {
            "engine": "osrm-public-table+qlever-motorway-junctions",
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "county_count": total,
            "coverage": {
                "highway_routed": hw_ok,
                "hsr_routed": hsr_ok,
                "rail_routed": rail_ok,
                "airport_routed": air_ok,
            },
        },
        "counties": out_counties,
    }
    OUTPUT_PATH.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    print(
        f"Wrote {OUTPUT_PATH} ({total} counties): "
        f"highway={hw_ok}/{total} ({100*hw_ok/total:.1f}%), "
        f"hsr={hsr_ok}/{total} ({100*hsr_ok/total:.1f}%), "
        f"rail={rail_ok}/{total} ({100*rail_ok/total:.1f}%), "
        f"airport={air_ok}/{total} ({100*air_ok/total:.1f}%)."
    )
    return result


def main() -> None:
    junctions = fetch_or_load_junctions()
    counties = load_counties()
    hsr_stations, conv_stations, airports = load_hubs()
    county_plan, dest_coords = select_candidates(
        counties, junctions, hsr_stations, conv_stations, airports
    )
    cache = load_cache()
    batches = build_batches(counties, county_plan, dest_coords, cache)
    run_routing(batches, cache)
    assemble_output(counties, county_plan, cache)


if __name__ == "__main__":
    main()
