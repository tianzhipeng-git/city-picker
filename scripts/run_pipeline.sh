#!/usr/bin/env bash
# 一键运行数据管道: 区划主表 → Wikidata → 气候(断点续跑) → 评分 → 多维 POI(医疗/交通/景点/经济/商业)
# 用法: bash scripts/run_pipeline.sh [climate_only] [with_era5]
set -euo pipefail
cd "$(dirname "$0")/.."

cd backend

if [ "${1:-}" != "climate_only" ]; then
  echo "==> [1/4] 行政区划主表"
  uv run python pipeline/01_fetch_divisions.py
  echo "==> [2/4] Wikidata 人口/面积/坐标"
  uv run python pipeline/02_fetch_wikidata.py
  uv run python pipeline/02b_city_coord_fallback.py
else
  echo "==> 跳过主表重建(仅补采气候)"
fi

echo "==> [3/4] 气候采集: Meteostat 观测站(主力, 几分钟完成)"
uv run python pipeline/03b_fetch_climate_meteostat.py
if [ "${2:-}" = "with_era5" ]; then
  echo "==> [3b] Open-Meteo ERA5 格点升级(有限额, 慢速慢跑, 可中断续跑)"
  uv run python pipeline/03_fetch_climate.py
fi

echo "==> [4/6] 指标计算与躺平指数"
uv run python pipeline/04_compute_metrics.py

echo "==> [5/6] 交通/景点/经济 (Wikidata POI + 维基人均GDP)"
uv run python pipeline/05_fetch_poi_wikidata.py

echo "==> [6/6] 连锁门店/医院 (OSM Overpass 瓦片查询, 30+ 省, 约 1 小时; 幂等可重跑)"
uv run python pipeline/06b_retry_osm.py

echo "==> 完成. 启动服务: cd backend && uv run uvicorn app.main:app --port 8100"
