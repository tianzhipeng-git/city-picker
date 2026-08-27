"""管道 2: Wikidata 人口/面积/坐标.

通过行政区划代码(P442)与主表匹配; 同一代码多条记录时取人口最新(最大)的一条.
县级类型实体: 县(Q1289426) 县级市(Q1070990) 市辖区(Q1065118) 自治县(Q1336099) 旗(Q806869)
"""

import json
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402

SPARQL_URL = "https://query.wikidata.org/sparql"
QUERY = """
SELECT ?adcode ?pop ?area ?coord WHERE {
  VALUES ?type { wd:Q1289426 wd:Q1070990 wd:Q1065118 wd:Q1336099 wd:Q806869 }
  ?item wdt:P31 ?type .
  ?item wdt:P442 ?adcode .
  OPTIONAL { ?item wdt:P1082 ?pop }
  OPTIONAL { ?item wdt:P2046 ?area }
  OPTIONAL { ?item wdt:P625 ?coord }
}
"""
POINT_RE = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")


def fetch() -> list[dict]:
    """Wikidata WAF 拦截 httpx 的 TLS 指纹(403), 改用系统 curl."""
    for attempt in range(3):
        try:
            out = subprocess.run(
                [
                    "curl", "-sS", "-G", SPARQL_URL,
                    "--data-urlencode", f"query={QUERY}",
                    "--data-urlencode", "format=json",
                    "-H", "User-Agent: city-picker-pipeline/0.1 (research use)",
                ],
                capture_output=True, text=True, timeout=240, check=True,
            )
            return json.loads(out.stdout)["results"]["bindings"]
        except Exception as e:  # noqa: BLE001
            print(f"Wikidata 查询失败(第 {attempt + 1} 次): {e}, 10s 后重试")
            time.sleep(10)
    raise RuntimeError("Wikidata SPARQL 连续失败")


def main() -> None:
    init_db()
    rows = fetch()

    # 按区划代码去重: 优先保留有人口且数值最大(通常为最新普查口径)的一条
    best: dict[str, dict] = {}
    for r in rows:
        code = r["adcode"]["value"].replace(" ", "")
        if len(code) != 6:
            continue
        item = {
            "pop": int(float(r["pop"]["value"])) if r.get("pop") else None,
            "area": float(r["area"]["value"]) if r.get("area") else None,
            "coord": None,
        }
        if r.get("coord"):
            m = POINT_RE.search(r["coord"]["value"])
            if m:
                item["coord"] = (float(m.group(2)), float(m.group(1)))  # (lat, lng)
        prev = best.get(code)
        if prev is None or (item["pop"] or 0) > (prev["pop"] or 0):
            best[code] = item

    matched = 0
    with get_conn() as conn:
        codes = {row[0] for row in conn.execute("SELECT code FROM counties")}
        for code, item in best.items():
            if code not in codes:
                continue
            lat, lng = item["coord"] or (None, None)
            conn.execute(
                "UPDATE counties SET population=?, area_km2=?, lat=?, lng=? WHERE code=?",
                (item["pop"], item["area"], lat, lng, code),
            )
            matched += 1
        total = len(codes)
        no_coord = conn.execute(
            "SELECT COUNT(*) FROM counties WHERE lat IS NULL"
        ).fetchone()[0]
    log_step("02_wikidata", f"匹配 {matched}/{total}, 缺坐标 {no_coord}")
    print(f"Wikidata 匹配完成: {matched}/{total}, 缺坐标 {no_coord}")


if __name__ == "__main__":
    main()
