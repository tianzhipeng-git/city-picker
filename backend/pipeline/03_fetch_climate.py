"""管道 3: Open-Meteo ERA5 气候批量采集.

对主表中每个有坐标的县, 拉取 2015-2024 年日值数据(免费无 key),
计算多年平均的月度气温/降水与衍生指标, 增量写入 SQLite(支持断点续跑).

注意: Open-Meteo 免费层有每小时请求限额, 因此采用"一次请求多坐标"
的批量模式(每请求 8 个县), 全量约 380 个请求; 并全局限速 + 429 长退避.
"""

import asyncio
import argparse
import math
import random
import sys
import time
from collections import defaultdict
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402

from climate_metrics import hazards
from evidence import record

API = "https://archive-api.open-meteo.com/v1/archive"
START, END = "2015-01-01", "2024-12-31"
DAILY_VARS = "temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration"
CHUNK_SIZE = 8          # 每个请求携带的县数
RATE_INTERVAL = 8.0     # 全局节奏: 每 8 秒 1 个请求(≈450/小时, 低于免费限额)
MAX_RETRY = 4


class RateLimiter:
    """全局令牌限速."""

    def __init__(self, interval: float):
        self.interval = interval
        self.next_at = 0.0
        self.lock = asyncio.Lock()
        self.throttle_until = 0.0  # 429 后的全局冷却

    async def acquire(self):
        async with self.lock:
            now = time.monotonic()
            wait = max(self.next_at, self.throttle_until) - now
            self.next_at = max(now, wait + now) + self.interval
        if wait > 0:
            await asyncio.sleep(wait)

    def throttle(self, seconds: float):
        self.throttle_until = max(self.throttle_until,
                                  time.monotonic() + seconds)


def percentile(sorted_vals: list[float], p: float) -> float:
    if not sorted_vals:
        return float("nan")
    k = (len(sorted_vals) - 1) * p
    f, c = math.floor(k), math.ceil(k)
    if f == c:
        return sorted_vals[int(k)]
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def aggregate(daily: dict) -> dict:
    """从日值序列计算月度均值与多年衍生指标."""
    times = daily["time"]
    if len(times) < 365 * 9:
        raise ValueError('Expected a complete ten-year daily series')
    for field in DAILY_VARS.split(','):
        if len(daily[field]) != len(times) or sum(v is not None for v in daily[field]) < .95 * len(times):
            raise ValueError(f'Insufficient daily coverage: {field}')
    tmean = daily["temperature_2m_mean"]
    tmax = daily["temperature_2m_max"]
    tmin = daily["temperature_2m_min"]
    precip = daily["precipitation_sum"]
    sun = daily["sunshine_duration"]

    m_temp: dict[int, list[float]] = defaultdict(list)
    m_precip: dict[int, list[float]] = defaultdict(list)
    hot_days = cold_days = comfort_days = rain_days = 0
    tmax_all: list[float] = []
    tmin_all: list[float] = []
    tmean_sum = sun_sum = precip_sum = 0.0
    n = 0

    for i, t in enumerate(times):
        month = int(t[5:7])
        tm = tmean[i]
        if tm is not None:
            m_temp[month].append(tm)
            tmean_sum += tm
            n += 1
            if tm >= 30:
                hot_days += 1
            elif tm <= 0:
                cold_days += 1
            if 15 <= tm <= 26:
                comfort_days += 1
        p = precip[i]
        if p is not None:
            m_precip[month].append(p)
            precip_sum += p
            if p >= 1:
                rain_days += 1
        if tmax[i] is not None:
            tmax_all.append(tmax[i])
        if tmin[i] is not None:
            tmin_all.append(tmin[i])
        if sun[i] is not None:
            sun_sum += sun[i]  # 秒

    years = len(times) / 365.25
    monthly = [
        {
            "month": m,
            "temp": round(sum(m_temp.get(m, [0])) / max(1, len(m_temp.get(m, [1]))), 1),
            "precip": round(sum(m_precip.get(m, [])) / years, 0),
        }
        for m in range(1, 13)
    ]
    tmax_all.sort()
    tmin_all.sort()
    metrics = {
        "temp_annual": round(tmean_sum / max(1, n), 1),
        "temp_jan": monthly[0]["temp"],
        "temp_jul": monthly[6]["temp"],
        "temp_extreme_hot": round(percentile(tmax_all, 0.98), 1),
        "temp_extreme_cold": round(percentile(tmin_all, 0.02), 1),
        "precip_annual": round(precip_sum / years, 0),
        "precip_days": round(rain_days / years, 0),
        "sunshine_hours": round(sun_sum / 3600 / years, 0),
        "comfort_days": round(comfort_days / years, 0),
        "hot_days": round(hot_days / years, 0),
        "cold_days": round(cold_days / years, 0),
    }
    return {"metrics": metrics, "monthly": monthly, "hazards": hazards(daily)}


def save(conn, code: str, result: dict) -> None:
    m = result["metrics"]
    conn.execute(
        "UPDATE counties SET temp_annual=:temp_annual, temp_jan=:temp_jan, "
        "temp_jul=:temp_jul, temp_extreme_hot=:temp_extreme_hot, "
        "temp_extreme_cold=:temp_extreme_cold, precip_annual=:precip_annual, "
        "precip_days=:precip_days, sunshine_hours=:sunshine_hours, "
        "comfort_days=:comfort_days, hot_days=:hot_days, cold_days=:cold_days "
        "WHERE code=:code",
        {**m, "code": code},
    )
    conn.execute("DELETE FROM climate_monthly WHERE code=?", (code,))
    conn.executemany(
        "INSERT INTO climate_monthly(code, month, temp, precip) VALUES(?,?,?,?)",
        [(code, r["month"], r["temp"], r["precip"]) for r in result["monthly"]],
    )
    conn.execute("UPDATE counties SET climate_source='Open-Meteo ERA5', climate_period='2015–2024', heatwave_days=?, heavy_rain_days=?, dry_spell_days=? WHERE code=?",
                 (result['hazards']['heatwave_days'], result['hazards']['heavy_rain_days'], result['hazards']['dry_spell_days'], code))
    for key, value in {**m, **result['hazards']}.items():
        record(conn, code, key, value, source='Open-Meteo ERA5', url=API,
               period='2015–2024', scope='县中心格点', unit=('°C' if key.startswith('temp_') else 'mm' if key == 'precip_annual' else '小时' if key == 'sunshine_hours' else '天'), method='ERA5逐日值聚合；干旱为全时段最长连续日降水<1mm天数')
    conn.commit()


async def fetch_chunk(client: httpx.AsyncClient, limiter: RateLimiter,
                      chunk: list[tuple[str, float, float]]) -> list[tuple[str, dict | None]]:
    """一次请求拉取多个坐标; 返回每个县的结果."""
    params = {
        "latitude": ",".join(f"{la:.4f}" for _, la, _ in chunk),
        "longitude": ",".join(f"{lo:.4f}" for _, _, lo in chunk),
        "start_date": START, "end_date": END,
        "daily": DAILY_VARS, "timezone": "Asia/Shanghai", "models": "era5",
    }
    for attempt in range(MAX_RETRY):
        await limiter.acquire()
        try:
            resp = await client.get(API, params=params)
            if resp.status_code == 429:
                # 小时限额: 长退避后重试
                wait = 1200 + random.uniform(0, 120)
                print(f"429 限流, 全局冷却 {wait / 60:.0f} 分钟", flush=True)
                limiter.throttle(wait)
                await asyncio.sleep(wait)
                continue
            resp.raise_for_status()
            data = resp.json()
            # 多坐标返回 list, 单坐标返回 dict
            items = data if isinstance(data, list) else [data]
            results = []
            for (code, _, _), item in zip(chunk, items):
                if isinstance(item, dict) and "daily" in item:
                    results.append((code, aggregate(item["daily"])))
                else:
                    results.append((code, None))
            return results
        except Exception as e:  # noqa: BLE001
            if attempt == MAX_RETRY - 1:
                print(f"块失败({len(chunk)}县): {e}", flush=True)
                return [(c, None) for c, _, _ in chunk]
            await asyncio.sleep(5 * (attempt + 1) + random.uniform(0, 2))
    return [(c, None) for c, _, _ in chunk]


async def run(tasks: list[tuple[str, float, float]]) -> tuple[int, int]:
    limiter = RateLimiter(RATE_INTERVAL)
    chunks = [tasks[i:i + CHUNK_SIZE] for i in range(0, len(tasks), CHUNK_SIZE)]
    ok = fail = 0
    failures: list[str] = []
    conn = get_conn()
    limits = httpx.Limits(max_connections=4, max_keepalive_connections=4)
    async with httpx.AsyncClient(timeout=300, limits=limits) as client:
        start = time.time()
        for i, chunk in enumerate(chunks, 1):
            results = await fetch_chunk(client, limiter, chunk)
            for code, result in results:
                if result:
                    save(conn, code, result)
                    ok += 1
                else:
                    fail += 1
                    failures.append(code)
            if i % 20 == 0 or i == len(chunks):
                rate = ok / max(time.time() - start, 1)
                print(f"进度 {i}/{len(chunks)} 块 ok={ok} fail={fail} "
                      f"已用 {(time.time() - start) / 60:.1f}min", flush=True)
    conn.close()
    if failures:
        out = Path(__file__).resolve().parents[2] / "data" / "processed" / \
            "climate_failures.txt"
        out.write_text("\n".join(failures), encoding="utf-8")
        print(f"失败清单已写入 {out}")
    return ok, fail


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--codes', default='')
    options = parser.parse_args()
    init_db()
    conn = get_conn()
    rows = conn.execute(
        "SELECT c.code, c.lat, c.lng FROM counties c "
        "WHERE c.lat IS NOT NULL AND c.lng IS NOT NULL AND "
        "(c.climate_source IS NULL OR c.climate_source != 'Open-Meteo ERA5') ORDER BY c.code"
    ).fetchall()
    total_with_coord = conn.execute(
        "SELECT COUNT(*) FROM counties WHERE lat IS NOT NULL"
    ).fetchone()[0]
    conn.close()

    tasks = [(r["code"], r["lat"], r["lng"]) for r in rows
             if not options.codes or r['code'] in options.codes.split(',')]
    if options.limit:
        tasks = tasks[:options.limit]
    print(f"待采集 {len(tasks)} 个(已有坐标 {total_with_coord}, 其余已缓存跳过)", flush=True)
    if not tasks:
        log_step("03_climate", "无待采集任务")
        return
    ok, fail = asyncio.run(run(tasks))
    log_step("03_climate", f"本轮 ok={ok} fail={fail}")
    print(f"完成: ok={ok} fail={fail}")


if __name__ == "__main__":
    main()
