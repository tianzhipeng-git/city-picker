// 时间线唯一事实源：所有镜头边界、字幕、SFX 都从这里派生。
export const FPS = 30;

// 分镜（约 43.3s @30fps = 1300f）。能量：低开→单主角质感峰→功能爬升交替→数据深度→发布会收尾。
export const SHOTS = {
  s1_open:   { from: 0,    duration: 150 }, //  0.0–5.0s  山野插画开场 + 品牌字标
  s2_hero:   { from: 150,  duration: 180 }, //  5.0–11.0s 六维评分单卡立传（spotlight）
  s3_persona:{ from: 330,  duration: 150 }, // 11.0–16.0s 五大生活画像发牌
  s4_map:    { from: 480,  duration: 180 }, // 16.0–22.0s 地图点阵点亮成版图
  s5_cluster:{ from: 660,  duration: 170 }, // 22.0–27.7s 原型聚类散点铺开
  s6_detail: { from: 830,  duration: 180 }, // 27.7–33.7s 单县详情雷达
  s7_card:   { from: 1010, duration: 90 },  // 33.7–36.7s 呼吸字卡
  s8_outro:  { from: 1100, duration: 200 }, // 36.7–43.3s 发布会合影收尾
} as const;

export const TOTAL_FRAMES = SHOTS.s8_outro.from + SHOTS.s8_outro.duration; // 1300

// 字幕表（简体，有效字高 ≥56px 在场景内实现）
export const CAPTIONS: { from: number; duration: number; text: string; sub?: string }[] = [
  // S1 开场大字即主张，不叠字幕（C1：品牌开场保持干净）
  { from: SHOTS.s2_hero.from + 30, duration: SHOTS.s2_hero.duration - 50, text: '六维评分，看清每一座城的底色', sub: '气候 · 医疗 · 交通 · 成本 · 风物 · 安全' },
  { from: SHOTS.s3_persona.from + 20, duration: SHOTS.s3_persona.duration - 40, text: '康养、躺平、避寒、避暑、旅居', sub: '五种生活方式，任你选择' },
  { from: SHOTS.s4_map.from + 20, duration: SHOTS.s4_map.duration - 40, text: '2,978 座县城，点亮成一幅版图' },
  { from: SHOTS.s5_cluster.from + 20, duration: SHOTS.s5_cluster.duration - 40, text: '七个生活原型，读懂县域的分布' },
  { from: SHOTS.s6_detail.from + 20, duration: SHOTS.s6_detail.duration - 40, text: '点开一座城：气候、医疗、成本，一屏尽览' },
  // s7 字卡为纯文字承载，字幕在场景内
];

// 输出音轨偏移（Remotion 4.x + AAC 48kHz mp4，AAC priming ≈1.28f@30fps），渲后回测校准
export const OUTPUT_AUDIO_OFFSET_F = 1.28;
// 各音源峰值滞后（帧@30fps，来自 audio-manifest analysis energy_peak_seconds）
export const PEAK_F: Record<string, number> = {
  'fs-449645.mp3': 3.75,
  'fs-507466.mp3': 8.85,
  'fs-877976.mp3': 3.75,
  'fs-879272.mp3': 0.45,
  'fs-511863.mp3': 12.75,
  'fs-844398.mp3': 19.95,
  'fs-878248.mp3': 1.05,
};
// 目标峰值帧 - 音源峰值滞后 - 输出偏移（sound-design §4.6）
export const sfxFrom = (targetPeakF: number, src: string) =>
  Math.max(0, Math.round(targetPeakF - (PEAK_F[src] ?? 0) - OUTPUT_AUDIO_OFFSET_F));

// SFX 钉帧表：from = 目标峰值帧经补偿，逐条注释动作。画面独有动作才配音（S1 片种=产品发布会）。
// 音量：fs-844398(哨音) 与轻音素材需 >1 增益验峰；大 slam 全片只 1 处（S8 字标落地）。
const S = SHOTS;
export const SFX: { from: number; src: string; volume: number; dur?: number }[] = [
  // S1 → S2：山野开场交棒产品（柔和过渡）
  { from: sfxFrom(S.s2_hero.from - 2, 'fs-449645.mp3'), src: 'fs-449645.mp3', volume: 0.5 },
  // S2 卡弹起悬浮：轻 whoosh
  { from: sfxFrom(S.s2_hero.from + 72, 'fs-507466.mp3'), src: 'fs-507466.mp3', volume: 0.42 },
  // S2 轮廓光扫过：sparkle（弱，主角光效单点，Q4）
  { from: sfxFrom(S.s2_hero.from + 106, 'fs-844398.mp3'), src: 'fs-844398.mp3', volume: 1.6, dur: 46 },
  // S2 卡归位：轻 impact 落定
  { from: sfxFrom(S.s2_hero.from + 150, 'fs-879272.mp3'), src: 'fs-879272.mp3', volume: 0.34 },
  // S3 画像发牌：连发 swoosh（双样本交替防机枪感，间隔贴发牌加速）
  { from: sfxFrom(S.s3_persona.from + 30, 'fs-877976.mp3'), src: 'fs-877976.mp3', volume: 0.36 },
  { from: sfxFrom(S.s3_persona.from + 36, 'fs-507466.mp3'), src: 'fs-507466.mp3', volume: 0.3 },
  { from: sfxFrom(S.s3_persona.from + 41, 'fs-877976.mp3'), src: 'fs-877976.mp3', volume: 0.26 },
  { from: sfxFrom(S.s3_persona.from + 45, 'fs-507466.mp3'), src: 'fs-507466.mp3', volume: 0.22 },
  { from: sfxFrom(S.s3_persona.from + 48, 'fs-877976.mp3'), src: 'fs-877976.mp3', volume: 0.18 },
  // S4 地图点亮：微 swish 起势（点阵铺满无逐点音）
  { from: sfxFrom(S.s4_map.from + 20, 'fs-878248.mp3'), src: 'fs-878248.mp3', volume: 0.5 },
  // S5 聚类铺开：微 swish 起势
  { from: sfxFrom(S.s5_cluster.from + 14, 'fs-878248.mp3'), src: 'fs-878248.mp3', volume: 0.5 },
  // S6 抽屉推入：swoosh；雷达画出：sparkle
  { from: sfxFrom(S.s6_detail.from + 6, 'fs-507466.mp3'), src: 'fs-507466.mp3', volume: 0.46 },
  { from: sfxFrom(S.s6_detail.from + 50, 'fs-844398.mp3'), src: 'fs-844398.mp3', volume: 1.3, dur: 60 },
  // S8 收尾三拍：riser 铺进 → 字标 impact（全片唯一大 slam）→ sparkle 点 URL
  { from: sfxFrom(S.s8_outro.from + 4, 'fs-511863.mp3'), src: 'fs-511863.mp3', volume: 0.55, dur: 50 },
  { from: sfxFrom(S.s8_outro.from + 56, 'fs-879272.mp3'), src: 'fs-879272.mp3', volume: 0.7, dur: 30 },
  { from: sfxFrom(S.s8_outro.from + 70, 'fs-844398.mp3'), src: 'fs-844398.mp3', volume: 1.2, dur: 60 },
];

