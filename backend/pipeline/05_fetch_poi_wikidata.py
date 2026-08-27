"""管道 5: 交通/景点/经济 数据落县 (v2 重写).

维度与口径(全部免费开放源, 可入库):
- 火车站数     : Wikidata Q55488(railway station)及子类, 全球取数+中国 bbox 过滤, 网格最近邻落县
- 景点数       : Wikidata 国家公园Q22698/博物馆Q33506(含子类) + 世界遗产Q9259/旅游景点Q570116
- 最近机场距离 : Wikidata Q1248784(airport)及子类, 每县球面最近距离
- 地级市人均GDP: 中文维基《中國地級市人均地區生產總值列表》2024 表(人民币口径, 统计局汇率)
- 县级GDP      : Wikidata P2131(美元口径×7.12 折算), 覆盖率低, 仅作参考

注: 医院数改由 06/06b 的 OSM 口径产出(覆盖更佳), 本脚本不再写 hospitals 列。
Wikidata 中国实体 P17(国家) 属性覆盖极差, 故 POI 一律全球取数后按 bbox 过滤。
"""

import json
import re
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402
from app.geo import build_grid, haversine_km, nearest_county  # noqa: E402

SPARQL_URL = "https://query.wikidata.org/sparql"
POINT_RE = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")
# 中国本土 bbox (lat, lng)
LAT_MIN, LAT_MAX, LNG_MIN, LNG_MAX = 17.0, 54.0, 73.0, 136.0
USD2CNY = 7.12  # 2024 年平均汇率(统计局口径)

POI_QUERY = """
SELECT ?coord WHERE {
  ?i wdt:P31/wdt:P279* %s .
  ?i wdt:P625 ?coord .
}
"""
POI_QUERY_MULTI = """
SELECT ?coord WHERE {
  VALUES ?type { %s }
  ?i wdt:P31 ?type .
  ?i wdt:P625 ?coord .
}
"""
COUNTY_GDP_QUERY = """
SELECT ?adcode ?gdp WHERE {
  VALUES ?type { wd:Q1289426 wd:Q1070990 wd:Q1065118 wd:Q1336099 wd:Q806869 }
  ?i wdt:P31 ?type .
  ?i wdt:P442 ?adcode .
  ?i p:P2131 ?st .
  ?st psv:P2131 ?node .
  ?node wikibase:quantityAmount ?gdp .
  ?node wikibase:quantityUnit wd:Q4917 .
}
"""


def fetch_sparql(query: str) -> list[dict]:
    for attempt in range(3):
        try:
            out = subprocess.run(
                [
                    "curl", "-sS", "-G", SPARQL_URL,
                    "--data-urlencode", f"query={query}",
                    "--data-urlencode", "format=json",
                    "-H", "User-Agent: city-picker-pipeline/0.2 (research use)",
                ],
                capture_output=True, text=True, timeout=600, check=True,
            )
            return json.loads(out.stdout)["results"]["bindings"]
        except Exception as e:  # noqa: BLE001
            print(f"Wikidata 查询失败(第 {attempt + 1} 次): {e}, 10s 后重试", flush=True)
            time.sleep(10)
    raise RuntimeError("Wikidata SPARQL 连续失败")


def fetch_coords(query: str) -> list[tuple[float, float]]:
    """全球取数 + 中国 bbox 过滤, 返回 [(lat, lng)]."""
    coords = []
    for r in fetch_sparql(query):
        m = POINT_RE.search(r["coord"]["value"])
        if not m:
            continue
        lng, lat = float(m.group(1)), float(m.group(2))
        if LAT_MIN <= lat <= LAT_MAX and LNG_MIN <= lng <= LNG_MAX:
            coords.append((lat, lng))
    return coords


def fetch_wiki_gdp() -> dict[str, float]:
    """解析维基 2024 年地级市人均 GDP 表, 返回 {城市名: 人均GDP(元)}."""
    out = subprocess.run(
        [
            "curl", "-sS", "-G", "https://zh.wikipedia.org/w/api.php",
            "--data-urlencode", "action=parse",
            "--data-urlencode", "page=中國地級市人均地區生產總值列表",
            "--data-urlencode", "prop=wikitext",
            "--data-urlencode", "redirects=1",
            "--data-urlencode", "format=json",
            "-H", "User-Agent: city-picker-pipeline/0.2 (research use)",
        ],
        capture_output=True, text=True, timeout=120, check=True,
    )
    wt = json.loads(out.stdout)["parse"]["wikitext"]["*"]
    sec = wt[wt.find("2024年列表"):]
    sec = sec[:sec.find("==2023") if sec.find("==2023") > 0 else len(sec)]

    def clean(cell: str) -> str:
        cell = re.sub(r"<ref.*?</ref>", "", cell, flags=re.S)
        cell = re.sub(r"<ref[^>]*/?>", "", cell)
        cell = re.sub(r"\{\{[^{}]*\}\}", "", cell)
        cell = re.sub(r"align\s*=\s*\w+\|", "", cell)
        return cell.strip().replace(",", "")

    result: dict[str, float] = {}
    for block in sec.split("\n|-")[1:]:
        links = re.findall(r"\[\[([^\]|]+)", block)
        if not links:
            continue
        city = links[0].strip()
        if city in ("澳門", "澳门", "香港", "臺北", "台北", "高雄", "臺中", "台中"):
            continue
        cells = [clean(c) for c in block.split("||")]
        # 数据行: 排名||城市||省||CNY||USD||... 找第一个形如 5-6 位数字的 CNY 字段
        nums = [c for c in cells if re.fullmatch(r"\d{4,7}", c)]
        if len(nums) >= 2:
            result[city] = float(nums[0])  # 第一个为 CNY 人均
    return result


def main() -> None:
    init_db()
    conn = get_conn()
    conn.execute("UPDATE counties SET rail_stations=NULL, "
                 "attractions=NULL, nearest_airport_km=NULL")
    conn.commit()
    counties = [(r["code"], r["lat"], r["lng"]) for r in conn.execute(
        "SELECT code, lat, lng FROM counties WHERE lat IS NOT NULL")]
    grid = build_grid(counties)
    print(f"县 {len(counties)} 个, 网格 {len(grid)} 格", flush=True)

    updates: dict[str, dict] = defaultdict(dict)

    def count_into(coords, field):
        cnt: dict[str, int] = defaultdict(int)
        for lat, lng in coords:
            hit = nearest_county(grid, lat, lng)
            if hit:
                cnt[hit[0]] += 1
        for code, n in cnt.items():
            updates[code][field] = n
        return len(cnt)

    t0 = time.time()
    coords = fetch_coords(POI_QUERY % "wd:Q55488")
    print(f"火车站: {len(coords)} 个 → 有值县 {count_into(coords, 'rail_stations')}, "
          f"{time.time() - t0:.0f}s", flush=True)
    time.sleep(3)

    t0 = time.time()
    try:
        coords = fetch_coords(POI_QUERY_MULTI % "wd:Q22698 wd:Q33506")
        coords += fetch_coords(POI_QUERY_MULTI % "wd:Q9259 wd:Q570116")
        print(f"景点(公园+博物馆+遗产+景点): {len(coords)} 个 → "
              f"有值县 {count_into(coords, 'attractions')}, {time.time() - t0:.0f}s", flush=True)
    except RuntimeError as e:
        print(f"景点查询放弃: {e}", flush=True)
    time.sleep(3)

    t0 = time.time()
    coords = fetch_coords(POI_QUERY % "wd:Q1248784")
    for code, lat, lng in counties:
        d = min((haversine_km(lat, lng, ala, aln) for ala, aln in coords), default=None)
        if d is not None:
            updates[code]["nearest_airport_km"] = round(d, 0)
    print(f"机场 {len(coords)} 个, 已算最近距离, {time.time() - t0:.0f}s", flush=True)
    time.sleep(3)

    # ---- 地级市人均 GDP(维基 2024, 人民币) ----
    gdp = fetch_wiki_gdp()
    n_pref = 0
    for r in conn.execute("SELECT code, city_name FROM counties"):
        pc = gdp.get(r["city_name"])
        if pc:
            updates[r["code"]]["gdp_pc_city"] = pc
            n_pref += 1
    print(f"地级市人均GDP: 解析 {len(gdp)} 市 → 覆盖县 {n_pref}", flush=True)

    # ---- 县级 GDP(Wikidata 美元口径折算, 参考) ----
    n_county = 0
    for r in fetch_sparql(COUNTY_GDP_QUERY):
        code = r["adcode"]["value"].replace(" ", "")
        gdp_usd = float(r["gdp"]["value"])
        cny = gdp_usd * USD2CNY
        if 1e8 < cny < 1e13:
            updates[code]["gdp_county"] = round(cny / 1e8, 1)  # 亿元
            n_county += 1
    print(f"县级GDP(美元折算): {n_county} 县", flush=True)

    n = 0
    for code, vals in updates.items():
        sets = ", ".join(f"{k}=?" for k in vals)
        conn.execute(f"UPDATE counties SET {sets} WHERE code=?",
                     [*vals.values(), code])
        n += 1
    conn.commit()
    conn.close()
    log_step("05_wikidata_poi",
             f"更新 {n} 县; 车站/景点/机场距离/维基地级人均GDP({len(gdp)}市)/县GDP({n_county})")
    print(f"完成: 更新 {n} 县")


if __name__ == "__main__":
    main()
