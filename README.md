# 养老躺平城市选择器

为全国 **2978 个县级单元**(县/县级市/市辖区/旗等)提供养老宜居度筛选与排行。
核心设计: **数据全部预跑入本地 SQLite, 查询时零外部依赖**, 任何筛选/排序/统计都在毫秒级完成。

## 功能

- **筛选排行**: 按省份/类型/名称搜索, 滑块设置硬性条件(冬季最低温、夏季最高温、舒适天数、日照、降水、人口规模、人均GDP、连锁门店、医院数、最近机场距离), 按躺平指数或任意指标排序
- **自定义权重**: 冬季温暖 / 夏季凉爽 / 全年舒适 / 城市规模 四维权重可调, 实时重算排行
- **地图总览**: 全国县级散点图, 按躺平指数着色, 点击查看
- **城市详情**: 四维评分、12 个月气温/降水平均值图、全部原始指标
- **数据分布**: 各指标直方图与分位数统计

## 数据与口径

| 层 | 来源 | 说明 |
|---|---|---|
| 区划主表 | modood/Administrative-divisions-of-China | 统计局口径, 2978 个县级单元, 6 位区划代码为主键 |
| 人口/面积/坐标 | Wikidata SPARQL | 按区划代码(P442)匹配, 缺坐标的用所属地级市中心兜底 |
| 气候 | Meteostat 气象观测站月值(主力) | 每县匹配最近观测站, 2015–2024 多年平均; `03_fetch_climate.py` 可用 Open-Meteo ERA5 格点数据增量升级(免费层有每小时限额, 脚本内置限速/退避/断点续跑) |
| 经济 | Wikipedia 地级市人均GDP列表(2024) | 县归属地级市口径, 361 个地级市覆盖 2631 县; Wikidata 县级 GDP 覆盖极少故弃用 |
| 商业 | OSM/Overpass 连锁品牌门店 | 蜜雪冰城/瑞幸/库迪/肯德基/麦当劳/华莱士/正新鸡排 7 品牌门店计数, 作为商业活力代理指标 |
| 医疗 | OSM/Overpass `amenity=hospital` | 每县半径内医院计数(覆盖优于 Wikidata) |
| 交通 | Wikidata SPARQL | 火车站计数(全球取数+bbox 过滤)、最近机场直线距离(km) |
| 景点 | Wikidata SPARQL | 公园/博物馆/世界遗产/旅游景点实例计数 |

**躺平指数**(0-100) = 0.30×冬季温暖度 + 0.30×夏季凉爽度 + 0.25×全年舒适度 + 0.15×规模适宜度。
评分规则见 `backend/pipeline/04_compute_metrics.py`, 前端可自定义权重重算。

POI/经济/商业维度的实现见 `05_fetch_poi_wikidata.py` 与 `06_fetch_chain_stores.py`
(限流失败省可用 `06b_retry_osm.py` 按 bbox 瓦片补漏)。调研文档其余方向
(医保定点、A 级景区官方名录、12306 可达性、县情文案)如需更权威口径可继续扩展。

## 目录结构

```
backend/
  app/            FastAPI 应用(db.py: SQLite schema/连接, main.py: API)
  pipeline/       数据管道(01 区划 → 02/02b Wikidata → 03/03b 气候 → 04 评分
                  → 05 POI/GDP → 06/06b OSM 连锁门店与医院)
frontend/         Vite + React + TypeScript + shadcn/ui + Leaflet + Recharts
scripts/run_pipeline.sh   一键跑全量数据管道
data/city_picker.db       预跑好的主数据库(.gitignore, 可随时重跑生成)
```

## 快速开始

前置: [uv](https://docs.astral.sh/uv/), Node.js ≥ 20, pnpm。

```bash
# 1. 跑数据管道(首次全量; 气候采集支持断点续跑, 遇限流自动退避)
bash scripts/run_pipeline.sh

# 2. 启动后端(API: http://localhost:8100)
cd backend
uv run uvicorn app.main:app --port 8100

# 3. 启动前端(开发模式, http://localhost:5173)
cd frontend
pnpm install
pnpm dev
```

只更新气候/评分(不重建主表): `bash scripts/run_pipeline.sh climate_only`

## API 摘要

- `GET /api/meta` — 省份/类型枚举、数据规模、管道运行状态
- `GET /api/counties` — 列表(分页/搜索/省份/类型/任意指标 min-max 筛选/排序/自定义权重)
- `GET /api/counties/{code}` — 详情 + 逐月气候
- `GET /api/counties/points` — 地图散点轻量数据
- `GET /api/stats/distributions` — 各指标直方图与分位数

## 已知限制

- 人口为 Wikidata 公开口径(多为七普), 面积约 5% 缺失
- 市辖区的"城市规模"评分意义有限(其人口密度极高), 建议结合类型筛选使用
- 气候为“最近观测站”口径, 同站多县数值相同; 西部站点稀疏处精度有限(可用 `03_fetch_climate.py` 升级 ERA5 格点口径)
- 观测站月值无日照/降水天数, 这两个字段仅 ERA5 口径的县有值
- 人均GDP 为**地级市口径**(县无权威公开县级 GDP), 同市各县共享一个值
- 连锁门店/医院为 **OSM 开放口径**: 高德/百度 POI 条款禁止落库, OSM 在中国县域
  完整度有限, 该指标反映县与县之间的**相对**活跃度而非绝对数量, 页面已明示口径
- 火车站/机场/景点为 Wikidata 口径, 覆盖偏向知名度较高的设施
