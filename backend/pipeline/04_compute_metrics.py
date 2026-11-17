"""管道 4: 衍生指标评分与躺平指数.

四维评分(0-100), 全部在本地预计算:
- score_winter : 冬季温暖度(1 月均温, 越暖越高)
- score_summer : 夏季凉爽度(7 月均温 + 炎热天数, 越凉越高)
- score_comfort: 全年舒适天数占比
- score_scale  : 城市规模适宜度(人口对数高斯, 50 万附近最优, 过大过小都扣分)
躺平指数 = 加权综合(默认: 冬 0.3 / 夏 0.3 / 舒适 0.25 / 规模 0.15)
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402

W_WINTER, W_SUMMER, W_COMFORT, W_SCALE = 0.30, 0.30, 0.25, 0.15


def clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, v))


def lerp(value: float, bad: float, good: float) -> float:
    """value 从 bad 到 good 线性映射到 0-100."""
    if good == bad:
        return 50.0
    return clamp((value - bad) / (good - bad) * 100)


def score_winter(temp_jan: float) -> float:
    return lerp(temp_jan, -18, 18)


def score_summer(temp_jul: float, hot_days: float) -> float:
    base = lerp(temp_jul, 30, 20)  # 30°C→0, 20°C→100
    penalty = clamp(hot_days / 60, 0, 1) * 30  # 炎热天越多额外扣分
    return clamp(base - penalty)


def score_comfort(comfort_days: float) -> float:
    return clamp(comfort_days / 3.3)  # ~330 天舒适 → 满分


def score_scale(population: int | None) -> float | None:
    if not population:
        return None
    # 以 50 万为最优, 对数尺度高斯衰减(σ=1 个数量级)
    d = math.log10(population) - math.log10(500_000)
    return clamp(100 * math.exp(-(d * d) / (2 * 1.0)))


def main() -> None:
    init_db()
    conn = get_conn()
    rows = conn.execute(
        "SELECT code, temp_jan, temp_jul, hot_days, comfort_days, population "
        "FROM counties WHERE temp_annual IS NOT NULL"
    ).fetchall()

    updated = 0
    for r in rows:
        sw = score_winter(r["temp_jan"])
        ss = score_summer(r["temp_jul"], r["hot_days"])
        sc = score_comfort(r["comfort_days"])
        ssc = score_scale(r["population"])
        if ssc is None:
            # 无人口数据时指数仅由气候三项构成并重新归一
            lying = W_WINTER * sw + W_SUMMER * ss + W_COMFORT * sc
            lying = lying / (W_WINTER + W_SUMMER + W_COMFORT)
        else:
            lying = W_WINTER * sw + W_SUMMER * ss + W_COMFORT * sc + W_SCALE * ssc
        conn.execute(
            "UPDATE counties SET score_winter=?, score_summer=?, score_comfort=?, "
            "score_scale=?, pop_density=CASE WHEN area_km2>0 AND population>0 "
            "THEN ROUND(population*1.0/area_km2,1) ELSE NULL END, "
            "lying_index=? WHERE code=?",
            (round(sw, 1), round(ss, 1), round(sc, 1),
             round(ssc, 1) if ssc is not None else None, round(lying, 1), r["code"]),
        )
        updated += 1
    from app.scoring import DEFAULT_W, weighted_expr
    conn.execute(f"UPDATE counties SET lying_index={weighted_expr(DEFAULT_W)}")
    conn.commit()
    conn.close()
    log_step("04_scores", f"评分完成 {updated} 个县")
    print(f"评分完成: {updated} 个县")


if __name__ == "__main__":
    main()
