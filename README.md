# 栖居 · 县域生活探索（Qiju · County Livability Explorer）

> 在全国 **2,978 个县级目的地** 中，按气候、医疗、交通、成本、生活风物与自然安全，寻找真正适合定居或旅居的小城。

栖居是一个开源的县域宜居数据探索项目：离线用 Python + SQLite 完成多源数据采集、六维加权评分与聚类挖掘，导出为纯静态 JSON；线上以 React + Vite 单页应用呈现，托管于 Cloudflare Workers Static Assets，无需任何服务端运行时。

**在线体验：<https://city-picker.anyfile.top>**

[English README →](README_EN.md)

---

## ✨ 核心特性

- **五种生活画像**：常年康养定居、低成本躺平、冬季南飞避寒、夏季清凉避暑、山水古村旅居；支持六维权重自定义与全年 / 冬季 / 夏季气候模式实时重算。
- **精细化筛选**：检索省、市、县或行政区划代码；按气温、房价、高铁 / 机场 / 三甲医院距离、海拔、空气质量、自然灾害等指标区间筛选，支持帕累托前沿与县域聚类过滤。
- **多城对比**：最多四城并排对比；筛选条件与偏好权重同步到 URL，可一键分享与恢复。
- **数据可视化**：地图视图联动当前筛选与加权指数；统计页展示全国指标分布与 PCA 聚类图谱。
- **县域详情**：月度气候曲线、气候相似与“异地平替”县推荐、逐条观测记录与来源链接。
- **数据透明**：数据来源页展示 28 项数据源的真实覆盖率、统计期、空间口径与限制说明；缺失值统一显示“—”。
- **文明沙盘**：`#civ` 文明 VI 风格中国地图 —— 详见下文专章。

---

## 🏛 文明 VI 风格中国地图（`#civ`）— 本项目最重头的新玩法

**入口：<https://city-picker.anyfile.top/#civ>**

这不是普通的地图视图，而是把全国县域投影成一张可把玩、可换肤、可“打一局”的文明 VI 风格六角棋盘。它是一个独立的全屏体验，地址栏仅保留 `#civ`，不携带主站的筛选查询参数。

### 一张真实的中国山河棋盘
- **25 km 等面积六角格网**：基于 **China Albers 等积圆锥投影** 构建，每个六边形代表相等的地面面积，避免高纬度拉伸失真。
- **2,978 县域 → 354 座城邦**：全国县级单元与代表性城市被投影到真实地理坐标对应的六角格上。
- **42 处奇观**：长城、故宫、布达拉宫、兵马俑、敦煌石窟、水利大坝、古塔、山脉等，按历史时代与类别落位。
- **21 条走廊**：高铁骨干线、区域铁路与丝路走廊，以真实站城路径串联成棋盘上的战略通道。
- **15 条河流 + 32 个省级行政区**：水系、省界以六边形边向量绘制。

### 十种“战略透镜”，一键换肤
山河、气候、GDP / 房价、人文、交通、医疗、安全、人口等数值透镜可在棋盘上实时切换为热力图，一眼看穿不同维度的地理格局。

### 七种“文明胜利”画像
均衡、避寒、避暑、躺平、康养、人文、都市七种胜利模式，各自使用不同的产出权重与六维评分权重重新排布城市高亮、产出徽章与推荐城邦。

### 四部文明顾问团
内政总管、司农度支、太史文宗、护疆太医四位“顾问”，依据真实县域指标给出推荐透镜、总体摘要与首选城邦榜单。

### 产出、城邦与检视
- 六类产出（食物 / 产能 / 金币 / 科技 / 文化 / 魅力）由气候舒适度、空气洁净度、GDP、基础设施、医疗可及性、遗产与 A 级景区等真实指标派生。
- 每座城邦带有文明 VI 风格的等级（首都 / 大都会 / 城市 / 城镇）、人口徽章、1–4 个特色区域、风味称号（如“天府之国”“避寒春城”）与标签。
- **城邦探索器**、**图例与图层开关**、**单城检视面板**：点开一城即可查看地形、产出、奇观与各项指标。
- 沙盘内的胜利画像与主站画像可单向同步（都市高配 / 康养医疗等仅沙盘内生效）。

### 技术实现
- 纯 **Canvas 2D** 分层渲染（地形层、河流与省界、产出图标、城邦、奇观、走廊），配合自绘精灵图与懒加载纹理缓存，缩放 / 平移流畅。
- 列式（columnar）压缩数据包 `civ-map.json`：把海量逐格指标拆为平行数组，显著压缩体积并加速前端解析。
- 组件化 HUD（顶栏、透镜坞、检视面板、顾问团、城邦探索器、数据来源弹窗）与独立主题系统，`civ/` 目录约 5,400 行代码。

---

## 🏗 架构

```
                 ┌─────────────────────────── 离线数据管道 ───────────────────────────┐
                 │  backend/pipeline/*  多源采集 (行政区划/Wikidata/气候/POI/房价/地震 │
                 │  /机场/遗产/高铁医疗/文化灾害…) → SQLite (data/city_picker.db)      │
                 │  → 六维评分 & 聚类挖掘 (04_compute_metrics.py)                       │
                 │  → 静态导出 (export_static.py → frontend/public/data/*.json)        │
                 │  → 文明沙盘数据包 (build_civ_map.py → civ-map.json)                  │
                 └────────────────────────────────────────────────────────────────────┘
                                              │  静态 JSON
                                              ▼
                 ┌─────────────────────── 线上纯静态 SPA ───────────────────────────┐
                 │  frontend/ (React + TypeScript + Vite)                            │
                 │  静态查询 & 加权引擎 lib/staticDb.ts · 文明沙盘 components/civ/   │
                 └────────────────────────────────────────────────────────────────────┘
                                              │  构建产物 frontend/dist
                                              ▼
                 ┌───────────── Cloudflare Workers Static Assets ─────────────┐
                 │  wrangler.jsonc  → https://city-picker.anyfile.top         │
                 └───────────────────────────────────────────────────────────┘
```

数据与计算完全离线，线上只托管构建后的静态资源：零服务端运行时成本，天然可缓存、可弹性承载。

---

## 🚀 快速开始

**环境要求**：Python 3.12+、[uv](https://docs.astral.sh/uv/)、Node 22+、pnpm。

```sh
# 1. 从本地 SQLite (data/city_picker.db) 导出前端静态数据到 frontend/public/data/
bash scripts/run_pipeline.sh export

# 2. 启动前端开发服务器 (http://localhost:5173)
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

> 本仓库不提交 `data/`（SQLite 主库与原始缓存）与 `frontend/public/data/`（导出的静态 JSON），需本地生成。

若本地尚无 `data/city_picker.db`，先运行 `bash scripts/run_pipeline.sh bootstrap` 与 `bash scripts/run_pipeline.sh enrich`（每步完成后会自动执行 `export_static.py` 刷新静态数据）。

---

## 🔧 离线数据管道

```sh
# 仅重算评分/聚类并重新导出静态 JSON
bash scripts/run_pipeline.sh score_and_mine

# 仅从当前 SQLite 导出静态 JSON（原子替换 frontend/public/data/）
bash scripts/run_pipeline.sh export

# 仅生成文明沙盘数据包（输出 frontend/public/data/civ-map.json，需已有 SQLite）
bash scripts/run_pipeline.sh civ_map

# 增量补充外部来源、重算指标并导出
bash scripts/run_pipeline.sh enrich

# 指定县或限量拉取 ERA5 气候数据并导出
bash scripts/run_pipeline.sh climate_only --codes 530581,532901 --limit 8
```

---

## 🧱 目录结构

```
backend/
  app/             SQLite 连接、六维加权评分与指标定义、数据来源目录与覆盖率统计
  pipeline/        多源数据采集 + 六维评分聚类 + 静态导出 + 文明沙盘数据构建
  fixtures/        带出处的官方资料样本、奇观与省界补丁样本
  tests/           评分、缺失感知加权、气象灾害、入库回滚与静态导出一致性测试
frontend/
  src/             React SPA：lib/ 静态查询与加权引擎、components/ 各视图
  src/components/civ/   文明 VI 风格中国地图（Canvas 渲染 / HUD / 地图交互）
  public/civ-assets/    沙盘精灵图与装饰资源（随仓库提交）
  public/data/     导出的静态数据包（不提交 Git，部署前须 export 或 civ_map）
scripts/           run_pipeline.sh 等编排脚本
docs/              设计、数据源调研与部署文档
wrangler.jsonc     Cloudflare Workers Static Assets 路由与自定义域名配置
```

---

## ✅ 验证

```sh
cd backend
uv run python -m unittest discover -s tests -v

cd ../frontend
pnpm lint
pnpm build
```

---

## ☁️ 构建与部署

线上托管于 **Cloudflare Workers Static Assets**（`wrangler.jsonc`，纯静态资源托管，无服务端运行时开销），绑定自定义域名 `https://city-picker.anyfile.top`。

```sh
# 构建前端产物（含拷贝 frontend/public/data/ 静态数据包）
cd frontend && pnpm build

# 部署至 Cloudflare Workers Static Assets
cd .. && wrangler deploy
```

---

## 📊 数据来源

项目整合 **28 项公开数据源**（ERA5 / Open-Meteo 气候、ChinaHighPM2.5 空气质量、Wikidata POI、高铁与机场、三甲医疗、房价与社会经济、世界遗产与 5A/4A 景区、传统村落与地理标志等），每项均在站内「数据来源」页标注覆盖率、统计期、空间口径与限制。缺失值统一显示为“—”，不做臆造填充。详见 [`docs/data_sources_survey.md`](docs/data_sources_survey.md) 与 [`docs/scoring_and_mining_design.md`](docs/scoring_and_mining_design.md)。

---

## 🔒 仓库与敏感数据政策

本仓库**不提交**任何体积庞大或可再生/私有的内容，通过 `.gitignore` 排除：

- `data/`：SQLite 主库与原始采集缓存；
- `frontend/public/data/`、`frontend/dist/`：导出的静态数据与构建产物；
- `backend/.venv/`、所有 `node_modules/`；
- `promo/`、`civ-promo/`：Remotion 宣传片工程（含大体积渲染纹理与音频，仅本地保留）；
- `.env`、`.DS_Store`、日志与各类缓存。

仓库中不含 API 密钥、口令或私钥。

---

## 📜 许可与致谢

- 文明 VI 风格地图是**致敬性质**的独立实现，与 Firaxis / 2K 无关；游戏名称与商标归其各自所有者。
- 原始数据版权归各数据源所有，本项目按各自的开放许可使用并标注出处。
- 宣传片音效来自 [Freesound](https://freesound.org/)（见 `promo/` 内 credits，文件不随仓库提交）。

欢迎提交 Issue 与 Pull Request。
