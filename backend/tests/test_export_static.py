import importlib.util
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from app import db
from app.scoring import (
    DEFAULT_W,
    METRICS,
    PERSONAS,
    SORTED_METRICS,
    normalize_weights,
    score_columns_for_mode,
    weighted_expr,
)
from app.sources import build_sources, county_evidence

_EXPORT_PATH = Path(__file__).resolve().parents[1] / "pipeline" / "export_static.py"
_SPEC = importlib.util.spec_from_file_location("export_static", _EXPORT_PATH)
export_mod = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(export_mod)

CONTRACT_FIELDS = {
    "elevation_m", "relief_5km_m", "coord_scope",
    "pm25_chap", "pm25_annual", "aqi_good_days",
    "humidity_annual", "muggy_days", "damp_cold_days",
    "housing_price_county", "new_housing_price_county", "housing_price_city",
    "pop_census7", "aging_rate_65_county", "aging_rate_65_city",
    "urban_rate_county", "urban_rate_city", "gdp_county", "gdp_pc_county",
    "disp_income_urban_county", "hospital_beds_county", "ntl_dn_city",
    "rail_distance_km", "nearest_rail_name", "hsr_distance_km", "nearest_hsr_name",
    "hsr_hub_name", "hsr_drive_min", "hsr_daily_trains", "hsr_direct_cities",
    "airport_hub_name", "airport_drive_min", "airport_throughput_pax",
    "highway_distance_km", "highway_drive_min",
    "tertiary_hospitals", "tertiary_hospital_km", "nearest_tertiary_hospital",
    "typhoon_count_50y", "typhoon_max_wind_ms", "seismic_intensity", "seismic_pga",
    "scenic_5a", "scenic_4a_plus", "scenic_a_count",
    "heritage_count", "food_heritage_count", "gi_products", "traditional_villages",
    "score_climate", "score_climate_winter", "score_climate_summer",
    "score_medical", "score_transport", "score_cost", "score_livability", "score_safety",
    "cost_tier", "cost_is_imputed", "osm_completeness",
    "cluster_id", "cluster_name", "is_pareto", "insight_tags",
}

SIMILAR_ITEM_KEYS = {
    "code", "name", "province_name", "city_name", "similarity", "reason",
    "lying_index", "score_climate", "housing_price_county", "cost_tier",
    "elevation_m", "hsr_distance_km", "tertiary_hospital_km",
}

OBSERVATION_KEYS = {
    "metric", "value", "text_value", "unit", "source",
    "source_url", "period", "scope", "method", "retrieved_at",
}

SOURCE_ITEM_KEYS = {
    "id", "title", "dimension", "source", "url",
    "scope", "period", "note", "available", "zeros", "coverage",
}


class StaticExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.original_db = db.DB_PATH
        self.db_path = Path(self.temp.name) / "test.db"
        self.out_dir = Path(self.temp.name) / "out_data"
        db.DB_PATH = self.db_path
        db.init_db()
        with db.connection() as conn:
            conn.executemany(
                """INSERT INTO counties(
                    code, name, province_name, city_name, type,
                    score_climate, score_climate_winter, score_climate_summer,
                    score_medical, score_transport, score_cost, score_livability, score_safety,
                    lying_index, cost_tier, cost_is_imputed, osm_completeness,
                    cluster_id, cluster_name, pca_x, pca_y, is_pareto, insight_tags,
                    airport_distance_km, elevation_m, pm25_chap, hsr_distance_km, nearest_hsr_name,
                    tertiary_hospitals, tertiary_hospital_km, typhoon_count_50y,
                    housing_price_county, chain_stores, hospitals
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [
                    ("000002", "乙县", "测试省", "测试市", "县",
                     65, 50, 88, 85, 90, 55, 70, 60,
                     70.8, "偏高", 0, 1.0, 3, "都市圈高配便利型", -0.8, 2.1, 0, '["双铁三甲直达"]',
                     50, 50.0, 38.0, 5.0, "乙东站", 3, 3.5, 12, 15000.0, 5, 2),
                    ("000001", "甲县", "测试省", "测试市", "县",
                     80, 90, 60, 70, 60, None, 75, 85,
                     75.2, "中等", 0, 1.0, 2, "低纬温和常春型", 1.25, -0.5, 1, '["四季如春","深呼吸氧吧"]',
                     None, 1650.0, 22.5, 12.0, "甲西站", 0, 45.0, 0, 5200.0, 0, 0),
                    ("000003", "丙县", "另一省", "另一市", "市辖区",
                     None, None, None, None, None, None, None, None,
                     None, "低成本", 1, 0.42, 0, "高原清凉净空型", None, None, 0, "{bad_json",
                     20, 2900.0, 10.5, 85.0, "丙站", None, 120.0, 0, None, 0, None),
                ],
            )
            conn.executemany(
                "INSERT INTO mining_clusters VALUES(?,?,?,?,?,?,?)",
                [
                    (0, "高原清凉净空型", "#0ea5e9", 1, "高海拔净空",
                     json.dumps([{"code": "000003", "name": "丙县", "province_name": "另一省"}], ensure_ascii=False),
                     json.dumps({"score_climate": 55.0}, ensure_ascii=False)),
                    (2, "低纬温和常春型", "#10b981", 1, "温和少湿冷",
                     json.dumps([{"code": "000001", "name": "甲县", "province_name": "测试省"}], ensure_ascii=False),
                     json.dumps({"score_climate": 80.0, "score_medical": 70.0}, ensure_ascii=False)),
                ],
            )
            conn.executemany(
                "INSERT INTO climate_monthly(code, month, temp, precip) VALUES(?,?,?,?)",
                [("000002", 2, 12.5, 30.0), ("000002", 1, 10.0, 20.0)],
            )
            conn.executemany(
                "INSERT INTO county_similar(code, kind, rank, target_code, similarity, reason) VALUES(?,?,?,?,?,?)",
                [
                    ("000002", "climate", 1, "000001", 91.2, "气候相似度 91.2% · 温差相近"),
                    ("000002", "alt", 1, "000001", 88.5, "气候相似 88.5% · 实测二手房均价低 65%"),
                ],
            )
            conn.executemany(
                """INSERT INTO observations(
                    code, metric, value, text_value, unit, source, source_url, period, scope, method
                ) VALUES(?,?,?,?,?,?,?,?,?,?)""",
                [
                    ("000002", "hospital_beds", 800, None, "张", "公报23", "https://a.gov.cn", "2023", "县级", "原文"),
                    ("000002", "hospital_beds", 850, None, "张", "公报24", "https://a.gov.cn", "2024", "县级", "原文"),
                ],
            )
        db.log_step("04_compute_metrics", "测试评分完成")

    def tearDown(self):
        db.DB_PATH = self.original_db
        self.temp.cleanup()

    def test_export_static_contract(self):
        stats = export_mod.export_static(db_path=self.db_path, out_dir=self.out_dir)
        self.assertEqual(stats["counties"], 3)
        self.assertEqual(stats["details"], 3)

        counties = json.loads((self.out_dir / "counties.json").read_text(encoding="utf-8"))
        cols = counties["columns"]
        self.assertTrue(CONTRACT_FIELDS.issubset(set(cols)))
        self.assertTrue(METRICS.issubset(set(cols)))
        by_code = {dict(zip(cols, row))["code"]: dict(zip(cols, row)) for row in counties["rows"]}
        self.assertEqual([row[cols.index("code")] for row in counties["rows"]], ["000001", "000002", "000003"])
        self.assertEqual(by_code["000001"]["insight_tags"], ["四季如春", "深呼吸氧吧"])
        self.assertEqual(by_code["000003"]["insight_tags"], [])

        meta = json.loads((self.out_dir / "meta.json").read_text(encoding="utf-8"))
        self.assertEqual(meta["default_weights"], DEFAULT_W)
        self.assertEqual([p["id"] for p in meta["personas"]], [p["id"] for p in PERSONAS])
        self.assertEqual(meta["total"], 3)
        self.assertEqual(meta["scored"], 2)
        self.assertEqual(meta["pareto_count"], 1)
        self.assertEqual(len(meta["clusters"]), 2)
        self.assertIn("04_compute_metrics", meta["pipeline"])

        sources = json.loads((self.out_dir / "sources.json").read_text(encoding="utf-8"))
        self.assertEqual(sources["total"], 3)
        src_by_id = {s["id"]: s for s in sources["items"]}
        self.assertEqual(set(sources["items"][0].keys()), SOURCE_ITEM_KEYS)
        self.assertEqual(src_by_id["typhoons"]["available"], 3)
        self.assertEqual(src_by_id["shops"]["available"], 1)
        self.assertEqual(src_by_id["official"]["available"], 1)

        clusters = json.loads((self.out_dir / "clusters.json").read_text(encoding="utf-8"))
        self.assertEqual(len(clusters["clusters"]), 2)
        self.assertIsInstance(clusters["clusters"][1]["top_codes"], list)
        self.assertIsInstance(clusters["clusters"][1]["avg_scores"], dict)
        self.assertEqual([p["code"] for p in clusters["points"]], ["000001", "000002"])

        dist = json.loads((self.out_dir / "distributions.json").read_text(encoding="utf-8"))
        self.assertEqual(dist["score_climate"]["n"], 2)
        self.assertEqual(dist["pm25_chap"]["n"], 3)
        self.assertEqual(len(dist["pm25_chap"]["bins"]), 24)

        d2 = json.loads((self.out_dir / "detail" / "000002.json").read_text(encoding="utf-8"))
        self.assertEqual(set(d2.keys()), {"monthly_climate", "similar_climate", "similar_alt", "observations"})
        self.assertEqual([m["month"] for m in d2["monthly_climate"]], [1, 2])
        self.assertEqual(set(d2["similar_climate"][0].keys()), SIMILAR_ITEM_KEYS)
        self.assertEqual(set(d2["similar_alt"][0].keys()), SIMILAR_ITEM_KEYS)
        self.assertEqual(set(d2["observations"][0].keys()), OBSERVATION_KEYS)
        self.assertEqual([o["period"] for o in d2["observations"]], ["2024", "2023"])

        d3 = json.loads((self.out_dir / "detail" / "000003.json").read_text(encoding="utf-8"))
        self.assertEqual(d3, {"monthly_climate": [], "similar_climate": [], "similar_alt": [], "observations": []})

    def test_nonfinite_floats_and_atomic_swap(self):
        self.out_dir.mkdir(parents=True)
        (self.out_dir / "stale.json").write_text("{}", encoding="utf-8")

        with db.connection() as conn:
            conn.execute(
                "INSERT INTO counties(code, name, temp_annual, pm25_chap, pca_x, pca_y) "
                "VALUES('888888', '极值县', 9e999, -9e999, 9e999, 0.0)"
            )
            conn.execute("INSERT INTO climate_monthly VALUES('888888', 1, 9e999, -9e999)")

        export_mod.export_static(db_path=self.db_path, out_dir=self.out_dir)
        self.assertFalse((self.out_dir / "stale.json").exists())
        leftover = [p.name for p in self.out_dir.parent.iterdir() if ".tmp." in p.name or ".old." in p.name]
        self.assertEqual(leftover, [])

        counties = json.loads((self.out_dir / "counties.json").read_text(encoding="utf-8"))
        cols = counties["columns"]
        ext = next(dict(zip(cols, r)) for r in counties["rows"] if r[cols.index("code")] == "888888")
        self.assertIsNone(ext["temp_annual"])
        self.assertIsNone(ext["pm25_chap"])

        d_ext = json.loads((self.out_dir / "detail" / "888888.json").read_text(encoding="utf-8"))
        self.assertEqual(d_ext["monthly_climate"], [{"month": 1, "temp": None, "precip": None}])

        clusters = json.loads((self.out_dir / "clusters.json").read_text(encoding="utf-8"))
        self.assertNotIn("888888", [p["code"] for p in clusters["points"]])

        dist = json.loads((self.out_dir / "distributions.json").read_text(encoding="utf-8"))
        self.assertEqual(dist["pm25_chap"]["n"], 3)

        # Failed export must keep existing out_dir intact and clean up temp dir
        with self.assertRaises(FileNotFoundError):
            export_mod.export_static(db_path=Path(self.temp.name) / "missing.db", out_dir=self.out_dir)
        self.assertTrue((self.out_dir / "counties.json").is_file())
        leftover_after_err = [p.name for p in self.out_dir.parent.iterdir() if ".tmp." in p.name]
        self.assertEqual(leftover_after_err, [])

    def test_scoring_weights_and_climate_modes(self):
        self.assertEqual(len(SORTED_METRICS), len(METRICS))
        w = normalize_weights({"w_climate": 2, "w_medical": 2, "w_transport": 0, "w_cost": 2, "w_livability": 0, "w_safety": 0})
        self.assertAlmostEqual(sum(w.values()), 1.0)
        for bad in (
            {"w_climate": float("nan")},
            {"w_climate": float("inf")},
            {"w_climate": -1.0},
            {k: 0.0 for k in DEFAULT_W},
        ):
            with self.assertRaises(ValueError):
                normalize_weights(bad)
        with self.assertRaises(ValueError):
            score_columns_for_mode("spring")

        with db.read_connection() as conn:
            expr_all = weighted_expr(w, "all")
            row_all = conn.execute(f"SELECT ({expr_all}) FROM counties WHERE code='000001'").fetchone()[0]
            # 000001 has score_cost=None -> redistributed across climate(80) and medical(70) => 75.0
            self.assertEqual(row_all, 75.0)
            only_clim = {"w_climate": 1, "w_medical": 0, "w_transport": 0, "w_cost": 0, "w_livability": 0, "w_safety": 0}
            win = conn.execute(f"SELECT ({weighted_expr(only_clim, 'winter')}) FROM counties WHERE code='000001'").fetchone()[0]
            summ = conn.execute(f"SELECT ({weighted_expr(only_clim, 'summer')}) FROM counties WHERE code='000002'").fetchone()[0]
            self.assertEqual(win, 90.0)
            self.assertEqual(summ, 88.0)

    def test_legacy_schema_migration_and_evidence_helpers(self):
        ev = county_evidence("000002")
        self.assertEqual([o["period"] for o in ev["observations"]], ["2024", "2023"])
        self.assertEqual(build_sources()["total"], 3)

        legacy_path = Path(self.temp.name) / "legacy.db"
        c = sqlite3.connect(legacy_path)
        c.execute("CREATE TABLE counties (code TEXT PRIMARY KEY, name TEXT NOT NULL, score_obsolete REAL)")
        c.commit()
        c.close()
        db.DB_PATH = legacy_path
        db.init_db()
        with db.connection() as conn:
            cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
        self.assertNotIn("score_obsolete", cols)
        self.assertTrue(CONTRACT_FIELDS.issubset(cols))

    def test_transport_hub_scoring_and_missing_redistribution(self):
        import numpy as np
        m_path = Path(__file__).resolve().parents[1] / "pipeline" / "04_compute_metrics.py"
        spec = importlib.util.spec_from_file_location("compute_metrics", m_path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        proc_dir = Path(self.temp.name) / "proc"
        proc_dir.mkdir()
        (proc_dir / "rail_hub_stats.json").write_text(json.dumps({
            "stations": [
                {"id": "HUB", "name": "核心枢纽站", "lat": 31.2, "lng": 121.3,
                 "daily_g_trains": 300, "daily_dc_trains": 80, "daily_hsr_trains": 380,
                 "daily_total_trains": 380, "direct_cities": 160, "direct_capitals": 24},
                {"id": "TINY", "name": "支线小站", "lat": 27.8, "lng": 99.7,
                 "daily_g_trains": 0, "daily_dc_trains": 4, "daily_hsr_trains": 4,
                 "daily_total_trains": 4, "direct_cities": 3, "direct_capitals": 1},
            ],
        }), encoding="utf-8")
        (proc_dir / "airport_hub_stats.json").write_text(json.dumps({
            "airports": [
                {"id": "SHA", "iata": "SHA", "name": "上海虹桥国际机场", "lat": 31.2, "lng": 121.33, "throughput_pax": 48000000},
                {"id": "DIG", "iata": "DIG", "name": "迪庆香格里拉机场", "lat": 27.79, "lng": 99.68, "throughput_pax": 400000},
            ],
        }), encoding="utf-8")
        (proc_dir / "transport_routing.json").write_text(json.dumps({
            "counties": {
                "320583": {
                    "highway_distance_km": 4.0, "highway_drive_min": 8.0,
                    "hsr_candidates": [{"id": "HUB", "name": "核心枢纽站", "drive_min": 14.0}],
                    "rail_candidates": [{"id": "HUB", "name": "核心枢纽站", "drive_min": 14.0}],
                    "airport_candidates": [{"id": "SHA", "name": "上海虹桥国际机场", "drive_min": 42.0}],
                },
                "533401": {
                    "highway_distance_km": None, "highway_drive_min": None,
                    "hsr_candidates": [{"id": "TINY", "name": "支线小站", "drive_min": 10.0}],
                    "rail_candidates": [{"id": "TINY", "name": "支线小站", "drive_min": 10.0}],
                    "airport_candidates": [{"id": "DIG", "name": "迪庆香格里拉机场", "drive_min": 12.0}],
                },
            },
        }), encoding="utf-8")

        out = mod._compute_transport_metrics(
            ["320583", "533401"],
            np.array([31.38, 27.82]), np.array([120.98, 99.70]), np.array([1.01, 1.30]),
            np.array([5.0, 6.0]), np.array([5.0, 6.0]), np.array([40.0, 8.0]),
            data_dir=proc_dir,
        )
        # Major hub must clearly outscore remote feeder hub even when feeder is closer
        self.assertGreater(out["u_trans"][0], out["u_trans"][1] + 0.25)
        # Missing highway for 533401 must redistribute weights instead of producing NaN
        self.assertFalse(np.isnan(out["u_trans"][1]))
        self.assertEqual(out["hsr_hub_name"][0], "核心枢纽站")
        self.assertEqual(int(out["airport_throughput_pax"][0]), 48000000)

    def test_export_preserves_unmanaged_files(self):
        self.out_dir.mkdir(parents=True, exist_ok=True)
        civ_map = self.out_dir / "civ-map.json"
        civ_map.write_text('{"meta":{"ok":true}}', encoding="utf-8")

        export_mod.export_static(db_path=self.db_path, out_dir=self.out_dir)

        self.assertTrue(civ_map.is_file())
        self.assertEqual(civ_map.read_text(encoding="utf-8"), '{"meta":{"ok":true}}')
        self.assertTrue((self.out_dir / "counties.json").is_file())


if __name__ == "__main__":
    unittest.main()
