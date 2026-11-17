import sys
import unittest
from pathlib import Path
from datetime import date, timedelta
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / 'pipeline'))
from climate_metrics import hazards


class ClimateTests(unittest.TestCase):
    def daily(self, hot, rain):
        return {'time':[(date(2020,1,1)+timedelta(days=i)).isoformat() for i in range(len(hot))],
                'temperature_2m_max': hot, 'precipitation_sum':rain}

    def test_three_day_threshold_and_final_run(self):
        data = self.daily([35,35,34,35,36,37],[0,0,1,0,0,0])
        result = hazards(data)
        self.assertAlmostEqual(result['heatwave_days'],round(3/(6/365.25),1))
        self.assertEqual(result['dry_spell_days'],3)

    def test_missing_not_zero(self):
        result = hazards(self.daily([None]*365,[None]*365))
        self.assertIsNone(result['heatwave_days'])
        self.assertIsNone(result['dry_spell_days'])
        self.assertIsNone(result['heavy_rain_days'])

    def test_rain_and_no_heat(self):
        result = hazards(self.daily([20]*365,[50]+[0]*364))
        self.assertEqual(result['heatwave_days'],0)
        self.assertEqual(result['heavy_rain_days'],1)
        self.assertEqual(result['dry_spell_days'],364)

    def test_date_gap_breaks_run(self):
        data = self.daily([35,35,35],[0,0,0])
        data['time'][-1] = '2020-01-04'
        self.assertEqual(hazards(data)['heatwave_days'],0)
        self.assertEqual(hazards(data)['dry_spell_days'],2)
