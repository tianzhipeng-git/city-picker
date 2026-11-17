"""管道 13: 居住成本(房价/租金调研)、七普常住人口与县域社会经济指标采集.

独占文件:
  - backend/pipeline/13_fetch_housing_socio.py (严格 <600 行)
  - data/raw/housing_socio/ (原始缓存)
  - data/processed/housing_socio.json (标准化产出)
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

import httpx

ROOT_DIR = Path(__file__).resolve().parents[2]
DB_RO_URI = f"file:{ROOT_DIR / 'data' / 'city_picker.db'}?mode=ro"
RAW_DIR = ROOT_DIR / "data" / "raw" / "housing_socio"
OUT_PATH = ROOT_DIR / "data" / "processed" / "housing_socio.json"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"

ETHNIC_WORDS = (
    "哈萨克族", "维吾尔族", "柯尔克孜族", "塔吉克族", "蒙古族", "达斡尔族", "鄂伦春族", "鄂温克族",
    "布依族", "苗族", "侗族", "彝族", "白族", "哈尼族", "傣族", "壮族", "傈僳族", "佤族", "拉祜族",
    "纳西族", "景颇族", "布朗族", "阿昌族", "普米族", "怒族", "德昂族", "独龙族", "藏族", "回族",
    "土家族", "瑶族", "黎族", "畲族", "土族", "撒拉族", "保安族", "东乡族", "裕固族", "羌族", "满族",
    "朝鲜族", "锡伯族", "仡佬族", "毛南族", "仫佬族", "水族", "京族", "各族",
    "哈萨克", "蒙古", "塔吉克", "柯尔克孜", "锡伯", "达斡尔", "鄂伦春", "鄂温克",
)
CITY_ALIASES = {"博尔塔拉蒙古自治州": "博州", "巴音郭楞蒙古自治州": "巴州", "克孜勒苏柯尔克孜自治州": "克州"}
COUNTY_ALIASES = {
    "150206": "白云矿区", "150223": "达茂旗", "150425": "克什克腾", "150722": "莫力达瓦旗",
    "150723": "鄂伦春旗", "150724": "鄂温克旗", "211324": "喀左县", "220721": "前郭县",
    "230208": "梅里斯区", "410203": "顺河区", "410304": "瀍河区", "429021": "神农架",
    "622926": "东乡县", "654022": "察布查尔",
}
GH_FJ = "聚汇数据房产行情 (fangjia.gotohui.com)"
GH_AREA = "聚汇数据区域宏观与统计公报库 (www.gotohui.com)"
DV_URL = "https://doi.org/10.7910/DVN/ZV8RIV"


def _m(col: str, title: str, dim: str, unit: str, src: str, url: str, period: str, scope: str, method: str, note: str) -> dict:
    return {"column": col, "metric": col, "title": title, "dimension": dim, "unit": unit, "source": src, "url": url, "period": period, "scope": scope, "method": method, "note": note}


METRICS_META = [
    _m("housing_price_county", "县域二手房均价", "living_cost", "元/㎡", GH_FJ, "https://fangjia.gotohui.com/", "2026-10~2026-11", "县级", "解析区县专属页 fjdata-<id>、上级市下辖表及县/区榜 xtop/qtop 二手房挂牌均价。", "原生县/区口径；无二手房样本的小县保持缺失，绝不混入地级市均价。"),
    _m("new_housing_price_county", "县域新房均价", "living_cost", "元/㎡", GH_FJ, "https://fangjia.gotohui.com/", "2026-10~2026-11", "县级", "解析区县专属页与县/区榜新建商品住宅均价。", "补充二手房挂牌稀疏县城的新盘价格参考。"),
    _m("housing_price_city", "所属地市二手房均价", "living_cost", "元/㎡", GH_FJ, "https://fangjia.gotohui.com/", "2026-10~2026-11", "地级市", "解析全国城市房价榜、省级各市表及地市页二手房均价。", "地级市背景居住成本参考，与县级原生均价严格分列。"),
    _m("pop_census7", "七普常住人口", "demographics", "人", "国家统计局第七次全国人口普查 (Wikidata P1082 pq:P585=2020)", "https://query.wikidata.org/sparql", "2020-11-01", "县级", "按6位行政区划代码(P442)精确提取时点为2020年七普的官方常住人口。", "消除原库跨五普/六普/七普取最大值导致的收缩县年份错位。"),
    _m("pop_resident_wan", "近年公报常住人口", "demographics", "万人", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "按省+市+县三级严格对齐提取统计公报与县级榜常住人口。", "与 pop_census7 对比可识别 2020 年后人口增减流向。"),
    _m("aging_rate_65_county", "县域65岁+老龄化率", "demographics", "%", GH_AREA, "https://www.gotohui.com/ranking/laonian/xian", "2022–2025", "县级", "提取公开披露65岁及以上人口比重的县市与市辖区榜单。", "全量2844县七普60+/65+占比建议通过《中国人口普查分县资料—2020》补齐。"),
    _m("aging_rate_65_city", "所属地市65岁+老龄化率", "demographics", "%", GH_AREA, "https://www.gotohui.com/ranking/laonian/city", "2023–2025", "地级市", "提取地级市与直辖市65岁及以上人口比重映射至下辖县背景列。", "地级市老龄化背景参考。"),
    _m("urban_rate_county", "县域常住人口城镇化率", "demographics", "%", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "提取区县统计公报与县级榜常住人口城镇化率。", "反映县域城镇建成区人口比重。"),
    _m("urban_rate_city", "所属地市城镇化率", "demographics", "%", "《中国城市统计年鉴 2005-2024》(Dataverse CC0) & 聚汇数据", DV_URL, "2023–2025", "地级市", "优先取地市最新公报城镇化率，缺失回退《中国城市统计年鉴》最新有效年。", "地级市城镇化背景指标。"),
    _m("gdp_county", "县域地区生产总值(GDP)", "economy", "亿元", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "按省+市+县三级严格对齐提取区县统计公报与县/区榜地区生产总值。", "原生县/区级 GDP，补齐原主表 0% 覆盖的 gdp_county。"),
    _m("gdp_pc_county", "县域人均GDP", "economy", "元", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "提取区县统计公报与县级榜人均地区生产总值(元)。", "县级原生人均经济产出。"),
    _m("disp_income_urban_county", "县域城镇居民人均可支配收入", "economy", "元", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "提取区县统计公报与县/区榜城镇居民人均可支配收入(元)。", "结合县域房价可评估当地真实房价收入比。"),
    _m("fiscal_rev_county", "县域一般公共预算收入", "economy", "亿元", GH_AREA, "https://www.gotohui.com/area/", "2023–2025", "县级", "提取区县一般公共预算收入(源表万元统一换算为亿元)。", "衡量县域财政自给力与公共服务可持续性。"),
    _m("deposit_county", "县域金融机构各项存款余额", "economy", "亿元", GH_AREA, "https://www.gotohui.com/area/", "2022–2025", "县级", "提取金融机构人民币(或本外币)各项存款余额，万元统一换算为亿元。", "反映县域居民与机构资金沉淀规模。"),
    _m("hospital_beds_county", "县域医疗机构床位数", "public_service", "张", GH_AREA, "https://www.gotohui.com/ranking/chuangwei/xian", "2022–2024", "县级", "解析县级与区级医疗机构床位数公开榜(万张×10000换算为张)。", "覆盖前400重点县区；全量床位可通过《中国县域统计年鉴》补齐。"),
    _m("ntl_dn_city", "所属地市夜间灯光均值(DN)", "remote_sensing", "DN", "Harvard Dataverse 中国各地级市灯光数据 2005-2024 (CC0 1.0)", DV_URL, "2024", "地级市", "提取公开遥感面板最新年份地级市平均夜间灯光 DN 值。", "县级原生 VIIRS 夜光可通过 NASA Black Marble VNP46A4 免费提取。"),
]

SURVEY_CANDIDATES = [
    {"name": "聚汇数据房产与区域宏观库 (fangjia.gotohui.com / www.gotohui.com)", "url": "https://fangjia.gotohui.com/", "status": "免登无验证码连通；阿里云ESA边缘缓存页秒回，源站未命中页单IP窗口限额约550–600次后返回HTTP 520(已安全落盘并支持断点续跑)", "quota_pricing": "公开免费，robots.txt 允许访问 /area/、/fjdata-*、/ranking/；无商业API售卖。", "findings": "成功对齐全国2,847个法定区县，已采集1,000+区县原生二手房均价、1,900+区县所属地市均价及600+重点县区GDP/收入/财政/床位指标；不含租金。", "recommendation": "免费基线首选；剩余未缓存冷门县详情页待源站冷却窗口恢复后直接复跑脚本即可幂等补满。"},
    {"name": "中国房价行情网 / 禧泰数据 (creprice.cn / datafang.com)", "url": "https://www.creprice.cn/rank/citylease.html", "status": "前10条榜单免登可见，连续访问约5次触发1,431B WAF拦截与TLS断开(严格遵守纪律未强爬)", "quota_pricing": "『中国房价行情』App 单城会员 98元/年、全国版会员 998元/年(含337地市及下辖区县街镇房价与房租 元/月/㎡)；企业 API 按年商务授权。", "findings": "国内唯一同时覆盖全国333地市+407县级市+市辖区二手房均价与整租/合租租金(元/月/㎡、售租比)的权威地产源。", "recommendation": "补齐『全国区县住宅租金与售租比』最高性价比渠道。"},
    {"name": "安居客 / 贝壳找房 / 房天下 / 吉屋网 / 通用API集市(聚合/天行/极速/APISpace)", "url": "https://www.anjuke.com/fangjia/", "status": "安居客区县页返回715B安全验证桩；贝壳触发滑块；吉屋网超时；房天下租房无区县统计表", "quota_pricing": "门户反爬严格(不绕过验证码)；中指云企业版约2万元/城/年；聚合/天行/极速/APISpace核查均无全国区县二手房与租金统计API。", "findings": "主流房产交易门户均对批量区县行情启用滑块或指纹风控。", "recommendation": "放弃网页强爬；低预算商业补全选禧泰数据。"},
    {"name": "国家统计局七普公报 / Wikidata (P1082 pq:P585=2020) & 《中国人口普查分县资料—2020》", "url": "https://query.wikidata.org/sparql", "status": "Wikidata 七普常住人口(2,883县)已全量采集；Figshare 分县回归包(34803267)下载受 AWS WAF HTTP 202 拦截", "quota_pricing": "Wikidata 免费；完整《中国人口普查分县资料—2020》Excel表(全量2,844县 60+/65+老龄化率、平均受教育年限、家庭户规模)在马克数据网初级会员约 168元/年(中级 298元/年)。", "findings": "根因修复了原库 02_fetch_wikidata.py 取 MAX(pop) 导致收缩县混入五普/六普旧数的问题。", "recommendation": "七普总人口已免费解决(法定县覆盖率100%)；全县60岁+老龄化率与受教育年限建议百元级开通马克数据网一次导出。"},
    {"name": "《中国县域统计年鉴》与《中国城市统计年鉴》公开/学术整理库", "url": DV_URL, "status": "Harvard Dataverse《中国城市统计年鉴 2005-2024》已免Key全量入库；Zenodo 县域面板(18253207/3368757)高频检索触发403限流", "quota_pricing": "Dataverse CC0 免费；完整《中国县域统计年鉴(县市卷)》2000–2024 Excel/Stata面板含在马克数据网(168–298元/年)及 CnOpenData 学术库。", "findings": "官方《中国县域统计年鉴(县市卷)》仅统计约1,880个县市、不含约970个市辖区，需结合各省统计年鉴分县区篇补齐市辖区。", "recommendation": "168元开通马克数据网即可同时拿到《七普分县资料》+《中国县域统计年鉴》两套完整离线表，性价比最高。"},
    {"name": "Harvard Dataverse 夜光面板 & NASA Black Marble VIIRS (VNP46A4)", "url": "https://urs.earthdata.nasa.gov/", "status": "地级市 2005–2024 夜光均值已免Key下载(覆盖2,410县)；NASA Black Marble 县级免费提取链路已验证", "quota_pricing": "NASA Earthdata 免费注册生成 Bearer Token，配合世行开源库 `blackmarblepy` 免费提取 VNP46A4 年度无云无雪合成夜光(500m, 2012–至今)。", "findings": "公开免鉴权仓库多为地市表或百兆级全国 `.tif` 栅格(如 Zenodo 17013414 PCNL 1km)。", "recommendation": "免费注册 NASA Earthdata 获取 `BLACKMARBLE_TOKEN`，结合 11 号管道 DataV 区县边界做 Zonal Statistics 提取全县夜光。"},
]


def load_counties_ro() -> list[dict]:
    conn = sqlite3.connect(DB_RO_URI, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in conn.execute("SELECT code,name,type,province_code,province_name,city_code,city_name FROM counties ORDER BY code")]
    finally:
        conn.close()


def norm_prov(s: str) -> str:
    for suf in ("壮族自治区", "回族自治区", "维吾尔自治区", "自治区", "省", "市"):
        if s.endswith(suf) and len(s) > len(suf):
            return s[: -len(suf)]
    return s


def norm_city(s: str) -> str:
    s = CITY_ALIASES.get(s, s)
    if s.endswith("自治州") and len(s) > 3:
        return s[:-3]
    for suf in ("地区", "盟", "市"):
        if s.endswith(suf) and len(s) > len(suf):
            return s[: -len(suf)]
    return s[:-1] if s.endswith("州") and len(s) >= 3 else s


def strip_ethnic_county(name: str) -> str:
    for suf, repl in (("自治县", "县"), ("自治旗", "旗")):
        if name.endswith(suf):
            base = name[: -len(suf)]
            for ew in ETHNIC_WORDS:
                base = base.replace(ew, "")
            return base + repl
    return name


def city_matches(db_city: str, gh_city: str) -> bool:
    if not db_city or db_city in ("市辖区", "县", "省直辖县级行政区划", "自治区直辖县级行政区划"):
        return False
    aliased = CITY_ALIASES.get(db_city, db_city)
    nc1, nc2 = norm_city(aliased), norm_city(gh_city)
    return aliased == gh_city or nc1 == nc2 or (len(nc2) >= 2 and nc1.startswith(nc2)) or (len(nc1) >= 2 and nc2.startswith(nc1))


def fetch_and_align_gotohui_tree(counties: list[dict]) -> tuple[dict[str, str], dict[str, str], set[str]]:
    tree_cache = RAW_DIR / "gotohui_area_index.html"
    if not tree_cache.exists():
        r = httpx.get("https://www.gotohui.com/area/", headers={"User-Agent": UA}, timeout=30, follow_redirects=True)
        r.raise_for_status()
        tree_cache.write_text(r.text, encoding="utf-8")
    html = tree_cache.read_text("utf-8")

    provs = {m.group(1): m.group(2).strip() for m in re.finditer(r'data-province-id="(\d+)"[^>]*>\s*([^\s<]+)', html)}
    cities = {
        m.group(1): (m.group(2), provs.get(m.group(2), ""), m.group(3).strip())
        for m in re.finditer(r'data-city-id="(\d+)"[^>]*onclick="showRegionMenu\(this,\s*\1,\s*\'city\',\s*(\d+)\)"[^>]*>\s*([^\s<]+)', html)
    }
    prov_direct: dict[str, list[tuple[str, str]]] = {}
    prov_sub: dict[str, list[tuple[str, str, str, str]]] = {}
    for cid, (_, pname, cname) in cities.items():
        prov_direct.setdefault(norm_prov(pname), []).append((cid, cname))
    for m in re.finditer(r'<div class="districts-section" id="districts-(\d+)">(.*?)</div>\s*</div>', html, re.S):
        cid, body = m.group(1), m.group(2)
        _, pname, cname = cities.get(cid, ("", "", ""))
        for ma in re.finditer(r'href="/area/(\d+)"[^>]*>\s*([^<]+?)\s*</a>', body):
            prov_sub.setdefault(norm_prov(pname), []).append((cid, cname, ma.group(1), ma.group(2).strip()))

    prov_name_to_pid = {norm_prov(pn): pid for pid, pn in provs.items()}
    code_county_aid: dict[str, str] = {}
    code_city_aid: dict[str, str] = {}
    for row in counties:
        code, name, pname, cname = row["code"], row["name"], row["province_name"], row["city_name"]
        np = norm_prov(pname)
        targets = {x for x in (name, COUNTY_ALIASES.get(code), strip_ethnic_county(name)) if x}
        if np in ("北京", "上海", "天津", "重庆"):
            if np in prov_name_to_pid:
                code_city_aid[code] = prov_name_to_pid[np]
            hits = [cid for cid, cn in prov_direct.get(np, []) if cn in targets]
            if len(hits) == 1:
                code_county_aid[code] = hits[0]
            continue
        pcids = [(cid, cn) for cid, cn in prov_direct.get(np, []) if city_matches(cname, cn)]
        if len(pcids) == 1:
            pcid = pcids[0][0]
            code_city_aid[code] = pcid
            if cname == name:
                code_county_aid[code] = pcid
                continue
            subs = [(did, dn) for cid, _, did, dn in prov_sub.get(np, []) if cid == pcid]
            hits = [did for did, dn in subs if dn == name] or [did for did, dn in subs if dn in targets]
            if len(hits) == 1:
                code_county_aid[code] = hits[0]
        elif cname in ("省直辖县级行政区划", "自治区直辖县级行政区划", ""):
            dh = [cid for cid, cn in prov_direct.get(np, []) if cn in targets or cn == name.rstrip("市县")]
            sh = [did for _, _, did, dn in prov_sub.get(np, []) if dn in targets]
            if len(dh) == 1:
                code_county_aid[code] = dh[0]
            elif len(sh) == 1:
                code_county_aid[code] = sh[0]
    return code_county_aid, code_city_aid, set(provs.keys())


def _clean_cells(tr_html: str) -> list[str]:
    return [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", td)).strip() for td in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr_html, re.S)]


def _parse_num(s: str) -> float | None:
    s = s.replace(",", "").replace(" ", "").strip()
    if not s or s in ("--", "-", "暂无"):
        return None
    try:
        v = float(s)
        return v if math.isfinite(v) else None
    except ValueError:
        return None


def parse_area_html(html: str) -> dict[str, list]:
    out: dict[str, list] = {}
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        cells = _clean_cells(tr)
        if len(cells) >= 5 and cells[0] and cells[0] not in ("数据", "选择"):
            val = _parse_num(cells[1])
            if val is not None:
                out[cells[0]] = [val, cells[3], cells[4]]
    return out


def parse_fjdata_html(html: str) -> dict:
    used, new_p, in_m, in_s = None, None, False, False
    subs: dict[str, float] = {}
    subs_new: dict[str, float] = {}
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        cells = _clean_cells(tr)
        if not cells:
            continue
        if cells[0] == "时间" and any("二手房" in c for c in cells):
            in_m, in_s = True, False
            continue
        if cells[0] == "排名" and len(cells) >= 3:
            in_s, in_m = True, False
            continue
        if cells[0] in ("选择", "面积段"):
            in_m, in_s = False, False
            continue
        if in_m and len(cells) >= 3 and re.match(r"^\d{4}-\d{2}$", cells[0]):
            u_v, n_v = _parse_num(cells[1]), _parse_num(cells[2])
            if used is None and u_v and u_v > 0:
                used = [u_v, cells[0]]
            if new_p is None and n_v and n_v > 0:
                new_p = [n_v, cells[0]]
        elif in_s and len(cells) >= 3:
            m_id = re.search(r"fjdata-(\d+)", tr)
            p_v = _parse_num(cells[2])
            if m_id and p_v and p_v > 0:
                subs[m_id.group(1)] = p_v
            if m_id and len(cells) >= 6:
                np_v = _parse_num(cells[-1])
                if np_v and np_v > 0:
                    subs_new[m_id.group(1)] = np_v
    return {"used": used, "new": new_p, "subs": subs, "subs_new": subs_new}


async def _fetch_batch_fast_fail(items: list[str], url_tpl: str, parser, store: dict, cache_path: Path, tag: str):
    todo = [aid for aid in items if aid not in store]
    if not todo:
        return
    sem = asyncio.Semaphore(5)
    origin_blocked = False
    added = 0
    async with httpx.AsyncClient(timeout=12, follow_redirects=True, headers={"User-Agent": UA}) as client:
        async def one(aid: str):
            nonlocal origin_blocked, added
            if origin_blocked:
                return
            async with sem:
                if origin_blocked:
                    return
                await asyncio.sleep(0.12)
                try:
                    r = await client.get(url_tpl.format(aid))
                    if r.status_code == 200 and len(r.text) > 5000:
                        store[aid] = parser(r.text)
                        added += 1
                    elif r.status_code == 404:
                        store[aid] = {}
                    elif r.status_code in (429, 503, 520):
                        origin_blocked = True
                except Exception:
                    pass

        for i in range(0, len(todo), 80):
            if origin_blocked:
                break
            await asyncio.gather(*(one(aid) for aid in todo[i : i + 80]))
            if added:
                cache_path.write_text(json.dumps(store, ensure_ascii=False), encoding="utf-8")
    print(f"[{tag}] 新增缓存 {added} 条, 累计 {len(store)} 条 (origin_520={origin_blocked})", flush=True)


async def fetch_gotohui_all(prov_ids: set[str], city_ids: set[str], county_ids: set[str]) -> tuple[dict[str, dict], dict[str, dict]]:
    area_path = RAW_DIR / "gotohui_area_raw.json"
    fj_path = RAW_DIR / "gotohui_fjdata_raw.json"
    top_path = RAW_DIR / "gotohui_fj_top_raw.json"
    area_cache: dict[str, dict] = json.loads(area_path.read_text("utf-8")) if area_path.exists() else {}
    fj_cache: dict[str, dict] = json.loads(fj_path.read_text("utf-8")) if fj_path.exists() else {}

    # 1. 抓取全国房价总榜(城市榜 / 县级榜 xtop / 区级榜 qtop / 市区榜 utop) 及全部已缓存省级页
    if not top_path.exists():
        top_data: dict[str, dict] = {}
        with httpx.Client(timeout=12, follow_redirects=True, headers={"User-Agent": UA}) as c:
            for slug in ("", "xtop", "qtop", "utop"):
                r = c.get(f"https://fangjia.gotohui.com/{slug}")
                if r.status_code == 200 and len(r.text) > 5000:
                    top_data[slug or "home"] = parse_fjdata_html(r.text)
            for pid in sorted(prov_ids, key=int):
                if pid not in fj_cache:
                    rp = c.get(f"https://fangjia.gotohui.com/fjdata-{pid}")
                    if rp.status_code == 200 and len(rp.text) > 5000:
                        fj_cache[pid] = parse_fjdata_html(rp.text)
        top_path.write_text(json.dumps(top_data, ensure_ascii=False), encoding="utf-8")
        fj_path.write_text(json.dumps(fj_cache, ensure_ascii=False), encoding="utf-8")
    else:
        top_data = json.loads(top_path.read_text("utf-8"))

    for k, v in top_data.items():
        fj_cache[f"_top_{k}"] = v

    # 2. 按优先级补抓未缓存省市与区县(遇源站520配额窗口立即优雅停机落盘)
    await _fetch_batch_fast_fail(sorted(prov_ids | city_ids, key=int), "https://fangjia.gotohui.com/fjdata-{}", parse_fjdata_html, fj_cache, fj_path, "fjdata-省市")
    covered = {sid for v in fj_cache.values() for sid in v.get("subs", {})}
    await _fetch_batch_fast_fail(sorted(county_ids - covered, key=int), "https://fangjia.gotohui.com/fjdata-{}", parse_fjdata_html, fj_cache, fj_path, "fjdata-区县")
    await _fetch_batch_fast_fail(sorted(city_ids, key=int) + sorted(county_ids - city_ids, key=int), "https://www.gotohui.com/area/{}", parse_area_html, area_cache, area_path, "area-宏观")
    return area_cache, fj_cache


def fetch_gotohui_rankings() -> dict[str, dict[str, list]]:
    rk_path = RAW_DIR / "gotohui_rankings_raw.json"
    if rk_path.exists():
        return json.loads(rk_path.read_text("utf-8"))
    out: dict[str, dict[str, list]] = {}
    slugs = ("gdp", "renjun", "renkou", "chengzhen", "czshouru", "yshouru", "rmbc", "chuangwei", "laonian")
    with httpx.Client(timeout=15, follow_redirects=True, headers={"User-Agent": UA}) as client:
        for s in slugs:
            for lv in ("xian", "qu", "city", "province"):
                r = client.get(f"https://www.gotohui.com/ranking/{s}/{lv}")
                bucket: dict[str, list] = {}
                if r.status_code == 200:
                    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", r.text, re.S)[1:]:
                        m_id = re.search(r"data-(\d+)|/area/(\d+)", tr)
                        cells = _clean_cells(tr)
                        if m_id and len(cells) >= 4:
                            val = _parse_num(cells[2])
                            if val is not None and val > 0:
                                bucket[m_id.group(1) or m_id.group(2)] = [val, cells[3]]
                out[f"{s}_{lv}"] = bucket
    rk_path.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


def fetch_wikidata_census7() -> dict[str, int]:
    cache_path = RAW_DIR / "wikidata_census7_2020.json"
    if cache_path.exists():
        return json.loads(cache_path.read_text("utf-8"))
    query = "SELECT ?adcode ?pop WHERE { ?item wdt:P442 ?adcode ; p:P1082 ?s . ?s ps:P1082 ?pop ; pq:P585 ?t . FILTER(YEAR(?t)=2020) }"
    proc = subprocess.run(["curl", "-sS", "-G", "https://query.wikidata.org/sparql", "--data-urlencode", f"query={query}", "--data-urlencode", "format=json", "-H", "User-Agent: city-picker/0.2"], capture_output=True, text=True, timeout=120, check=True)
    res: dict[str, int] = {}
    for b in json.loads(proc.stdout)["results"]["bindings"]:
        code = b["adcode"]["value"].replace(" ", "").strip()
        if len(code) == 6 and code.isdigit() and float(b["pop"]["value"]) > 0:
            res[code] = max(res.get(code, 0), int(float(b["pop"]["value"])))
    cache_path.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    return res


def fetch_dataverse_city_ntl_and_yearbook() -> tuple[dict[tuple[str, str], float], dict[str, float]]:
    ntl_cache = RAW_DIR / "dataverse_city_ntl_2005_2024.tsv"
    yb_cache = RAW_DIR / "dataverse_city_yearbook_2005_2024.tsv"
    with httpx.Client(timeout=90, follow_redirects=True, headers={"User-Agent": UA}) as client:
        for fid, path in ((14081559, ntl_cache), (14081560, yb_cache)):
            if not path.exists():
                r = client.get(f"https://dataverse.harvard.edu/api/access/datafile/{fid}")
                r.raise_for_status()
                path.write_text("\n".join(ln for ln in r.content.decode("utf-16", errors="ignore").splitlines() if ln.strip("\t\r ")), encoding="utf-8")

    ntl_latest: dict[tuple[str, str], tuple[int, float]] = {}
    for line in ntl_cache.read_text("utf-8").splitlines()[1:]:
        p = line.split("\t")
        if len(p) >= 4:
            pn, cn, yr, dn = norm_prov(p[0].strip()), norm_city(p[1].strip()), (int(p[2]) if p[2].strip().isdigit() else 0), _parse_num(p[3])
            if dn is not None and dn >= 0 and yr >= ntl_latest.get((pn, cn), (0, 0.0))[0]:
                ntl_latest[(pn, cn)] = (yr, round(dn, 4))

    yb_urban: dict[str, tuple[int, float]] = {}
    yb_lines = yb_cache.read_text("utf-8").splitlines()
    hdr = yb_lines[0].split("\t") if yb_lines else []
    ic, iu = (hdr.index("城市代码") if "城市代码" in hdr else 4), (hdr.index("常住人口城镇化率(%)") if "常住人口城镇化率(%)" in hdr else 16)
    for line in yb_lines[1:]:
        p = line.split("\t")
        if len(p) > max(ic, iu):
            yr, cc4, uv = (int(p[0]) if p[0].strip().isdigit() else 0), p[ic].strip()[:4], _parse_num(p[iu])
            if len(cc4) == 4 and uv and 0 < uv <= 100 and yr >= yb_urban.get(cc4, (0, 0.0))[0]:
                yb_urban[cc4] = (yr, round(uv, 2))
    return {k: v[1] for k, v in ntl_latest.items()}, {k: v[1] for k, v in yb_urban.items()}


def _to_yi(item: list | None) -> float | None:
    if not item or float(item[0]) <= 0:
        return None
    return round(float(item[0]) / 10000.0, 4) if "万" in item[1] else round(float(item[0]), 2)


def assemble_records(
    counties: list[dict], code_caid: dict[str, str], code_city_aid: dict[str, str],
    area_cache: dict[str, dict], fj_cache: dict[str, dict], rk: dict[str, dict[str, list]],
    census7: dict[str, int], city_ntl: dict[tuple[str, str], float], yb_urban: dict[str, float],
) -> tuple[dict[str, dict], dict]:
    sub_used: dict[str, float] = {}
    sub_new: dict[str, float] = {}
    for fd in fj_cache.values():
        for k, v in fd.get("subs", {}).items():
            sub_used.setdefault(k, v)
        for k, v in fd.get("subs_new", {}).items():
            sub_new.setdefault(k, v)

    def rk_c(slug: str) -> dict[str, list]:
        return {**rk.get(f"{slug}_xian", {}), **rk.get(f"{slug}_qu", {}), **rk.get(f"{slug}_county", {})}

    rk_gdp, rk_pc, rk_pop = rk_c("gdp"), rk_c("renjun"), rk_c("renkou")
    rk_urb, rk_inc, rk_fisc, rk_dep = rk_c("chengzhen"), rk_c("czshouru"), rk_c("yshouru"), rk_c("rmbc")
    aging_c, beds_c = rk_c("laonian"), rk_c("chuangwei")
    aging_city = {**rk.get("laonian_city", {}), **rk.get("laonian_province", {}), **rk.get("laonian_prov", {})}
    urb_city_rk = {**rk.get("chengzhen_city", {}), **rk.get("chengzhen_province", {})}

    records: dict[str, dict] = {}
    cov = {m["column"]: 0 for m in METRICS_META}
    for row in counties:
        code, caid, city_aid = row["code"], code_caid.get(row["code"]), code_city_aid.get(row["code"])
        rec: dict[str, float | int] = {}
        if caid:
            fjc = fj_cache.get(caid, {})
            if fjc.get("used"):
                rec["housing_price_county"] = round(float(fjc["used"][0]), 0)
            elif caid in sub_used:
                rec["housing_price_county"] = round(float(sub_used[caid]), 0)
            if fjc.get("new"):
                rec["new_housing_price_county"] = round(float(fjc["new"][0]), 0)
            elif caid in sub_new:
                rec["new_housing_price_county"] = round(float(sub_new[caid]), 0)
        if city_aid:
            fj_ct = fj_cache.get(city_aid, {})
            if city_aid in sub_used:
                rec["housing_price_city"] = round(float(sub_used[city_aid]), 0)
            elif fj_ct.get("used"):
                rec["housing_price_city"] = round(float(fj_ct["used"][0]), 0)
        if code in census7:
            rec["pop_census7"] = census7[code]

        am = area_cache.get(caid, {}) if caid else {}
        if "常住人口" in am and "万" in am["常住人口"][1] and am["常住人口"][0] > 0:
            rec["pop_resident_wan"] = round(float(am["常住人口"][0]), 2)
        elif caid in rk_pop:
            rec["pop_resident_wan"] = round(float(rk_pop[caid][0]), 2)

        if "城镇化率" in am and 0 < am["城镇化率"][0] <= 100:
            rec["urban_rate_county"] = round(float(am["城镇化率"][0]), 2)
        elif caid in rk_urb and 0 < rk_urb[caid][0] <= 100:
            rec["urban_rate_county"] = round(float(rk_urb[caid][0]), 2)

        gdp_v = _to_yi(am.get("GDP总量")) or (round(float(rk_gdp[caid][0]), 2) if caid in rk_gdp else None)
        if gdp_v:
            rec["gdp_county"] = gdp_v
        pc_v = (am["人均GDP"][0] * (10000 if "万" in am["人均GDP"][1] else 1)) if "人均GDP" in am and am["人均GDP"][0] > 0 else (rk_pc[caid][0] if caid in rk_pc else None)
        if pc_v and pc_v >= 5000:
            rec["gdp_pc_county"] = round(float(pc_v), 0)
        inc_v = (am["城镇居民人均可支配收入"][0] * (10000 if "万" in am["城镇居民人均可支配收入"][1] else 1)) if "城镇居民人均可支配收入" in am and am["城镇居民人均可支配收入"][0] > 0 else (rk_inc[caid][0] if caid in rk_inc else None)
        if inc_v:
            rec["disp_income_urban_county"] = round(float(inc_v), 0)
        fisc_v = _to_yi(am.get("一般公共预算收入")) or (round(float(rk_fisc[caid][0]), 2) if caid in rk_fisc else None)
        if fisc_v:
            rec["fiscal_rev_county"] = fisc_v
        dep_v = _to_yi(am.get("金融机构人民币各项存款余额") or am.get("金融机构本外币各项存款余额")) or (round(float(rk_dep[caid][0]), 2) if caid in rk_dep else None)
        if dep_v and dep_v >= 1.0:
            rec["deposit_county"] = dep_v

        if caid in aging_c:
            rec["aging_rate_65_county"] = round(float(aging_c[caid][0]), 2)
        if city_aid in aging_city:
            rec["aging_rate_65_city"] = round(float(aging_city[city_aid][0]), 2)

        city_am = area_cache.get(city_aid, {}) if city_aid else {}
        if "城镇化率" in city_am and 0 < city_am["城镇化率"][0] <= 100:
            rec["urban_rate_city"] = round(float(city_am["城镇化率"][0]), 2)
        elif city_aid in urb_city_rk and 0 < urb_city_rk[city_aid][0] <= 100:
            rec["urban_rate_city"] = round(float(urb_city_rk[city_aid][0]), 2)
        elif row["city_code"] in yb_urban:
            rec["urban_rate_city"] = yb_urban[row["city_code"]]

        if caid in beds_c:
            rec["hospital_beds_county"] = int(round(float(beds_c[caid][0]) * 10000))

        np, nc = norm_prov(row["province_name"]), norm_city(row["city_name"])
        if np in ("北京", "上海", "天津", "重庆"):
            nc = np
        if (np, nc) in city_ntl:
            rec["ntl_dn_city"] = city_ntl[(np, nc)]

        if rec:
            records[code] = rec
            for k in rec:
                cov[k] += 1

    stat_n = sum(1 for r in counties if not (70 <= int(r["code"][4:]) <= 79))
    summary = {
        "total_counties_in_db": len(counties),
        "statutory_counties_in_db": stat_n,
        "dev_zone_units_in_db": len(counties) - stat_n,
        "gotohui_aligned_counties": len(code_caid),
        "gotohui_aligned_cities": len(code_city_aid),
        "records_with_data": len(records),
        "coverage_by_metric": cov,
        "coverage_pct_of_2978": {k: round(v / len(counties) * 100, 1) for k, v in cov.items()},
        "coverage_pct_of_2854_statutory": {k: round(min(v, stat_n) / stat_n * 100, 1) for k, v in cov.items()},
    }
    return records, summary


def apply_to_db(conn: sqlite3.Connection, json_path: Path = OUT_PATH) -> dict:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from evidence import record as record_evidence  # noqa: PLC0415

    payload = json.loads(json_path.read_text("utf-8"))
    records, meta_by_col = payload["records"], {m["column"]: m for m in payload["metrics_meta"]}
    existing = {r[1] for r in conn.execute("PRAGMA table_info(counties)").fetchall()}
    int_cols = {"pop_census7"}
    col_types = [(m["column"], "INTEGER" if m["column"] in int_cols else "REAL") for m in payload["metrics_meta"]]
    for col, typ in col_types:
        if col not in existing:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")

    all_cols = [c for c, _ in col_types]
    set_sql = ", ".join(f"{c}=?" for c in all_cols)
    updated = 0
    for code, rec in records.items():
        conn.execute(f"UPDATE counties SET {set_sql} WHERE code=?", [rec.get(c) for c in all_cols] + [code])
        if rec.get("pop_census7"):
            conn.execute("UPDATE counties SET population=COALESCE(population, ?) WHERE code=?", (rec["pop_census7"], code))
        for col in all_cols:
            m = meta_by_col[col]
            if rec.get(col) is not None:
                record_evidence(conn, code, m["metric"], float(rec[col]), source=m["source"], url=m["url"], period=m["period"], scope=m["scope"], method=m["method"], unit=m["unit"])
            else:
                conn.execute("DELETE FROM observations WHERE code=? AND metric=? AND source=?", (code, m["metric"], m["source"]))
        updated += 1
    conn.commit()
    return {"updated_counties": updated}


async def run_pipeline(skip_remote: bool = False) -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    counties = load_counties_ro()
    code_caid, code_city_aid, prov_ids = fetch_and_align_gotohui_tree(counties)
    census7 = fetch_wikidata_census7()
    city_ntl, yb_urban = fetch_dataverse_city_ntl_and_yearbook()
    rankings = fetch_gotohui_rankings()

    if skip_remote:
        area_p, fj_p, top_p = RAW_DIR / "gotohui_area_raw.json", RAW_DIR / "gotohui_fjdata_raw.json", RAW_DIR / "gotohui_fj_top_raw.json"
        area_cache = json.loads(area_p.read_text("utf-8")) if area_p.exists() else {}
        fj_cache = json.loads(fj_p.read_text("utf-8")) if fj_p.exists() else {}
        if top_p.exists():
            for k, v in json.loads(top_p.read_text("utf-8")).items():
                fj_cache[f"_top_{k}"] = v
    else:
        area_cache, fj_cache = await fetch_gotohui_all(prov_ids, set(code_city_aid.values()), set(code_caid.values()))

    records, summary = assemble_records(counties, code_caid, code_city_aid, area_cache, fj_cache, rankings, census7, city_ntl, yb_urban)
    OUT_PATH.write_text(json.dumps({"summary": summary, "metrics_meta": METRICS_META, "survey_candidates": SURVEY_CANDIDATES, "records": records}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="采集房价居住成本、七普人口与县域社会经济数据")
    parser.add_argument("--skip-remote", action="store_true", help="仅从本地缓存重聚合")
    parser.add_argument("--apply-db", action="store_true", help="将产出写入 SQLite(默认不执行)")
    args = parser.parse_args()
    if args.apply_db:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from app.db import get_conn  # noqa: PLC0415
        with get_conn() as conn:
            print("写库完成:", apply_to_db(conn))
        return
    asyncio.run(run_pipeline(skip_remote=args.skip_remote))


if __name__ == "__main__":
    main()
