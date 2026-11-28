"""Build the Civilization VI-style China hex map static bundle (25 km high-density + columnar JSON)."""

from __future__ import annotations

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import sqlite3
import sys
import time
from typing import Any

import numpy as np
from scipy.spatial import cKDTree

PIPELINE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(PIPELINE_DIR.parent))
sys.path.insert(0, str(PIPELINE_DIR))

from app import db  # noqa: E402
from civ_geo import (  # noqa: E402
    HEX_DIRS,
    ChinaAlbers,
    PolygonSet,
    axial_to_unit_xy,
    build_hex_grid,
    compute_border_edges,
    extract_rivers_and_lakes,
    load_polygon_set,
)
from civ_scoring import (  # noqa: E402
    build_corridors,
    classify_farmland,
    classify_feature,
    classify_terrain,
    compute_lens_scales,
    compute_tile_yields,
    modulate_sparse_topography,
    pick_resource,
    select_cities,
    summarize_provinces,
)

PROJECT_ROOT = db.PROJECT_ROOT
RAW_CIV_DIR = PROJECT_ROOT / "data" / "raw" / "civ"
WONDERS_FIXTURE = PROJECT_ROOT / "backend" / "fixtures" / "civ_wonders.json"
TERRITORY_PATCH_FIXTURE = PROJECT_ROOT / "backend" / "fixtures" / "civ_territory_patch.json"
DEFAULT_OUT_PATH = PROJECT_ROOT / "frontend" / "public" / "data" / "civ-map.json"

LAND_METRIC_KEYS: tuple[str, ...] = (
    "elevation", "relief", "tempAnnual", "tempJan", "tempJul", "precip",
    "comfortDays", "humidity", "pm25", "gdp", "gdpPc", "housingPrice",
    "population", "hsrKm", "airportKm", "hospitalKm",
    "scenic5a", "scenic4a", "heritage", "foodHeritage", "giProducts", "villages",
    "disasterRisk", "lyingIndex",
    "scoreClimate", "scoreMedical", "scoreTransport", "scoreCost",
    "scoreLivability", "scoreSafety", "clusterId",
)
YIELD_KEYS: tuple[str, ...] = ("food", "production", "gold", "science", "culture", "appeal")


def _r0(v: float | None) -> int | None:
    return int(round(float(v))) if v is not None and math.isfinite(v) else None


def _r1(v: float | None) -> float | None:
    return round(float(v), 1) if v is not None and math.isfinite(v) else None


def _mean_nonnull(rows: list[dict[str, Any]], key: str, fallback: str | None = None) -> float | None:
    vals = []
    for r in rows:
        v = r.get(key) if r.get(key) is not None else (r.get(fallback) if fallback else None)
        if isinstance(v, (int, float)) and math.isfinite(v):
            vals.append(float(v))
    return sum(vals) / len(vals) if vals else None


def _sum_nonnull(rows: list[dict[str, Any]], key: str) -> float | None:
    vals = [float(r[key]) for r in rows if isinstance(r.get(key), (int, float)) and math.isfinite(r[key])]
    return sum(vals) if vals else None


def _sum_int(rows: list[dict[str, Any]], key: str) -> int:
    return int(sum(int(r[key]) for r in rows if isinstance(r.get(key), (int, float)) and math.isfinite(r[key])))


def _aggregate_tile_metrics(rows: list[dict[str, Any]]) -> dict[str, Any]:
    score_safe = _mean_nonnull(rows, "score_safety")
    clusters = [(r["cluster_id"], r["cluster_name"]) for r in rows if r.get("cluster_id") is not None and r.get("cluster_name")]
    top_cluster = Counter(clusters).most_common(1)[0][0] if clusters else (None, None)
    return {
        "elevation": _r0(_mean_nonnull(rows, "elevation_m")),
        "relief": _r0(_mean_nonnull(rows, "relief_5km_m")),
        "tempAnnual": _r1(_mean_nonnull(rows, "temp_annual")),
        "tempJan": _r1(_mean_nonnull(rows, "temp_jan")),
        "tempJul": _r1(_mean_nonnull(rows, "temp_jul")),
        "precip": _r0(_mean_nonnull(rows, "precip_annual")),
        "comfortDays": _r0(_mean_nonnull(rows, "comfort_days")),
        "humidity": _r0(_mean_nonnull(rows, "humidity_annual")),
        "pm25": _r1(_mean_nonnull(rows, "pm25_annual", "pm25_chap")),
        "gdp": _r0(_sum_nonnull(rows, "gdp_county")),
        "gdpPc": _r0(_mean_nonnull(rows, "gdp_pc_county", "gdp_pc_city")),
        "housingPrice": _r0(_mean_nonnull(rows, "housing_price_county", "housing_price_city")),
        "population": int(round(s)) if (s := _sum_nonnull(rows, "population")) is not None else None,
        "hsrKm": _r0(_mean_nonnull(rows, "hsr_distance_km")),
        "airportKm": _r0(_mean_nonnull(rows, "airport_distance_km")),
        "hospitalKm": _r0(_mean_nonnull(rows, "tertiary_hospital_km")),
        "scenic5a": _sum_int(rows, "scenic_5a"),
        "scenic4a": _sum_int(rows, "scenic_4a_plus"),
        "heritage": _sum_int(rows, "heritage_count"),
        "foodHeritage": _sum_int(rows, "food_heritage_count"),
        "giProducts": _sum_int(rows, "gi_products"),
        "villages": _sum_int(rows, "traditional_villages"),
        "disasterRisk": _r1(100.0 - score_safe) if score_safe is not None else None,
        "lyingIndex": _r1(_mean_nonnull(rows, "lying_index")),
        "scoreClimate": _r1(_mean_nonnull(rows, "score_climate")),
        "scoreMedical": _r1(_mean_nonnull(rows, "score_medical")),
        "scoreTransport": _r1(_mean_nonnull(rows, "score_transport")),
        "scoreCost": _r1(_mean_nonnull(rows, "score_cost")),
        "scoreLivability": _r1(_mean_nonnull(rows, "score_livability")),
        "scoreSafety": _r1(score_safe),
        "clusterId": top_cluster[0],
        "clusterName": top_cluster[1],
    }


def _idw_from_neighbors(
    dists_km: np.ndarray,
    indices: np.ndarray,
    counties: list[dict[str, Any]],
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Fast IDW metric interpolation from k-nearest counties returned by cKDTree."""
    rows = [counties[int(idx)] for idx in indices]
    weights = [1.0 / (float(d) + 8.0) for d in dists_km]

    def wmean(col: str, fb: str | None = None, as_int: bool = False) -> float | int | None:
        num = 0.0
        den = 0.0
        for w, row in zip(weights, rows):
            v = row.get(col) if row.get(col) is not None else (row.get(fb) if fb else None)
            if isinstance(v, (int, float)) and math.isfinite(v):
                num += w * float(v)
                den += w
        if den <= 0:
            return None
        val = num / den
        return int(round(val)) if as_int else round(val, 1)

    sc_safe = wmean("score_safety")
    nearest = rows[0]
    metrics = {
        "elevation": wmean("elevation_m", as_int=True),
        "relief": wmean("relief_5km_m", as_int=True),
        "tempAnnual": wmean("temp_annual"),
        "tempJan": wmean("temp_jan"),
        "tempJul": wmean("temp_jul"),
        "precip": wmean("precip_annual", as_int=True),
        "comfortDays": wmean("comfort_days", as_int=True),
        "humidity": wmean("humidity_annual", as_int=True),
        "pm25": wmean("pm25_annual", "pm25_chap"),
        "gdp": None,
        "gdpPc": wmean("gdp_pc_county", "gdp_pc_city", as_int=True),
        "housingPrice": wmean("housing_price_county", "housing_price_city", as_int=True),
        "population": None,
        "hsrKm": wmean("hsr_distance_km", as_int=True),
        "airportKm": wmean("airport_distance_km", as_int=True),
        "hospitalKm": wmean("tertiary_hospital_km", as_int=True),
        "scenic5a": 0, "scenic4a": 0, "heritage": 0, "foodHeritage": 0, "giProducts": 0, "villages": 0,
        "disasterRisk": round(100.0 - float(sc_safe), 1) if sc_safe is not None else None,
        "lyingIndex": wmean("lying_index"),
        "scoreClimate": wmean("score_climate"),
        "scoreMedical": wmean("score_medical"),
        "scoreTransport": wmean("score_transport"),
        "scoreCost": wmean("score_cost"),
        "scoreLivability": wmean("score_livability"),
        "scoreSafety": sc_safe,
        "clusterId": nearest.get("cluster_id"),
        "clusterName": nearest.get("cluster_name"),
    }
    return nearest, metrics


def encode_tiles_columnar(tiles: list[dict[str, Any]], counties: list[dict[str, Any]]) -> dict[str, Any]:
    """Encode CivTile[] into compact columnar arrays for minimal JSON payload size."""
    provs: list[str] = []
    prov_idx_map: dict[str, int] = {}
    terrs: list[str] = []
    terr_idx_map: dict[str, int] = {}
    feats: list[str] = []
    feat_idx_map: dict[str, int] = {}
    ress: list[str] = []
    res_idx_map: dict[str, int] = {}
    clusts: list[str] = []
    clust_idx_map: dict[str, int] = {}

    def intern(val: str | None, table: list[str], mapping: dict[str, int]) -> int:
        if val is None:
            return -1
        idx = mapping.get(val)
        if idx is None:
            idx = len(table)
            table.append(val)
            mapping[val] = idx
        return idx

    county_catalog: list[list[str]] = [[c["code"], c["name"]] for c in counties]
    code_to_cat = {c["code"]: i for i, c in enumerate(counties)}

    q_arr, r_arr, lat_arr, lng_arr, flags_arr = [], [], [], [], []
    p_idx, t_idx, f_idx, res_idx, riv_arr, brd_arr, prim_idx = [], [], [], [], [], [], []
    county_codes_by_tile: dict[str, list[int]] = {}
    city_by_tile: dict[str, str] = {}
    wonder_by_tile: dict[str, str] = {}
    land_metrics: dict[str, list[Any]] = {k: [] for k in LAND_METRIC_KEYS}
    land_cluster_idx: list[int] = []
    land_yields: dict[str, list[float]] = {k: [] for k in YIELD_KEYS}

    for i, t in enumerate(tiles):
        q_arr.append(t["q"])
        r_arr.append(t["r"])
        lat_arr.append(t["lat"])
        lng_arr.append(t["lng"])
        flags_arr.append((1 if t["isLand"] else 0) | (2 if t["hasLake"] else 0) | (4 if t.get("isFarmland") else 0))
        p_idx.append(intern(t["province"], provs, prov_idx_map))
        t_idx.append(intern(t["terrain"], terrs, terr_idx_map))
        f_idx.append(intern(t["feature"], feats, feat_idx_map))
        res_idx.append(intern(t["resource"], ress, res_idx_map))
        riv_arr.append(t["riverEdges"])
        brd_arr.append(t["borderEdges"])
        pcode = t["primaryCountyCode"]
        prim_idx.append(code_to_cat[pcode] if pcode and pcode in code_to_cat else -1)
        if t["countyCodes"]:
            county_codes_by_tile[str(i)] = [code_to_cat[c] for c in t["countyCodes"]]
        if t["cityId"]:
            city_by_tile[str(i)] = t["cityId"]
        if t["wonderId"]:
            wonder_by_tile[str(i)] = t["wonderId"]
        if t["isLand"]:
            m = t["metrics"] or {}
            for k in LAND_METRIC_KEYS:
                land_metrics[k].append(m.get(k))
            land_cluster_idx.append(intern(m.get("clusterName"), clusts, clust_idx_map))
            y = t["yields"] or {}
            for k in YIELD_KEYS:
                land_yields[k].append(y.get(k, 0.0))

    land_metrics["clusterIdx"] = land_cluster_idx
    return {
        "count": len(tiles), "landCount": len(land_cluster_idx),
        "provinces": provs, "terrains": terrs, "features": feats, "resources": ress, "clusters": clusts,
        "countyCatalog": county_catalog,
        "q": q_arr, "r": r_arr, "lat": lat_arr, "lng": lng_arr, "flags": flags_arr,
        "provinceIdx": p_idx, "terrainIdx": t_idx, "featureIdx": f_idx, "resourceIdx": res_idx,
        "riverEdges": riv_arr, "borderEdges": brd_arr, "primaryCountyIdx": prim_idx,
        "countyCodesByTile": county_codes_by_tile, "cityByTile": city_by_tile, "wonderByTile": wonder_by_tile,
        "landMetrics": land_metrics, "landYields": land_yields,
    }


def decode_tiles_columnar(col: dict[str, Any]) -> list[dict[str, Any]]:
    """Decode tilesColumnar back into standard CivTile dicts (mirrors frontend civData.ts)."""
    count = int(col["count"])
    provs, terrs, feats, ress, clusts = col["provinces"], col["terrains"], col["features"], col["resources"], col["clusters"]
    catalog = col["countyCatalog"]
    lm = col["landMetrics"]
    ly = col["landYields"]
    cc_map = col["countyCodesByTile"]
    city_map = col["cityByTile"]
    wonder_map = col["wonderByTile"]

    tiles: list[dict[str, Any]] = []
    li = 0
    for i in range(count):
        q, r = col["q"][i], col["r"][i]
        fl = col["flags"][i]
        is_land = bool(fl & 1)
        has_lake = bool(fl & 2)
        is_farmland = bool(fl & 4)
        p_i = col["provinceIdx"][i]
        r_i = col["resourceIdx"][i]
        pc_i = col["primaryCountyIdx"][i]
        key = str(i)
        c_idxs = cc_map.get(key)
        c_codes = [catalog[idx][0] for idx in c_idxs] if c_idxs else []

        metrics = None
        yields = None
        if is_land:
            metrics = {k: lm[k][li] for k in LAND_METRIC_KEYS}
            ci = lm["clusterIdx"][li]
            metrics["clusterName"] = clusts[ci] if ci >= 0 else None
            yields = {k: ly[k][li] for k in YIELD_KEYS}
            li += 1

        tiles.append({
            "id": f"{q},{r}",
            "q": q, "r": r,
            "lat": col["lat"][i], "lng": col["lng"][i],
            "isLand": is_land,
            "province": provs[p_i] if p_i >= 0 else None,
            "terrain": terrs[col["terrainIdx"][i]],
            "feature": feats[col["featureIdx"][i]],
            "resource": ress[r_i] if r_i >= 0 else None,
            "riverEdges": col["riverEdges"][i],
            "borderEdges": col["borderEdges"][i],
            "hasLake": has_lake,
            "isFarmland": is_farmland,
            "primaryCountyCode": catalog[pc_i][0] if pc_i >= 0 else None,
            "primaryCountyName": catalog[pc_i][1] if pc_i >= 0 else None,
            "countyCodes": c_codes,
            "countyCount": len(c_codes),
            "cityId": city_map.get(key),
            "wonderId": wonder_map.get(key),
            "metrics": metrics,
            "yields": yields,
        })
    return tiles


def _build_territory_patch_tiles(
    proj: ChinaAlbers,
    existing_tiles: dict[tuple[int, int], dict[str, Any]],
    east_asia_land: "PolygonSet",
    patch_path: Path,
) -> list[dict[str, Any]]:
    """Materialize hexes for Chinese-claimed regions missing from Natural Earth data.

    Every hex whose center falls inside a patch region polygon is emitted with empty info
    (metrics/yields null). A hex that already exists on the map is only replaced when it is
    still open water (so land patches can "raise" sea hexes to land, and sea patches can
    assign province to unclaimed water); existing real land is never overwritten. Sea regions
    also skip hexes sitting on foreign land. Returns fully-formed CivTile dicts.
    """
    if not patch_path.exists():
        return []
    doc = json.loads(patch_path.read_text(encoding="utf-8"))
    patch_tiles: list[dict[str, Any]] = []

    for region in doc.get("regions", []):
        polys = PolygonSet([{"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [region["polygon"]]}, "properties": {}}])
        min_lng, min_lat, max_lng, max_lat = region["bbox"]
        is_land = region.get("kind") == "land"
        corners = [
            proj.lnglat_to_axial(lng, lat)
            for lng in (min_lng, max_lng)
            for lat in (min_lat, max_lat)
        ]
        q_lo = min(c[0] for c in corners) - 2
        q_hi = max(c[0] for c in corners) + 2
        r_lo = min(c[1] for c in corners) - 2
        r_hi = max(c[1] for c in corners) + 2
        for r in range(r_lo, r_hi + 1):
            for q in range(q_lo, q_hi + 1):
                qr = (q, r)
                existing = existing_tiles.get(qr)
                if existing is not None and existing["isLand"]:
                    continue  # keep real land untouched
                lng, lat = proj.axial_to_lnglat(q, r)
                if not (min_lng <= lng <= max_lng and min_lat <= lat <= max_lat):
                    continue
                if polys.contains(lng, lat) is None:
                    continue
                if not is_land and east_asia_land.contains(lng, lat) is not None:
                    continue  # never paint over foreign land for sea regions
                patch_tiles.append({
                    "id": f"{q},{r}", "q": q, "r": r, "lat": round(lat, 2), "lng": round(lng, 2),
                    "isLand": is_land,
                    "province": region["province"], "terrain": region["terrain"],
                    "feature": region["feature"], "resource": None,
                    "riverEdges": 0, "borderEdges": 0, "hasLake": False, "isFarmland": False,
                    "primaryCountyCode": None, "primaryCountyName": None,
                    "countyCodes": [], "countyCount": 0,
                    "cityId": None, "wonderId": None, "metrics": None, "yields": None,
                })
    return patch_tiles


def _load_counties_and_meta(conn: sqlite3.Connection) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str]:
    counties = [dict(r) for r in conn.execute("SELECT * FROM counties ORDER BY code ASC").fetchall()]
    clusters = [
        {"id": int(r["cluster_id"]), "name": r["cluster_name"], "color": r["color"], "count": int(r["county_count"]), "summary": r["summary"]}
        for r in conn.execute("SELECT cluster_id, cluster_name, color, county_count, summary FROM mining_clusters ORDER BY cluster_id").fetchall()
    ]
    ts_row = conn.execute("SELECT MAX(updated_at) FROM pipeline_log").fetchone()
    generated_at = f"{ts_row[0].replace(' ', 'T')}Z" if ts_row and ts_row[0] else "2026-01-01T00:00:00Z"
    return counties, clusters, generated_at


def build_civ_map(
    db_path: Path | None = None,
    raw_civ_dir: Path | None = None,
    wonders_path: Path | None = None,
    out_path: Path | None = None,
    hex_radius_km: float = 25.0,
) -> dict[str, Any]:
    target_db = Path(db.DB_PATH if db_path is None else db_path)
    civ_dir = Path(RAW_CIV_DIR if raw_civ_dir is None else raw_civ_dir)
    w_path = Path(WONDERS_FIXTURE if wonders_path is None else wonders_path)

    proj = ChinaAlbers(hex_radius_km=hex_radius_km)
    china_polys = load_polygon_set(civ_dir / "ne_50m_admin_0_china.geojson")
    ea_land = load_polygon_set(civ_dir / "ne_50m_land_east_asia.geojson")

    raw_tiles, land_set = build_hex_grid(proj, china_polys, ea_land, ocean_rings=8)
    river_masks, river_infos, lake_hexes = extract_rivers_and_lakes(
        proj, land_set, civ_dir / "ne_10m_rivers_china.geojson", civ_dir / "ne_50m_lakes_china.geojson",
    )

    with db.read_connection(target_db) as conn:
        counties, clusters, generated_at = _load_counties_and_meta(conn)

    # Spatial KDTrees in Albers km space for O(log N) snapping & IDW interpolation
    land_qrs = sorted(land_set, key=lambda p: (p[1], p[0]))
    land_xy = np.array([axial_to_unit_xy(q, r) for q, r in land_qrs], dtype=np.float64) * hex_radius_km
    land_tree = cKDTree(land_xy)

    county_xy = np.array([proj.forward_km(float(c["lng"]), float(c["lat"])) for c in counties], dtype=np.float64)
    county_tree = cKDTree(county_xy)

    hex_counties: dict[tuple[int, int], list[dict[str, Any]]] = {}
    county_hex: dict[str, tuple[int, int]] = {}
    for idx, c in enumerate(counties):
        qr = proj.lnglat_to_axial(float(c["lng"]), float(c["lat"]))
        if qr not in land_set:
            _, nearest_i = land_tree.query(county_xy[idx])
            qr = land_qrs[int(nearest_i)]
        hex_counties.setdefault(qr, []).append(c)
        county_hex[c["code"]] = qr

    # Place wonders on unique land hexes + nearest DB county
    wonders_doc = json.loads(w_path.read_text(encoding="utf-8"))
    wonders: list[dict[str, Any]] = []
    wonder_by_qr: dict[tuple[int, int], dict[str, Any]] = {}
    used_wonder_qr: set[tuple[int, int]] = set()
    for w in wonders_doc["wonders"]:
        w_lng, w_lat = float(w["lng"]), float(w["lat"])
        w_xy = proj.forward_km(w_lng, w_lat)
        qr = proj.lnglat_to_axial(w_lng, w_lat)
        if qr not in land_set:
            _, ni = land_tree.query(w_xy)
            qr = land_qrs[int(ni)]
        if qr in used_wonder_qr:
            free_nbs = [(qr[0] + dq, qr[1] + dr) for dq, dr in HEX_DIRS if (qr[0] + dq, qr[1] + dr) in land_set and (qr[0] + dq, qr[1] + dr) not in used_wonder_qr]
            if free_nbs:
                qr = free_nbs[0]
        used_wonder_qr.add(qr)
        dist_km, ci = county_tree.query(w_xy)
        nearest_code = counties[int(ci)]["code"] if float(dist_km) <= 130.0 else None
        w_obj = {
            "id": w["id"], "name": w["name"], "subtitle": w["subtitle"],
            "category": w["category"], "era": w["era"],
            "hexQ": qr[0], "hexR": qr[1], "lat": round(w_lat, 3), "lng": round(w_lng, 3),
            "countyCode": nearest_code, "province": w["province"],
            "iconKey": w["iconKey"], "yieldBonus": w["yieldBonus"], "description": w["description"],
        }
        wonders.append(w_obj)
        wonder_by_qr[qr] = w_obj

    coast_adj_set = {
        (q, r) for q, r in land_set
        if any((q + dq, r + dr) in raw_tiles and not raw_tiles[(q + dq, r + dr)]["isLand"] for dq, dr in HEX_DIRS)
    }

    # Batch k=4 county query for all land hexes (runs in ~5 ms!)
    idw_dists, idw_idxs = county_tree.query(land_xy, k=4)
    land_idx_by_qr = {qr: i for i, qr in enumerate(land_qrs)}

    tiles_by_qr: dict[tuple[int, int], dict[str, Any]] = {}
    for qr in sorted(raw_tiles, key=lambda p: (p[1], p[0])):
        base = raw_tiles[qr]
        q, r = qr
        if not base["isLand"]:
            terrain = "coast" if base.get("waterRing", 3) <= 2 else "ocean"
            tile_obj: dict[str, Any] = {
                "id": f"{q},{r}", "q": q, "r": r, "lat": base["lat"], "lng": base["lng"],
                "isLand": False, "province": None, "terrain": terrain, "feature": "none",
                "resource": None, "riverEdges": 0, "borderEdges": 0, "hasLake": False, "isFarmland": False,
                "primaryCountyCode": None, "primaryCountyName": None, "countyCodes": [], "countyCount": 0,
                "cityId": None, "wonderId": None, "metrics": None, "yields": None,
            }
            tile_obj["resource"] = pick_resource(tile_obj, None)
            tiles_by_qr[qr] = tile_obj
            continue

        rows = hex_counties.get(qr, [])
        iso = base.get("iso")
        r_mask = river_masks.get(qr, 0)
        li = land_idx_by_qr[qr]
        if iso == "TWN":
            prov = "台湾省"
            _, metrics = _idw_from_neighbors(idw_dists[li], idw_idxs[li], counties)
            if base["lng"] >= 120.75:
                metrics["elevation"], metrics["relief"] = 1550, 520
            else:
                metrics["elevation"], metrics["relief"] = 160, 85
            metrics["precip"], metrics["tempAnnual"], metrics["tempJan"] = 2150, 22.8, 16.5
            primary_code, primary_name, c_codes = None, None, []
        elif rows:
            prov = Counter(row["province_name"] for row in rows if row.get("province_name")).most_common(1)[0][0]
            metrics = _aggregate_tile_metrics(rows)
            primary = max(rows, key=lambda x: (float(x.get("population") or 0), float(x.get("lying_index") or 0)))
            primary_code, primary_name = primary["code"], primary["name"]
            c_codes = [row["code"] for row in rows]
        else:
            nearest_c, metrics = _idw_from_neighbors(idw_dists[li], idw_idxs[li], counties)
            prov = nearest_c.get("province_name") or ""
            metrics = modulate_sparse_topography(metrics, base["lng"], base["lat"], r_mask)
            primary_code, primary_name = nearest_c["code"], nearest_c["name"]
            c_codes = []

        has_lake = qr in lake_hexes
        terrain = classify_terrain(metrics, base["lat"])
        feature = classify_feature(terrain, metrics, prov, base["lat"], r_mask, has_lake)
        is_farmland = classify_farmland(terrain, feature, metrics, r_mask)
        w_here = wonder_by_qr.get(qr)
        yields = compute_tile_yields(metrics, terrain, r_mask, qr in coast_adj_set, w_here["yieldBonus"] if w_here else None)
        tile_obj = {
            "id": f"{q},{r}", "q": q, "r": r, "lat": base["lat"], "lng": base["lng"],
            "isLand": True, "province": prov, "terrain": terrain, "feature": feature,
            "resource": None, "riverEdges": r_mask, "borderEdges": 0,
            "hasLake": has_lake, "isFarmland": is_farmland,
            "primaryCountyCode": primary_code, "primaryCountyName": primary_name,
            "countyCodes": c_codes, "countyCount": len(c_codes),
            "cityId": None, "wonderId": w_here["id"] if w_here else None,
            "metrics": metrics, "yields": yields,
        }
        tile_obj["resource"] = pick_resource(tile_obj, metrics)
        tiles_by_qr[qr] = tile_obj

    # 法理领土补丁：补齐 Natural Earth 遗漏的中国主张地区（藏南、南海诸岛等）空数据格子
    patch_tiles = _build_territory_patch_tiles(
        proj, tiles_by_qr, ea_land, TERRITORY_PATCH_FIXTURE,
    )
    for t in patch_tiles:
        tiles_by_qr[(t["q"], t["r"])] = t

    compute_border_edges(tiles_by_qr)
    cities = select_cities(counties, county_hex, tiles_by_qr, coast_adj_set)
    corridors = build_corridors(cities, tiles_by_qr, land_set)
    tiles_list = [tiles_by_qr[qr] for qr in sorted(tiles_by_qr, key=lambda p: (p[1], p[0]))]
    provinces = summarize_provinces(tiles_list, cities, proj)
    lens_scales = compute_lens_scales(tiles_list)

    xs = [axial_to_unit_xy(t["q"], t["r"])[0] for t in tiles_list]
    ys = [axial_to_unit_xy(t["q"], t["r"])[1] for t in tiles_list]
    land_count = sum(1 for t in tiles_list if t["isLand"])
    river_edge_count = sum(bin(t["riverEdges"]).count("1") for t in tiles_list) // 2

    payload: dict[str, Any] = {
        "meta": {
            "version": "2.1.0",
            "generatedAt": generated_at,
            "hexCount": len(tiles_list),
            "landHexCount": land_count,
            "waterHexCount": len(tiles_list) - land_count,
            "riverEdgeCount": river_edge_count,
            "countyCount": len(county_hex),
            "cityCount": len(cities),
            "wonderCount": len(wonders),
            "corridorCount": len(corridors),
            "projection": proj.to_meta(),
            "bounds": {
                "minQ": min(t["q"] for t in tiles_list), "maxQ": max(t["q"] for t in tiles_list),
                "minR": min(t["r"] for t in tiles_list), "maxR": max(t["r"] for t in tiles_list),
                "minLat": round(min(t["lat"] for t in tiles_list), 3), "maxLat": round(max(t["lat"] for t in tiles_list), 3),
                "minLng": round(min(t["lng"] for t in tiles_list), 3), "maxLng": round(max(t["lng"] for t in tiles_list), 3),
                "minX": round(min(xs) - 1.0, 3), "maxX": round(max(xs) + 1.0, 3),
                "minY": round(min(ys) - 1.0, 3), "maxY": round(max(ys) + 1.0, 3),
            },
            "sourcesUsed": [
                {
                    "id": "city_picker_db",
                    "name": "栖居中国县域六维数据集 (项目既有)",
                    "kind": "existing",
                    "description": "2,978 个县级单元地形海拔、气候、PM2.5、房价、GDP、人口、高铁/医院、5A/非遗/古村与六维评分",
                    "attribution": "city_picker SQLite (Copernicus DEM / ERA5-Meteostat / 国家统计局 / 七普 / OpenStreetMap / 文化和旅游部)",
                    "url": "https://github.com/city-picker/city_picker",
                },
                {
                    "id": "natural_earth_vector",
                    "name": "Natural Earth 50m/10m 公共地理矢量 (新增外部源 #1)",
                    "kind": "new_public_1",
                    "description": "中国陆地/海岛/海岸线、东亚海陆掩膜、10m 主要水系干流与 50m 湖泊矢量",
                    "attribution": "Made with Natural Earth (Public Domain)",
                    "url": "https://www.naturalearthdata.com/",
                },
                wonders_doc["source"],
            ],
            "lensScales": lens_scales,
            "clusters": clusters,
        },
        "tilesColumnar": encode_tiles_columnar(tiles_list, counties),
        "cities": cities,
        "wonders": wonders,
        "corridors": corridors,
        "rivers": river_infos,
        "provinces": provinces,
    }

    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        out_path.write_text(text, encoding="utf-8")

    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="生成 Civilization VI 风格中国高密度六边形地图数据包")
    parser.add_argument("--db", type=Path, default=None, help="SQLite 数据库路径")
    parser.add_argument("--raw-civ", type=Path, default=None, help="Natural Earth 缓存目录")
    parser.add_argument("--wonders", type=Path, default=None, help="奇观配置 JSON 路径")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_PATH, help="输出 civ-map.json 路径")
    parser.add_argument("--hex-radius-km", type=float, default=25.0, help="六边形外接圆半径 (km)")
    args = parser.parse_args()

    t0 = time.perf_counter()
    payload = build_civ_map(
        db_path=args.db, raw_civ_dir=args.raw_civ, wonders_path=args.wonders,
        out_path=args.out, hex_radius_km=args.hex_radius_km,
    )
    elapsed = time.perf_counter() - t0
    m = payload["meta"]
    size_kb = args.out.stat().st_size / 1024.0
    print(
        f"[build_civ_map] {m['hexCount']} hexes ({m['landHexCount']} land, {m['waterHexCount']} water), "
        f"{m['riverEdgeCount']} river edges, {m['cityCount']} cities, {m['wonderCount']} wonders, "
        f"{m['corridorCount']} corridors -> {args.out} ({size_kb:.1f} KB, {elapsed:.2f}s)",
        flush=True,
    )


if __name__ == "__main__":
    main()
