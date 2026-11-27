"""Terrain, feature, Civ VI yield scoring, city selection, and corridor construction."""

from __future__ import annotations

from collections import Counter
import json
import math
from typing import Any

from civ_geo import ChinaAlbers, find_land_corridor_path, hex_distance

PROVINCE_SHORT: dict[str, str] = {
    "北京市": "北京", "天津市": "天津", "上海市": "上海", "重庆市": "重庆",
    "河北省": "河北", "山西省": "山西", "辽宁省": "辽宁", "吉林省": "吉林",
    "黑龙江省": "黑龙江", "江苏省": "江苏", "浙江省": "浙江", "安徽省": "安徽",
    "福建省": "福建", "江西省": "江西", "山东省": "山东", "河南省": "河南",
    "湖北省": "湖北", "湖南省": "湖南", "广东省": "广东", "海南省": "海南",
    "四川省": "四川", "贵州省": "贵州", "云南省": "云南", "陕西省": "陕西",
    "甘肃省": "甘肃", "青海省": "青海", "台湾省": "台湾",
    "内蒙古自治区": "内蒙古", "广西壮族自治区": "广西", "西藏自治区": "西藏",
    "宁夏回族自治区": "宁夏", "新疆维吾尔自治区": "新疆",
}

MUNICIPALITIES = frozenset({"北京市", "天津市", "上海市", "重庆市"})

CAPITAL_CITY_NAMES = frozenset({
    "北京市", "天津市", "上海市", "重庆市", "石家庄市", "太原市", "呼和浩特市",
    "沈阳市", "长春市", "哈尔滨市", "南京市", "杭州市", "合肥市", "福州市",
    "南昌市", "济南市", "郑州市", "武汉市", "长沙市", "广州市", "南宁市",
    "海口市", "成都市", "贵阳市", "昆明市", "拉萨市", "西安市", "兰州市",
    "西宁市", "银川市", "乌鲁木齐市",
})

METROPOLIS_CITY_NAMES = frozenset({
    "深圳市", "苏州市", "宁波市", "青岛市", "大连市", "厦门市", "无锡市",
    "佛山市", "东莞市", "温州市", "泉州市", "珠海市", "烟台市", "常州市",
    "南通市", "唐山市", "洛阳市", "宜昌市", "襄阳市", "绵阳市", "桂林市",
    "三亚市", "威海市", "包头市", "喀什地区", "大理白族自治州", "丽江市",
    "徐州市", "扬州市", "嘉兴市", "绍兴市", "金华市", "惠州市", "中山市",
})

FAMOUS_EPITHETS: dict[str, str] = {
    "北京": "千年帝都", "上海": "魔都航运港", "广州": "千年商都", "深圳": "科创硅谷",
    "成都": "天府之国", "杭州": "人间天堂", "重庆": "山城雾都", "西安": "十三朝古都",
    "南京": "六朝古都", "武汉": "九省通衢", "苏州": "江南园林城", "长沙": "星城不夜港",
    "青岛": "红瓦碧海港", "厦门": "海上花园", "大连": "浪漫海港", "三亚": "热带避寒港",
    "海口": "椰城海港", "昆明": "四季春城", "大理": "风花雪月城", "丽江": "雪山古城",
    "拉萨": "雪域日光城", "哈尔滨": "冰城夏都", "威海": "胶东宜居港", "桂林": "山水甲天下",
    "贵阳": "爽爽避暑城", "乌鲁木齐": "丝路西域枢纽", "敦煌": "大漠丝路明珠",
    "泉州": "海丝古城", "珠海": "百岛浪漫城", "扬州": "运河慢城", "景德镇": "千年瓷都",
    "洛阳": "神都牡丹城", "喀什": "西域古商都", "腾冲": "极边温泉城", "攀枝花": "阳光花城",
    "银川": "塞上江南", "西宁": "夏都高原门户", "呼和浩特": "青城草原门户",
}

CORRIDOR_DEFS: tuple[tuple[str, str, str, str, str], ...] = (
    ("jinghu", "京沪高铁动脉", "hsr_backbone", "北京", "上海"),
    ("jingguang_n", "京广高铁北段", "hsr_backbone", "北京", "武汉"),
    ("jingguang_s", "京广高铁南段", "hsr_backbone", "武汉", "广州"),
    ("guangshen", "广深港湾区干线", "hsr_backbone", "广州", "深圳"),
    ("jingha", "京哈东北动脉", "hsr_backbone", "北京", "哈尔滨"),
    ("hukun_e", "沪昆高铁东段", "hsr_backbone", "上海", "长沙"),
    ("hukun_w", "沪昆高铁西段", "hsr_backbone", "长沙", "昆明"),
    ("huhanrong", "沪汉蓉沿江干线", "hsr_backbone", "武汉", "成都"),
    ("xicheng", "西成秦岭高铁", "hsr_backbone", "西安", "成都"),
    ("longhai_e", "陇海东段干线", "hsr_backbone", "南京", "西安"),
    ("lanxin_e", "河西丝路走廊", "silk_road", "西安", "兰州"),
    ("lanxin_w", "兰新丝路大通道", "silk_road", "兰州", "乌鲁木齐"),
    ("nanjiang", "天山南麓丝路", "silk_road", "乌鲁木齐", "喀什"),
    ("coastal_n", "沿海高铁东段", "hsr_backbone", "上海", "厦门"),
    ("coastal_s", "东南沿海干线", "hsr_backbone", "厦门", "深圳"),
    ("chengkun", "成昆西南干线", "regional_rail", "成都", "昆明"),
    ("qingzang", "青藏雪域天路", "regional_rail", "西宁", "拉萨"),
    ("chuanzang", "川藏横断通道", "regional_rail", "成都", "拉萨"),
    ("jingbao", "京包塞北干线", "regional_rail", "北京", "呼和浩特"),
    ("guiguang", "贵广山水快线", "regional_rail", "贵阳", "广州"),
    ("qiongzhou", "南国暖冬快线", "regional_rail", "广州", "海口"),
)

_PREF_SUFFIXES = (
    "布依族苗族自治州", "苗族侗族自治州", "土家族苗族自治州", "哈尼族彝族自治州",
    "壮族苗族自治州", "傣族景颇族自治州", "藏族羌族自治州", "白族自治州",
    "傣族自治州", "彝族自治州", "藏族自治州", "朝鲜族自治州", "蒙古族自治州",
    "哈萨克自治州", "回族自治州", "自治州", "地区", "盟", "市",
)
_TOWN_SUFFIXES = ("自治县", "自治旗", "林区", "特区", "县", "市", "区", "旗")


def _clamp(v: float, lo: float = 0.0, hi: float = 10.0) -> float:
    return max(lo, min(hi, v))


def _r1(v: float | None) -> float | None:
    return round(float(v), 1) if v is not None and math.isfinite(v) else None


def _clean_city_label(city_name: str | None, county_name: str, is_town: bool = False) -> str:
    s = county_name if is_town else (city_name or county_name)
    for suf in (_TOWN_SUFFIXES if is_town else _PREF_SUFFIXES):
        if len(s) > len(suf) + 1 and s.endswith(suf):
            return s[:-len(suf)]
    return s


def modulate_sparse_topography(
    m: dict[str, Any], lng: float, lat: float, river_edges: int,
) -> dict[str, Any]:
    """Add smooth deterministic micro-relief to sparse western IDW hexes so ridges/valleys/snowlines read crisply."""
    elev = m.get("elevation")
    relief = m.get("relief")
    if elev is None or relief is None:
        return m
    # Deterministic smooth 2D mountain-ridge harmonic (wavelength ~1.4-2.8 deg)
    wave = (
        0.55 * math.sin(lng * 2.15 + lat * 1.35)
        + 0.30 * math.cos(lng * 3.8 - lat * 2.6)
        + 0.15 * math.sin((lng + lat) * 5.2)
    )
    out = dict(m)
    # River valleys incise slightly downward; high plateaus/mountains express ridges & snowlines
    river_cut = -260.0 if (river_edges > 0 and elev > 900) else (-70.0 if river_edges > 0 else 0.0)
    elev_amp = min(460.0, max(60.0, elev * 0.11 + relief * 0.45))
    new_elev = max(0.0, elev + wave * elev_amp + river_cut)
    new_relief = max(10.0, relief * (1.0 + 0.38 * wave) + (85.0 if river_edges > 0 and elev > 1500 else 0.0))
    out["elevation"] = int(round(new_elev))
    out["relief"] = int(round(new_relief))
    if out.get("tempAnnual") is not None:
        # Standard atmospheric lapse rate (-6°C per 1000m elevation delta)
        lapse = -0.006 * (new_elev - elev)
        out["tempAnnual"] = round(float(out["tempAnnual"]) + lapse, 1)
    return out


def classify_farmland(
    terrain: str, feature: str, m: dict[str, Any], river_edges: int,
) -> bool:
    if terrain not in ("grassland", "plains") or feature != "none":
        return False
    elev = m.get("elevation") if m.get("elevation") is not None else 9999
    precip = m.get("precip") if m.get("precip") is not None else 0
    t_ann = m.get("tempAnnual") if m.get("tempAnnual") is not None else -10
    comfort = m.get("comfortDays") if m.get("comfortDays") is not None else 0
    pop = m.get("population") or 0
    if elev > 800 or precip < 470 or t_ann < 3.5:
        return False
    return bool(river_edges > 0 or pop >= 120000 or comfort >= 115 or precip >= 720)


def classify_terrain(m: dict[str, Any], lat: float) -> str:
    elev = m.get("elevation") or 0.0
    relief = m.get("relief") or 0.0
    precip = m.get("precip") if m.get("precip") is not None else 600.0
    t_ann = m.get("tempAnnual") if m.get("tempAnnual") is not None else 12.0
    t_jan = m.get("tempJan") if m.get("tempJan") is not None else 0.0

    if elev >= 4450 or (elev >= 3900 and t_ann <= -1.2):
        return "snow"
    if relief >= 440 or (elev >= 3100 and relief >= 270):
        return "mountain"
    if elev >= 2350:
        return "plateau"
    if precip < 215 and elev < 2350:
        return "desert"
    if precip >= 620 and t_ann >= 9.8 and relief < 220:
        return "grassland"
    if relief >= 165 or (elev >= 800 and relief >= 105):
        return "hills"
    if t_ann < 1.8 or (lat >= 48.0 and t_jan < -19.5):
        return "tundra"
    return "plains"


def classify_feature(
    terrain: str, m: dict[str, Any], province: str | None,
    lat: float, river_edges: int, has_lake: bool,
) -> str:
    if terrain in ("ocean", "coast", "snow"):
        return "none"
    precip = m.get("precip") if m.get("precip") is not None else 600.0
    t_ann = m.get("tempAnnual") if m.get("tempAnnual") is not None else 12.0
    t_jan = m.get("tempJan") if m.get("tempJan") is not None else 0.0
    relief = m.get("relief") or 0.0
    elev = m.get("elevation") or 0.0
    pop = m.get("population") or 0.0

    if terrain == "desert":
        return "oasis" if ((river_edges > 0 and pop >= 60000) or (pop >= 320000 and precip >= 75)) else "none"
    if has_lake and elev < 600:
        return "marsh"
    if lat <= 24.4 and precip >= 1250 and t_jan >= 11.5 and terrain in ("grassland", "hills", "plains"):
        return "rainforest"
    if province in ("广西壮族自治区", "贵州省", "云南省", "湖南省") and relief >= 110 and precip >= 900 and terrain in ("hills", "mountain", "grassland"):
        return "karst"
    if province in ("四川省", "重庆市", "浙江省", "福建省", "江西省", "湖南省", "安徽省") and precip >= 950 and t_ann >= 13.5 and terrain in ("hills", "grassland"):
        return "bamboo"
    if elev < 75 and river_edges > 0 and province in ("黑龙江省", "湖北省", "江西省", "江苏省", "安徽省") and precip >= 520:
        if (m.get("scenic4a") or 0) <= 1 and pop < 350000:
            return "marsh"
    if (terrain in ("hills", "tundra") and precip >= 460) or (terrain == "mountain" and precip >= 580 and elev < 3500):
        return "forest"
    if lat >= 44.0 and precip >= 450 and terrain in ("plains", "hills"):
        return "forest"
    return "none"


def pick_resource(tile: dict[str, Any], m: dict[str, Any] | None) -> str | None:
    q, r = tile["q"], tile["r"]
    h = abs((q * 73856093) ^ (r * 19349663)) % 100
    if not tile["isLand"]:
        return "fish" if tile["terrain"] == "coast" and h < 14 else None
    if m is None:
        return None
    prov = tile.get("province") or ""
    gi, fh = m.get("giProducts") or 0, m.get("foodHeritage") or 0
    terrain, feature = tile["terrain"], tile["feature"]
    if gi < 2 and fh < 1 and h >= 14:
        return None
    if h >= 34:
        return None
    if prov in ("江西省", "福建省") and gi >= 2 and h < 18:
        return "porcelain"
    if prov in ("江苏省", "浙江省", "四川省") and terrain == "grassland" and h < 22:
        return "silk"
    if feature == "bamboo" or (prov in ("福建省", "浙江省", "云南省", "安徽省", "四川省") and terrain == "hills" and h < 22):
        return "tea"
    if prov in ("四川省", "重庆市", "贵州省", "湖南省") and (fh >= 1 or gi >= 3) and h < 22:
        return "spices"
    if prov in ("海南省", "广东省", "广西壮族自治区", "台湾省", "福建省") and terrain in ("grassland", "hills") and h < 24:
        return "citrus"
    if prov in ("新疆维吾尔自治区", "青海省", "西藏自治区") and terrain in ("mountain", "plateau", "desert"):
        return "jade" if h < 8 else None
    if prov in ("内蒙古自治区", "新疆维吾尔自治区", "甘肃省") and terrain in ("plains", "tundra", "hills") and h < 18:
        return "horses"
    if prov in ("贵州省", "四川省", "山西省", "宁夏回族自治区", "山东省") and h < 16:
        return "wine"
    if terrain == "grassland" and (m.get("precip") or 0) >= 650 and h < 28:
        return "rice"
    if terrain == "plains" and h < 24:
        return "wheat"
    return None


def compute_tile_yields(
    m: dict[str, Any], terrain: str, river_edges: int,
    adjacent_coast: bool, wonder_bonus: dict[str, float] | None = None,
) -> dict[str, float]:
    sc_clim = m.get("scoreClimate") if m.get("scoreClimate") is not None else 50.0
    sc_med = m.get("scoreMedical") if m.get("scoreMedical") is not None else 40.0
    sc_tr = m.get("scoreTransport") if m.get("scoreTransport") is not None else 40.0
    sc_cost = m.get("scoreCost") if m.get("scoreCost") is not None else 55.0
    sc_liv = m.get("scoreLivability") if m.get("scoreLivability") is not None else 45.0
    sc_safe = m.get("scoreSafety") if m.get("scoreSafety") is not None else 60.0
    lying = m.get("lyingIndex") if m.get("lyingIndex") is not None else 50.0

    comfort = m.get("comfortDays") if m.get("comfortDays") is not None else 120.0
    precip = m.get("precip") if m.get("precip") is not None else 600.0
    pm25 = m.get("pm25") if m.get("pm25") is not None else 35.0
    gdp, gdp_pc = m.get("gdp") or 0.0, m.get("gdpPc") or 55000.0
    scenic5a, scenic4a = m.get("scenic5a") or 0, m.get("scenic4a") or 0
    heritage, villages = m.get("heritage") or 0, m.get("villages") or 0
    gi, fh, relief = m.get("giProducts") or 0, m.get("foodHeritage") or 0, m.get("relief") or 0.0

    water_bonus = (0.7 if river_edges > 0 else 0.0) + (0.4 if 550 <= precip <= 1700 else (-0.6 if precip < 200 else 0.0))
    food = 0.055 * sc_clim + 0.012 * min(comfort, 260) + (1.0 - min(pm25, 70) / 70.0) * 1.2 + water_bonus
    prod = 0.048 * sc_tr + math.log10(max(gdp, 10.0)) * 1.45 + (0.4 if terrain == "hills" else 0.0)
    gold = min(gdp_pc / 25000.0, 5.5) + 0.036 * sc_cost + (0.8 if adjacent_coast else 0.0) + (0.4 if river_edges > 0 else 0.0)
    science = 0.052 * sc_med + 0.030 * sc_liv + min(gdp_pc / 80000.0, 1.8)
    cult_raw = (
        math.log1p(heritage) * 1.45 + scenic5a * 1.35 + math.log1p(scenic4a) * 0.85
        + math.log1p(villages) * 0.7 + math.log1p(gi + fh * 2) * 0.65
    )
    culture = 1.2 + cult_raw * 0.85
    appeal = (
        0.045 * lying + 0.025 * sc_safe + (1.0 - min(pm25, 75) / 75.0) * 1.6
        + (0.7 if adjacent_coast else 0.0) + (0.5 if river_edges > 0 else 0.0)
        + (0.6 if relief >= 200 else 0.0) + min(scenic5a * 0.6, 1.4)
    )
    vals = {"food": food, "production": prod, "gold": gold, "science": science, "culture": culture, "appeal": appeal}
    if wonder_bonus:
        for k, b in wonder_bonus.items():
            if k in vals:
                vals[k] += float(b) * 0.6
    return {k: round(_clamp(v, 0.5, 10.0), 1) for k, v in vals.items()}


def parse_tags(raw: Any) -> list[str]:
    if isinstance(raw, list):
        return [str(x) for x in raw if x]
    if isinstance(raw, str) and raw:
        try:
            arr = json.loads(raw)
            return [str(x) for x in arr if isinstance(x, str)] if isinstance(arr, list) else []
        except ValueError:
            return []
    return []


def _derive_districts(row: dict[str, Any], yields: dict[str, float], adj_coast: bool, tier: str) -> list[str]:
    scored: list[tuple[float, str]] = []
    if (row.get("tertiary_hospitals") or 0) >= 2 or (row.get("score_medical") or 0) >= 72 or yields["science"] >= 7.0:
        scored.append((yields["science"] + (row.get("tertiary_hospitals") or 0) * 0.4, "campus"))
    if (row.get("gdp_pc_county") or row.get("gdp_pc_city") or 0) >= 75000 or yields["gold"] >= 6.8:
        scored.append((yields["gold"] + 0.5, "commercial"))
    if (row.get("gdp_county") or 0) >= 500 or (row.get("hsr_distance_km") or 999) <= 15:
        scored.append((yields["production"] + 0.3, "industrial"))
    if (row.get("heritage_count") or 0) >= 3 or (row.get("scenic_5a") or 0) >= 1 or yields["culture"] >= 6.2:
        scored.append((yields["culture"] + 0.4, "theater"))
    if adj_coast:
        scored.append((7.8 if tier in ("capital", "metropolis") else 6.6, "harbor"))
    if (row.get("score_climate") or 0) >= 74 or (row.get("lying_index") or 0) >= 72 or yields["appeal"] >= 7.2:
        scored.append((yields["appeal"] + 0.3, "preserve"))
    if (row.get("traditional_villages") or 0) >= 10 or (row.get("heritage_count") or 0) >= 6:
        scored.append((yields["culture"] + 0.2, "holy_site"))
    if (row.get("airport_distance_km") or 999) <= 32 and tier in ("capital", "metropolis"):
        scored.append((6.9, "aerodrome"))

    scored.sort(key=lambda x: (-x[0], x[1]))
    limit = 4 if tier == "capital" else (3 if tier == "metropolis" else 2)
    out = [d for _, d in scored][:limit]
    return out or ["preserve" if yields["appeal"] >= yields["production"] else "commercial"]


def _derive_epithet(name: str, row: dict[str, Any], tags: list[str], adj_coast: bool) -> str:
    if name in FAMOUS_EPITHETS:
        return FAMOUS_EPITHETS[name]
    if tags:
        return tags[0]
    if adj_coast and (row.get("score_cost") or 0) >= 65:
        return "低成本滨海慢城"
    if (row.get("temp_jan") or 0) >= 14.0:
        return "暖冬避寒秘境"
    if (row.get("temp_jul") or 30) <= 22.0 and (row.get("elevation_m") or 0) >= 1200:
        return "高原清凉夏都"
    if (row.get("scenic_5a") or 0) >= 1 and (row.get("heritage_count") or 0) >= 3:
        return "山水人文名城"
    if (row.get("cost_tier") or "") == "低成本" and (row.get("lying_index") or 0) >= 65:
        return "低成本躺平港"
    cluster = row.get("cluster_name") or ""
    return cluster.replace("型", "之城") if cluster else "华夏宜居名城"


def select_cities(
    counties: list[dict[str, Any]],
    county_hex: dict[str, tuple[int, int]],
    tiles_by_qr: dict[tuple[int, int], dict[str, Any]],
    coast_adj_set: set[tuple[int, int]],
) -> list[dict[str, Any]]:
    """Select ~250-290 balanced, non-overlapping cities across all 31 provinces."""
    by_pref: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for c in counties:
        prov = c.get("province_name") or ""
        cname = prov if prov in MUNICIPALITIES else (c.get("city_name") or c["name"])
        by_pref.setdefault((prov, cname), []).append(c)

    def rep_score(c: dict[str, Any]) -> tuple[int, float, float]:
        pop = float(c.get("population") or c.get("pop_census7") or 0)
        gdp = float(c.get("gdp_county") or 0)
        hosp = float(c.get("tertiary_hospitals") or 0)
        return (1 if c.get("type") == "市辖区" else 0, pop + gdp * 350.0 + hosp * 250000.0, float(c.get("lying_index") or 0))

    candidates: list[tuple[int, float, str, dict[str, Any], str]] = []
    used_codes: set[str] = set()
    for (prov, city_name), group in sorted(by_pref.items()):
        rep = max(group, key=rep_score)
        tier, prio = ("capital", 0) if city_name in CAPITAL_CITY_NAMES else (("metropolis", 1) if city_name in METROPOLIS_CITY_NAMES else ("city", 2))
        total_pop = sum(float(x.get("population") or x.get("pop_census7") or 0) for x in group)
        rank_val = total_pop * 1e-6 + float(rep.get("lying_index") or 50) * 0.08 + float(rep.get("scenic_5a") or 0) * 3.0
        candidates.append((prio, -rank_val, tier, rep, _clean_city_label(city_name, rep["name"], False)))
        used_codes.add(rep["code"])

    town_pool = sorted(
        (c for c in counties if c["code"] not in used_codes and c.get("type") != "市辖区"),
        key=lambda c: -(
            float(c.get("lying_index") or 0) * 1.15
            + (12.0 if c.get("is_pareto") == 1 else 0.0)
            + float(c.get("scenic_5a") or 0) * 9.0
            + float(c.get("heritage_count") or 0) * 1.2
            + float(c.get("traditional_villages") or 0) * 0.25
        ),
    )
    for c in town_pool[:340]:
        rank_val = float(c.get("lying_index") or 0) + (10.0 if c.get("is_pareto") == 1 else 0.0) + float(c.get("scenic_5a") or 0) * 6.0
        candidates.append((3, -rank_val, "town", c, _clean_city_label(c.get("city_name"), c["name"], True)))

    candidates.sort(key=lambda x: (x[0], x[1], x[3]["code"]))

    occupied_qr: set[tuple[int, int]] = set()
    used_names: set[str] = set()
    cities: list[dict[str, Any]] = []
    tier_counts: Counter[str] = Counter()

    for _, _, tier, row, label in candidates:
        qr = county_hex.get(row["code"])
        if qr is None or qr in occupied_qr or label in used_names:
            continue
        if tier == "town" and any(hex_distance(qr, oqr) < 2 for oqr in occupied_qr):
            continue
        if (tier == "city" and tier_counts["city"] >= 195) or (tier == "town" and tier_counts["town"] >= 95):
            continue
        tile = tiles_by_qr[qr]
        tile_yields = tile["yields"]
        if tile_yields is None:
            continue

        pop = float(row.get("population") or row.get("pop_census7") or 300000)
        prov_key = row.get("province_name") or ""
        cname_key = prov_key if prov_key in MUNICIPALITIES else (row.get("city_name") or row["name"])
        pref_group = by_pref.get((prov_key, cname_key), [row])
        eff_pop = sum(float(x.get("population") or x.get("pop_census7") or 0) for x in pref_group) if tier != "town" else pop
        civ_pop = int(round(_clamp((math.log10(max(eff_pop, 50000.0)) - 4.5) * 8.2, 2, 25)))
        if tier == "capital":
            civ_pop = max(civ_pop, 10)
        elif tier == "metropolis":
            civ_pop = max(civ_pop, 8)

        adj_coast = qr in coast_adj_set
        tags = parse_tags(row.get("insight_tags"))
        cities.append({
            "code": row["code"],
            "name": label,
            "fullName": row["name"],
            "province": prov_key or tile.get("province") or "",
            "hexQ": qr[0],
            "hexR": qr[1],
            "lat": round(float(row["lat"]), 3),
            "lng": round(float(row["lng"]), 3),
            "tier": tier,
            "civPop": civ_pop,
            "districts": _derive_districts(row, tile_yields, adj_coast, tier),
            "yields": dict(tile_yields),
            "metrics": {
                "lyingIndex": _r1(row.get("lying_index")),
                "housingPrice": _r1(row.get("housing_price_county") or row.get("housing_price_city")),
                "gdpPc": _r1(row.get("gdp_pc_county") or row.get("gdp_pc_city")),
                "population": int(round(eff_pop)) if eff_pop > 0 else None,
                "tempJan": _r1(row.get("temp_jan")),
                "tempJul": _r1(row.get("temp_jul")),
                "comfortDays": _r1(row.get("comfort_days")),
                "pm25": _r1(row.get("pm25_annual") or row.get("pm25_chap")),
                "hsrKm": _r1(row.get("hsr_distance_km")),
                "hospitalKm": _r1(row.get("tertiary_hospital_km")),
                "elevation": _r1(row.get("elevation_m")),
                "scenic5a": int(row.get("scenic_5a") or 0),
                "heritage": int(row.get("heritage_count") or 0),
                "scoreClimate": _r1(row.get("score_climate")),
                "scoreMedical": _r1(row.get("score_medical")),
                "scoreTransport": _r1(row.get("score_transport")),
                "scoreCost": _r1(row.get("score_cost")),
                "scoreLivability": _r1(row.get("score_livability")),
                "scoreSafety": _r1(row.get("score_safety")),
            },
            "clusterId": row.get("cluster_id"),
            "clusterName": row.get("cluster_name"),
            "epithet": _derive_epithet(label, row, tags, adj_coast),
            "tags": tags[:4],
        })
        occupied_qr.add(qr)
        used_names.add(label)
        tier_counts[tier] += 1
        tile["cityId"] = row["code"]

    return cities


def build_corridors(
    cities: list[dict[str, Any]],
    tiles_by_qr: dict[tuple[int, int], dict[str, Any]],
    land_set: set[tuple[int, int]],
) -> list[dict[str, Any]]:
    by_name = {c["name"]: c for c in cities}
    hsr_cost = {qr: float((t["metrics"] or {}).get("hsrKm") or 120.0) for qr, t in tiles_by_qr.items() if t["isLand"]}
    corridors: list[dict[str, Any]] = []
    for cid, cname, kind, src_name, dst_name in CORRIDOR_DEFS:
        src, dst = by_name.get(src_name), by_name.get(dst_name)
        if not src or not dst:
            continue
        path = find_land_corridor_path((src["hexQ"], src["hexR"]), (dst["hexQ"], dst["hexR"]), land_set, hsr_cost)
        hsr_vals = [
            float((tiles_by_qr[(q, r)]["metrics"] or {}).get("hsrKm"))
            for q, r in path
            if (q, r) in tiles_by_qr and (tiles_by_qr[(q, r)]["metrics"] or {}).get("hsrKm") is not None
        ]
        corridors.append({
            "id": cid, "name": cname, "kind": kind,
            "fromCityCode": src["code"], "toCityCode": dst["code"],
            "path": path,
            "avgHsrKm": round(sum(hsr_vals) / len(hsr_vals), 1) if hsr_vals else 0.0,
        })
    return corridors


def compute_lens_scales(tiles: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    lens_extractors: dict[str, tuple[str, bool, Any]] = {
        "livability": ("分", True, lambda t: (t["metrics"] or {}).get("lyingIndex")),
        "climate": ("分", True, lambda t: (t["metrics"] or {}).get("scoreClimate")),
        "gold": ("元", True, lambda t: (t["metrics"] or {}).get("gdpPc")),
        "housing": ("元/㎡", False, lambda t: (t["metrics"] or {}).get("housingPrice")),
        "culture": ("产值", True, lambda t: (t["yields"] or {}).get("culture")),
        "transport": ("分", True, lambda t: (t["metrics"] or {}).get("scoreTransport")),
        "medical": ("分", True, lambda t: (t["metrics"] or {}).get("scoreMedical")),
        "safety": ("分", True, lambda t: (t["metrics"] or {}).get("scoreSafety")),
        "population": ("万人", True, lambda t: ((t["metrics"] or {}).get("population") or 0) / 10000.0 if (t["metrics"] or {}).get("population") else None),
    }

    def pct(vals: list[float], p: float) -> float:
        return round(vals[max(0, min(len(vals) - 1, int(round((len(vals) - 1) * p))))], 1)

    scales: dict[str, dict[str, Any]] = {}
    for lid, (unit, hib, fn) in lens_extractors.items():
        vals = sorted(float(v) for t in tiles if t["isLand"] and (v := fn(t)) is not None and math.isfinite(float(v)))
        scales[lid] = (
            {"min": round(vals[0], 1), "p10": pct(vals, 0.1), "p50": pct(vals, 0.5), "p90": pct(vals, 0.9), "max": round(vals[-1], 1), "unit": unit, "higherIsBetter": hib}
            if vals else {"min": 0.0, "p10": 0.0, "p50": 50.0, "p90": 100.0, "max": 100.0, "unit": unit, "higherIsBetter": hib}
        )
    return scales


def summarize_provinces(
    tiles: list[dict[str, Any]], cities: list[dict[str, Any]], proj: ChinaAlbers,
) -> list[dict[str, Any]]:
    _ = proj
    by_prov: dict[str, list[dict[str, Any]]] = {}
    for t in tiles:
        if t["isLand"] and t.get("province"):
            by_prov.setdefault(t["province"], []).append(t)
    city_counts = Counter(c["province"] for c in cities)
    y_keys = ("food", "production", "gold", "science", "culture", "appeal")

    summaries: list[dict[str, Any]] = []
    for prov, group in sorted(by_prov.items()):
        avg_lat = sum(t["lat"] for t in group) / len(group)
        avg_lng = sum(t["lng"] for t in group) / len(group)
        center_t = min(group, key=lambda t: (t["lat"] - avg_lat) ** 2 + (t["lng"] - avg_lng) ** 2)
        lying_vals = [float(t["metrics"]["lyingIndex"]) for t in group if t["metrics"] and t["metrics"].get("lyingIndex") is not None]
        avg_y = {
            k: round(sum(vs) / len(vs), 1) if (vs := [float(t["yields"][k]) for t in group if t["yields"] and t["yields"].get(k) is not None]) else 0.0
            for k in y_keys
        }
        summaries.append({
            "name": prov, "shortName": PROVINCE_SHORT.get(prov, prov[:2]),
            "centerQ": center_t["q"], "centerR": center_t["r"],
            "tileCount": len(group), "cityCount": int(city_counts.get(prov, 0)),
            "avgLyingIndex": round(sum(lying_vals) / len(lying_vals), 1) if lying_vals else None,
            "avgYields": avg_y,
        })
    return summaries
