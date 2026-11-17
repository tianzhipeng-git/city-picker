"""Source inventory: coverage means availability, not accuracy."""
from .db import read_connection

# 仅旧 OSM/Wikidata 未收录即填 0 的存量列扣减 zeros；其余物理/核实 0（如内陆 0 台风、核实 0 三甲）均为有效覆盖。
UNRECORDED_ZERO_IDS = ('shops', 'medical', 'rail', 'attractions')

CATALOG = [
    dict(id='geo_dem', title='驻地海拔与地形起伏度', dimension='地理与地形', column='elevation_m',
         source='AreaCity / DataV + Copernicus DEM GLO-90', url='https://registry.opendata.aws/copernicus-dem/',
         scope='县级驻地 WGS-84 纠偏格点(90m)及5km邻域', period='2021–2026',
         note='全库 2,978 县 100% 完成 WGS-84 驻地纠偏；仅南沙、中沙 2 个远海暗礁政区无陆地高程瓦片留空。'),
    dict(id='air_chap', title='CHAP 1km 卫星融合空气质量', dimension='气候与空气', column='pm25_chap',
         source='ChinaHighPM2.5 V4 (魏静团队) + Open-Meteo CAMS', url='https://doi.org/10.5281/zenodo.3539349',
         scope='县驻地 5×5km 1km 栅格均值 / 0.4° 逐时优良天数', period='2021(CHAP) / 2024(CAMS)',
         note='1km 卫星反演融合 1,600+ 国控站，消除全球清单在华北与四川盆地的高估偏差；远海礁盘留空。'),
    dict(id='humidity_comfort', title='NASA POWER 温湿与体感天数', dimension='气候与空气', column='humidity_annual',
         source='NASA POWER MERRA-2 Regional Daily', url='https://power.larc.nasa.gov/',
         scope='县中心 0.5°×0.625° 逐日格点', period='2020–2024',
         note='提供年均/1月/7月相对湿度、湿热桑拿天(T≥26℃且RH≥75%)与南方湿冷天(0~8℃且RH≥75%)。'),
    dict(id='climate', title='气温、降水与日照基线', dimension='气候与空气', column='temp_annual',
         source='Meteostat / Open-Meteo', url='https://open-meteo.com/en/docs/historical-weather-api',
         scope='邻近站点 / 再分析格点', period='2015–2024',
         note='站点月均温推算的舒适天数为近似值，不能当作逐日实测。'),
    dict(id='housing_county', title='县域二手房与新房均价', dimension='居住成本', column='housing_price_county',
         source='聚汇数据房产行情 (fangjia.gotohui.com)', url='https://fangjia.gotohui.com/',
         scope='县/区原生挂牌均价', period='2026-10~2026-11',
         note='严格保留县/区原生口径（另附县域新房均价）；无样本冷门小县保持缺失，绝不混入地市均值。'),
    dict(id='housing_city', title='所属地市二手房背景均价', dimension='居住成本', column='housing_price_city',
         source='聚汇数据房产行情 (fangjia.gotohui.com)', url='https://fangjia.gotohui.com/',
         scope='所属地级市均价', period='2026-10~2026-11',
         note='地级市背景居住成本参考，与县域原生房价严格分列展示。'),
    dict(id='census7', title='七普常住人口与老龄化/城镇化', dimension='基本信息', column='pop_census7',
         source='国家统计局第七次全国人口普查 (Wikidata P1082)', url='https://query.wikidata.org/sparql',
         scope='6位国标代码精确对齐县级普查时点', period='2020-11-01（附2023–2025公报结构）',
         note='覆盖全部法定县级政区，修复跨普查取最大值导致的收缩县人口偏高；附城镇化率与65岁+老龄化率。'),
    dict(id='population', title='规模评分人口口径', dimension='基本信息', column='population',
         source='Wikidata + 七普常住人口兜底', url='https://www.wikidata.org/',
         scope='县级条目', period='存量快照 + 2020七普补齐',
         note='原库缺失人口县已由七普常住人口兜底补齐，供城市规模适宜度评分使用。'),
    dict(id='county_economy', title='县域国民经济与居民收入', dimension='商业与经济', column='gdp_county',
         source='聚汇数据区域宏观与统计公报库', url='https://www.gotohui.com/area/',
         scope='县/区统计公报原生值', period='2023–2025',
         note='含县域 GDP、人均 GDP、城镇居民人均可支配收入、一般公共预算收入、存款余额与医疗床位数。'),
    dict(id='nightlight', title='地级市夜间灯光均值', dimension='商业与经济', column='ntl_dn_city',
         source='Harvard Dataverse 中国各地级市夜间灯光数据 (CC0)', url='https://doi.org/10.7910/DVN/ZV8RIV',
         scope='所属地级市遥感均值', period='2024',
         note='地级市尺度夜光强度背景参考，非县级建成区微尺度夜光。'),
    dict(id='economy', title='地级市人均 GDP 背景', dimension='商业与经济', column='gdp_pc_city',
         source='Wikipedia 地级市人均 GDP', url='https://zh.wikipedia.org/wiki/中华人民共和国各城市人均地区生产总值列表',
         scope='地级市代用', period='2024',
         note='地级市宏观背景，不等同县级个人收入或消费水平。'),
    dict(id='hsr_12306', title='12306 客运火车站与高铁可达性', dimension='交通', column='hsr_distance_km',
         source='12306 客运站字典 + China Railway GTFS 运行图', url='https://github.com/wensimehrp/chinese-railway-gtfs',
         scope='县驻地至最近在营图定客运站 / G·D·C 高铁站直线距离', period='2026-11-16',
         note='基于 11.8 万条图定经停时刻剔除货运站与停办旧站，附最近高铁站与客运站名称；直线距离非驾车耗时。'),
    dict(id='airports', title='定期航班机场距离', dimension='交通', column='airport_distance_km',
         source='OurAirports', url='https://ourairports.com/data/',
         scope='县驻地直线距离', period='采集快照',
         note='基于纠偏后 2,978 县坐标全量计算至最近 CN 定期航班 medium/large 机场直线距离及机场名。'),
    dict(id='tertiary_medical', title='全国三级甲等医院可达性', dimension='医疗', column='tertiary_hospitals',
         source='中文维基百科《三级甲等医院》+ 复旦榜 + 多源空间核验', url='https://zh.wikipedia.org/wiki/三级甲等医院',
         scope='县级核验计数（附最近三甲直线距离 100% 覆盖）', period='2025–2026',
         note='已核实 0 家三甲县计为真实 0；仍有市属三甲未落区的 360 个市辖区置 null 留待核验；最近三甲距离覆盖全部 2,978 县。'),
    dict(id='official', title='县级卫健委官方试点', dimension='医疗', column=None, metric_prefix='hospital_beds',
         source='县级卫健部门（逐条引用）', url='https://www.tengchong.gov.cn/info/10542/5594703.htm',
         scope='县级', period='逐条标注',
         note='当前为腾冲2024年公报试点，包含床位、医师及卫生机构逐条原文留证。'),
    dict(id='typhoons', title='近50年台风路径与最大风速', dimension='灾害', column='typhoon_count_50y',
         source='NOAA IBTrACS v04r01 (内嵌中国气象局 CMA 最佳路径)', url='https://www.ncei.noaa.gov/products/international-best-track-archive',
         scope='县中心 100km（风速≥17.2m/s 热带风暴及以上）', period='1975–2024',
         note='全国 2,978 县 100% 实测覆盖；内陆县 0 次（0.0 m/s）为真实物理零暴露，非缺失值。'),
    dict(id='seismic', title='国标抗震设防烈度与峰值加速度', dimension='灾害', column='seismic_intensity',
         source='GB 18306-2015 / GB 50011-2010(2016年版)附录A', url='https://iisee.kenken.go.jp/worldlist/11_China/11_China_Code.pdf',
         scope='正式县级政区城镇中心', period='2016现行国标',
         note='覆盖 2,840 个法定县级政区（6–9 度 / 0.05g–0.40g）；非国标开发区与跨档合并新区保持空值。'),
    dict(id='earthquakes', title='历史地震暴露 (M≥4.5)', dimension='灾害', column='eq_count_50y',
         source='USGS ComCat', url='https://earthquake.usgs.gov/fdsnws/event/1/',
         scope='县驻地 100km', period='1975–2024',
         note='基于纠偏后 2,978 县坐标全量重算 100km 内 M≥4.5 历史事件数；历史暴露不预测未来灾害。'),
    dict(id='heat', title='高温热浪、暴雨与连旱日数', dimension='灾害', column='heatwave_days',
         source='Open-Meteo ERA5 + Meteostat WMO 地面站实测', url='https://bulk.meteostat.net/v2/daily/',
         scope='县中心格点 / ≤100km 最近 WMO 地面站', period='2015–2024 / 2020–2024',
         note='连续≥3天最高温≥35℃年均热浪天数、日降水≥50mm暴雨天数及最长连旱天数；超 100km 无地面站县保持缺失。'),
    dict(id='scenic_a', title='全国 A 级旅游景区名录 (5A/4A+/全A)', dimension='景观与文化', column='scenic_a_count',
         source='各省市区文旅厅/政务公开全国 A 级旅游景区名录', url='https://zwfw.mct.gov.cn/',
         scope='省+市+区县精确归属计数', period='2023',
         note='汇总全国 31 省市区 1.48 万家 1A–5A 景区（含 5A 景区逐条留证）；未命中县保持空值避免假零。'),
    dict(id='heritage', title='国家级非物质文化遗产 (第1–5批)', dimension='景观与文化', column='heritage_count',
         source='中国非物质文化遗产网·国家级非遗代表性项目名录', url='https://www.ihchina.cn/project.html',
         scope='6位申报地区代码及省市县精确核验', period='2006–2021(第1–5批)',
         note='涵盖国务院公布全部第1–5批 3,610 项国家级非遗中明确落县项目（中直/省市统报不强派下辖区）。'),
    dict(id='traditional_villages', title='中国传统村落名录 (第1–6批)', dimension='景观与文化', column='traditional_villages',
         source='住建部/文旅部/财政部·中国传统村落名录', url='https://www.mohurd.gov.cn/',
         scope='省+市+区县精确归属计数', period='2012–2023(第1–6批)',
         note='涵盖全部第1–6批 8,170 个中国传统村落，反映古村聚落与乡土建筑遗存密度。'),
    dict(id='food', title='国家级饮食类非遗项目 (第1–5批)', dimension='美食', column='food_heritage_count',
         source='中国非物质文化遗产网·国家级非遗代表性项目名录', url='https://www.ihchina.cn/project.html',
         scope='明确匹配的县级申报地区', period='2006–2021(第1–5批)',
         note='从第1–5批传统技艺与民俗门类中筛选茶、酒、醋、酱、菜肴烹饪、传统面点小吃及茶宴食俗项目。'),
    dict(id='gi_products', title='国家地理标志保护产品', dimension='美食', column='gi_products',
         source='国家知识产权局·国家地理标志保护产品批准公告库', url='https://www.cnipa.gov.cn/',
         scope='产地省市区县及县级专名精确匹配', period='2005–2023',
         note='涵盖茶叶、果蔬、肉制品、粮油、酒类、调味品等地方标志性物产（跨县地市统报不强派单县）。'),
    dict(id='shops', title='连锁商业线索（存量参考）', dimension='商业与经济', column='chain_stores',
         source='OpenStreetMap', url='https://www.openstreetmap.org/copyright',
         scope='最近县中心归属，非行政边界', period='存量快照',
         note='OSM 漏标明显；0 表示未收录，不计入有效覆盖。'),
    dict(id='medical', title='OSM 医疗设施线索（存量参考）', dimension='医疗', column='hospitals',
         source='OpenStreetMap', url='https://www.openstreetmap.org/copyright',
         scope='最近县中心归属，非行政边界', period='存量快照',
         note='0 表示未收录；医院等级与可达性请优先参考『全国三级甲等医院可达性』。'),
    dict(id='rail', title='Wikidata 铁路线索（存量参考）', dimension='交通', column='rail_stations',
         source='Wikidata', url='https://www.wikidata.org/',
         scope='邻近县中心匹配', period='存量快照',
         note='混有非客运站且 0 表示未收录；铁路出行请优先参考『12306 客运火车站与高铁可达性』。'),
    dict(id='attractions', title='Wikidata 景点线索（存量参考）', dimension='景观与文化', column='attractions',
         source='Wikidata', url='https://www.wikidata.org/',
         scope='邻近县中心匹配', period='存量快照',
         note='0 表示未收录；景区资源请优先参考『全国 A 级旅游景区名录』。'),
]


_COL_SOURCES = tuple(s for s in CATALOG if s['column'])
assert all(s['column'].isidentifier() for s in _COL_SOURCES)
PUBLIC_SOURCE_KEYS = ('id', 'title', 'dimension', 'source', 'url', 'scope', 'period', 'note')


def county_evidence(code, conn=None):
    sql = (
        'SELECT metric, value, text_value, unit, source, source_url, '
        'period, scope, method, retrieved_at '
        'FROM observations WHERE code=? ORDER BY metric, period DESC'
    )
    if conn is not None:
        observations = [dict(r) for r in conn.execute(sql, (code,))]
    else:
        with read_connection() as c:
            observations = [dict(r) for r in c.execute(sql, (code,))]
    return {'observations': observations, 'source_notes': CATALOG}


def _compute_sources(conn) -> dict:
    select_parts = ['COUNT(*)']
    for s in _COL_SOURCES:
        col = s['column']
        select_parts.append(f'COUNT({col})')
        select_parts.append(f'COALESCE(SUM({col}=0), 0)')
    agg = conn.execute(f"SELECT {', '.join(select_parts)} FROM counties").fetchone()
    total = agg[0]
    col_stats = {
        s['id']: (agg[1 + idx * 2], agg[2 + idx * 2])
        for idx, s in enumerate(_COL_SOURCES)
    }
    items = []
    for source in CATALOG:
        if source['column']:
            available, zeros = col_stats[source['id']]
            if source['id'] in UNRECORDED_ZERO_IDS:
                available -= zeros
        else:
            pat = source['metric_prefix']
            op = 'LIKE' if '%' in pat else '='
            available = conn.execute(
                f"SELECT COUNT(DISTINCT code) FROM observations WHERE scope='县级' AND metric {op} ?",
                (pat,),
            ).fetchone()[0]
            zeros = 0
        items.append({
            **{k: source[k] for k in PUBLIC_SOURCE_KEYS},
            'available': available,
            'zeros': zeros,
            'coverage': round(available / total * 100, 1) if total else 0,
        })
    return {'total': total, 'items': items}


def build_sources(conn=None) -> dict:
    if conn is not None:
        return _compute_sources(conn)
    with read_connection() as c:
        return _compute_sources(c)
