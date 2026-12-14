"""六维正交评分权重归一化、预设生活画像与缺失感知加权 SQL 生成."""

import math

DEFAULT_W: dict[str, float] = {
    "w_climate": 0.28, "w_medical": 0.22, "w_transport": 0.14,
    "w_cost": 0.14, "w_livability": 0.10, "w_safety": 0.12,
}

CLIMATE_COLUMNS: dict[str, str] = {
    "all": "score_climate",
    "winter": "score_climate_winter",
    "summer": "score_climate_summer",
}

BASE_SCORE_COLUMNS: dict[str, str] = {
    "w_medical": "score_medical", "w_transport": "score_transport",
    "w_cost": "score_cost", "w_livability": "score_livability", "w_safety": "score_safety",
}

SCORE_COLUMNS: dict[str, str] = {"w_climate": "score_climate", **BASE_SCORE_COLUMNS}

METRICS: frozenset[str] = frozenset({
    "temp_annual", "temp_jan", "temp_jul", "temp_extreme_hot", "temp_extreme_cold",
    "precip_annual", "precip_days", "sunshine_hours", "comfort_days", "hot_days", "cold_days",
    "population", "area_km2", "pop_density",
    "score_climate", "score_climate_winter", "score_climate_summer",
    "score_medical", "score_transport", "score_cost", "score_livability", "score_safety",
    "lying_index", "osm_completeness",
    "hospitals", "rail_stations", "nearest_airport_km", "attractions",
    "chain_stores", "gdp_pc_city", "gdp_county",
    "eq_count_50y", "eq_max_magnitude", "airport_distance_km",
    "heatwave_days", "heavy_rain_days", "dry_spell_days", "elevation_m", "relief_5km_m",
    "pm25_chap", "pm25_annual", "aqi_good_days", "aqi_good_pct", "cnemc_station_dist_km",
    "humidity_annual", "humidity_jan", "humidity_jul", "muggy_days", "damp_cold_days",
    "precip_days_station", "heatwave_days_station", "heavy_rain_days_station",
    "dry_spell_days_station", "humidity_station", "wmo_station_dist_km",
    "housing_price_county", "new_housing_price_county", "housing_price_city",
    "pop_census7", "pop_resident_wan", "aging_rate_65_county", "aging_rate_65_city",
    "urban_rate_county", "urban_rate_city", "gdp_pc_county",
    "disp_income_urban_county", "fiscal_rev_county", "deposit_county",
    "hospital_beds_county", "ntl_dn_city",
    "rail_distance_km", "hsr_distance_km", "tertiary_hospitals", "tertiary_hospital_km",
    "hsr_drive_min", "hsr_daily_trains", "hsr_direct_cities",
    "airport_drive_min", "airport_throughput_pax",
    "highway_distance_km", "highway_drive_min",
    "typhoon_count_50y", "typhoon_max_wind_ms", "seismic_intensity", "seismic_pga",
    "scenic_5a", "scenic_4a_plus", "scenic_a_count",
    "heritage_count", "food_heritage_count", "gi_products", "traditional_villages",
})
SORTED_METRICS: tuple[str, ...] = tuple(sorted(METRICS))
assert all(m.isidentifier() for m in SORTED_METRICS)

PERSONAS: list[dict] = [
    {"id": "retirement", "label": "常年康养定居", "note": "四季体感、三甲医疗与低风险均衡", "climate_mode": "all",
     "weights": {"w_climate": 0.28, "w_medical": 0.22, "w_transport": 0.14, "w_cost": 0.14, "w_livability": 0.10, "w_safety": 0.12}},
    {"id": "nomad", "label": "低成本躺平", "note": "房价亲民、高铁便利与低生活门槛", "climate_mode": "all",
     "weights": {"w_climate": 0.22, "w_medical": 0.10, "w_transport": 0.18, "w_cost": 0.32, "w_livability": 0.10, "w_safety": 0.08}},
    {"id": "winter_sun", "label": "冬季南飞避寒", "note": "暖冬干爽、呼吸洁净与旅居配套", "climate_mode": "winter",
     "weights": {"w_climate": 0.45, "w_medical": 0.15, "w_transport": 0.15, "w_cost": 0.10, "w_livability": 0.10, "w_safety": 0.05}},
    {"id": "summer_cool", "label": "夏季清凉避暑", "note": "盛夏清凉无桑拿、生态氧吧与安全", "climate_mode": "summer",
     "weights": {"w_climate": 0.45, "w_medical": 0.12, "w_transport": 0.13, "w_cost": 0.10, "w_livability": 0.12, "w_safety": 0.08}},
    {"id": "cultural", "label": "山水古村旅居", "note": "景区古村、非遗饮食风物与好气候", "climate_mode": "all",
     "weights": {"w_climate": 0.25, "w_medical": 0.08, "w_transport": 0.12, "w_cost": 0.12, "w_livability": 0.33, "w_safety": 0.10}},
]


def normalize_weights(weights: dict[str, float]) -> dict[str, float]:
    if any(not math.isfinite(v) or v < 0 for v in weights.values()):
        raise ValueError("权重必须是有限非负数")
    total = sum(weights.values())
    if total <= 0 or not math.isfinite(total):
        raise ValueError("至少保留一个正权重，且权重总和必须有限")
    return {k: v / total for k, v in weights.items()}


def score_columns_for_mode(climate_mode: str = "all") -> dict[str, str]:
    if climate_mode not in CLIMATE_COLUMNS:
        raise ValueError(f"不支持的 climate_mode: {climate_mode}")
    return {"w_climate": CLIMATE_COLUMNS[climate_mode], **BASE_SCORE_COLUMNS}


def weighted_expr(weights: dict[str, float], climate_mode: str = "all") -> str:
    cols = score_columns_for_mode(climate_mode)
    weights = normalize_weights({k: weights.get(k, 0.0) for k in cols})
    numerator, denominator = [], []
    for key, col in cols.items():
        w = weights[key]
        if w:
            numerator.append(f"{w!r} * COALESCE({col},0)")
            denominator.append(f"CASE WHEN {col} IS NOT NULL THEN {w!r} ELSE 0 END")
    return f"ROUND(({' + '.join(numerator)}) / NULLIF(({' + '.join(denominator)}),0),1)"
