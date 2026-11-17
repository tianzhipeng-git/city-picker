import os
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import db
from app.main import create_app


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
                    for i in range(1, 16)
                ],
            )
    def tearDown(self):
        # Restore permissions in case a test marked temp files read-only
        for p in [self.db_file, Path(self.temp.name)]:
            if p.exists():
                try:
                    p.chmod(stat.S_IRWXU if p.is_dir() else stat.S_IRUSR | stat.S_IWUSR)
                except OSError:
                    pass
        db.DB_PATH = self.original_db
        self.temp.cleanup()

    def test_health_check_ok_and_unavailable(self):
        with TestClient(create_app()) as client:
            res = client.get("/api/health")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.json(), {"status": "ok", "counties": 15})
            self.assertEqual(res.headers.get("cache-control"), "no-store")

            missing = Path(self.temp.name) / "nonexistent_dir" / "missing.db"
            db.DB_PATH = missing
            bad = client.get("/api/health")
            self.assertEqual(bad.status_code, 503)
            self.assertFalse(missing.exists())

    def test_sqlite_pragmas_indexes_and_readonly_safety(self):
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

        # Simulate read-only database file in production container
        readonly_dir = Path(self.temp.name) / "ro_mount"
        readonly_dir.mkdir()
        ro_db = readonly_dir / "ro.db"
        conn = sqlite3.connect(ro_db)
        conn.close()
        db.DB_PATH = ro_db
        db.init_db()
        with db.connection() as conn:
            conn.execute("INSERT INTO counties(code, name, temp_annual) VALUES('999999', '只读县', 18.0)")
            conn.execute("PRAGMA journal_mode=DELETE")
        ro_db.chmod(stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)
        try:
            db.init_db()  # Must not crash when DB is mounted read-only
            with TestClient(create_app()) as client:
                self.assertEqual(client.get("/api/health").json()["counties"], 1)
                self.assertEqual(client.get("/api/counties").json()["total"], 1)
        finally:
            ro_db.chmod(stat.S_IRUSR | stat.S_IWUSR)

    def test_gzip_compression_and_cache_headers(self):
        with TestClient(create_app()) as client:
            for path, expected_max_age in [
                ("/api/meta", "max-age=300"),
                ("/api/sources", "max-age=300"),
                ("/api/stats/distributions", "max-age=300"),
                ("/api/stats/clusters", "max-age=300"),
                ("/api/counties/points", "max-age=120"),
                ("/api/counties", "max-age=60"),
                ("/api/counties/100001", "max-age=300"),
            ]:
                res = client.get(path, headers={"Accept-Encoding": "gzip"})
                self.assertEqual(res.status_code, 200, path)
                cc = res.headers.get("cache-control", "")
                self.assertIn("public", cc, path)
                self.assertIn(expected_max_age, cc, path)

            big = client.get("/api/counties", headers={"Accept-Encoding": "gzip"})
            self.assertEqual(big.headers.get("content-encoding"), "gzip")
            wire_bytes = int(big.headers["content-length"])
            self.assertLess(wire_bytes, len(big.content))

    def test_cors_env_configuration(self):
        with TestClient(create_app()) as default_client:
            ok = default_client.get("/api/health", headers={"Origin": "http://localhost:5173"})
            self.assertEqual(ok.headers.get("access-control-allow-origin"), "http://localhost:5173")
            blocked = default_client.get("/api/health", headers={"Origin": "https://evil.example.com"})
            self.assertIsNone(blocked.headers.get("access-control-allow-origin"))

        with patch.dict(os.environ, {"CORS_ORIGINS": "https://qiju.example.com/, https://sub.example.com"}):
            with TestClient(create_app()) as prod_client:
                res = prod_client.get("/api/meta", headers={"Origin": "https://qiju.example.com"})
                self.assertEqual(res.headers.get("access-control-allow-origin"), "https://qiju.example.com")
                pre = prod_client.options(
                    "/api/counties",
                    headers={
                        "Origin": "https://sub.example.com",
                        "Access-Control-Request-Method": "GET",
                    },
                )
                self.assertEqual(pre.status_code, 200)
                self.assertEqual(pre.headers.get("access-control-allow-origin"), "https://sub.example.com")
                deny = prod_client.get("/api/meta", headers={"Origin": "http://localhost:5173"})
                self.assertIsNone(deny.headers.get("access-control-allow-origin"))

    def test_security_boundaries_and_nonfinite_floats(self):
        with db.connection() as conn:
            conn.execute(
                "INSERT INTO counties(code, name, temp_annual, pm25_chap) VALUES('888888', '极值_100%县', 9e999, -9e999)"
            )
        with TestClient(create_app()) as client:
            for bad_query in [
                "page=0", "page=-2", "page=1000001", "page_size=0", "page_size=-1",
                "pareto_only=maybe", "order=sideways", f"q={'x' * 101}",
                "sort=lying_index;DROP TABLE counties",
            ]:
                self.assertEqual(client.get(f"/api/counties?{bad_query}").status_code, 400, bad_query)

            # Oversized page_size is safely capped at 500
            capped = client.get("/api/counties?page_size=9999").json()
            self.assertEqual(capped["page_size"], 500)

            # SQL LIKE wildcards in q must be escaped rather than matching all rows
            pct = client.get("/api/counties?q=100%25").json()
            self.assertEqual([r["code"] for r in pct["items"]], ["888888"])
            under = client.get("/api/counties?q=%E6%9E%81%E5%80%BC_").json()
            self.assertEqual([r["code"] for r in under["items"]], ["888888"])

            # Overlong county code rejected cleanly
            self.assertEqual(client.get(f"/api/counties/{'9' * 40}").status_code, 404)

            # Inf/-Inf in DB must serialize as null without 500 crash in detail or distributions
            detail = client.get("/api/counties/888888")
            self.assertEqual(detail.status_code, 200)
            self.assertIsNone(detail.json()["temp_annual"])
            dist = client.get("/api/stats/distributions")
            self.assertEqual(dist.status_code, 200)
            self.assertEqual(dist.json()["temp_annual"]["n"], 15)

    def test_static_dist_spa_fallback_and_path_traversal_protection(self):
        secret = Path(self.temp.name) / "secret.txt"
        secret.write_text("TOP_SECRET", encoding="utf-8")

        missing_dist = Path(self.temp.name) / "no_dist"
        with TestClient(create_app(dist_dir=missing_dist)) as no_spa_client:
            self.assertEqual(no_spa_client.get("/").status_code, 404)
            self.assertEqual(no_spa_client.get("/api/health").status_code, 200)

        dist = Path(self.temp.name) / "dist"
        (dist / "assets").mkdir(parents=True)
        (dist / "index.html").write_text("<!doctype html><title>栖居</title>", encoding="utf-8")
        (dist / "assets" / "index-abc.js").write_text("console.log('ok')", encoding="utf-8")
        (dist / "favicon.svg").write_text("<svg/>", encoding="utf-8")
        (dist / "leak_link").symlink_to(secret)

        with TestClient(create_app(dist_dir=dist)) as spa_client:
            root = spa_client.get("/")
            self.assertEqual(root.status_code, 200)
            self.assertIn("栖居", root.text)
            self.assertEqual(root.headers.get("cache-control"), "no-cache")
            self.assertEqual(spa_client.head("/").status_code, 200)

            route = spa_client.get("/compare")
            self.assertEqual(route.status_code, 200)
            self.assertIn("栖居", route.text)
            self.assertEqual(route.headers.get("cache-control"), "no-cache")

            js = spa_client.get("/assets/index-abc.js")
            self.assertEqual(js.status_code, 200)
            self.assertIn("immutable", js.headers.get("cache-control", ""))

            fav = spa_client.get("/favicon.svg")
            self.assertEqual(fav.status_code, 200)
            self.assertIn("max-age=3600", fav.headers.get("cache-control", ""))

            # Missing assets & unknown /api/* routes must return 404, never index.html
            for missing_url in ["/assets/missing.js", "/robots.txt", "/api", "/api/unknown", "/api/counties/1/2"]:
                r = spa_client.get(missing_url)
                self.assertEqual(r.status_code, 404, missing_url)
                self.assertNotIn("<!doctype html>", r.text)

            # Path traversal and symlink escape must all return 404 and never leak secret
            for attack in [
                "/%2e%2e/secret.txt",
                "/assets/%2e%2e/%2e%2e/secret.txt",
                "/%5c..%5csecret.txt",
                "/leak_link",
            ]:
                r = spa_client.get(attack)
                self.assertEqual(r.status_code, 404, attack)
                self.assertNotIn("TOP_SECRET", r.text)


if __name__ == "__main__":
    unittest.main()
