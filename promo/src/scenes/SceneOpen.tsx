import { AbsoluteFill, useCurrentFrame, interpolate, Img, staticFile } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut } from '../ui';

// S1：山野插画开场（产品原生 hero 山峦/落日渐变）由暗到亮，宋体大字浮起，字标落定 hold 1s
export const SceneOpen: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 150;

  // 插画由暗到亮（推闸）
  const bright = interpolate(frame, [0, 22, 34], [0.15, 0.72, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // 视差缓推
  const push = interpolate(frame, [0, dur], [1.0, 1.09], { extrapolateRight: 'clamp', easing: easeOut });
  // 大字逐行浮起
  const l1 = seg(frame, 26, 52, easeOut);
  const l2 = seg(frame, 44, 72, easeOut);
  // 字标落定
  const brand = seg(frame, 84, 104, easeOut);
  const brandHold = frame >= 104; // hold ≥ 1s (30f) 从 104→134

  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: C.bg }}>
      {/* 山野插画（产品 hero 同源配色） */}
      <AbsoluteFill style={{ opacity: bright, transform: `scale(${push})`, transformOrigin: '55% 60%' }}>
        <svg width="1920" height="1080" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.hillSkyTop} />
              <stop offset="62%" stopColor={C.hillSkyBottom} />
              <stop offset="100%" stopColor={C.lake} />
            </linearGradient>
            <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fdf6da" stopOpacity="0.95" />
              <stop offset="55%" stopColor={C.sun} stopOpacity="0.55" />
              <stop offset="100%" stopColor={C.sun} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="1920" height="1080" fill="url(#sky)" />
          {/* 落日 */}
          <circle cx="1330" cy="300" r="230" fill="url(#sunGlow)" />
          <circle cx="1330" cy="300" r="96" fill={C.sun} opacity="0.92" />
          {/* 远山 */}
          <path d="M0 720 Q380 560 760 700 T1500 660 Q1750 620 1920 700 L1920 1080 L0 1080 Z" fill={C.hillBack} opacity="0.75" />
          {/* 中山 */}
          <path d="M-120 860 Q360 560 900 780 Q1380 950 2040 720 L2040 1080 L-120 1080 Z" fill={C.hillMid} opacity="0.95" />
          {/* 近山（深） */}
          <path d="M-120 1080 L-120 980 Q420 760 980 980 Q1500 1170 2040 900 L2040 1080 Z" fill={C.hillFront} />
          {/* 近山暗部叠层（增层次） */}
          <path d="M-120 1080 L-120 1030 Q460 850 1040 1030 Q1560 1200 2040 980 L2040 1080 Z" fill={C.primaryDeep} opacity="0.55" />
          {/* 水面线 */}
          <g opacity="0.35">
            {Array.from({ length: 9 }).map((_, i) => (
              <rect key={i} x="120" y={1000 + i * 9} width={1680 - i * 60} height="2" fill="#e2ece2" opacity={0.6 - i * 0.05} rx="1" />
            ))}
          </g>
        </svg>
      </AbsoluteFill>

      {/* 文案区 */}
      <AbsoluteFill style={{ paddingLeft: 150, justifyContent: 'center' }}>
        <div style={{ opacity: l1, transform: `translateY(${interpolate(l1, [0, 1], [40, 0])}px)` }}>
          <div style={{ fontFamily: C.sans, fontSize: 22, fontWeight: 600, letterSpacing: 8, color: C.primary, marginBottom: 26, opacity: 0.85 }}>
            A PLACE TO CALL YOUR OWN · 养老与躺平小城选择器
          </div>
          <div style={{ fontFamily: C.serif, fontSize: 108, fontWeight: 700, color: C.ink, letterSpacing: 6, lineHeight: 1.32, textShadow: '0 4px 40px rgba(247,248,244,0.6)' }}>
            换一种节奏，
          </div>
        </div>
        <div style={{ opacity: l2, transform: `translateY(${interpolate(l2, [0, 1], [40, 0])}px)`, marginTop: 8 }}>
          <div style={{ fontFamily: C.serif, fontSize: 108, fontWeight: 700, color: C.primary, letterSpacing: 6, lineHeight: 1.32, textShadow: '0 4px 40px rgba(247,248,244,0.6)' }}>
            找一座心安的小城。
          </div>
        </div>
      </AbsoluteFill>

      {/* 品牌字标（右下）落定 hold */}
      <div
        style={{
          position: 'absolute',
          right: 150,
          bottom: 120,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          opacity: brand,
          transform: `translateY(${interpolate(brand, [0, 1], [16, 0])}px) scale(${interpolate(brand, [0, 1], [0.94, 1])})`,
        }}
      >
        <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
          <circle cx="26" cy="26" r="23" stroke={C.primary} strokeWidth="2.4" />
          <path d="M9 30c6-9 16-9 22 0s12 6 12 6" stroke={C.primary} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="26" cy="18" r="3.2" fill={C.primary} />
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontFamily: C.serif, fontSize: 46, fontWeight: 700, color: C.primary, letterSpacing: 10 }}>栖居</span>
          <span style={{ fontFamily: C.sans, fontSize: 15, color: C.muted, letterSpacing: 3, marginTop: 2 }}>县域生活探索</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
