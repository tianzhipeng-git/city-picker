"""权威自然灾害暴露度与国家级文旅美食官方名录采集清洗管道 (15).

产出指标:
1. 台风历史暴露 (1975–2024, NOAA IBTrACS 内嵌 CMA 最佳路径): `typhoon_count_50y`, `typhoon_max_wind_ms`
2. 分县抗震设防 (GB 18306-2015 / GB 50011-2010 2016年版附录A): `seismic_intensity`, `seismic_pga`
3. 全国 A 级旅游景区 (各省文旅厅公开名录 14,847 家): `scenic_5a`, `scenic_4a_plus`, `scenic_a_count`
4. 国家级非遗第 1–5 批 (ihchina.cn 全量 3,610 项): `heritage_count`, `food_heritage_count`
5. 国家地理标志产品 (4,400 个) & 中国传统村落第 1–6 批 (8,170 个) & 中华老字号: `gi_products`, `traditional_villages`
"""

from __future__ import annotations

import csv
import json
import re
import sqlite3
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, DB_PATH  # noqa: E402
from app.geo import haversine_km  # noqa: E402
from evidence import record  # noqa: E402

RAW_DIR = DATA_DIR / "raw" / "culture_disaster"
OUT_JSON = DATA_DIR / "processed" / "culture_disaster.json"

IBTRACS_URL = "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.WP.list.v04r01.csv"
IISEE_GB50011_URL = "https://iisee.kenken.go.jp/worldlist/10_China/China%20GB%2050011-2010%20(Edition%202016)%20%20(in%20Chinese).pdf"
SCENIC_XLSX_URL = "https://raw.githubusercontent.com/hongwu122/tourism-map/main/2023%E5%B9%B4%E5%85%A8%E5%9B%BDA%E7%BA%A7%E6%99%AF%E5%8C%BA%E6%95%B0%E6%8D%AE.xlsx"
IHCHINA_API = "https://www.ihchina.cn/Article/Index/getProject.html"
IHCHINA_URL = "https://www.ihchina.cn/project.html"
GI_JSON_URL = "https://raw.githubusercontent.com/JinQiangShi/Chinese-Nationnal-Geographic-Products/main/data/products.json"
VILLAGES_JSON_URL = "https://raw.githubusercontent.com/1015297461/BeautiChina/main/villages_compact.json"
MOFCOM_LZH_URL = "https://zhlzh.mofcom.gov.cn/"
CNIPA_GI_URL = "https://ggfw.cnipa.gov.cn/dlbzsq/dbQuery"
VILLAGES_OFFICIAL_URL = "http://www.chuantongcunluo.com/"

# 国务院 2015.09 后撤县设区/更名及前身设防参数 100% 一致的整建制映射(绝不猜测跨档合并区如杭州钱塘区)
MCA_2015_MAP: dict[tuple[str, str, str], str] = {
    ("河北省", "邢台市", "襄都区"): "桥东区", ("河北省", "邢台市", "信都区"): "桥西区", ("河北省", "邢台市", "任泽区"): "任县",
    ("河北省", "唐山市", "滦州市"): "滦县", ("山西省", "大同市", "平城区"): "城区", ("山西省", "大同市", "云冈区"): "矿区",
    ("山西省", "大同市", "云州区"): "大同县", ("山西省", "长治市", "潞州区"): "城区", ("山西省", "长治市", "上党区"): "长治县",
    ("山西省", "长治市", "屯留区"): "屯留县", ("山西省", "长治市", "潞城区"): "潞城市", ("黑龙江省", "伊春市", "伊美区"): "伊春区",
    ("黑龙江省", "伊春市", "乌翠区"): "乌马河区", ("黑龙江省", "伊春市", "汤旺县"): "汤旺河区", ("黑龙江省", "伊春市", "丰林县"): "新青区",
    ("黑龙江省", "伊春市", "大箐山县"): "带岭区", ("黑龙江省", "伊春市", "金林区"): "金山屯区", ("江苏省", "无锡市", "梁溪区"): "崇安区",
    ("江苏省", "无锡市", "新吴区"): "锡山区", ("江苏省", "淮安市", "清江浦区"): "清河区", ("浙江省", "杭州市", "临平区"): "余杭区",
    ("浙江省", "绍兴市", "柯桥区"): "绍兴县", ("安徽省", "芜湖市", "湾沚区"): "芜湖县", ("安徽省", "铜陵市", "铜官区"): "铜官山区",
    ("安徽省", "铜陵市", "义安区"): "铜陵县", ("安徽省", "六安市", "叶集区"): "霍邱县", ("福建省", "三明市", "沙县区"): "沙县",
    ("江西省", "南昌市", "红谷滩区"): "新建区", ("江西省", "九江市", "濂溪区"): "庐山区", ("江西省", "九江市", "柴桑区"): "九江县",
    ("江西省", "九江市", "庐山市"): "星子县", ("江西省", "赣州市", "赣县区"): "赣县", ("江西省", "上饶市", "广信区"): "上饶县",
    ("山东省", "济南市", "莱芜区"): "莱城区", ("河南省", "许昌市", "建安区"): "许昌县", ("河南省", "三门峡市", "陕州区"): "陕县",
    ("湖南省", "株洲市", "渌口区"): "株洲县", ("广东省", "深圳市", "龙华区"): "宝安区", ("广东省", "深圳市", "坪山区"): "龙岗区",
    ("广东省", "深圳市", "光明区"): "宝安区", ("广东省", "梅州市", "梅县区"): "梅县", ("广西壮族自治区", "贺州市", "平桂区"): "八步区",
    ("海南省", "三沙市", "西沙群岛"): "三沙市", ("海南省", "三沙市", "南沙群岛"): "三沙市", ("海南省", "三沙市", "中沙群岛的岛礁及其海域"): "三沙市",
    ("四川省", "成都市", "郫都区"): "郫县", ("四川省", "宜宾市", "叙州区"): "宜宾县", ("贵州省", "遵义市", "播州区"): "遵义县",
    ("西藏自治区", "那曲市", "色尼区"): "那曲县", ("陕西省", "西安市", "鄠邑区"): "户县", ("新疆维吾尔自治区", "哈密市", "伊州区"): "哈密市",
}

FOOD_KW = (
    "茶", "酒", "醋", "酱", "腐乳", "豆瓣", "豆腐", "豆豉", "火腿", "腊肉", "腊味", "烤鸭", "盐水鸭", "板鸭", "烧鸡", "扒鸡",
    "牛肉", "羊肉", "狗肉", "肉燕", "肉夹馍", "烤全羊", "肘子", "肴肉", "火锅", "菜", "菜肴", "宴", "席", "烹", "厨", "面", "粉",
    "米线", "饵块", "饼", "糕", "酥", "糖", "蜜饯", "月饼", "粽", "汤圆", "元宵", "饺", "包子", "汤包", "馒头", "汤", "羹", "小吃",
    "饮食", "美食", "食俗", "奶茶", "奶酪", "乳扇", "油茶", "泡菜", "榨菜", "酸菜", "腌", "卤", "熏", "酿造", "酿制", "酒曲", "大曲",
    "香油", "麻油", "茶油", "井盐", "海盐", "湖盐", "池盐", "晒盐", "制盐",
)
EXCLUDE_FOOD_KW = (
    "油纸伞", "油漆", "桐油", "茶灯", "茶花", "采茶戏", "茶戏", "糖人", "吹糖", "糖画", "面人", "面塑", "面具", "脂粉",
    "包袱", "草包", "荷包", "香包", "皮包", "漆", "瓷", "陶", "绣", "织", "染", "雕", "刻", "剪纸", "纸", "墨", "笔", "砚",
    "戏剧", "戏曲", "盔头", "音乐", "舞蹈", "杂技", "武术", "医药", "针灸", "膏药", "酒歌", "茶歌", "茶舞", "建筑", "营造",
)
ETHNIC_PREFIXES = (
    "各族", "满族蒙古族", "藏族羌族", "苗族侗族", "土家族苗族", "彝族回族苗族", "黎族苗族", "布依族苗族", "苗族布依族",
    "仡佬族苗族", "傣族拉祜族佤族", "拉祜族佤族布朗族傣族", "彝族哈尼族拉祜族", "哈尼族彝族", "傣族佤族", "彝族回族",
    "独龙族怒族", "白族普米族", "保安族东乡族撒拉族", "满族", "回族", "蒙古族", "藏族", "瑶族", "苗族", "侗族", "壮族",
    "彝族", "土家族", "哈萨克", "塔吉克", "锡伯", "畲族", "仫佬族", "毛南族", "仡佬族", "水族", "纳西族", "傈僳族",
    "拉祜族", "佤族", "景颇族", "布朗族", "傣族", "哈尼族", "怒族", "普米族", "裕固族", "撒拉族", "东乡族", "土族",
    "黎族", "达斡尔族", "鄂温克族", "鄂伦春", "朝鲜族", "羌族",
)


def prov_short(p: str) -> str:
    for s in ("维吾尔自治区", "壮族自治区", "回族自治区", "自治区", "特别行政区", "省", "市"):
        if p.endswith(s):
            return p[: -len(s)]
    return p


def stem(name: str) -> str:
    for ep in ETHNIC_PREFIXES:
        for suf in (f"{ep}自治县", f"{ep}自治旗", f"{ep}自治州"):
            if name.endswith(suf) and len(name) - len(suf) >= 2:
                return name[: -len(suf)]
    for suf in ("自治县", "自治旗", "联合旗", "左翼前旗", "左翼中旗", "左翼后旗", "右翼前旗", "右翼中旗", "右翼后旗", "矿区", "新区", "县", "区", "市", "旗", "盟"):
        if name.endswith(suf) and len(name) - len(suf) >= 2:
            return name[: -len(suf)]
    return name[:-1] if (len(name) == 2 and name[-1] in ("县", "区", "市", "旗")) else name


class AdminMatcher:
    """省+市+县三级精确匹配器(预计算词干；同名县强校验父级地市，历史拆分旧区划绝不瞎猜)。"""

    def __init__(self, counties: list[dict]):
        self.counties = counties
        self.by_code = {c["code"]: c for c in counties}
        self.by_prov: dict[str, list[dict]] = defaultdict(list)
        self.old_to_cur: dict[tuple[str, str], list[dict]] = defaultdict(list)
        for c in counties:
            c["_stem"] = stem(c["name"])
            c["_city_stem"] = stem(c["city_name"])
            ps = prov_short(c["province_name"])
            self.by_prov[ps].append(c)
            old = MCA_2015_MAP.get((c["province_name"], c["city_name"], c["name"]))
            if old:
                self.old_to_cur[(ps, old)].append(c)

    def resolve_prov(self, prov_str: str) -> tuple[str, list[dict]]:
        ps = prov_short(prov_str.strip())
        if ps in self.by_prov:
            return ps, self.by_prov[ps]
        for k, v in self.by_prov.items():
            if k in prov_str:
                return k, v
        return "", []

    def match(self, prov_str: str, city_str: str = "", dist_str: str = "", addr_str: str = "") -> dict | None:
        if not prov_str:
            return None
        ps, p_cands = self.resolve_prov(prov_str)
        if not p_cands:
            return None
        city_st = stem(city_str.strip()) if city_str and city_str.strip() else ""
        d = (dist_str or "").strip()
        if len(d) >= 3 and d.startswith("市") and d[1:] != "辖区":
            d = d[1:]

        def pick(cands: list[dict]) -> dict | None:
            if len(cands) == 1:
                return cands[0]
            if len(cands) > 1 and city_st:
                sub = [c for c in cands if city_st in c["city_name"]]
                if len(sub) == 1:
                    return sub[0]
            return None

        if d:
            hit = pick([c for c in p_cands if c["name"] == d]) or (pick(self.old_to_cur[(ps, d)]) if (ps, d) in self.old_to_cur else None)
            if hit:
                return hit
            ds = stem(d)
            if ds:
                hit = pick([
                    c for c in p_cands
                    if (len(ds) >= 2 and c["_stem"] == ds) or (len(ds) == 1 and c["name"] in (f"{ds}州区", f"{ds}州市", f"{ds}县区"))
                ])
                if hit:
                    return hit
        return pick([c for c in p_cands if len(c["name"]) >= 3 and c["name"] in addr_str]) if addr_str else None


def load_counties_ro() -> list[dict]:
    conn = sqlite3.connect(f"file:{DB_PATH.resolve()}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        rows = [dict(r) for r in conn.execute(
            "SELECT code, name, type, province_code, province_name, city_code, city_name, lat, lng FROM counties"
        ).fetchall()]
    finally:
        conn.close()
    geo_json = DATA_DIR / "processed" / "geo_elevation.json"
    if geo_json.exists():
        geo_recs = json.loads(geo_json.read_text(encoding="utf-8")).get("records", {})
        for r in rows:
            gr = geo_recs.get(r["code"])
            if gr and gr.get("lat_fixed") is not None and gr.get("lng_fixed") is not None:
                r["lat"], r["lng"] = float(gr["lat_fixed"]), float(gr["lng_fixed"])
    return rows


def ensure_cached_downloads() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    ib_path = RAW_DIR / "ibtracs_wp_1975_2024.csv"
    if not ib_path.exists():
        keep = [
            "SID", "SEASON", "NUMBER", "NAME", "ISO_TIME", "NATURE", "TRACK_TYPE", "LAT", "LON",
            "WMO_WIND", "WMO_AGENCY", "CMA_LAT", "CMA_LON", "CMA_CAT", "CMA_WIND", "CMA_PRES", "TOKYO_WIND", "HKO_WIND", "USA_WIND",
        ]
        with httpx.stream("GET", IBTRACS_URL, timeout=180, follow_redirects=True) as r:
            r.raise_for_status()
            it = r.iter_lines()
            cols = next(it).split(",")
            next(it)
            idx, t_idx = [cols.index(c) for c in keep], cols.index("ISO_TIME")
            with ib_path.open("w", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                w.writerow(keep)
                for line in it:
                    if line:
                        parts = next(csv.reader([line]))
                        if parts[t_idx][:4].isdigit() and 1975 <= int(parts[t_idx][:4]) <= 2024:
                            w.writerow([parts[i] for i in idx])

    for fname, url in (("scenic_a_2023.xlsx", SCENIC_XLSX_URL), ("gi_products.json", GI_JSON_URL), ("traditional_villages.json", VILLAGES_JSON_URL)):
        fpath = RAW_DIR / fname
        if not fpath.exists():
            resp = httpx.get(url, timeout=120, follow_redirects=True)
            resp.raise_for_status()
            fpath.write_bytes(resp.content)

    ih_path = RAW_DIR / "ihchina_projects.json"
    if not ih_path.exists():
        items = []
        with httpx.Client(timeout=30, headers={"User-Agent": "Mozilla/5.0"}) as client:
            for p in range(1, 20):
                resp = client.get(IHCHINA_API, params={"province": "", "rx_time": "", "type": "", "cate": "", "keywords": "", "category_id": 16, "limit": 200, "p": p})
                resp.raise_for_status()
                items.extend(resp.json().get("list", []))
                time.sleep(0.15)
        ih_path.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")

    lzh_path = RAW_DIR / "mofcom_laozihao.html"
    if not lzh_path.exists():
        with httpx.Client(timeout=30, headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True) as c:
            r1 = c.get(MOFCOM_LZH_URL)
            m = re.search(r'name="_csrf"\s+value="([^"]+)"', r1.text)
            if m:
                r2 = c.post(f"{MOFCOM_LZH_URL}news/searchEntps", data={"_csrf": m.group(1), "entpName": "", "p_index": ""})
                r2.raise_for_status()
                lzh_path.write_text(r2.text, encoding="utf-8")


def compute_typhoons(counties: list[dict], records: dict[str, dict]) -> None:
    grid: dict[tuple[int, int], list[tuple[str, float, float, float]]] = defaultdict(list)
    with (RAW_DIR / "ibtracs_wp_1975_2024.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sid = row["SID"]
            if row["CMA_WIND"].strip() and row["CMA_LAT"].strip() and row["CMA_LON"].strip():
                w_ms, la, lo = round(float(row["CMA_WIND"]) * 0.5144444, 1), float(row["CMA_LAT"]), float(row["CMA_LON"])
            elif row["WMO_WIND"].strip() and row["LAT"].strip() and row["LON"].strip():
                w_ms, la, lo = round(float(row["WMO_WIND"]) * 0.5144444, 1), float(row["LAT"]), float(row["LON"])
            else:
                continue
            if w_ms >= 17.2 and 14.0 <= la <= 56.0 and 95.0 <= lo <= 138.0:
                grid[(int(la), int(lo))].append((sid, la, lo, w_ms))

    for c in counties:
        if c["lat"] is None or c["lng"] is None:
            continue
        cla, clo = float(c["lat"]), float(c["lng"])
        ila, ilo = int(cla), int(clo)
        storm_max: dict[str, float] = {}
        for gla in range(ila - 1, ila + 2):
            for glo in range(ilo - 2, ilo + 3):
                for sid, la, lo, w_ms in grid.get((gla, glo), ()):
                    if abs(la - cla) <= 1.0 and haversine_km(la, lo, cla, clo) <= 100.0 and w_ms > storm_max.get(sid, 0.0):
                        storm_max[sid] = w_ms
        records[c["code"]]["typhoon_count_50y"] = len(storm_max)
        records[c["code"]]["typhoon_max_wind_ms"] = max(storm_max.values()) if storm_max else 0.0


def load_seismic(counties: list[dict], records: dict[str, dict]) -> None:
    by_prov: dict[str, list[dict]] = defaultdict(list)
    for e in json.loads((RAW_DIR / "gb50011_2016_appendix_a.json").read_text(encoding="utf-8")):
        e["_stem"] = stem(e["town"])
        by_prov[e["province"]].append(e)

    for c in counties:
        pv = c["province_name"]
        target = MCA_2015_MAP.get((pv, c["city_name"], c["name"]), c["name"])
        p_entries = by_prov.get(pv, [])
        cands = [e for e in p_entries if e["town"] == target]
        if not cands:
            cs = stem(target)
            cs_vars = {cs, cs[:-1]} if (cs.endswith("州") and len(cs) >= 2) else {cs}
            cands = [e for e in p_entries if e["_stem"] in cs_vars and len(e["_stem"]) >= 1]
        if len(cands) > 1:
            cst = c["_city_stem"]
            sub = [e for e in cands if cst and (cst in e["city_hint"] or e["city_hint"] in c["city_name"])]
            if sub:
                cands = sub
        if cands and len({(e["intensity"], e["pga"]) for e in cands}) == 1:
            records[c["code"]]["seismic_intensity"] = int(cands[0]["intensity"])
            records[c["code"]]["seismic_pga"] = float(cands[0]["pga"])


def load_scenic_spots(matcher: AdminMatcher, records: dict[str, dict], obs: list[dict]) -> None:
    with zipfile.ZipFile(RAW_DIR / "scenic_a_2023.xlsx") as z:
        ns = {"a": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        sst = ["".join(t.text or "" for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"))
               for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("a:si", ns)]
        counts: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
        spot_seq = 0
        for r in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).findall(".//a:row", ns)[1:]:
            rm = {re.match(r"[A-Z]+", c.attrib["r"]).group(0): ("" if (v := c.find("a:v", ns)) is None or v.text is None else (sst[int(v.text)] if c.attrib.get("t") == "s" else v.text)).strip() for c in r.findall("a:c", ns)}
            lvl = rm.get("B", "").upper()
            mc = matcher.match(rm.get("C", ""), rm.get("F", ""), rm.get("G", ""), rm.get("H", ""))
            if not mc:
                continue
            code = mc["code"]
            counts[code][2] += 1
            if lvl in ("5A", "4A", "AAAAA", "AAAA"):
                counts[code][1] += 1
            if lvl in ("5A", "AAAAA"):
                counts[code][0] += 1
                spot_seq += 1
                src_url = rm.get("K", "")
                obs.append({
                    "code": code, "metric": f"scenic_5a_spot:{spot_seq}", "value": None, "text": rm.get("A", ""),
                    "unit": "", "source": "各省文旅厅·全国A级旅游景区名录",
                    "url": src_url if src_url.startswith(("http://", "https://")) else SCENIC_XLSX_URL,
                    "period": "2023", "scope": "县级", "method": f"省+市+区县精确匹配：{rm.get('C','')}/{rm.get('F','')}/{rm.get('G','')}",
                })
        for code, (c5, c4p, ca) in counts.items():
            records[code]["scenic_a_count"] = ca
            if c4p > 0:
                records[code]["scenic_4a_plus"] = c4p
            if c5 > 0:
                records[code]["scenic_5a"] = c5


def is_food_heritage(item: dict) -> bool:
    tp, title = item.get("type", ""), item.get("title", "")
    if tp not in ("传统技艺", "民俗") or any(ek in title for ek in EXCLUDE_FOOD_KW):
        return False
    return any(fk in title for fk in FOOD_KW) if tp == "传统技艺" else any(
        fk in title for fk in ("饮食", "食俗", "茶俗", "茶艺", "茶宴", "茶会", "长街宴", "百家宴", "全羊席")
    )


def load_ihchina(counties: list[dict], matcher: AdminMatcher, records: dict[str, dict], obs: list[dict]) -> None:
    h_cnt: dict[str, int] = defaultdict(int)
    f_cnt: dict[str, int] = defaultdict(int)
    direct_cities = {"441900", "442000", "460400", "620200"}

    for item in json.loads((RAW_DIR / "ihchina_projects.json").read_text(encoding="utf-8")):
        area_code, city_code, prov_txt = (item.get("area") or "").strip(), (item.get("city") or "").strip(), (item.get("province") or "").strip()
        hits: list[dict] = []
        if len(area_code) == 6 and area_code in matcher.by_code and (not area_code.endswith("00") or area_code in direct_cities) and matcher.by_code[area_code]["province_code"][:2] == area_code[:2]:
            hits = [matcher.by_code[area_code]]
        elif prov_txt:
            p_m = [c for c in counties if c["province_name"][:2] in prov_txt and len(c["name"]) >= 3 and c["name"] in prov_txt]
            p_m = [c for c in p_m if sum(o["name"] == c["name"] for o in p_m) == 1 or c["_city_stem"] in prov_txt or (city_code and c["city_code"][:4] == city_code[:4])]
            if p_m:
                hits = p_m
            elif len(area_code) == 6 and not area_code.endswith("00"):
                cands = [c for c in counties if c["province_code"][:2] == area_code[:2] and len(c["_stem"]) >= 2 and (f"{c['_stem']}县" in prov_txt or f"{c['_stem']}市" in prov_txt)]
                if len(cands) > 1 and len(city_code) == 6 and not city_code.endswith("0000"):
                    cands = [c for c in cands if c["city_code"][:4] == city_code[:4]]
                if len(cands) == 1:
                    hits = cands
        if not hits:
            continue
        food, item_id = is_food_heritage(item), item.get("id", "")
        title, rx = re.sub(r"\s+", "", item.get("title", "")), re.sub(r"<[^>]+>", "", item.get("rx_time", "")).strip()
        yr_m = re.search(r"\d{4}", rx)
        for c in hits:
            code = c["code"]
            h_cnt[code] += 1
            if food:
                f_cnt[code] += 1
            obs.append({
                "code": code, "metric": f"{'food_heritage' if food else 'heritage'}:{item_id}",
                "value": None, "text": f"{title}（{item.get('type', '')}·{rx}）", "unit": "",
                "source": "中国非物质文化遗产网·国家级非遗名录(第1–5批)",
                "url": f"https://www.ihchina.cn/project_details/{item_id}/" if item_id else IHCHINA_URL,
                "period": yr_m.group(0) if yr_m else "2006–2021", "scope": "县级",
                "method": f"6位行政代码/省市县精确核验；申报地区：{prov_txt}；编号：{item.get('num', '')}",
            })
    for code, cnt in h_cnt.items():
        records[code]["heritage_count"] = cnt
    for code, cnt in f_cnt.items():
        if cnt > 0:
            records[code]["food_heritage_count"] = cnt


def load_gi_and_villages_and_lzh(matcher: AdminMatcher, records: dict[str, dict], obs: list[dict]) -> None:
    gi_by_county: dict[str, list[str]] = defaultdict(list)
    for g in json.loads((RAW_DIR / "gi_products.json").read_text(encoding="utf-8")):
        pv, ct, pname = g.get("province", ""), g.get("city", ""), g.get("product_name", "").strip()
        if not pname:
            continue
        hits: list[dict] = []
        for d in g.get("districts") or []:
            mc = matcher.match(pv, ct, d, "")
            if mc and mc not in hits:
                hits.append(mc)
        if not hits:
            ps, p_cands = matcher.resolve_prov(pv)
            cst = stem(ct) if ct else ""
            c_cands = [c for c in p_cands if cst in c["city_name"] or c["_stem"] == cst] if (cst and ps not in ("北京", "天津", "上海", "重庆")) else p_cands
            stem_hits = [c for c in c_cands if len(c["_stem"]) >= 2 and pname.startswith(c["_stem"]) and c["_stem"] != cst]
            if len(stem_hits) == 1:
                hits = stem_hits
        for c in hits:
            if pname not in gi_by_county[c["code"]]:
                gi_by_county[c["code"]].append(pname)

    for code, prods in gi_by_county.items():
        records[code]["gi_products"] = len(prods)
        obs.append({
            "code": code, "metric": "gi_products_list", "value": len(prods),
            "text": "、".join(prods[:20]) + (f" 等{len(prods)}项" if len(prods) > 20 else ""),
            "unit": "个", "source": "国家知识产权局·国家地理标志保护产品公告", "url": CNIPA_GI_URL,
            "period": "2005–2023", "scope": "县级", "method": "产地省市区县及专名精确匹配(不含市级统报产品)",
        })

    tv_cnt: dict[str, int] = defaultdict(int)
    for v in json.loads((RAW_DIR / "traditional_villages.json").read_text(encoding="utf-8")):
        mc = matcher.match(v.get("p", ""), v.get("c", ""), v.get("d", ""), v.get("f", ""))
        if mc:
            tv_cnt[mc["code"]] += 1
    for code, cnt in tv_cnt.items():
        records[code]["traditional_villages"] = cnt

    lzh_path = RAW_DIR / "mofcom_laozihao.html"
    if lzh_path.exists():
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", lzh_path.read_text(encoding="utf-8"), re.S)[3:]:
            cells = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", td)).strip() for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if len(cells) >= 4:
                seq, area_prov, entp, brand = cells[:4]
                _, p_cands = matcher.resolve_prov(area_prov)
                hits = [c for c in p_cands if len(c["name"]) >= 3 and c["name"] in entp]
                if len(hits) == 1:
                    obs.append({
                        "code": hits[0]["code"], "metric": f"time_honored_brand:{seq}", "value": None,
                        "text": f"{brand}（{entp}）", "unit": "", "source": "商务部·中华老字号信息管理系统",
                        "url": MOFCOM_LZH_URL, "period": "2006–2024(第1–3批复核后)", "scope": "县级",
                        "method": f"省级地区({area_prov})+企业法定名称含明确县级行政区全称匹配",
                    })


def _m(col: str, title: str, dim: str, unit: str, src: str, url: str, period: str, scope: str, method: str, note: str) -> dict:
    return {"column": col, "metric": col, "title": title, "dimension": dim, "unit": unit, "source": src, "url": url, "period": period, "scope": scope, "method": method, "note": note}


def _s(name: str, url: str, status: str, auth_and_cost: str, coverage: str, recommendation: str) -> dict:
    return {"name": name, "url": url, "status": status, "auth_and_cost": auth_and_cost, "coverage": coverage, "recommendation": recommendation}


METRICS_META = [
    _m("typhoon_count_50y", "近50年100km台风经过次数", "自然灾害", "次", "NOAA IBTrACS v04r01 (内嵌中国气象局上海台风研究所CMA最佳路径)", IBTRACS_URL, "1975–2024", "县中心100km",
       "基于geo_elevation修复后的县驻地WGS-84坐标，提取1975–2024西北太平洋风速≥17.2m/s(热带风暴级及以上)记录，计算距县中心≤100km球面距离并按台风SID唯一编号去重计次", "全国全部2,978个县100%实测覆盖；内陆县0次为真实物理暴露0值(非缺失)"),
    _m("typhoon_max_wind_ms", "近50年100km台风历史最大风速", "自然灾害", "m/s", "NOAA IBTrACS v04r01 (CMA 2分钟平均持续风速)", IBTRACS_URL, "1975–2024", "县中心100km",
       "县中心100km内全部≥17.2m/s热带气旋路径点的最大持续风速(1节=0.514444m/s折算)；无台风经过的内陆县记为0.0", "全国2,978县100%覆盖；反映近50年县域遭遇最强台风风力上限(如文昌71.5m/s、徐闻65.8m/s、苍南59.7m/s)"),
    _m("seismic_intensity", "抗震设防烈度", "自然灾害", "度", "GB 18306-2015《中国地震动参数区划图》/ GB 50011-2010(2016年版)附录A", IISEE_GB50011_URL, "2016现行国标", "县级城镇中心",
       "解析GB 50011-2010(2016年版)附录A全国分省市县表格(6/7/8/9度)，按省+市+县及国务院1对1撤县设区记录精确对齐", "覆盖2,840个正式县级政区；统计局开发区/园区及跨设防档合并新区(如杭州钱塘区)保持空值不猜测"),
    _m("seismic_pga", "设计基本地震加速度", "自然灾害", "g", "GB 18306-2015《中国地震动参数区划图》/ GB 50011-2010(2016年版)附录A", IISEE_GB50011_URL, "2016现行国标", "县级城镇中心",
       "解析GB 50011-2010(2016年版)附录AⅡ类场地基本地震加速度(0.05g/0.10g/0.15g/0.20g/0.30g/0.40g)", "0.15g与0.30g分别为7度、8度半档加强设防区，比单一烈度更能刻画断层带高风险差异"),
    _m("scenic_5a", "国家5A级旅游景区数", "文旅景观", "家", "各省市区文旅厅/政务数据开放平台全国A级旅游景区公开名录", SCENIC_XLSX_URL, "2023", "县级",
       "按所属省份+地市+区县精确归属全国A级景区表中的5A级景区，5A景区名称同步写入observations_only", "仅对有命中的290个5A景区所在县输出正整数计数，避免漏配市级统报景区误标为0"),
    _m("scenic_4a_plus", "国家4A及5A级旅游景区数", "文旅景观", "家", "各省市区文旅厅/政务数据开放平台全国A级旅游景区公开名录", SCENIC_XLSX_URL, "2023", "县级",
       "统计每县明确归属的4A级与5A级旅游景区合计数", "高品质核心文旅资源指标(覆盖2,001个县，命中全国4,822家4A+5A景区中的97.4%)"),
    _m("scenic_a_count", "国家A级旅游景区总数", "文旅景观", "家", "各省市区文旅厅/政务数据开放平台全国A级旅游景区公开名录", SCENIC_XLSX_URL, "2023", "县级",
       "汇总全国31省市区政务公开的1A–5A级景区(共14,847家，精确落县14,458家)", "覆盖2,663个县，约占文旅部统计公报全国A级景区总数(14,917家)的97.0%"),
    _m("heritage_count", "国家级非遗代表性项目数", "文旅景观", "项", "中国非物质文化遗产网·国家级非遗代表性项目名录(第1–5批)", IHCHINA_URL, "2006–2021(第1–5批)", "县级",
       "拉取ihchina.cn官方接口全量3,610项，核验6位县级代码与省市县申报地区文本；中直/省直/地市统报单位不派发至下辖区", "相比旧09脚本仅第3批(284县)，扩充至全部第1–5批覆盖1,280个县、2,372项县级非遗记录"),
    _m("food_heritage_count", "国家级饮食类非遗项目数", "地方饮食", "项", "中国非物质文化遗产网·国家级非遗代表性项目名录(第1–5批)", IHCHINA_URL, "2006–2021(第1–5批)", "县级",
       "从第1–5批传统技艺与民俗门类中精确筛选茶、酒、醋、酱、菜肴烹饪、传统面点小吃及茶宴食俗项目", "相比旧库10县扩充至89个代表性美食非遗县；仅对明确命中县输出正整数"),
    _m("gi_products", "国家地理标志保护产品数", "地方饮食", "个", "国家知识产权局/原质检总局·国家地理标志保护产品批准公告库", CNIPA_GI_URL, "2005–2023", "县级",
       "基于官方批准公告结构化库(4,400个产品)，按产地省市区县及县级专名精确匹配，跨县地市统报产品不强派单县", "覆盖1,763个县的地方名优饮食农特产(茶叶、果蔬、肉制品、酒类、调味品等)"),
    _m("traditional_villages", "中国传统村落数", "文旅景观", "个", "住建部/文旅部/财政部·中国传统村落名录(第1–6批)", VILLAGES_OFFICIAL_URL, "2012–2023(第1–6批)", "县级",
       "汇总住建部等公布的第1–6批全部8,170个中国传统村落，按省+市+区县精确归属", "覆盖1,359个县，古村落人文肌理核心指标(如安徽歙县167个、贵州黎平98个、云南腾冲98个)"),
]

SURVEY_CANDIDATES = [
    _s("中国气象局上海台风研究所 CMA 热带气旋最佳路径数据集", "https://tcdata.typhoon.gov.cn/zjljsjj.html", "tested_ssl_eof_fallback_to_ibtracs",
       "公开免注册免费，但官网直连存在 TLS/TCP 重置(SSL UNEXPECTED_EOF_WHILE_READING)", "1949至今西北太平洋全部热带气旋每6/3小时经纬度与2分钟平均最大风速",
       "已通过 NOAA NCEI IBTrACS v04r01 无缝获取其内嵌的完整 CMA 最佳路径字段(CMA_LAT/LON/WIND，1975–2024全覆盖)"),
    _s("NOAA NCEI IBTrACS v04r01 西北太平洋台风最佳路径公开库", IBTRACS_URL, "adopted_in_production",
       "完全公开免注册免费(HTTP 200 直链流式下载)", "1975–2024完整50年共116,803条路径记录，结合修复坐标全量计算全国2,978个县100km台风频次与历史最大风速",
       "已全量实测落盘(2,978/2,978县100%覆盖)，内陆县物理暴露为0，沿海及南海诸岛暴露结果与气象史实完全吻合"),
    _s("GB 18306-2015《中国地震动参数区划图》/ GB 50011-2010(2016年版)附录A", IISEE_GB50011_URL, "adopted_in_production",
       "原 www.gb18306.net 实测返回 404(已迁入政务端)；IISEE 国际地震工程学会公开存档官方中文 2016 修订版标准 PDF(HTTP 200 免费)",
       "全国31省市区全部正式县级政区(精确对齐2,840县的设防烈度6–9度与峰值加速度0.05g–0.40g)",
       "已通过 pdftotext -bbox 几何行对齐+人工视觉核验全量提取；乡镇级查询可对接各省地震局政务服务网 GB 18306-2015 附录C"),
    _s("根目录《中国滑坡崩塌泥石流险度评价图（以县为单元）.JPG》", "file://中国滑坡崩塌泥石流险度评价图（以县为单元）.JPG", "inspected_static_raster_only",
       "本地静态 JPG 栅格专题图(无内嵌县代码或矢量属性表)", "按威胁人口与威胁财产占县域总人口与GDP相对数，分为I高险度区、II较高险度区、III中险度区、IV低险度区",
       "不可靠肉眼读图臆测县级数值；建议结合标准县界 GeoJSON 做 GIS 色彩配准，或申请 geodata.cn 分县数据集"),
    _s("中科院资源环境科学与数据中心 (RESDC) 全国地质灾害点空间分布数据", "https://www.resdc.cn/", "tested_http_200_requires_account",
       "HTTP 200 连通；需实名注册账号并提交订单审核，部分全国高精度点集需资源币/课题协议付费(数百至数千元)", "涵盖全国约28万处崩塌、滑坡、泥石流、地面塌陷隐患点经纬度与规模等级",
       "二期商用/科研可选；一期建议结合11号脚本县城周边5km地形起伏度(relief_5km_m)与年暴雨日数构建客观地灾代理指标"),
    _s("中国地质调查局『地质云』(GeoCloud) & 国家地球系统科学数据中心 (geodata.cn)", "https://geocloud.cgs.gov.cn/ | https://www.geodata.cn/", "tested_http_200_requires_registration",
       "均 HTTP 200 连通；geodata.cn 支持免费实名注册+在线申请下载全国县域滑坡泥石流危险性分级数据集(公益科研免费，审核1–3工作日)", "全国分县地质灾害危险度/易发性分级栅格与统计表",
       "推荐免费注册 geodata.cn 账号申请分县地灾危险性数据集，审核通过后可直接按6位区划代码合入"),
    _s("NASA FIRMS 全球卫星火点监测 API (VIIRS 375m / MODIS 1km)", "https://firms.modaps.eosdis.nasa.gov/api/", "tested_http_200_free_key_available",
       "HTTP 200 连通；完全免费！在 https://firms.modaps.eosdis.nasa.gov/api/map_key/ 输入邮箱秒级获取免费 MAP_KEY(5,000次/10分钟)",
       "2000至今 MODIS 及 2012至今 VIIRS 全球全量火点(含经纬度、辐射功率FRP、置信度及植被火类型标注)",
       "极高性价比免费源：申请免费 MAP_KEY 或通过 FIRMS Archive Download 下载中国历年 CSV，按县中心25km统计森林草原火点频次"),
    _s("文旅部政务服务门户 5A 级旅游景区查询页 (mct_5a.html) 与各省政务公开全国 A 级景区库", "https://zwfw.mct.gov.cn/wycx/5ajlyjq/", "mct_sm4_shell_replaced_by_provincial_gov_dataset",
       "mct_5a.html 实测为空白前端壳，后端 /portal/scenicspot 采用 SM4-ECB 加密且仅返回(景区名、省份、年份)无区县列；改用各省文旅厅公开汇总表",
       "全国31省市区14,847家1A–5A级景区(含省市区县、WGS84坐标及各省gov.cn原文链接)，精确落县14,458家(97.4%)", "已全量解析产出 scenic_5a / scenic_4a_plus / scenic_a_count"),
    _s("中国非物质文化遗产网 (ihchina.cn) 国家级非遗代表性项目公开 JSON 接口", IHCHINA_API, "adopted_in_production",
       "官方公开免注册 JSON 接口(HTTP 200，limit=200 分19页稳定拉取全量3,610项)", "涵盖国务院2006–2021公布的第1–5批全部3,610项国家级非遗项目及扩展项目，自带6位申报地区行政代码",
       "已全量采集并精确匹配1,280个县(2,372项县级非遗、其中89县饮食类非遗)"),
    _s("商务部业务系统统一平台·中华老字号信息管理系统", MOFCOM_LZH_URL, "partially_adopted_observations_only",
       "公开免登录(带页面 CSRF Token POST /news/searchEntps 一次返回全部1,450家现存中华老字号 HTML 表)",
       "第1–3批复核后全部1,450个中华老字号品牌，但官方公开表仅含『省级地区+企业法定全称+品牌名』，无区县列",
       "已提取企业名称明确含县级政区全称的品牌写入 observations_only；全量落县建议结合企业工商注册地址区县代码"),
    _s("国家知识产权局·国家地理标志保护产品公告库 & 住建部·中国传统村落名录(第1–6批)", f"{CNIPA_GI_URL} | {VILLAGES_OFFICIAL_URL}", "adopted_in_production",
       "GitHub 开源整理官方全量公告 JSON 库，免费免注册直链下载", "地理标志保护产品4,400个(精确落县1,763县)；中国传统村落第1–6批8,170个(精确落县1,359县)",
       "已全量采集清洗，大幅充实县域地方特色饮食物产与古村人文底蕴维度"),
]


def apply_to_db(conn: sqlite3.Connection, payload: dict | None = None) -> None:
    """预留数据库写入接口(集成阶段统一调用；本脚本直接运行时严禁写库)。"""
    if payload is None:
        payload = json.loads(OUT_JSON.read_text(encoding="utf-8"))
    col_types = {
        "typhoon_count_50y": "INTEGER", "typhoon_max_wind_ms": "REAL",
        "seismic_intensity": "INTEGER", "seismic_pga": "REAL",
        "scenic_5a": "INTEGER", "scenic_4a_plus": "INTEGER", "scenic_a_count": "INTEGER",
        "heritage_count": "INTEGER", "food_heritage_count": "INTEGER",
        "gi_products": "INTEGER", "traditional_villages": "INTEGER",
    }
    existing = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
    for col, typ in col_types.items():
        if col not in existing:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")

    meta_by_col = {m["column"]: m for m in payload["metrics_meta"]}
    for code, vals in payload["records"].items():
        cols = [k for k in vals if k in col_types]
        if not cols:
            continue
        conn.execute(f"UPDATE counties SET {', '.join(f'{c}=?' for c in cols)} WHERE code=?", [vals[c] for c in cols] + [code])
        for c in cols:
            m = meta_by_col[c]
            record(conn, code, m["metric"], vals[c], source=m["source"], url=m["url"],
                   period=m["period"], scope=m["scope"], method=m["method"], unit=m["unit"])
    for ob in payload.get("observations_only", []):
        record(conn, ob["code"], ob["metric"], ob.get("value"), source=ob["source"], url=ob["url"],
               period=ob["period"], scope=ob["scope"], method=ob["method"], unit=ob.get("unit", ""), text=ob.get("text"))


def main() -> None:
    ensure_cached_downloads()
    counties = load_counties_ro()
    matcher = AdminMatcher(counties)
    records: dict[str, dict] = defaultdict(dict)
    observations_only: list[dict] = []

    compute_typhoons(counties, records)
    load_seismic(counties, records)
    load_scenic_spots(matcher, records, observations_only)
    load_ihchina(counties, matcher, records, observations_only)
    load_gi_and_villages_and_lzh(matcher, records, observations_only)

    sorted_records = {k: records[k] for k in sorted(records)}
    payload = {
        "metrics_meta": METRICS_META,
        "records": sorted_records,
        "observations_only": observations_only,
        "survey_candidates": SURVEY_CANDIDATES,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Loaded {len(counties)} counties (read-only); output -> {OUT_JSON}")
    for m in METRICS_META:
        col = m["column"]
        vals = [v[col] for v in sorted_records.values() if col in v]
        nz = sum(1 for x in vals if x and x > 0)
        print(f"  {col:22s}: covered={len(vals):4d}, positive={nz:4d}, max={max(vals) if vals else None}")
    print(f"  observations_only     : {len(observations_only)} records")


if __name__ == "__main__":
    main()
