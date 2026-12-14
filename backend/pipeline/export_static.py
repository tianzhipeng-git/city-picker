"""离线静态 JSON 导出管道: 从 SQLite 预生成前端纯静态数据包."""

from __future__ import annotations

import argparse
from collections import defaultdict
import json
import math
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import time
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import db  # noqa: E402
from app.scoring import DEFAULT_W, PERSONAS, SORTED_METRICS  # noqa: E402
from app.sources import build_sources  # noqa: E402

DEFAULT_OUT_DIR = db.PROJECT_ROOT / "frontend" / "public" / "data"


def _clean_val(val: Any) -> Any:
    if isinstance(val, float) and not math.isfinite(val):
        return None
    if isinstance(val, dict):
        return {k: _clean_val(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_clean_val(v) for v in val]
    return val


def _parse_json(raw: str | None, fallback: Any) -> Any:
    if not raw or not isinstance(raw, str):
        return fallback
    try:
        val = json.loads(raw)
        return _clean_val(val) if isinstance(val, type(fallback)) else fallback
    except (ValueError, TypeError):
        return fallback


def _parse_tags(raw: Any) -> list[str]:
    parsed = _parse_json(raw if isinstance(raw, str) else None, [])
    return [x for x in parsed if isinstance(x, str)]


def _write_json(path: Path, payload: Any) -> None:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    path.write_text(text, encoding="utf-8")


def _export_counties(conn: sqlite3.Connection) -> tuple[dict[str, Any], list[str]]:
    cur = conn.cursor()
    cur.row_factory = None
    raw_rows = cur.execute("SELECT * FROM counties ORDER BY code ASC").fetchall()
    columns = [d[0] for d in cur.description]
    code_idx = columns.index("code")
    tags_idx = columns.index("insight_tags")

    rows: list[list[Any]] = []
    codes: list[str] = []
    for raw in raw_rows:
        row = [_clean_val(v) for v in raw]
        row[tags_idx] = _parse_tags(raw[tags_idx])
        rows.append(row)
        codes.append(str(raw[code_idx]))
    return {"columns": columns, "rows": rows}, codes


def _export_meta(conn: sqlite3.Connection) -> dict[str, Any]:
    provinces = [
        r[0]
        for r in conn.execute(
            "SELECT DISTINCT province_name FROM counties WHERE province_name IS NOT NULL ORDER BY province_name"
        )
    ]
    types = [
        r[0]
        for r in conn.execute("SELECT DISTINCT type FROM counties WHERE type IS NOT NULL ORDER BY type")
    ]
    total = conn.execute("SELECT COUNT(*) FROM counties").fetchone()[0]
    scored = conn.execute("SELECT COUNT(*) FROM counties WHERE lying_index IS NOT NULL").fetchone()[0]
    pareto_count = conn.execute("SELECT COUNT(*) FROM counties WHERE is_pareto = 1").fetchone()[0]
    clusters = [
        _clean_val(dict(r))
        for r in conn.execute(
            "SELECT cluster_id, cluster_name, color, county_count, summary "
            "FROM mining_clusters ORDER BY cluster_id"
        )
    ]
    pipeline = {
        r["step"]: {"detail": r["detail"], "updated_at": r["updated_at"]}
        for r in conn.execute("SELECT step, detail, updated_at FROM pipeline_log")
    }
    return {
        "provinces": provinces,
        "types": types,
        "total": total,
        "scored": scored,
        "pareto_count": pareto_count,
        "pipeline": pipeline,
        "default_weights": DEFAULT_W,
        "personas": PERSONAS,
        "clusters": clusters,
    }


def _export_distributions(conn: sqlite3.Connection) -> dict[str, Any]:
    cols_sql = ", ".join(SORTED_METRICS)
    cur = conn.cursor()
    cur.row_factory = None
    rows = cur.execute(f"SELECT {cols_sql} FROM counties").fetchall()
    isfinite = math.isfinite
    result: dict[str, Any] = {}
    bins = 24
    for m, col in zip(SORTED_METRICS, zip(*rows)):
        vals = [v for v in col if isinstance(v, (int, float)) and not isinstance(v, bool) and isfinite(v)]
        if not vals:
            continue
        vals.sort()
        n = len(vals)
        lo, hi = vals[0], vals[-1]
        step = (hi - lo) / bins if hi > lo else 1.0
        counts = [0] * bins
        for v in vals:
            counts[min(int((v - lo) / step), bins - 1)] += 1
        mid = n // 2
        median = vals[mid] if n % 2 else (vals[mid - 1] + vals[mid]) / 2
        result[m] = {
            "n": n,
            "min": lo,
            "max": hi,
            "mean": round(sum(vals) / n, 1),
            "median": round(median, 1),
            "p25": round(vals[n // 4], 1),
            "p75": round(vals[3 * n // 4], 1),
            "bins": [
                {
                    "from": round(lo + i * step, 1),
                    "to": round(lo + (i + 1) * step, 1),
                    "count": counts[i],
                }
                for i in range(bins)
            ],
        }
    return result


def _export_clusters(conn: sqlite3.Connection) -> dict[str, Any]:
    cluster_rows = conn.execute(
        "SELECT cluster_id, cluster_name, color, county_count, summary, top_codes, avg_scores "
        "FROM mining_clusters ORDER BY cluster_id"
    ).fetchall()
    point_rows = conn.execute(
        "SELECT code, name, province_name, cluster_id, cluster_name, "
        "pca_x, pca_y, lying_index, is_pareto "
        "FROM counties WHERE pca_x IS NOT NULL AND pca_y IS NOT NULL ORDER BY code"
    ).fetchall()
    clusters = [
        {
            **_clean_val(dict(r)),
            "top_codes": _parse_json(r["top_codes"], []),
            "avg_scores": _parse_json(r["avg_scores"], {}),
        }
        for r in cluster_rows
    ]
    points = [
        _clean_val(dict(r))
        for r in point_rows
        if isinstance(r["pca_x"], (int, float))
        and isinstance(r["pca_y"], (int, float))
        and math.isfinite(r["pca_x"])
        and math.isfinite(r["pca_y"])
    ]
    return {"clusters": clusters, "points": points}


def _export_details(conn: sqlite3.Connection, codes: list[str], detail_dir: Path) -> int:
    detail_dir.mkdir(parents=True, exist_ok=True)
    cur = conn.cursor()
    cur.row_factory = None

    monthly_by_code: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for code, month, temp, precip in cur.execute(
        "SELECT code, month, temp, precip FROM climate_monthly ORDER BY code ASC, month ASC"
    ):
        monthly_by_code[code].append(
            {"month": month, "temp": _clean_val(temp), "precip": _clean_val(precip)}
        )

    sim_climate: dict[str, list[dict[str, Any]]] = defaultdict(list)
    sim_alt: dict[str, list[dict[str, Any]]] = defaultdict(list)
    sim_cols = (
        "code", "name", "province_name", "city_name", "similarity", "reason",
        "lying_index", "score_climate", "housing_price_county", "cost_tier",
        "elevation_m", "hsr_distance_km", "tertiary_hospital_km",
    )
    for row in cur.execute(
        "SELECT s.code, s.kind, t.code, t.name, t.province_name, t.city_name, "
        "s.similarity, s.reason, t.lying_index, t.score_climate, "
        "t.housing_price_county, t.cost_tier, t.elevation_m, "
        "t.hsr_distance_km, t.tertiary_hospital_km "
        "FROM county_similar s JOIN counties t ON t.code = s.target_code "
        "ORDER BY s.code ASC, s.kind ASC, s.rank ASC"
    ):
        src_code, kind = row[0], row[1]
        item = {k: _clean_val(v) for k, v in zip(sim_cols, row[2:])}
        (sim_climate if kind == "climate" else sim_alt)[src_code].append(item)

    obs_by_code: dict[str, list[dict[str, Any]]] = defaultdict(list)
    obs_cols = (
        "metric", "value", "text_value", "unit", "source",
        "source_url", "period", "scope", "method", "retrieved_at",
    )
    for row in cur.execute(
        "SELECT code, metric, value, text_value, unit, source, source_url, "
        "period, scope, method, retrieved_at "
        "FROM observations ORDER BY code ASC, metric ASC, period DESC, rowid ASC"
    ):
        obs_by_code[row[0]].append({k: _clean_val(v) for k, v in zip(obs_cols, row[1:])})

    for code in codes:
        if not code or "/" in code or "\\" in code or ".." in code or "\x00" in code:
            raise ValueError(f"非法政区代码: {code!r}")
        payload = {
            "monthly_climate": monthly_by_code.get(code, []),
            "similar_climate": sim_climate.get(code, []),
            "similar_alt": sim_alt.get(code, []),
            "observations": obs_by_code.get(code, []),
        }
        _write_json(detail_dir / f"{code}.json", payload)
    return len(codes)


# Sibling static artifacts in out_dir built by separate pipeline steps (e.g. build_civ_map.py)
PRESERVED_ENTRIES = frozenset({"civ-map.json"})


def _preserve_sibling_entries(tmp_dir: Path, out_dir: Path) -> None:
    if not out_dir.exists():
        return
    for name in PRESERVED_ENTRIES:
        src = out_dir / name
        if not src.exists():
            continue
        dst = tmp_dir / name
        if src.is_dir():
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)


def _atomic_swap_dir(tmp_dir: Path, out_dir: Path) -> None:
    if not out_dir.exists():
        os.replace(tmp_dir, out_dir)
        return
    _preserve_sibling_entries(tmp_dir, out_dir)
    old_dir = out_dir.parent / f".{out_dir.name}.old.{os.getpid()}"
    if old_dir.exists():
        shutil.rmtree(old_dir)
    os.replace(out_dir, old_dir)
    try:
        os.replace(tmp_dir, out_dir)
    except Exception:
        if not out_dir.exists() and old_dir.exists():
            os.replace(old_dir, out_dir)
        raise
    shutil.rmtree(old_dir)


def export_static(db_path: Path | None = None, out_dir: Path | None = None) -> dict[str, int]:
    target_db = Path(db.DB_PATH if db_path is None else db_path)
    if not target_db.is_file():
        raise FileNotFoundError(f"数据库不存在: {target_db}")
    target_out = Path(DEFAULT_OUT_DIR if out_dir is None else out_dir).resolve()
    target_out.parent.mkdir(parents=True, exist_ok=True)

    tmp_dir = Path(tempfile.mkdtemp(prefix=f".{target_out.name}.tmp.", dir=target_out.parent))
    try:
        with db.read_connection(target_db) as conn:
            counties_payload, codes = _export_counties(conn)
            meta_payload = _export_meta(conn)
            sources_payload = _clean_val(build_sources(conn))
            distributions_payload = _export_distributions(conn)
            clusters_payload = _export_clusters(conn)

            _write_json(tmp_dir / "counties.json", counties_payload)
            _write_json(tmp_dir / "meta.json", meta_payload)
            _write_json(tmp_dir / "sources.json", sources_payload)
            _write_json(tmp_dir / "distributions.json", distributions_payload)
            _write_json(tmp_dir / "clusters.json", clusters_payload)
            detail_count = _export_details(conn, codes, tmp_dir / "detail")

        _atomic_swap_dir(tmp_dir, target_out)
    except Exception:
        shutil.rmtree(tmp_dir, ignore_errors=True)
        raise

    return {
        "counties": len(codes),
        "details": detail_count,
        "distributions": len(distributions_payload),
        "clusters": len(clusters_payload["clusters"]),
        "sources": len(sources_payload["items"]),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="导出前端纯静态 JSON 数据包")
    parser.add_argument("--db", type=Path, default=None, help="SQLite 数据库路径")
    parser.add_argument("--out", type=Path, default=None, help="静态 JSON 输出目录")
    args = parser.parse_args()

    t0 = time.perf_counter()
    stats = export_static(db_path=args.db, out_dir=args.out)
    elapsed = time.perf_counter() - t0
    out_resolved = Path(DEFAULT_OUT_DIR if args.out is None else args.out).resolve()
    print(
        f"[export_static] {stats['counties']} 县 + {stats['details']} 详情 -> {out_resolved} "
        f"({elapsed:.2f}s)",
        flush=True,
    )


if __name__ == "__main__":
    main()
