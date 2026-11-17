"""管道 3b: Meteostat 观测站气候数据(Open-Meteo 限流时的主力替代).

数据源: bulk.meteostat.net 静态文件(无请求限额):
- v2/stations/full.json.gz : 全球气象站名录(含坐标)
- v2/monthly/{station}.csv.gz : 各站月值观测(tavg/tmin/tmax/prcp)

流程: 为每个待采县选最近的观测站 → 拉取月值 → 计算 2015-2024 多年平均.
产出与 03_fetch_climate.py 完全同构(写同一批列), 可混跑: 先 ERA5 后站点补齐.
"""

import gzip
import io
import json
import math
import sys
import time
from collections import defaultdict
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, get_conn, init_db, log_step  # noqa: E402

STATIONS_URL = "https://bulk.meteostat.net/v2/stations/full.json.gz"
MONTHLY_URL = "https://bulk.meteostat.net/v2/monthly/{}.csv.gz"
START_Y, END_Y = 2015, 2024
RAW_DIR = DATA_DIR / "raw"


def load_stations() -> list[tuple[str, float, float, int]]:
    """返回 [(id, lat, lng, monthly_end), ...], 只保留有月值清单的中国站点."""
    cache = RAW_DIR / "meteostat_stations.json"
    if cache.exists():
        return [tuple(x) for x in json.loads(cache.read_text(encoding="utf-8"))]
    resp = httpx.get(STATIONS_URL, timeout=120)
    resp.raise_for_status()
    raw = json.loads(gzip.decompress(resp.content))
    cn = []
    for s in raw:
        if s.get("country") != "CN":
            continue
        monthly = s.get("inventory", {}).get("monthly")
        if not monthly or (monthly.get("end") or 0) < 2018:
            continue
        loc = s.get("location", {})
        if loc.get("latitude") is None:
            continue
        cn.append((s["id"], loc["latitude"], loc["longitude"], monthly["end"]))
    cache.write_text(json.dumps(cn), encoding="utf-8")
    print(f"中国气象站(有月值) {len(cn)} 个", flush=True)
    return cn


def nearest_station(lat: float, lng: float,
                    stations: list[tuple[str, float, float, int]]) -> str:
    best, best_d = None, float("inf")
    for sid, sla, slo, _ in stations:
        d = (sla - lat) ** 2 + (slo - lng) ** 2
        if d < best_d:
            best, best_d = sid, d
    return best


def fetch_monthly(station_id: str) -> dict[int, list[dict]] | None:
    """下载并解析站点月值, 返回 {year: [{month,tavg,tmin,tmax,prcp}]}."""
    try:
        resp = httpx.get(MONTHLY_URL.format(station_id), timeout=60)
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
    except Exception as e:  # noqa: BLE001
        print(f"站点 {station_id} 下载失败: {e}", flush=True)
        return None
    by_year: dict[int, list[dict]] = defaultdict(list)
    text = gzip.decompress(resp.content).decode("utf-8")
    for line in text.splitlines():
        parts = line.split(",")
        if len(parts) < 6 or not parts[0].isdigit():
            continue
        y, m = int(parts[0]), int(parts[1])
        if not (START_Y <= y <= END_Y):
            continue

        def f(v: str):
            return float(v) if v not in ("", "None") else None

        by_year[y].append({"month": m, "tavg": f(parts[2]), "tmin": f(parts[3]),
                           "tmax": f(parts[4]), "prcp": f(parts[5])})
    return by_year


def aggregate(by_year: dict[int, list[dict]]) -> dict | None:
    """多年月值 → 月度平均 + 衍生指标(口径与 ERA5 版一致)."""
    years = len(by_year)
    if years < 3:  # 数据太短不用
        return None
    m_temp: dict[int, list[float]] = defaultdict(list)
    m_precip: dict[int, list[float]] = defaultdict(list)
    for rows in by_year.values():
        for r in rows:
            if r["tavg"] is not None:
                m_temp[r["month"]].append(r["tavg"])
            if r["prcp"] is not None:
                m_precip[r["month"]].append(r["prcp"])
    if len(m_temp) < 12:
        return None

    monthly = [
        {
            "month": m,
            "temp": round(sum(m_temp[m]) / len(m_temp[m]), 1),
            "precip": round(sum(m_precip.get(m, [])) / years, 0),
        }
        for m in range(1, 13)
    ]
    temps = [t for vals in m_temp.values() for t in vals]
    precips = [p for vals in m_precip.values() for p in vals]
    annual_t = sum(temps) / len(temps)
    annual_p = sum(precips) / years

    # 站点月值没有日值, 舒适/炎热/严寒天数按月均温近似
    comfort = hot = cold = 0
    for m in range(1, 13):
        t = monthly[m - 1]["temp"]
        days = 30.4
        if 15 <= t <= 26:
            comfort += days
        if t >= 30:
            hot += days
        if t <= 0:
            cold += days

    def pct(sorted_vals, p):
        k = int((len(sorted_vals) - 1) * p)
        return sorted_vals[k]

    # 极端值用月 tmax/tmin 的高分位近似
    tmaxs = sorted(r["tmax"] for rows in by_year.values() for r in rows
                   if r["tmax"] is not None)
    tmins = sorted(r["tmin"] for rows in by_year.values() for r in rows
                   if r["tmin"] is not None)
    return {
        "metrics": {
            "temp_annual": round(annual_t, 1),
            "temp_jan": monthly[0]["temp"],
            "temp_jul": monthly[6]["temp"],
            "temp_extreme_hot": round(pct(tmaxs, 0.98), 1) if tmaxs else None,
            "temp_extreme_cold": round(pct(tmins, 0.02), 1) if tmins else None,
            "precip_annual": round(annual_p, 0),
            "precip_days": None,  # 月值无降水天数
            "sunshine_hours": None,  # 月值文件无日照
            "comfort_days": round(comfort, 0),
            "hot_days": round(hot, 0),
            "cold_days": round(cold, 0),
        },
        "monthly": monthly,
    }


def save(conn, code: str, result: dict) -> None:
    m = result["metrics"]
    conn.execute(
        "UPDATE counties SET temp_annual=?, temp_jan=?, temp_jul=?, "
        "temp_extreme_hot=?, temp_extreme_cold=?, precip_annual=?, "
        "precip_days=COALESCE(?, precip_days), "
        "sunshine_hours=COALESCE(?, sunshine_hours), "
        "comfort_days=?, hot_days=?, cold_days=? WHERE code=?",
        (m["temp_annual"], m["temp_jan"], m["temp_jul"],
         m["temp_extreme_hot"], m["temp_extreme_cold"], m["precip_annual"],
         m["precip_days"], m["sunshine_hours"],
         m["comfort_days"], m["hot_days"], m["cold_days"], code),
    )
    conn.execute("DELETE FROM climate_monthly WHERE code=?", (code,))
    conn.executemany(
        "INSERT INTO climate_monthly(code, month, temp, precip) VALUES(?,?,?,?)",
        [(code, r["month"], r["temp"], r["precip"]) for r in result["monthly"]],
    )
    conn.execute("UPDATE counties SET climate_source='Meteostat 月值近似', climate_period='2015–2024' WHERE code=?", (code,))
    conn.commit()


def main() -> None:
    init_db()
    stations = load_stations()
    conn = get_conn()
    rows = conn.execute(
        "SELECT code, lat, lng FROM counties WHERE lat IS NOT NULL "
        "AND code NOT IN (SELECT DISTINCT code FROM climate_monthly)"
    ).fetchall()
    print(f"待采集 {len(rows)} 个县(站点口径)", flush=True)

    # 县 → 最近站, 站点去重下载
    plan: dict[str, list[str]] = defaultdict(list)  # station -> [codes]
    coords = {r["code"]: (r["lat"], r["lng"]) for r in rows}
    for r in rows:
        plan[nearest_station(r["lat"], r["lng"], stations)].append(r["code"])
    print(f"涉及气象站 {len(plan)} 个", flush=True)

    ok = fail = 0
    station_cache: dict[str, dict | None] = {}
    for i, (sid, codes) in enumerate(plan.items(), 1):
        if sid not in station_cache:
            by_year = fetch_monthly(sid)
            station_cache[sid] = aggregate(by_year) if by_year else None
            time.sleep(0.15)  # 静态文件也保持礼貌
        result = station_cache[sid]
        for code in codes:
            if result:
                save(conn, code, result)
                ok += 1
            else:
                fail += 1
        if i % 50 == 0 or i == len(plan):
            print(f"进度 {i}/{len(plan)} 站 ok={ok} fail={fail}", flush=True)
    conn.close()
    log_step("03b_meteostat", f"ok={ok} fail={fail} (站点数 {len(plan)})")
    print(f"完成: ok={ok} fail={fail}")


if __name__ == "__main__":
    main()
