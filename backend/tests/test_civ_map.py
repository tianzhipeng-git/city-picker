"""Unit tests for the 25 km high-density Civilization VI-style China hex map pipeline."""

from __future__ import annotations

import gzip
import json
from pathlib import Path
import sys
import tempfile
import unittest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "pipeline"))

from civ_geo import HEX_DIRS, ChinaAlbers, axial_to_unit_xy, unit_xy_to_axial  # noqa: E402
from build_civ_map import build_civ_map, decode_tiles_columnar  # noqa: E402

VALID_TERRAINS = {
    "ocean", "coast", "grassland", "plains", "desert",
    "tundra", "snow", "hills", "mountain", "plateau",
}
VALID_FEATURES = {"none", "forest", "rainforest", "marsh", "bamboo", "oasis", "karst"}
VALID_TIERS = {"capital", "metropolis", "city", "town"}
VALID_DISTRICTS = {
    "campus", "commercial", "industrial", "theater",
    "harbor", "preserve", "holy_site", "aerodrome",
}
VALID_WONDER_CATEGORIES = {"natural", "cultural", "scientific", "engineering"}
VALID_WONDER_ICONS = {
    "great_wall", "forbidden_city", "potala", "terracotta",
    "grotto", "dam", "pagoda", "mountain", "observatory", "bridge",
}
YIELD_KEYS = ("food", "production", "gold", "science", "culture", "appeal")
LENS_KEYS = (
    "livability", "climate", "gold", "housing", "culture",
    "transport", "medical", "safety", "population",
)


class CivMapPipelineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out_a = Path(cls.tmp.name) / "civ-map-a.json"
        cls.out_b = Path(cls.tmp.name) / "civ-map-b.json"
        cls.payload_a = build_civ_map(out_path=cls.out_a)
        cls.payload_b = build_civ_map(out_path=cls.out_b)
        cls.tiles_a = decode_tiles_columnar(cls.payload_a["tilesColumnar"])

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def test_projection_and_hex_roundtrip(self) -> None:
        proj = ChinaAlbers(hex_radius_km=25.0)
        for lng, lat in [(116.4, 39.9), (121.5, 31.2), (104.1, 30.7), (91.1, 29.6), (87.6, 43.8), (110.3, 20.0)]:
            x, y = proj.forward_km(lng, lat)
            lng2, lat2 = proj.inverse_km(x, y)
            self.assertAlmostEqual(lng, lng2, places=4)
            self.assertAlmostEqual(lat, lat2, places=4)
        for q, r in [(0, 0), (5, -7), (-25, 18), (42, -31)]:
            ux, uy = axial_to_unit_xy(q, r)
            self.assertEqual((q, r), unit_xy_to_axial(ux, uy))

    def test_deterministic_columnar_output_and_compact_size(self) -> None:
        raw_a = self.out_a.read_bytes()
        raw_b = self.out_b.read_bytes()
        self.assertEqual(raw_a, raw_b, "civ-map.json must be byte-for-byte deterministic")
        size_kb = len(raw_a) / 1024.0
        gzip_kb = len(gzip.compress(raw_a, compresslevel=6)) / 1024.0
        self.assertGreaterEqual(size_kb, 900.0)
        self.assertLessEqual(size_kb, 2800.0)
        self.assertLessEqual(gzip_kb, 700.0)

        parsed = json.loads(raw_a.decode("utf-8"))
        self.assertIn("tilesColumnar", parsed)
        self.assertNotIn("tiles", parsed)
        decoded = decode_tiles_columnar(parsed["tilesColumnar"])
        self.assertEqual(parsed["meta"]["hexCount"], len(decoded))
        self.assertEqual(parsed["meta"]["landHexCount"], parsed["tilesColumnar"]["landCount"])

    def test_high_density_25km_hex_grid_and_geography(self) -> None:
        meta = self.payload_a["meta"]
        tiles = self.tiles_a
        self.assertEqual(meta["projection"]["hexRadiusKm"], 25.0)
        self.assertGreaterEqual(meta["hexCount"], 6200)
        self.assertLessEqual(meta["hexCount"], 8600)
        self.assertGreaterEqual(meta["landHexCount"], 5400)
        self.assertGreaterEqual(meta["waterHexCount"], 700)
        self.assertEqual(meta["countyCount"], 2978)
        self.assertEqual(sum(t["countyCount"] for t in tiles), 2978)

        provs = {t["province"] for t in tiles if t["isLand"] and t["province"]}
        self.assertGreaterEqual(len(provs), 31)
        self.assertIn("海南省", provs)
        self.assertIn("台湾省", provs)
        self.assertIn("西藏自治区", provs)
        self.assertIn("新疆维吾尔自治区", provs)

        farmland_count = sum(1 for t in tiles if t.get("isFarmland"))
        self.assertGreater(farmland_count, 300)

        tile_map = {(t["q"], t["r"]): t for t in tiles}
        for t in tiles:
            self.assertIn(t["terrain"], VALID_TERRAINS)
            self.assertIn(t["feature"], VALID_FEATURES)
            self.assertGreaterEqual(t["riverEdges"], 0)
            self.assertLessEqual(t["riverEdges"], 63)
            self.assertGreaterEqual(t["borderEdges"], 0)
            self.assertLessEqual(t["borderEdges"], 63)
            if t["isLand"]:
                self.assertIsNotNone(t["yields"])
                if t["province"] != "台湾省" and t["metrics"]["elevation"] is not None:
                    self.assertIsNotNone(t["primaryCountyCode"], "Mainland hexes should link to nearest county")
                for k in YIELD_KEYS:
                    v = t["yields"][k]
                    self.assertGreaterEqual(v, 0.0)
                    self.assertLessEqual(v, 10.0)
                for e, (dq, dr) in enumerate(HEX_DIRS):
                    if t["riverEdges"] & (1 << e):
                        nb = tile_map.get((t["q"] + dq, t["r"] + dr))
                        if nb and nb["isLand"]:
                            opp = (e + 3) % 6
                            self.assertTrue(
                                bool(nb["riverEdges"] & (1 << opp)),
                                f"Asymmetric river edge between {(t['q'], t['r'])} and {(nb['q'], nb['r'])}",
                            )

    def test_rivers_wonders_cities_corridors_and_sources(self) -> None:
        p = self.payload_a
        meta = p["meta"]

        sources = meta["sourcesUsed"]
        self.assertEqual(len(sources), 3)
        self.assertEqual([s["kind"] for s in sources], ["existing", "new_public_1", "new_public_2"])

        self.assertGreater(meta["riverEdgeCount"], 600)
        river_names = {r["name"] for r in p["rivers"]}
        for major in ("长江", "黄河", "珠江", "松花江"):
            self.assertIn(major, river_names)

        wonders = p["wonders"]
        self.assertGreaterEqual(len(wonders), 35)
        self.assertLessEqual(len(wonders), 45)
        used_icons = {w["iconKey"] for w in wonders}
        self.assertEqual(used_icons, VALID_WONDER_ICONS, "All 10 2.5D wonder icon keys must be used")
        for w in wonders:
            self.assertIn(w["category"], VALID_WONDER_CATEGORIES)
            self.assertTrue(w["yieldBonus"])

        cities = p["cities"]
        self.assertGreaterEqual(len(cities), 300)
        self.assertLessEqual(len(cities), 370)
        capitals = {c["name"] for c in cities if c["tier"] == "capital"}
        self.assertEqual(len(capitals), 31)
        for must_have in ("北京", "上海", "天津", "重庆", "成都", "广州", "拉萨", "乌鲁木齐", "海口"):
            self.assertIn(must_have, capitals)
        city_hexes = [(c["hexQ"], c["hexR"]) for c in cities]
        self.assertEqual(len(city_hexes), len(set(city_hexes)), "No two cities may share a hex")
        for c in cities:
            self.assertIn(c["tier"], VALID_TIERS)
            self.assertGreaterEqual(c["civPop"], 1)
            self.assertLessEqual(c["civPop"], 25)
            self.assertGreaterEqual(len(c["districts"]), 1)
            self.assertLessEqual(len(c["districts"]), 4)
            for d in c["districts"]:
                self.assertIn(d, VALID_DISTRICTS)

        self.assertGreaterEqual(len(p["corridors"]), 18)
        for lk in LENS_KEYS:
            self.assertIn(lk, meta["lensScales"])
            sc = meta["lensScales"][lk]
            self.assertLessEqual(sc["min"], sc["p10"])
            self.assertLessEqual(sc["p10"], sc["p50"])
            self.assertLessEqual(sc["p50"], sc["p90"])
            self.assertLessEqual(sc["p90"], sc["max"])
        self.assertGreaterEqual(len(p["provinces"]), 31)


if __name__ == "__main__":
    unittest.main()
