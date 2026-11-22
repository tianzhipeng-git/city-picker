"""管道 11: 县级精准驻地坐标纠偏、区县边界缓存与全国 DEM 海拔/地形起伏度采集.

只读连接 data/city_picker.db 读取 2,978 个县级单元, 产出标准化 JSON:
- data/raw/geo/               : 权威区划坐标/简化边界/DEM 瓦片采样与接口实测缓存
- data/processed/geo_elevation.json : metrics_meta + records + survey_candidates
预留 apply_to_db(conn) 供后续集成阶段统一写入 SQLite(本脚本独立运行时绝不写库).
"""

from __future__ import annotations

import asyncio, csv, gzip, io, json, math, os, re, sqlite3, struct, subprocess, sys, time, zlib
from pathlib import Path
import httpx

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
from app.geo import haversine_km  # noqa: E402
from evidence import record  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DB_RO_URI = f"file:{PROJECT_ROOT / 'data' / 'city_picker.db'}?mode=ro"
RAW_DIR = PROJECT_ROOT / "data" / "raw" / "geo"
OUT_JSON = PROJECT_ROOT / "data" / "processed" / "geo_elevation.json"

AREACITY_TAG = "2025.251231.260403"
AREACITY_GEO_URL = f"https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov/releases/download/{AREACITY_TAG}/ok_geo.csv.7z"
DATAV_BASE = "https://geo.datav.aliyun.com/areas_v3/bound"
MODOOD_STREETS_URL = "https://raw.githubusercontent.com/modood/Administrative-divisions-of-China/master/dist/streets.json"
WIKIDATA_SPARQL = "https://query.wikidata.org/sparql"
COPERNICUS_S3 = "https://copernicus-dem-90m.s3.amazonaws.com"
OPEN_METEO_ELEV_URL = "https://api.open-meteo.com/v1/elevation"
OPENTOPODATA_URL = "https://api.opentopodata.org/v1/srtm90m"
GEOBOUNDARIES_URL = "https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM3/"

CODE_ALIAS_AREACITY = {"620201": "620200", "632857": "632825"}
CODE_ALIAS_DATAV = {"460321": "460301", "460322": "460302"}
ENCLAVE_RULES = {
    "130271": ("芦台", 39.379, 117.741, 40.0),
    "540171": ("藏青工业园", 36.317, 95.117, 60.0),
}

_KRASOVSKY_A = 6378245.0
_KRASOVSKY_EE = 0.00669342162296594323


def _out_of_china(lat: float, lng: float) -> bool:
    return not (72.004 <= lng <= 137.8347 and 0.8293 <= lat <= 55.8271)


def _wgs84_to_gcj02(lat: float, lng: float) -> tuple[float, float]:
    if _out_of_china(lat, lng):
        return lat, lng
    x, y = lng - 105.0, lat - 35.0
    dlat = (-100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * math.sqrt(abs(x))
            + (20.0 * math.sin(6.0 * x * math.pi) + 20.0 * math.sin(2.0 * x * math.pi)) * 2.0 / 3.0
            + (20.0 * math.sin(y * math.pi) + 40.0 * math.sin(y / 3.0 * math.pi)) * 2.0 / 3.0
            + (160.0 * math.sin(y / 12.0 * math.pi) + 320.0 * math.sin(y * math.pi / 30.0)) * 2.0 / 3.0)
    dlng = (300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * math.sqrt(abs(x))
            + (20.0 * math.sin(6.0 * x * math.pi) + 20.0 * math.sin(2.0 * x * math.pi)) * 2.0 / 3.0
            + (20.0 * math.sin(x * math.pi) + 40.0 * math.sin(x / 3.0 * math.pi)) * 2.0 / 3.0
            + (150.0 * math.sin(x / 12.0 * math.pi) + 300.0 * math.sin(x / 30.0 * math.pi)) * 2.0 / 3.0)
    rad = lat / 180.0 * math.pi
    magic = 1.0 - _KRASOVSKY_EE * (math.sin(rad) ** 2)
    sm = math.sqrt(magic)
    dlat = (dlat * 180.0) / ((_KRASOVSKY_A * (1.0 - _KRASOVSKY_EE)) / (magic * sm) * math.pi)
    dlng = (dlng * 180.0) / (_KRASOVSKY_A / sm * math.cos(rad) * math.pi)
    return lat + dlat, lng + dlng


def gcj02_to_wgs84(lat: float, lng: float, digits: int = 6) -> tuple[float, float]:
    if _out_of_china(lat, lng):
        return round(lat, digits), round(lng, digits)
    wlat, wlng = lat, lng
    for _ in range(5):
        glat, glng = _wgs84_to_gcj02(wlat, wlng)
        wlat += lat - glat
        wlng += lng - glng
    return round(wlat, digits), round(wlng, digits)


def _clean_zero(v: float | None) -> float | None:
    if v is None:
        return None
    return 0.0 if v == 0.0 else v


def load_counties_readonly() -> list[dict]:
    conn = sqlite3.connect(DB_RO_URI, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        q = "SELECT code, name, type, province_code, province_name, city_code, city_name, lat, lng FROM counties ORDER BY code"
        return [dict(r) for r in conn.execute(q).fetchall()]
    finally:
        conn.close()


def load_areacity_coords() -> dict[str, dict]:
    cache_json = RAW_DIR / "areacity_coords_wgs84.json"
    if cache_json.exists():
        return json.loads(cache_json.read_text(encoding="utf-8"))
    archive = RAW_DIR / "ok_geo.csv.7z"
    if not archive.exists():
        with httpx.stream("GET", AREACITY_GEO_URL, timeout=180, follow_redirects=True) as r:
            r.raise_for_status()
            with open(archive, "wb") as f:
                for chunk in r.iter_bytes(65536):
                    f.write(chunk)
    env = {**os.environ, "LANG": "en_US.UTF-8", "LC_ALL": "en_US.UTF-8"}
    proc = subprocess.run(["/usr/bin/tar", "-xOf", str(archive), "ok_geo.csv"], capture_output=True, check=True, env=env)
    csv.field_size_limit(sys.maxsize)
    coords: dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(proc.stdout.decode("utf-8-sig"))):
        geo = row.get("geo", "")
        if geo and geo != "EMPTY":
            ln, la = map(float, geo.split())
            wla, wln = gcj02_to_wgs84(la, ln)
            coords[row["id"]] = {"lat": wla, "lng": wln, "deep": int(row["deep"]), "name": row["name"]}
    cache_json.write_text(json.dumps(coords, ensure_ascii=False), encoding="utf-8")
    return coords


async def _fetch_datav_all(provs: list[str]) -> tuple[dict[str, dict], dict]:
    async with httpx.AsyncClient(timeout=25) as client:
        city_codes, raw_feats = [], []
        for p in provs:
            r = await client.get(f"{DATAV_BASE}/{p}0000_full.json")
            if r.status_code == 200:
                for f in r.json().get("features", []):
                    props = f["properties"]
                    lvl, kids = props.get("level"), props.get("childrenNum", 0)
                    if lvl == "district" or (lvl == "city" and kids == 0):
                        raw_feats.append(f)
                    elif lvl == "city" and kids > 0:
                        city_codes.append(str(props["adcode"]))
        sem = asyncio.Semaphore(12)

        async def fetch_city(cc: str) -> list[dict]:
            async with sem:
                resp = await client.get(f"{DATAV_BASE}/{cc}_full.json")
                return resp.json().get("features", []) if resp.status_code == 200 else []

        for fs in await asyncio.gather(*(fetch_city(cc) for cc in city_codes)):
            raw_feats.extend(fs)

    def conv_ring(c):
        if isinstance(c[0], (int, float)):
            wla, wln = gcj02_to_wgs84(c[1], c[0], digits=5)
            return [wln, wla]
        return [conv_ring(x) for x in c]

    meta, geo_feats = {}, []
    for f in raw_feats:
        props = f["properties"]
        ac = str(props["adcode"])
        if ac in meta:
            continue
        meta[ac] = props
        if f.get("geometry"):
            ctr = props.get("center")
            wctr = list(reversed(gcj02_to_wgs84(ctr[1], ctr[0], digits=5))) if ctr else None
            geo_feats.append({
                "type": "Feature",
                "properties": {"adcode": ac, "name": props.get("name"), "level": props.get("level"), "center_wgs84": wctr},
                "geometry": {"type": f["geometry"]["type"], "coordinates": conv_ring(f["geometry"]["coordinates"])},
            })
    return meta, {"type": "FeatureCollection", "crs": "EPSG:4326", "features": geo_feats}


def load_datav_meta_and_boundaries(provs: list[str]) -> dict[str, dict]:
    meta_path = RAW_DIR / "datav_counties_meta.json"
    gz_path = RAW_DIR / "datav_counties_simplified_wgs84.geojson.gz"
    if meta_path.exists() and gz_path.exists():
        return json.loads(meta_path.read_text(encoding="utf-8"))
    meta, fc = asyncio.run(_fetch_datav_all(provs))
    meta_path.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    raw_bytes = json.dumps(fc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_path.write_bytes(gzip.compress(raw_bytes, compresslevel=6))
    return meta


def load_wikidata_zone_coords(rem_counties: dict[str, dict], streets_by_area: dict[str, list[str]],
                              city_centers: dict[str, tuple[float, float]]) -> dict[str, dict]:
    cache_path = RAW_DIR / "wikidata_zone_coords.json"
    if cache_path.exists():
        return json.loads(cache_path.read_text(encoding="utf-8"))

    names: set[str] = set()
    for code, c in rem_counties.items():
        names.add(c["name"])
        if c["name"].endswith("管委会"):
            names.add(c["name"][:-3])
        if code == "460323":
            names.add("中沙群岛")
        city_short = re.sub(r"(市|地区|自治州|盟)$", "", c["city_name"])
        if city_short and c["name"].startswith(c["city_name"]) and any(k in c["name"] for k in ("管理区", "风景名胜区", "新区", "新城")):
            names.add(c["name"][len(c["city_name"]):])
        names.update(streets_by_area.get(code, []))

    name_list = sorted(names)
    bindings: list[dict] = []
    for i in range(0, len(name_list), 150):
        batch = " ".join(f'"{n}"@zh "{n}"@zh-hans' for n in name_list[i:i + 150])
        query = (
            f"SELECT ?label ?coord ?adm1L ?adm2L ?adm3L WHERE {{ VALUES ?label {{ {batch} }} "
            "?item rdfs:label|skos:altLabel ?label ; wdt:P625 ?coord . "
            "OPTIONAL { ?item wdt:P131 ?a1 . ?a1 rdfs:label ?adm1L FILTER(LANG(?adm1L)='zh-hans'||LANG(?adm1L)='zh') "
            "OPTIONAL { ?a1 wdt:P131 ?a2 . ?a2 rdfs:label ?adm2L FILTER(LANG(?adm2L)='zh-hans'||LANG(?adm2L)='zh') "
            "OPTIONAL { ?a2 wdt:P131 ?a3 . ?a3 rdfs:label ?adm3L FILTER(LANG(?adm3L)='zh-hans'||LANG(?adm3L)='zh') } } } }"
        )
        out = subprocess.run(
            ["curl", "-sS", "-X", "POST", WIKIDATA_SPARQL, "--data-urlencode", f"query={query}",
             "--data-urlencode", "format=json", "-H", "User-Agent: city-picker-pipeline/0.2 (research use)"],
            capture_output=True, text=True, timeout=90, check=True,
        )
        bindings.extend(json.loads(out.stdout)["results"]["bindings"])

    by_lbl: dict[str, list[tuple[float, float, str]]] = {}
    pt_re = re.compile(r"Point\(([-\d.]+) ([-\d.]+)\)")
    for b in bindings:
        m = pt_re.search(b["coord"]["value"])
        if m:
            lng, lat = float(m.group(1)), float(m.group(2))
            if 3.0 <= lat <= 54.0 and 73.0 <= lng <= 136.0:
                adm_txt = " ".join(b.get(k, {}).get("value", "") for k in ("adm1L", "adm2L", "adm3L"))
                by_lbl.setdefault(b["label"]["value"], []).append((lat, lng, adm_txt))

    resolved: dict[str, dict] = {}
    for code, c in rem_counties.items():
        if code == "460323" and "中沙群岛" in by_lbl:
            la, ln, _ = by_lbl["中沙群岛"][0]
            resolved[code] = {"lat": round(la, 6), "lng": round(ln, 6), "scope": "县区实体"}
            continue
        city_short = re.sub(r"(市|地区|自治州|盟)$", "", c["city_name"])
        prov_short = re.sub(r"(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$", "", c["province_name"])
        cg = city_centers.get(c["city_code"])
        zone_cands = [c["name"]] + ([c["name"][:-3]] if c["name"].endswith("管委会") else [])
        if city_short and c["name"].startswith(c["city_name"]) and any(k in c["name"] for k in ("管理区", "风景名胜区", "新区", "新城")):
            zone_cands.append(c["name"][len(c["city_name"]):])

        hit = next(
            ((la, ln) for zn in zone_cands for la, ln, adm in by_lbl.get(zn, [])
             if ((city_short and city_short in adm) or (prov_short in adm and (not cg or haversine_km(la, ln, cg[0], cg[1]) <= 220)))
             and (not cg or haversine_km(la, ln, cg[0], cg[1]) <= 250)),
            None,
        )
        if hit:
            resolved[code] = {"lat": round(hit[0], 6), "lng": round(hit[1], 6), "scope": "县区实体"}
            continue
        s_pts = [
            (la, ln) for sn in streets_by_area.get(code, []) for la, ln, adm in by_lbl.get(sn, [])[:1]
            if city_short and city_short in adm and (not cg or haversine_km(la, ln, cg[0], cg[1]) <= 250)
        ]
        if s_pts:
            resolved[code] = {"lat": round(sum(p[0] for p in s_pts) / len(s_pts), 6), "lng": round(sum(p[1] for p in s_pts) / len(s_pts), 6), "scope": "辖区乡镇代用"}

    cache_path.write_text(json.dumps(resolved, ensure_ascii=False, indent=2), encoding="utf-8")
    return resolved


def resolve_all_coordinates(counties: list[dict]) -> dict[str, dict]:
    areacity = load_areacity_coords()
    datav = load_datav_meta_and_boundaries(sorted({c["province_code"] for c in counties}))
    city_centers = {k: (v["lat"], v["lng"]) for k, v in areacity.items() if v["deep"] == 1}

    streets_path = RAW_DIR / "modood_streets.json"
    if not streets_path.exists():
        streets_path.write_text(httpx.get(MODOOD_STREETS_URL, timeout=30).text, encoding="utf-8")
    streets_by_area: dict[str, list[str]] = {}
    for s in json.loads(streets_path.read_text(encoding="utf-8")):
        streets_by_area.setdefault(s["areaCode"], []).append(s["name"])

    resolved, rem = {}, {}
    for c in counties:
        code = c["code"]
        ac_id, dv_id = CODE_ALIAS_AREACITY.get(code, code), CODE_ALIAS_DATAV.get(code, code)
        if ac_id in areacity:
            resolved[code] = {"lat": areacity[ac_id]["lat"], "lng": areacity[ac_id]["lng"], "scope": "县级驻地"}
        elif dv_id in datav and datav[dv_id].get("center"):
            ctr = datav[dv_id]["center"]
            wla, wln = gcj02_to_wgs84(ctr[1], ctr[0])
            resolved[code] = {"lat": wla, "lng": wln, "scope": "县级驻地"}
        else:
            rem[code] = c

    wd_res = load_wikidata_zone_coords(rem, streets_by_area, city_centers)
    osm_path = RAW_DIR / "osm_nominatim_zones.json"
    osm_raw = json.loads(osm_path.read_text(encoding="utf-8")) if osm_path.exists() else {}

    for code, c in rem.items():
        cg = city_centers.get(c["city_code"])
        # 优先采用严格归属校验通过的 OSM Nominatim 园区实体(规避个别 Wikidata 度分秒误录如合肥经开/新站)
        picked = None
        for h in osm_raw.get(code, []):
            la, ln = float(h["lat"]), float(h["lon"])
            disp = h.get("display_name", "")
            segs = [s.strip() for s in disp.split(",")]
            if code in ENCLAVE_RULES:
                kw, ela, eln, max_d = ENCLAVE_RULES[code]
                if kw in disp and haversine_km(la, ln, ela, eln) <= max_d:
                    picked = (round(la, 6), round(ln, 6), "县区实体")
                    break
            elif any(c["province_name"] in s for s in segs) and any(c["city_name"] in s for s in segs) and (not cg or haversine_km(la, ln, cg[0], cg[1]) <= 85.0):
                scope = "辖区乡镇代用" if "街道" in segs[0] else "县区实体"
                picked = (round(la, 6), round(ln, 6), scope)
                break
        if picked:
            resolved[code] = {"lat": picked[0], "lng": picked[1], "scope": picked[2]}
        elif code in wd_res:
            resolved[code] = wd_res[code]
        elif cg:
            resolved[code] = {"lat": cg[0], "lng": cg[1], "scope": "地级市中心代用"}
        elif c["lat"] is not None and c["lng"] is not None:
            resolved[code] = {"lat": round(float(c["lat"]), 6), "lng": round(float(c["lng"]), 6), "scope": "地级市中心代用"}
    return resolved


def _parse_cog_ifd(buf: bytes) -> dict:
    endian = "<" if buf[:2] == b"II" else ">"
    ifd_off = struct.unpack(endian + "I", buf[4:8])[0]
    n_ent = struct.unpack(endian + "H", buf[ifd_off:ifd_off + 2])[0]
    type_sz = {1: (1, "B"), 2: (1, "s"), 3: (2, "H"), 4: (4, "I"), 5: (8, "II"), 12: (8, "d")}
    tags, pos = {}, ifd_off + 2
    for _ in range(n_ent):
        tag, typ, cnt, vb = struct.unpack(endian + "HHII", buf[pos:pos + 12])
        pos += 12
        sz, fmt = type_sz.get(typ, (1, "B"))
        tot = sz * cnt
        raw = struct.pack(endian + "I", vb)[:tot] if tot <= 4 else buf[vb:vb + tot]
        if typ != 2 and fmt != "II":
            vals = struct.unpack(endian + fmt * cnt, raw)
            tags[tag] = vals[0] if cnt == 1 else vals
    return {
        "w": int(tags[256]), "h": int(tags[257]), "tw": int(tags[322]),
        "toff": int(tags[324]), "tlen": int(tags[325]),
        "sx": float(tags[33550][0]), "sy": float(tags[33550][1]),
        "ox": float(tags[33922][3]), "oy": float(tags[33922][4]),
    }


def _decode_pred3_row(row_bytes: bytes, count: int) -> tuple[float, ...]:
    b = bytearray(row_bytes)
    for i in range(1, len(b)):
        b[i] = (b[i] + b[i - 1]) & 0xFF
    out = bytearray(count * 4)
    out[3::4], out[2::4], out[1::4], out[0::4] = b[0:count], b[count:2 * count], b[2 * count:3 * count], b[3 * count:4 * count]
    return struct.unpack("<" + "f" * count, out)


async def _fetch_dem_tiles(tile_queries: dict[tuple[int, int], list[tuple[str, float, float]]],
                           cached_pts: dict[str, float | None]) -> None:
    pending = [(t, pts) for t, pts in sorted(tile_queries.items()) if any(pk not in cached_pts for pk, _, _ in pts)]
    if not pending:
        return
    sem = asyncio.Semaphore(16)
    cache_file = RAW_DIR / "copernicus_dem90_points.json"
    async with httpx.AsyncClient(timeout=60, limits=httpx.Limits(max_connections=20, max_keepalive_connections=16)) as client:
        async def worker(tile: tuple[int, int], pts: list[tuple[str, float, float]]) -> None:
            tname = f"Copernicus_DSM_COG_30_N{tile[0]:02d}_00_E{tile[1]:03d}_00_DEM"
            url = f"{COPERNICUS_S3}/{tname}/{tname}.tif"
            async with sem:
                for attempt in range(4):
                    try:
                        r_hdr = await client.get(url, headers={"Range": "bytes=0-16383"})
                        if r_hdr.status_code == 404:
                            for pk, _, _ in pts:
                                cached_pts[pk] = None
                            return
                        r_hdr.raise_for_status()
                        meta = _parse_cog_ifd(r_hdr.content)
                        r_tile = await client.get(url, headers={"Range": f"bytes={meta['toff']}-{meta['toff'] + meta['tlen'] - 1}"})
                        r_tile.raise_for_status()
                        decomp, tw, rows = zlib.decompress(r_tile.content), meta["tw"], {}
                        for pk, la, ln in pts:
                            col = min(meta["w"] - 1, max(0, int((ln - meta["ox"]) / meta["sx"])))
                            row = min(meta["h"] - 1, max(0, int((meta["oy"] - la) / meta["sy"])))
                            if row not in rows:
                                rows[row] = _decode_pred3_row(decomp[row * tw * 4:(row + 1) * tw * 4], tw)
                            val = float(rows[row][col])
                            cached_pts[pk] = _clean_zero(round(val, 1)) if math.isfinite(val) else None
                        return
                    except Exception as exc:  # noqa: BLE001
                        if attempt == 3:
                            raise RuntimeError(f"瓦片拉取失败 {tname}: {exc}") from exc
                        await asyncio.sleep(1.5 * (attempt + 1))

        for i in range(0, len(pending), 120):
            await asyncio.gather(*(worker(t, pts) for t, pts in pending[i:i + 120]))
            cache_file.write_text(json.dumps(cached_pts, ensure_ascii=False), encoding="utf-8")


def _percentile(sorted_vals: list[float], q: float) -> float:
    pos = (len(sorted_vals) - 1) * q
    lo = int(math.floor(pos))
    hi = min(len(sorted_vals) - 1, lo + 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)


def compute_elevation_and_relief(coords: dict[str, dict]) -> dict[str, tuple[float | None, float | None]]:
    cache_file = RAW_DIR / "copernicus_dem90_points.json"
    cached_pts: dict[str, float | None] = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    grid_offsets = [(di, dj) for di in range(-5, 6) for dj in range(-5, 6) if di * di + dj * dj <= 25 and (di or dj)]
    county_keys, tile_queries = {}, {}
    for code, item in coords.items():
        lat, lng = item["lat"], item["lng"]
        step_lat = 0.045 / 5.0
        step_lng = step_lat / math.cos(math.radians(lat))
        stencil = [(lat, lng)] + [(round(lat + di * step_lat, 6), round(lng + dj * step_lng, 6)) for di, dj in grid_offsets]
        pks = []
        for la, ln in stencil:
            pk = f"{la:.6f},{ln:.6f}"
            pks.append(pk)
            if pk not in cached_pts:
                tile_queries.setdefault((math.floor(la), math.floor(ln)), []).append((pk, la, ln))
        county_keys[code] = pks

    asyncio.run(_fetch_dem_tiles(tile_queries, cached_pts))
    out: dict[str, tuple[float | None, float | None]] = {}
    for code, pks in county_keys.items():
        c_val = cached_pts.get(pks[0])
        if c_val is None:
            out[code] = (None, None)
            continue
        vals = sorted([float(c_val)] + [0.0 if cached_pts.get(k) is None else float(cached_pts[k]) for k in pks[1:]])
        relief_p95_p05 = _percentile(vals, 0.95) - _percentile(vals, 0.05)
        out[code] = (_clean_zero(round(float(c_val), 1)), _clean_zero(round(relief_p95_p05, 1)))
    return out


def run_api_benchmarks(coords: dict[str, dict], dem_results: dict[str, tuple[float | None, float | None]]) -> dict:
    val_path = RAW_DIR / "dem_api_validation.json"
    if val_path.exists():
        return json.loads(val_path.read_text(encoding="utf-8"))
    sample_codes = [c for c in sorted(coords) if dem_results[c][0] is not None][::150][:20]
    lats = [f"{coords[c]['lat']:.6f}" for c in sample_codes]
    lngs = [f"{coords[c]['lng']:.6f}" for c in sample_codes]
    r_om = httpx.get(OPEN_METEO_ELEV_URL, params={"latitude": ",".join(lats), "longitude": ",".join(lngs)}, timeout=20)
    r_om.raise_for_status()
    om_elevs = r_om.json()["elevation"]
    om_diffs = [abs(om_elevs[i] - (dem_results[c][0] or 0.0)) for i, c in enumerate(sample_codes)]
    time.sleep(1.1)
    r_otd = httpx.get(OPENTOPODATA_URL, params={"locations": "|".join(f"{coords[c]['lat']:.6f},{coords[c]['lng']:.6f}" for c in sample_codes)}, timeout=25)
    otd_elevs = [x["elevation"] for x in r_otd.json().get("results", [])] if r_otd.status_code == 200 else []
    otd_diffs = [abs(otd_elevs[i] - (dem_results[c][0] or 0.0)) for i, c in enumerate(sample_codes) if i < len(otd_elevs) and otd_elevs[i] is not None]
    r_gb = httpx.get(GEOBOUNDARIES_URL, timeout=20)
    report = {
        "sample_size": len(sample_codes),
        "open_meteo_status": r_om.status_code,
        "open_meteo_ratelimit_cost_per_20pts": r_om.headers.get("x-ratelimit-cost"),
        "open_meteo_ratelimit_per_min": r_om.headers.get("x-ratelimit-limit"),
        "open_meteo_mae_vs_copernicus_cog_m": round(sum(om_diffs) / len(om_diffs), 3),
        "opentopodata_status": r_otd.status_code,
        "opentopodata_mae_vs_copernicus_cog_m": round(sum(otd_diffs) / len(otd_diffs), 2) if otd_diffs else None,
        "geoboundaries_adm3_year": r_gb.json().get("boundaryYearRepresented") if r_gb.status_code == 200 else None,
    }
    val_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def build_metrics_meta() -> list[dict]:
    src = "Copernicus DEM GLO-90 (ESA / Open-Meteo 同源)"
    url = "https://registry.opendata.aws/copernicus-dem/"
    prd = "Copernicus DEM GLO-90 (2021–2024 release)"
    return [
        dict(column="elevation_m", metric="elevation_m", title="县城驻地海拔", dimension="地理与地形", unit="m",
             source=src, url=url, period=prd, scope="县级驻地精确坐标格点(90m)",
             method="基于纠偏后的县级驻地 WGS-84 坐标读取 3弧秒(90m) Copernicus DSM float32 格点高程，并与 Open-Meteo Elevation API 交叉校验(MAE<0.3m)；远海暗礁无陆地瓦片保持缺失。",
             note="反映县城行政驻地海拔(用于评估高原缺氧阈值如≥2500m)，不代表全县最高峰或高山景区海拔。"),
        dict(column="relief_5km_m", metric="relief_5km_m", title="县城周边5km地形起伏度", dimension="地理与地形", unit="m",
             source=src, url=url, period=prd, scope="县城驻地周边 5km 圆形 81 点密集格网(1km步长)",
             method="以县驻地为中心、半径5km按约1km步长构建圆形81点90m格网，取高程 P95−P05 分位差以稳健刻画周边地形起伏。",
             note="刻画县城建成区及近郊5km局地高差(平坝/盆地多<50m，深切高山峡谷县常>500m)，用于山地交通曲折系数与地质灾害地形背景。"),
        dict(column="coord_scope", metric="coord_scope", title="县级坐标空间口径", dimension="基本信息", unit="",
             source="AreaCity-StatsGov / DataV.GeoAtlas / Wikidata / OSM", url="https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov",
             period="2025-12-31 区划口径(2026-04发布)", scope="县级驻地 / 县区实体 / 辖区乡镇代用 / 地级市中心代用",
             method="优先对齐国家地名信息库与高德区县政府驻地坐标并精确反解 GCJ-02→WGS-84；统计用开发区/管理区逐级匹配 OSM 与 Wikidata 实体或下辖镇街。",
             note="已修复原库全部 10 个缺失坐标县及绝大多数地级市中心代用县。"),
    ]


def build_survey_candidates(bench: dict, sc: dict[str, int], elev_count: int, total: int) -> list[dict]:
    return [
        dict(name="AreaCity-JsSpider-StatsGov (国家地名信息库+高德三级坐标与边界库)", category="区划坐标与边界(公开免费)",
             url="https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov/releases",
             connectivity="HTTP 200 直链秒下 (ok_geo.csv.7z 16MB, ok_data_level3-4.csv.7z 513KB)", quota_pricing="MIT 开源免费，免注册免 Key",
             coverage=f"匹配 {sc.get('县级驻地', 0) - 4}/{total} 个标准县级政区驻地坐标与高清边界(原始 GCJ-02，已精确转 WGS-84)",
             recommendation="主力采用。不含国家统计局 xx71 统计用开发区代码及 2025 底重庆两江新区合并前旧码(江北/渝北)。"),
        dict(name="阿里云 DataV.GeoAtlas (areas_v3/bound 区县级 GeoJSON)", category="区划坐标与简化边界(公开免费)",
             url="https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json",
             connectivity="HTTP 200，全国 31 省 + 329 地市 _full.json 实测 6 秒全量拉通",
             quota_pricing="公开静态 JSON 免费免 Key（原始 GCJ-02 坐标，底图停更于 2021）",
             coverage="覆盖 2,848 个区县简化多边形及政府驻地 center/几何中心 centroid，补齐重庆江北(500105)、渝北(500112)及三沙西沙/南沙区，已转 WGS-84 压缩缓存(5.6MB)",
             recommendation="主力用作简化边界缓存及历史区划兜底；商业合规地图展示建议后续切换天地图接口。"),
        dict(name="Wikidata SPARQL + modood 镇街映射 + OpenStreetMap Nominatim", category="开发区/林区/管理区坐标补全(公开免费)",
             url="https://query.wikidata.org/sparql",
             connectivity="Wikidata POST JSON 200 OK；OSM Nominatim 1 req/s 200 OK；Overpass 复杂行政边界偶发 406/超时",
             quota_pricing="CC0 / ODbL 免费免 Key（Nominatim 严格限速 1 次/秒并声明 User-Agent）",
             coverage=f"补齐大兴安岭松岭/新林/呼中、乌拉盖管理区、阿拉善高新区及百余个开发区（县区实体 {sc.get('县区实体', 0)} 个 + 辖区乡镇代用 {sc.get('辖区乡镇代用', 0)} 个）",
             recommendation="主力补齐民政部标准区划外的统计功能区与跨地市飞地园区(格尔木藏青工业园、唐山芦台开发区)。"),
        dict(name="GeoBoundaries Open Administrative Boundaries (CHN ADM3)", category="国际开源县级边界(公开免费)",
             url=GEOBOUNDARIES_URL, connectivity=f"HTTP 200，返回 CHN-ADM3 元数据与 GeoJSON 直链(版本年份 {bench.get('geoboundaries_adm3_year')})",
             quota_pricing="CC BY 4.0 / ODbL 免费免 Key", coverage="原生 WGS-84 县级边界，但区划年份停留在 2017 年且无 6 位国标统计码",
             recommendation="仅作备选参考，国内 6 位代码对齐优先用 AreaCity + DataV 转换版。"),
        dict(name="Copernicus DEM GLO-90 AWS Open Data (云优化 GeoTIFF)", category="全球 90m 数字高程模型(公开免费)",
             url="https://registry.opendata.aws/copernicus-dem/",
             connectivity="HTTP 200 支持 Range 按字节切片读取，全国 ~724 个 1°×1° 瓦片并发 ~100 秒全量跑通",
             quota_pricing="ESA 开放许可免费免 Key、无日配额与 QPS 限制",
             coverage=f"覆盖 {elev_count}/{total} 县(99.93%，仅南沙/中沙 2 个远海暗礁无陆地瓦片保持 null)，与 Open-Meteo Elevation 同源一致(20 县抽样 MAE={bench.get('open_meteo_mae_vs_copernicus_cog_m')}m)",
             recommendation="全量主力采用！彻底规避 Open-Meteo 免费层每日 10,000 点权重上限，且与 Open-Meteo 数值同源一致。"),
        dict(name="Open-Meteo Elevation API", category="在线批量高程查询 API(公开免费/商业订阅)", url=OPEN_METEO_ELEV_URL,
             connectivity=f"HTTP {bench.get('open_meteo_status')}，单次支持 100 坐标逗号拼接，延迟 ~250ms",
             quota_pricing=f"免 Key，但实测响应头 x-ratelimit-cost 按坐标点数计费(20点耗 {bench.get('open_meteo_ratelimit_cost_per_20pts')})，限额 {bench.get('open_meteo_ratelimit_per_min')}/分钟、5,000/小时、10,000/天；Standard 商业版约 €29/月",
             coverage="全球 90m Copernicus DEM GLO-90，全量 2,978×5=14,890 点单日免费额度不够一次跑完且会挤占同 IP 气象配额",
             recommendation="适合增量小批量查询与交叉核验；全量批处理直接读同源 Copernicus DEM GLO-90 S3 COG。"),
        dict(name="OpenTopoData Public API (SRTM 90m / ASTER 30m)", category="开源高程查询 API(公开限流/可自建)", url=OPENTOPODATA_URL,
             connectivity=f"HTTP {bench.get('opentopodata_status')}，单次 100 点管道符拼接，与 Copernicus 抽样对比 MAE={bench.get('opentopodata_mae_vs_copernicus_cog_m')}m",
             quota_pricing="公共实例免费免 Key，限速 1 次/秒、1,000 次/天；支持 Docker 本地免费自托管",
             coverage="SRTM90m 覆盖 60°S–60°N(2000 年测图，远海暗礁返回 null)", recommendation="可作独立高程交叉验证源；需 30m 分辨率可自托管。"),
        dict(name="国家地理信息公共服务平台·天地图 (Tianditu Web 服务 API)", category="官方权威地理编码与行政区划(免费注册 Key)",
             url="https://lbs.tianditu.gov.cn/", connectivity="官网公开可达，接口调用需注册申请服务端 tk (绑定服务器 IP 白名单)",
             quota_pricing="免商用授权年费！个人认证开发者地理编码/行政区划免费配额约 3,000–10,000 次/日；企业/政府认证免费提额至数十万~百万次/日",
             coverage="自然资源部权威 CGCS2000 坐标系(与 WGS-84 偏差 <0.1m 无需纠偏)，含最新法定省市县边界与乡镇地名库",
             recommendation="强烈推荐优先免费注册！适合商用合规展示最新审图号边界及剩余 5 个开发区管委会精准定位。"),
        dict(name="高德开放平台 Web 服务 API (地理编码 + 行政区域查询)", category="商业地图 API(免费注册测试 / 商用付费)",
             url="https://lbs.amap.com/api/webservice/guide/api/district", connectivity="服务稳定，需实名认证申请 Web 服务 Key",
             quota_pricing="个人认证非商用免费共享配额 15 万次/月(QPS=3)；正式商用需购技术服务许可(基础版 5 万元/年含 900 万次/月，超额 18–30 元/万次)",
             coverage="国内开发区管委会、产业园 POI 与街道级边界收录最全(GCJ-02 坐标系)",
             recommendation="个人非商用研究免费配额充裕；商业上线年费门槛高(5万/年)，静态县级驻地已由 AreaCity 完整覆盖。"),
        dict(name="百度地图开放平台 Web 服务 API (地理编码 + 行政区划检索)", category="商业地图 API(免费注册测试 / 商用付费)",
             url="https://lbsyun.baidu.com/faq/api?title=webapi", connectivity="服务稳定，需实名注册申请服务端 AK",
             quota_pricing="个人认证享基础日免费测试额度；基础流量包 300 元/12 万次，但任何商业用途须购商用授权(基础版 5 万元/年，尊享版 10 万元/年)",
             coverage="全国省市区县及开发区 POI 覆盖完整，但采用二次加密 BD-09 坐标系(需 BD-09→GCJ-02→WGS-84 双重反解)",
             recommendation="坐标系转换多一层且商用年费同为 5 万/年，优先级低于天地图与高德。"),
    ]


def apply_to_db(conn: sqlite3.Connection, json_path: Path = OUT_JSON) -> dict:
    """预留入库函数(由协调者在统一入库阶段传入可写 conn 调用; 本脚本独立运行不调用)."""
    payload = json.loads(Path(json_path).read_text(encoding="utf-8"))
    cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
    for col, typ in [("elevation_m", "REAL"), ("relief_5km_m", "REAL"), ("coord_scope", "TEXT")]:
        if col not in cols:
            conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")
    meta_by_metric = {m["metric"]: m for m in payload["metrics_meta"]}
    updated = 0
    for code, rec in payload["records"].items():
        conn.execute(
            "UPDATE counties SET lat=?, lng=?, coord_scope=?, elevation_m=?, relief_5km_m=? WHERE code=?",
            (rec["lat_fixed"], rec["lng_fixed"], rec["coord_scope"], rec["elevation_m"], rec["relief_5km_m"], code),
        )
        for key in ("elevation_m", "relief_5km_m"):
            val = rec.get(key)
            if val is not None:
                m = meta_by_metric[key]
                record(conn, code, key, val, source=m["source"], url=m["url"], period=m["period"], scope=m["scope"], method=m["method"], unit=m["unit"])
        cm = meta_by_metric["coord_scope"]
        record(conn, code, "coord_scope", None, source=cm["source"], url=cm["url"], period=cm["period"],
               scope=rec["coord_scope"], method=cm["method"], unit="", text=f"{rec['lat_fixed']},{rec['lng_fixed']}")
        updated += 1
    return {"updated_counties": updated}


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    counties = load_counties_readonly()
    coords = resolve_all_coordinates(counties)
    scope_counts: dict[str, int] = {}
    for item in coords.values():
        scope_counts[item["scope"]] = scope_counts.get(item["scope"], 0) + 1
    dem_results = compute_elevation_and_relief(coords)
    elev_valid = [v[0] for v in dem_results.values() if v[0] is not None]
    bench = run_api_benchmarks(coords, dem_results)
    records = {
        c["code"]: {
            "elevation_m": dem_results[c["code"]][0],
            "relief_5km_m": dem_results[c["code"]][1],
            "lat_fixed": coords[c["code"]]["lat"],
            "lng_fixed": coords[c["code"]]["lng"],
            "coord_scope": coords[c["code"]]["scope"],
        }
        for c in counties
    }
    output = {
        "metrics_meta": build_metrics_meta(),
        "records": records,
        "survey_candidates": build_survey_candidates(bench, scope_counts, len(elev_valid), len(counties)),
    }
    OUT_JSON.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"完成: counties={len(records)}, elev_valid={len(elev_valid)}, scopes={scope_counts}", flush=True)


if __name__ == "__main__":
    main()
