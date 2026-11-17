"""栖居 · 县域生活探索 — FastAPI 服务 (全量本地 SQLite 预计算, 零外部依赖)."""

import json
import math
import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

import orjson
from fastapi import APIRouter, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse

from .db import PROJECT_ROOT, init_db, read_connection
from .scoring import CLIMATE_COLUMNS, DEFAULT_W, PERSONAS, normalize_weights, weighted_expr as _weighted_expr
from .sources import county_evidence, router as sources_router

DEFAULT_CORS_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"

CACHE_NO_STORE = "no-store"
CACHE_STATIC_API = "public, max-age=300, stale-while-revalidate=600"
CACHE_POINTS_API = "public, max-age=120, stale-while-revalidate=300"
CACHE_LIST_API = "public, max-age=60, stale-while-revalidate=300"


class SafeJSONResponse(Response):
    media_type = "application/json"

    def render(self, content) -> bytes:
        return orjson.dumps(content)


def _parse_cors_origins(raw: str | None = None) -> list[str]:
    val = os.environ.get("CORS_ORIGINS", "") if raw is None else raw
    origins = [
        o.strip() if o.strip() == "*" else o.strip().rstrip("/")
        for o in val.split(",")
        if o.strip()
    ]
    return origins or list(DEFAULT_CORS_ORIGINS)


@asynccontextmanager
async def lifespan(app):
    init_db()
    yield


METRICS = {
    "temp_annual", "temp_jan", "temp_jul", "temp_extreme_hot", "temp_extreme_cold",
    "precip_annual", "precip_days", "sunshine_hours", "comfort_days", "hot_days", "cold_days",
    "population", "area_km2", "pop_density",
    "score_climate", "score_climate_winter", "score_climate_summer",
    "score_medical", "score_transport", "score_cost", "score_livability", "score_safety",
    "lying_index", "osm_completeness",
    "hospitals", "rail_stations", "nearest_airport_km", "attractions",
    "chain_stores", "gdp_pc_city", "gdp_county",
    "eq_count_50y", "eq_max_magnitude", "airport_distance_km",
    "heatwave_days", "heavy_rain_days", "dry_spell_days", "elevation_m", "relief_5km_m",
    "pm25_chap", "pm25_annual", "aqi_good_days", "aqi_good_pct", "cnemc_station_dist_km",
    "humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days",
    "precip_days_station", "heatwave_days_station", "heavy_rain_days_station",
    "dry_spell_days_station", "humidity_station", "wmo_station_dist_km",
    "housing_price_county", "new_housing_price_county", "housing_price_city",
    "pop_census7", "pop_resident_wan", "aging_rate_65_county", "aging_rate_65_city",
    "urban_rate_county", "urban_rate_city", "gdp_pc_county",
    "disp_income_urban_county", "fiscal_rev_county", "deposit_county",
    "hospital_beds_county", "ntl_dn_city",
    "rail_distance_km", "hsr_distance_km", "tertiary_hospitals", "tertiary_hospital_km",
    "typhoon_count_50y", "typhoon_max_wind_ms", "seismic_intensity", "seismic_pga",
    "scenic_5a", "scenic_4a_plus", "scenic_a_count",
    "heritage_count", "food_heritage_count", "gi_products", "traditional_villages",
}
SORTED_METRICS = tuple(sorted(METRICS))
assert all(m.isidentifier() for m in SORTED_METRICS)

LIST_FIELDS = (
    "code, name, type, province_name, city_name, lat, lng, coord_scope, "
    "elevation_m, relief_5km_m, population, area_km2, pop_density, "
    "temp_annual, temp_jan, temp_jul, precip_annual, precip_days, sunshine_hours, "
    "comfort_days, hot_days, cold_days, "
    "score_climate, score_climate_winter, score_climate_summer, "
    "score_medical, score_transport, score_cost, score_livability, score_safety, lying_index, "
    "cost_tier, cost_is_imputed, osm_completeness, cluster_id, cluster_name, is_pareto, insight_tags, "
    "hospitals, rail_stations, nearest_airport_km, attractions, "
    "chain_stores, gdp_pc_city, climate_source, climate_period, eq_count_50y, "
    "eq_max_magnitude, airport_distance_km, airport_name, "
    "heatwave_days, heavy_rain_days, dry_spell_days, "
    "pm25_chap, pm25_annual, aqi_good_days, aqi_good_pct, cnemc_station_dist_km, "
    "humidity_annual, humidity_jan, humidity_jul, muggy_days, damp_cold_days, "
    "housing_price_county, new_housing_price_county, housing_price_city, "
    "pop_census7, pop_resident_wan, aging_rate_65_county, aging_rate_65_city, "
    "urban_rate_county, urban_rate_city, gdp_county, gdp_pc_county, "
    "disp_income_urban_county, fiscal_rev_county, deposit_county, "
    "hospital_beds_county, ntl_dn_city, "
    "rail_distance_km, nearest_rail_name, hsr_distance_km, nearest_hsr_name, "
    "tertiary_hospitals, tertiary_hospital_km, nearest_tertiary_hospital, "
    "typhoon_count_50y, typhoon_max_wind_ms, seismic_intensity, seismic_pga, "
    "scenic_5a, scenic_4a_plus, scenic_a_count, "
    "heritage_count, food_heritage_count, gi_products, traditional_villages"
)

api_router = APIRouter()


def _parse_json(raw: str | None, fallback):
    if not raw:
        return fallback
    try:
        val = json.loads(raw)
        return val if isinstance(val, type(fallback)) else fallback
    except (ValueError, TypeError):
        return fallback


@api_router.get("/api/health")
def health(response: Response):
    response.headers["Cache-Control"] = CACHE_NO_STORE
    try:
        with read_connection() as conn:
            counties = conn.execute("SELECT COUNT(*) FROM counties").fetchone()[0]
    except (sqlite3.Error, OSError):
        raise HTTPException(503, "数据库不可用")
    return {"status": "ok", "counties": counties}


@api_router.get("/api/meta")
def meta(response: Response):
    response.headers["Cache-Control"] = CACHE_STATIC_API
    with read_connection() as conn:
        provinces = [r[0] for r in conn.execute(
            "SELECT DISTINCT province_name FROM counties WHERE province_name IS NOT NULL ORDER BY province_name")]
        types = [r[0] for r in conn.execute(
            "SELECT DISTINCT type FROM counties WHERE type IS NOT NULL ORDER BY type")]
        total = conn.execute("SELECT COUNT(*) FROM counties").fetchone()[0]
        scored = conn.execute("SELECT COUNT(*) FROM counties WHERE lying_index IS NOT NULL").fetchone()[0]
        pareto_count = conn.execute("SELECT COUNT(*) FROM counties WHERE is_pareto = 1").fetchone()[0]
        clusters = [dict(r) for r in conn.execute(
            "SELECT cluster_id, cluster_name, color, county_count, summary FROM mining_clusters ORDER BY cluster_id")]
        log = {r["step"]: {"detail": r["detail"], "updated_at": r["updated_at"]}
               for r in conn.execute("SELECT * FROM pipeline_log")}
    return {
        "provinces": provinces, "types": types, "total": total, "scored": scored,
        "pareto_count": pareto_count, "pipeline": log,
        "default_weights": DEFAULT_W, "personas": PERSONAS, "clusters": clusters,
    }


@api_router.get("/api/counties")
def list_counties(request: Request, response: Response):
    response.headers["Cache-Control"] = CACHE_LIST_API
    return query_counties(request.query_params)


def query_counties(p, points: bool = False):
    q = p.get("q", "").strip()
    if len(q) > 100:
        raise HTTPException(400, "搜索关键词不能超过 100 个字符")
    province, ctype = p.get("province"), p.get("type")
    sort, order = p.get("sort", "lying_index"), p.get("order", "desc").lower()
    climate_mode = p.get("climate_mode", "all")
    if climate_mode not in CLIMATE_COLUMNS:
        raise HTTPException(400, f"不支持的 climate_mode: {climate_mode}")
    try:
        page = int(p.get("page", 1))
        raw_page_size = int(p.get("page_size", 50))
        if page < 1 or page > 1_000_000 or raw_page_size < 1:
            raise ValueError()
        page_size = min(500, raw_page_size)
    except ValueError:
        raise HTTPException(400, "page/page_size 必须是正整数，page 不超过 1000000")
    try:
        w = normalize_weights({k: float(p.get(k, DEFAULT_W[k])) for k in DEFAULT_W})
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    where, args = ["1=1"], []
    if q:
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        where.append(
            "(name LIKE ? ESCAPE '\\' OR city_name LIKE ? ESCAPE '\\' "
            "OR province_name LIKE ? ESCAPE '\\' OR code = ?)"
        )
        args.extend([f"%{escaped}%"] * 3 + [q])
    if province:
        where.append("province_name = ?")
        args.append(province)
    if ctype:
        where.append("type = ?")
        args.append(ctype)

    raw_cluster = p.get("cluster_id")
    if raw_cluster is not None and raw_cluster != "":
        try:
            cid = int(raw_cluster)
            if str(cid) != str(raw_cluster).strip() or not (0 <= cid <= 6):
                raise ValueError()
        except ValueError:
            raise HTTPException(400, "cluster_id 必须是 0..6 的整数")
        where.append("cluster_id = ?")
        args.append(cid)

    raw_pareto = str(p.get("pareto_only", "")).strip().lower()
    if raw_pareto in ("1", "true"):
        where.append("is_pareto = 1")
    elif raw_pareto not in ("", "0", "false"):
        raise HTTPException(400, "pareto_only 仅支持 true/false/1/0")

    for key, val in p.items():
        if not key.endswith(("_min", "_max")):
            continue
        metric = key[:-4]
        if metric not in METRICS:
            raise HTTPException(400, f"不支持的筛选指标: {metric}")
        try:
            num = float(val)
            if not math.isfinite(num):
                raise ValueError()
        except ValueError:
            raise HTTPException(400, f"{key} 必须是数值")
        where.append(f"{metric} {'>=' if key.endswith('_min') else '<='} ?")
        args.append(num)

    w_sql = _weighted_expr(w, climate_mode)
    if sort in ("weighted", "lying_index"):
        order_expr = f"({w_sql})"
    elif sort in METRICS:
        order_expr = sort
    else:
        raise HTTPException(400, f"不支持的排序字段: {sort}")
    if order not in ("asc", "desc"):
        raise HTTPException(400, "order 仅支持 asc/desc")

    if points:
        where.extend(["lat IS NOT NULL", "lng IS NOT NULL"])
    where_sql = " AND ".join(where)

    with read_connection() as conn:
        if points:
            rows = conn.execute(
                f"SELECT code, name, lat, lng, ({w_sql}) AS lying_index, cluster_id, is_pareto "
                f"FROM counties WHERE {where_sql}", args).fetchall()
            return {"points": [dict(r) for r in rows]}
        total = conn.execute(f"SELECT COUNT(*) FROM counties WHERE {where_sql}", args).fetchone()[0]
        rows = conn.execute(
            f"SELECT {LIST_FIELDS}, ({w_sql}) AS weighted_index FROM counties WHERE {where_sql} "
            f"ORDER BY {order_expr} {order} NULLS LAST, code ASC LIMIT ? OFFSET ?",
            args + [page_size, (page - 1) * page_size],
        ).fetchall()

    items = [{**dict(r), "insight_tags": _parse_json(r["insight_tags"], [])} for r in rows]
    return {
        "total": total, "page": page, "page_size": page_size,
        "weights": w, "climate_mode": climate_mode, "items": items,
    }


@api_router.get("/api/counties/points")
def county_points(request: Request, response: Response):
    response.headers["Cache-Control"] = CACHE_POINTS_API
    return query_counties(request.query_params, points=True)


@api_router.get("/api/counties/{code}")
def county_detail(code: str, response: Response):
    if not code or len(code) > 32:
        raise HTTPException(404, "未找到该县级单元")
    response.headers["Cache-Control"] = CACHE_STATIC_API
    with read_connection() as conn:
        row = conn.execute("SELECT * FROM counties WHERE code=?", (code,)).fetchone()
        if not row:
            raise HTTPException(404, "未找到该县级单元")
        monthly = conn.execute(
            "SELECT month, temp, precip FROM climate_monthly WHERE code=? ORDER BY month", (code,)).fetchall()
        sim_rows = conn.execute(
            "SELECT s.kind, t.code, t.name, t.province_name, t.city_name, "
            "s.similarity, s.reason, t.lying_index, t.score_climate, "
            "t.housing_price_county, t.cost_tier, t.elevation_m, "
            "t.hsr_distance_km, t.tertiary_hospital_km "
            "FROM county_similar s JOIN counties t ON t.code = s.target_code "
            "WHERE s.code = ? ORDER BY s.kind, s.rank", (code,)).fetchall()
        evidence = county_evidence(code, conn=conn)

    detail = {**dict(row), "insight_tags": _parse_json(row["insight_tags"], [])}
    similar_climate, similar_alt = [], []
    for sr in sim_rows:
        item = dict(sr)
        (similar_climate if item.pop("kind") == "climate" else similar_alt).append(item)
    return {
        **detail, "monthly_climate": [dict(m) for m in monthly],
        "similar_climate": similar_climate, "similar_alt": similar_alt, **evidence,
    }


@api_router.get("/api/stats/clusters")
def stats_clusters(response: Response):
    response.headers["Cache-Control"] = CACHE_STATIC_API
    with read_connection() as conn:
        cluster_rows = conn.execute(
            "SELECT cluster_id, cluster_name, color, county_count, summary, top_codes, avg_scores "
            "FROM mining_clusters ORDER BY cluster_id").fetchall()
        point_rows = conn.execute(
            "SELECT code, name, province_name, cluster_id, cluster_name, "
            "pca_x, pca_y, lying_index, is_pareto "
            "FROM counties WHERE pca_x IS NOT NULL AND pca_y IS NOT NULL ORDER BY code").fetchall()
    clusters = [
        {**dict(r), "top_codes": _parse_json(r["top_codes"], []), "avg_scores": _parse_json(r["avg_scores"], {})}
        for r in cluster_rows
    ]
    return {"clusters": clusters, "points": [dict(r) for r in point_rows]}


@api_router.get("/api/stats/distributions")
def distributions(response: Response):
    response.headers["Cache-Control"] = CACHE_STATIC_API
    cols_sql = ", ".join(SORTED_METRICS)
    with read_connection() as conn:
        cur = conn.cursor()
        cur.row_factory = None
        rows = cur.execute(f"SELECT {cols_sql} FROM counties").fetchall()
    isfinite = math.isfinite
    result = {}
    bins = 24
    for m, col in zip(SORTED_METRICS, zip(*rows)):
        vals = [v for v in col if isinstance(v, (int, float)) and not isinstance(v, bool) and isfinite(v)]
        if not vals:
            continue
        vals.sort()
        n = len(vals)
        lo, hi = vals[0], vals[-1]
        step = (hi - lo) / bins if hi > lo else 1.0
        counts = [0] * bins
        for v in vals:
            counts[min(int((v - lo) / step), bins - 1)] += 1
        mid = n // 2
        median = vals[mid] if n % 2 else (vals[mid - 1] + vals[mid]) / 2
        result[m] = {
            "n": n, "min": lo, "max": hi,
            "mean": round(sum(vals) / n, 1), "median": round(median, 1),
            "p25": round(vals[n // 4], 1), "p75": round(vals[3 * n // 4], 1),
            "bins": [{"from": round(lo + i * step, 1), "to": round(lo + (i + 1) * step, 1), "count": counts[i]}
                     for i in range(bins)],
        }
    return result


def _serve_spa(full_path: str, dist_root: Path):
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(404, "Not Found")
    if "\x00" in full_path or "\\" in full_path or ".." in Path(full_path).parts:
        raise HTTPException(404, "Not Found")
    if not dist_root.is_dir():
        raise HTTPException(404, "Not Found")
    root = dist_root.resolve()
    index_file = (root / "index.html").resolve()
    if not index_file.is_relative_to(root) or not index_file.is_file():
        raise HTTPException(404, "Not Found")
    rel = full_path.lstrip("/")
    if rel:
        candidate = (root / rel).resolve()
        if not candidate.is_relative_to(root):
            raise HTTPException(404, "Not Found")
        if candidate == index_file:
            return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
        if candidate.is_file():
            cache = (
                "public, max-age=31536000, immutable"
                if rel.startswith("assets/")
                else "public, max-age=3600"
            )
            return FileResponse(candidate, headers={"Cache-Control": cache})
        if rel.startswith("assets/") or "." in Path(rel).name:
            raise HTTPException(404, "Not Found")
    return FileResponse(index_file, headers={"Cache-Control": "no-cache"})


def create_app(dist_dir: Path | None = None, cors_origins: list[str] | None = None) -> FastAPI:
    instance = FastAPI(
        title="栖居 · 县域生活探索 API",
        default_response_class=SafeJSONResponse,
        lifespan=lifespan,
    )
    instance.add_middleware(GZipMiddleware, minimum_size=500, compresslevel=5)
    instance.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins if cors_origins is not None else _parse_cors_origins(),
        allow_methods=["*"],
        allow_headers=["*"],
    )
    instance.include_router(sources_router)
    instance.include_router(api_router)
    target_dist = dist_dir if dist_dir is not None else FRONTEND_DIST

    @instance.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def spa_fallback(full_path: str):
        return _serve_spa(full_path, target_dist)

    return instance


app = create_app()
