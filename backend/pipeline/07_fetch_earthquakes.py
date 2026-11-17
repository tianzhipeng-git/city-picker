"""USGS 1975–2024 M≥4.5 earthquakes within 100km; yearly cache, atomic publication."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, connection, init_db, log_step
from app.geo import haversine_km
from evidence import cached_json, record
URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query'


def main():
    init_db()
    events = {}
    for year in range(1975, 2025):
        data = cached_json(DATA_DIR / 'raw' / 'usgs' / f'{year}.json', URL, {
            'format': 'geojson', 'starttime': f'{year}-01-01',
            'endtime': f'{year+1}-01-01', 'minmagnitude': 4.5,
            'minlatitude': 15, 'maxlatitude': 56, 'minlongitude': 70,
            'maxlongitude': 138, 'eventtype': 'earthquake', 'limit': 20000,
        })
        if len(data['features']) >= 20000:
            raise ValueError(f'{year} exceeded USGS page limit; no metrics published')
        for event in data['features']:
            if event['properties']['time'] < 1735689600000:
                events[event['id']] = event
        print(f'USGS {year}: {len(data["features"])} events', flush=True)
    points = [(e['geometry']['coordinates'][1], e['geometry']['coordinates'][0],
               e['properties']['mag']) for e in events.values()]
    with connection() as conn:
        rows = conn.execute('SELECT code,lat,lng FROM counties WHERE lat IS NOT NULL AND lng IS NOT NULL').fetchall()
        for row in rows:
            nearby = [mag for lat,lng,mag in points if abs(lat-row['lat']) < 1
                      and haversine_km(lat,lng,row['lat'],row['lng']) <= 100]
            conn.execute('UPDATE counties SET eq_count_50y=?,eq_max_magnitude=? WHERE code=?',
                         (len(nearby), max(nearby) if nearby else None, row['code']))
            record(conn,row['code'],'eq_count_50y',len(nearby),source='USGS ComCat',url=URL,
                   period='1975–2024',scope='县中心100km',method='M≥4.5，按事件ID去重；历史暴露非未来风险',unit='次')
    log_step('07_usgs',f'{len(events)} 事件，{len(rows)} 县中心100km暴露统计')


if __name__ == '__main__':
    main()
