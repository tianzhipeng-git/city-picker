"""SQLite 连接与 schema 管理."""

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
DB_PATH = Path(os.environ.get("CITY_PICKER_DB", DATA_DIR / "city_picker.db"))

ACTIVE_SCORE_COLS = frozenset({
    "score_climate", "score_climate_winter", "score_climate_summer",
    "score_medical", "score_transport", "score_cost", "score_livability", "score_safety",
})

SCHEMA = """
CREATE TABLE IF NOT EXISTS counties (
    code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT,
    province_code TEXT, province_name TEXT, city_code TEXT, city_name TEXT,
    lat REAL, lng REAL, coord_scope TEXT, elevation_m REAL, relief_5km_m REAL,
    population INTEGER, area_km2 REAL, pop_density REAL,
    temp_annual REAL, temp_jan REAL, temp_jul REAL,
    temp_extreme_hot REAL, temp_extreme_cold REAL,
    precip_annual REAL, precip_days REAL, sunshine_hours REAL,
    comfort_days REAL, hot_days REAL, cold_days REAL,
    score_climate REAL, score_climate_winter REAL, score_climate_summer REAL,
    score_medical REAL, score_transport REAL, score_cost REAL,
    score_livability REAL, score_safety REAL, lying_index REAL,
    cost_tier TEXT, cost_is_imputed INTEGER, osm_completeness REAL,
    cluster_id INTEGER, cluster_name TEXT, pca_x REAL, pca_y REAL,
    is_pareto INTEGER, insight_tags TEXT,
    hospitals INTEGER, rail_stations INTEGER, nearest_airport_km REAL,
    attractions INTEGER, chain_stores INTEGER, gdp_pc_city REAL, gdp_county REAL,
    climate_source TEXT, climate_period TEXT,
    eq_count_50y INTEGER, eq_max_magnitude REAL,
    airport_distance_km REAL, airport_name TEXT,
    heatwave_days REAL, heavy_rain_days REAL, dry_spell_days REAL,
    pm25_chap REAL, pm25_annual REAL, aqi_good_days REAL, aqi_good_pct REAL,
    cnemc_station_dist_km REAL, humidity_annual REAL, humidity_jan REAL, humidity_jul REAL,
    muggy_days REAL, damp_cold_days REAL, precip_days_station REAL,
    heatwave_days_station REAL, heavy_rain_days_station REAL, dry_spell_days_station REAL,
    humidity_station REAL, wmo_station_dist_km REAL,
    housing_price_county REAL, new_housing_price_county REAL, housing_price_city REAL,
    pop_census7 INTEGER, pop_resident_wan REAL,
    aging_rate_65_county REAL, aging_rate_65_city REAL,
    urban_rate_county REAL, urban_rate_city REAL,
    gdp_pc_county REAL, disp_income_urban_county REAL,
    fiscal_rev_county REAL, deposit_county REAL,
    hospital_beds_county REAL, ntl_dn_city REAL,
    rail_distance_km REAL, nearest_rail_name TEXT,
    hsr_distance_km REAL, nearest_hsr_name TEXT,
    hsr_hub_name TEXT, hsr_drive_min REAL,
    hsr_daily_trains INTEGER, hsr_direct_cities INTEGER,
    airport_hub_name TEXT, airport_drive_min REAL, airport_throughput_pax INTEGER,
    highway_distance_km REAL, highway_drive_min REAL,
    tertiary_hospitals INTEGER, tertiary_hospital_km REAL, nearest_tertiary_hospital TEXT,
    typhoon_count_50y INTEGER, typhoon_max_wind_ms REAL,
    seismic_intensity INTEGER, seismic_pga REAL,
    scenic_5a INTEGER, scenic_4a_plus INTEGER, scenic_a_count INTEGER,
    heritage_count INTEGER, food_heritage_count INTEGER,
    gi_products INTEGER, traditional_villages INTEGER
);
CREATE TABLE IF NOT EXISTS climate_monthly (
    code TEXT NOT NULL, month INTEGER NOT NULL, temp REAL, precip REAL,
    PRIMARY KEY (code, month)
);
CREATE TABLE IF NOT EXISTS county_similar (
    code TEXT NOT NULL REFERENCES counties(code),
    kind TEXT NOT NULL,
    rank INTEGER NOT NULL,
    target_code TEXT NOT NULL REFERENCES counties(code),
    similarity REAL NOT NULL,
    reason TEXT NOT NULL,
    PRIMARY KEY (code, kind, rank)
);
CREATE INDEX IF NOT EXISTS county_similar_target ON county_similar(target_code);
CREATE TABLE IF NOT EXISTS mining_clusters (
    cluster_id INTEGER PRIMARY KEY,
    cluster_name TEXT NOT NULL,
    color TEXT NOT NULL,
    county_count INTEGER NOT NULL,
    summary TEXT NOT NULL,
    top_codes TEXT NOT NULL,
    avg_scores TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS observations (
    code TEXT NOT NULL REFERENCES counties(code),
    metric TEXT NOT NULL, value REAL, text_value TEXT, unit TEXT NOT NULL,
    source TEXT NOT NULL, source_url TEXT NOT NULL, period TEXT NOT NULL,
    scope TEXT NOT NULL, method TEXT NOT NULL,
    retrieved_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY(code, metric, source)
);
CREATE INDEX IF NOT EXISTS observations_metric ON observations(metric);
CREATE TABLE IF NOT EXISTS pipeline_log (
    step TEXT PRIMARY KEY, updated_at TEXT DEFAULT (datetime('now')), detail TEXT
);
"""

MIGRATION_COLS = [
    ("province_code", "TEXT"), ("province_name", "TEXT"),
    ("city_code", "TEXT"), ("city_name", "TEXT"), ("type", "TEXT"),
    ("lat", "REAL"), ("lng", "REAL"),
    ("population", "INTEGER"), ("area_km2", "REAL"), ("pop_density", "REAL"),
    ("temp_annual", "REAL"), ("temp_jan", "REAL"), ("temp_jul", "REAL"),
    ("temp_extreme_hot", "REAL"), ("temp_extreme_cold", "REAL"),
    ("precip_annual", "REAL"), ("precip_days", "REAL"),
    ("sunshine_hours", "REAL"), ("comfort_days", "REAL"),
    ("hot_days", "REAL"), ("cold_days", "REAL"), ("lying_index", "REAL"),
    ("score_climate", "REAL"), ("score_climate_winter", "REAL"), ("score_climate_summer", "REAL"),
    ("score_medical", "REAL"), ("score_transport", "REAL"), ("score_cost", "REAL"),
    ("score_livability", "REAL"), ("score_safety", "REAL"),
    ("cost_tier", "TEXT"), ("cost_is_imputed", "INTEGER"), ("osm_completeness", "REAL"),
    ("cluster_id", "INTEGER"), ("cluster_name", "TEXT"),
    ("pca_x", "REAL"), ("pca_y", "REAL"),
    ("is_pareto", "INTEGER"), ("insight_tags", "TEXT"),
    ("hospitals", "INTEGER"), ("rail_stations", "INTEGER"),
    ("nearest_airport_km", "REAL"), ("attractions", "INTEGER"),
    ("chain_stores", "INTEGER"), ("gdp_pc_city", "REAL"), ("gdp_county", "REAL"),
    ("climate_source", "TEXT"), ("climate_period", "TEXT"),
    ("eq_count_50y", "INTEGER"), ("eq_max_magnitude", "REAL"),
    ("airport_distance_km", "REAL"), ("airport_name", "TEXT"),
    ("heatwave_days", "REAL"), ("heavy_rain_days", "REAL"), ("dry_spell_days", "REAL"),
    ("coord_scope", "TEXT"), ("elevation_m", "REAL"), ("relief_5km_m", "REAL"),
    ("pm25_chap", "REAL"), ("pm25_annual", "REAL"),
    ("aqi_good_days", "REAL"), ("aqi_good_pct", "REAL"), ("cnemc_station_dist_km", "REAL"),
    ("humidity_annual", "REAL"), ("humidity_jan", "REAL"), ("humidity_jul", "REAL"),
    ("muggy_days", "REAL"), ("damp_cold_days", "REAL"),
    ("precip_days_station", "REAL"), ("heatwave_days_station", "REAL"),
    ("heavy_rain_days_station", "REAL"), ("dry_spell_days_station", "REAL"),
    ("humidity_station", "REAL"), ("wmo_station_dist_km", "REAL"),
    ("housing_price_county", "REAL"), ("new_housing_price_county", "REAL"),
    ("housing_price_city", "REAL"), ("pop_census7", "INTEGER"), ("pop_resident_wan", "REAL"),
    ("aging_rate_65_county", "REAL"), ("aging_rate_65_city", "REAL"),
    ("urban_rate_county", "REAL"), ("urban_rate_city", "REAL"),
    ("gdp_pc_county", "REAL"), ("disp_income_urban_county", "REAL"),
    ("fiscal_rev_county", "REAL"), ("deposit_county", "REAL"),
    ("hospital_beds_county", "REAL"), ("ntl_dn_city", "REAL"),
    ("rail_distance_km", "REAL"), ("nearest_rail_name", "TEXT"),
    ("hsr_distance_km", "REAL"), ("nearest_hsr_name", "TEXT"),
    ("hsr_hub_name", "TEXT"), ("hsr_drive_min", "REAL"),
    ("hsr_daily_trains", "INTEGER"), ("hsr_direct_cities", "INTEGER"),
    ("airport_hub_name", "TEXT"), ("airport_drive_min", "REAL"),
    ("airport_throughput_pax", "INTEGER"),
    ("highway_distance_km", "REAL"), ("highway_drive_min", "REAL"),
    ("tertiary_hospitals", "INTEGER"), ("tertiary_hospital_km", "REAL"),
    ("nearest_tertiary_hospital", "TEXT"),
    ("typhoon_count_50y", "INTEGER"), ("typhoon_max_wind_ms", "REAL"),
    ("seismic_intensity", "INTEGER"), ("seismic_pga", "REAL"),
    ("scenic_5a", "INTEGER"), ("scenic_4a_plus", "INTEGER"), ("scenic_a_count", "INTEGER"),
    ("heritage_count", "INTEGER"), ("food_heritage_count", "INTEGER"),
    ("gi_products", "INTEGER"), ("traditional_villages", "INTEGER"),
]


INDEXES = (
    "CREATE INDEX IF NOT EXISTS county_similar_target ON county_similar(target_code)",
    "CREATE INDEX IF NOT EXISTS observations_metric ON observations(metric)",
    "CREATE INDEX IF NOT EXISTS observations_metric_scope_idx ON observations(metric, scope, code)",
    "CREATE INDEX IF NOT EXISTS counties_cluster_idx ON counties(cluster_id)",
    "CREATE INDEX IF NOT EXISTS counties_pareto_idx ON counties(is_pareto)",
    "CREATE INDEX IF NOT EXISTS counties_province_idx ON counties(province_name)",
    "CREATE INDEX IF NOT EXISTS counties_type_idx ON counties(type)",
    "CREATE INDEX IF NOT EXISTS counties_lying_idx ON counties(lying_index)",
)


@contextmanager
def connection():
    conn = get_conn()
    try:
        with conn:
            yield conn
    finally:
        conn.close()


@contextmanager
def read_connection(db_path: Path | None = None):
    conn = get_conn(readonly=True, db_path=db_path)
    try:
        yield conn
    finally:
        conn.close()


def get_conn(*, readonly: bool = False, db_path: Path | None = None) -> sqlite3.Connection:
    target = Path(DB_PATH if db_path is None else db_path)
    if readonly:
        uri = f"{target.resolve().as_uri()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=5.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout=5000")
        conn.execute("PRAGMA query_only=ON")
        conn.execute("PRAGMA temp_store=MEMORY")
        conn.execute("PRAGMA cache_size=-8000")
        return conn
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(target, timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA temp_store=MEMORY")
    return conn


def init_db() -> None:
    try:
        with connection() as conn:
            conn.executescript(SCHEMA)
            cols = {r[1] for r in conn.execute("PRAGMA table_info(counties)")}
            for col in sorted(cols):
                if col.startswith("score_") and col not in ACTIVE_SCORE_COLS:
                    conn.execute(f"ALTER TABLE counties DROP COLUMN {col}")
                    cols.remove(col)
            for col, typ in MIGRATION_COLS:
                if col not in cols:
                    conn.execute(f"ALTER TABLE counties ADD COLUMN {col} {typ}")
            for idx_sql in INDEXES:
                conn.execute(idx_sql)
    except sqlite3.OperationalError as exc:
        if "readonly" not in str(exc).lower() or not Path(DB_PATH).exists():
            raise
        with read_connection() as conn:
            conn.execute("SELECT 1 FROM counties LIMIT 1")


def log_step(step: str, detail: str = "") -> None:
    with connection() as conn:
        conn.execute(
            "INSERT INTO pipeline_log(step, detail) VALUES(?, ?) "
            "ON CONFLICT(step) DO UPDATE SET detail=excluded.detail, updated_at=datetime('now')",
            (step, detail),
        )
