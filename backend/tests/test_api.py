import sqlite3
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from app import db
from app.main import app


PHASE4_CONTRACT_FIELDS = {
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
}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.original = db.DB_PATH
        db.DB_PATH = Path(self.temp.name) / 'test.db'
        db.init_db()
        with db.connection() as conn:
            conn.executemany('''INSERT INTO counties(
                code,name,province_name,city_name,type,
                score_winter,score_summer,score_comfort,score_scale,lying_index,airport_distance_km,
                elevation_m,pm25_chap,hsr_distance_km,nearest_hsr_name,
                tertiary_hospitals,tertiary_hospital_km,typhoon_count_50y,housing_price_county,
                chain_stores,hospitals
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',[
                ('000001','甲县','测试省','测试市','县',80,60,70,None,70,None, 1650.0,22.5,12.0,'甲西站', 0,45.0,0,5200.0, 0,0),
                ('000002','乙县','测试省','测试市','县',80,60,70,90,75,50,   50.0,38.0,5.0,'乙东站',   3,3.5,12,15000.0, 5,2),
                ('000003','丙县','另一省','另一市','市辖区',None,None,None,None,None,20, 2900.0,10.5,85.0,'丙站', None,120.0,0,None, 0,None)])
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        db.DB_PATH = self.original
        self.temp.cleanup()

    def test_all_counties_including_missing_scores(self):
        result = self.client.get('/api/counties').json()
        self.assertEqual(result['total'],3)
        self.assertEqual(result['items'][-1]['code'],'000003')
        self.assertTrue(PHASE4_CONTRACT_FIELDS.issubset(result['items'][0].keys()))

    def test_normalized_and_missing_aware(self):
        result = self.client.get('/api/counties?w_winter=3&w_summer=3&w_comfort=2.5&w_scale=1.5').json()
        row = next(r for r in result['items'] if r['code']=='000001')
        self.assertEqual(row['weighted_index'],70)
        self.assertAlmostEqual(sum(result['weights'].values()),1)
        self.assertLessEqual(max(r['weighted_index'] or 0 for r in result['items']),100)

    def test_invalid_weights(self):
        for value in ['nan','inf','-1','oops']:
            self.assertEqual(self.client.get(f'/api/counties?w_winter={value}').status_code,400)
        self.assertEqual(self.client.get('/api/counties?w_winter=0&w_summer=0&w_comfort=0&w_scale=0').status_code,400)

    def test_nonfinite_filters_rejected(self):
        for value in ['nan','inf']:
            self.assertEqual(self.client.get(f'/api/counties?temp_jan_min={value}').status_code,400)

    def test_search_parent_city(self):
        self.assertEqual(self.client.get('/api/counties?q=测试市').json()['total'],2)

    def test_null_last_ascending(self):
        items = self.client.get('/api/counties?sort=airport_distance_km&order=asc').json()['items']
        self.assertEqual([r['code'] for r in items],['000003','000002','000001'])

    def test_filter_excludes_missing(self):
        self.assertEqual(self.client.get('/api/counties?airport_distance_km_max=30').json()['total'],1)

    def test_phase4_filters_and_sorting(self):
        res = self.client.get(
            '/api/counties?elevation_m_max=2200&pm25_chap_max=35&hsr_distance_km_max=30&typhoon_count_50y_max=5&sort=pm25_chap&order=asc'
        ).json()
        self.assertEqual([r['code'] for r in res['items']], ['000001'])
        self.assertEqual(res['items'][0]['nearest_hsr_name'], '甲西站')
        sorted_hsr = self.client.get('/api/counties?sort=hsr_distance_km&order=asc').json()['items']
        self.assertEqual([r['code'] for r in sorted_hsr], ['000002', '000001', '000003'])

    def test_detail_and_evidence_and_zero_semantics(self):
        detail = self.client.get('/api/counties/000001').json()
        self.assertIn('source_notes', detail)
        self.assertTrue(PHASE4_CONTRACT_FIELDS.issubset(detail.keys()))
        self.assertEqual(self.client.get('/api/counties/nope').status_code,404)
        sources = {s['id']: s for s in self.client.get('/api/sources').json()['items']}
        self.assertEqual(sources['airports']['available'], 2)
        # 真实物理 0（台风 0 次、核实 0 三甲）不扣减；未核实 NULL 不计入
        self.assertEqual(sources['typhoons']['available'], 3)
        self.assertEqual(sources['typhoons']['zeros'], 2)
        self.assertEqual(sources['tertiary_medical']['available'], 2)
        self.assertEqual(sources['tertiary_medical']['zeros'], 1)
        # 存量 OSM 未收录 0 扣减
        self.assertEqual(sources['shops']['available'], 1)
        self.assertEqual(sources['medical']['available'], 1)

    def test_legacy_db_schema_migration(self):
        legacy_path = Path(self.temp.name) / 'legacy.db'
        c = sqlite3.connect(legacy_path)
        c.execute('CREATE TABLE counties (code TEXT PRIMARY KEY, name TEXT NOT NULL)')
        c.commit()
        c.close()
        prev = db.DB_PATH
        try:
            db.DB_PATH = legacy_path
            db.init_db()
            with db.connection() as conn:
                cols = {r[1] for r in conn.execute('PRAGMA table_info(counties)')}
            self.assertTrue(PHASE4_CONTRACT_FIELDS.issubset(cols))
        finally:
            db.DB_PATH = prev

    def test_distributions_include_phase4_metrics(self):
        dist = self.client.get('/api/stats/distributions').json()
        self.assertEqual(dist['pm25_chap']['n'], 3)
        self.assertEqual(dist['housing_price_county']['n'], 2)

    def test_map_matches_search_and_weight(self):
        with db.connection() as conn:
            conn.execute('UPDATE counties SET lat=25,lng=102')
        result = self.client.get('/api/counties/points?q=甲县&w_winter=1&w_summer=0&w_comfort=0&w_scale=0').json()
        self.assertEqual(len(result['points']),1)
        self.assertEqual(result['points'][0]['lying_index'],80)

    def test_stable_pagination(self):
        a = self.client.get('/api/counties?page_size=1&page=1').json()['items'][0]['code']
        b = self.client.get('/api/counties?page_size=1&page=2').json()['items'][0]['code']
        self.assertNotEqual(a,b)

    def test_sort_and_filter_injection_rejected(self):
        self.assertEqual(self.client.get('/api/counties?sort=name;DROP').status_code,400)
        self.assertEqual(self.client.get('/api/counties?oops_min=1').status_code,400)


class ProductionDbIntegrityTests(unittest.TestCase):
    def test_production_db_coverage_and_provenance(self):
        prod_db = db.DATA_DIR / 'city_picker.db'
        if not prod_db.exists():
            self.skipTest('production db absent')
        conn = sqlite3.connect(f'file:{prod_db}?mode=ro', uri=True)
        try:
            total = conn.execute('SELECT COUNT(*) FROM counties').fetchone()[0]
            coords = conn.execute('SELECT COUNT(*) FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL').fetchone()[0]
            eq_cov = conn.execute('SELECT COUNT(eq_count_50y) FROM counties').fetchone()[0]
            ap_cov = conn.execute('SELECT COUNT(airport_distance_km) FROM counties').fetchone()[0]
            ty_cov = conn.execute('SELECT COUNT(typhoon_count_50y) FROM counties').fetchone()[0]
            hsr_cov = conn.execute('SELECT COUNT(hsr_distance_km) FROM counties').fetchone()[0]
            bad_obs = conn.execute(
                "SELECT COUNT(*) FROM observations WHERE source_url NOT LIKE 'http%' OR period='' OR scope='' OR method=''"
            ).fetchone()[0]
            min_gdp_pc = conn.execute('SELECT MIN(gdp_pc_county) FROM counties WHERE gdp_pc_county IS NOT NULL').fetchone()[0]
            min_deposit = conn.execute('SELECT MIN(deposit_county) FROM counties WHERE deposit_county IS NOT NULL').fetchone()[0]
            inconsistent_3a = conn.execute(
                'SELECT COUNT(*) FROM counties WHERE tertiary_hospitals > 0 AND (tertiary_hospital_km IS NULL OR tertiary_hospital_km > 65)'
            ).fetchone()[0]
            self.assertEqual(total, 2978)
            self.assertEqual(coords, 2978)
            self.assertEqual(eq_cov, 2978)
            self.assertEqual(ap_cov, 2978)
            self.assertEqual(ty_cov, 2978)
            self.assertEqual(hsr_cov, 2978)
            self.assertEqual(bad_obs, 0)
            self.assertGreaterEqual(min_gdp_pc, 5000)
            self.assertGreaterEqual(min_deposit, 1.0)
            self.assertEqual(inconsistent_3a, 0)
        finally:
            conn.close()


if __name__ == '__main__':
    unittest.main()
