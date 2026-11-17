"""Import reviewed county-level official records, with strict code and provenance validation."""
import argparse
import json
import math
import sys
from pathlib import Path
from urllib.parse import urlparse
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import connection, init_db, log_step
from evidence import record


def ingest(path):
    rows = json.loads(Path(path).read_text())
    with connection() as conn:
        for row in rows:
            county = conn.execute('SELECT name FROM counties WHERE code=?', (row['code'],)).fetchone()
            if county is None or county['name'] != row['county_name']:
                raise ValueError(f'县代码与名称不匹配: {row["code"]}')
            host = urlparse(row['url']).hostname or ''
            if urlparse(row['url']).scheme not in ('http', 'https') or not host.endswith('.gov.cn') or not row['period'] or not row['method']:
                raise ValueError('官方记录需要政府来源、统计期和取数方法')
            value = row.get('value')
            if value is not None and (not isinstance(value,(int,float)) or not math.isfinite(value)):
                raise ValueError('Invalid numeric value')
            if value is None and not row.get('text'):
                raise ValueError('Observation has no value')
            record(conn,row['code'],row['metric'],value,source=row['source'],url=row['url'],
                   period=row['period'],scope='县级',method=row['method'],unit=row.get('unit',''),text=row.get('text'))
    log_step('10_official',f'本批导入 {len(rows)} 条已核验官方记录')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('path')
    args = parser.parse_args()
    init_db()
    ingest(args.path)
