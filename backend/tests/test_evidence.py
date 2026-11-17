import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from app import db

spec = importlib.util.spec_from_file_location('official',Path(__file__).resolve().parents[1] / 'pipeline' / '10_import_official.py')
official = importlib.util.module_from_spec(spec)
spec.loader.exec_module(official)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old = db.DB_PATH
        db.DB_PATH = Path(self.temp.name) / 'test.db'
        db.init_db()
        with db.connection() as conn:
            conn.execute("INSERT INTO counties(code,name) VALUES('000001','甲县')")
        self.row = dict(code='000001',county_name='甲县',metric='hospital_beds',value=50,
                        unit='张',source='官方',url='https://test.gov.cn/report',period='2024',method='核验原文')

    def tearDown(self):
        db.DB_PATH = self.old
        self.temp.cleanup()

    def ingest(self,rows):
        path = Path(self.temp.name) / 'records.json'
        path.write_text(json.dumps(rows))
        official.ingest(path)

    def test_idempotency(self):
        self.ingest([self.row]); self.ingest([self.row])
        with db.connection() as conn:
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM observations').fetchone()[0],1)

    def test_bad_county_rolls_back_whole_batch(self):
        with self.assertRaises(ValueError):
            self.ingest([self.row,{**self.row,'county_name':'乙县'}])
        with db.connection() as conn:
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM observations').fetchone()[0],0)

    def test_requires_official_url_and_real_value(self):
        for patch in [{'url':'javascript://test.gov.cn/report'},{'url':'https://example.com'}, {'value':float('nan')}, {'value':None}]:
            with self.assertRaises(ValueError):
                self.ingest([{**self.row,**patch}])
