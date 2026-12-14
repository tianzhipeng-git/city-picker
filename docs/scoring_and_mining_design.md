# 六维正交评分体系与县域数据挖掘技术规格书

本文档定义「栖居 · 县域生活探索」的统计校准层、六维正交评分模型、三大数据挖掘模块、数据库表结构及前后端接口契约。全量算法在离线管道预计算写入 SQLite，线上接口保持零外部依赖与毫秒级响应。

---

## 一、特征变换与统计纠偏层

### 1.1 非线性变换与稳健分位数对齐

1. **距离/耗时衰减核**：
   - 医疗直线距离指数衰减核：对球面距离 $d \ge 0$（km），$K(d; d_0) = \exp(-d / d_0) \in (0, 1]$，最近三级甲等医院距离 `tertiary_hospital_km` 取 $d_0 = 45.0$；
   - 交通驾车耗时平台 S 曲线衰减核：对驾车耗时 $t \ge 0$（分钟），在近距舒适平台 $t_{\text{free}}$ 内不扣分（避免市内 2 km 与 10 km 的人为失真），超出平台后按二次有理核平滑衰减（半衰点位于 $t = t_{\text{free}} + t_{50}$）：
     $$K_{\text{hub}}(t;\, t_{\text{free}},\, t_{50}) = \frac{1}{1 + \left(\dfrac{\max(0,\, t - t_{\text{free}})}{t_{50}}\right)^2}$$
     各交通子项参数固定为：高铁站 $(15, 45)$（60 分钟半衰）、普速客运站 $(15, 40)$、民航机场 $(20, 65)$（85 分钟半衰）、高速出入口 $(10, 25)$（35 分钟半衰）。
2. **长尾计数对数压缩**：对右偏计数指标 $x \ge 0$，采用 $L(x) = \ln(1 + \max(0, x))$。
3. **稳健分位数-物理幅度融合映射 $S(u)$**：对任意原始效用向量 $u$（越大越优），在全库有效非空集合 $\{u_j\}_{j=1}^M$ 上计算：
   - 2%–98% 缩尾线性归一值：$\tilde{u}_i = \operatorname{clip}\!\left(\frac{u_i - P_{0.02}(u)}{P_{0.98}(u) - P_{0.02}(u)},\, 0,\, 1\right)$
   - 经验累积分布秩百分位：$r_i = \frac{\operatorname{rank}(u_i) - 0.5}{M} \in (0, 1)$（并列值取平均秩）
   - 标准化子评分（0–100，保留 1 位小数）：
     $$S(u_i) = \operatorname{round}\!\big(100 \times (0.50 \cdot \tilde{u}_i + 0.50 \cdot r_i),\, 1\big)$$

### 1.2 居住成本分层回归先验（消除缺失值免扣分偏差）

针对 `housing_price_county` 仅覆盖部分县域的问题，在 `housing_price_county IS NOT NULL` 样本上训练带省级收缩效应的 Ridge 对数房价先验模型：

- **响应变量**：$y_i = \ln(\text{housing\_price\_county}_i)$
- **社会经济与区位基底特征 $x_i^{\text{socio}}$**（连续变量缺失按「同省中位数 → 全国中位数」填补后做 Z-score 标准化）：
  1. 31 个省级行政区 `province_code` One-Hot 编码；
  2. 政区类型 `type` One-Hot 编码（`市辖区`、`县级市`、`县/旗/特区`）；
  3. $\ln(\operatorname{COALESCE}(\text{pop\_census7}_i, \text{population}_i))$；
  4. $\ln(\operatorname{COALESCE}(\text{gdp\_pc\_county}_i, \text{gdp\_pc\_city}_i))$、$\ln(\text{disp\_income\_urban\_county}_i)$ 及指示项 $\mathbb{I}(\text{disp\_income\_urban\_county 非空})$、$\ln(\text{ntl\_dn\_city}_i)$；
  5. 文旅溢价项：$\ln(1 + \operatorname{COALESCE}(\text{scenic\_a\_count}_i, 0))$、$\mathbb{I}(\operatorname{COALESCE}(\text{scenic\_5a}_i, 0) > 0)$；
  6. 枢纽邻近项：$K(\text{hsr\_distance\_km}_i; 30)$、$K(\text{tertiary\_hospital\_km}_i; 45)$。
- **双态求解与赋值**：使用闭式 Ridge 回归（正则系数 $\alpha = 10.0$）分别拟合含地市锚点模型 $x_i^{\text{city}} = [\text{Z}(\ln \text{housing\_price\_city}_i),\, x_i^{\text{socio}}]$（在实测且 `housing_price_city` 非空样本上训练）与纯社会经济模型 $x_i^{\text{socio}}$（在全部实测样本上训练）：
  - 当 `housing_price_city` 非空时采用含地市锚点预测，为空时采用纯社会经济模型预测；若仅 `new_housing_price_county` 非空则取 $0.82 \times \text{new\_housing\_price\_county}_i$，截断得到先验房价 $\hat{p}_i = \operatorname{clip}(\hat{p}_i, 1200, 110000)$；
  - 若 `housing_price_county` 非空：内部评估房价 $p_i^{\text{eff}} = \text{housing\_price\_county}_i$，`cost_is_imputed = 0`；
  - 若 `housing_price_county` 为空：内部评估房价 $p_i^{\text{eff}} = \hat{p}_i$，`cost_is_imputed = 1`，主表 `housing_price_county` 保持 `NULL` 不变；
  - 离散成本分档 `cost_tier`：按 $p_i^{\text{eff}}$ 划分为 `'低成本'`（$<5000$）、`'中等'`（$[5000, 10000)$）、`'偏高'`（$[10000, 20000)$）、`'高成本'`（$\ge 20000$）。

### 1.3 OSM 商业设施零膨胀完备度修正

在 `chain_stores > 0` 的样本上以 Ridge 回归（$\alpha = 5.0$）拟合对数门店期望：
$$\ln \hat{\mu}_i = \beta_0 + \beta_1 \ln(\text{pop}_i) + \beta_2 \ln(\text{ntl\_dn\_city}_i) + \beta_3 \mathbb{I}(\text{市辖区}) + \beta_4 \mathbb{I}(\text{县级市})$$
令泊松零概率 $p_{0,i} = \exp(-\operatorname{clip}(\hat{\mu}_i, 0.05, 200))$：
- 当 `chain_stores > 0` 时：`osm_completeness = 1.0`，修正对数商业项 $c_i^{\text{adj}} = \ln(1 + \text{chain\_stores}_i)$；
- 当 `chain_stores == 0`（或 `NULL`）时：`osm_completeness = round(p_{0,i}, 3)`（越接近 0 代表地图漏采概率越高），经验贝叶斯平滑项 $c_i^{\text{adj}} = (1 - p_{0,i}) \cdot 0.65 \cdot \ln(1 + \hat{\mu}_i)$。

---

## 二、六维正交子评分与季节/画像体系

前置步骤：若主表中仍有坐标非空但缺月度气候的县域，先执行 `03b_fetch_climate_meteostat.py` 补齐站点气候，再运行评分与挖掘计算。

### 2.1 六维子评分公式（0–100 分）

#### 1. 气候与呼吸体感（`score_climate` / `score_climate_winter` / `score_climate_summer`）
当 `temp_jan` 或 `temp_jul` 为 `NULL` 时三项均置 `NULL`；否则按以下子项合成：
- **驻地海拔适居折减因子** $A(h)$（$h = \operatorname{COALESCE}(\text{elevation\_m}, 0)$）：
  $$A(h) = \begin{cases} 1.0, & h \le 1800 \\ 1.0 - 0.15 \cdot \dfrac{h - 1800}{700}, & 1800 < h \le 2500 \\ 0.85 \cdot \exp\!\left(-\dfrac{h - 2500}{1200}\right), & h > 2500 \end{cases}$$
- **空气洁净度** $Q_{\text{air}}$：取 $\text{pm} = \operatorname{COALESCE}(\text{pm25\_chap},\, 0.65 \times \text{pm25\_annual},\, 31.0)$，$Q_{\text{air}} = \operatorname{clip}\!\left(\frac{65 - \text{pm}}{55}, 0, 1\right)$。
- **冬季温暖干爽项** $T_{\text{win}}$：
  $$T_{\text{win}} = \operatorname{clip}\!\left(\frac{\text{temp\_jan} + 16}{34}, 0, 1\right) - 0.30 \cdot \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{damp\_cold\_days}, 20)}{60}, 0, 1\right)$$
- **夏季清凉舒爽项** $T_{\text{sum}}$：
  $$T_{\text{sum}} = \operatorname{clip}\!\left(\frac{30.5 - \text{temp\_jul}}{11.5}, 0, 1\right) - 0.35 \cdot \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{muggy\_days}, 20)}{120}, 0, 1\right) - 0.15 \cdot \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{heatwave\_days}, \text{hot\_days}, 0)}{50}, 0, 1\right)$$
- **全年温湿宜人项** $T_{\text{mid}}$：
  $$T_{\text{mid}} = 0.65 \cdot \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{comfort\_days}, 150)}{260}, 0, 1\right) + 0.35 \cdot \left(1 - \operatorname{clip}\!\left(\frac{|\operatorname{COALESCE}(\text{humidity\_annual}, 70) - 62|}{28}, 0, 1\right)\right)$$
- **三套季节原始效用**（分别经全库 $S(\cdot)$ 映射为 `0–100`）：
  - `score_climate`（全年均衡，`climate_mode='all'`）：$u_{\text{clim,all}} = A(h) \cdot (0.30 T_{\text{win}} + 0.30 T_{\text{sum}} + 0.20 T_{\text{mid}} + 0.20 Q_{\text{air}})$
  - `score_climate_winter`（冬季避寒，`climate_mode='winter'`）：$u_{\text{clim,win}} = A(h) \cdot (0.65 T_{\text{win}} + 0.15 T_{\text{mid}} + 0.20 Q_{\text{air}})$
  - `score_climate_summer`（夏季避暑，`climate_mode='summer'`）：$u_{\text{clim,sum}} = A(h) \cdot (0.65 T_{\text{sum}} + 0.15 T_{\text{mid}} + 0.20 Q_{\text{air}})$

#### 2. 医疗安全感（`score_medical`）
设千人床位归一化项 $B_i = \operatorname{clip}\!\left(\frac{\text{hospital\_beds\_county}_i / (\text{pop}_i / 1000)}{8.0}, 0, 1\right)$（缺床位或人口时取中位先验 $0.50$）：
$$u_{\text{med}} = 0.72 \cdot K(\text{tertiary\_hospital\_km}; 45) + 0.20 \cdot \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{tertiary\_hospitals}, 0))}{\ln 6}, 0, 1\right) + 0.08 \cdot B_i$$
经 $S(u_{\text{med}})$ 映射为 `score_medical`。

#### 3. 交通连接度（`score_transport`）
基于「枢纽能级 × 真实驾车耗时平台衰减 × 多枢纽引力叠加」构建，消除单最近站点偏差、支线小站/小机场虚高及高铁普铁双重计分问题：
- **高铁枢纽权重 $W_{\text{hsr}}(s)$**：由 12306 GTFS 运行图统计各客运站日均 G 字头车次 $g$、D/C 字头车次 $dc$、直达城市数 $C_{\text{city}}$ 与直达省会/直辖市数 $C_{\text{cap}}$，令加权车次 $T = g + 0.65\,dc$：
  $$f_{\text{train}} = \operatorname{clip}\!\left(\frac{\ln(1+T)}{\ln 351}, 0, 1\right),\quad f_{\text{net}} = 0.65\operatorname{clip}\!\left(\frac{\ln(1+C_{\text{city}})}{\ln 151}, 0, 1\right) + 0.35\operatorname{clip}\!\left(\frac{C_{\text{cap}}}{20}, 0, 1\right)$$
  $$W_{\text{hsr}}(s) = 0.15 + 0.85 \cdot (0.55 f_{\text{train}} + 0.45 f_{\text{net}})$$
- **普速铁路权重 $W_{\text{conv}}(s)$**：$W_{\text{conv}}(s) = 0.25 + 0.75 \operatorname{clip}\!\left(\frac{\ln(1 + \text{daily\_total\_trains})}{\ln 81}, 0, 1\right)$。
- **民航机场权重 $W_{\text{air}}(a)$**：基于民航局年度旅客吞吐量 $\text{pax}$（人次）对数映射（3 万至 5000 万人次）：
  $$W_{\text{air}}(a) = 0.18 + 0.82 \cdot \operatorname{clip}\!\left(\frac{\ln(\max(10^4, \text{pax})) - \ln(3\times 10^4)}{\ln(5\times 10^7) - \ln(3\times 10^4)}, 0, 1\right)$$
- **多枢纽引力与首选枢纽**：对县域候选枢纽（优先使用路网真实驾车耗时 `drive_min`，无路网覆盖时按地形迂回系数估算耗时），计算单枢纽效用 $u_{i,h} = W(h) \cdot K_{\text{hub}}(t_{i,h})$，按降序排列 $u_{(1)} \ge u_{(2)} \ge u_{(3)}$：
  - 高铁效用 $U_{\text{hsr},i} = \min(1,\, u_{(1)} + 0.12 u_{(2)} + 0.05 u_{(3)})$，并持久化首选高铁枢纽 `hsr_hub_name`、`hsr_drive_min`、`hsr_daily_trains`、`hsr_direct_cities`；
  - 普铁效用 $U_{\text{conv},i} = \min(1,\, u_{(1)} + 0.10 u_{(2)})$；
  - 铁路综合效用（普铁仅作兜底与边际加成，消除同站重复计分）：$U_{\text{rail},i} = \min\!\big(1,\, \max(U_{\text{hsr},i},\, 0.45 U_{\text{conv},i}) + 0.05 \min(U_{\text{hsr},i},\, U_{\text{conv},i})\big)$；
  - 航空效用 $U_{\text{air},i} = \min(1,\, u_{(1)} + 0.12 u_{(2)} + 0.05 u_{(3)})$，并持久化首选机场 `airport_hub_name`、`airport_drive_min`、`airport_throughput_pax`；
  - 高速公路可达性：$U_{\text{hwy},i} = K_{\text{hub}}(\text{highway\_drive\_min}_i;\, 10, 25)$，持久化 `highway_distance_km` 与 `highway_drive_min`。
- **缺失重分配合成**：在 $\{U_{\text{rail}}, U_{\text{air}}, U_{\text{hwy}}\}$ 的有效非空子集上按基础权重 $(0.52, 0.32, 0.16)$ 归一化加权合成 $u_{\text{trans}}$，经 $S(u_{\text{trans}})$ 映射为 `score_transport`。

#### 4. 居住性价比（`score_cost`）
- 房价亲民度：$C_{\text{price}} = 1 - \operatorname{clip}\!\left(\frac{\ln p_i^{\text{eff}} - \ln 2200}{\ln 32000 - \ln 2200}, 0, 1\right)$
- 适中县城人口规模（以 $35$ 万为最优，过滤空心小县与超大拥挤城区）：
  $$C_{\text{scale}} = \exp\!\left(-\frac{(\log_{10} \text{pop}_i - \log_{10} 350000)^2}{2 \times 0.65^2}\right)$$
  （若 `pop_census7` 与 `population` 均为空，则 $u_{\text{cost}} = C_{\text{price}}$；否则 $u_{\text{cost}} = 0.75 C_{\text{price}} + 0.25 C_{\text{scale}}$），经 $S(u_{\text{cost}})$ 映射为 `score_cost`。

#### 5. 生活与风物丰盈度（`score_livability`）
- 山水景区项：$V_{\text{scenic}} = 0.55 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{scenic\_a\_count}, 0))}{\ln 16}, 0, 1\right) + 0.30 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{scenic\_4a\_plus}, 0))}{\ln 6}, 0, 1\right) + 0.15 \min(1, \operatorname{COALESCE}(\text{scenic\_5a}, 0))$
- 人文饮食项：$V_{\text{cult}} = 0.35 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{gi\_products}, 0))}{\ln 6}, 0, 1\right) + 0.30 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{heritage\_count}, 0) + 2\operatorname{COALESCE}(\text{food\_heritage\_count}, 0))}{\ln 6}, 0, 1\right) + 0.35 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{traditional\_villages}, 0))}{\ln 15}, 0, 1\right)$
- 商业烟火项：$V_{\text{comm}} = 0.55 \operatorname{clip}\!\left(\frac{\ln(1 + \text{ntl}_i) - \ln 8}{\ln 90 - \ln 8}, 0, 1\right) + 0.45 \operatorname{clip}\!\left(\frac{c_i^{\text{adj}}}{\ln 25}, 0, 1\right)$（$\text{ntl}_i$ 为 `ntl_dn_city`，缺失取同省中位数）
- 合成 $u_{\text{live}} = 0.40 V_{\text{scenic}} + 0.30 V_{\text{cult}} + 0.30 V_{\text{comm}}$，经 $S(u_{\text{live}})$ 映射为 `score_livability`。

#### 6. 灾害低暴露度（`score_safety`）
- 工程地震扣项：$R_{\text{eq}} = 0.70 \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{seismic\_pga}, 0.10) - 0.05}{0.35}, 0, 1\right) + 0.30 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{eq\_count\_50y}, 0))}{\ln 50}, 0, 1\right)$
- 台风风灾扣项：$R_{\text{ty}} = 0.60 \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{typhoon\_count\_50y}, 0)}{35}, 0, 1\right) + 0.40 \operatorname{clip}\!\left(\frac{\max(0, \operatorname{COALESCE}(\text{typhoon\_max\_wind\_ms}, 0) - 17.2)}{32.8}, 0, 1\right)$
- 山地水热耦合扣项：$R_{\text{geo}} = 0.65 \operatorname{clip}\!\left(\frac{\ln(1 + \operatorname{COALESCE}(\text{relief\_5km\_m}, 50))}{\ln 800}, 0, 1\right) \cdot \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{heavy\_rain\_days},\, \text{precip\_annual}/220.0,\, 2.5)}{6.5}, 0, 1\right) + 0.35 \operatorname{clip}\!\left(\frac{\operatorname{COALESCE}(\text{heatwave\_days}, \text{hot\_days}, 10)}{55}, 0, 1\right)$
- 合成 $u_{\text{safe}} = 1 - (0.40 R_{\text{eq}} + 0.30 R_{\text{ty}} + 0.30 R_{\text{geo}})$，经 $S(u_{\text{safe}})$ 映射为 `score_safety`。

### 2.2 动态综合偏好分与预设生活画像（Personas）

- **权重参数键**：`w_climate`, `w_medical`, `w_transport`, `w_cost`, `w_livability`, `w_safety`（非负有限实数，总和 $>0$，自动归一化）。
- **气候子口径参数**：`climate_mode` $\in \{\text{'all'}, \text{'winter'}, \text{'summer'}\}$，分别绑定列 `score_climate`、`score_climate_winter`、`score_climate_summer`。
- **缺失重分配加权公式**：对非空维度集合 $D_i$，
  $$\text{weighted\_index}_i = \operatorname{round}\!\left(\frac{\sum_{k \in D_i} w_k \cdot s_{i,k}}{\sum_{k \in D_i} w_k},\, 1\right)$$
  主表 `lying_index` 列预存默认画像 `retirement` 下的综合得分。
- **5 套标准预设生活画像（前后端共用常量）**：

| `id` | `label` | `note` | `climate_mode` | `w_climate` | `w_medical` | `w_transport` | `w_cost` | `w_livability` | `w_safety` |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `retirement` | 常年康养定居 | 四季体感、三甲医疗与低风险均衡 | `all` | `0.28` | `0.22` | `0.14` | `0.14` | `0.10` | `0.12` |
| `nomad` | 低成本躺平 | 房价亲民、高铁便利与低生活门槛 | `all` | `0.22` | `0.10` | `0.18` | `0.32` | `0.10` | `0.08` |
| `winter_sun` | 冬季南飞避寒 | 暖冬干爽、呼吸洁净与旅居配套 | `winter` | `0.45` | `0.15` | `0.15` | `0.10` | `0.10` | `0.05` |
| `summer_cool` | 夏季清凉避暑 | 盛夏清凉无桑拿、生态氧吧与安全 | `summer` | `0.45` | `0.12` | `0.13` | `0.10` | `0.12` | `0.08` |
| `cultural` | 山水古村旅居 | 景区古村、非遗饮食风物与好气候 | `all` | `0.25` | `0.08` | `0.12` | `0.12` | `0.33` | `0.10` |

---

## 三、三大数据挖掘模块规格

### 3.1 县域生活方式原型聚类（`K = 7`）

1. **特征矩阵 $Z \in \mathbb{R}^{N \times 10}$**（缺失值按同省中位数→全国中位数填补后标准化为均值 0、标准差 1；其中慢城风物项 $v_{\text{slow},i} = 0.50 (V_{\text{scenic},i} + V_{\text{cult},i}) \cdot (0.65^{\mathbb{I}(\text{市辖区})})$）：
   `[temp_jan, temp_jul, humidity_annual, ln(1 + muggy_days), ln(1 + elevation_m), pm25_chap, K(hsr_distance_km; 30), K(tertiary_hospital_km; 45), ln(p_eff), v_slow]`
2. **二维投影与聚类算法**：
   - 使用 `PCA(n_components=2, random_state=42)` 在 $Z$ 上计算二维投影坐标 `pca_x`, `pca_y`（保留 3 位小数）；
   - 对 $Z$ 乘以正交维度平衡权重向量 $w = [1.7, 1.4, 0.7, 1.0, 1.5, 0.6, 1.1, 1.1, 1.5, 1.7]$ 得到 $Z_w$，以 7 类物理原型锚点均值初始化 `GaussianMixture(n_components=7, covariance_type='spherical', reg_covar=0.10, random_state=42)` 拟合 7 个簇。
3. **簇中心确定性命名算法**（对 7 个未分配簇按物理特征贪心唯一匹配，并将最终簇重排编号为 `cluster_id = 0..6`）：
   - `0` **高原清凉净空型**：取簇中心平均海拔最高者；
   - `1` **华南暖冬湿润型**：剩余簇中 `mean(temp_jan) + 0.08 * mean(muggy_days)` 最高者；
   - `2` **低纬温和常春型**：剩余簇中 `mean(temp_jan) - 0.8 * max(0, mean(temp_jul) - 24)` 最高者；
   - `3` **都市圈高配便利型**：剩余簇中 `mean(K_hsr + K_3a) + 0.5 * mean(ln(p_eff))` 最高者；
   - `4` **北国避暑低成本型**：剩余簇中 `mean(temp_jan)` 最低者；
   - `5` **山水人文慢城型**：剩余簇中 `mean(v_slow)` 较高者（代表县限定非 `市辖区` 且具备传统村落或高A景区特征）；
   - `6` **内陆四季均衡安居型**：最后剩余的一簇。

### 3.2 「找平替」相似县城推荐引擎

基于全库有月度气候的县域构建 17 维气候环境特征向量：
$$v_i = [\text{temp}_{i,1},\dots,\text{temp}_{i,12},\, \ln(1+\text{precip\_annual}_i),\, \text{humidity\_annual}_i,\, \ln(1+\text{muggy\_days}_i),\, \ln(1+\text{elevation\_m}_i),\, \text{pm25\_chap}_i]$$
标准化后计算样本协方差矩阵 $\Sigma$，采用收缩正则化逆协方差矩阵 $\Omega = (0.35 \Sigma + 0.65 I)^{-1}$ 计算任意两县马氏距离：
$$D_M(i, j) = \sqrt{(v_i - v_j)^\top \Omega (v_i - v_j)}, \quad \text{sim}_{\text{clim}}(i,j) = \operatorname{round}\!\big(100 \cdot \exp(-D_M(i,j) / 6.0),\, 1\big)$$
同城过滤条件：排除 `city_code` 相同的县（直辖市 `province_code IN ('11','12','31','50')` 排除同直辖市辖区）。

1. **气候体感最相似 Top-5（`kind = 'climate'`）**：
   - 在异地候选集中取 $D_M(i,j)$ 最小的 5 个县（`rank = 1..5`）；
   - `reason` 格式示例：`"气候相似度 93.4% · 1月/7月均温差 ≤1.2°C · 海拔相近"`。
2. **高性价比平替 Top-5（`kind = 'alt'`）**：
   - 仅对 $p_i^{\text{eff}} \ge 5000$ 元/㎡ 的源县生成；
   - 异地候选集筛选条件：① $D_M(i,j)$ 处于源县全国最相近前 150 名且 $\text{sim}_{\text{clim}}(i,j) \ge 68.0$；② $p_j^{\text{eff}} \le 0.72 \cdot p_i^{\text{eff}}$；③ $\text{elevation\_m}_j \le \max(2400,\, \text{elevation\_m}_i + 400)$；④ $\text{score\_medical}_j \ge 35$ 且 $\text{score\_transport}_j \ge 35$；
   - 按综合平替效用 $0.50 \exp(-D_M/6.0) + 0.30 (1 - p_j^{\text{eff}} / p_i^{\text{eff}}) + 0.20 (\text{score\_medical}_j + \text{score\_transport}_j)/200$ 降序取前 5 名；
   - `reason` 诚实度规范：若目标县与源县均有实测 `housing_price_county`，输出 `"气候相似 XX% · 实测二手房均价低 YY%"`；若跨成本分档，输出 `"气候相似 XX% · 综合居住成本分档更低（<cost_tier>）"`；若同档但先验评估成本显著更低，输出 `"气候相似 XX% · 区域推算居住成本低约 YY%（<cost_tier>）"`。

### 3.3 多维帕累托前沿与空间微气候/亮点徽章

1. **多维帕累托前沿（`is_pareto` $\in \{0, 1\}$）**：
   在六维评分向量 $s_i = (\text{score\_climate}, \text{score\_medical}, \text{score\_transport}, \text{score\_cost}, \text{score\_livability}, \text{score\_safety})$ 完整非空的县域集合中，若不存在 $j \ne i$ 使得 $\forall k,\, s_{j,k} \ge s_{i,k}$ 且 $\exists k,\, s_{j,k} > s_{i,k}$，则 `is_pareto = 1`，否则为 `0`。
2. **客观空间异常与亮点徽章（`insight_tags`，JSON 数组字符串，每县按优先级最多保留 3 枚）**：
   定义县 $i$ 的邻域集 $N(i) = \{j \mid 15\text{ km} \le d_{\text{hav}}(i,j) \le 180\text{ km}\}$：
   - `"清凉孤岛"`：$|N(i)| \ge 5$，$\operatorname{median}_{j \in N(i)}(\text{temp\_jul}_j) \ge 26.5^\circ\text{C}$，$\text{temp\_jul}_i \le \operatorname{median}_{j \in N(i)}(\text{temp\_jul}_j) - 2.3^\circ\text{C}$，且 $\text{elevation\_m}_i < 2500$；
   - `"暖冬河谷"`：$|N(i)| \ge 5$，$\text{temp\_jan}_i \ge \operatorname{median}_{j \in N(i)}(\text{temp\_jan}_j) + 2.3^\circ\text{C}$，且 $\text{temp\_jan}_i \ge 4.0^\circ\text{C}$；
   - `"四季如春"`：`comfort_days >= 210`、`muggy_days <= 5`、`damp_cold_days <= 18` 且 `elevation_m < 2500`；
   - `"深呼吸氧吧"`：`pm25_chap <= 18.0` 且 `elevation_m < 2500`；
   - `"双铁三甲直达"`：`hsr_distance_km <= 15.0` 且 `tertiary_hospital_km <= 15.0`；
   - `"低门槛安居"`：实测 `housing_price_county <= 4500`、`score_medical >= 55` 且 `score_transport >= 55`；
   - `"古村风物名城"`：`traditional_villages >= 15`，或（`traditional_villages >= 1` 且（`type != '市辖区'` 或 `traditional_villages >= 3`）且 `scenic_4a_plus >= 3` 且 `COALESCE(gi_products,0) + COALESCE(heritage_count,0) >= 4`）。

---

## 四、SQLite Schema 变更清单

### 4.1 `counties` 主表重构（直接移除旧四维列，不保留兼容冗余）

- **移除旧列**（`init_db()` 中检测到存在时执行 `ALTER TABLE counties DROP COLUMN`）：
  `score_winter`, `score_summer`, `score_comfort`, `score_scale`
- **新增列**：
  - `score_climate REAL`、`score_climate_winter REAL`、`score_climate_summer REAL`
  - `score_medical REAL`、`score_transport REAL`、`score_cost REAL`、`score_livability REAL`、`score_safety REAL`
  - `hsr_hub_name TEXT`、`hsr_drive_min REAL`、`hsr_daily_trains INTEGER`、`hsr_direct_cities INTEGER`
  - `airport_hub_name TEXT`、`airport_drive_min REAL`、`airport_throughput_pax INTEGER`
  - `highway_distance_km REAL`、`highway_drive_min REAL`
  - `cost_tier TEXT`、`cost_is_imputed INTEGER`、`osm_completeness REAL`
  - `cluster_id INTEGER`、`cluster_name TEXT`、`pca_x REAL`、`pca_y REAL`
  - `is_pareto INTEGER`、`insight_tags TEXT`（JSON 数组字符串，如 `'["清凉孤岛","深呼吸氧吧"]'`）
- **保留列**：`lying_index REAL`（存放默认 `retirement` 画像综合得分）。

### 4.2 新增数据挖掘表

```sql
CREATE TABLE IF NOT EXISTS county_similar (
    code        TEXT NOT NULL REFERENCES counties(code),
    kind        TEXT NOT NULL,          -- 'climate' | 'alt'
    rank        INTEGER NOT NULL,       -- 1..5
    target_code TEXT NOT NULL REFERENCES counties(code),
    similarity  REAL NOT NULL,          -- 0..100
    reason      TEXT NOT NULL,
    PRIMARY KEY (code, kind, rank)
);

CREATE TABLE IF NOT EXISTS mining_clusters (
    cluster_id    INTEGER PRIMARY KEY,  -- 0..6
    cluster_name  TEXT NOT NULL,
    color         TEXT NOT NULL,        -- 固定区分色 HEX
    county_count  INTEGER NOT NULL,
    summary       TEXT NOT NULL,        -- 客观均值特征摘要
    top_codes     TEXT NOT NULL,        -- JSON 数组: 代表县 [{code,name,province_name}]
    avg_scores    TEXT NOT NULL         -- JSON 对象: 六维平均分
);
```

---

## 五、API 契约与全栈重构边界

### 5.1 后端接口契约

1. **`GET /api/meta`**：
   新增返回：
   - `default_weights`: `{"w_climate":0.28,"w_medical":0.22,"w_transport":0.14,"w_cost":0.14,"w_livability":0.10,"w_safety":0.12}`
   - `personas`: 上述 5 套预设画像数组 `[{id, label, note, climate_mode, weights}, ...]`
   - `clusters`: `mining_clusters` 简表 `[{cluster_id, cluster_name, color, county_count, summary}, ...]`
   - `pareto_count`: `is_pareto = 1` 的县域总数。
2. **`GET /api/counties` 与 `GET /api/counties/points`**：
   - 查询参数替换：移除 `w_winter/w_summer/w_comfort/w_scale`，改为 `w_climate, w_medical, w_transport, w_cost, w_livability, w_safety`；
   - 新增查询参数：
     - `climate_mode`: `'all'`（默认）| `'winter'` | `'summer'`（非法值返回 HTTP 400）；
     - `cluster_id`: 整数 `0..6`（精确筛选所属生活原型簇）；
     - `pareto_only`: `'1'` 或 `'true'` 时追加 `is_pareto = 1` 过滤；
   - `LIST_FIELDS` 同步替换四维列为 `score_climate, score_climate_winter, score_climate_summer, score_medical, score_transport, score_cost, score_livability, score_safety, cost_tier, cost_is_imputed, osm_completeness, cluster_id, cluster_name, is_pareto, insight_tags`（其中 `insight_tags` 在序列化响应前解码为 `string[]`，或保持 JSON 数组约定统一由后端解码为 `list[str]` 返回）。**统一约定：`/api/counties` 与 `/api/counties/{code}` 返回的 `insight_tags` 均为已解析的 `list[str]`**。
3. **`GET /api/counties/{code}`**：
   - `insight_tags`: `list[str]`
   - 新增 `similar_climate` 与 `similar_alt` 数组，每项结构：
     `{code, name, province_name, city_name, similarity, reason, lying_index, score_climate, housing_price_county, cost_tier, elevation_m, hsr_distance_km, tertiary_hospital_km}`。
4. **`GET /api/stats/clusters`（新增）**：
   - 返回 `{clusters: [...mining_clusters 解析 JSON 字段后完整对象], points: [{code, name, province_name, cluster_id, cluster_name, pca_x, pca_y, lying_index, is_pareto}, ...]}`，供统计探索页绘制原型散点与雷达/条形画像。

### 5.2 全栈同步替换清单与模块行数红线（单文件严禁超过 600 行）

| 归属通道 | 文件路径 | 职责与重构内容 | 行数预算 |
| :--- | :--- | :--- | :---: |
| **算法引擎** | `backend/pyproject.toml` | 新增 `numpy`、`scikit-learn` 依赖 | < 30 |
| **算法引擎** | `backend/pipeline/04_compute_metrics.py` | 特征变换、房价 Ridge 先验、OSM 完备度、六维+季节子评分计算与 `apply_to_db(conn)` | < 350 |
| **算法引擎** | `backend/pipeline/mining_engine.py` | 7 类原型聚类 + PCA、马氏距离气候相似与高性价比平替、帕累托前沿、空间异常徽章 | < 380 |
| **后端 API** | `backend/app/db.py` | 移除旧四维列、迁移新列、创建 `county_similar` 与 `mining_clusters` | < 280 |
| **后端 API** | `backend/app/scoring.py` | 六维 `DEFAULT_W`、`PERSONAS`、`climate_mode` 动态列绑定与缺失感知加权 SQL | < 90 |
| **后端 API** | `backend/app/main.py` | 升级 `/api/meta`、`/api/counties`、`/api/counties/points`、`/api/counties/{code}`，新增 `/api/stats/clusters` | < 340 |
| **后端 API** | `backend/tests/test_api.py` | 全面更新为六维权重、`climate_mode`、`cluster_id`、`pareto_only`、平替与聚类契约测试 | < 260 |
| **前端 UI** | `frontend/src/lib/filters.ts` & `preferences.ts` | 重构 `Filters` 为六维 `weights` + `climate_mode` + `cluster_id` + `pareto_only` 及 `PERSONAS` | < 120 |
| **前端 UI** | `frontend/src/lib/api.ts` & `metrics.ts` | 更新类型定义、六维评分元数据、新增 `fetchClusters` 接口 | < 460 |
| **前端 UI** | `frontend/src/App.tsx` | 顶部切换 5 大生活画像（联动权重与 `climate_mode`），支持详情内点击平替县直接跳转 | < 430 |
| **前端 UI** | `frontend/src/components/FilterPanel.tsx` | 六维偏好滑块、气候模式切换、生活原型下拉筛选、「仅看帕累托前沿县」开关 | < 240 |
| **前端 UI** | `frontend/src/components/CountyCards.tsx` | 展示原型徽章、帕累托/微气候亮点标签与六维迷你进度条 | < 210 |
| **前端 UI** | `frontend/src/components/CountyDetail.tsx` | 展示六维评分、亮点徽章、成本分档提示，引入 `SimilarCounties` 子组件 | < 420 |
| **前端 UI** | `frontend/src/components/SimilarCounties.tsx` | 独立子组件：「气候体感最像 Top 5」与「高性价比平替 Top 5」可点击推荐卡片 | < 160 |
| **前端 UI** | `frontend/src/components/CompareView.tsx` | 替换为六维子评分对比、生活原型、帕累托标记与成本分档行 | < 260 |
| **前端 UI** | `frontend/src/components/StatsView.tsx` | 新增「县域生活方式原型探索」（PCA 2D 散点图 + 7 类簇画像卡片）与分布直方图切换 | < 320 |
