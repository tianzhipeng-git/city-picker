"""养老躺平城市选择器 — FastAPI 服务.

数据全部来自预跑的本地 SQLite(data/city_picker.db), 查询时不访问外部网络.
"""

import statistics
import math
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import ORJSONResponse

from .db import get_conn, init_db
from .scoring import DEFAULT_W, normalize_weights, weighted_expr as _weighted_expr
from .sources import router as sources_router, county_evidence


@asynccontextmanager
async def lifespan(app):
    init_db()
    yield


app = FastAPI(title="栖居 · 县域生活探索 API", default_response_class=ORJSONResponse, lifespan=lifespan)
app.include_router(sources_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 可筛选/排序的数值指标白名单
METRICS = {
    "temp_annual", "temp_jan", "temp_jul", "temp_extreme_hot", "temp_extreme_cold",
    "precip_annual", "precip_days", "sunshine_hours", "comfort_days",
    "hot_days", "cold_days", "population", "area_km2", "pop_density",
    "score_winter", "score_summer", "score_comfort", "score_scale", "lying_index",
    "hospitals", "rail_stations", "nearest_airport_km", "attractions",
    "chain_stores", "gdp_pc_city", "gdp_county",
    "eq_count_50y", "eq_max_magnitude", "airport_distance_km",
    "heatwave_days", "heavy_rain_days", "dry_spell_days",
    # 地理地形
    "elevation_m", "relief_5km_m",
    # 空气与温湿气候
    "pm25_chap", "pm25_annual", "aqi_good_days", "aqi_good_pct", "cnemc_station_dist_km",
    "humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days",
    "precip_days_station", "heatwave_days_station", "heavy_rain_days_station",
    "dry_spell_days_station", "humidity_station", "wmo_station_dist_km",
    # 房价、七普与社会经济
    "housing_price_county", "new_housing_price_county", "housing_price_city",
    "pop_census7", "pop_resident_wan", "aging_rate_65_county", "aging_rate_65_city",
    "urban_rate_county", "urban_rate_city", "gdp_pc_county",
    "disp_income_urban_county", "fiscal_rev_county", "deposit_county",
    "hospital_beds_county", "ntl_dn_city",
    # 铁路与医疗
    "rail_distance_km", "hsr_distance_km", "tertiary_hospitals", "tertiary_hospital_km",
    # 灾害与文旅饮食
    "typhoon_count_50y", "typhoon_max_wind_ms", "seismic_intensity", "seismic_pga",
    "scenic_5a", "scenic_4a_plus", "scenic_a_count",
    "heritage_count", "food_heritage_count", "gi_products", "traditional_villages",
}
LIST_FIELDS = (
    "code, name, type, province_name, city_name, lat, lng, coord_scope, "
    "elevation_m, relief_5km_m, population, area_km2, pop_density, "
    "temp_annual, temp_jan, temp_jul, precip_annual, precip_days, sunshine_hours, "
    "comfort_days, hot_days, cold_days, score_winter, score_summer, "
    "score_comfort, score_scale, lying_index, "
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
@app.get("/api/meta")
def meta():
    conn = get_conn()
    provinces = [r[0] for r in conn.execute(
        "SELECT DISTINCT province_name FROM counties ORDER BY province_name")]
    types = [r[0] for r in conn.execute(
        "SELECT DISTINCT type FROM counties ORDER BY type")]
    total = conn.execute("SELECT COUNT(*) FROM counties").fetchone()[0]
    scored = conn.execute(
        "SELECT COUNT(*) FROM counties WHERE lying_index IS NOT NULL").fetchone()[0]
    log = {r["step"]: {"detail": r["detail"], "updated_at": r["updated_at"]}
           for r in conn.execute("SELECT * FROM pipeline_log")}
    conn.close()
    return {
        "provinces": provinces, "types": types, "total": total,
        "scored": scored, "pipeline": log, "default_weights": DEFAULT_W,
    }


@app.get("/api/counties")
def list_counties(request: Request):
    """列表接口. 支持动态范围筛选: 任意指标可传 {metric}_min / {metric}_max,
    如 temp_jan_min=10&precip_annual_max=1500; 排序支持自定义权重指数."""
    return query_counties(request.query_params)


def query_counties(p, points=False):
    q = p.get("q", "")
    province = p.get("province")
    ctype = p.get("type")
    sort = p.get("sort", "lying_index")
    order = p.get("order", "desc")
    try:
        page = max(1, int(p.get("page", 1)))
        if page > 1_000_000:
            raise ValueError()
        page_size = min(500, max(1, int(p.get("page_size", 50))))
    except ValueError:
        raise HTTPException(400, "page/page_size 必须是整数，page 不超过 1000000")
    try:
        w = normalize_weights({k: float(p.get(k, DEFAULT_W[k])) for k in DEFAULT_W})
    except ValueError as exc:
        raise HTTPException(400, str(exc))

    where, args = ["1=1"], []
    if q:
        where.append("(name LIKE ? OR city_name LIKE ? OR province_name LIKE ? OR code = ?)")
        args.extend([f"%{q}%"] * 3 + [q])
    if province:
        where.append("province_name = ?")
        args.append(province)
    if ctype:
        where.append("type = ?")
        args.append(ctype)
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

    # 排序列: 预计算指标或自定义加权指数
    if sort in ("weighted", "lying_index"):
        order_expr = f"({_weighted_expr(w)})"
    elif sort in METRICS:
        order_expr = sort
    else:
        raise HTTPException(400, f"不支持的排序字段: {sort}")
    if order not in ("asc", "desc"):
        raise HTTPException(400, "order 仅支持 asc/desc")

    if points:
        where.extend(["lat IS NOT NULL", "lng IS NOT NULL"])
    where_sql = " AND ".join(where)
    conn = get_conn()
    total = conn.execute(
        f"SELECT COUNT(*) FROM counties WHERE {where_sql}", args).fetchone()[0]
    if points:
        rows = conn.execute(
            f"SELECT code,name,lat,lng,({_weighted_expr(w)}) AS lying_index FROM counties WHERE {where_sql}", args).fetchall()
        conn.close()
        return {"points": [dict(r) for r in rows]}
    rows = conn.execute(
        f"SELECT {LIST_FIELDS}, ({_weighted_expr(w)}) AS weighted_index "
        f"FROM counties WHERE {where_sql} "
        f"ORDER BY {order_expr} {order} NULLS LAST, code ASC LIMIT ? OFFSET ?",
        args + [page_size, (page - 1) * page_size],
    ).fetchall()
    conn.close()
    return {
        "total": total, "page": page, "page_size": page_size,
        "weights": w,
        "items": [dict(r) for r in rows],
    }


@app.get("/api/counties/points")
def county_points(request: Request):
    return query_counties(request.query_params, points=True)


@app.get("/api/counties/{code}")
def county_detail(code: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM counties WHERE code=?", (code,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "未找到该县级单元")
    monthly = conn.execute(
        "SELECT month, temp, precip FROM climate_monthly WHERE code=? ORDER BY month",
        (code,),
    ).fetchall()
    conn.close()
    return {**dict(row), "monthly_climate": [dict(m) for m in monthly], **county_evidence(code)}


@app.get("/api/stats/distributions")
def distributions():
    """各指标分布统计(直方图 + 分位数), 供前端统计页使用."""
    conn = get_conn()
    result = {}
    for m in sorted(METRICS):
        vals = [r[0] for r in conn.execute(
            f"SELECT {m} FROM counties WHERE {m} IS NOT NULL")]
        if not vals:
            continue
        vals.sort()
        lo, hi = vals[0], vals[-1]
        bins = 24
        step = (hi - lo) / bins if hi > lo else 1.0
        counts = [0] * bins
        for v in vals:
            idx = min(int((v - lo) / step), bins - 1)
            counts[idx] += 1
        result[m] = {
            "n": len(vals),
            "min": lo, "max": hi,
            "mean": round(statistics.fmean(vals), 1),
            "median": round(statistics.median(vals), 1),
            "p25": round(vals[len(vals) // 4], 1),
            "p75": round(vals[3 * len(vals) // 4], 1),
            "bins": [
                {"from": round(lo + i * step, 1), "to": round(lo + (i + 1) * step, 1),
                 "count": counts[i]}
                for i in range(bins)
            ],
        }
    conn.close()
    return result
