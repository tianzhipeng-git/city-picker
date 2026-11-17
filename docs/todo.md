# 架构与部署状态

## 已落地架构

- [x] **离线计算管道（本地）**：Python + SQLite + numpy + scikit-learn 采集、六维评分、PCA 聚类与相似县计算完全保留在本地管道（`scripts/run_pipeline.sh`）。
- [x] **纯静态数据导出**：`backend/pipeline/export_static.py` 将 `data/city_picker.db` 原子导出为 `frontend/public/data/` 下的列式主表 `counties.json`、`meta.json`、`sources.json`、`distributions.json`、`clusters.json` 及单县详情 `detail/{code}.json`，移除线上 FastAPI 运行时。
- [x] **纯前端查询与实时加权**：React + Vite SPA 在浏览器端基于 `counties.json` 完成六维缺失感知动态加权、多条件区间筛选、排序分页、地图点位渲染与单县详情按需加载。
- [x] **Cloudflare 纯静态部署**：通过 `wrangler.jsonc` 部署至 Cloudflare Workers Static Assets（零 Worker 脚本调用、零数据库实例），绑定自定义域名 `https://city-picker.anyfile.top`。

## 后续演进待办

- [ ] 持续扩充全国县域 ERA5 气候重分析与县级官方医疗/统计公报覆盖面，更新后执行 `bash scripts/run_pipeline.sh score_and_mine && (cd frontend && pnpm build) && wrangler deploy` 同步线上数据。
