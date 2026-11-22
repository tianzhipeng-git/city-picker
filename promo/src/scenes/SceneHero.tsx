import { AbsoluteFill, useCurrentFrame, interpolate, Img, staticFile } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeRise, easeLand, easeOut, clamp01 } from '../ui';

// S2：六维评分单卡立传 —— 真实页面截图压暗，聚光灯锁定首卡，卡片弹起悬浮，六维分数条逐条点亮，贴回原位
// 采用真实截图（Q1）：整页 rank-full 压暗做舞台，city-card 切片做主角
const CARD = staticFile('textures/live/city-card.png');

export const SceneHero: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 180;

  // 舞台：整页截图，缓慢推近 + 压暗
  const stageZoom = interpolate(frame, [0, dur], [1.02, 1.12], { extrapolateRight: 'clamp', easing: easeOut });
  const dim = interpolate(frame, [0, 20, 90, dur], [0.16, 0.16, 0.42, 0.5], { extrapolateRight: 'clamp' });

  // 聚光灯锁定卡心（游走 3 站后锁定）
  const lockX = interpolate(frame, [0, 26, 44, 62], [1300, 900, 1050, 900], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeSoft });
  const lockY = interpolate(frame, [0, 26, 44, 62], [300, 620, 420, 560], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeSoft });
  const poolR = interpolate(frame, [0, 62], [560, 440], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const poolIn = interpolate(frame, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // 卡片弹起悬浮（rise→hover→reseat）
  const lift = seg(frame, 70, 100, easeLand); // 0→1 rise
  const hover = frame > 100 ? Math.sin((frame - 100) / 40 * Math.PI * 2) * 4 : 0;
  const reseat = seg(frame, 150, 170, easeSoft); // 0→1 归位
  const cardY = interpolate(lift, [0, 1], [0, -46]) + hover + interpolate(reseat, [0, 1], [0, 46]);
  const cardScale = interpolate(lift, [0, 1], [1, 1.12]) + interpolate(reseat, [0, 1], [0, -0.12]);
  const cardRotY = interpolate(lift, [0, 1], [0, -7]) + interpolate(reseat, [0, 1], [0, 7]);
  const cardShadow = interpolate(lift, [0, 1], [0, 1]);

  // 轮廓光扫一圈
  const sweep = interpolate(frame, [104, 138], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: '#151a16', overflow: 'hidden' }}>
      {/* 舞台整页截图 */}
      <AbsoluteFill style={{ transform: `scale(${stageZoom})`, transformOrigin: '42% 38%', filter: 'grayscale(0.1)' }}>
        <Img src={staticFile('textures/live/rank-full.png')} style={{ position: 'absolute', width: 1920, height: 3853 }} />
        <AbsoluteFill style={{ backgroundColor: `rgba(18,24,20,${dim})` }} />
      </AbsoluteFill>

      {/* 聚光灯（圆光池，暖白） */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle ${poolR}px at ${lockX}px ${lockY}px, rgba(255,250,236,${0.0}) 0%, rgba(255,250,236,${0.0}) 34%, rgba(18,24,20,${0.55 * poolIn}) 78%, rgba(18,24,20,${0.72 * poolIn}) 100%)`,
        }}
      />

      {/* 主角卡（真实切片），偏右，左侧留注记 */}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ position: 'relative', transform: `translateX(210px) translateY(${cardY}px) scale(${cardScale}) perspective(1400px) rotateY(${cardRotY}deg)`, filter: `drop-shadow(0 ${24 * cardShadow}px ${60 * cardShadow}px rgba(10,20,14,${0.4 * cardShadow}))` }}>
          <Img src={CARD} style={{ width: 500, height: 'auto', display: 'block', borderRadius: 22 }} />
          {/* 轮廓光（扫一圈） */}
          <div style={{ position: 'absolute', inset: -2, borderRadius: 24, pointerEvents: 'none', background: `conic-gradient(from ${-90 + sweep * 360}deg, rgba(247,237,201,0) 0deg, rgba(247,237,201,0) 300deg, rgba(247,237,201,${0.5 * Math.sin(sweep * Math.PI)}) 340deg, rgba(255,255,255,0) 360deg)`, mixBlendMode: 'screen', opacity: sweep > 0 && sweep < 1 ? 1 : 0 }} />
        </div>
      </AbsoluteFill>

      {/* 左侧 3D 注记：大衬线字 + 马克笔 highlight */}
      <Note3D frame={frame} />
    </AbsoluteFill>
  );
};

const Note3D: React.FC<{ frame: number }> = ({ frame }) => {
  const t = seg(frame, 78, 112, easeOut);
  const mark = seg(frame, 96, 120, easeSoft);
  if (t <= 0) return null;
  return (
    <div style={{ position: 'absolute', left: 150, top: 330, opacity: t, transform: `translateY(${interpolate(t, [0, 1], [30, 0])}px)` }}>
      {/* 暗色衬底压住邻卡文字（C3） */}
      <div style={{ position: 'absolute', left: -70, top: -40, width: 620, height: 300, background: 'radial-gradient(ellipse at 40% 50%, rgba(12,16,13,0.72) 0%, rgba(12,16,13,0.4) 55%, rgba(12,16,13,0) 100%)', filter: 'blur(6px)' }} />
      <div style={{ fontFamily: C.serif, fontSize: 78, fontWeight: 700, color: '#f4f7f0', lineHeight: 1.42, letterSpacing: 2, textShadow: '0 6px 40px rgba(0,0,0,0.5)' }}>
        一张卡片，
      </div>
      <div style={{ fontFamily: C.serif, fontSize: 78, fontWeight: 700, color: '#f4f7f0', lineHeight: 1.42, letterSpacing: 2, position: 'relative', textShadow: '0 6px 40px rgba(0,0,0,0.5)' }}>
        <span style={{ position: 'relative', zIndex: 1 }}>六维评分</span>
        <span style={{ position: 'absolute', left: -8, bottom: 6, height: 34, width: `${mark * 92}%`, background: 'linear-gradient(90deg, rgba(247,237,201,0.9), rgba(247,237,201,0.55))', borderRadius: 4, zIndex: 0, transformOrigin: 'left' }} />
      </div>
    </div>
  );
};
