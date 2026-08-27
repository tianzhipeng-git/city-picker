"""SQLite 连接与 schema 管理.

数据分层(与调研文档一致):
- counties   : 县级主表(区划代码为主键) + 人口/面积/坐标 + 气候衍生指标 + 评分
- climate_monthly : 逐月气温/降水(详情页气候图用)
"""

import sqlite3
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
DB_PATH = DATA_DIR / "city_picker.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS counties (
    code            TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    type            TEXT,
    province_code   TEXT,
    province_name   TEXT,
    city_code       TEXT,
    city_name       TEXT,
    lat             REAL,
    lng             REAL,
    population      INTEGER,
    area_km2        REAL,
    pop_density     REAL,
    temp_annual     REAL,
    temp_jan        REAL,
    temp_jul        REAL,
    temp_extreme_hot REAL,
    temp_extreme_cold REAL,
    precip_annual   REAL,
    precip_days     REAL,
    sunshine_hours  REAL,
    comfort_days    REAL,
    hot_days        REAL,
    cold_days       REAL,
    score_winter    REAL,
    score_summer    REAL,
    score_comfort   REAL,
    score_scale     REAL,
    lying_index     REAL,
    hospitals       INTEGER,
    rail_stations   INTEGER,
    nearest_airport_km REAL,
    attractions     INTEGER,
    chain_stores    INTEGER,
    gdp_pc_city     REAL,
    gdp_county      REAL
);
CREATE TABLE IF NOT EXISTS climate_monthly (
    code    TEXT NOT NULL,
    month   INTEGER NOT NULL,
    temp    REAL,
    precip  REAL,
    PRIMARY KEY (code, month)
);
CREATE TABLE IF NOT EXISTS pipeline_log (
    step        TEXT PRIMARY KEY,
    updated_at  TEXT DEFAULT (datetime('now')),
    detail      TEXT
);
"""


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(SCHEMA)
        # 旧库迁移: 补齐 v2 新增列
        cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
        for col, typ in [
            ("hospitals", "INTEGER"), ("rail_stations", "INTEGER"),
            ("nearest_airport_km", "REAL"), ("attractions", "INTEGER"),
            ("chain_stores", "INTEGER"), ("gdp_pc_city", "REAL"),
            ("gdp_county", "REAL"),
        ]:
            if col not in cols:
                conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")


def log_step(step: str, detail: str = "") -> None:
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO pipeline_log(step, detail) VALUES(?, ?) "
            "ON CONFLICT(step) DO UPDATE SET detail=excluded.detail, "
            "updated_at=datetime('now')",
            (step, detail),
        )
