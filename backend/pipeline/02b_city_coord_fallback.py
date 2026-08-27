"""管道 2.5: 缺坐标县的兜底 —— 用所属地级市中心坐标代替.

Wikidata 地级市实体 Q748149, 区划代码 4 位前缀与主表 city_code 对齐.
"""

import json
import re
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402

QUERY = """
SELECT ?code ?coord WHERE {
  ?item wdt:P31 wd:Q748149 .
  ?item wdt:P442 ?code .
  ?item wdt:P625 ?coord .
}
"""
POINT_RE = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")


def fetch_city_coords() -> dict[str, tuple[float, float]]:
    for attempt in range(3):
        try:
            out = subprocess.run(
                [
                    "curl", "-sS", "-G", "https://query.wikidata.org/sparql",
                    "--data-urlencode", f"query={QUERY}",
                    "--data-urlencode", "format=json",
                    "-H", "User-Agent: city-picker-pipeline/0.1 (research use)",
                ],
                capture_output=True, text=True, timeout=240, check=True,
            )
            rows = json.loads(out.stdout)["results"]["bindings"]
            result = {}
            for r in rows:
                code = r["code"]["value"].replace(" ", "")[:4]
                m = POINT_RE.search(r["coord"]["value"])
                if m and code not in result:
                    result[code] = (float(m.group(2)), float(m.group(1)))
            return result
        except Exception as e:  # noqa: BLE001
            print(f"查询失败(第 {attempt + 1} 次): {e}, 10s 后重试")
            time.sleep(10)
    raise RuntimeError("Wikidata 地级市坐标连续失败")


def main() -> None:
    init_db()
    city_coords = fetch_city_coords()
    print(f"地级市坐标 {len(city_coords)} 个")

    conn = get_conn()
    missing = conn.execute(
        "SELECT code, city_code FROM counties WHERE lat IS NULL"
    ).fetchall()
    filled = 0
    for r in missing:
        coord = city_coords.get(r["city_code"])
        if coord:
            conn.execute(
                "UPDATE counties SET lat=?, lng=? WHERE code=?",
                (coord[0], coord[1], r["code"]),
            )
            filled += 1
    conn.commit()
    remain = conn.execute("SELECT COUNT(*) FROM counties WHERE lat IS NULL").fetchone()[0]
    conn.close()
    log_step("02b_city_fallback", f"兜底补齐 {filled}/{len(missing)}, 仍缺 {remain}")
    print(f"兜底补齐 {filled}/{len(missing)}, 仍缺坐标 {remain}")


if __name__ == "__main__":
    main()
