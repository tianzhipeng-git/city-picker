Ran list project directory structure
Analyzed sources.py:L1-45
Analyzed scoring.py:L1-25
Analyzed main.py:L1-209
Analyzed 04_compute_metrics.py:L1-92
Ran list frontend source files
Analyzed 县市数据获取方案调研.md:L1-325
Analyzed upgrade.md:L1-70
Analyzed climate_metrics.py:L1-39
Analyzed preferences.ts:L1-44
Analyzed SourcesView.tsx:L1-70
Analyzed 02b_city_coord_fallback.py:L1-78
Analyzed 03b_fetch_climate_meteostat.py:L1-222
Ran inspect SQLite database coverage and duplicates
Ran check climate source breakdown and unique profiles
Analyzed metrics.ts:L1-219
Analyzed FilterPanel.tsx:L1-152
Ran check exact API sources coverage output
Analyzed db.py:L1-130

结合当前代码与本地数据库 [city_picker.db](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/data/city_picker.db)（共 **2,978** 个县级单元）的真实统计，逐一回答如下：

---

### 1. 数据来源页的高覆盖率是真实的吗？

**数字没有造假（没有写死或凭空编造），全部来自真实入库记录；但这里的“高覆盖率”仅代表“字段非空（有值）”，背后存在大量“借用邻近站点、上级市代用、几何画圈”，不能等同于“每个县都有独立精准的县级原生数据”。**

具体拆解几个高覆盖项的真实水分（计算逻辑见 [sources.py](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/backend/app/sources.py#L28-L45)）：

| 类别 | 页面覆盖率 | 真实情况与“水分”所在 |
| :--- | :---: | :--- |
| **坐标底座** | **99.7%** (2968/2978) | Wikidata 原生匹配到县坐标的是 2,834 个；剩余缺坐标的县在 [02b_city_coord_fallback.py](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/backend/pipeline/02b_city_coord_fallback.py) 中直接**拿所属地级市中心坐标兜底**了 134 个（全库实际独立坐标为 2,918 个）。 |
| **气候与季节** | **99.7%** (2968/2978) | **共用站点现象最明显**：真正升级为 Open-Meteo ERA5 逐日格点的只有 **7 个县**（这也是为什么“高温与强降水”覆盖率仅 **0.2%**）；其余绝大多数来自 [03b_fetch_climate_meteostat.py](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/backend/pipeline/03b_fetch_climate_meteostat.py) 匹配的 **214 个气象站月均值**。全库 2,968 个县实际上只有 **300 套不同的月度气候序列**（平均近 10 个县共用同一套气温），且站点的 `comfort_days` 是用“月均温落在 15–26°C 就记 30.4 天”粗推的（全库仅 57 种取值），无日照与降水天数。 |
| **机场距离 / 历史地震** | **99.7%** (2968/2978) | **纯几何计算天然全覆盖**：只要县有坐标，算到 225 个机场的球面直线距离、算 100km 内 USGS 地震次数就必然有值。数字真实，但直线距离在山区不等于车程，100km 半径也会跨县大量重复计数。 |
| **经济背景** | **88.3%** (2631/2978) | **100% 是地级市代用**：库里真正的县级 `gdp_county` 非空数为 **0**；这里的 2,631 条全部是维基百科的**地级市人均 GDP**（仅 304 个不同值），同一地级市下的繁华主城区和偏远县共用同一个数字。 |
| **人口与规模** | **95.0%** (2828/2978) | 确实是县级粒度（2,776 个不同值），但来自 Wikidata 词条，统计年份不统一（户籍/常住、六普/七普混杂）。 |
| **医疗(71.4%) / 铁路(68.1%) / 连锁商业(32.6%)** | 已扣除 `0` 值 | `sources.py` 很诚实地把 `0` 当作“未收录”扣除了，但空间归属用的是**最近县中心距离（150km 内 Voronoi 归属）**而非真实县域行政边界，且 OSM 在国内县城漏标严重——“有 1 家就算覆盖”，不代表总量准确。 |

---

### 2. 数据是不是大部分都没用上？评分主要还是用的气温？

**完全正确。目前无论是“躺平指数 (`lying_index`)”、“偏好匹配分 (`weighted_index`)”还是“四维评分”，本质上是同一个公式——默认 85% 权重全压在“气温”上，剩下 15% 是人口规模。**

查看 [04_compute_metrics.py](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/backend/pipeline/04_compute_metrics.py#L32-L52)、[scoring.py](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/backend/app/scoring.py#L4-L25) 和前端 [preferences.ts](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/frontend/src/lib/preferences.ts#L33-L44)：

1. **参与打分的全部输入只有 4 个字段（且前 3 项高度共线）**：
   - **冬季温暖度 `score_winter`（默认 30%）**：仅用 `temp_jan`（1月均温）。
   - **夏季凉爽度 `score_summer`（默认 30%）**：仅用 `temp_jul`（7月均温）+ `hot_days`（炎热天数扣分）。
   - **全年舒适度 `score_comfort`（默认 25%）**：仅用 `comfort_days`（本身还是由气温算出来的）。
   - **规模适宜度 `score_scale`（默认 15%）**：仅用 `population`（以 50 万人口为中心的对数正态衰减）。
2. **完全没进评分体系的数据**：
   - **同属气候但没用的**：降水、降水天数、日照时数（导致“阴湿寡照”和“四季晴朗”只要均温一样就同分）、极端高低温、热浪/暴雨/连续干旱。
   - **非气候维度全部没进评分**：机场距离、火车站、医院、官方床位/医师、连锁商业、人均 GDP、景点、历史地震、非遗与饮食文化。
   - 这些字段目前只用于左侧滑块的**硬条件一刀切过滤**（[FilterPanel.tsx](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/frontend/src/components/FilterPanel.tsx)）或详情抽屉/对比表的**静态展示**；而 `observations` 表里的非遗、饮食文化、官方医疗连筛选都没进，只能点进单县详情查看。

---

### 3. 能否引入数据分析与数据挖掘手段把数据用好？

非常适合，而且**数据挖掘手段恰恰能解决当前“为什么不敢直接把所有字段加权求和”的痛点**（气温共线性、长尾分布、OSM 漏标导致的伪零值、线性总分掩盖城市性格差异）。可以重点引入以下 6 类方法：

1. **多维去共线性与潜因子评分（PCA / 因子分析 + 分位数归一化 ECDF）**
   - **解决痛点**：`1月温 + 7月温 + 舒适天数` 是在对同一份温度信号重复计分；而医院、门店、人口密度是严重右偏长尾分布，直接线性归一化会被大城市市辖区拉爆。
   - **做法**：用 **ECDF（经验分布百分位排名）或对数缩尾（Log + Winsorize）** 统一量纲；在气候内部用 **PCA / 因子分析** 拆出正交的“热力温和因子”与“干湿日照因子”，再拓展出真正的六维子指数（气候体感、医疗可达、商业便利、交通连接、人文景观、灾害低暴露）。
2. **县域画像聚类与“原型自动打标”（GMM / HDBSCAN + UMAP）**
   - **解决痛点**：总分同为 78 分的两个县，一个是“冬暖夏热沿海配套全”，一个是“四季恒温高原偏远县”，用户体感截然不同。
   - **做法**：基于 12 月气温降水曲线形态 + 规模 + 交通距离做无监督聚类，自动归纳出客观县域原型（如 *“滇黔四季常春旅居型”、“胶东/辽东避暑海滨型”、“高铁一小时医疗便利型”、“低干扰慢节奏山城”*），让用户按“生活方式原型”选城。
3. **区分“真零”与“漏标”的完备度推断（零膨胀回归 ZIP/ZINB + 经验贝叶斯收缩）**
   - **解决痛点**：OSM 里一个 80 万人口的县 `chain_stores=0, hospitals=0` 显然是地图未收录，不能当 0 分算，也不能简单丢弃。
   - **做法**：以人口、行政级别、GDP/夜光为协变量拟合 **零膨胀负二项模型（ZINB）**，计算每个县的“预期基础设施基线”与“OSM 收录完备度置信度”。对低完备度县自动打上“采集稀疏”提示，或用空间邻域/同级均值做带不确定性的贝叶斯平滑，避免被冤枉扣分。
4. **“找平替”相似县城检索（加权马氏距离 / 气候曲线 DTW + k-NN）**
   - **解决痛点**：用户觉得大理、威海、腾冲太贵或太挤，想找“气候和配套最像但更冷门”的平替。
   - **做法**：利用**马氏距离（Mahalanobis Distance，自动消除特征间相关性）**或逐月温湿曲线相似度，在详情页直接计算并推荐“全国气候最相似 Top 5”与“综合条件平替 Top 5”。
5. **多目标帕累托前沿筛选（Pareto Frontier / Skyline Query）**
   - **解决痛点**：用户不想调一堆权重滑块，但希望“气候好、离机场不太远、地震少”。
   - **做法**：直接计算多维 **Skyline 最优前沿**——筛出那些“没有任何一个其他县在所有指标上都严格优于它”的非支配候选集，一键剔除各维度都平庸的选项。
6. **空间局部异常检测寻找“微气候宝藏县”（Local Moran's I / 空间残差分析）**
   - **做法**：对比某县与其周边 150km 邻域的气候残差，自动挖掘出**“全区火炉里的清凉孤岛”**或**“北方严寒带里的暖冬河谷”**（受局地海拔、水体、山脉遮挡形成的微气候洼地），极具探索价值。

---

### 4. 还有哪些公开可获的数据源值得接入？

项目里已有详细的 [县市数据获取方案调研.md](file:///Users/tianzhipeng/Documents/private/cnm/vibe_projects/city_picker/县市数据获取方案调研.md)，结合“宜居/养老/躺平”真实决策痛点，目前**性价比最高、完全公开可获**的补强方向按优先级排列如下：

#### 第一优先级：补齐决定“能不能住”的致命盲区（目前库里为 0）
1. **海拔与地形起伏度（Copernicus DEM / SRTM 30m/90m 免费栅格）**
   - **为什么急需**：目前库里**没有海拔字段**！很多川西、滇西北、藏东县城冬暖夏凉，气候分极高，但海拔在 2,800m–4,000m，中老年人长期居住有高反和心肺负担。拿坐标去公开 DEM 栅格采样，几分钟就能给 2,978 个县补齐精准海拔与坡度。
2. **房价与居住成本（中国房价行情网 creprice.cn / 安居客区县二手房挂牌均价与租金）**
   - **为什么急需**：“躺平/旅居”第一约束是生活成本，而当前用的“地级市人均 GDP”完全无法反映房价（比如三亚、陵水、大理人均 GDP 不高但房价极高；东北/资源型城市人均 GDP 高但房价白菜价）。区县二手房均价/租售比是最直观的成本指标。
3. **空气质量与湿度体感（生态环境部国控点历史数据 / CHAP 1km PM2.5 数据集 + Open-Meteo 相对湿度）**
   - **为什么急需**：养老极其看重呼吸健康（PM2.5 优良天数、臭氧）；同时 Open-Meteo 全量跑完逐日数据时顺手拉取 **`relative_humidity_2m`** 和**日照时数**，算出**温湿体感指数（Humidex / 湿冷与桑拿天日数）**，区分“云南干爽 26°C”和“江南回南天/梅雨 26°C”。

#### 第二优先级：用国内权威公开底表替换粗糙的 OSM / Wikidata 计数
4. **真实县域边界（DataV.GeoAtlas / 天地图 / OSM 行政边界 GeoJSON）+ 统计局驻地坐标**
   - 彻底干掉“134 个县借用地级市坐标”和“150km 半径最近中心盲目归属”，所有点数据改用标准 **Point-in-Polygon（点落入行政边界）** 精确统计。
5. **12306 官方车站字典（`station_name.js`）+ 高铁车次频次**
   - 公开免 key，直接区分**“有无高铁/动车站”**及**“每日停靠车次数”**，比现在 Wikidata 的 `rail_stations` 准一个数量级。
6. **国家卫健委三级/三甲医院名录 + 国家医保服务平台（`fuwu.nhsa.gov.cn`）公开定点医院列表**
   - 算出养老最核心的硬指标：**“本县有无三甲/三级医院”** 以及 **“距最近三甲医院距离”**，替代目前漏标严重的 OSM `hospitals`。

#### 第三优先级：丰富宏观底表、文旅与多灾种拼图
7. **七普分县数据 +《中国县域统计年鉴》公开面板 + VIIRS 夜间灯光遥感**
   - 补齐真正的县级 GDP、医院床位数、**人口净流入/流出率**、**60岁以上老龄化率**（识别空心化程度），并用 NASA 免费夜光栅格交叉验证建成区真实商业活力。
8. **全国 A 级景区完整名录（1.49 万+家）+ 住建部中国传统村落（8,155 个村）+ 地理标志特产**
   - 注意到 `data/raw/mct_5a.html` 其实已经下载在本地但尚未解析入库；再把 1–7 批国家级非遗（目前只导了第 3 批）和国家知识产权局地理标志美食合入，文旅与美食维度就能从“零星点缀”变成全国高覆盖。
9. **权威灾害底表补全**
   - **GB 18306《中国地震动参数区划图》分县设防烈度**（比单纯数 50 年历史地震更科学）、**中国气象局热带气旋最佳路径数据集（`tcdata.typhoon.gov.cn`，免注册直接下载）**算沿海台风暴露度，以及项目根目录已存有参考图的**县级滑坡泥石流地质灾害险度等级**。
