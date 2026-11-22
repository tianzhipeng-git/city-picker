import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut } from '../ui';

// S7：呼吸字卡 —— 暖米底，宋体大字"找一座心安的小城。"淡入落定 hold
export const SceneCard: React.FC = () => {
  const frame = useCurrentFrame();
  const t1 = seg(frame, 6, 34, easeOut);
  const line = seg(frame, 30, 60, easeSoft);
  const sub = seg(frame, 40, 64, easeSoft);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
      {/* 极淡山峦暗示 */}
      <svg width="1920" height="1080" style={{ position: 'absolute', bottom: 0, opacity: 0.5 }}>
        <path d="M0 980 Q480 830 960 950 T1920 880 L1920 1080 L0 1080 Z" fill={C.secondary} />
        <path d="M0 1040 Q520 920 1040 1030 T1920 970 L1920 1080 L0 1080 Z" fill={C.hillBack} opacity="0.4" />
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30, zIndex: 2 }}>
        <div style={{ fontFamily: C.sans, fontSize: 22, fontWeight: 600, letterSpacing: 10, color: C.primary, opacity: t1 }}>栖居 · 县域生活探索</div>
        <div style={{ fontFamily: C.serif, fontSize: 96, fontWeight: 700, color: C.ink, letterSpacing: 6, opacity: t1, transform: `translateY(${interpolate(t1, [0, 1], [30, 0])}px)` }}>
          山川之间，自有日常。
        </div>
        <div style={{ width: `${line * 420}px`, height: 2, background: C.primary, opacity: 0.4, borderRadius: 2 }} />
        <div style={{ fontFamily: C.sans, fontSize: 38, color: C.muted, letterSpacing: 3, opacity: sub }}>
          2,978 个县域 · 六维评分 · 五大生活画像
        </div>
      </div>
    </AbsoluteFill>
  );
};
