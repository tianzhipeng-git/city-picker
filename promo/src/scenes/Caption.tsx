import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { easeSoft } from '../ui';

// 底部字幕：主句 ≥60px（≥5.2% 帧高），副句 34px；带柔光衬底压过浅色背景（Q11）
export const Caption: React.FC<{ text: string; sub?: string; duration: number }> = ({ text, sub, duration }) => {
  const frame = useCurrentFrame();
  const inT = interpolate(frame, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: easeSoft });
  const outT = interpolate(frame, [duration - 14, duration], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const op = Math.min(inT, outT);
  const rise = interpolate(inT, [0, 1], [22, 0]);
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 64, pointerEvents: 'none' }}>
      <div
        style={{
          opacity: op,
          transform: `translateY(${rise}px)`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          padding: '20px 46px',
          borderRadius: 22,
          background: 'linear-gradient(180deg, rgba(247,248,244,0.0) 0%, rgba(247,248,244,0.82) 40%, rgba(247,248,244,0.92) 100%)',
          backdropFilter: 'blur(2px)',
        }}
      >
        <div style={{ fontFamily: C.serif, fontSize: 60, fontWeight: 600, color: C.ink, letterSpacing: 1.5, lineHeight: 1.25, textShadow: '0 2px 18px rgba(255,255,255,0.8)' }}>
          {text}
        </div>
        {sub ? (
          <div style={{ fontFamily: C.sans, fontSize: 38, fontWeight: 500, color: C.muted, letterSpacing: 1.5 }}>{sub}</div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
