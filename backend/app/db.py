"""SQLite 连接与 schema 管理.

数据分层(与调研文档一致):
- counties   : 县级主表(区划代码为主键) + 人口/面积/坐标 + 气候衍生指标 + 评分
- climate_monthly : 逐月气温/降水(详情页气候图用)
"""

import sqlite3
import os
from contextlib import contextmanager
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
DB_PATH = Path(os.environ.get("CITY_PICKER_DB", DATA_DIR / "city_picker.db"))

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
    coord_scope     TEXT,
    elevation_m     REAL,
    relief_5km_m    REAL,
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
    gdp_county      REAL,
    climate_source  TEXT,
    climate_period  TEXT,
    eq_count_50y    INTEGER,
    eq_max_magnitude REAL,
    airport_distance_km REAL,
    airport_name    TEXT,
    heatwave_days   REAL,
    heavy_rain_days REAL,
    dry_spell_days  REAL,
    pm25_chap       REAL,
    pm25_annual     REAL,
    aqi_good_days   REAL,
    aqi_good_pct    REAL,
    cnemc_station_dist_km REAL,
    humidity_annual REAL,
    humidity_jan    REAL,
    humidity_jul    REAL,
    muggy_days      REAL,
    damp_cold_days  REAL,
    precip_days_station REAL,
    heatwave_days_station REAL,
    heavy_rain_days_station REAL,
    dry_spell_days_station REAL,
    humidity_station REAL,
    wmo_station_dist_km REAL,
    housing_price_county REAL,
    new_housing_price_county REAL,
    housing_price_city REAL,
    pop_census7     INTEGER,
    pop_resident_wan REAL,
    aging_rate_65_county REAL,
    aging_rate_65_city REAL,
    urban_rate_county REAL,
    urban_rate_city REAL,
    gdp_pc_county   REAL,
    disp_income_urban_county REAL,
    fiscal_rev_county REAL,
    deposit_county  REAL,
    hospital_beds_county REAL,
    ntl_dn_city     REAL,
    rail_distance_km REAL,
    nearest_rail_name TEXT,
    hsr_distance_km REAL,
    nearest_hsr_name TEXT,
    tertiary_hospitals INTEGER,
    tertiary_hospital_km REAL,
    nearest_tertiary_hospital TEXT,
    typhoon_count_50y INTEGER,
    typhoon_max_wind_ms REAL,
    seismic_intensity INTEGER,
    seismic_pga     REAL,
    scenic_5a       INTEGER,
    scenic_4a_plus  INTEGER,
    scenic_a_count  INTEGER,
    heritage_count  INTEGER,
    food_heritage_count INTEGER,
    gi_products     INTEGER,
    traditional_villages INTEGER
);
CREATE TABLE IF NOT EXISTS climate_monthly (
    code    TEXT NOT NULL,
    month   INTEGER NOT NULL,
    temp    REAL,
    precip  REAL,
    PRIMARY KEY (code, month)
);
CREATE TABLE IF NOT EXISTS observations (
    code TEXT NOT NULL REFERENCES counties(code),
    metric TEXT NOT NULL,
    value REAL,
    text_value TEXT,
    unit TEXT NOT NULL,
    source TEXT NOT NULL,
    source_url TEXT NOT NULL,
    period TEXT NOT NULL,
    scope TEXT NOT NULL,
    method TEXT NOT NULL,
    retrieved_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY(code, metric, source)
);
CREATE INDEX IF NOT EXISTS observations_metric ON observations(metric);
CREATE TABLE IF NOT EXISTS pipeline_log (
    step        TEXT PRIMARY KEY,
    updated_at  TEXT DEFAULT (datetime('now')),
    detail      TEXT
);
"""

MIGRATION_COLS = [
    ("hospitals", "INTEGER"), ("rail_stations", "INTEGER"),
    ("nearest_airport_km", "REAL"), ("attractions", "INTEGER"),
    ("chain_stores", "INTEGER"), ("gdp_pc_city", "REAL"),
    ("gdp_county", "REAL"),
    ("climate_source", "TEXT"), ("climate_period", "TEXT"),
    ("eq_count_50y", "INTEGER"), ("eq_max_magnitude", "REAL"),
    ("airport_distance_km", "REAL"), ("airport_name", "TEXT"),
    ("heatwave_days", "REAL"), ("heavy_rain_days", "REAL"),
    ("dry_spell_days", "REAL"),
    # 地理地形
    ("coord_scope", "TEXT"), ("elevation_m", "REAL"), ("relief_5km_m", "REAL"),
    # 空气与温湿气候
    ("pm25_chap", "REAL"), ("pm25_annual", "REAL"),
    ("aqi_good_days", "REAL"), ("aqi_good_pct", "REAL"),
    ("cnemc_station_dist_km", "REAL"),
    ("humidity_annual", "REAL"), ("humidity_jan", "REAL"), ("humidity_jul", "REAL"),
    ("muggy_days", "REAL"), ("damp_cold_days", "REAL"),
    ("precip_days_station", "REAL"), ("heatwave_days_station", "REAL"),
    ("heavy_rain_days_station", "REAL"), ("dry_spell_days_station", "REAL"),
    ("humidity_station", "REAL"), ("wmo_station_dist_km", "REAL"),
    # 房价、七普与社会经济
    ("housing_price_county", "REAL"), ("new_housing_price_county", "REAL"),
    ("housing_price_city", "REAL"), ("pop_census7", "INTEGER"),
    ("pop_resident_wan", "REAL"),
    ("aging_rate_65_county", "REAL"), ("aging_rate_65_city", "REAL"),
    ("urban_rate_county", "REAL"), ("urban_rate_city", "REAL"),
    ("gdp_pc_county", "REAL"), ("disp_income_urban_county", "REAL"),
    ("fiscal_rev_county", "REAL"), ("deposit_county", "REAL"),
    ("hospital_beds_county", "REAL"), ("ntl_dn_city", "REAL"),
    # 铁路与医疗
    ("rail_distance_km", "REAL"), ("nearest_rail_name", "TEXT"),
    ("hsr_distance_km", "REAL"), ("nearest_hsr_name", "TEXT"),
    ("tertiary_hospitals", "INTEGER"), ("tertiary_hospital_km", "REAL"),
    ("nearest_tertiary_hospital", "TEXT"),
    # 灾害与文旅饮食
    ("typhoon_count_50y", "INTEGER"), ("typhoon_max_wind_ms", "REAL"),
    ("seismic_intensity", "INTEGER"), ("seismic_pga", "REAL"),
    ("scenic_5a", "INTEGER"), ("scenic_4a_plus", "INTEGER"),
    ("scenic_a_count", "INTEGER"), ("heritage_count", "INTEGER"),
    ("food_heritage_count", "INTEGER"), ("gi_products", "INTEGER"),
    ("traditional_villages", "INTEGER"),
]


@contextmanager
def connection():
    conn = get_conn()
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    with connection() as conn:
        conn.executescript(SCHEMA)
        cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
        for col, typ in MIGRATION_COLS:
            if col not in cols:
                conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")


def log_step(step: str, detail: str = "") -> None:
    with connection() as conn:
        conn.execute(
            "INSERT INTO pipeline_log(step, detail) VALUES(?, ?) "
            "ON CONFLICT(step) DO UPDATE SET detail=excluded.detail, "
            "updated_at=datetime('now')",
            (step, detail),
        )
