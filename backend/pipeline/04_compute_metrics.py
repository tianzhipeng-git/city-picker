"""管道 4: 特征纠偏、六维正交子评分、季节/画像综合分与三大数据挖掘全量预计算."""

from __future__ import annotations

import json
import math
import os
import sqlite3
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from scipy.stats import rankdata
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

PIPE_DIR = Path(__file__).resolve().parent
BACKEND_DIR = PIPE_DIR.parent
PROJECT_ROOT = BACKEND_DIR.parent
for _p in (str(BACKEND_DIR), str(PIPE_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from app.db import get_conn, init_db  # noqa: E402
from mining_engine import run_mining  # noqa: E402

RETIREMENT_W = (
    ("score_climate", 0.28), ("score_medical", 0.22), ("score_transport", 0.14),
    ("score_cost", 0.14), ("score_livability", 0.10), ("score_safety", 0.12),
)
NEW_COUNTY_COLS = [
    ("score_climate", "REAL"), ("score_climate_winter", "REAL"), ("score_climate_summer", "REAL"),
    ("score_medical", "REAL"), ("score_transport", "REAL"), ("score_cost", "REAL"),
    ("score_livability", "REAL"), ("score_safety", "REAL"),
    ("hsr_hub_name", "TEXT"), ("hsr_drive_min", "REAL"),
    ("hsr_daily_trains", "INTEGER"), ("hsr_direct_cities", "INTEGER"),
    ("airport_hub_name", "TEXT"), ("airport_drive_min", "REAL"), ("airport_throughput_pax", "INTEGER"),
    ("highway_distance_km", "REAL"), ("highway_drive_min", "REAL"),
    ("cost_tier", "TEXT"), ("cost_is_imputed", "INTEGER"), ("osm_completeness", "REAL"),
    ("cluster_id", "INTEGER"), ("cluster_name", "TEXT"), ("pca_x", "REAL"), ("pca_y", "REAL"),
    ("is_pareto", "INTEGER"), ("insight_tags", "TEXT"),
]
MINING_DDL = """
CREATE TABLE IF NOT EXISTS county_similar (
    code TEXT NOT NULL REFERENCES counties(code),
    kind TEXT NOT NULL,
    rank INTEGER NOT NULL,
    target_code TEXT NOT NULL REFERENCES counties(code),
    similarity REAL NOT NULL,
    reason TEXT NOT NULL,
    PRIMARY KEY (code, kind, rank)
);
CREATE TABLE IF NOT EXISTS mining_clusters (
    cluster_id INTEGER PRIMARY KEY,
    cluster_name TEXT NOT NULL,
    color TEXT NOT NULL,
    county_count INTEGER NOT NULL,
    summary TEXT NOT NULL,
    top_codes TEXT NOT NULL,
    avg_scores TEXT NOT NULL
);
"""


def _ensure_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(MINING_DDL)
    existing = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
    for col, typ in NEW_COUNTY_COLS:
        if col not in existing:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")


def _to_f64(rows: list[sqlite3.Row], key: str) -> np.ndarray:
    return np.array([np.nan if r[key] is None else float(r[key]) for r in rows], dtype=float)


def _safe_ln(arr: np.ndarray) -> np.ndarray:
    ok = ~np.isnan(arr) & (arr > 0)
    return np.where(ok, np.log(np.where(ok, arr, 1.0)), np.nan)


def impute_by_province(values: np.ndarray, prov_codes: list[str]) -> np.ndarray:
    out = values.copy()
    valid_all = ~np.isnan(out)
    g_med = float(np.nanmedian(out)) if valid_all.any() else 0.0
    prov_arr = np.array(prov_codes, dtype=object)
    for p in set(prov_codes):
        mask_p = prov_arr == p
        miss_p = mask_p & np.isnan(out)
        if miss_p.any():
            val_p = out[mask_p & valid_all]
            out[miss_p] = float(np.median(val_p)) if len(val_p) > 0 else g_med
    return out


def exp_kernel(d: np.ndarray, d0: float) -> np.ndarray:
    return np.exp(-np.maximum(0.0, d) / d0)


def plateau_decay(t_min: float, t_free: float, t_50: float) -> float:
    if not math.isfinite(t_min) or t_min < 0.0:
        return math.nan
    excess = max(0.0, t_min - t_free)
    return 1.0 / (1.0 + (excess / t_50) ** 2)


def _haversine_vec(lat1: float, lng1: float, lat2: np.ndarray, lng2: np.ndarray) -> np.ndarray:
    r_lat1 = math.radians(lat1)
    r_lng1 = math.radians(lng1)
    dlat = np.radians(lat2) - r_lat1
    dlng = np.radians(lng2) - r_lng1
    a = np.sin(dlat * 0.5) ** 2 + math.cos(r_lat1) * np.cos(np.radians(lat2)) * (np.sin(dlng * 0.5) ** 2)
    return 2.0 * 6371.0 * np.arcsin(np.clip(np.sqrt(a), 0.0, 1.0))


def _hsr_hub_weight(st: dict[str, Any]) -> float:
    g = float(st.get("daily_g_trains") or 0)
    dc = float(st.get("daily_dc_trains") or 0)
    weighted_trains = g + 0.65 * dc
    if weighted_trains <= 0:
        return 0.0
    f_train = min(1.0, math.log1p(weighted_trains) / math.log1p(350.0))
    cities = float(st.get("direct_cities") or 0)
    capitals = float(st.get("direct_capitals") or 0)
    f_net = 0.65 * min(1.0, math.log1p(cities) / math.log1p(150.0)) + 0.35 * min(1.0, capitals / 20.0)
    return 0.15 + 0.85 * (0.55 * f_train + 0.45 * f_net)


def _conv_rail_weight(st: dict[str, Any]) -> float:
    tot = float(st.get("daily_total_trains") or 0)
    if tot <= 0:
        return 0.0
    return 0.25 + 0.75 * min(1.0, math.log1p(tot) / math.log1p(80.0))


def _airport_hub_weight(ap: dict[str, Any]) -> float:
    pax = float(ap.get("throughput_pax") or 0)
    if pax <= 0:
        return 0.25
    lo, hi = math.log(30_000.0), math.log(50_000_000.0)
    norm = max(0.0, min(1.0, (math.log(max(10_000.0, pax)) - lo) / (hi - lo)))
    return 0.18 + 0.82 * norm


def _gravity_score(utils: list[float], w2: float = 0.12, w3: float = 0.05) -> float:
    if not utils:
        return math.nan
    s = sorted(utils, reverse=True)
    val = s[0] + (w2 * s[1] if len(s) > 1 else 0.0) + (w3 * s[2] if len(s) > 2 else 0.0)
    return min(1.0, val)


def _load_json_if_exists(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _compute_transport_metrics(
    codes: list[str], lat: np.ndarray, lng: np.ndarray, terrain_detour: np.ndarray,
    hsr_km: np.ndarray, rail_km: np.ndarray, air_km: np.ndarray,
    data_dir: Path | None = None,
) -> dict[str, Any]:
    n = len(codes)
    proc_dir = data_dir or (PROJECT_ROOT / "data" / "processed")
    stations = (_load_json_if_exists(proc_dir / "rail_hub_stats.json") or {}).get("stations") or []
    airports = (_load_json_if_exists(proc_dir / "airport_hub_stats.json") or {}).get("airports") or []
    routing = (_load_json_if_exists(proc_dir / "transport_routing.json") or {}).get("counties") or {}

    res: dict[str, Any] = {
        "u_trans": np.full(n, np.nan), "u_hsr": np.full(n, np.nan),
        "hsr_hub_name": [None] * n, "hsr_drive_min": np.full(n, np.nan),
        "hsr_daily_trains": np.full(n, np.nan), "hsr_direct_cities": np.full(n, np.nan),
        "airport_hub_name": [None] * n, "airport_drive_min": np.full(n, np.nan),
        "airport_throughput_pax": np.full(n, np.nan),
        "highway_distance_km": np.full(n, np.nan), "highway_drive_min": np.full(n, np.nan),
    }

    if not stations and not airports:
        for i in range(n):
            dt = float(terrain_detour[i])
            u_h = plateau_decay(float(hsr_km[i]) * dt / 55.0 * 60.0, 15.0, 45.0) * 0.65 if not np.isnan(hsr_km[i]) else math.nan
            u_r = plateau_decay(float(rail_km[i]) * dt / 55.0 * 60.0, 15.0, 40.0) * 0.60 if not np.isnan(rail_km[i]) else math.nan
            u_a = plateau_decay(float(air_km[i]) * dt / 65.0 * 60.0, 20.0, 65.0) * 0.65 if not np.isnan(air_km[i]) else math.nan
            u_rail = (
                min(1.0, max(u_h, 0.45 * u_r) + 0.05 * min(u_h, u_r))
                if not math.isnan(u_h) and not math.isnan(u_r)
                else (u_h if not math.isnan(u_h) else (0.45 * u_r if not math.isnan(u_r) else math.nan))
            )
            res["u_hsr"][i] = u_h
            parts = [(w, v) for w, v in ((0.52, u_rail), (0.32, u_a)) if not math.isnan(v)]
            if parts:
                res["u_trans"][i] = sum(w * v for w, v in parts) / sum(w for w, _ in parts)
        return res

    def _index_hubs(items: list[dict], w_fn, id_keys: tuple[str, ...], name_keys: tuple[str, ...]):
        by_id, by_name, valid = {}, {}, []
        for raw in items:
            if raw.get("lat") is None or raw.get("lng") is None:
                continue
            w = w_fn(raw)
            if w <= 0:
                continue
            hub = {**raw, "_w": w}
            for k in id_keys:
                if raw.get(k):
                    by_id[str(raw[k])] = hub
            for k in name_keys:
                if raw.get(k):
                    by_name[str(raw[k])] = hub
            valid.append(hub)
        lats = np.array([float(h["lat"]) for h in valid], dtype=float) if valid else np.empty(0)
        lngs = np.array([float(h["lng"]) for h in valid], dtype=float) if valid else np.empty(0)
        return valid, lats, lngs, by_id, by_name

    hsr_idx = _index_hubs(stations, _hsr_hub_weight, ("id",), ("name",))
    conv_idx = _index_hubs(stations, _conv_rail_weight, ("id",), ("name",))
    ap_idx = _index_hubs(airports, _airport_hub_weight, ("id", "iata", "icao"), ("name", "name_en"))

    def _vnum(val: Any) -> float | None:
        if val is None or isinstance(val, bool):
            return None
        fv = float(val)
        return fv if math.isfinite(fv) and fv >= 0.0 else None

    def _eval_mode(
        rc_cands: list[dict], idx_tuple, lat_i: float, lng_i: float, has_coord: bool, dt: float,
        radius_km: float, speed_kmh: float, t_free: float, t_50: float,
    ) -> list[tuple[float, float, dict[str, Any]]]:
        hubs, hlats, hlngs, by_id, by_name = idx_tuple
        scored: list[tuple[float, float, dict[str, Any]]] = []
        for cand in rc_cands or []:
            cid, cname = cand.get("id"), cand.get("name")
            hub = by_id.get(str(cid)) if cid is not None else None
            if hub is None and cname is not None:
                hub = by_name.get(str(cname))
            t_min = _vnum(cand.get("drive_min"))
            if hub is not None and t_min is not None:
                scored.append((hub["_w"] * plateau_decay(t_min, t_free, t_50), t_min, hub))
        if not scored and has_coord and hubs:
            dists = _haversine_vec(lat_i, lng_i, hlats, hlngs)
            picks = np.flatnonzero(dists <= radius_km)
            if len(picks) == 0:
                picks = np.array([int(np.argmin(dists))])
            for j in picks:
                hub = hubs[int(j)]
                t_min = float(dists[int(j)]) * dt / speed_kmh * 60.0
                scored.append((hub["_w"] * plateau_decay(t_min, t_free, t_50), t_min, hub))
        scored.sort(key=lambda x: (-x[0], x[1]))
        return scored

    for i in range(n):
        rc = routing.get(codes[i]) or {}
        dt = float(terrain_detour[i])
        has_coord = not (np.isnan(lat[i]) or np.isnan(lng[i]))
        li, gi = (float(lat[i]), float(lng[i])) if has_coord else (0.0, 0.0)

        hsr_sc = _eval_mode(rc.get("hsr_candidates"), hsr_idx, li, gi, has_coord, dt, 200.0, 55.0, 15.0, 45.0)
        u_hsr = _gravity_score([x[0] for x in hsr_sc], 0.12, 0.05) if hsr_sc else math.nan
        if hsr_sc:
            _, bt, bs = hsr_sc[0]
            res["hsr_hub_name"][i] = str(bs["name"])
            res["hsr_drive_min"][i] = round(bt, 1)
            res["hsr_daily_trains"][i] = float(bs.get("daily_hsr_trains") or 0)
            res["hsr_direct_cities"][i] = float(bs.get("direct_cities") or 0)
        res["u_hsr"][i] = u_hsr

        conv_sc = _eval_mode(rc.get("rail_candidates"), conv_idx, li, gi, has_coord, dt, 150.0, 55.0, 15.0, 40.0)
        u_conv = _gravity_score([x[0] for x in conv_sc], 0.10, 0.0) if conv_sc else math.nan
        u_rail = (
            min(1.0, max(u_hsr, 0.45 * u_conv) + 0.05 * min(u_hsr, u_conv))
            if not math.isnan(u_hsr) and not math.isnan(u_conv)
            else (u_hsr if not math.isnan(u_hsr) else (0.45 * u_conv if not math.isnan(u_conv) else math.nan))
        )

        air_sc = _eval_mode(rc.get("airport_candidates"), ap_idx, li, gi, has_coord, dt, 300.0, 65.0, 20.0, 65.0)
        u_air = _gravity_score([x[0] for x in air_sc], 0.12, 0.05) if air_sc else math.nan
        if air_sc:
            _, bt, ba = air_sc[0]
            res["airport_hub_name"][i] = str(ba.get("name") or ba.get("name_en") or "")
            res["airport_drive_min"][i] = round(bt, 1)
            pax = _vnum(ba.get("throughput_pax"))
            if pax is not None:
                res["airport_throughput_pax"][i] = pax

        hwy_km, hwy_min = _vnum(rc.get("highway_distance_km")), _vnum(rc.get("highway_drive_min"))
        if hwy_km is not None:
            res["highway_distance_km"][i] = round(hwy_km, 1)
        if hwy_min is not None:
            res["highway_drive_min"][i] = round(hwy_min, 1)
            u_hwy = plateau_decay(hwy_min, 10.0, 25.0)
        elif hwy_km is not None:
            est = hwy_km * dt / 50.0 * 60.0
            res["highway_drive_min"][i] = round(est, 1)
            u_hwy = plateau_decay(est, 10.0, 25.0)
        else:
            u_hwy = math.nan

        parts = [(w, v) for w, v in ((0.52, u_rail), (0.32, u_air), (0.16, u_hwy)) if not math.isnan(v)]
        if parts:
            res["u_trans"][i] = sum(w * v for w, v in parts) / sum(w for w, _ in parts)
    return res


def log1p_pos(x: np.ndarray) -> np.ndarray:
    return np.log1p(np.maximum(0.0, x))


def fuse_score(u: np.ndarray) -> np.ndarray:
    out = np.full(len(u), np.nan, dtype=float)
    valid = ~np.isnan(u)
    m = int(valid.sum())
    if m == 0:
        return out
    uv = u[valid]
    p02, p98 = np.percentile(uv, [2.0, 98.0])
    u_tilde = np.clip((uv - p02) / (p98 - p02), 0.0, 1.0) if p98 > p02 else np.full(m, 0.5)
    r = (rankdata(uv, method="average") - 0.5) / m
    out[valid] = np.round(100.0 * (0.50 * u_tilde + 0.50 * r), 1)
    return out


def _cost_tier_label(p: float) -> str:
    if p < 5000.0:
        return "低成本"
    if p < 10000.0:
        return "中等"
    if p < 20000.0:
        return "偏高"
    return "高成本"


def _fit_cost_prior(
    price_county: np.ndarray, new_price_county: np.ndarray, price_city: np.ndarray,
    prov_codes: list[str], types: list[str], pop_raw: np.ndarray,
    gdp_pc_comb: np.ndarray, disp_inc_county: np.ndarray, ntl_city: np.ndarray,
    scenic_a: np.ndarray, scenic_5a: np.ndarray, k_hsr: np.ndarray, k_3a: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, list[str]]:
    uniq_provs = sorted(set(prov_codes))
    prov_oh = np.column_stack([[1.0 if p == up else 0.0 for p in prov_codes] for up in uniq_provs])
    type_oh = np.column_stack([
        [1.0 if t == "市辖区" else 0.0 for t in types],
        [1.0 if t == "县级市" else 0.0 for t in types],
        [0.0 if t in ("市辖区", "县级市") else 1.0 for t in types],
    ])
    has_5a = (np.nan_to_num(scenic_5a, nan=0.0) > 0).astype(float)[:, None]
    has_inc = (~np.isnan(disp_inc_county) & (disp_inc_county > 0)).astype(float)[:, None]

    socio_cont = StandardScaler().fit_transform(np.column_stack([
        impute_by_province(_safe_ln(pop_raw), prov_codes),
        impute_by_province(_safe_ln(gdp_pc_comb), prov_codes),
        impute_by_province(_safe_ln(disp_inc_county), prov_codes),
        impute_by_province(_safe_ln(ntl_city), prov_codes),
        log1p_pos(np.nan_to_num(scenic_a, nan=0.0)),
        impute_by_province(k_hsr, prov_codes),
        impute_by_province(k_3a, prov_codes),
    ]))
    x_socio = np.hstack([socio_cont, has_inc, prov_oh, type_oh, has_5a])

    has_city_p = ~np.isnan(price_city) & (price_city > 0)
    city_col = StandardScaler().fit_transform(impute_by_province(_safe_ln(price_city), prov_codes)[:, None])
    x_city = np.hstack([city_col, x_socio])

    obs = ~np.isnan(price_county) & (price_county > 0)
    obs_city = obs & has_city_p
    if obs.sum() >= 5:
        reg_socio = Ridge(alpha=10.0).fit(x_socio[obs], np.log(price_county[obs]))
        p_socio = np.exp(reg_socio.predict(x_socio))
        if obs_city.sum() >= 5:
            reg_city = Ridge(alpha=10.0).fit(x_city[obs_city], np.log(price_county[obs_city]))
            p_hat = np.where(has_city_p, np.exp(reg_city.predict(x_city)), p_socio)
        else:
            p_hat = p_socio
    else:
        p_hat = np.full(len(price_county), 6000.0)

    has_new_only = (~obs) & (~np.isnan(new_price_county) & (new_price_county > 0))
    p_hat = np.clip(np.where(has_new_only, 0.82 * new_price_county, p_hat), 1200.0, 110000.0)
    p_eff = np.where(obs, price_county, p_hat)
    return p_eff, np.where(obs, 0, 1).astype(int), [_cost_tier_label(float(v)) for v in p_eff]


def _fit_osm_completeness(
    chain_stores: np.ndarray, pop_raw: np.ndarray, ntl_city: np.ndarray, types: list[str], prov_codes: list[str],
) -> tuple[np.ndarray, np.ndarray]:
    pop_imp = np.maximum(1.0, impute_by_province(pop_raw, prov_codes))
    ntl_imp = np.maximum(0.1, impute_by_province(ntl_city, prov_codes))
    x_osm = np.column_stack([
        np.log(pop_imp), np.log(ntl_imp),
        [1.0 if t == "市辖区" else 0.0 for t in types],
        [1.0 if t == "县级市" else 0.0 for t in types],
    ])
    cs = np.nan_to_num(chain_stores, nan=0.0)
    pos = cs > 0
    mu_hat = (
        np.clip(np.exp(Ridge(alpha=5.0).fit(x_osm[pos], np.log(cs[pos])).predict(x_osm)), 0.05, 200.0)
        if pos.sum() >= 5 else np.full(len(cs), 1.0)
    )
    p0 = np.exp(-mu_hat)
    return np.where(pos, 1.0, np.round(p0, 3)), np.where(pos, log1p_pos(cs), (1.0 - p0) * 0.65 * np.log1p(mu_hat))


def apply_to_db(conn: sqlite3.Connection) -> dict[str, Any]:
    _ensure_schema(conn)
    rows = conn.execute("SELECT * FROM counties ORDER BY code ASC").fetchall()
    n = len(rows)
    if n == 0:
        return {"scored": 0}

    codes = [r["code"] for r in rows]
    names = [r["name"] for r in rows]
    types = [r["type"] or "" for r in rows]
    prov_codes = [r["province_code"] or (r["code"][:2] if r["code"] else "00") for r in rows]
    prov_names = [r["province_name"] or "" for r in rows]
    city_codes = [r["city_code"] or "" for r in rows]

    f = lambda k: _to_f64(rows, k)  # noqa: E731
    lat, lng, elev, relief = f("lat"), f("lng"), f("elevation_m"), f("relief_5km_m")
    pop_c7, pop_orig = f("pop_census7"), f("population")
    pop_raw = np.where(~np.isnan(pop_c7), pop_c7, pop_orig)
    temp_jan, temp_jul, precip_ann = f("temp_jan"), f("temp_jul"), f("precip_annual")
    comfort_days, hot_days, heatwave_days, heavy_rain_days = f("comfort_days"), f("hot_days"), f("heatwave_days"), f("heavy_rain_days")
    pm25_chap, pm25_ann = f("pm25_chap"), f("pm25_annual")
    hum_ann, muggy_days, damp_days = f("humidity_annual"), f("muggy_days"), f("damp_cold_days")
    price_county, new_price_county, price_city = f("housing_price_county"), f("new_housing_price_county"), f("housing_price_city")
    gdp_cnty, gdp_city = f("gdp_pc_county"), f("gdp_pc_city")
    gdp_comb = np.where(~np.isnan(gdp_cnty) & (gdp_cnty > 0), gdp_cnty, gdp_city)
    disp_inc, ntl_city = f("disp_income_urban_county"), f("ntl_dn_city")
    beds_county, hosp3a_cnt, hosp3a_km = f("hospital_beds_county"), f("tertiary_hospitals"), f("tertiary_hospital_km")
    hsr_km, rail_km, air_km = f("hsr_distance_km"), f("rail_distance_km"), f("airport_distance_km")
    sc_a, sc_4a, sc_5a = f("scenic_a_count"), f("scenic_4a_plus"), f("scenic_5a")
    gi_prod, herit, food_herit, villages = f("gi_products"), f("heritage_count"), f("food_heritage_count"), f("traditional_villages")

    relief_pos = np.maximum(0.0, np.nan_to_num(relief, nan=50.0))
    terrain_detour = 1.0 + 0.60 * (relief_pos / (relief_pos + 300.0))
    trans = _compute_transport_metrics(codes, lat, lng, terrain_detour, hsr_km, rail_km, air_km)
    k_hsr = np.where(~np.isnan(trans["u_hsr"]), trans["u_hsr"], exp_kernel(hsr_km * terrain_detour, 30.0))
    k_3a = exp_kernel(hosp3a_km, 45.0)
    p_eff, cost_is_imputed, cost_tier = _fit_cost_prior(
        price_county, new_price_county, price_city, prov_codes, types, pop_raw,
        gdp_comb, disp_inc, ntl_city, sc_a, sc_5a, k_hsr, k_3a,
    )
    osm_comp, c_adj = _fit_osm_completeness(f("chain_stores"), pop_raw, ntl_city, types, prov_codes)

    clim_ok = ~np.isnan(temp_jan) & ~np.isnan(temp_jul)
    h = np.where(np.isnan(elev), 0.0, elev)
    a_h = np.where(h <= 1800.0, 1.0, np.where(h <= 2500.0, 1.0 - 0.15 * (h - 1800.0) / 700.0, 0.85 * np.exp(-(h - 2500.0) / 1200.0)))
    pm = np.where(~np.isnan(pm25_chap), pm25_chap, np.where(~np.isnan(pm25_ann), 0.65 * pm25_ann, 31.0))
    q_air = np.clip((65.0 - pm) / 55.0, 0.0, 1.0)
    t_win = np.clip((temp_jan + 16.0) / 34.0, 0.0, 1.0) - 0.30 * np.clip(np.nan_to_num(damp_days, nan=20.0) / 60.0, 0.0, 1.0)
    hw_clim = np.where(~np.isnan(heatwave_days), heatwave_days, np.nan_to_num(hot_days, nan=0.0))
    t_sum = (
        np.clip((30.5 - temp_jul) / 11.5, 0.0, 1.0)
        - 0.35 * np.clip(np.nan_to_num(muggy_days, nan=20.0) / 120.0, 0.0, 1.0)
        - 0.15 * np.clip(hw_clim / 50.0, 0.0, 1.0)
    )
    t_mid = 0.65 * np.clip(np.nan_to_num(comfort_days, nan=150.0) / 260.0, 0.0, 1.0) + 0.35 * (
        1.0 - np.clip(np.abs(np.nan_to_num(hum_ann, nan=70.0) - 62.0) / 28.0, 0.0, 1.0)
    )
    s_clim = fuse_score(np.where(clim_ok, a_h * (0.30 * t_win + 0.30 * t_sum + 0.20 * t_mid + 0.20 * q_air), np.nan))
    s_clim_win = fuse_score(np.where(clim_ok, a_h * (0.65 * t_win + 0.15 * t_mid + 0.20 * q_air), np.nan))
    s_clim_sum = fuse_score(np.where(clim_ok, a_h * (0.65 * t_sum + 0.15 * t_mid + 0.20 * q_air), np.nan))

    has_beds = ~np.isnan(beds_county) & ~np.isnan(pop_raw) & (pop_raw > 0)
    beds_norm = np.where(has_beds, np.clip((beds_county / np.where(has_beds, pop_raw / 1000.0, 1.0)) / 8.0, 0.0, 1.0), 0.50)
    s_med = fuse_score(0.72 * k_3a + 0.20 * np.clip(log1p_pos(np.nan_to_num(hosp3a_cnt, nan=0.0)) / np.log(6.0), 0.0, 1.0) + 0.08 * beds_norm)
    s_trans = fuse_score(trans["u_trans"])

    c_price = 1.0 - np.clip((np.log(p_eff) - np.log(2200.0)) / (np.log(32000.0) - np.log(2200.0)), 0.0, 1.0)
    has_pop = ~np.isnan(pop_raw) & (pop_raw > 0)
    c_scale = np.exp(-((np.log10(np.where(has_pop, pop_raw, 350000.0)) - np.log10(350000.0)) ** 2) / (2.0 * 0.65 ** 2))
    s_cost = fuse_score(np.where(has_pop, 0.75 * c_price + 0.25 * c_scale, c_price))

    sc_a0, sc_4a0, sc_5a0 = np.nan_to_num(sc_a, nan=0.0), np.nan_to_num(sc_4a, nan=0.0), np.nan_to_num(sc_5a, nan=0.0)
    gi0, her0, fher0, vil0 = np.nan_to_num(gi_prod, nan=0.0), np.nan_to_num(herit, nan=0.0), np.nan_to_num(food_herit, nan=0.0), np.nan_to_num(villages, nan=0.0)
    v_scenic = 0.55 * np.clip(log1p_pos(sc_a0) / np.log(16.0), 0.0, 1.0) + 0.30 * np.clip(log1p_pos(sc_4a0) / np.log(6.0), 0.0, 1.0) + 0.15 * np.minimum(1.0, np.maximum(0.0, sc_5a0))
    v_cult = 0.35 * np.clip(log1p_pos(gi0) / np.log(6.0), 0.0, 1.0) + 0.30 * np.clip(log1p_pos(her0 + 2.0 * fher0) / np.log(6.0), 0.0, 1.0) + 0.35 * np.clip(log1p_pos(vil0) / np.log(15.0), 0.0, 1.0)
    ntl_imp = np.maximum(0.0, impute_by_province(ntl_city, prov_codes))
    v_comm = 0.55 * np.clip((log1p_pos(ntl_imp) - np.log(8.0)) / (np.log(90.0) - np.log(8.0)), 0.0, 1.0) + 0.45 * np.clip(c_adj / np.log(25.0), 0.0, 1.0)
    u_live = 0.40 * v_scenic + 0.30 * v_cult + 0.30 * v_comm
    v_slow = (0.50 * v_scenic + 0.50 * v_cult) * np.array([0.65 if t == "市辖区" else 1.0 for t in types])
    s_live = fuse_score(u_live)

    r_eq = 0.70 * np.clip((np.nan_to_num(f("seismic_pga"), nan=0.10) - 0.05) / 0.35, 0.0, 1.0) + 0.30 * np.clip(log1p_pos(np.nan_to_num(f("eq_count_50y"), nan=0.0)) / np.log(50.0), 0.0, 1.0)
    r_ty = 0.60 * np.clip(np.nan_to_num(f("typhoon_count_50y"), nan=0.0) / 35.0, 0.0, 1.0) + 0.40 * np.clip(np.maximum(0.0, np.nan_to_num(f("typhoon_max_wind_ms"), nan=0.0) - 17.2) / 32.8, 0.0, 1.0)
    rain_p = np.where(~np.isnan(heavy_rain_days), heavy_rain_days, np.where(~np.isnan(precip_ann), precip_ann / 220.0, 2.5))
    hw_safe = np.where(~np.isnan(heatwave_days), heatwave_days, np.nan_to_num(hot_days, nan=10.0))
    r_geo = 0.65 * np.clip(log1p_pos(np.nan_to_num(relief, nan=50.0)) / np.log(800.0), 0.0, 1.0) * np.clip(rain_p / 6.5, 0.0, 1.0) + 0.35 * np.clip(hw_safe / 55.0, 0.0, 1.0)
    s_safe = fuse_score(1.0 - (0.40 * r_eq + 0.30 * r_ty + 0.30 * r_geo))

    opt = lambda arr, idx: None if np.isnan(arr[idx]) else float(arr[idx])  # noqa: E731
    opt_int = lambda arr, idx: None if np.isnan(arr[idx]) else int(round(float(arr[idx])))  # noqa: E731
    conn.executemany(
        "UPDATE counties SET score_climate=?, score_climate_winter=?, score_climate_summer=?, "
        "score_medical=?, score_transport=?, score_cost=?, score_livability=?, score_safety=?, "
        "hsr_hub_name=?, hsr_drive_min=?, hsr_daily_trains=?, hsr_direct_cities=?, "
        "airport_hub_name=?, airport_drive_min=?, airport_throughput_pax=?, "
        "highway_distance_km=?, highway_drive_min=?, "
        "cost_tier=?, cost_is_imputed=?, osm_completeness=?, "
        "pop_density=CASE WHEN area_km2>0 AND population>0 THEN ROUND(population*1.0/area_km2,1) ELSE pop_density END "
        "WHERE code=?",
        [
            (opt(s_clim, i), opt(s_clim_win, i), opt(s_clim_sum, i),
             opt(s_med, i), opt(s_trans, i), opt(s_cost, i), opt(s_live, i), opt(s_safe, i),
             trans["hsr_hub_name"][i], opt(trans["hsr_drive_min"], i),
             opt_int(trans["hsr_daily_trains"], i), opt_int(trans["hsr_direct_cities"], i),
             trans["airport_hub_name"][i], opt(trans["airport_drive_min"], i),
             opt_int(trans["airport_throughput_pax"], i),
             opt(trans["highway_distance_km"], i), opt(trans["highway_drive_min"], i),
             cost_tier[i], int(cost_is_imputed[i]), float(osm_comp[i]), codes[i])
            for i in range(n)
        ],
    )
    num_sql = " + ".join(f"{w!r}*COALESCE({c},0)" for c, w in RETIREMENT_W)
    den_sql = " + ".join(f"CASE WHEN {c} IS NOT NULL THEN {w!r} ELSE 0 END" for c, w in RETIREMENT_W)
    conn.execute(f"UPDATE counties SET lying_index = ROUND(({num_sql}) / NULLIF(({den_sql}), 0), 1)")

    lying = np.array([np.nan if r[0] is None else float(r[0]) for r in conn.execute("SELECT lying_index FROM counties ORDER BY code ASC")], dtype=float)
    mining_stats = run_mining(conn, {
        "codes": codes, "names": names, "types": types, "prov_codes": prov_codes,
        "prov_names": prov_names, "city_codes": city_codes,
        "lat": lat, "lng": lng, "elev": elev, "temp_jan": temp_jan, "temp_jul": temp_jul,
        "precip_annual": precip_ann, "humidity_annual": hum_ann, "muggy_days": muggy_days,
        "damp_cold_days": damp_days, "comfort_days": comfort_days, "pm25_chap": pm25_chap,
        "hsr_km": hsr_km, "hosp3a_km": hosp3a_km, "k_hsr": k_hsr, "k_3a": k_3a,
        "price_county": price_county, "p_eff": p_eff, "cost_tier": cost_tier, "cost_is_imputed": cost_is_imputed,
        "u_live": u_live, "v_slow": v_slow, "s_clim": s_clim, "s_med": s_med, "s_trans": s_trans,
        "s_cost": s_cost, "s_live": s_live, "s_safe": s_safe, "lying": lying,
        "traditional_villages": vil0, "scenic_4a_plus": sc_4a0, "gi_products": gi0, "heritage_count": her0,
        "impute": impute_by_province,
    })
    scored_cnt = int((~np.isnan(lying)).sum())
    conn.execute(
        "INSERT INTO pipeline_log(step, detail) VALUES(?, ?) "
        "ON CONFLICT(step) DO UPDATE SET detail=excluded.detail, updated_at=datetime('now')",
        ("04_scores", f"六维评分 {scored_cnt} 县 · 7类原型 · 帕累托 {mining_stats['pareto_count']} 县"),
    )
    return {"scored": scored_cnt, **mining_stats}


def main() -> None:
    t0 = time.perf_counter()
    init_db()
    conn = get_conn()
    try:
        with conn:
            stats = apply_to_db(conn)
    finally:
        conn.close()
    out_path = Path(os.environ.get("MINING_OUTPUT_JSON", PROJECT_ROOT / "data" / "processed" / "mining_output.json"))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    elapsed = round(time.perf_counter() - t0, 2)
    out_path.write_text(json.dumps({**stats, "elapsed_sec": elapsed}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"04_compute_metrics 完成: {stats['scored']} 县, 帕累托 {stats['pareto_count']} 县, 耗时 {elapsed}s")


if __name__ == "__main__":
    main()
