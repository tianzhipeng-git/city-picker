"""Independent public-domain airport directory; retains original Wikidata metric."""
import csv
import io
import sys
from pathlib import Path
from datetime import datetime, timezone
import httpx
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, connection, init_db, log_step
from app.geo import haversine_km
from evidence import record
URL = 'https://ourairports.com/data/airports.csv'


def main():
    init_db()
    cache = DATA_DIR / 'raw' / 'airports.csv'
    cache.parent.mkdir(parents=True, exist_ok=True)
    if not cache.exists():
        response = httpx.get(URL, timeout=120, follow_redirects=True)
        response.raise_for_status()
        cache.write_text(response.text)
    airports = [r for r in csv.DictReader(io.StringIO(cache.read_text()))
                if r['iso_country']=='CN' and r['scheduled_service']=='yes'
                and r['type'] in ('medium_airport','large_airport')]
    if not airports:
        raise ValueError('No scheduled airports in directory; refusing empty publication')
    period = datetime.fromtimestamp(cache.stat().st_mtime, timezone.utc).date().isoformat()
    with connection() as conn:
        rows = conn.execute('SELECT code,lat,lng FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL').fetchall()
        for row in rows:
            distance, airport = min((haversine_km(row['lat'],row['lng'],float(a['latitude_deg']),float(a['longitude_deg'])),a['name']) for a in airports)
            conn.execute('UPDATE counties SET airport_distance_km=?,airport_name=? WHERE code=?',(round(distance,1),airport,row['code']))
            record(conn,row['code'],'airport_distance_km',round(distance,1),source='OurAirports',
                   url='https://ourairports.com/data/',period=period,scope='县中心直线距离',
                   method='CN 定期航班 medium/large 机场；非驾车距离',unit='km',text=airport)
    log_step('08_airports',f'{len(airports)} 个机场，{len(rows)} 县直线距离')


if __name__ == '__main__':
    main()
