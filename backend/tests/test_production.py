import importlib.util
import json
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path

from app import db

_EXPORT_PATH = Path(__file__).resolve().parents[1] / "pipeline" / "export_static.py"
_SPEC = importlib.util.spec_from_file_location("export_static", _EXPORT_PATH)
export_mod = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(export_mod)


class ProductionReadinessTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.original_db = db.DB_PATH
        self.db_file = Path(self.temp.name) / "prod_test.db"
        db.DB_PATH = self.db_file
        db.init_db()
        with db.connection() as conn:
            conn.executemany(
                """INSERT INTO counties(
                    code, name, province_name, city_name, type, lat, lng,
                    score_climate, score_climate_winter, score_climate_summer,
                    score_medical, score_transport, score_cost, score_livability, score_safety,
                    lying_index, cluster_id, cluster_name, pca_x, pca_y, is_pareto,
                    insight_tags, temp_annual, pm25_chap, typhoon_count_50y, chain_stores
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [
                    (
                        f"1000{i:02d}", f"测试{i}县", "云南省", "大理州", "县", 25.0 + i * 0.1, 100.0 + i * 0.1,
                        82.0, 88.0, 76.0, 70.0, 68.0, 74.0, 80.0, 85.0,
                        77.5, i % 3, "温和常春型", 1.1, -0.4, int(i == 1),
                        '["四季如春","适宜旅居"]', 16.5 + (i % 5), 18.2, 0, i % 2,
                    )
                    for i in range(1, 6)
                ],
            )

    def tearDown(self):
        for p in [self.db_file, Path(self.temp.name)]:
            if p.exists():
                try:
                    p.chmod(stat.S_IRWXU if p.is_dir() else stat.S_IRUSR | stat.S_IWUSR)
                except OSError:
                    pass
        db.DB_PATH = self.original_db
        self.temp.cleanup()

    def test_sqlite_pragmas_indexes_and_readonly_export(self):
        with db.read_connection() as conn:
            idxs = {
                r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='index'")
            }
            self.assertTrue({
                "counties_cluster_idx", "counties_pareto_idx",
                "counties_province_idx", "counties_type_idx", "counties_lying_idx",
                "observations_metric_scope_idx",
            }.issubset(idxs))
            with self.assertRaises(sqlite3.OperationalError):
                conn.execute("DELETE FROM counties")

        ro_db = Path(self.temp.name) / "ro.db"
        sqlite3.connect(ro_db).close()
        db.DB_PATH = ro_db
        db.init_db()
        with db.connection() as conn:
            conn.execute("INSERT INTO counties(code, name, temp_annual) VALUES('999999', '只读县', 18.0)")
            conn.execute("PRAGMA journal_mode=DELETE")
        ro_db.chmod(stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)
        try:
            db.init_db()
            out_dir = Path(self.temp.name) / "ro_export"
            stats = export_mod.export_static(db_path=ro_db, out_dir=out_dir)
            self.assertEqual(stats["counties"], 1)
            self.assertTrue((out_dir / "detail" / "999999.json").is_file())
        finally:
            ro_db.chmod(stat.S_IRUSR | stat.S_IWUSR)

    def test_production_db_and_exported_static_bundle(self):
        prod_db = db.DATA_DIR / "city_picker.db"
        if not prod_db.exists():
            self.skipTest("production db absent")
        conn = sqlite3.connect(f"file:{prod_db}?mode=ro", uri=True)
        try:
            total = conn.execute("SELECT COUNT(*) FROM counties").fetchone()[0]
            coords = conn.execute("SELECT COUNT(*) FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL").fetchone()[0]
            bad_obs = conn.execute(
                "SELECT COUNT(*) FROM observations WHERE source_url NOT LIKE 'http%' OR period='' OR scope='' OR method=''"
            ).fetchone()[0]
            self.assertEqual(total, 2978)
            self.assertEqual(coords, 2978)
            self.assertEqual(bad_obs, 0)

            cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
            self.assertTrue(db.ACTIVE_SCORE_COLS.issubset(cols))
            self.assertEqual({c for c in cols if c.startswith("score_")} - db.ACTIVE_SCORE_COLS, set())
            scored = conn.execute("SELECT COUNT(score_climate) FROM counties").fetchone()[0]
            self.assertGreaterEqual(scored, 2976)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM mining_clusters").fetchone()[0], 7)
            self.assertGreater(conn.execute("SELECT COUNT(*) FROM county_similar").fetchone()[0], 10000)
            self.assertGreater(conn.execute("SELECT COUNT(*) FROM counties WHERE is_pareto=1").fetchone()[0], 0)
        finally:
            conn.close()

        static_dir = export_mod.DEFAULT_OUT_DIR
        if static_dir.is_dir():
            counties = json.loads((static_dir / "counties.json").read_text(encoding="utf-8"))
            self.assertEqual(len(counties["rows"]), 2978)
            detail_files = list((static_dir / "detail").glob("*.json"))
            self.assertEqual(len(detail_files), 2978)
            self.assertTrue((static_dir / "civ-map.json").is_file())


if __name__ == "__main__":
    unittest.main()
