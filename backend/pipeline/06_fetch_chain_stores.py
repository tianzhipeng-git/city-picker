"""管道 6: 连锁品牌门店计数 — 商业活力维度 (OSM/Overpass 开放口径).

调研文档合规结论: 高德/百度 POI 条款禁止落库建库, OSM 是少数可合法入库的矢量来源
(ODbL), 文档明确"学术口径可改用 OSM"。中国县域 OSM 完整度一般, 故本指标定位为
"连锁渗透率代理指标", 反映县与县之间的相对商业活跃度, 页面明示口径。

品牌: 蜜雪冰城/瑞幸咖啡/库迪咖啡/肯德基/麦当劳/华莱士/正新鸡排
按省 31×2 次查询(品牌 + 医院), 坐标网格最近邻落县。
产出: chain_stores(连锁门店数) + hospitals(OSM 口径医院数, 覆盖优于 Wikidata)。
"""

import json
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402
from app.geo import build_grid, nearest_county  # noqa: E402

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.ch/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

BRANDS = "蜜雪冰城|瑞幸咖啡|库迪咖啡|肯德基|麦当劳|华莱士|正新鸡排"

QUERY_TPL = """
[out:json][timeout:120];
area["name"="{prov}"]->.a;
nwr["name"~"{brands}"](area.a);
out center 30000;
"""

HOSP_QUERY_TPL = """
[out:json][timeout:120];
area["name"="{prov}"]->.a;
nwr["amenity"="hospital"](area.a);
out center 30000;
"""


def fetch_province(prov: str, tpl: str = QUERY_TPL) -> list[tuple[float, float]]:
    q = tpl.format(prov=prov, brands=BRANDS)
    for ep in OVERPASS_ENDPOINTS:
        for attempt in range(2):
            try:
                out = subprocess.run(
                    ["curl", "-sS", "-X", "POST", ep,
                     "--data-urlencode", f"data={q}",
                     "-H", "User-Agent: city-picker-pipeline/0.2 (research use)",
                     ],
                    capture_output=True, text=True, timeout=180, check=True,
                )
                data = json.loads(out.stdout)
                pts = []
                for el in data.get("elements", []):
                    if el.get("type") == "node":
                        pts.append((el["lat"], el["lon"]))
                    elif "center" in el:
                        pts.append((el["center"]["lat"], el["center"]["lon"]))
                return pts
            except Exception as e:  # noqa: BLE001
                print(f"  {prov} @ {ep.split('/')[2]} 失败({attempt + 1}): "
                      f"{str(e)[:80]}", flush=True)
                time.sleep(5)
    return []


def main() -> None:
    init_db()
    conn = get_conn()
    provinces = [r[0] for r in conn.execute(
        "SELECT DISTINCT province_name FROM counties WHERE province_name IS NOT NULL")]
    counties = [(r["code"], r["lat"], r["lng"]) for r in conn.execute(
        "SELECT code, lat, lng FROM counties WHERE lat IS NOT NULL")]
    grid = build_grid(counties)
    print(f"省 {len(provinces)} 个, 县 {len(counties)} 个", flush=True)

    cnt: dict[str, int] = defaultdict(int)
    cnt_hosp: dict[str, int] = defaultdict(int)
    total = total_hosp = 0
    for i, prov in enumerate(provinces, 1):
        pts = fetch_province(prov)
        for lat, lng in pts:
            hit = nearest_county(grid, lat, lng)
            if hit:
                cnt[hit[0]] += 1
        total += len(pts)
        time.sleep(1)
        hpts = fetch_province(prov, HOSP_QUERY_TPL)
        for lat, lng in hpts:
            hit = nearest_county(grid, lat, lng)
            if hit:
                cnt_hosp[hit[0]] += 1
        total_hosp += len(hpts)
        print(f"[{i}/{len(provinces)}] {prov}: 门店 {len(pts)} / 医院 {len(hpts)}", flush=True)
        time.sleep(2)

    conn.execute("UPDATE counties SET chain_stores=NULL, hospitals=NULL")
    for code, n in cnt.items():
        conn.execute("UPDATE counties SET chain_stores=? WHERE code=?", (n, code))
    for code, n in cnt_hosp.items():
        conn.execute("UPDATE counties SET hospitals=? WHERE code=?", (n, code))
    conn.commit()
    conn.close()
    log_step("06_osm_poi", f"门店 {total} → {len(cnt)} 县; 医院 {total_hosp} → {len(cnt_hosp)} 县")
    print(f"完成: 门店 {total}({len(cnt)} 县), 医院 {total_hosp}({len(cnt_hosp)} 县)")


if __name__ == "__main__":
    main()
