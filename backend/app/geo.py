"""地理工具: 经纬度网格索引 + 最近县匹配.

用于把 Wikidata/OSM 的 POI 坐标(医院/车站/机场/景点/门店)落到县级单元。
"""

import math
from collections import defaultdict

CELL = 2.0  # 网格边长(度)
RADIUS = 2  # 扩圈半径(格), 5×5 网格 ≈ ±4° 搜索范围
MAX_KM_DEFAULT = 150.0  # POI 距最近县超过此值则丢弃(避免无人区误归属)


def build_grid(counties: list[tuple[str, float, float]]) -> dict:
    """counties: [(code, lat, lng)]; 返回 {cell: [(code, lat, lng)]}."""
    grid: dict[tuple[int, int], list] = defaultdict(list)
    for c in counties:
        grid[(int((c[2] + 180) // CELL), int((c[1] + 90) // CELL))].append(c)
    return grid


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def nearest_county(grid: dict, lat: float, lng: float,
                   max_km: float = MAX_KM_DEFAULT) -> tuple[str, float] | None:
    """返回 (code, 距离km); 在 POI 周围 5×5 网格内找最近县, 超过 max_km 返回 None."""
    cx, cy = int((lng + 180) // CELL), int((lat + 90) // CELL)
    best_code, best_d = None, float("inf")
    for gx in range(cx - RADIUS, cx + RADIUS + 1):
        for gy in range(cy - RADIUS, cy + RADIUS + 1):
            for code, cla, cln in grid.get((gx, gy), []):
                d = haversine_km(lat, lng, cla, cln)
                if d < best_d:
                    best_code, best_d = code, d
    if best_code is None or best_d > max_km:
        return None
    return best_code, best_d
