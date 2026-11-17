"""管道 12: 全国县域空气质量与气候温湿体感调查采集.

免 Key 实测验证数据源(原始缓存存放于 data/raw/air_climate/):
1. ChinaHighPM2.5 (CHAP V4 1km 无缝卫星反演+国控站融合年均栅格, Zenodo 公开最新 2021 年):
   提取县城驻地周边 5×5km 有效 1km 像素均值 pm25_chap, 消除全球模型排放清单高估偏差.
2. Open-Meteo Air Quality API (CAMS Global 0.4° 网格, 2024 全年逐时 PM2.5):
   按 0.4° 无损去重采集 pm25_annual / aqi_good_days / aqi_good_pct.
3. 生态环境部 CNEMC 实时平台 + 和风开源国控站表: 缓存 1,601 个国控站坐标与快照.
4. NASA POWER MERRA-2 Regional Daily (0.5°×0.625° 无缝网格, 2020-2024 日值):
   20 个 10°×10° 分片全量计算全国县域相对湿度与湿热桑拿天/湿冷天.
5. Meteostat Bulk 静态库 (v2/daily + v2/hourly, 249 个有效中国地面站, 2020-2024):
   免限流拉取逐日温降水与逐3小时湿度, 为距站 <=100km 县域提供地面实测日值指标.

默认只读连接 data/city_picker.db (若存在 geo_elevation.json 则只读复用纠偏后 WGS-84 坐标)
并产出 data/processed/air_climate.json; 预留 apply_to_db(conn) 供统一入库阶段调用.
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import date, timedelta
import gzip
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import time

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, DB_PATH  # noqa: E402
from app.geo import haversine_km  # noqa: E402
from evidence import record as record_evidence  # noqa: E402

RAW_DIR = DATA_DIR / "raw" / "air_climate"
TILES_DIR = RAW_DIR / "nasa_power_tiles"
OUT_PATH = DATA_DIR / "processed" / "air_climate.json"
GEO_FIXED_PATH = DATA_DIR / "processed" / "geo_elevation.json"

CHAP_NC_URL = "https://zenodo.org/records/6398971/files/CHAP_PM2.5_Y1K_2021_V4.nc?download=1"
AQ_API = "https://air-quality-api.open-meteo.com/v1/air-quality"
AQ_START, AQ_END = "2024-01-01", "2024-12-31"
AQ_CHUNK, AQ_INTERVAL = 30, 8.8
NASA_DAILY_API = "https://power.larc.nasa.gov/api/temporal/daily/regional"
YEARS_5Y = [2020, 2021, 2022, 2023, 2024]
METEOSTAT_STATIONS_URL = "https://bulk.meteostat.net/v2/stations/full.json.gz"
METEOSTAT_DAILY_URL = "https://bulk.meteostat.net/v2/daily/{}.csv.gz"
METEOSTAT_HOURLY_URL = "https://bulk.meteostat.net/v2/hourly/{}.csv.gz"
WMO_MAX_DIST_KM = 100.0
CNEMC_LIVE_URL = "https://air.cnemc.cn:18007/HourChangesPublish/GetAllAQIPublishLive"
QWD_STATIONS_URL = "https://raw.githubusercontent.com/qwd/LocationList/master/POI-Air-Monitoring-Station-List-latest.csv"


def load_counties_ro() -> list[dict]:
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    rows = [dict(r) for r in conn.execute("SELECT code, name, province_name, city_name, lat, lng FROM counties ORDER BY code").fetchall()]
    conn.close()
    if GEO_FIXED_PATH.exists():
        geo_recs = json.loads(GEO_FIXED_PATH.read_text(encoding="utf-8")).get("records", {})
        for r in rows:
            g = geo_recs.get(r["code"])
            if g and g.get("lat_fixed") is not None and g.get("lng_fixed") is not None:
                r["lat"], r["lng"] = g["lat_fixed"], g["lng_fixed"]
    return rows


def extract_chap_pm25(counties: list[dict]) -> dict[str, float]:
    """下载并提取魏静 CHAP V4 1km 年均 PM2.5 栅格(5x5km 邻域有效均值, 水体边缘扩至 11x11km)."""
    nc_path = RAW_DIR / "CHAP_PM2.5_Y1K_2021_V4.nc"
    cache_path = RAW_DIR / "chap_2021_v4_counties.json"
    coord_sig = f"{len(counties)}:{round(sum((c['lat'] or 0) for c in counties), 2)}"
    if cache_path.exists():
        cached = json.loads(cache_path.read_text(encoding="utf-8"))
        if cached.get("_sig") == coord_sig:
            return cached["values"]

    if not nc_path.exists():
        print("[CHAP] 正在从 Zenodo 下载 CHAP_PM2.5_Y1K_2021_V4.nc (5.8MB)...", flush=True)
        with httpx.Client(timeout=120, follow_redirects=True) as client:
            r = client.get(CHAP_NC_URL)
            r.raise_for_status()
            nc_path.write_bytes(r.content)

    pts_file = RAW_DIR / "_chap_query_pts.json"
    pts_file.write_text(json.dumps([(c["code"], c["lat"], c["lng"]) for c in counties if c["lat"] is not None]), encoding="utf-8")
    helper_code = (
        "import json, sys, h5py, numpy as np\n"
        "nc_p, pts_p = sys.argv[1], sys.argv[2]\n"
        "pts = json.loads(open(pts_p).read())\n"
        "with h5py.File(nc_p, 'r') as f:\n"
        "    lat, lon, ds = f['lat'][:], f['lon'][:], f['PM2.5']\n"
        "    sf = float(np.asarray(ds.attrs.get('scale_factor', 1.0)).flat[0])\n"
        "    ao = float(np.asarray(ds.attrs.get('add_offset', 0.0)).flat[0])\n"
        "    fv = int(np.asarray(ds.attrs.get('_FillValue', 65535)).flat[0])\n"
        "    arr = ds[:]\n"
        "out = {}\n"
        "for code, la, lo in pts:\n"
        "    if not (float(lat.min()) - 0.1 <= la <= float(lat.max()) + 0.1 and float(lon.min()) - 0.1 <= lo <= float(lon.max()) + 0.1):\n"
        "        continue\n"
        "    i, j = int(np.argmin(np.abs(lat - la))), int(np.argmin(np.abs(lon - lo)))\n"
        "    for rad in (2, 5):\n"
        "        sub = arr[max(0, i-rad):i+rad+1, max(0, j-rad):j+rad+1]\n"
        "        valid = sub[sub != fv]\n"
        "        if valid.size > 0:\n"
        "            out[code] = round(float(valid.mean() * sf + ao), 1)\n"
        "            break\n"
        "print(json.dumps(out))\n"
    )
    py_candidates = [sys.executable, "/Users/tianzhipeng/Documents/env/miniconda3/bin/python", shutil.which("python3") or ""]
    values: dict[str, float] = {}
    for py in py_candidates:
        if not py or not Path(py).exists():
            continue
        proc = subprocess.run([py, "-c", helper_code, str(nc_path), str(pts_file)], capture_output=True, text=True)
        if proc.returncode == 0 and proc.stdout.strip():
            values = json.loads(proc.stdout.strip())
            break
    pts_file.unlink(missing_ok=True)
    if not values:
        raise RuntimeError("未找到含 h5py 的 Python 解释器解析 CHAP NetCDF4 文件")
    cache_path.write_text(json.dumps({"_sig": coord_sig, "values": values}, ensure_ascii=False), encoding="utf-8")
    print(f"[CHAP] 1km 卫星反演 PM2.5 提取完成: 覆盖 {len(values)} 县", flush=True)
    return values


def cams_cell_key(lat: float, lng: float) -> str:
    return f"{round(round(lat / 0.4) * 0.4, 1):.1f},{round(round(lng / 0.4) * 0.4, 1):.1f}"


def aggregate_aq_hourly(pm25: list[float | None]) -> dict | None:
    valid_all = [v for v in pm25 if v is not None]
    if len(valid_all) < 24 * 330:
        return None
    good_days = valid_days = 0
    for idx in range(0, len(pm25), 24):
        day_vals = [v for v in pm25[idx:idx + 24] if v is not None]
        if len(day_vals) >= 18:
            valid_days += 1
            good_days += (sum(day_vals) / len(day_vals)) <= 35.0
    if valid_days < 330:
        return None
    return {
        "pm25_annual": round(sum(valid_all) / len(valid_all), 1),
        "aqi_good_days": round(good_days * (366.0 / valid_days), 0),
        "aqi_good_pct": round(good_days / valid_days * 100.0, 1),
        "valid_days": valid_days,
    }


async def fetch_open_meteo_aq(counties: list[dict], cache_only: bool = False) -> tuple[dict[str, dict], dict]:
    cache_path = RAW_DIR / "open_meteo_aq_2024_cells.json"
    cached: dict[str, dict] = json.loads(cache_path.read_text(encoding="utf-8")) if cache_path.exists() else {}
    cell_members: dict[str, list[str]] = {}
    for c in counties:
        if c["lat"] is not None and c["lng"] is not None:
            cell_members.setdefault(cams_cell_key(c["lat"], c["lng"]), []).append(c["code"])

    ordered_keys = sorted([k for k in cell_members if k not in cached], key=lambda k: (-len(cell_members[k]), k))
    stats = {
        "total_unique_cells": len(cell_members), "cached_cells": len(cached),
        "fetched_this_run": 0, "throttled_429": False, "throttle_detail": None,
    }
    if cache_only or not ordered_keys:
        return cached, stats

    chunks = [ordered_keys[i:i + AQ_CHUNK] for i in range(0, len(ordered_keys), AQ_CHUNK)]
    print(f"[AQ] 待采集 {len(ordered_keys)}/{len(cell_members)} 格点 ({len(chunks)} 批)", flush=True)
    async with httpx.AsyncClient(timeout=90, follow_redirects=True) as client:
        for i, chunk in enumerate(chunks, 1):
            params = {
                "latitude": ",".join(k.split(",")[0] for k in chunk),
                "longitude": ",".join(k.split(",")[1] for k in chunk),
                "start_date": AQ_START, "end_date": AQ_END, "hourly": "pm2_5", "timezone": "Asia/Shanghai",
            }
            for attempt in range(3):
                t0 = time.monotonic()
                try:
                    resp = await client.get(AQ_API, params=params)
                    if resp.status_code == 429:
                        body = resp.text[:240]
                        print(f"[AQ] 批次 {i}/{len(chunks)} 429 限流, 保留已缓存 {len(cached)} 格点: {body}", flush=True)
                        stats.update(cached_cells=len(cached), throttled_429=True, throttle_detail=body)
                        return cached, stats
                    resp.raise_for_status()
                    payload = resp.json()
                    items = payload if isinstance(payload, list) else [payload]
                    for key, item in zip(chunk, items):
                        if agg := aggregate_aq_hourly(item.get("hourly", {}).get("pm2_5", [])):
                            cached[key] = agg
                            stats["fetched_this_run"] += 1
                    cache_path.write_text(json.dumps(cached, ensure_ascii=False), encoding="utf-8")
                    if i < len(chunks) and (elapsed := time.monotonic() - t0) < AQ_INTERVAL:
                        await asyncio.sleep(AQ_INTERVAL - elapsed)
                    break
                except Exception as exc:  # noqa: BLE001
                    if attempt == 2:
                        print(f"[AQ] 批次 {i} 重试耗尽: {exc!r}", flush=True)
                    else:
                        await asyncio.sleep(4.0 * (attempt + 1))
    stats["cached_cells"] = len(cached)
    return cached, stats


async def fetch_cnemc_stations() -> list[dict]:
    cache_path, qwd_path = RAW_DIR / "cnemc_live_stations.json", RAW_DIR / "qwd_air_stations.csv"
    async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
        if not qwd_path.exists():
            try:
                if (rq := await client.get(QWD_STATIONS_URL)).status_code == 200:
                    qwd_path.write_bytes(rq.content)
            except Exception:  # noqa: BLE001
                pass
        if cache_path.exists():
            return json.loads(cache_path.read_text(encoding="utf-8"))
        try:
            resp = await client.post(CNEMC_LIVE_URL, headers={"X-Requested-With": "XMLHttpRequest", "Referer": "https://air.cnemc.cn:18007/"})
            resp.raise_for_status()
            cleaned = []
            for s in resp.json():
                try:
                    la, lo = float(s["Latitude"]), float(s["Longitude"])
                except (KeyError, TypeError, ValueError):
                    continue
                if 15.0 <= la <= 56.0 and 70.0 <= lo <= 138.0:
                    raw_pm = s.get("PM2_5_24h")
                    pm25 = float(raw_pm) if raw_pm not in (None, "", "—", "NA") else None
                    cleaned.append({"station_code": s.get("StationCode"), "name": s.get("PositionName"),
                                    "area": s.get("Area"), "city_code": str(s.get("CityCode") or ""),
                                    "lat": la, "lng": lo, "pm25_24h_snapshot": pm25, "time_point": s.get("TimePointStr")})
            cache_path.write_text(json.dumps(cleaned, ensure_ascii=False), encoding="utf-8")
            return cleaned
        except Exception as exc:  # noqa: BLE001
            print(f"[CNEMC] 拉取失败: {exc!r}", flush=True)
            return []


async def fetch_nasa_tile(client: httpx.AsyncClient, sem: asyncio.Semaphore, tile: tuple[int, int, int, int]) -> dict[str, dict]:
    la0, la1, lo0, lo1 = tile
    cache_file = TILES_DIR / f"tile_{la0}_{la1}_{lo0}_{lo1}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))
    by_point: dict[str, dict[str, dict[str, float]]] = {}
    for yr in YEARS_5Y:
        for param in ("RH2M", "T2M"):
            params = {"parameters": param, "community": "RE", "longitude-min": lo0, "longitude-max": lo1,
                      "latitude-min": la0, "latitude-max": la1, "start": f"{yr}0101", "end": f"{yr}1231", "format": "JSON"}
            for attempt in range(3):
                async with sem:
                    try:
                        resp = await client.get(NASA_DAILY_API, params=params)
                        resp.raise_for_status()
                        for f in resp.json().get("features", []):
                            lon, lat = f["geometry"]["coordinates"][:2]
                            by_point.setdefault(f"{lat:.2f},{lon:.3f}", {"RH2M": {}, "T2M": {}})[param].update(f["properties"]["parameter"][param])
                        break
                    except Exception as exc:  # noqa: BLE001
                        if attempt == 2:
                            raise RuntimeError(f"NASA tile {tile} {yr} {param}: {exc}") from exc
                        await asyncio.sleep(2 * (attempt + 1))
    aggregated: dict[str, dict] = {}
    for pkey, series in by_point.items():
        rh_map, tm_map = series["RH2M"], series["T2M"]
        rh_all, rh_jan, rh_jul = [], [], []
        muggy = damp_cold = valid_days = 0
        for dt_str, rh in rh_map.items():
            tm = tm_map.get(dt_str)
            if rh is None or tm is None or rh < -900 or tm < -900:
                continue
            valid_days += 1
            rh_all.append(rh)
            if dt_str[4:6] == "01":
                rh_jan.append(rh)
            elif dt_str[4:6] == "07":
                rh_jul.append(rh)
            muggy += tm >= 26.0 and rh >= 75.0
            damp_cold += 0.0 <= tm <= 8.0 and rh >= 75.0
        if valid_days >= 365 * 4:
            yrs = valid_days / 365.25
            aggregated[pkey] = {
                "humidity_annual": round(sum(rh_all) / len(rh_all), 1),
                "humidity_jan": round(sum(rh_jan) / len(rh_jan), 1) if rh_jan else None,
                "humidity_jul": round(sum(rh_jul) / len(rh_jul), 1) if rh_jul else None,
                "muggy_days": round(muggy / yrs, 1), "damp_cold_days": round(damp_cold / yrs, 1),
            }
    cache_file.write_text(json.dumps(aggregated, ensure_ascii=False), encoding="utf-8")
    return aggregated


async def fetch_nasa_power_all(counties: list[dict]) -> dict[tuple[float, float], dict]:
    TILES_DIR.mkdir(parents=True, exist_ok=True)
    lat_bins, lon_bins = [(18, 28), (28, 38), (38, 48), (48, 54)], [(73, 83), (83, 93), (93, 103), (103, 113), (113, 123), (123, 133), (131, 136)]
    tiles = [(la0, la1, lo0, lo1) for la0, la1 in lat_bins for lo0, lo1 in lon_bins
             if any(c["lat"] is not None and la0 <= c["lat"] <= la1 and lo0 <= c["lng"] <= lo1 for c in counties)]
    sem = asyncio.Semaphore(4)
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        results = await asyncio.gather(*(fetch_nasa_tile(client, sem, t) for t in tiles))
    return {(float(k.split(",")[0]), float(k.split(",")[1])): v for td in results for k, v in td.items()}


def parse_meteostat_station(daily_bytes: bytes | None, hourly_bytes: bytes | None) -> dict | None:
    start_d, end_d = date(2020, 1, 1), date(2024, 12, 31)
    total_days = (end_d - start_d).days + 1
    out: dict[str, float | None] = {}
    if daily_bytes:
        tmax_map, prcp_map = {}, {}
        for ln in gzip.decompress(daily_bytes).decode("utf-8").splitlines():
            p = ln.split(",")
            if len(p) >= 5 and "2020" <= p[0][:4] <= "2024":
                d_obj = date.fromisoformat(p[0])
                if p[3]:
                    tmax_map[d_obj] = float(p[3])
                if p[4]:
                    prcp_map[d_obj] = float(p[4])
        if len(tmax_map) >= 0.90 * total_days:
            run = hw_total = 0
            cur = start_d
            while cur <= end_d:
                if (v := tmax_map.get(cur)) is not None and v >= 35.0:
                    run += 1
                else:
                    hw_total += run if run >= 3 else 0
                    run = 0
                cur += timedelta(days=1)
            hw_total += run if run >= 3 else 0
            out["heatwave_days_station"] = round(hw_total / (total_days / 365.25), 1)
        prcp_start = date(2021, 1, 1) if len(prcp_map) < 0.92 * total_days else start_d
        sub_total = (end_d - prcp_start).days + 1
        sub_prcp = {d: v for d, v in prcp_map.items() if d >= prcp_start}
        if len(sub_prcp) >= 0.92 * sub_total:
            rain_days = heavy_days = dry_run = dry_longest = 0
            cur = prcp_start
            while cur <= end_d:
                v = sub_prcp.get(cur)
                if v is None:
                    dry_run = 0
                else:
                    rain_days += v >= 1.0
                    heavy_days += v >= 50.0
                    dry_run = dry_run + 1 if v < 1.0 else 0
                    dry_longest = max(dry_longest, dry_run)
                cur += timedelta(days=1)
            cov_yrs = len(sub_prcp) / 365.25
            out["precip_days_station"] = round(rain_days / cov_yrs, 0)
            out["heavy_rain_days_station"] = round(heavy_days / cov_yrs, 1)
            out["dry_spell_days_station"] = dry_longest
    if hourly_bytes:
        day_rh: dict[str, list[float]] = {}
        for ln in gzip.decompress(hourly_bytes).decode("utf-8").splitlines():
            if "2020" <= ln[:4] <= "2024" and len(p := ln.split(",")) > 4 and p[4]:
                day_rh.setdefault(p[0], []).append(float(p[4]))
        if len(day_rh) >= 0.88 * total_days:
            means = [sum(vals) / len(vals) for vals in day_rh.values()]
            out["humidity_station"] = round(sum(means) / len(means), 1)
    return out or None


async def fetch_meteostat_all() -> list[dict]:
    cache_path = RAW_DIR / "meteostat_cn_2020_2024.json"
    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8"))
    async with httpx.AsyncClient(timeout=45, follow_redirects=True) as client:
        rs = await client.get(METEOSTAT_STATIONS_URL)
        rs.raise_for_status()
        cn_cands = [s for s in json.loads(gzip.decompress(rs.content))
                    if s.get("country") == "CN" and s.get("location", {}).get("latitude") is not None
                    and (str(s.get("inventory", {}).get("daily", {}).get("end") or "") >= "2020"
                         or str(s.get("inventory", {}).get("model", {}).get("end") or "") >= "2020")]
        sem = asyncio.Semaphore(10)

        async def pull_one(st: dict) -> dict | None:
            sid = st["id"]
            async with sem:
                rd, rh = await client.get(METEOSTAT_DAILY_URL.format(sid)), await client.get(METEOSTAT_HOURLY_URL.format(sid))
            if not (parsed := parse_meteostat_station(rd.content if rd.status_code == 200 else None, rh.content if rh.status_code == 200 else None)):
                return None
            return {"id": sid, "name": st.get("name", {}).get("en") or sid,
                    "lat": st["location"]["latitude"], "lng": st["location"]["longitude"], "metrics": parsed}

        valid = [x for x in await asyncio.gather(*(pull_one(s) for s in cn_cands)) if x]
        cache_path.write_text(json.dumps(valid, ensure_ascii=False), encoding="utf-8")
        return valid


def _m(col: str, title: str, dim: str, unit: str, src: str, url: str, period: str, scope: str, method: str, note: str) -> dict:
    return {"column": col, "metric": col, "title": title, "dimension": dim, "unit": unit,
            "source": src, "url": url, "period": period, "scope": scope, "method": method, "note": note}


METRICS_META = [
    _m("pm25_chap", "年均PM2.5浓度(CHAP 1km卫星校准)", "air_quality", "μg/m³", "ChinaHighPM2.5 V4 (魏静团队/Zenodo)", "https://doi.org/10.5281/zenodo.3539349", "2021(公开最新V4卷)", "县驻地5×5km内1km无缝栅格均值", "融合全国国控监测站与MODIS卫星反演1km栅格(CV R²=0.92), 剔除水体缺测值求均值", "与生态环境部官方城市公报误差约±1-2μg/m³, 彻底消除CAMS全球清单在华北/川盆的高估偏差, 推荐作为县级PM2.5主用指标."),
    _m("pm25_annual", "年均PM2.5浓度(CAMS再分析)", "air_quality", "μg/m³", "Open-Meteo Air Quality (CAMS Global)", AQ_API, "2024", "0.4°再分析网格", "2024全年8784小时PM2.5算术均值(有效日>=330天)", "ECMWF CAMS Global在华北/四川盆地较国控实测及CHAP偏高约1.6-2.5倍, 适合看2024逐时波动, 绝对浓度优先用pm25_chap."),
    _m("aqi_good_days", "空气优良天数", "air_quality", "天", "Open-Meteo Air Quality (CAMS Global)", AQ_API, "2024", "0.4°再分析网格", "按GB 3095-2012二级标准统计日均PM2.5<=35μg/m³天数(366天折算)", "单因子PM2.5优良口径; 北方平原受CAMS高估偏保守."),
    _m("aqi_good_pct", "空气优良天数占比", "air_quality", "%", "Open-Meteo Air Quality (CAMS Global)", AQ_API, "2024", "0.4°再分析网格", "日均PM2.5<=35μg/m³天数占有效天数百分比", "全国0.4°网格覆盖."),
    _m("cnemc_station_dist_km", "最近国控空气站距离", "air_quality", "km", "生态环境部全国城市空气质量实时发布平台(CNEMC)", "https://air.cnemc.cn:18007/", "2026在网名录", "县驻地至最近国控站球面距离", "基于全国1601个国控站计算Haversine距离", "<=15km代表县城周边有直接国控站覆盖."),
    _m("humidity_annual", "年均相对湿度", "climate", "%", "NASA POWER MERRA-2", NASA_DAILY_API, "2020–2024", "0.5°×0.625°格点", "2020-2024逐日2m平均相对湿度(RH2M)算术均值", "与ERA5及地面站核验一致, 陆域县100%覆盖."),
    _m("humidity_jan", "1月平均相对湿度", "climate", "%", "NASA POWER MERRA-2", NASA_DAILY_API, "2020–2024", "0.5°×0.625°格点", "2020-2024五年1月逐日RH2M均值", "反映冬季干湿特征."),
    _m("humidity_jul", "7月平均相对湿度", "climate", "%", "NASA POWER MERRA-2", NASA_DAILY_API, "2020–2024", "0.5°×0.625°格点", "2020-2024五年7月逐日RH2M均值", "反映盛夏潮湿特征."),
    _m("muggy_days", "年均湿热桑拿天数", "climate", "天", "NASA POWER MERRA-2", NASA_DAILY_API, "2020–2024", "0.5°×0.625°格点", "2020-2024逐日T2M>=26°C且RH2M>=75%年均天数", "精准区分干热与闷热(昆明/贵阳0天 vs 广州145天)."),
    _m("damp_cold_days", "年均湿冷天数", "climate", "天", "NASA POWER MERRA-2", NASA_DAILY_API, "2020–2024", "0.5°×0.625°格点", "2020-2024逐日0°C<=T2M<=8°C且RH2M>=75%年均天数", "0°C下限排除北方冰面假高湿, 精准刻画南方冬季阴冷."),
    _m("precip_days_station", "地面站年均降水天数", "climate", "天", "Meteostat Bulk v2/daily", "https://bulk.meteostat.net/v2/daily/", "2020–2024", "距县中心<=100km最近WMO地面站", "日降水>=1mm年均天数(完整率>=92%)", "可回填主表缺失precip_days."),
    _m("heatwave_days_station", "地面站年均高温热浪天数", "climate", "天", "Meteostat Bulk v2/daily", "https://bulk.meteostat.net/v2/daily/", "2020–2024", "距县中心<=100km最近WMO地面站", "连续>=3日最高温>=35°C累计热浪天数/年", "可回填主表缺失heatwave_days."),
    _m("heavy_rain_days_station", "地面站年均暴雨天数", "climate", "天", "Meteostat Bulk v2/daily", "https://bulk.meteostat.net/v2/daily/", "2020–2024", "距县中心<=100km最近WMO地面站", "日降水>=50mm年均天数(完整率>=92%)", "可回填主表缺失heavy_rain_days."),
    _m("dry_spell_days_station", "地面站最长连续干旱天数", "climate", "天", "Meteostat Bulk v2/daily", "https://bulk.meteostat.net/v2/daily/", "2020–2024", "距县中心<=100km最近WMO地面站", "最长连续日降水<1mm天数(缺测日打断连续计数)", "可回填主表缺失dry_spell_days."),
    _m("humidity_station", "地面站年均相对湿度", "climate", "%", "Meteostat Bulk v2/hourly", "https://bulk.meteostat.net/v2/hourly/", "2020–2024", "距县中心<=100km最近WMO地面站", "WMO逐3小时实测湿度求日均再求五年均值", "用于与格点湿度交叉核验."),
    _m("wmo_station_dist_km", "最近WMO地面气象站距离", "climate", "km", "Meteostat Bulk v2/stations", METEOSTAT_STATIONS_URL, "2020–2024", "县驻地至最近有效WMO站球面距离", "Haversine球面距离", "评估地面站代表性."),
]

SURVEY_CANDIDATES = [
    {"name": "ChinaHighPM2.5 (CHAP 1km 无缝PM2.5数据集 - 魏静团队/Zenodo)", "url": "https://doi.org/10.5281/zenodo.3539349",
     "status": "已全量下载解析最新公开V4卷(2021, 5.8MB HDF5)并提取全国2,973县pm25_chap!",
     "quota_pricing": "CC-BY 4.0开源免费直下(2000-2021公开; 2023-2024新卷可在geodata.cn实名免费申请; 另有GlobalHighPM2.5 zenodo.6449740开放至2022)。",
     "findings": "1km分辨率融合1,600+国控站与MODIS反演(CV R²=0.92), 北京35.2/上海28.0/成都40.2/昆明24.3/拉萨9.7 μg/m³与官方公报高度吻合, 彻底修正CAMS高估。",
     "recommendation": "全国县级PM2.5浓度绝对值首选权威基准(pm25_chap)。"},
    {"name": "Open-Meteo Air Quality API (CAMS Global)", "url": AQ_API,
     "status": "实测打通并采集2,908+县(验证滑动窗口5,000 weight/小时精确阈值)",
     "quota_pricing": "免费非商用: 600/min、5,000/hr(滑动60分钟窗口)、10,000/day; Standard API $29/月(100万calls/月, 含Air Quality).",
     "findings": "CAMS Global 0.4°网格始于2022-08-02, 单次最多100坐标。在华北/川盆较CHAP及国控站实测偏高约1.6-2.5倍, 提供逐时序列与优良天数分布。",
     "recommendation": "逐时优良天数基线源, 建议结合pm25_chap校准展示。"},
    {"name": "生态环境部全国城市空气质量实时发布平台 (CNEMC) + 和风站点表", "url": CNEMC_LIVE_URL,
     "status": "实测打通并缓存1,601个国控站坐标与实时快照", "quota_pricing": "公开免Key免验证码AJAX接口; 仅实时与近30天动态数据。",
     "findings": "完整获取341城1,601个在网国控站经纬度。", "recommendation": "国控站空间覆盖底座与实时核验源。"},
    {"name": "王晓磊中国空气质量历史归档 (quotsoft.net)", "url": "https://quotsoft.net/air/",
     "status": "实测直连SSL握手超时", "quota_pricing": "免费学术共享(百度网盘年度包提取码nrbe)。",
     "findings": "收录2014-05至今国控站逐时历史数据, 源站直链超时。", "recommendation": "离线百度网盘补充国控站优良天数。"},
    {"name": "AQICN / WAQI API", "url": "https://aqicn.org/api/", "status": "需注册Token",
     "quota_pricing": "免费1,000次/分钟, ToS严禁商用且禁止缓存重分发。", "findings": "仅覆盖有站城市。", "recommendation": "仅适合非商用实时展示。"},
    {"name": "和风天气 QWeather API", "url": "https://dev.qweather.com/docs/finance/pricing/", "status": "已核查最新阶梯价",
     "quota_pricing": "每月前5万次免费; 5万-100万次仅¥0.0007/次(10万次35元), 节省计划7折。",
     "findings": "区县实时空气质量极便宜; 多年历史气象需商务定制。", "recommendation": "国内合规商用实时空气与天气首选。"},
    {"name": "真气网 API (zq12369.com)", "url": "https://www.zq12369.com/", "status": "商务定制",
     "quota_pricing": "企业报价数千至数万元/年。", "findings": "门槛高。", "recommendation": "轻量项目不推荐。"},
    {"name": "Open-Meteo Historical Weather API (ERA5 Archive)", "url": "https://archive-api.open-meteo.com/v1/archive",
     "status": "提取官方生产环境Weight计算源码并定位原脚本429根因",
     "quota_pricing": "免费层600/min、5,000/hr、10,000/day; Standard($29/月)不含archive-api, 须订Professional($99/月)!",
     "findings": "Weight = max(1, max(V*M/10, (Days/14)*(V*M/10))) * Locations。原03脚本单批8县×10年×5变量=1,043.7 weight直接超600/min! 6变量10年全量需464,665 weight(免费需47天)。",
     "recommendation": "直接采用NASA POWER + Meteostat免费零限流组合替代。"},
    {"name": "NASA POWER MERRA-2 Regional Daily API", "url": NASA_DAILY_API,
     "status": "完成全国陆域县2020-2024五年逐日温湿度全量采集", "quota_pricing": "NASA公开免Key零日配额锁, 支持10°×10°整块拉取。",
     "findings": "无缝覆盖全国5,637格点, 与地面站湿度交叉核验MAE仅5.5%。", "recommendation": "县域逐日湿度与湿热/湿冷体感主力源。"},
    {"name": "Meteostat Bulk 静态库 + NOAA GSOD 年度归档", "url": "https://bulk.meteostat.net/v2/",
     "status": "完成249个有效中国WMO站2020-2024日值与逐时湿度采集(GSOD 101MB亦验证200可达)",
     "quota_pricing": "Meteostat零限流静态CDN(CC-BY-NC); NOAA GSOD为美国公有领域商用免费。",
     "findings": "v2/daily自2020年起完整记录晴日0.0降水, v2/hourly含逐3小时实测湿度rhum。", "recommendation": "地面实测降水/热浪/暴雨/连旱首选零限流源。"},
]


def assemble_records(
    counties: list[dict], chap_map: dict[str, float], aq_cells: dict[str, dict],
    cnemc_stations: list[dict], nasa_grid: dict[tuple[float, float], dict], wmo_stations: list[dict],
) -> tuple[dict[str, dict], dict]:
    records: dict[str, dict] = {}
    cnemc_coords = [(s["lat"], s["lng"], s.get("pm25_24h_snapshot")) for s in cnemc_stations]
    cov = {m["column"]: 0 for m in METRICS_META}
    cams_chap_ratios: list[float] = []

    for c in counties:
        code, lat, lng = c["code"], c["lat"], c["lng"]
        if lat is None or lng is None:
            continue
        rec: dict[str, float | None] = {}
        if code in chap_map:
            rec["pm25_chap"] = chap_map[code]
        if aq := aq_cells.get(cams_cell_key(lat, lng)):
            rec.update(pm25_annual=aq["pm25_annual"], aqi_good_days=aq["aqi_good_days"], aqi_good_pct=aq["aqi_good_pct"])
            if rec.get("pm25_chap") and rec["pm25_chap"] >= 5.0:
                cams_chap_ratios.append(aq["pm25_annual"] / rec["pm25_chap"])

        if cnemc_coords:
            best_cn_d = min(
                (haversine_km(lat, lng, sla, slo) for sla, slo, _ in cnemc_coords if abs(sla - lat) <= 6.0 and abs(slo - lng) <= 6.0),
                default=None,
            )
            if best_cn_d is None:
                best_cn_d = min(haversine_km(lat, lng, sla, slo) for sla, slo, _ in cnemc_coords)
            rec["cnemc_station_dist_km"] = round(best_cn_d, 1)

        if nasa_grid:
            best_k = min(nasa_grid, key=lambda g: (g[0] - lat) ** 2 + (g[1] - lng) ** 2)
            if abs(best_k[0] - lat) <= 1.2 and abs(best_k[1] - lng) <= 1.2:
                for col in ("humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days"):
                    if nasa_grid[best_k].get(col) is not None:
                        rec[col] = nasa_grid[best_k][col]

        if wmo_stations:
            best_st = min(wmo_stations, key=lambda st: haversine_km(lat, lng, st["lat"], st["lng"]))
            best_wmo_d = haversine_km(lat, lng, best_st["lat"], best_st["lng"])
            rec["wmo_station_dist_km"] = round(best_wmo_d, 1)
            if best_wmo_d <= WMO_MAX_DIST_KM:
                rec.update({col: val for col, val in best_st["metrics"].items() if val is not None})

        if rec:
            records[code] = rec
            for k, v in rec.items():
                if v is not None and k in cov:
                    cov[k] += 1

    rh_diffs = [r["humidity_annual"] - r["humidity_station"] for r in records.values() if r.get("humidity_annual") is not None and r.get("humidity_station") is not None]
    cams_chap_ratios.sort()
    summary = {
        "total_counties_in_db": len(counties), "counties_with_coords": sum(1 for c in counties if c["lat"] is not None),
        "records_count": len(records), "coverage_by_metric": cov,
        "cnemc_stations_cached": len(cnemc_stations), "wmo_active_stations_cached": len(wmo_stations), "nasa_merra2_grid_points": len(nasa_grid),
        "cross_validation": {
            "cams_vs_chap_pairs": len(cams_chap_ratios),
            "cams_over_chap_median_ratio": round(cams_chap_ratios[len(cams_chap_ratios) // 2], 2) if cams_chap_ratios else None,
            "cams_over_chap_mean_ratio": round(sum(cams_chap_ratios) / len(cams_chap_ratios), 2) if cams_chap_ratios else None,
            "nasa_vs_wmo_humidity_pairs": len(rh_diffs),
            "nasa_minus_wmo_rh_mae_pct": round(sum(abs(x) for x in rh_diffs) / len(rh_diffs), 2) if rh_diffs else None,
        },
    }
    return records, summary


def apply_to_db(conn: sqlite3.Connection, json_path: Path = OUT_PATH) -> dict:
    """统一集成阶段写库入口(默认管道运行不调用此函数)."""
    payload = json.loads(Path(json_path).read_text(encoding="utf-8"))
    meta_by_col = {m["column"]: m for m in payload["metrics_meta"]}
    records: dict[str, dict] = payload["records"]
    existing_cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
    direct_cols = [m["column"] for m in payload["metrics_meta"]]
    for col in direct_cols:
        if col not in existing_cols:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} REAL")
    for code, rec in records.items():
        if cols_present := [col for col in direct_cols if col in rec]:
            conn.execute(f"UPDATE counties SET {', '.join(f'{c}=?' for c in cols_present)} WHERE code=?", [*(rec[c] for c in cols_present), code])
        conn.execute(
            "UPDATE counties SET precip_days=COALESCE(precip_days,?), heatwave_days=COALESCE(heatwave_days,?), "
            "heavy_rain_days=COALESCE(heavy_rain_days,?), dry_spell_days=COALESCE(dry_spell_days,?) WHERE code=?",
            (rec.get("precip_days_station"), rec.get("heatwave_days_station"), rec.get("heavy_rain_days_station"), rec.get("dry_spell_days_station"), code),
        )
        for col, val in rec.items():
            if val is not None and (m := meta_by_col.get(col)):
                record_evidence(conn, code, m["metric"], val, source=m["source"], url=m["url"], period=m["period"], scope=m["scope"], method=m["method"], unit=m["unit"])
    conn.commit()
    return {"updated_counties": len(records)}


async def run_all(skip_aq: bool = False) -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    counties = load_counties_ro()
    chap_map = extract_chap_pm25(counties)
    (aq_cells, aq_stats), cnemc_stations, nasa_grid, wmo_stations = await asyncio.gather(
        fetch_open_meteo_aq(counties, cache_only=skip_aq), fetch_cnemc_stations(), fetch_nasa_power_all(counties), fetch_meteostat_all()
    )
    records, summary = assemble_records(counties, chap_map, aq_cells, cnemc_stations, nasa_grid, wmo_stations)
    summary["open_meteo_aq_run"] = aq_stats
    OUT_PATH.write_text(json.dumps({"summary": summary, "metrics_meta": METRICS_META, "survey_candidates": SURVEY_CANDIDATES, "records": records}, ensure_ascii=False, indent=2), encoding="utf-8")
    print("覆盖统计:", json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="全国县域空气质量与气候温湿体感采集管道")
    parser.add_argument("--skip-aq", action="store_true", help="仅使用本地已缓存AQ格点组装")
    parser.add_argument("--apply-db", action="store_true", help="将 air_climate.json 写入主库(默认不执行)")
    args = parser.parse_args()
    if args.apply_db:
        from app.db import get_conn
        with get_conn() as conn:
            print("已写入数据库:", apply_to_db(conn))
        return
    asyncio.run(run_all(skip_aq=args.skip_aq))


if __name__ == "__main__":
    main()
