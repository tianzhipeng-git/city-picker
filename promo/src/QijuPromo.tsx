import { AbsoluteFill, Sequence, Audio, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { SHOTS, CAPTIONS, SFX, FPS } from './timeline';
import { C } from './theme';
import { SceneOpen } from './scenes/SceneOpen';
import { SceneHero } from './scenes/SceneHero';
import { ScenePersona } from './scenes/ScenePersona';
import { SceneMap } from './scenes/SceneMap';
import { SceneCluster } from './scenes/SceneCluster';
import { SceneDetail } from './scenes/SceneDetail';
import { SceneCard } from './scenes/SceneCard';
import { SceneOutro } from './scenes/SceneOutro';
import { Caption } from './scenes/Caption';

export const QijuPromo: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      {/* S1 山野插画开场 + 品牌字标 */}
      <Sequence from={SHOTS.s1_open.from} durationInFrames={SHOTS.s1_open.duration}>
        <SceneOpen />
      </Sequence>
      {/* S2 六维评分单卡立传 */}
      <Sequence from={SHOTS.s2_hero.from} durationInFrames={SHOTS.s2_hero.duration}>
        <SceneHero />
      </Sequence>
      {/* S3 五大生活画像发牌 */}
      <Sequence from={SHOTS.s3_persona.from} durationInFrames={SHOTS.s3_persona.duration}>
        <ScenePersona />
      </Sequence>
      {/* S4 地图点阵点亮 */}
      <Sequence from={SHOTS.s4_map.from} durationInFrames={SHOTS.s4_map.duration}>
        <SceneMap />
      </Sequence>
      {/* S5 原型聚类散点 */}
      <Sequence from={SHOTS.s5_cluster.from} durationInFrames={SHOTS.s5_cluster.duration}>
        <SceneCluster />
      </Sequence>
      {/* S6 单县详情雷达 */}
      <Sequence from={SHOTS.s6_detail.from} durationInFrames={SHOTS.s6_detail.duration}>
        <SceneDetail />
      </Sequence>
      {/* S7 呼吸字卡 */}
      <Sequence from={SHOTS.s7_card.from} durationInFrames={SHOTS.s7_card.duration}>
        <SceneCard />
      </Sequence>
      {/* S8 发布会合影收尾 */}
      <Sequence from={SHOTS.s8_outro.from} durationInFrames={SHOTS.s8_outro.duration}>
        <SceneOutro />
      </Sequence>

      {/* 字幕层 */}
      {CAPTIONS.map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={c.duration}>
          <Caption text={c.text} sub={c.sub} duration={c.duration} />
        </Sequence>
      ))}

      {/* 场景共享品牌底色，镜头间为同色硬切；各镜自带淡入柔化入口 */}
      {/* BGM（阶段6铺入） */}
      {bgm && <BgmLayer />}

      {/* SFX */}
      {SFX.map((s, i) => (
        <Sequence key={`sfx${i}`} from={s.from} durationInFrames={s.dur ?? 90}>
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

const BgmLayer: React.FC = () => {
  const frame = useCurrentFrame();
  const vol = interpolate(frame, [0, 45, SHOTS.s8_outro.from + SHOTS.s8_outro.duration - 60, SHOTS.s8_outro.from + SHOTS.s8_outro.duration], [0, 0.34, 0.34, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <Audio src={staticFile('audio/bgm.mp3')} volume={vol} />;
};


