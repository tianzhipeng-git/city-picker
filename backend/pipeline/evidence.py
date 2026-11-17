"""Provenance writes shared by data adapters."""
import json
from pathlib import Path
import httpx


def record(conn, code, metric, value, *, source, url, period, scope, method, unit='', text=None):
    conn.execute('''INSERT INTO observations
        (code,metric,value,text_value,unit,source,source_url,period,scope,method)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(code,metric,source) DO UPDATE SET
        value=excluded.value,text_value=excluded.text_value,unit=excluded.unit,
        source_url=excluded.source_url,period=excluded.period,scope=excluded.scope,
        method=excluded.method,retrieved_at=datetime('now')''',
        (code,metric,value,text,unit,source,url,period,scope,method))


def cached_json(path: Path, url: str, params: dict):
    if path.exists():
        return json.loads(path.read_text())
    response = httpx.get(url, params=params, timeout=120, follow_redirects=True)
    response.raise_for_status()
    data = response.json()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False))
    return data
