"""管道 6b: 连锁门店/医院全量重算 — bbox 瓦片 + 归属半径约束.

取代 06(按省 area 查询易被 Overpass 限流)的结果:
- 省 bbox 按县坐标外扩 0.8°, 切 3° 瓦片逐块查询(绕开 area 解析失败)
- POI 归属县时受 geo.nearest_county 的 150km 上限约束(避免无人区误归属)
- 逐省提交并回读校验, 防止静默丢数
- 查询成功的省: 无命中县记 0; 有瓦片失败的省: 保留 NULL 待再跑本脚本(幂等,
  只重算 sum=0 的省; 若需强制全量重算, 先把目标省两列置 NULL/0)
"""

import json
import subprocess
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import get_conn, init_db, log_step  # noqa: E402
from app.geo import build_grid, nearest_county  # noqa: E402

OVERPASS_ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.ch/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.osm.ch/api/interpreter",
]
WORKERS = 2  # 并发省份数(公共 Overpass 限流宽松, 2 路并发实测可行)
_print_lock = threading.Lock()


def log(msg: str) -> None:
    with _print_lock:
        print(msg, flush=True)

BRANDS = "蜜雪冰城|瑞幸咖啡|库迪咖啡|肯德基|麦当劳|华莱士|正新鸡排"
TILE = 3.0   # 瓦片边长(度)
PAD = 0.8    # bbox 外扩(度)
# 中国本土裁剪框: 瓦片不得越境(避免扫到邻国海量 POI 导致查询超时)
CN_S, CN_W, CN_N, CN_E = 17.0, 73.0, 54.0, 136.0

BBOX_BRAND_TPL = (
    '[out:json][timeout:120];'
    'nwr["name"~"' + BRANDS + '"]({s},{w},{n},{e});'
    'out center 30000;'
)
BBOX_HOSP_TPL = (
    '[out:json][timeout:120];'
    'nwr["amenity"="hospital"]({s},{w},{n},{e});'
    'out center 30000;'
)


def fetch_bbox(q: str, where: str) -> list[tuple[float, float]] | None:
    last_ep = OVERPASS_ENDPOINTS[-1]
    for ep in OVERPASS_ENDPOINTS:
        for attempt in range(2):
            try:
                out = subprocess.run(
                    ["curl", "-sS", "-X", "POST", ep,
                     "--data-urlencode", f"data={q}",
                     "-H", "User-Agent: city-picker-pipeline/0.3 (research use)",
                     ],
                    capture_output=True, text=True, timeout=160, check=True,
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
                last_ep = ep
                log(f"    {where} @ {ep.split('/')[2]} 失败({attempt + 1}): "
                    f"{e.__class__.__name__} {str(e)[:60]}")
                time.sleep(6)
    log(f"    {where} 全部端点失败(last={last_ep})")
    return None


def tiles_for(s: float, w: float, n: float, e: float):
    y = s
    while y < n:
        x = w
        while x < e:
            yield (round(y, 4), round(x, 4),
                   round(min(y + TILE, n), 4), round(min(x + TILE, e), 4))
            x += TILE
        y += TILE


def collect(tiles, tpl: dict, grid, cnt: dict, prov: str, prefix: str) -> bool:
    """逐瓦片查询并按最近县计数(限本省, 避免跨界写入干扰他省); 返回是否全部成功."""
    ok = True
    for (ts_, tw, tn, te) in tiles:
        pts = fetch_bbox(tpl.format(s=ts_, w=tw, n=tn, e=te), prov)
        if pts is None:
            ok = False
        else:
            for lat, lng in pts:
                hit = nearest_county(grid, lat, lng)
                if hit and hit[0].startswith(prefix):
                    cnt[hit[0]] += 1
        time.sleep(1)
    return ok


def process_province(r, grid) -> str:
    """处理单个省(独立连接), 返回完成描述."""
    prov = r["province_name"]
    prefix = str(r["province_code"])[:2]
    need_store, need_hosp = r["sum_store"] == 0, r["sum_hosp"] == 0
    s, w, n, e = r["s"] - PAD, r["w"] - PAD, r["n"] + PAD, r["e"] + PAD
    s, n = max(s, CN_S), min(n, CN_N)
    w, e = max(w, CN_W), min(e, CN_E)
    ts = list(tiles_for(s, w, n, e))
    log(f"{prov}: {len(ts)} 瓦片 (门店={need_store} 医院={need_hosp})")

    conn = get_conn()
    if need_store:
        conn.execute("UPDATE counties SET chain_stores=NULL "
                     "WHERE province_name=?", (prov,))
    if need_hosp:
        conn.execute("UPDATE counties SET hospitals=NULL "
                     "WHERE province_name=?", (prov,))
    conn.commit()

    g_store: dict[str, int] = defaultdict(int)
    g_hosp: dict[str, int] = defaultdict(int)
    store_ok = collect(ts, BBOX_BRAND_TPL, grid, g_store, f"{prov} 门店", prefix) if need_store else True
    hosp_ok = collect(ts, BBOX_HOSP_TPL, grid, g_hosp, f"{prov} 医院", prefix) if need_hosp else True

    for code, v in g_store.items():
        conn.execute("UPDATE counties SET chain_stores=? WHERE code=?", (v, code))
    for code, v in g_hosp.items():
        conn.execute("UPDATE counties SET hospitals=? WHERE code=?", (v, code))
    if need_store and store_ok:
        conn.execute("UPDATE counties SET chain_stores=0 "
                     "WHERE province_name=? AND chain_stores IS NULL", (prov,))
    if need_hosp and hosp_ok:
        conn.execute("UPDATE counties SET hospitals=0 "
                     "WHERE province_name=? AND hospitals IS NULL", (prov,))
    conn.commit()

    chk = conn.execute(
        "SELECT SUM(COALESCE(chain_stores,0)), SUM(COALESCE(hospitals,0)) "
        "FROM counties WHERE province_name=?", (prov,)).fetchone()
    conn.close()
    msg = (f"  -> {prov} 门店 {chk[0]} / 医院 {chk[1]} "
           f"[store_ok={store_ok} hosp_ok={hosp_ok}]")
    log(msg)
    return prov


def main() -> None:
    init_db()
    conn = get_conn()
    counties = [(r["code"], r["lat"], r["lng"]) for r in conn.execute(
        "SELECT code, lat, lng FROM counties WHERE lat IS NOT NULL")]
    grid = build_grid(counties)

    rows = conn.execute("""
        SELECT province_name, province_code, MIN(lat) s, MIN(lng) w, MAX(lat) n, MAX(lng) e,
               SUM(COALESCE(chain_stores, 0)) sum_store,
               SUM(COALESCE(hospitals, 0)) sum_hosp
        FROM counties
        WHERE province_name IS NOT NULL AND lat IS NOT NULL
        GROUP BY province_name
        HAVING sum_store = 0 OR sum_hosp = 0
    """).fetchall()
    conn.close()
    print(f"待处理省份 {len(rows)} 个, 并发 {WORKERS}", flush=True)

    done = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        for _ in ex.map(process_province, rows, [grid] * len(rows)):
            done += 1

    conn = get_conn()
    n_store = conn.execute(
        "SELECT COUNT(*) FROM counties WHERE chain_stores IS NOT NULL").fetchone()[0]
    n_hosp = conn.execute(
        "SELECT COUNT(*) FROM counties WHERE hospitals IS NOT NULL").fetchone()[0]
    conn.close()
    log_step("06b_osm_retry",
             f"处理 {done} 省; 覆盖 chain_stores {n_store} 县 / hospitals {n_hosp} 县 "
             f"(归属半径150km)")
    print(f"完成: chain_stores 覆盖 {n_store} 县, hospitals 覆盖 {n_hosp} 县")


if __name__ == "__main__":
    main()
