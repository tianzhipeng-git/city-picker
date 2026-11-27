# 栖居 · 县域生活探索

在全国 2,978 个县级目的地中，按气候与生活条件寻找适合定居或旅居的小城。采用离线数据管道与线上纯静态服务分离架构：本地通过 Python + SQLite 完成采集、六维评分、聚类挖掘与静态 JSON 导出；线上为 React + Vite 单页应用，部署于 Cloudflare Workers Static Assets（<https://city-picker.anyfile.top>）。

## 功能

- 五种预设生活画像（常年康养定居、低成本躺平、冬季南飞避寒、夏季清凉避暑、山水古村旅居），支持六维权重（气候、医疗、交通、成本、生活风物、自然安全）与全年/冬季/夏季气候模式实时重算。
- 搜索省、市、县或区划代码；按气温、房价、高铁/机场/三甲距离、海拔、空气质量、灾害等指标区间筛选，支持帕累托前沿与县域聚类过滤。
- 最多四城并排对比；筛选条件与偏好权重同步至 URL，可直接分享与恢复。
- 地图视图联动当前筛选与加权指数；统计页展示全国指标分布与 PCA 聚类图谱。
- **华夏文明沙盘**（`#civ`）：独立全屏六边形地图体验；地址栏仅 `#civ`，不带主站筛选 query。沙盘内胜利模式与主站画像可单向同步（都市高配 / 康养医疗仅在沙盘内生效）。
- 县域详情提供月度气候曲线、气候相似与异地平替县推荐、逐条观测记录及来源链接。
- 数据来源页展示 28 项数据源的真实覆盖率、统计期、空间口径与限制说明；缺失值统一显示“—”。

## 本地开发

环境要求：Python 3.12+、uv、Node 22+、pnpm。

```sh
# 1. 从本地 SQLite (data/city_picker.db) 导出前端静态数据至 frontend/public/data/
bash scripts/run_pipeline.sh export

# 2. 启动前端开发服务器 (http://localhost:5173)
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

若本地尚无 `data/city_picker.db`，先运行 `bash scripts/run_pipeline.sh bootstrap` 与 `bash scripts/run_pipeline.sh enrich`（每步完成后会自动执行 `export_static.py` 刷新静态数据）。

## 离线数据管道

```sh
# 仅重算评分/聚类并重新导出静态 JSON
bash scripts/run_pipeline.sh score_and_mine

# 仅从当前 SQLite 导出静态 JSON（原子替换 frontend/public/data/），并生成沙盘 civ-map.json
bash scripts/run_pipeline.sh export

# 仅生成文明沙盘数据包（输出 frontend/public/data/civ-map.json，需已有 SQLite）
bash scripts/run_pipeline.sh civ_map

# 增量补充外部来源、重算指标并导出
bash scripts/run_pipeline.sh enrich

# 指定县或限量拉取 ERA5 气候数据并导出
bash scripts/run_pipeline.sh climate_only --codes 530581,532901 --limit 8
```

## 构建与部署

线上托管于 Cloudflare Workers Static Assets（配置文件 `wrangler.jsonc`，纯静态资源托管，无服务端运行时开销），绑定自定义域名 `https://city-picker.anyfile.top`。

```sh
# 构建前端产物（含拷贝 frontend/public/data/ 静态数据包）
cd frontend && pnpm build

# 部署至 Cloudflare Workers Static Assets
cd .. && wrangler deploy
```

## 目录结构

- `backend/app/`：SQLite 连接、六维加权评分与指标定义、数据来源目录与覆盖率统计。
- `backend/pipeline/`：多源数据采集、六维评分与聚类计算（`04_compute_metrics.py`）、纯静态导出器（`export_static.py`）。
- `backend/fixtures/official.json`：带出处的官方资料样本。
- `backend/tests/`：评分、缺失感知加权、气象灾害、入库回滚与静态导出一致性测试。
- `frontend/src/`：纯前端静态查询与加权引擎（`lib/staticDb.ts`、`lib/api.ts`）及筛选、对比、地图、统计、详情、来源视图。
- `frontend/public/data/`：本地导出的列式主表 `counties.json`、`civ-map.json`（沙盘）、元数据/分布/聚类/来源 JSON 及 `detail/{code}.json` 单县详情（不提交 Git，部署前须跑 `export` 或 `civ_map`）。
- `frontend/public/civ-assets/`：沙盘精灵图与装饰资源（需随仓库提交）。
- `backend/pipeline/build_civ_map.py`：由 SQLite + Natural Earth 矢量生成 `civ-map.json`。
- `data/`：本地 SQLite 主库与原始采集缓存（不提交 Git）。
- `wrangler.jsonc` & `frontend/public/_headers`：Cloudflare Workers Static Assets 路由、自定义域名与缓存头配置。

## 验证

```sh
cd backend
uv run python -m unittest discover -s tests -v

cd ../frontend
pnpm lint
pnpm build
```
