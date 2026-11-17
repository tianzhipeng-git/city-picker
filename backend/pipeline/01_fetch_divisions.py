"""管道 1: 行政区划主表.

来源: modood/Administrative-divisions-of-China (国家统计局口径的开源整理版)
产出: counties 主表(code 主键, 名称, 类型, 上级省市)
"""

import json
import sys
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402

BASE = "https://raw.githubusercontent.com/modood/Administrative-divisions-of-China/master/dist"


def infer_type(name: str) -> str:
    if name.endswith("林区") or name.endswith("特区"):
        return "特区"
    if name.endswith("旗"):
        return "旗"
    if name.endswith("区"):
        return "市辖区"
    if name.endswith("市"):
        return "县级市"
    return "县"


def main() -> None:
    init_db()
    provinces = httpx.get(f"{BASE}/provinces.json", timeout=60).json()
    cities = httpx.get(f"{BASE}/cities.json", timeout=60).json()
    areas = httpx.get(f"{BASE}/areas.json", timeout=60).json()

    prov_map = {p["code"]: p["name"] for p in provinces}
    city_map = {c["code"]: c for c in cities}

    rows = []
    for a in areas:
        city = city_map.get(a["cityCode"], {})
        rows.append(
            (
                a["code"],
                a["name"],
                infer_type(a["name"]),
                a["provinceCode"],
                prov_map.get(a["provinceCode"], ""),
                a["cityCode"],
                city.get("name", ""),
            )
        )

    with get_conn() as conn:
        conn.executemany(
            "INSERT INTO counties(code, name, type, province_code, province_name, "
            "city_code, city_name) VALUES(?,?,?,?,?,?,?) "
            "ON CONFLICT(code) DO UPDATE SET name=excluded.name,type=excluded.type,"
            "province_code=excluded.province_code,province_name=excluded.province_name,"
            "city_code=excluded.city_code,city_name=excluded.city_name",
            rows,
        )
    log_step("01_divisions", f"{len(rows)} 个县级单元, {len(prov_map)} 省, {len(cities)} 地级")
    print(f"主表入库完成: {len(rows)} 个县级单元")


if __name__ == "__main__":
    main()
