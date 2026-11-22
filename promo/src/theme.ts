// 栖居 · 品牌视觉 tokens（直接来自产品 index.css 的设计系统）
export const C = {
  bg: '#f7f8f4',
  ink: '#243c36',
  primary: '#24644f',
  primaryDeep: '#1b4a3a',
  secondary: '#e8eee6',
  muted: '#6f7d74',
  border: '#e0e6dd',
  sun: '#f7edc9',
  // 山峦插画渐变（产品 hero 同源）
  hillBack: '#afc3af',
  hillMid: '#769b83',
  hillFront: '#477762',
  hillSkyTop: '#e5ecdf',
  hillSkyBottom: '#d6e3d3',
  lake: '#a9c7b9',
  // 评分绿阶（产品分数条）
  scoreHigh: '#5b9d4e',
  scoreMid: '#8fb84c',
  scoreLow: '#d99a3f',
  scoreBad: '#c96a4a',
  white: '#ffffff',
  serif: '"Songti SC", "Noto Serif SC", "STSong", serif',
  sans: '"Geist Variable", "PingFang SC", "Microsoft YaHei", sans-serif',
};

// 六维评分色（雷达/分数条）
export const DIMS = [
  { key: 'climate', label: '气候体感', color: '#5b9d4e' },
  { key: 'medical', label: '医疗安全感', color: '#3f8f9c' },
  { key: 'transport', label: '交通连接度', color: '#7b8fc0' },
  { key: 'cost', label: '居住性价比', color: '#d99a3f' },
  { key: 'vitality', label: '生活风物', color: '#9e7cb0' },
  { key: 'safety', label: '灾害低暴露', color: '#769b83' },
];
