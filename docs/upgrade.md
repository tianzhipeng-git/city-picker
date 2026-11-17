# 栖居升级记录与数据路线

## 交付范围

从单表排行改为：生活偏好 → 条件初筛 → 4 城对比 → 官方资料与逐条证据。保留 FastAPI + SQLite + Vite/React，查询不依赖外部数据服务（地图底图除外）。

新增来源：USGS 历史地震、OurAirports 机场、文旅部国家级非遗名单、县级政府公开资料。没有将未采集内容生成或补零。

## 数据层

`observations` 保存县代码、指标、数值/文本、单位、来源名、来源 URL、统计期、空间口径、方法和抓取时间。不同来源并列保留；结构化县域快表用于筛选，原始材料缓存在 `data/raw`，未匹配地名留在 `data/processed/heritage_unmatched.json`。

| 来源 | 本次落地 | 口径与边界 |
| --- | --- | --- |
| [USGS ComCat](https://earthquake.usgs.gov/fdsnws/event/1/) | 1975–2024，22,424 个去重事件；2,968 县中心统计 | M≥4.5；100km 球面距离；包含周边境外事件；50个年度全部成功后才发布。历史目录不是未来风险预测 |
| [OurAirports](https://ourairports.com/data/) | 225 个 CN 定期航班中/大型机场；2,968 县距离 | 公开社区目录，不是民航局认证的现役机场清单；直线距离不是驾车时间 |
| [文旅部第三批非遗名录](https://zwgk.mct.gov.cn/zfxxgkml/fwzwhyc/202012/t20201206_916812.html) | 批量解析，县域文化与饮食传统记录 | 2011 年历史名单；仅省名+县名明确匹配，同名区需市名；未匹配的旧区划不猜测映射；食物分类为关键词标注 |
| [腾冲卫健局](https://www.tengchong.gov.cn/info/10542/5594703.htm) | 官方医疗卫生机构405所、开放病床4884张、执业（助理）医师2233人 | 2024 年；医疗卫生机构不等于医院；作为官方资料导入试点，未宣称全国医疗覆盖 |
| [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) | 7 个县市逐日 ERA5 升级，采集器可继续扩面 | 2015–2024；明确模型；日值覆盖不足95%拒绝写入；新增年均热浪、暴雨和最长连续少雨天数 |

现有区划、人口、GDP、气象站和 OSM 数据保留；旧记录没有逐条溯源，明确标为存量/待核验。尤其 OSM 的0只表示未收录，非实际设施为零。部分原始坐标为上级市中心代用，距离指标需结合坐标核验。

## 修复的根因

- 列表曾直接相加自定义权重，且缺人口按0分，导致分数越界和与详情不一致。统一归一化 SQL 评分，缺失维度重分配权重；全零、负数、NaN、Infinity拒绝。
- 降序/升序统一 NULLS LAST，并以区划代码稳定排序；没有气候评分的县也保留在列表。
- ERA5 曾通过“是否有月值”跳过任务，导致气象站数据永远不能升级。改用明确来源字段选择未升级记录。
- 夏季炎热惩罚错误使用0–100裁剪，现限制到0–1。
- 原区划脚本清空县表和气候表，现使用UPSERT保留已有采集数据。区划撤并需另做官方历史映射，不自动删除旧代码。
- 请求取消防止快速筛选的旧响应覆盖新结果；详情响应也检查有效性。地图和列表共用同一查询函数和当前权重。

## 继续采集

```sh
# 保留旧库，新增来源（默认）；首次联网，之后复用原始缓存
bash scripts/run_pipeline.sh enrich

# 指定县或批量增量升级 ERA5；完成后自动重新评分
bash scripts/run_pipeline.sh climate_only --codes 530581,532901 --limit 8
bash scripts/run_pipeline.sh climate_only --limit 80

# 新库基础数据
bash scripts/run_pipeline.sh bootstrap

# 如需更新旧开放地图/维基 POI，单独运行
bash scripts/run_pipeline.sh legacy_poi

# 导入已核验官方记录：格式见 backend/fixtures/official.json
cd backend
uv run python pipeline/10_import_official.py fixtures/official.json
```

完整 ERA5 抓取涉及免费配额和长退避，不能把少量试点写成全国已升级。原始缓存目前为固定快照；若需重抓某来源，移走对应 `data/raw` 文件后重跑，保留旧文件便于审计。官方医疗接口、CMA、FIRMS 等需要注册或授权的渠道未伪造接入。

下一阶段应优先投入：官方区划坐标与边界核验、全国逐日气候扩面、分省医疗等级/床位名单、县级公报与收入/租金口径、A级景区和更多批次非遗、台风路径。暂不采用搜索结果数量作为灾害评分，也不把人均GDP等同生活成本。

## 验证

后端 `uv run python -m unittest discover -s tests -v`；前端 `pnpm build`、`pnpm lint`。浏览器检查搜索、详情证据、跨搜索对比、地图筛选、来源覆盖与响应式布局。最终测试结果见交付说明。

### 本次最终验证结果

- 18 项后端回归测试通过；Python 编译检查通过。
- `pnpm build` 通过；地图和图表按需加载；`pnpm lint` 无错误，4条 shadcn 组件混合导出的 Fast Refresh 提示。
- 真实 API：meta、列表、来源、筛选地图、统计均返回200；本机单次含HTTP客户端开销约39–78ms（非基准测试）。
- 浏览器：腾冲搜索与官方医疗证据、腾冲/大理对比、筛选地图、来源覆盖、空结果均验证；390px小屏宽度与文档宽度相等；控制台无error。
- 文旅部导入最终为350条去重记录、284县，其中10条饮食文化记录；加上腾冲3条官方统计，共353条官方观察、285县。初始解析363次匹配包含重复项目，最终覆盖以数据库去重结果为准。
- 所有手写代码文件低于600行。升级前备份位于 `data/city_picker.before-upgrade.db`。

![新版首页](preview.jpg)
