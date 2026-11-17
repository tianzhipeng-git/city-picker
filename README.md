# 栖居 · 县域生活探索

在全国县级目的地中，按气候与生活条件寻找适合自己的小城。基于 SQLite 本地数据，FastAPI 查询、React 界面；来源和口径直接可查。

## 功能

- 四季均衡、向暖而居、寻找清凉、慢享日常四种偏好，可调四维权重。
- 搜索省、市、县或区划代码；气温、人口、交通、设施、历史地震筛选。
- 最多四城并排对比；筛选和偏好写入 URL，可分享与恢复。
- 地图沿用筛选和权重；统计图展示全国可用样本分布。
- 县域详情提供气候曲线、地方文化、官方资料及逐条来源。
- 数据来源页展示真实覆盖率、统计期、空间口径与限制。

**匹配分只衡量气候与规模偏好**，不代表医疗质量、生活成本或灾害安全。缺失显示“—”，开放地图计数为0显示“未收录”。

## 本地运行

环境：Python 3.12+、uv、Node 20+、pnpm。

```sh
# 已有 data/city_picker.db 时直接启动，自动创建新表/字段
cd backend
uv run uvicorn app.main:app --port 8100

# 另一个终端
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

打开 http://localhost:5173。API 文档：http://localhost:8100/docs。

空库先在项目根目录运行 `bash scripts/run_pipeline.sh bootstrap`，再运行 `bash scripts/run_pipeline.sh enrich`。bootstrap 增量更新区划，不清空已有气候与观察记录。测试可通过 `CITY_PICKER_DB` 指定独立数据库。

## 数据更新

```sh
# USGS、机场、文旅部非遗、官方资料，复用缓存
bash scripts/run_pipeline.sh enrich
# ERA5 指定县或限量升级；可以覆盖旧气象站口径
bash scripts/run_pipeline.sh climate_only --codes 530581,532901 --limit 8
# 旧版 POI 采集器保留为独立步骤
bash scripts/run_pipeline.sh legacy_poi
```

实际覆盖和新增来源见 [升级记录](docs/upgrade.md)。全国机场距离与历史地震已经采集；官方医疗为县级试点，非遗为2011年第三批名单，ERA5仅部分县完成升级。页面不会把计划中的来源显示为已采集。

## 目录与接口

- `backend/app/`：数据库、统一评分、来源目录、查询API。
- `backend/pipeline/`：基础数据与新增来源采集、官方数据导入。
- `backend/fixtures/official.json`：带出处的官方资料样本。
- `backend/tests/`：评分、缺失、参数、气象灾害、入库回滚回归测试。
- `frontend/src/`：偏好筛选、卡片、对比、地图、详情和来源页面。
- `data/`：本地SQLite、原始缓存、待核验记录（不提交Git）。

接口：`GET /api/meta`、`/api/counties`、`/api/counties/points`、`/api/counties/{code}`、`/api/sources`、`/api/stats/distributions`。

## 验证

```sh
cd backend
uv run python -m unittest discover -s tests -v
cd ../frontend
pnpm build
pnpm lint
```
