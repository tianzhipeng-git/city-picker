import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from app import db
from app.main import app


CONTRACT_FIELDS = {
    'elevation_m', 'relief_5km_m', 'coord_scope',
    'pm25_chap', 'pm25_annual', 'aqi_good_days',
    'humidity_annual', 'muggy_days', 'damp_cold_days',
    'housing_price_county', 'new_housing_price_county', 'housing_price_city',
    'pop_census7', 'aging_rate_65_county', 'aging_rate_65_city',
    'urban_rate_county', 'urban_rate_city', 'gdp_county', 'gdp_pc_county',
    'disp_income_urban_county', 'hospital_beds_county', 'ntl_dn_city',
    'rail_distance_km', 'nearest_rail_name', 'hsr_distance_km', 'nearest_hsr_name',
    'tertiary_hospitals', 'tertiary_hospital_km', 'nearest_tertiary_hospital',
    'typhoon_count_50y', 'typhoon_max_wind_ms', 'seismic_intensity', 'seismic_pga',
    'scenic_5a', 'scenic_4a_plus', 'scenic_a_count',
    'heritage_count', 'food_heritage_count', 'gi_products', 'traditional_villages',
    'score_climate', 'score_climate_winter', 'score_climate_summer',
    'score_medical', 'score_transport', 'score_cost', 'score_livability', 'score_safety',
    'cost_tier', 'cost_is_imputed', 'osm_completeness',
    'cluster_id', 'cluster_name', 'is_pareto', 'insight_tags',
}

SIMILAR_ITEM_KEYS = {
    'code', 'name', 'province_name', 'city_name', 'similarity', 'reason',
    'lying_index', 'score_climate', 'housing_price_county', 'cost_tier',
    'elevation_m', 'hsr_distance_km', 'tertiary_hospital_km',
}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.original = db.DB_PATH
        db.DB_PATH = Path(self.temp.name) / 'test.db'
        db.init_db()
        with db.connection() as conn:
            conn.executemany(
                '''INSERT INTO counties(
                    code, name, province_name, city_name, type,
                    score_climate, score_climate_winter, score_climate_summer,
                    score_medical, score_transport, score_cost, score_livability, score_safety,
                    lying_index, cost_tier, cost_is_imputed, osm_completeness,
                    cluster_id, cluster_name, pca_x, pca_y, is_pareto, insight_tags,
                    airport_distance_km, elevation_m, pm25_chap, hsr_distance_km, nearest_hsr_name,
                    tertiary_hospitals, tertiary_hospital_km, typhoon_count_50y,
                    housing_price_county, chain_stores, hospitals
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                [
                    ('000001', '甲县', '测试省', '测试市', '县',
                     80, 90, 60, 70, 60, None, 75, 85,
                     75.2, '中等', 0, 1.0, 2, '低纬温和常春型', 1.25, -0.5, 1, '["四季如春","深呼吸氧吧"]',
                     None, 1650.0, 22.5, 12.0, '甲西站', 0, 45.0, 0, 5200.0, 0, 0),
                    ('000002', '乙县', '测试省', '测试市', '县',
                     65, 50, 88, 85, 90, 55, 70, 60,
                     70.8, '偏高', 0, 1.0, 3, '都市圈高配便利型', -0.8, 2.1, 0, '["双铁三甲直达"]',
                     50, 50.0, 38.0, 5.0, '乙东站', 3, 3.5, 12, 15000.0, 5, 2),
                    ('000003', '丙县', '另一省', '另一市', '市辖区',
                     None, None, None, None, None, None, None, None,
                     None, '低成本', 1, 0.42, 0, '高原清凉净空型', None, None, 0, None,
                     20, 2900.0, 10.5, 85.0, '丙站', None, 120.0, 0, None, 0, None),
                ],
            )
            conn.executemany(
                'INSERT INTO mining_clusters VALUES(?,?,?,?,?,?,?)',
                [
                    (0, '高原清凉净空型', '#0ea5e9', 1, '高海拔净空',
                     json.dumps([{'code': '000003', 'name': '丙县', 'province_name': '另一省'}], ensure_ascii=False),
                     json.dumps({'score_climate': 55.0}, ensure_ascii=False)),
                    (2, '低纬温和常春型', '#10b981', 1, '温和少湿冷',
                     json.dumps([{'code': '000001', 'name': '甲县', 'province_name': '测试省'}], ensure_ascii=False),
                     json.dumps({'score_climate': 80.0, 'score_medical': 70.0}, ensure_ascii=False)),
                ],
            )
            conn.executemany(
                'INSERT INTO county_similar(code, kind, rank, target_code, similarity, reason) VALUES(?,?,?,?,?,?)',
                [
                    ('000002', 'climate', 1, '000001', 91.2, '气候相似度 91.2% · 温差相近'),
                    ('000002', 'alt', 1, '000001', 88.5, '气候相似 88.5% · 实测二手房均价低 65%'),
                ],
            )
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        db.DB_PATH = self.original
        self.temp.cleanup()

    def test_meta_contract(self):
        meta = self.client.get('/api/meta').json()
        self.assertEqual(set(meta['default_weights'].keys()), {
            'w_climate', 'w_medical', 'w_transport', 'w_cost', 'w_livability', 'w_safety',
        })
        self.assertEqual(len(meta['personas']), 5)
        self.assertEqual([p['id'] for p in meta['personas']], [
            'retirement', 'nomad', 'winter_sun', 'summer_cool', 'cultural',
        ])
        self.assertEqual(meta['pareto_count'], 1)
        self.assertEqual(len(meta['clusters']), 2)

    def test_all_counties_and_parsed_tags(self):
        result = self.client.get('/api/counties').json()
        self.assertEqual(result['total'], 3)
        self.assertEqual(result['items'][-1]['code'], '000003')
        self.assertTrue(CONTRACT_FIELDS.issubset(result['items'][0].keys()))
        by_code = {r['code']: r for r in result['items']}
        self.assertEqual(by_code['000001']['insight_tags'], ['四季如春', '深呼吸氧吧'])
        self.assertEqual(by_code['000003']['insight_tags'], [])

    def test_six_dim_weights_and_climate_modes(self):
        res = self.client.get(
            '/api/counties?w_climate=2&w_medical=2&w_transport=0&w_cost=2&w_livability=0&w_safety=0'
        ).json()
        by_code = {r['code']: r for r in res['items']}
        # 000001 has score_cost=None -> redistributed across climate(80) and medical(70) => 75.0
        self.assertEqual(by_code['000001']['weighted_index'], 75.0)
        self.assertAlmostEqual(sum(res['weights'].values()), 1.0)

        win = self.client.get('/api/counties?w_climate=1&w_medical=0&w_transport=0&w_cost=0&w_livability=0&w_safety=0&climate_mode=winter').json()
        self.assertEqual(win['items'][0]['code'], '000001')
        self.assertEqual(win['items'][0]['weighted_index'], 90.0)

        summ = self.client.get('/api/counties?w_climate=1&w_medical=0&w_transport=0&w_cost=0&w_livability=0&w_safety=0&climate_mode=summer').json()
        self.assertEqual(summ['items'][0]['code'], '000002')
        self.assertEqual(summ['items'][0]['weighted_index'], 88.0)

    def test_cluster_and_pareto_filters(self):
        c2 = self.client.get('/api/counties?cluster_id=2').json()
        self.assertEqual([r['code'] for r in c2['items']], ['000001'])
        pareto = self.client.get('/api/counties?pareto_only=1').json()
        self.assertEqual([r['code'] for r in pareto['items']], ['000001'])
        pareto_bool = self.client.get('/api/counties?pareto_only=true').json()
        self.assertEqual([r['code'] for r in pareto_bool['items']], ['000001'])

    def test_invalid_inputs_rejected(self):
        for val in ['nan', 'inf', '-1', 'oops']:
            self.assertEqual(self.client.get(f'/api/counties?w_climate={val}').status_code, 400)
        self.assertEqual(self.client.get(
            '/api/counties?w_climate=0&w_medical=0&w_transport=0&w_cost=0&w_livability=0&w_safety=0'
        ).status_code, 400)
        self.assertEqual(self.client.get('/api/counties?climate_mode=spring').status_code, 400)
        for bad_cid in ['-1', '7', 'abc', '1.5']:
            self.assertEqual(self.client.get(f'/api/counties?cluster_id={bad_cid}').status_code, 400)
        for val in ['nan', 'inf']:
            self.assertEqual(self.client.get(f'/api/counties?temp_jan_min={val}').status_code, 400)
        self.assertEqual(self.client.get('/api/counties?sort=name;DROP').status_code, 400)
        self.assertEqual(self.client.get('/api/counties?oops_min=1').status_code, 400)

    def test_detail_similar_and_sources(self):
        detail = self.client.get('/api/counties/000002').json()
        self.assertEqual(detail['insight_tags'], ['双铁三甲直达'])
        self.assertEqual(len(detail['similar_climate']), 1)
        self.assertEqual(len(detail['similar_alt']), 1)
        self.assertEqual(set(detail['similar_climate'][0].keys()), SIMILAR_ITEM_KEYS)
        self.assertEqual(set(detail['similar_alt'][0].keys()), SIMILAR_ITEM_KEYS)
        self.assertEqual(detail['similar_alt'][0]['code'], '000001')
        self.assertEqual(self.client.get('/api/counties/nope').status_code, 404)

        sources = {s['id']: s for s in self.client.get('/api/sources').json()['items']}
        self.assertEqual(sources['typhoons']['available'], 3)
        self.assertEqual(sources['shops']['available'], 1)

    def test_stats_clusters_and_distributions(self):
        sc = self.client.get('/api/stats/clusters').json()
        self.assertEqual(len(sc['clusters']), 2)
        self.assertIsInstance(sc['clusters'][1]['top_codes'], list)
        self.assertIsInstance(sc['clusters'][1]['avg_scores'], dict)
        self.assertEqual([p['code'] for p in sc['points']], ['000001', '000002'])
        dist = self.client.get('/api/stats/distributions').json()
        self.assertEqual(dist['score_climate']['n'], 2)
        self.assertEqual(dist['pm25_chap']['n'], 3)

    def test_points_and_legacy_schema_migration(self):
        with db.connection() as conn:
            conn.execute('UPDATE counties SET lat=25, lng=102')
        pts = self.client.get(
            '/api/counties/points?q=甲县&w_climate=1&w_medical=0&w_transport=0&w_cost=0&w_livability=0&w_safety=0&climate_mode=winter'
        ).json()
        self.assertEqual(len(pts['points']), 1)
        self.assertEqual(pts['points'][0]['lying_index'], 90.0)

        legacy_path = Path(self.temp.name) / 'legacy.db'
        c = sqlite3.connect(legacy_path)
        c.execute('CREATE TABLE counties (code TEXT PRIMARY KEY, name TEXT NOT NULL, score_obsolete REAL)')
        c.commit()
        c.close()
        prev = db.DB_PATH
        try:
            db.DB_PATH = legacy_path
            db.init_db()
            with db.connection() as conn:
                cols = {r[1] for r in conn.execute('PRAGMA table_info(counties)')}
            self.assertNotIn('score_obsolete', cols)
            self.assertTrue(CONTRACT_FIELDS.issubset(cols))
        finally:
            db.DB_PATH = prev


class ProductionDbIntegrityTests(unittest.TestCase):
    def test_production_db_coverage_and_mining(self):
        prod_db = db.DATA_DIR / 'city_picker.db'
        if not prod_db.exists():
            self.skipTest('production db absent')
        conn = sqlite3.connect(f'file:{prod_db}?mode=ro', uri=True)
        try:
            total = conn.execute('SELECT COUNT(*) FROM counties').fetchone()[0]
            coords = conn.execute('SELECT COUNT(*) FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL').fetchone()[0]
            bad_obs = conn.execute(
                "SELECT COUNT(*) FROM observations WHERE source_url NOT LIKE 'http%' OR period='' OR scope='' OR method=''"
            ).fetchone()[0]
            self.assertEqual(total, 2978)
            self.assertEqual(coords, 2978)
            self.assertEqual(bad_obs, 0)

            cols = {r[1] for r in conn.execute('PRAGMA table_info(counties)')}
            if 'score_climate' in cols:
                self.assertTrue(db.ACTIVE_SCORE_COLS.issubset(cols))
                self.assertEqual({c for c in cols if c.startswith('score_')} - db.ACTIVE_SCORE_COLS, set())
                scored = conn.execute('SELECT COUNT(score_climate) FROM counties').fetchone()[0]
                if scored > 0:
                    self.assertGreaterEqual(scored, 2976)
                    clusters = conn.execute('SELECT COUNT(*) FROM mining_clusters').fetchone()[0]
                    sim_cnt = conn.execute('SELECT COUNT(*) FROM county_similar').fetchone()[0]
                    pareto_cnt = conn.execute('SELECT COUNT(*) FROM counties WHERE is_pareto=1').fetchone()[0]
                    self.assertEqual(clusters, 7)
                    self.assertGreater(sim_cnt, 10000)
                    self.assertGreater(pareto_cnt, 0)
        finally:
            conn.close()


if __name__ == '__main__':
    unittest.main()
