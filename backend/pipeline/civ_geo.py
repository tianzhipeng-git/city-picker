"""Geospatial projection, pointy-top axial hex math, and Natural Earth rasterization."""

from __future__ import annotations

from collections import deque
import heapq
import json
import math
from pathlib import Path
from typing import Any

# Pointy-top axial directions (screen Y-down: East=+q, South=+r)
# Must match HEX_DIRS in frontend/src/lib/civTypes.ts 100%.
HEX_DIRS: tuple[tuple[int, int], ...] = (
    (1, 0),    # 0: E
    (0, 1),    # 1: SE
    (-1, 1),   # 2: SW
    (-1, 0),   # 3: W
    (0, -1),   # 4: NW
    (1, -1),   # 5: NE
)

SQRT3 = math.sqrt(3.0)
EARTH_RADIUS_KM = 6371.0088

# Major Chinese river matching rules (Natural Earth 10m name -> canonical Chinese river id & label)
RIVER_GROUPS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("yangtze", "长江", ("yangtze", "chang jiang", "jinsha", "tongtian", "tuotuo")),
    ("yellow", "黄河", ("huang", "yellow")),
    ("pearl", "珠江", ("xi", "xun", "hongshui", "nanpan", "zhu", "pearl", "yu", "liu")),
    ("heilong", "黑龙江", ("heilong", "amur", "argun", "hailar")),
    ("songhua", "松花江", ("songhua", "nen")),
    ("huai", "淮河", ("huai",)),
    ("yarlung", "雅鲁藏布江", ("yarlung", "maquan", "brahmaputra")),
    ("lancang", "澜沧江", ("lancang", "za")),
    ("nujiang", "怒江", ("nu",)),
    ("tarim", "塔里木河", ("tarim", "yarkant", "aksu", "kaxgar", "hotan")),
    ("han", "汉江", ("han",)),
    ("jialing", "嘉陵江", ("jialing", "min", "yalong", "dadu", "wu")),
    ("xiang_gan", "湘江·赣江", ("xiang", "gan", "yuan")),
    ("liao", "辽河", ("liao", "xiliao")),
    ("wei", "渭河", ("wei", "fen")),
)

MAJOR_LAKE_KEYWORDS = (
    "qinghai", "poyang", "dongting", "tai hu", "hongze", "nam co", "siling co",
    "bosten", "hulun", "khanka", "liangzi", "gaoyou", "chaohu", "dian chi", "erhai",
)


class ChinaAlbers:
    """Albers Equal-Area Conic projection centered on China (in km, Y-down for screen)."""

    def __init__(
        self,
        lon0: float = 104.0,
        lat0: float = 35.0,
        lat1: float = 25.0,
        lat2: float = 47.0,
        hex_radius_km: float = 52.0,
    ) -> None:
        self.lon0 = lon0
        self.lat0 = lat0
        self.lat1 = lat1
        self.lat2 = lat2
        self.hex_radius_km = hex_radius_km

        phi0 = math.radians(lat0)
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        self._lon0_rad = math.radians(lon0)

        self._n = 0.5 * (math.sin(phi1) + math.sin(phi2))
        self._c = math.cos(phi1) ** 2 + 2.0 * self._n * math.sin(phi1)
        self._rho0 = (EARTH_RADIUS_KM / self._n) * math.sqrt(self._c - 2.0 * self._n * math.sin(phi0))

    def forward_km(self, lng: float, lat: float) -> tuple[float, float]:
        """Project WGS84 (lng, lat) -> (x_km East, y_km South)."""
        phi = math.radians(lat)
        lam = math.radians(lng)
        theta = self._n * (lam - self._lon0_rad)
        rho = (EARTH_RADIUS_KM / self._n) * math.sqrt(max(1e-12, self._c - 2.0 * self._n * math.sin(phi)))
        x_km = rho * math.sin(theta)
        y_north_km = self._rho0 - rho * math.cos(theta)
        return x_km, -y_north_km

    def inverse_km(self, x_km: float, y_south_km: float) -> tuple[float, float]:
        """Unproject (x_km East, y_km South) -> WGS84 (lng, lat)."""
        y_north_km = -y_south_km
        dy = self._rho0 - y_north_km
        rho = math.hypot(x_km, dy)
        theta = math.atan2(x_km, dy)
        lam = self._lon0_rad + theta / self._n
        val = (self._c - (rho * self._n / EARTH_RADIUS_KM) ** 2) / (2.0 * self._n)
        phi = math.asin(max(-1.0, min(1.0, val)))
        return math.degrees(lam), math.degrees(phi)

    def lnglat_to_unit(self, lng: float, lat: float) -> tuple[float, float]:
        x_km, y_km = self.forward_km(lng, lat)
        return x_km / self.hex_radius_km, y_km / self.hex_radius_km

    def unit_to_lnglat(self, ux: float, uy: float) -> tuple[float, float]:
        return self.inverse_km(ux * self.hex_radius_km, uy * self.hex_radius_km)

    def lnglat_to_axial(self, lng: float, lat: float) -> tuple[int, int]:
        ux, uy = self.lnglat_to_unit(lng, lat)
        return unit_xy_to_axial(ux, uy)

    def axial_to_lnglat(self, q: int, r: int) -> tuple[float, float]:
        ux, uy = axial_to_unit_xy(q, r)
        return self.unit_to_lnglat(ux, uy)

    def to_meta(self) -> dict[str, Any]:
        return {
            "name": "albers_equal_area_china",
            "hexRadiusKm": self.hex_radius_km,
            "lon0": self.lon0,
            "lat0": self.lat0,
            "lat1": self.lat1,
            "lat2": self.lat2,
            "originXKm": 0.0,
            "originYKm": 0.0,
        }


def axial_to_unit_xy(q: int, r: int) -> tuple[float, float]:
    return SQRT3 * (q + r * 0.5), 1.5 * r


def unit_xy_to_axial(x: float, y: float) -> tuple[int, int]:
    fq = (SQRT3 / 3.0) * x - (1.0 / 3.0) * y
    fr = (2.0 / 3.0) * y
    fs = -fq - fr
    rq, rr, rs = round(fq), round(fr), round(fs)
    dq, dr, ds = abs(rq - fq), abs(rr - fr), abs(rs - fs)
    if dq > dr and dq > ds:
        rq = -rr - rs
    elif dr > ds:
        rr = -rq - rs
    return int(rq), int(rr)


def hex_distance(a: tuple[int, int], b: tuple[int, int]) -> int:
    dq = a[0] - b[0]
    dr = a[1] - b[1]
    return (abs(dq) + abs(dq + dr) + abs(dr)) // 2


def hex_vertices_unit(q: int, r: int) -> list[tuple[float, float]]:
    cx, cy = axial_to_unit_xy(q, r)
    verts: list[tuple[float, float]] = []
    for i in range(6):
        ang = math.radians(60 * i - 30)
        verts.append((cx + math.cos(ang), cy + math.sin(ang)))
    return verts


def _ring_bbox(ring: list[list[float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return min(xs), max(xs), min(ys), max(ys)


def _point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    x1, y1 = ring[-1][0], ring[-1][1]
    for pt in ring:
        x2, y2 = pt[0], pt[1]
        if (y1 > y) != (y2 > y):
            x_int = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < x_int:
                inside = not inside
        x1, y1 = x2, y2
    return inside


class _IndexedRing:
    """Latitude-band indexed ring for O(1)-amortized ray-casting."""

    __slots__ = ("bbox", "bands")

    def __init__(self, ring: list[list[float]]) -> None:
        self.bbox = _ring_bbox(ring)
        bands: dict[int, list[tuple[float, float, float, float]]] = {}
        if len(ring) >= 3:
            x1, y1 = ring[-1][0], ring[-1][1]
            for pt in ring:
                x2, y2 = pt[0], pt[1]
                if y1 != y2:
                    lo, hi = (y1, y2) if y1 < y2 else (y2, y1)
                    b0 = math.floor(lo * 4.0)
                    b1 = math.floor(hi * 4.0)
                    seg = (x1, y1, x2, y2)
                    for b in range(b0, b1 + 1):
                        bands.setdefault(b, []).append(seg)
                x1, y1 = x2, y2
        self.bands = bands

    def contains(self, x: float, y: float) -> bool:
        minx, maxx, miny, maxy = self.bbox
        if x < minx or x > maxx or y < miny or y > maxy:
            return False
        segs = self.bands.get(math.floor(y * 4.0))
        if not segs:
            return False
        inside = False
        for x1, y1, x2, y2 in segs:
            if (y1 > y) != (y2 > y):
                if x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    inside = not inside
        return inside


class PolygonSet:
    """Bbox + latitude-band indexed GeoJSON MultiPolygon/Polygon containment helper."""

    def __init__(self, features: list[dict[str, Any]]) -> None:
        self.polys: list[tuple[tuple[float, float, float, float], _IndexedRing, list[_IndexedRing], dict[str, Any]]] = []
        for feat in features:
            geom = feat.get("geometry") or {}
            props = feat.get("properties") or {}
            gtype = geom.get("type")
            coords = geom.get("coordinates") or []
            poly_list = [coords] if gtype == "Polygon" else (coords if gtype == "MultiPolygon" else [])
            for poly in poly_list:
                if not poly or not poly[0]:
                    continue
                outer = _IndexedRing(poly[0])
                holes = [_IndexedRing(h) for h in poly[1:]] if len(poly) > 1 else []
                self.polys.append((outer.bbox, outer, holes, props))

    def contains(self, lng: float, lat: float) -> dict[str, Any] | None:
        for (minx, maxx, miny, maxy), outer, holes, props in self.polys:
            if lng < minx or lng > maxx or lat < miny or lat > maxy:
                continue
            if outer.contains(lng, lat):
                if not any(h.contains(lng, lat) for h in holes):
                    return props
        return None


def load_polygon_set(path: Path) -> PolygonSet:
    data = json.loads(path.read_text(encoding="utf-8"))
    return PolygonSet(data.get("features", []))


def build_hex_grid(
    proj: ChinaAlbers,
    china_polys: PolygonSet,
    east_asia_land: PolygonSet,
    ocean_rings: int = 8,
) -> tuple[dict[tuple[int, int], dict[str, Any]], set[tuple[int, int]]]:
    """Generate China land hexes + coastal/ocean rings (never over foreign land)."""
    # Compute tight axial scan window dynamically for any hex_radius_km
    corners = [
        proj.lnglat_to_axial(lng, lat)
        for lng in (70.0, 104.0, 139.0)
        for lat in (16.5, 36.0, 55.5)
    ]
    min_q = min(c[0] for c in corners) - 4
    max_q = max(c[0] for c in corners) + 4
    min_r = min(c[1] for c in corners) - 4
    max_r = max(c[1] for c in corners) + 4

    vert_offsets = [(0.52 * math.cos(math.radians(60 * i - 30)), 0.52 * math.sin(math.radians(60 * i - 30))) for i in range(6)]
    land_hexes: dict[tuple[int, int], dict[str, Any]] = {}
    for r in range(min_r, max_r + 1):
        for q in range(min_q, max_q + 1):
            lng, lat = proj.axial_to_lnglat(q, r)
            if not (70.0 <= lng <= 139.0 and 16.5 <= lat <= 55.5):
                continue
            hit = china_polys.contains(lng, lat)
            if hit is None:
                cx, cy = axial_to_unit_xy(q, r)
                for ox, oy in vert_offsets:
                    vlng, vlat = proj.unit_to_lnglat(cx + ox, cy + oy)
                    hit = china_polys.contains(vlng, vlat)
                    if hit is not None:
                        break
            if hit is not None:
                land_hexes[(q, r)] = {
                    "q": q,
                    "r": r,
                    "lat": round(lat, 2),
                    "lng": round(lng, 2),
                    "isLand": True,
                    "iso": hit.get("ISO_A3") or hit.get("ADM0_A3") or "CHN",
                }

    # BFS out up to ocean_rings from land hexes, keeping only true sea hexes
    water_hexes: dict[tuple[int, int], int] = {}
    queue: deque[tuple[tuple[int, int], int]] = deque((qr, 0) for qr in land_hexes)
    visited = set(land_hexes)
    while queue:
        (q, r), dist = queue.popleft()
        if dist >= ocean_rings:
            continue
        for dq, dr in HEX_DIRS:
            nb = (q + dq, r + dr)
            if nb in visited:
                continue
            visited.add(nb)
            lng, lat = proj.axial_to_lnglat(nb[0], nb[1])
            if not (70.0 <= lng <= 140.0 and 15.0 <= lat <= 55.5):
                continue
            if east_asia_land.contains(lng, lat) is None:
                water_hexes[nb] = dist + 1
                queue.append((nb, dist + 1))

    all_tiles = dict(land_hexes)
    for (q, r), ring_dist in sorted(water_hexes.items()):
        lng, lat = proj.axial_to_lnglat(q, r)
        all_tiles[(q, r)] = {
            "q": q,
            "r": r,
            "lat": round(lat, 2),
            "lng": round(lng, 2),
            "isLand": False,
            "waterRing": ring_dist,
            "iso": None,
        }
    return all_tiles, set(land_hexes)


def _match_river_group(name: str) -> tuple[str, str] | None:
    low = (name or "").strip().lower()
    if not low:
        return None
    for gid, label, keywords in RIVER_GROUPS:
        for kw in keywords:
            if low == kw or low.startswith(kw + " ") or low.endswith(" " + kw) or (len(kw) >= 4 and kw in low):
                return gid, label
    return None


def _build_vertex_dual_graph(
    land_set: set[tuple[int, int]],
) -> tuple[dict[tuple[int, int], tuple[float, float]], dict[tuple[int, int], list[tuple[tuple[int, int], tuple[int, int], int]]]]:
    """Build quantized hex-vertex graph for all land hexes."""
    verts: dict[tuple[int, int], tuple[float, float]] = {}
    adj: dict[tuple[int, int], list[tuple[tuple[int, int], tuple[int, int], int]]] = {}

    def vkey(vx: float, vy: float) -> tuple[int, int]:
        return (round(vx * 1000), round(vy * 1000))

    for q, r in land_set:
        pts = hex_vertices_unit(q, r)
        keys = [vkey(px, py) for px, py in pts]
        for k, pt in zip(keys, pts):
            verts[k] = pt
        for e in range(6):
            ka, kb = keys[e], keys[(e + 1) % 6]
            adj.setdefault(ka, []).append((kb, (q, r), e))
            adj.setdefault(kb, []).append((ka, (q, r), e))
    return verts, adj


def _shortest_vertex_path(
    start: tuple[int, int],
    goal: tuple[int, int],
    verts: dict[tuple[int, int], tuple[float, float]],
    adj: dict[tuple[int, int], list[tuple[tuple[int, int], tuple[int, int], int]]],
    max_steps: int = 8,
) -> list[tuple[tuple[int, int], tuple[int, int]]]:
    if start == goal:
        return []
    gx, gy = verts[goal]
    pq: list[tuple[float, int, tuple[int, int]]] = [(0.0, 0, start)]
    prev: dict[tuple[int, int], tuple[int, int] | None] = {start: None}
    gscore: dict[tuple[int, int], int] = {start: 0}
    while pq:
        _, steps, cur = heapq.heappop(pq)
        if cur == goal:
            edges: list[tuple[tuple[int, int], tuple[int, int]]] = []
            node = goal
            while prev[node] is not None:
                p = prev[node]
                assert p is not None
                edges.append((p, node))
                node = p
            edges.reverse()
            return edges
        if steps >= max_steps:
            continue
        seen_nb: set[tuple[int, int]] = set()
        for nb, _, _ in adj.get(cur, ()):
            if nb in seen_nb:
                continue
            seen_nb.add(nb)
            ns = steps + 1
            if ns < gscore.get(nb, 999):
                gscore[nb] = ns
                prev[nb] = cur
                nx, ny = verts[nb]
                heapq.heappush(pq, (ns + math.hypot(nx - gx, ny - gy), ns, nb))
    return []


def extract_rivers_and_lakes(
    proj: ChinaAlbers,
    land_set: set[tuple[int, int]],
    rivers_path: Path,
    lakes_path: Path,
) -> tuple[dict[tuple[int, int], int], list[dict[str, Any]], set[tuple[int, int]]]:
    """Trace Natural Earth 10m rivers onto land hex edges and detect major lakes."""
    verts, adj = _build_vertex_dual_graph(land_set)
    # Build lookup from unordered vertex pair -> list of (tile_qr, edge_idx)
    edge_owners: dict[tuple[tuple[int, int], tuple[int, int]], list[tuple[tuple[int, int], int]]] = {}
    for ka, entries in adj.items():
        for kb, qr, e in entries:
            pair = (ka, kb) if ka < kb else (kb, ka)
            edge_owners.setdefault(pair, []).append((qr, e))

    # Bucket vertices in a spatial grid (cell size 1.0 unit) for O(1) nearest vertex lookup
    grid: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for vk, (vx, vy) in verts.items():
        grid.setdefault((math.floor(vx), math.floor(vy)), []).append(vk)

    def nearest_vertex(ux: float, uy: float) -> tuple[int, int] | None:
        gx, gy = math.floor(ux), math.floor(uy)
        best_k: tuple[int, int] | None = None
        best_d2 = 0.85 * 0.85
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for vk in grid.get((gx + dx, gy + dy), ()):
                    vx, vy = verts[vk]
                    d2 = (vx - ux) ** 2 + (vy - uy) ** 2
                    if d2 < best_d2:
                        best_d2 = d2
                        best_k = vk
        return best_k

    river_masks: dict[tuple[int, int], int] = {}
    group_edges: dict[str, set[tuple[tuple[int, int], tuple[int, int]]]] = {}
    group_labels: dict[str, str] = {}
    group_samples: dict[str, list[tuple[int, int]]] = {}

    rivers_gj = json.loads(rivers_path.read_text(encoding="utf-8"))
    for feat in rivers_gj.get("features", []):
        props = feat.get("properties") or {}
        sr = props.get("scalerank")
        name = props.get("name") or props.get("name_en") or ""
        matched = _match_river_group(name)
        if matched is None and (sr is None or sr > 5):
            continue
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        lines = [geom.get("coordinates", [])] if gtype == "LineString" else (geom.get("coordinates", []) if gtype == "MultiLineString" else [])
        for line in lines:
            if len(line) < 2:
                continue
            prev_vk: tuple[int, int] | None = None
            for pt in line:
                lng, lat = pt[0], pt[1]
                ux, uy = proj.lnglat_to_unit(lng, lat)
                vk = nearest_vertex(ux, uy)
                if vk is None:
                    prev_vk = None
                    continue
                if prev_vk is not None and vk != prev_vk:
                    vx0, vy0 = verts[prev_vk]
                    vx1, vy1 = verts[vk]
                    if math.hypot(vx1 - vx0, vy1 - vy0) <= 3.5:
                        for ea, eb in _shortest_vertex_path(prev_vk, vk, verts, adj, max_steps=6):
                            pair = (ea, eb) if ea < eb else (eb, ea)
                            owners = edge_owners.get(pair, ())
                            # Keep edges that touch at least one interior land hex
                            if not owners:
                                continue
                            for qr, e_idx in owners:
                                river_masks[qr] = river_masks.get(qr, 0) | (1 << e_idx)
                            if matched is not None:
                                gid, glabel = matched
                                group_labels[gid] = glabel
                                group_edges.setdefault(gid, set()).add(pair)
                                group_samples.setdefault(gid, []).append(owners[0][0])
                prev_vk = vk

    river_infos: list[dict[str, Any]] = []
    for gid, edges in sorted(group_edges.items(), key=lambda kv: -len(kv[1])):
        if len(edges) < 3:
            continue
        samples = group_samples[gid]
        # Deterministic median-by-longitude tile for map label placement
        samples_sorted = sorted(samples, key=lambda qr: (axial_to_unit_xy(qr[0], qr[1])[0], qr[1]))
        mid_qr = samples_sorted[len(samples_sorted) // 2]
        river_infos.append({
            "id": gid,
            "name": group_labels[gid],
            "labelQ": mid_qr[0],
            "labelR": mid_qr[1],
            "edgeCount": len(edges),
        })

    # Detect major Chinese lakes on land hexes
    lakes_gj = json.loads(lakes_path.read_text(encoding="utf-8"))
    china_lakes = PolygonSet([
        f for f in lakes_gj.get("features", [])
        if any(kw in ((f.get("properties") or {}).get("name") or "").lower() for kw in MAJOR_LAKE_KEYWORDS)
    ])
    lake_hexes: set[tuple[int, int]] = set()
    for qr in land_set:
        lng, lat = proj.axial_to_lnglat(qr[0], qr[1])
        if china_lakes.contains(lng, lat) is not None:
            lake_hexes.add(qr)
        else:
            cx, cy = axial_to_unit_xy(qr[0], qr[1])
            for i in range(6):
                ang = math.radians(60 * i)
                vlng, vlat = proj.unit_to_lnglat(cx + 0.45 * math.cos(ang), cy + 0.45 * math.sin(ang))
                if china_lakes.contains(vlng, vlat) is not None:
                    lake_hexes.add(qr)
                    break

    return river_masks, river_infos, lake_hexes


def compute_border_edges(tiles_by_qr: dict[tuple[int, int], dict[str, Any]]) -> None:
    """Populate borderEdges bitmask (province borders + outer national land frontiers)."""
    for (q, r), tile in tiles_by_qr.items():
        if not tile["isLand"]:
            tile["borderEdges"] = 0
            continue
        mask = 0
        prov = tile.get("province")
        for e, (dq, dr) in enumerate(HEX_DIRS):
            nb = tiles_by_qr.get((q + dq, r + dr))
            if nb is None:
                # Outer national land border (adjacent to foreign land)
                mask |= 1 << e
            elif nb["isLand"] and nb.get("province") != prov:
                mask |= 1 << e
        tile["borderEdges"] = mask


def find_land_corridor_path(
    start: tuple[int, int],
    goal: tuple[int, int],
    land_set: set[tuple[int, int]],
    hsr_cost_by_qr: dict[tuple[int, int], float],
) -> list[list[int]]:
    """A* shortest hex path through land hexes preferring low-HSR-distance tiles."""
    if start == goal:
        return [[start[0], start[1]]]
    pq: list[tuple[float, float, tuple[int, int]]] = [(0.0, 0.0, start)]
    prev: dict[tuple[int, int], tuple[int, int] | None] = {start: None}
    best_g: dict[tuple[int, int], float] = {start: 0.0}
    while pq:
        _, g, cur = heapq.heappop(pq)
        if cur == goal:
            out: list[list[int]] = []
            node: tuple[int, int] | None = goal
            while node is not None:
                out.append([node[0], node[1]])
                node = prev[node]
            out.reverse()
            return out
        if g > best_g.get(cur, 1e9):
            continue
        for dq, dr in HEX_DIRS:
            nb = (cur[0] + dq, cur[1] + dr)
            if nb not in land_set:
                continue
            hsr_pen = min(hsr_cost_by_qr.get(nb, 120.0), 300.0) / 300.0 * 0.45
            ng = g + 1.0 + hsr_pen
            if ng < best_g.get(nb, 1e9):
                best_g[nb] = ng
                prev[nb] = cur
                heapq.heappush(pq, (ng + hex_distance(nb, goal), ng, nb))
    return [[start[0], start[1]], [goal[0], goal[1]]]
