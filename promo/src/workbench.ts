import { SHOTS, CAPTIONS, SFX, TOTAL_FRAMES, FPS } from './timeline';
import { SceneOpen } from './scenes/SceneOpen';
import { SceneHero } from './scenes/SceneHero';
import { ScenePersona } from './scenes/ScenePersona';
import { SceneMap } from './scenes/SceneMap';
import { SceneCluster } from './scenes/SceneCluster';
import { SceneDetail } from './scenes/SceneDetail';
import { SceneCard } from './scenes/SceneCard';
import { SceneOutro } from './scenes/SceneOutro';
import { Caption } from './scenes/Caption';
import { C } from './theme';
import { QijuPromo } from './QijuPromo';

// 时间表唯一事实源 = timeline.ts；此清单只 import + 补 component / label。
export const WORKBENCH = {
  name: '栖居 · 县域生活探索 promo',
  fps: FPS,
  width: 1920,
  height: 1080,
  total: TOTAL_FRAMES,
  background: C.bg,
  revision: 'v3',
  shots: [
    { id: 's1_open', label: 'S1 山野开场 · 字标', from: SHOTS.s1_open.from, duration: SHOTS.s1_open.duration, component: SceneOpen },
    { id: 's2_hero', label: 'S2 六维评分 · 单卡立传', from: SHOTS.s2_hero.from, duration: SHOTS.s2_hero.duration, component: SceneHero },
    { id: 's3_persona', label: 'S3 五大生活画像 · 发牌', from: SHOTS.s3_persona.from, duration: SHOTS.s3_persona.duration, component: ScenePersona },
    { id: 's4_map', label: 'S4 地图点阵点亮', from: SHOTS.s4_map.from, duration: SHOTS.s4_map.duration, component: SceneMap },
    { id: 's5_cluster', label: 'S5 原型聚类散点', from: SHOTS.s5_cluster.from, duration: SHOTS.s5_cluster.duration, component: SceneCluster },
    { id: 's6_detail', label: 'S6 单县详情 · 雷达', from: SHOTS.s6_detail.from, duration: SHOTS.s6_detail.duration, component: SceneDetail },
    { id: 's7_card', label: 'S7 呼吸字卡', from: SHOTS.s7_card.from, duration: SHOTS.s7_card.duration, component: SceneCard },
    { id: 's8_outro', label: 'S8 发布会合影收尾', from: SHOTS.s8_outro.from, duration: SHOTS.s8_outro.duration, component: SceneOutro },
  ],
  transitions: [],
  captions: CAPTIONS.map((c) => ({
    from: c.from,
    duration: c.duration,
    component: Caption,
    props: { text: c.text, sub: c.sub ?? '', duration: c.duration },
    schema: [
      { type: 'text', key: 'text', label: '主句', default: c.text },
      { type: 'text', key: 'sub', label: '副句', default: c.sub ?? '' },
    ],
    cardId: 'caption',
    cardName: '解说字幕',
  })),
  overlays: [],
  sfx: SFX.map((s) => ({ from: s.from, duration: s.dur ?? 90, src: `audio/sfx/${s.src}`, volume: s.volume })),
  bgm: [{ from: 0, duration: TOTAL_FRAMES, src: 'audio/bgm.mp3', volume: 0.34 }],
  order: ['transitions', 'captions', 'overlays'],
  original: QijuPromo,
};
