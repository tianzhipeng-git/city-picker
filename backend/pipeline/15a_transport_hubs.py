"""管道 15a: 全国铁路枢纽能级与民航机场吞吐量能级数据生成.

复用 data/raw/rail_medical/ (GTFS + 12306) 与 data/raw/airports.csv，
并拉取缓存中国民航局 2025 年全国民用运输机场生产统计公报与中文维基机场代码表，
输出:
  - data/processed/rail_hub_stats.json
  - data/processed/airport_hub_stats.json
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, DB_PATH  # noqa: E402
from app.geo import haversine_km  # noqa: E402

RAW_DIR = DATA_DIR / "raw"
RAIL_RAW_DIR = RAW_DIR / "rail_medical"
RAIL_OUT_PATH = DATA_DIR / "processed" / "rail_hub_stats.json"
AIRPORT_OUT_PATH = DATA_DIR / "processed" / "airport_hub_stats.json"

UA = "CityPickerBot/0.2 (https://github.com/tianzhipeng/city_picker; tianzhipeng@users.noreply.github.com)"
URL_CAAC_2025_XLSX = "https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202602/P020260226360830390937.xlsx"
URL_ZH_WIKI_API = "https://zh.wikipedia.org/w/api.php"
URL_OURAIRPORTS = "https://ourairports.com/data/airports.csv"

PT_RE = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")

PROVINCIAL_CAPITALS = {
    "北京", "天津", "上海", "重庆",
    "石家庄", "太原", "呼和浩特", "沈阳", "长春", "哈尔滨",
    "南京", "杭州", "合肥", "福州", "南昌", "济南", "郑州",
    "武汉", "长沙", "广州", "南宁", "海口", "成都", "贵阳",
    "昆明", "拉萨", "西安", "兰州", "西宁", "银川", "乌鲁木齐",
}

# CAAC 公报简称与维基/OurAirports 存在命名差异的少量显式映射
CAAC_IATA_OVERRIDES = {
    "厦门/高崎": "XMN",
    "呼和浩特/白塔": "HET",
    "大兴安岭/鄂伦春": "JGD",
    "三沙/永兴": "YXG",
}


def parse_xlsx_bytes(content: bytes) -> list[list[str]]:
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(content)) as zf:
        ss = (
            ["".join(si.itertext()) for si in ET.fromstring(zf.read("xl/sharedStrings.xml"))]
            if "xl/sharedStrings.xml" in zf.namelist()
            else []
        )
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
                vals.append(
                    ss[int(v.text)]
                    if (c.attrib.get("t") == "s" and v is not None)
                    else (v.text if v is not None else "")
                )
            rows_out.append(vals)
        return rows_out


def load_counties_coord() -> list[dict]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            "SELECT code, name, city_name, province_name, lat, lng "
            "FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def build_rail_hub_stats(counties_coord: list[dict]) -> dict:
    """Compute per-station HSR/rail volume, direct city/capital connectivity, tier and hub_weight."""
    city_pts: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for c in counties_coord:
        ppts = [
            (x["lat"], x["lng"])
            for x in counties_coord
            if x["province_name"] == c["province_name"]
            and (c["city_name"] == "市辖区" or x["city_name"] == c["city_name"])
        ]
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

    # 1. Load 12306 domestic passenger station whitelist
    st_12306: dict[str, dict] = {}
    for item in (RAIL_RAW_DIR / "12306_station_name.js").read_text().split("@")[1:]:
        cols = item.split("|")
        if len(cols) >= 10 and not cols[8] and not cols[9]:
            st_12306[cols[2]] = {"name": cols[1], "telecode": cols[2], "city": cols[7]}

    # 2. Load GTFS feed + trips + stop_times
    feed_ver = next(csv.DictReader((RAIL_RAW_DIR / "feed_info.txt").open()))["feed_version"]
    stops = {
        r["stop_id"]: (r["stop_name"], float(r["stop_lat"]), float(r["stop_lon"]))
        for r in csv.DictReader((RAIL_RAW_DIR / "stops.txt").open())
    }
    trips = {
        r["trip_id"]: r["trip_short_name"]
        for r in csv.DictReader((RAIL_RAW_DIR / "trips.txt").open())
    }

    stop_g_trains: dict[str, set[str]] = defaultdict(set)
    stop_dc_trains: dict[str, set[str]] = defaultdict(set)
    stop_all_trains: dict[str, set[str]] = defaultdict(set)
    hsr_trip_stops: dict[str, set[str]] = defaultdict(set)

    for r in csv.DictReader((RAIL_RAW_DIR / "stop_times.txt").open()):
        t = trips.get(r["trip_id"], "")
        if not t:
            continue
        sid = r["stop_id"]
        stop_all_trains[sid].add(t)
        p = t[0]
        if p == "G":
            stop_g_trains[sid].add(t)
            hsr_trip_stops[r["trip_id"]].add(sid)
        elif p in ("D", "C"):
            stop_dc_trains[sid].add(t)
            hsr_trip_stops[r["trip_id"]].add(sid)

    # Map GTFS stop_id -> 12306 city (for direct_cities / direct_capitals)
    name_to_12306_city = {v["name"]: v["city"] for v in st_12306.values()}
    stop_city: dict[str, str] = {}
    for sid, (sname, _, _) in stops.items():
        if sid in st_12306:
            stop_city[sid] = st_12306[sid]["city"]
        elif sname in name_to_12306_city:
            stop_city[sid] = name_to_12306_city[sname]

    # Precompute reachable cities & capitals per GTFS stop_id over G/D/C trips
    stop_reach_cities: dict[str, set[str]] = defaultdict(set)
    for _, sids in hsr_trip_stops.items():
        trip_cities = {stop_city[s] for s in sids if s in stop_city and stop_city[s]}
        for s in sids:
            stop_reach_cities[s].update(trip_cities)

    # 3. Coordinate resolution (identical priority to 14_fetch_rail_medical.py)
    name_to_gtfs = {v[0]: (k, v[1], v[2]) for k, v in stops.items()}
    coords_csv = {
        r["station_name"]: (float(r["lat"]), float(r["lon"]))
        for r in csv.DictReader((RAIL_RAW_DIR / "gtfs_coordinates.csv").open())
    }
    wd_by_tele: dict[str, tuple[float, float]] = {}
    wd_by_name: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for b in json.loads((RAIL_RAW_DIR / "wikidata_cn_stations.json").read_text()):
        if "coord" not in b or not (m := PT_RE.search(b["coord"]["value"])):
            continue
        lon, lat = float(m.group(1)), float(m.group(2))
        for k in ("tele1", "tele2"):
            if k in b and len(b[k]["value"]) == 3:
                wd_by_tele[b[k]["value"].upper()] = (lat, lon)
        if "zh" in b:
            wd_by_name[b["zh"]["value"].removesuffix("站").removesuffix("火车站")].append((lat, lon))

    raw_stations: list[dict] = []
    for tele, info in st_12306.items():
        nm, city = info["name"], info["city"]
        lat = lon = gtfs_sid = None
        if tele in stops and 17.5 <= stops[tele][1] <= 54.0 and 73.0 <= stops[tele][2] <= 135.5:
            _, lat, lon = stops[tele]
            gtfs_sid = tele
        elif nm in name_to_gtfs and near_city(name_to_gtfs[nm][1], name_to_gtfs[nm][2], city):
            gtfs_sid, lat, lon = name_to_gtfs[nm]
        elif tele in wd_by_tele and near_city(*wd_by_tele[tele], city):
            lat, lon = wd_by_tele[tele]
        elif nm in coords_csv and near_city(*coords_csv[nm], city):
            lat, lon = coords_csv[nm]
        elif valid := [pt for pt in wd_by_name.get(nm, []) if near_city(*pt, city)]:
            lat, lon = valid[0]
        if lat is None or lon is None:
            continue

        sid = gtfs_sid or tele
        n_total = len(stop_all_trains.get(sid, set()))
        if n_total == 0:
            continue
        n_g = len(stop_g_trains.get(sid, set()))
        n_dc = len(stop_dc_trains.get(sid, set()))
        n_hsr = n_g + n_dc
        reach = stop_reach_cities.get(sid, set()) - ({city} if city else set())
        direct_cities = len(reach)
        direct_capitals = len(reach & PROVINCIAL_CAPITALS)

        raw_stations.append({
            "id": tele,
            "name": f"{nm}站",
            "city": city,
            "lat": round(lat, 6),
            "lng": round(lon, 6),
            "is_hsr": n_hsr > 0,
            "daily_g_trains": n_g,
            "daily_dc_trains": n_dc,
            "daily_hsr_trains": n_hsr,
            "daily_total_trains": n_total,
            "direct_cities": direct_cities,
            "direct_capitals": direct_capitals,
        })

    # 4. Compute station_tier (1..4) and continuous hub_weight in (0, 1]
    hsr_list = [s for s in raw_stations if s["is_hsr"]]
    max_hsr_w_trains = max(s["daily_g_trains"] + 0.65 * s["daily_dc_trains"] for s in hsr_list)
    max_cities = max(s["direct_cities"] for s in hsr_list)
    max_caps = max(s["direct_capitals"] for s in hsr_list)
    max_conv_trains = max(
        (s["daily_total_trains"] for s in raw_stations if not s["is_hsr"]), default=1
    )

    for s in raw_stations:
        if s["is_hsr"]:
            w_trains = s["daily_g_trains"] + 0.65 * s["daily_dc_trains"]
            comp_trains = math.log1p(w_trains) / math.log1p(max_hsr_w_trains)
            comp_cities = math.log1p(s["direct_cities"]) / math.log1p(max_cities) if max_cities else 0.0
            comp_caps = s["direct_capitals"] / max_caps if max_caps else 0.0
            hw = 0.55 * comp_trains + 0.30 * comp_cities + 0.15 * comp_caps
            hw = max(0.12, min(1.0, hw))
            if (s["daily_hsr_trains"] >= 200 and s["direct_capitals"] >= 15) or s["daily_hsr_trains"] >= 400:
                tier = 4
            elif s["daily_hsr_trains"] >= 60 and s["direct_cities"] >= 50:
                tier = 3
            elif s["daily_hsr_trains"] >= 15 or s["direct_cities"] >= 15:
                tier = 2
            else:
                tier = 1
        else:
            comp_conv = math.log1p(s["daily_total_trains"]) / math.log1p(max_conv_trains)
            hw = max(0.10, min(0.75, 0.10 + 0.65 * comp_conv))
            tier = 2 if s["daily_total_trains"] >= 30 else 1

        s["station_tier"] = tier
        s["hub_weight"] = round(hw, 4)

    raw_stations.sort(key=lambda s: (-s["hub_weight"], -s["daily_total_trains"], s["id"]))

    return {
        "meta": {
            "gtfs_feed_version": feed_ver,
            "active_rail_count": len(raw_stations),
            "hsr_station_count": len(hsr_list),
            "tier_counts": dict(sorted(Counter(s["station_tier"] for s in raw_stations).items())),
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "stations": raw_stations,
    }


def ensure_airport_raw_cache() -> tuple[Path, Path, Path]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    oa_path = RAW_DIR / "airports.csv"
    caac_path = RAW_DIR / "airports_caac_2025.xlsx"
    wiki_path = RAW_DIR / "wiki_cn_airports.wikitext"

    with httpx.Client(headers={"User-Agent": UA}, timeout=60, follow_redirects=True) as client:
        if not oa_path.exists():
            r = client.get(URL_OURAIRPORTS, timeout=120)
            r.raise_for_status()
            oa_path.write_text(r.text)
        if not caac_path.exists():
            r = client.get(URL_CAAC_2025_XLSX, headers={"User-Agent": "Mozilla/5.0"})
            r.raise_for_status()
            caac_path.write_bytes(r.content)
        if not wiki_path.exists():
            r = client.get(
                URL_ZH_WIKI_API,
                params={
                    "action": "parse",
                    "page": "中华人民共和国机场列表",
                    "prop": "wikitext",
                    "redirects": "1",
                    "format": "json",
                },
            )
            r.raise_for_status()
            wiki_path.write_text(r.json()["parse"]["wikitext"]["*"])
    return oa_path, caac_path, wiki_path


def parse_zh_wiki_airports(wikitext: str) -> tuple[dict[str, dict], dict[str, dict]]:
    """Return (by_iata, by_icao) mapping to {'zh_name', 'city', 'iata', 'icao'}."""
    by_iata: dict[str, dict] = {}
    by_icao: dict[str, dict] = {}
    for line in wikitext.splitlines():
        if "||" not in line or not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.lstrip("|").split("||")]
        if len(cells) < 3:
            continue
        icao_m = re.search(r"\b(Z[A-Z]{3})\b", cells[1])
        iata_m = re.search(r"\b([A-Z]{3})\b", cells[2])
        if not icao_m and not iata_m:
            continue
        icao = icao_m.group(1) if icao_m else ""
        iata = iata_m.group(1) if iata_m else ""
        # Clean Chinese airport name from first cell
        c0 = re.sub(r"^.*?\|\s*", "", cells[0]) if "style=" in cells[0] else cells[0]
        c0 = c0.split("<br")[0]
        m_link = re.search(r"\[\[(?:[^\]|]+\|)?([^\]]+)\]\]", c0)
        zh_name = m_link.group(1).strip() if m_link else re.sub(r"<.*?>", "", c0).strip()
        zh_name = re.sub(r"\{\{.*?\}\}", "", zh_name).strip()
        # Extract city from last cell if present
        city = ""
        if len(cells) >= 10:
            cm = re.search(r"\[\[(?:[^\]|]+\|)?([^\]]+)\]\]", cells[-1])
            city = (cm.group(1) if cm else re.sub(r"<.*?>", "", cells[-1])).strip()
            city = re.sub(r"[省市区县]$", "", city)
        info = {"zh_name": zh_name, "city": city, "iata": iata, "icao": icao}
        if iata:
            by_iata[iata] = info
        if icao:
            by_icao[icao] = info
    return by_iata, by_icao


def parse_caac_2025(caac_path: Path) -> list[dict]:
    """Parse CAAC 2025 throughput ranking Excel into list of {'caac_name', 'pax_2025', 'pax_2024'}."""
    rows = parse_xlsx_bytes(caac_path.read_bytes())
    out: list[dict] = []
    for row in rows:
        if len(row) < 4:
            continue
        name = row[0].strip()
        if not name or name in ("机场", "合计") or name.startswith(("2025年", "注：", "注:")):
            continue
        rank_s = row[1].strip()
        if not rank_s.isdigit():
            continue
        pax_2025 = int(round(float(row[2]))) if row[2].strip() else 0
        pax_2024 = int(round(float(row[3]))) if row[3].strip() else 0
        out.append({"caac_name": name, "rank": int(rank_s), "pax_2025": pax_2025, "pax_2024": pax_2024})
    return out


def build_airport_hub_stats() -> dict:
    """Enrich OurAirports CN airports with official CAAC 2025 passenger throughput."""
    oa_path, caac_path, wiki_path = ensure_airport_raw_cache()
    wiki_by_iata, wiki_by_icao = parse_zh_wiki_airports(wiki_path.read_text())
    caac_rows = parse_caac_2025(caac_path)

    # Load all non-closed CN airports from OurAirports (plus XP-0003 Sansha Yongxing)
    cn_oa_all: list[dict] = []
    oa_by_iata: dict[str, dict] = {}
    oa_by_icao: dict[str, dict] = {}
    for r in csv.DictReader(io.StringIO(oa_path.read_text())):
        if r["type"] == "closed":
            continue
        if r["iso_country"] != "CN" and r["ident"] != "XP-0003":
            continue
        try:
            lat, lng = float(r["latitude_deg"]), float(r["longitude_deg"])
        except ValueError:
            continue
        if not (15.0 <= lat <= 54.0 and 73.0 <= lng <= 135.5):
            continue
        r["_lat"], r["_lng"] = lat, lng
        cn_oa_all.append(r)
        if r["ident"] == "XP-0003":
            oa_by_iata["YXG"] = r
        if r["iata_code"]:
            oa_by_iata[r["iata_code"].upper()] = r
        if r["icao_code"]:
            oa_by_icao[r["icao_code"].upper()] = r
        elif r["gps_code"]:
            oa_by_icao[r["gps_code"].upper()] = r

    # Build Chinese-name lookup over wiki entries that exist in OurAirports
    wiki_entries: list[tuple[str, str, dict]] = []
    for iata, info in wiki_by_iata.items():
        if iata in oa_by_iata:
            wiki_entries.append((info["zh_name"], iata, info))
    for icao, info in wiki_by_icao.items():
        if not info["iata"] and icao in oa_by_icao:
            wiki_entries.append((info["zh_name"], icao, info))

    def match_caac_to_oa(caac_name: str) -> tuple[dict | None, dict | None]:
        # 1. Explicit override table
        if code := CAAC_IATA_OVERRIDES.get(caac_name):
            if code in oa_by_iata:
                return oa_by_iata[code], wiki_by_iata.get(code)
            if code in oa_by_icao:
                return oa_by_icao[code], wiki_by_icao.get(code)
        # 2. Match tokens from "城市/机场名" against Chinese Wikipedia airport names
        parts = [p.strip() for p in caac_name.split("/") if p.strip()]
        city_tok = parts[0]
        ap_tok = parts[1] if len(parts) > 1 else parts[0]
        # Prefer exact both-token match
        for zh_nm, code, winfo in wiki_entries:
            if ap_tok in zh_nm and city_tok in zh_nm:
                oa = oa_by_iata.get(code) or oa_by_icao.get(code)
                return oa, winfo
        # Fallback: airport-specific token match (len >= 2)
        if len(ap_tok) >= 2:
            hits = [
                (oa_by_iata.get(code) or oa_by_icao.get(code), winfo)
                for zh_nm, code, winfo in wiki_entries
                if ap_tok in zh_nm
            ]
            if len(hits) == 1:
                return hits[0]
        return None, None

    matched_ids: set[str] = set()
    airports_out: list[dict] = []
    unmatched_caac: list[dict] = []

    for cr in caac_rows:
        oa, winfo = match_caac_to_oa(cr["caac_name"])
        if oa is None:
            unmatched_caac.append(cr)
            continue
        aid = (oa["iata_code"] or oa["icao_code"] or oa["ident"]).upper()
        if oa["ident"] == "XP-0003":
            aid = "YXG"
        if aid in matched_ids:
            continue
        matched_ids.add(aid)
        pax = cr["pax_2025"] if cr["pax_2025"] > 0 else cr["pax_2024"]
        src = "caac_2025" if cr["pax_2025"] > 0 else ("caac_2024" if cr["pax_2024"] > 0 else "caac_2025_zero")
        city = cr["caac_name"].split("/")[0]
        zh_name = (winfo["zh_name"] if winfo and winfo.get("zh_name") else f"{cr['caac_name'].replace('/', '')}机场")
        airports_out.append({
            "id": aid,
            "iata": (oa["iata_code"].upper() or ("YXG" if aid == "YXG" else None)),
            "icao": (oa["icao_code"] or oa["gps_code"]).upper() or None,
            "name": zh_name,
            "name_en": oa["name"],
            "city": city,
            "lat": round(oa["_lat"], 6),
            "lng": round(oa["_lng"], 6),
            "ourairports_type": oa["type"],
            "throughput_pax": pax,
            "throughput_source": src,
        })

    # Fallback: include any remaining scheduled medium/large OurAirports CN airports not in CAAC
    # Exclude airports explicitly noted as not yet open to commercial traffic in CAAC 2025 bulletin
    unopened_iata = {"BFY", "LSG"}
    fallback_pax = {"large_airport": 10_000_000, "medium_airport": 300_000, "small_airport": 50_000}
    fallback_cnt = 0
    for oa in cn_oa_all:
        if oa["scheduled_service"] != "yes" or oa["type"] not in ("large_airport", "medium_airport"):
            continue
        aid = (oa["iata_code"] or oa["icao_code"] or oa["ident"]).upper()
        if aid in matched_ids or aid in unopened_iata:
            continue
        matched_ids.add(aid)
        fallback_cnt += 1
        winfo = wiki_by_iata.get(oa["iata_code"].upper()) or wiki_by_icao.get((oa["icao_code"] or oa["gps_code"]).upper())
        airports_out.append({
            "id": aid,
            "iata": oa["iata_code"].upper() or None,
            "icao": (oa["icao_code"] or oa["gps_code"]).upper() or None,
            "name": winfo["zh_name"] if winfo and winfo.get("zh_name") else oa["name"],
            "name_en": oa["name"],
            "city": (winfo["city"] if winfo and winfo.get("city") else oa["municipality"]) or "",
            "lat": round(oa["_lat"], 6),
            "lng": round(oa["_lng"], 6),
            "ourairports_type": oa["type"],
            "throughput_pax": fallback_pax[oa["type"]],
            "throughput_source": "ourairports_fallback",
        })

    # Compute airport_tier (1..4) and hub_weight in (0, 1]
    max_pax = max(a["throughput_pax"] for a in airports_out)
    denom = math.log1p(max_pax / 10_000.0)
    for a in airports_out:
        pax = a["throughput_pax"]
        if pax >= 30_000_000:
            tier = 4
        elif pax >= 10_000_000:
            tier = 3
        elif pax >= 2_000_000:
            tier = 2
        else:
            tier = 1
        hw = math.log1p(max(pax, 0) / 10_000.0) / denom if denom > 0 else 0.12
        a["airport_tier"] = tier
        a["hub_weight"] = round(max(0.12, min(1.0, hw)), 4)

    airports_out.sort(key=lambda a: (-a["throughput_pax"], a["id"]))

    return {
        "meta": {
            "caac_year": 2025,
            "source": "CAAC 2025年全国民用运输机场生产统计公报 + OurAirports + 中文维基机场代码表",
            "caac_url": URL_CAAC_2025_XLSX,
            "airport_count": len(airports_out),
            "caac_total_rows": len(caac_rows),
            "caac_matched_count": len(caac_rows) - len(unmatched_caac),
            "caac_unmatched": [u["caac_name"] for u in unmatched_caac],
            "ourairports_fallback_count": fallback_cnt,
            "tier_counts": dict(sorted(Counter(a["airport_tier"] for a in airports_out).items())),
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "airports": airports_out,
    }


def main() -> None:
    counties_coord = load_counties_coord()

    rail_data = build_rail_hub_stats(counties_coord)
    RAIL_OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    RAIL_OUT_PATH.write_text(json.dumps(rail_data, ensure_ascii=False, indent=2))
    print(
        f"[rail_hub_stats] active={rail_data['meta']['active_rail_count']}, "
        f"hsr={rail_data['meta']['hsr_station_count']}, tiers={rail_data['meta']['tier_counts']}"
    )

    airport_data = build_airport_hub_stats()
    AIRPORT_OUT_PATH.write_text(json.dumps(airport_data, ensure_ascii=False, indent=2))
    m = airport_data["meta"]
    print(
        f"[airport_hub_stats] total={m['airport_count']}, "
        f"caac_matched={m['caac_matched_count']}/{m['caac_total_rows']}, "
        f"fallback={m['ourairports_fallback_count']}, tiers={m['tier_counts']}"
    )
    if m["caac_unmatched"]:
        print(f"  unmatched CAAC ({len(m['caac_unmatched'])}): {m['caac_unmatched']}")


if __name__ == "__main__":
    main()
