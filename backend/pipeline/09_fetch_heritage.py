"""MCT third national heritage list: exact province/county matching only.

Historical names and city-only applicants stay unmatched; never assign to all districts.
"""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
import httpx
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.db import DATA_DIR, connection, init_db, log_step
from evidence import record
URL = 'https://zwgk.mct.gov.cn/zfxxgkml/fwzwhyc/202012/t20201206_916812.html'


class TableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.cell = [], [], None

    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.row = []
        elif tag in ('td', 'th'):
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None:
            self.row.append(re.sub(r'\s+', '', ''.join(self.cell)))
            self.cell = None
        if tag == 'tr' and len(self.row) == 4:
            self.rows.append(self.row)


def main():
    init_db()
    cache = DATA_DIR / 'raw' / 'mct_heritage_2011.html'
    cache.parent.mkdir(parents=True, exist_ok=True)
    if not cache.exists():
        response = httpx.get(URL, timeout=90, follow_redirects=True)
        response.raise_for_status()
        response.encoding = 'utf-8'
        cache.write_text(response.text)
    parser = TableParser()
    parser.feed(cache.read_text())
    rows = [r for r in parser.rows if r[0].isdigit()]
    if not rows:
        raise ValueError('No heritage table rows parsed')
    matched, unmatched = 0, []
    with connection() as conn:
        conn.execute("DELETE FROM observations WHERE source='文旅部·第三批国家级非遗名录'")
        counties = conn.execute('SELECT code,name,province_name,city_name FROM counties').fetchall()
        for serial, number, title, area in rows:
            matches = [c for c in counties if c['name'] in area and c['province_name'] in area
                       and len(c['name']) >= 3]
            # Same-named districts in a province require an explicit parent city.
            matches = [c for c in matches if sum(other['name'] == c['name'] for other in matches) == 1
                       or c['city_name'] in area]
            if not matches:
                unmatched.append(dict(title=title, area=area))
            for c in matches:
                food = ('技艺' in title or '茶宴' in title) and any(word in title for word in ['茶','酒','菜','饼','面食','豆腐','粽','酿','醋','糖','烹','火腿','米粉'])
                record(conn,c['code'],f'{"food_heritage" if food else "heritage"}:{serial}',None,
                       source='文旅部·第三批国家级非遗名录',url=URL,period='2011',scope='县级',
                       method=f'省名+县名精确匹配申报地区；原文：{area}；项目编号 {number}',text=title)
                matched += 1
    output = DATA_DIR / 'processed' / 'heritage_unmatched.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(unmatched,ensure_ascii=False,indent=2))
    with connection() as conn:
        actual = conn.execute("SELECT COUNT(*) FROM observations WHERE source='文旅部·第三批国家级非遗名录'").fetchone()[0]
    log_step('09_heritage',f'{len(rows)} 行；{actual} 条去重县级记录；{len(unmatched)} 行待行政区划核验')
    print(f'Heritage: {matched} county observations; {len(unmatched)} unmatched')


if __name__ == '__main__':
    main()
