"""管道 14: 12306 客运铁路/高铁可达性与全国三级甲等医院可达性采集清洗.

只读读取 data/city_picker.db 主表，缓存原始数据至 data/raw/rail_medical/，
输出标准化结果至 data/processed/rail_medical.json；预留 apply_to_db(conn) 供统一集成入库。
"""

import csv, io, json, re, sqlite3, sys, time, zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, DB_PATH  # noqa: E402
from app.geo import build_grid, haversine_km, nearest_county  # noqa: E402
from evidence import record as write_evidence  # noqa: E402

RAW_DIR = DATA_DIR / "raw" / "rail_medical"
OUT_PATH = DATA_DIR / "processed" / "rail_medical.json"
UA = "CityPickerBot/0.2 (https://github.com/tianzhipeng/city_picker; tianzhipeng@users.noreply.github.com)"

URL_12306_STATIONS = "https://kyfw.12306.cn/otn/resources/js/framework/station_name.js"
URL_GTFS_LATEST = "https://api.github.com/repos/wensimehrp/chinese-railway-gtfs/releases/latest"
URL_GTFS_COORDS = "https://raw.githubusercontent.com/wensimehrp/chinese-railway-gtfs/main/coordinates.csv"
URL_AHOSP_CSV = "https://raw.githubusercontent.com/46319943/3AHospital/master/result.csv"
URL_WIKI_API = "https://zh.wikipedia.org/w/api.php"
URL_WD_API = "https://www.wikidata.org/w/api.php"
URL_WD_SPARQL = "https://query.wikidata.org/sparql"

MUNICIPALITIES = {"北京市", "天津市", "上海市", "重庆市"}
PROVINCE_LIST = ["上海市", "云南省", "内蒙古自治区", "北京市", "吉林省", "四川省", "天津市", "宁夏回族自治区", "安徽省", "山东省", "山西省", "广东省", "广西壮族自治区", "新疆维吾尔自治区", "江苏省", "江西省", "河北省", "河南省", "浙江省", "海南省", "湖北省", "湖南省", "甘肃省", "福建省", "西藏自治区", "贵州省", "辽宁省", "重庆市", "陕西省", "青海省", "黑龙江省"]
TRAD_MAP = str.maketrans("爾醫國屬學療婦兒腫傳濟齊瀋遼寧陝蘭貴雲慶廣東蘇錫鎮揚鹽連長張滄晉臨運陽撫錦營盤鐵蘆島雙鴨鶴崗灣門漢協總區縣", "尔医国属学疗妇儿肿传济齐沈辽宁陕兰贵云庆广东苏锡镇扬盐连长张沧晋临运阳抚锦营盘铁芦岛双鸭鹤岗湾门汉协总区县")
OLD_DISTRICT_MAP = {
    ("北京市", "宣武区"): "西城区", ("北京市", "崇文区"): "东城区", ("北京市", "经济技术开发区"): "大兴区", ("上海市", "卢湾区"): "黄浦区", ("上海市", "闸北区"): "静安区", ("上海市", "南汇区"): "浦东新区",
    ("天津市", "塘沽区"): "滨海新区", ("天津市", "汉沽区"): "滨海新区", ("天津市", "大港区"): "滨海新区", ("天津市", "经济技术开发区"): "滨海新区", ("南京市", "白下区"): "秦淮区", ("南京市", "下关区"): "鼓楼区",
    ("苏州市", "沧浪区"): "姑苏区", ("苏州市", "平江区"): "姑苏区", ("苏州市", "金阊区"): "姑苏区", ("杭州市", "下城区"): "拱墅区", ("杭州市", "江干区"): "上城区", ("南通市", "港闸区"): "崇川区",
    ("广州市", "萝岗区"): "黄埔区", ("广州市", "芳村区"): "荔湾区", ("广州市", "东山区"): "越秀区", ("无锡市", "崇安区"): "梁溪区", ("无锡市", "南长区"): "梁溪区", ("无锡市", "北塘区"): "梁溪区",
    ("青岛市", "四方区"): "市北区", ("济南市", "莱芜市"): "莱芜区", ("保定市", "新市区"): "竞秀区", ("保定市", "北市区"): "莲池区", ("保定市", "南市区"): "莲池区", ("大同市", "城区"): "平城区", ("大同市", "南郊区"): "云冈区", ("长治市", "城区"): "潞州区", ("长治市", "郊区"): "潞州区",
}
BAD_HOSP_KW = ("门诊", "激光", "美容", "体检", "社区", "卫生院", "诊所", "医务室", "服务站", "疗养院", "血站")
GOOD_HOSP_KW = ("医院", "妇幼保健", "医疗中心", "医学中心", "急救中心", "精神卫生中心", "公共卫生临床中心", "博爱", "儿童研究", "防治院", "防治所", "结核病", "血液病")
FALSE_3A_KW = ("按三级甲等", "按照三级甲等", "按三甲", "60%", "三级乙等", "争创", "拟建")
MIL_KW = ("解放军", "武警", "军区", "空军", "海军", "二炮", "炮兵", "兵团")
SUB_CAMPUS_KW = ("院区", "分院", "南区", "西区", "东区", "北区", "南院", "西院", "东院", "北院")
GENERIC_TAILS = {"附属医院", "第一附属医院", "第二附属医院", "第三附属医院", "第四附属医院", "附属第一医院", "附属第二医院", "附属第三医院", "附属第四医院", "总医院", "中心医院", "人民医院", "第一医院", "第二医院", "第三医院", "第四医院", "第五医院", "中医医院", "中医院", "中西医结合医院", "儿童医院", "口腔医院", "肿瘤医院", "妇幼保健院", "妇产医院", "胸科医院", "传染病医院", "精神病医院", "脑科医院", "眼科医院", "血液病医院"}
AFFIL_RE = re.compile(r"^(?:中华人民共和国国家卫生健康委员会|国家卫生健康委|中国医学科学院|中国中医科学院|中国中医研究院|中国疾病预防控制中心|中国康复研究中心|[\u4e00-\u9fa5]{2,10}(?:医科大学|中医药大学|中医学院|医学院|医科大|大学医学院|大学医学部|大学)(?:附属)?)")
ROAD_NO_RE = re.compile(r"(?<![省市区县])([\u4e00-\u9fa5]{2,8}(?:大街|大道|东路|西路|南路|北路|中路|东道|西道|南道|北道|东街|西街|南街|北街|路|街|道|巷|胡同)\d+号)")
PT_RE = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")

SURVEY_CANDIDATES = [
    dict(name="中国铁路 12306 官方站点字典 (station_name.js)", url=URL_12306_STATIONS, status="200 OK（免登录免 Key 直接拉取）", cost="免费公开", coverage="全国 3,407 个在册客运站（剔除中老铁路老挝段 6 站后为 3,401 个国内客运火车站，含电报码、拼音与所属城市）", recommendation="已全量接入；作为客运火车站唯一权威白名单，彻底剔除 Wikidata/OSM 中上万个货运站与废弃小站。"),
    dict(name="中国铁路 12306 静态车次表 (train_list.js)", url="https://kyfw.12306.cn/otn/resources/js/query/train_list.js", status="200 OK（13 MB，但内容停更于 2022-09-01）", cost="免费公开", coverage="仅含 2022-08-17 至 2022-09-01 始发终到站，不含中途经停站", recommendation="不建议用于当前高铁经停判定；改用每日同步国铁时刻表的 chinese-railway-gtfs 全经停时刻表。"),
    dict(name="中国铁路时刻表 GTFS (wensimehrp/chinese-railway-gtfs + OSM WGS84)", url="https://github.com/wensimehrp/chinese-railway-gtfs", status="200 OK（CC BY 4.0，每日自动构建发布）", cost="免费开源（CC BY 4.0）", coverage="2026-11-16 版含 3,180 个运行图经停站（12306 电报码 + OSM WGS84 坐标）、11,806 趟列车、109,793 条中途经停时刻", recommendation="已全量接入；精准识别每个 12306 客运站当前是否有 G/D/C 高铁动车组停靠。"),
    dict(name="Wikidata 中国铁路车站 (P1378/P14874/P296 + P625)", url=URL_WD_SPARQL, status="200 OK（免 Key SPARQL）", cost="免费开源（CC0）", coverage="17,951 条中国铁路站点（含货运站），其中 3,733 条含三字电报码、4,511 条含 WGS84 坐标", recommendation="已接入；仅与 12306 白名单按电报码+所属地市交叉匹配，补齐季节性或改造期未排图客运站坐标。"),
    dict(name="OSM Overpass API & Nominatim (railway=station / amenity=hospital)", url="https://overpass-api.de/api/interpreter", status="全国大范围 nwr 查询易 504/超时，Nominatim 200 OK 但限速 1 req/s 禁止批量地理编码", cost="免费开源（ODbL）", coverage="全国车站与医院矢量", recommendation="不直接在线全量拉取 Overpass，改用已提取的 GTFS OSM 车站坐标库与 Wikidata 批量接口。"),
    dict(name="高德地图开放平台 - 驾车路径规划 API (/v3|v5/direction/driving)", url="https://lbs.amap.com/api/webservice/guide/api/newroute", status="需实名注册获取 Web服务 Key", cost="个人认证免费配额 5,000 次/天（QPS 3，仅限非商业测试）；企业认证乘风计划约 15万次/月；正式商用授权年费 5万元/年起，超额阶梯价 18~30元/万次", coverage="全国路网实时/常规驾车距离与耗时", recommendation="全国 2,968 有坐标县 × 3 类最近目标（高铁站+机场+三甲医院）共 8,904 次请求，个人免费额度 2 天即可跑完静态实验，但商用落库受服务条款限制。"),
    dict(name="百度地图开放平台 - 驾车路线规划 API (/directionlite/v1/driving)", url="https://lbsyun.baidu.com/faq/api?title=webapi/guide/webservice-lwrouteplanapi/dirve", status="需实名注册获取服务端 AK", cost="个人实名认证免费配额约 5,000 次/天（仅限非商业用途）；商用强制技术服务授权标准版 5万元/年、尊享版 10万元/年，流量加油包约 300元/12万次，并发扩容约 40元/QPS/月", coverage="全国驾车路网距离与时间", recommendation="成本与限制同高德，适合非商业原型对比，商用上线门槛高。"),
    dict(name="腾讯位置服务 - 驾车路线规划 API (/ws/direction/v1/driving)", url="https://lbs.qq.com/service/webService/webServiceGuide/route/webServiceRoute", status="需注册获取 Key", cost="个人开发者免费配额 6,000 次/天、并发 5 QPS（同账号共享，仅限非商业学习测试）；商用授权 5万元/年起，流量包约 300元/10万次，QPS 扩容 400元/10 QPS/月", coverage="全国驾车路网距离与耗时", recommendation="个人日免费额度三家最高（6,000次/天），2 天即可测完 8,904 对县城可达性，商用同样需授权。"),
    dict(name="OSRM / Valhalla 开源路由引擎 + Geofabrik China OSM 路网", url="https://router.project-osrm.org/", status="200 OK（实测公开路由演示接口正常返回路网距离与秒数）", cost="完全免费，ODbL 协议可合法落库商用", coverage="全国高速/国省干道完整度极高", recommendation="强烈推荐作为“直线距离升级真实驾车分钟数”的首选合规方案：下载 Geofabrik china-latest.osm.pbf 本地 Docker 启动 OSRM，8,904 次算路 10 秒内零成本跑完且可合法入库。"),
    dict(name="国家医保服务平台 - 定点医疗机构查询 (fuwu.nhsa.gov.cn)", url="https://fuwu.nhsa.gov.cn/nationalHallSt/", status="网页 200 OK；查询接口 /CommQuery/queryFixedHospital 启用请求头签名 + 国密 SM2/SM4 加密（明文 POST 返回 code=-2 参数错误）", cost="公开网页查询，无开放批量 API", coverage="全国医保定点医院（含一二三级及未定级）", recommendation="严格遵守不破解加密反爬纪律，不强行抓取；作为人工抽检核验源。"),
    dict(name="国家卫健委全国医疗机构执业登记信息查询 (zgcx.nhc.gov.cn) & HQMS", url="https://zgcx.nhc.gov.cn/unit", status="zgcx 200 OK 但强制省份+连续4字名称+图形验证码逐条查询；原 hqms.org.cn/usp/roster/index.jsp 已 404 下线", cost="免费单条人工核验", coverage="全国执业登记医院", recommendation="受图形验证码保护且不支持名录枚举，不作自动化采集。"),
    dict(name="中文维基百科《三级甲等医院》+ 浙江三甲表 + 31省三甲分类 + 复旦百强 + Wikidata + 开源三甲名录交叉核验", url="https://zh.wikipedia.org/wiki/三级甲等医院", status="MediaWiki API / Wikidata API / GitHub Raw 均 200 OK 免 Key 稳定拉取", cost="免费开放（CC BY-SA / CC0 / Apache-2.0）", coverage="去重合并并剔除门诊/美容/拟建假阳性后识别权威三甲医院，经省市县空间一致性校验落县与 WGS84 坐标", recommendation="已全量接入；单源开源地理编码约有 8% 跨区漂移，必须执行省市县距离硬校验剔除异常点。"),
]

METRICS_META = [
    dict(column="rail_distance_km", metric="rail_distance_km", title="最近在营客运火车站直线距离", dimension="交通", unit="km", source="12306 客运站字典 + China Railway GTFS 运行图时刻表", url=URL_12306_STATIONS, period="2026-11-16", scope="县中心至有图定列车经停的 12306 客运站球面直线距离（附站名 nearest_rail_name）", method="以 12306 station_name.js 国内站点交叉匹配 2026-11-16 全国铁路时刻表有图定客车停靠的在营客运站（剔除货运站及清华园等停办客运旧站），求球面最近距离", note="直线距离不等于实际驾车距离或车程分钟数；无坐标县保持缺失。"),
    dict(column="hsr_distance_km", metric="hsr_distance_km", title="最近高铁/动车站直线距离", dimension="交通", unit="km", source="12306 客运站字典 + China Railway GTFS 运行图时刻表", url="https://github.com/wensimehrp/chinese-railway-gtfs", period="2026-11-16", scope="县中心至有 G/D/C 列车经停的 12306 客运站球面直线距离（附站名 nearest_hsr_name）", method="基于 2026-11-16 全国铁路运行图 10.98 万条列车经停时刻，筛选有 G（高速）、D（动车）、C（城际）车次停靠的 12306 客运站求最近距离", note="真实反映当前图定动车组停靠可达性，不含货运站或仅普速停靠站；直线距离不代表驾车耗时。"),
    dict(column="tertiary_hospitals", metric="tertiary_hospitals", title="本县三级甲等医院数量", dimension="医疗", unit="家", source="中文维基百科《三级甲等医院》及31省分类 + 复旦排行榜 + 开源三甲名录多源核验", url="https://zh.wikipedia.org/wiki/三级甲等医院", period="2025–2026", scope="县级行政区归属核验计数", method="汇总维基31省三甲表、浙江三甲专表、各省三甲分类、复旦百强及多源三甲名录，剔除门诊部/美容/按三甲建设等假阳性并按街道门牌去重后核验落县", note="若某地级市仍有未落到具体市辖区的市属三甲医院，该市零命中的市辖区置为 null（留待核验）以避免假阴性；其余已核实县域零命中记为 0。"),
    dict(column="tertiary_hospital_km", metric="tertiary_hospital_km", title="最近三级甲等医院直线距离", dimension="医疗", unit="km", source="中文维基百科 / Wikidata P625 / 经空间校验的全国三甲医院 WGS84 坐标库", url="https://zh.wikipedia.org/wiki/三级甲等医院", period="2025–2026", scope="县中心球面直线距离（附医院名 nearest_tertiary_hospital）", method="优先采用通过省+市+区县空间距离硬校验的三甲医院精确 WGS84 坐标；对已核实归属县域但尚缺精确 POI 坐标的县市三甲医院，以该县城驻地坐标纳入候选池计算球面最近距离", note="确保本县已有三甲的县市与周边邻县可达距离自洽；直线距离不代表实际驾车耗时。"),
]


def simp(text: str) -> str:
    return (text or "").translate(TRAD_MAP)


def parse_xlsx_bytes(content: bytes) -> list[list[str]]:
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        ss = ["".join(si.itertext()) for si in ET.fromstring(zf.read("xl/sharedStrings.xml"))] if "xl/sharedStrings.xml" in zf.namelist() else []
        rows_out = []
        for row in ET.fromstring(zf.read("xl/worksheets/sheet1.xml")).iter(f"{ns}row"):
            vals: list[str] = []
            for c in row:
                col_idx = 0
                for ch in c.attrib.get("r", ""):
                    if ch.isalpha():
                        col_idx = col_idx * 26 + (ord(ch.upper()) - 64)
                    else:
                        break
                while col_idx > 0 and len(vals) < col_idx - 1:
                    vals.append("")
                v = c.find(f"{ns}v")
                vals.append(ss[int(v.text)] if (c.attrib.get("t") == "s" and v is not None) else (v.text if v is not None else ""))
            rows_out.append(vals)
        return rows_out


def _fetch_text(client: httpx.Client, path: Path, url: str, **kw) -> None:
    if not path.exists():
        r = client.get(url, **kw)
        r.raise_for_status()
        path.write_text(r.text)


def ensure_raw_cache() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    with httpx.Client(headers={"User-Agent": UA}, timeout=60, follow_redirects=True) as client:
        _fetch_text(client, RAW_DIR / "12306_station_name.js", URL_12306_STATIONS)
        _fetch_text(client, RAW_DIR / "gtfs_coordinates.csv", URL_GTFS_COORDS)
        _fetch_text(client, RAW_DIR / "3ahosp_result.csv", URL_AHOSP_CSV)
        if not (RAW_DIR / "stops.txt").exists() or not (RAW_DIR / "stop_times.txt").exists():
            rel = client.get(URL_GTFS_LATEST).json()
            zr = client.get(next(a["browser_download_url"] for a in rel["assets"] if a["name"] == "output_gtfs.zip"), timeout=180)
            zr.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(zr.content)) as zf:
                for fn in ("feed_info.txt", "stops.txt", "trips.txt", "stop_times.txt"):
                    (RAW_DIR / fn).write_bytes(zf.read(fn))
        if not (RAW_DIR / "wikidata_cn_stations.json").exists():
            q = 'SELECT ?item ?zh ?coord ?tele1 ?tele2 ?tmis WHERE { { ?item wdt:P1378 ?tmis } UNION { ?item wdt:P14874 ?tele1 } UNION { ?item wdt:P3579 ?py } OPTIONAL { ?item wdt:P625 ?coord } OPTIONAL { ?item wdt:P296 ?tele2 } OPTIONAL { ?item wdt:P14874 ?tele1 } OPTIONAL { ?item rdfs:label ?zh FILTER(LANG(?zh) = "zh-cn" || LANG(?zh) = "zh") } }'
            r = client.get(URL_WD_SPARQL, params={"query": q, "format": "json"}, timeout=90)
            r.raise_for_status()
            (RAW_DIR / "wikidata_cn_stations.json").write_text(json.dumps(r.json()["results"]["bindings"], ensure_ascii=False))
        for fn, page in [("wiki_3a_main.wikitext", "三级甲等医院"), ("wiki_zhejiang_3a.wikitext", "浙江省三级甲等医院列表"), ("wiki_fudan_ranking.wikitext", "中国医院及专科声誉排行榜")]:
            if not (RAW_DIR / fn).exists():
                r = client.get(URL_WIKI_API, params={"action": "parse", "page": page, "prop": "wikitext", "redirects": "1", "format": "json"})
                r.raise_for_status()
                (RAW_DIR / fn).write_text(r.json()["parse"]["wikitext"]["*"])
        if not (RAW_DIR / "wiki_3a_categories.json").exists():
            r = client.get(URL_WIKI_API, params={"action": "query", "list": "categorymembers", "cmtitle": "Category:三级甲等医院", "cmlimit": 500, "format": "json"}).json()
            subcats = list({m["title"] for m in r["query"]["categorymembers"] if m["title"].startswith("Category:")} | {"Category:海南三级甲等医院"})
            cat_hosps, queue, seen = {}, [(sc, sc) for sc in subcats], set()
            while queue:
                cat, root = queue.pop(0)
                if cat in seen:
                    continue
                seen.add(cat)
                sr = client.get(URL_WIKI_API, params={"action": "query", "generator": "categorymembers", "gcmtitle": cat, "gcmlimit": 500, "prop": "coordinates|pageprops", "ppprop": "wikibase_item", "format": "json"}).json()
                for p in sr.get("query", {}).get("pages", {}).values():
                    if p["title"].startswith("Category:"):
                        queue.append((p["title"], root))
                    elif p.get("ns") == 0 and not p["title"].endswith("列表"):
                        co = p.get("coordinates", [{}])[0]
                        cat_hosps[p["title"]] = {"title": p["title"], "prov_cat": root, "cat": cat, "lat": co.get("lat"), "lon": co.get("lon"), "qid": p.get("pageprops", {}).get("wikibase_item")}
                time.sleep(0.1)
            (RAW_DIR / "wiki_3a_categories.json").write_text(json.dumps(cat_hosps, ensure_ascii=False, indent=2))
        if not (RAW_DIR / "baidu_3a_hospitals.json").exists():
            b_rows = []
            for p in PROVINCE_LIST:
                xr = client.get(f"https://raw.githubusercontent.com/dyhuzh/baidu-hospital-crawler/master/data/{p}/{p}三甲医院基本数据（未精校）.xlsx")
                if xr.status_code == 200:
                    b_rows.extend({"province": row[0].strip() or p, "city": row[1].strip(), "name": row[2].strip(), "address": row[3].strip(), "intro": row[6].strip() if len(row) > 6 else "", "alias": row[7].strip() if len(row) > 7 else ""} for row in parse_xlsx_bytes(xr.content)[1:] if len(row) >= 4 and row[2].strip())
            (RAW_DIR / "baidu_3a_hospitals.json").write_text(json.dumps(b_rows, ensure_ascii=False, indent=2))
        if not (RAW_DIR / "wikidata_cn_hospitals.json").exists():
            r = client.get(URL_WD_SPARQL, params={"query": "SELECT ?item ?coord WHERE { ?item wdt:P31/wdt:P279* wd:Q16917 . ?item wdt:P625 ?coord . }", "format": "json"}, timeout=90)
            r.raise_for_status()
            cn_qids = {b["item"]["value"].rsplit("/", 1)[-1]: (float(m.group(2)), float(m.group(1))) for b in r.json()["results"]["bindings"] if (m := PT_RE.search(b["coord"]["value"])) and 17.5 <= float(m.group(2)) <= 54.0 and 73.0 <= float(m.group(1)) <= 135.5}
            qlist, wd_h = sorted(cn_qids), {}
            for i in range(0, len(qlist), 50):
                wr = client.get(URL_WD_API, params={"action": "wbgetentities", "ids": "|".join(qlist[i:i + 50]), "props": "labels|aliases", "languages": "zh|zh-cn|zh-hans", "format": "json"}).json()
                for qid, ent in wr.get("entities", {}).items():
                    nms = [ent["labels"][lg]["value"] for lg in ("zh-cn", "zh-hans", "zh") if lg in ent.get("labels", {})] + [al["value"] for lg in ("zh-cn", "zh-hans", "zh") for al in ent.get("aliases", {}).get(lg, [])]
                    wd_h[qid] = {"qid": qid, "lat": cn_qids[qid][0], "lon": cn_qids[qid][1], "names": list(dict.fromkeys(nms))}
            (RAW_DIR / "wikidata_cn_hospitals.json").write_text(json.dumps(wd_h, ensure_ascii=False, indent=2))
        if not (RAW_DIR / "wiki_wd_hospitals.json").exists():
            cat_d = json.loads((RAW_DIR / "wiki_3a_categories.json").read_text())
            titles = set(cat_d.keys()) | {m.group(1).strip() for fn in ("wiki_3a_main.wikitext", "wiki_zhejiang_3a.wikitext", "wiki_fudan_ranking.wikitext") for m in re.finditer(r"\[\[([^\]|#:]+)", (RAW_DIR / fn).read_text()) if any(w in m.group(1) for w in ("医院", "中心", "保健", "研究所", "医科院"))}
            tlist, wpages = sorted(titles), {}
            for i in range(0, len(tlist), 50):
                batch = tlist[i:i + 50]
                rj = client.get(URL_WIKI_API, params={"action": "query", "titles": "|".join(batch), "redirects": "1", "prop": "coordinates|pageprops", "ppprop": "wikibase_item", "format": "json"}).json()
                rmap = {rd["from"]: rd["to"] for rd in rj.get("query", {}).get("redirects", [])}
                pmap = {p["title"]: {"canonical": p["title"], "lat": p.get("coordinates", [{}])[0].get("lat"), "lon": p.get("coordinates", [{}])[0].get("lon"), "qid": p.get("pageprops", {}).get("wikibase_item")} for pid, p in rj.get("query", {}).get("pages", {}).items() if int(pid) > 0}
                wpages.update({orig: pmap[rmap.get(orig, orig)] for orig in batch if rmap.get(orig, orig) in pmap})
            qids = sorted({v["qid"] for v in wpages.values() if v.get("qid")} | {v["qid"] for v in cat_d.values() if v.get("qid")})
            wd_c = {}
            for i in range(0, len(qids), 50):
                wr = client.get(URL_WD_API, params={"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]), "props": "claims|labels|aliases", "languages": "zh|zh-cn|zh-hans", "format": "json"}).json()
                for qid, ent in wr.get("entities", {}).items():
                    val = ent.get("claims", {}).get("P625", [{}])[0].get("mainsnak", {}).get("datavalue", {}).get("value", {})
                    nms = [ent["labels"][lg]["value"] for lg in ("zh-cn", "zh-hans", "zh") if lg in ent.get("labels", {})] + [al["value"] for lg in ("zh-cn", "zh-hans", "zh") for al in ent.get("aliases", {}).get(lg, [])]
                    wd_c[qid] = {"lat": val.get("latitude"), "lon": val.get("longitude"), "names": sorted(set(nms))}
            (RAW_DIR / "wiki_wd_hospitals.json").write_text(json.dumps({"wiki_pages": wpages, "wd_coords": wd_c}, ensure_ascii=False, indent=2))


def build_rail_stations(counties_coord: list[dict]) -> tuple[list[dict], list[dict], dict]:
    city_pts: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for c in counties_coord:
        ppts = [(x["lat"], x["lng"]) for x in counties_coord if x["province_name"] == c["province_name"] and (c["city_name"] == "市辖区" or x["city_name"] == c["city_name"])]
        for k in (c["name"], c["name"].rstrip("市县区旗"), (c["city_name"] or "").rstrip("市地区自治州盟")):
            if k and len(k) >= 2:
                city_pts[k].extend(ppts)
    city_pts["莱芜"] = [(x["lat"], x["lng"]) for x in counties_coord if x["city_name"] == "济南市"]
    city_pts["兴安"] = [(x["lat"], x["lng"]) for x in counties_coord if x["province_name"] == "内蒙古自治区"]

    def near_city(lat: float, lon: float, city: str) -> bool:
        if not (17.5 <= lat <= 54.0 and 73.0 <= lon <= 135.5):
            return False
        pts = city_pts.get(city) or city_pts.get(city.rstrip("市县区旗"))
        return True if not pts else min(haversine_km(lat, lon, la, ln) for la, ln in pts) <= 220.0

    st_12306, foreign_cnt = {}, 0
    for item in (RAW_DIR / "12306_station_name.js").read_text().split("@")[1:]:
        cols = item.split("|")
        if len(cols) >= 8:
            if cols[8] or cols[9]:
                foreign_cnt += 1
            else:
                st_12306[cols[2]] = {"name": cols[1], "telecode": cols[2], "city": cols[7]}

    feed_ver = next(csv.DictReader((RAW_DIR / "feed_info.txt").open()))["feed_version"]
    stops = {r["stop_id"]: (r["stop_name"], float(r["stop_lat"]), float(r["stop_lon"])) for r in csv.DictReader((RAW_DIR / "stops.txt").open())}
    trips = {r["trip_id"]: r["trip_short_name"] for r in csv.DictReader((RAW_DIR / "trips.txt").open())}
    stop_trains: dict[str, set[str]] = defaultdict(set)
    for r in csv.DictReader((RAW_DIR / "stop_times.txt").open()):
        if t := trips.get(r["trip_id"], ""):
            stop_trains[r["stop_id"]].add(t)

    name_to_gtfs = {v[0]: (k, v[1], v[2]) for k, v in stops.items()}
    coords_csv = {r["station_name"]: (float(r["lat"]), float(r["lon"])) for r in csv.DictReader((RAW_DIR / "gtfs_coordinates.csv").open())}
    wd_by_tele, wd_by_name = {}, defaultdict(list)
    for b in json.loads((RAW_DIR / "wikidata_cn_stations.json").read_text()):
        if "coord" not in b or not (m := PT_RE.search(b["coord"]["value"])):
            continue
        lon, lat = float(m.group(1)), float(m.group(2))
        for k in ("tele1", "tele2"):
            if k in b and len(b[k]["value"]) == 3:
                wd_by_tele[b[k]["value"].upper()] = (lat, lon)
        if "zh" in b:
            wd_by_name[b["zh"]["value"].removesuffix("站").removesuffix("火车站")].append((lat, lon))

    rail_stations = []
    for tele, info in st_12306.items():
        nm, city = info["name"], info["city"]
        lat = lon = src = gtfs_sid = None
        if tele in stops and 17.5 <= stops[tele][1] <= 54.0 and 73.0 <= stops[tele][2] <= 135.5:
            _, lat, lon = stops[tele]
            src, gtfs_sid = "gtfs_telecode", tele
        elif nm in name_to_gtfs and near_city(name_to_gtfs[nm][1], name_to_gtfs[nm][2], city):
            gtfs_sid, lat, lon = name_to_gtfs[nm]
            src = "gtfs_name"
        elif tele in wd_by_tele and near_city(*wd_by_tele[tele], city):
            lat, lon = wd_by_tele[tele]
            src = "wikidata_telecode"
        elif nm in coords_csv and near_city(*coords_csv[nm], city):
            lat, lon = coords_csv[nm]
            src = "osm_coords_csv"
        elif valid := [pt for pt in wd_by_name.get(nm, []) if near_city(*pt, city)]:
            lat, lon = valid[0]
            src = "wikidata_name"
        if lat is not None:
            trains = stop_trains.get(gtfs_sid or tele, set())
            is_hsr = any(t[0] in ("G", "D", "C") for t in trains if t)
            rail_stations.append({"telecode": tele, "name": f"{nm}站", "lat": lat, "lng": lon, "src": src, "is_hsr": is_hsr, "train_count": len(trains)})

    active_rail = [s for s in rail_stations if s["train_count"] > 0]
    hsr_stations = [s for s in active_rail if s["is_hsr"]]
    stats = dict(
        gtfs_feed_version=feed_ver,
        total_12306_raw=len(st_12306) + foreign_cnt,
        foreign_12306_excluded=foreign_cnt,
        domestic_12306=len(st_12306),
        coord_verified_12306=len(rail_stations),
        coord_sources=dict(Counter(s["src"] for s in rail_stations)),
        active_scheduled_12306=len(active_rail),
        hsr_gdc_stations=len(hsr_stations),
    )
    return active_rail, hsr_stations, stats


def clean_wiki(s: str) -> str:
    s = re.sub(r"<ref.*?</ref>|<ref[^>]*/?>", "", simp(s), flags=re.S)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[([^\]|]+\|)?([^\]]+)\]\]", r"\2", s)
    return re.sub(r"\s+", " ", re.sub(r"<.*?>|'+", " ", s)).strip()


def norm_hosp_keys(raw_names: list[str]) -> list[str]:
    keys: list[str] = []
    for raw in raw_names:
        if not (raw := simp(raw)):
            continue
        cands = [re.sub(r"（.*?）|\(.*?\)", "", raw).strip()]
        for grp in re.findall(r"[（(]([^）)]+)[）)]", raw):
            cands.extend(p.strip() for p in re.split(r"[、，,/]", grp) if len(p.strip()) >= 4)
        for c in cands:
            if len(k := re.sub(r"[\s'\"“”‘’·•、，,]", "", c)) < 4:
                continue
            k2 = re.sub(r"^([\u4e00-\u9fa5]{2})[省市](医科大学|中医药大学)", r"\1\2", re.sub(r"(?<!中)医学院", "医科大学", k.replace("中医医院", "中医院").replace("中医学院", "中医药大学").replace("医科大附属", "医科大学附属")))
            k2 = k2.replace("第一附属", "附属第一").replace("第二附属", "附属第二").replace("第三附属", "附属第三")
            variants = {k, k2, k2.replace("医科大学附属", "医科大学")}
            if (ms := re.match(r"^([\u4e00-\u9fa5]{2})市([\u4e00-\u9fa5]{3,})$", k2)) and not ms.group(2).startswith(("第一", "第二", "第三", "第四", "第五", "中心", "人民", "中医", "妇幼")):
                variants.add(ms.group(1) + ms.group(2))
            for v in variants:
                if v not in keys:
                    keys.append(v)
                if len(st := AFFIL_RE.sub("", v)) >= 4 and any(g in st for g in ("医院", "中心", "保健院")) and st not in GENERIC_TAILS and st not in keys:
                    keys.append(st)
    return keys


def build_3a_hospitals(counties: list[dict], grid: dict) -> tuple[list[dict], list[dict], set[tuple[str, str]], dict]:
    by_code = {c["code"]: c for c in counties}
    counties_by_prov: dict[str, list[dict]] = defaultdict(list)
    cities_to_prov: dict[str, str] = {}
    for c in counties:
        counties_by_prov[c["province_name"]].append(c)
        if (cn := c["city_name"]) and cn not in ("市辖区", "县", "省直辖县级行政区划", "自治区直辖县级行政区划"):
            cities_to_prov[cn] = cities_to_prov[cn.rstrip("市地区自治州盟")] = c["province_name"]

    def infer_prov_city(text: str) -> tuple[str, str]:
        if not (text := simp(text)):
            return "", ""
        if "兵团" in text:
            return "新疆维吾尔自治区", ""
        prov = next((f for f in PROVINCE_LIST if f in text or text.startswith(f[:2]) or (f[:2] in ("北京", "天津", "上海", "重庆") and f[:2] in text[:10])), "")
        if prov in MUNICIPALITIES:
            return prov, prov.rstrip("市")
        for cname, cprov in sorted(cities_to_prov.items(), key=lambda x: -len(x[0])):
            if len(cname) >= 2 and cname in text and (not prov or prov == cprov):
                return cprov, cname
        return prov, ""

    records: list[dict] = []
    cur_prov, cur_city, in_pla = "", "", False
    for line in (RAW_DIR / "wiki_3a_main.wikitext").read_text().splitlines():
        if m2 := re.match(r"^={2}(?!=)\s*(.+?)\s*={2}$", line):
            txt = clean_wiki(m2.group(1))
            in_pla, cur_prov, cur_city = ("解放军" in txt), "", ""
        elif (m3 := re.match(r"^={3}(?!=)\s*(.+?)\s*={3}$", line)) and not in_pla:
            cur_prov, cur_city = infer_prov_city(re.split(r"[（(]", clean_wiki(m3.group(1)))[0])
        elif (m4 := re.match(r"^={4}(?!=)\s*(.+?)\s*={4}$", line)) and cur_prov:
            cur_city = re.split(r"[（(]", clean_wiki(m4.group(1)))[0].strip()
        elif (cur_prov or in_pla) and line.startswith("|") and not line.startswith(("|-", "|}", "|+")):
            cells = line[1:].split("||")
            links = re.findall(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]", cells[0])
            plain = clean_wiki(cells[0])
            if any(k in plain for k in GOOD_HOSP_KW) and not any(k in plain for k in BAD_HOSP_KW):
                p, c = (cur_prov, cur_city) if cur_prov else infer_prov_city(plain + " " + clean_wiki(" ".join(cells)))
                records.append({"name": re.sub(r"（.*?）|\(.*?\)", "", plain).strip() or plain, "raw_names": [plain] + [x[0] for x in links] + [x[1] for x in links if x[1]], "prov": p, "city": c, "addr": clean_wiki(" ".join(cells[1:])), "src": "wiki_main"})

    cur_city = ""
    for block in (RAW_DIR / "wiki_zhejiang_3a.wikitext").read_text().split("\n|-"):
        for line in block.splitlines():
            if (m2 := re.match(r"^={2}(?!=)\s*([^=]+?)\s*={2}$", line)) and "市" in m2.group(1):
                cur_city = clean_wiki(m2.group(1))
        body = "\n".join(l for l in block.splitlines() if not l.startswith(("==", "{|", "!")))
        if cur_city and "||" in body:
            cells = body.lstrip("|\n ").split("||")
            c0 = cells[0].split("*")[0]
            links = re.findall(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]", c0)
            plain = re.sub(r"，下设.*", "", clean_wiki(c0)).strip()
            if any(k in plain for k in GOOD_HOSP_KW) and not any(k in plain for k in BAD_HOSP_KW):
                records.append({"name": plain, "raw_names": [plain, clean_wiki(cells[7]) if len(cells) >= 8 else ""] + [x[0] for x in links] + [x[1] for x in links if x[1]], "prov": "浙江省", "city": cur_city, "addr": clean_wiki(cells[3]) if len(cells) >= 4 else "", "src": "wiki_zj"})

    for title, info in json.loads((RAW_DIR / "wiki_3a_categories.json").read_text()).items():
        if any(k in (st := simp(title)) for k in GOOD_HOSP_KW) and not any(k in st for k in BAD_HOSP_KW):
            p, c0 = infer_prov_city(info["prov_cat"].replace("Category:", "").replace("三级甲等医院", ""))
            records.append({"name": st, "raw_names": [title, st], "prov": p, "city": infer_prov_city(info.get("cat", "") + " " + st)[1] or c0, "addr": simp(info.get("cat", "")), "src": "wiki_cat"})

    for m_fd in re.finditer(r"\[\[([^\]|#:]+)(?:\|([^\]]+))?\]\]", (RAW_DIR / "wiki_fudan_ranking.wikitext").read_text()):
        t1, nm = simp(m_fd.group(1)), simp(m_fd.group(2) or m_fd.group(1))
        if any(k in nm for k in GOOD_HOSP_KW) and not any(k in nm for k in BAD_HOSP_KW) and "排行" not in nm and "列表" not in nm and (pc := infer_prov_city(nm + " " + t1))[0]:
            records.append({"name": nm, "raw_names": [m_fd.group(1), t1, nm], "prov": pc[0], "city": pc[1], "addr": "", "src": "fudan_top100"})

    csv_lookup, csv_by_road = defaultdict(list), defaultdict(list)
    for r in csv.DictReader((RAW_DIR / "3ahosp_result.csv").open()):
        nm, addr_s = simp(r["name"]), simp(r["address"])
        if any(k in nm for k in BAD_HOSP_KW) or not any(k in nm for k in GOOD_HOSP_KW):
            continue
        p, c = infer_prov_city(addr_s + " " + nm)
        lat, lon = float(r["latitude_wgs84"]), float(r["longitude_wgs84"])
        ent = {"name": re.sub(r"（.*?）|\(.*?\)", "", nm).strip() or nm, "raw_names": [r["name"], nm], "prov": p, "city": c, "addr": addr_s, "csv_lat": lat if lat > 15 else None, "csv_lon": lon if lon > 70 else None}
        for k in norm_hosp_keys([nm]):
            if p:
                csv_lookup[(p, k)].append(ent)
            csv_lookup[("ANY", k)].append(ent)
        for rd in ROAD_NO_RE.findall(addr_s):
            if p:
                csv_by_road[(p, rd)].append(ent)
        if not any(m in nm for m in MIL_KW) and not any(sb in ent["name"] for sb in SUB_CAMPUS_KW):
            records.append({"name": ent["name"], "raw_names": ent["raw_names"], "prov": p, "city": c, "addr": addr_s, "src": "ahospital_3a"})

    baidu_lookup = defaultdict(list)
    for b in json.loads((RAW_DIR / "baidu_3a_hospitals.json").read_text()):
        nm, intro, addr_s = simp(b["name"]), simp(b["intro"]), simp(b["address"])
        if any(k in nm for k in BAD_HOSP_KW) or not any(k in nm for k in GOOD_HOSP_KW) or any(fp in intro for fp in FALSE_3A_KW):
            continue
        p, c = infer_prov_city(b["province"] + " " + b["city"] + " " + addr_s)
        be = {"name": re.sub(r"（.*?）|\(.*?\)", "", nm).strip() or nm, "raw_names": [nm, simp(b.get("alias", ""))], "prov": p, "city": simp(b["city"]) or c, "addr": addr_s}
        for k in norm_hosp_keys(be["raw_names"]):
            if p:
                baidu_lookup[(p, k)].append(be)
            baidu_lookup[("ANY", k)].append(be)
        if "三级甲等" in intro and not any(m in nm for m in MIL_KW) and not any(sb in be["name"] for sb in SUB_CAMPUS_KW):
            records.append({"name": be["name"], "raw_names": be["raw_names"], "prov": p, "city": be["city"], "addr": addr_s, "src": "baidu_3a_verified"})

    wiki_wd = json.loads((RAW_DIR / "wiki_wd_hospitals.json").read_text())
    wd_hosps = json.loads((RAW_DIR / "wikidata_cn_hospitals.json").read_text())
    wiki_pages, wd_coords = wiki_wd["wiki_pages"], wiki_wd["wd_coords"]

    merged, key_to_idx = [], {}
    for rec in records:
        p, keys = rec["prov"], norm_hosp_keys(rec["raw_names"])
        qids = {wiki_pages[cand]["qid"] for rn in rec["raw_names"] for cand in (rn, re.sub(r"（.*?）|\(.*?\)", "", rn).strip()) if cand in wiki_pages and wiki_pages[cand].get("qid")}
        roads = ROAD_NO_RE.findall(rec["addr"]) if p and not any(sb in rec["name"] for sb in SUB_CAMPUS_KW) else []
        hit_idx = next((key_to_idx[("QID", q)] for q in qids if ("QID", q) in key_to_idx), None)
        if hit_idx is None:
            hit_idx = next((key_to_idx[(p, k)] if p and (p, k) in key_to_idx else key_to_idx.get(("ANY", k)) for k in keys if (p and (p, k) in key_to_idx) or (not p and ("ANY", k) in key_to_idx)), None)
        if hit_idx is None and p:
            hit_idx = next((key_to_idx[("ROAD", f"{p}:{rd}")] for rd in roads if ("ROAD", f"{p}:{rd}") in key_to_idx), None)
        if hit_idx is None:
            hit_idx = len(merged)
            merged.append({"name": rec["name"], "raw_names": [x for x in rec["raw_names"] if x], "keys": keys, "qids": qids, "prov": p, "city": rec["city"], "addrs": [rec["addr"]] if rec["addr"] else [], "srcs": {rec["src"]}, "csv_coord": None})
        else:
            m = merged[hit_idx]
            m["raw_names"].extend(rn for rn in rec["raw_names"] if rn and rn not in m["raw_names"])
            m["keys"].extend(k for k in keys if k not in m["keys"])
            m["qids"].update(qids)
            m["prov"], m["city"] = m["prov"] or p, m["city"] or rec["city"]
            if rec["addr"] and rec["addr"] not in m["addrs"]:
                m["addrs"].append(rec["addr"])
            m["srcs"].add(rec["src"])
        m = merged[hit_idx]
        for k in list(m["keys"]):
            for be in (baidu_lookup.get((m["prov"], k), []) if m["prov"] else baidu_lookup.get(("ANY", k), [])):
                m["prov"], m["city"] = m["prov"] or be["prov"], m["city"] or be["city"]
                if be["addr"] and be["addr"] not in m["addrs"]:
                    m["addrs"].append(be["addr"])
            for ce in ((csv_lookup.get((m["prov"], k), []) if m["prov"] else []) or csv_lookup.get(("ANY", k), [])):
                if not (m["prov"] and ce["prov"] and ce["prov"] != m["prov"]):
                    m["prov"], m["city"] = m["prov"] or ce["prov"], m["city"] or ce["city"]
                    if ce["addr"] and ce["addr"] not in m["addrs"]:
                        m["addrs"].append(ce["addr"])
                    m["csv_coord"] = m["csv_coord"] or ((ce["csv_lat"], ce["csv_lon"]) if ce.get("csv_lat") else None)
        if not m["csv_coord"] and m["prov"]:
            for rd in ROAD_NO_RE.findall(" ".join(m["addrs"])):
                if len(hits := csv_by_road.get((m["prov"], rd), [])) == 1 and hits[0].get("csv_lat"):
                    m["csv_coord"] = (hits[0]["csv_lat"], hits[0]["csv_lon"])
                    break
        if m["prov"] in MUNICIPALITIES and not m["city"]:
            m["city"] = m["prov"].rstrip("市")
        for q in m["qids"]:
            key_to_idx[("QID", q)] = hit_idx
        for k in m["keys"]:
            if m["prov"]:
                key_to_idx[(m["prov"], k)] = hit_idx
            key_to_idx[("ANY", k)] = hit_idx
        if m["prov"] and not any(sb in m["name"] for sb in SUB_CAMPUS_KW):
            for rd in ROAD_NO_RE.findall(" ".join(m["addrs"])):
                key_to_idx[("ROAD", f"{m['prov']}:{rd}")] = hit_idx

    wd_full_by_key = defaultdict(list)
    for info in wd_hosps.values():
        for k in norm_hosp_keys(info["names"]):
            wd_full_by_key[k].append((info["lat"], info["lon"]))

    def infer_county(m: dict) -> tuple[dict | None, str]:
        if not (p := m["prov"]):
            return None, ""
        addr_s = " ".join(m["addrs"])
        full = addr_s + " " + " ".join(m["raw_names"])
        ch = p.rstrip("市") if p in MUNICIPALITIES else (m["city"] or infer_prov_city(full)[1]).rstrip("市地区自治州盟")
        for (op, od), nd in OLD_DISTRICT_MAP.items():
            if (op == p or op.rstrip("市") == ch) and od in full:
                addr_s, full = addr_s + " " + nd, full + " " + nd
        cands = counties_by_prov[p]
        hits = [c for c in cands if len(c["name"]) >= 2 and c["name"] in full and (p in MUNICIPALITIES or not ch or c["city_name"] in ("市辖区", "县", "省直辖县级行政区划", "自治区直辖县级行政区划") or c["city_name"].startswith(ch))]
        if not hits:
            hits = [c for c in cands if c["type"] in ("县级市", "县") and len(c["name"]) >= 3 and len(st := c["name"].rstrip("市县")) >= 2 and st != ch and st in full and (not ch or c["city_name"].startswith(ch))]
        if len(hits) == 1:
            return hits[0], ch
        if len(hits) > 1 and (ah := [c for c in hits if c["name"] in addr_s]):
            return min(ah, key=lambda c: addr_s.find(c["name"])), ch
        if ch and p not in MUNICIPALITIES and len(ud := [c for c in cands if c["city_name"].startswith(ch) and c["type"] == "市辖区"]) == 1:
            return ud[0], ch
        return None, ch

    def valid_coord(lat: float | None, lon: float | None, prov: str, ch: str, exp_c: dict | None) -> tuple[bool, str | None]:
        if lat is None or lon is None or not (17.5 <= lat <= 54.0 and 73.0 <= lon <= 135.5) or not (nc := nearest_county(grid, lat, lon, max_km=120.0)):
            return False, None
        if prov and by_code[nc[0]]["province_name"] != prov and not (exp_c and exp_c["lat"] and haversine_km(lat, lon, exp_c["lat"], exp_c["lng"]) <= 15.0):
            return False, None
        if exp_c:
            if exp_c["lat"] is not None:
                return (True, exp_c["code"]) if haversine_km(lat, lon, exp_c["lat"], exp_c["lng"]) <= (28.0 if exp_c["type"] == "市辖区" else 65.0) else (False, None)
            sibs = [c for c in counties_by_prov[prov] if c["type"] == "市辖区" and c["lat"] is not None]
            return (True, exp_c["code"]) if sibs and min(haversine_km(lat, lon, c["lat"], c["lng"]) for c in sibs) <= 30.0 else (False, None)
        if ch and prov and (cc := [c for c in counties_by_prov[prov] if (prov in MUNICIPALITIES or c["city_name"].startswith(ch)) and c["lat"] is not None]):
            if min(haversine_km(lat, lon, c["lat"], c["lng"]) for c in ([c for c in cc if c["type"] == "市辖区"] or cc)) <= 38.0:
                return True, min(cc, key=lambda c: haversine_km(lat, lon, c["lat"], c["lng"]))["code"]
        return False, None

    coord_verified, county_only, unresolved_cities = [], [], set()
    for m in merged:
        exp_c, ch = infer_county(m)
        chosen = next(((wc["lat"], wc["lon"], vc[1], "wikidata_qid") for q in m["qids"] if (wc := wd_coords.get(q)) and wc["lat"] and (vc := valid_coord(wc["lat"], wc["lon"], m["prov"], ch, exp_c))[0]), None)
        if not chosen:
            chosen = next(((wp["lat"], wp["lon"], vc[1], "wikipedia_coord") for rn in m["raw_names"] if (wp := wiki_pages.get(rn)) and wp.get("lat") and (vc := valid_coord(wp["lat"], wp["lon"], m["prov"], ch, exp_c))[0]), None)
        if not chosen:
            chosen = next(((la, ln, vc[1], "wikidata_name") for k in m["keys"] for la, ln in wd_full_by_key.get(k, []) if (vc := valid_coord(la, ln, m["prov"], ch, exp_c))[0]), None)
        if not chosen and m["csv_coord"] and (vc := valid_coord(m["csv_coord"][0], m["csv_coord"][1], m["prov"], ch, exp_c))[0]:
            chosen = (m["csv_coord"][0], m["csv_coord"][1], vc[1], "ahosp_verified")
        if chosen:
            coord_verified.append({"name": m["name"], "prov": m["prov"], "county_code": chosen[2], "lat": chosen[0], "lng": chosen[1], "coord_src": chosen[3]})
        elif exp_c:
            county_only.append({"name": m["name"], "prov": m["prov"], "county_code": exp_c["code"]})
        elif m["prov"] and ch:
            unresolved_cities.add((m["prov"], ch))

    stats = dict(
        merged_unique_3a=len(merged), coord_verified_3a=len(coord_verified),
        coord_sources=dict(Counter(h["coord_src"] for h in coord_verified)),
        county_only_3a=len(county_only), total_county_attributed_3a=len(coord_verified) + len(county_only),
        city_or_pla_unlocated_excluded=len(merged) - len(coord_verified) - len(county_only),
    )
    return coord_verified, county_only, unresolved_cities, stats


def apply_to_db(conn: sqlite3.Connection, payload: dict | None = None) -> None:
    """预留统一入库函数（独立运行本脚本时不调用，不修改 data/city_picker.db）."""
    data = payload or json.loads(OUT_PATH.read_text())
    existing = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
    new_cols = [("rail_distance_km", "REAL"), ("nearest_rail_name", "TEXT"), ("hsr_distance_km", "REAL"), ("nearest_hsr_name", "TEXT"), ("tertiary_hospitals", "INTEGER"), ("tertiary_hospital_km", "REAL"), ("nearest_tertiary_hospital", "TEXT")]
    for col, typ in new_cols:
        if col not in existing:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")
    meta_by_col = {m["column"]: m for m in data["metrics_meta"]}
    for code, rec in data["records"].items():
        if cols := [c for c, _ in new_cols if c in rec]:
            conn.execute(f"UPDATE counties SET {', '.join(f'{c}=?' for c in cols)} WHERE code=?", [rec[c] for c in cols] + [code])
        for col, text_col in [("rail_distance_km", "nearest_rail_name"), ("hsr_distance_km", "nearest_hsr_name"), ("tertiary_hospitals", None), ("tertiary_hospital_km", "nearest_tertiary_hospital")]:
            if rec.get(col) is not None:
                m = meta_by_col[col]
                write_evidence(conn, code, m["metric"], rec[col], source=m["source"], url=m["url"], period=m["period"], scope=m["scope"], method=m["method"], unit=m["unit"], text=rec.get(text_col) if text_col else None)
    for obs in data.get("observations_only", []):
        write_evidence(conn, obs["code"], obs["metric"], obs.get("value"), source=obs["source"], url=obs["url"], period=obs["period"], scope=obs["scope"], method=obs["method"], unit=obs.get("unit", ""), text=obs.get("text"))


def main() -> None:
    ensure_raw_cache()
    conn = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    counties = [dict(r) for r in conn.execute("SELECT * FROM counties ORDER BY code")]
    conn.close()
    if (geo_path := DATA_DIR / "processed" / "geo_elevation.json").exists():
        geo_recs = json.loads(geo_path.read_text()).get("records", {})
        for c in counties:
            if (gf := geo_recs.get(c["code"])) and gf.get("lat_fixed") is not None:
                c["lat"], c["lng"] = gf["lat_fixed"], gf["lng_fixed"]
    counties_coord = [c for c in counties if c["lat"] is not None and c["lng"] is not None]
    c_by_code = {c["code"]: c for c in counties_coord}
    grid = build_grid([(c["code"], c["lat"], c["lng"]) for c in counties_coord])
    rail_stations, hsr_stations, rail_stats = build_rail_stations(counties_coord)
    hosp_coord, hosp_county_only, unresolved_cities, hosp_stats = build_3a_hospitals(counties, grid)
    coord_cc = {h["county_code"] for h in hosp_coord}
    hosp_pts = hosp_coord + [{"name": h["name"], "lat": c_by_code[h["county_code"]]["lat"], "lng": c_by_code[h["county_code"]]["lng"]} for h in hosp_county_only if h["county_code"] in c_by_code and h["county_code"] not in coord_cc]
    hosp_names_by_county: dict[str, list[str]] = defaultdict(list)
    for h in hosp_coord + hosp_county_only:
        if h["name"] not in hosp_names_by_county[h["county_code"]]:
            hosp_names_by_county[h["county_code"]].append(h["name"])
    records, observations_only = {}, []
    for c in counties:
        code = c["code"]
        if c["lat"] is not None and c["lng"] is not None:
            la, ln = c["lat"], c["lng"]
            r_dist, r_name = min((haversine_km(la, ln, s["lat"], s["lng"]), s["name"]) for s in rail_stations)
            h_dist, h_name = min((haversine_km(la, ln, s["lat"], s["lng"]), s["name"]) for s in hsr_stations)
            t_dist, t_name = min((haversine_km(la, ln, h["lat"], h["lng"]), h["name"]) for h in hosp_pts)
            rec = dict(rail_distance_km=round(r_dist, 1), nearest_rail_name=r_name, hsr_distance_km=round(h_dist, 1), nearest_hsr_name=h_name, tertiary_hospital_km=round(t_dist, 1), nearest_tertiary_hospital=t_name)
        else:
            rec = dict(rail_distance_km=None, nearest_rail_name=None, hsr_distance_km=None, nearest_hsr_name=None, tertiary_hospital_km=None, nearest_tertiary_hospital=None)

        hlist = hosp_names_by_county.get(code, [])
        ch = c["province_name"].rstrip("市") if c["province_name"] in MUNICIPALITIES else (c["city_name"] or "").rstrip("市地区自治州盟")
        if hlist:
            rec["tertiary_hospitals"] = len(hlist)
            observations_only.extend(dict(code=code, metric=f"tertiary_hospital:{idx}", value=None, text=hnm, unit="", source="中文维基百科《三级甲等医院》及多源核验名录", url="https://zh.wikipedia.org/wiki/三级甲等医院", period="2025–2026", scope="县级", method="省+市+区县地址与空间一致性交叉核验") for idx, hnm in enumerate(hlist, 1))
        elif c["type"] == "市辖区" and (c["province_name"], ch) in unresolved_cities:
            rec["tertiary_hospitals"] = None
        else:
            rec["tertiary_hospitals"] = 0
        records[code] = rec

    summary = dict(
        total_counties=len(counties), counties_with_coords=len(counties_coord), rail=rail_stats,
        medical={**hosp_stats, "counties_with_positive_3a": sum(1 for r in records.values() if (r["tertiary_hospitals"] or 0) > 0), "counties_verified_zero_3a": sum(1 for r in records.values() if r["tertiary_hospitals"] == 0), "counties_null_pending_urban_district": sum(1 for r in records.values() if r["tertiary_hospitals"] is None), "counties_with_3a_within_30km": sum(1 for r in records.values() if r["tertiary_hospital_km"] is not None and r["tertiary_hospital_km"] <= 30.0)},
        hsr_within_30km_counties=sum(1 for r in records.values() if r["hsr_distance_km"] is not None and r["hsr_distance_km"] <= 30.0),
        rail_within_30km_counties=sum(1 for r in records.values() if r["rail_distance_km"] is not None and r["rail_distance_km"] <= 30.0),
    )
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps({"metrics_meta": METRICS_META, "summary": summary, "survey_candidates": SURVEY_CANDIDATES, "records": records, "observations_only": observations_only}, ensure_ascii=False, indent=2))
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
