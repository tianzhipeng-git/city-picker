import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut, easeLand, mulberry32, lerp } from '../ui';

// S8：发布会合影收尾 —— 各功能代表元素四方飞入围住字标，舞台光 + 金尘，字标 hold 1s + URL
export const SceneOutro: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 200;

  // crane 运镜：合影层 rotateX 4°→0 + scale 落下，之后缓推到 f150 停住，尾部 ≥50f 完全静止呼吸（R2/B3）
  const craneT = seg(frame, 0, 40, easeSoft);
  const craneRot = lerp(4, 0, craneT);
  const craneScale = lerp(1.06, 1, craneT) + interpolate(frame, [40, 150], [0, 0.03], { extrapolateRight: 'clamp', extrapolateLeft: 'clamp' });

  // 字标登场 + hold
  const brandT = seg(frame, 42, 58, easeOut);
  const signoffHold = frame >= 58;

  // 元素飞入
  const ELEMENTS = [
    { kind: 'card', dx: -760, dy: -340, rot: -8 },
    { kind: 'map', dx: 760, dy: -360, rot: 6 },
    { kind: 'radar', dx: -820, dy: 300, rot: 10 },
    { kind: 'score', dx: 800, dy: 320, rot: -7 },
    { kind: 'persona', dx: 0, dy: -430, rot: 0 },
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* 背景：产品 hero 插画虚化暗化作景深 */}
      <AbsoluteFill style={{ opacity: 0.35 }}>
        <svg width="1920" height="1080">
          <defs>
            <linearGradient id="obg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e8eee4" />
              <stop offset="100%" stopColor={C.hillFront} />
            </linearGradient>
          </defs>
          <rect width="1920" height="1080" fill="url(#obg)" />
        </svg>
      </AbsoluteFill>

      {/* 开场光带扫过 */}
      <BandLight frame={frame} />

      <AbsoluteFill style={{ perspective: 1400, justifyContent: 'center', alignItems: 'center', transform: `rotateX(${craneRot}deg) scale(${craneScale})`, transformOrigin: '50% 55%' }}>
        {/* 飞入元素 */}
        {ELEMENTS.map((el, i) => {
          const cue = 6 + i * 4;
          const t = seg(frame, cue, cue + 16, easeLand);
          const x = interpolate(t, [0, 1], [el.dx, 0]);
          const y = interpolate(t, [0, 1], [el.dy, 0]);
          const rot = interpolate(t, [0, 1], [el.rot * 2.4, 0]);
          const sc = interpolate(t, [0, 1], [1.14, 1]);
          // 退后排：字标登场时弱化
          const backT = seg(frame, 42, 52, easeSoft);
          const dimEl = 1 - 0.14 * backT;
          const satE = 1 - 0.08 * backT;
          // 落点位置（围绕字标的环形摆放）
          const pos = POSITIONS[i];
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: pos.w,
                height: pos.h,
                transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${sc})`,
                opacity: frame >= cue ? dimEl : 0,
                filter: `saturate(${satE})`,
              }}
            >
              <MiniElement kind={el.kind} />
            </div>
          );
        })}

        {/* 字标 + URL */}
        <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', opacity: brandT, transform: `translateY(${interpolate(brandT, [0, 1], [26, 0])}px) scale(${interpolate(brandT, [0, 1], [0.92, 1])})` }}>
          <StageGlow frame={frame} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, zIndex: 2 }}>
            <svg width="84" height="84" viewBox="0 0 52 52" fill="none">
              <circle cx="26" cy="26" r="23" stroke={C.primary} strokeWidth="2.4" />
              <path d="M9 30c6-9 16-9 22 0s12 6 12 6" stroke={C.primary} strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="26" cy="18" r="3.2" fill={C.primary} />
            </svg>
            <span style={{ fontFamily: C.serif, fontSize: 128, fontWeight: 700, color: C.primary, letterSpacing: 22 }}>栖居</span>
          </div>
          <div style={{ fontFamily: C.sans, fontSize: 30, color: C.ink, letterSpacing: 4, marginTop: 18, opacity: signoffHold ? 1 : seg(frame, 60, 80), zIndex: 2 }}>换一种节奏，找一座心安的小城</div>
          <div style={{ fontFamily: C.sans, fontSize: 26, color: C.primary, letterSpacing: 2, marginTop: 14, opacity: seg(frame, 70, 92), zIndex: 2, padding: '8px 22px', border: `1.5px solid ${C.primary}`, borderRadius: 30, background: 'rgba(255,255,255,0.5)' }}>city-picker.anyfile.top</div>
        </div>
      </AbsoluteFill>

      {/* 金尘 */}
      <GoldDust frame={frame} dur={dur} />
    </AbsoluteFill>
  );
};

// 围绕字标的五个元素落点（1920×1080 中心区，紧凑环抱字标）
const POSITIONS = [
  { x: 210, y: 210, w: 340, h: 340 },   // 卡（左上）
  { x: 1370, y: 200, w: 330, h: 330 },  // 地图（右上）
  { x: 200, y: 640, w: 320, h: 320 },   // 雷达（左下）
  { x: 1380, y: 630, w: 320, h: 320 },  // 分数（右下）
  { x: 800, y: 96, w: 320, h: 150 },    // 画像 chip（正上）
];

const MiniElement: React.FC<{ kind: string }> = ({ kind }) => {
  const card: React.CSSProperties = { width: '100%', height: '100%', background: C.white, borderRadius: 20, border: `1px solid ${C.border}`, boxShadow: '0 16px 40px rgba(48,72,48,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' };
  if (kind === 'card') {
    return (
      <div style={{ ...card, flexDirection: 'column', alignItems: 'flex-start', padding: 24, gap: 10 }}>
        <div style={{ fontFamily: C.serif, fontSize: 30, fontWeight: 700, color: C.ink }}>兴义市</div>
        <div style={{ fontFamily: C.sans, fontSize: 15, color: C.muted }}>贵州省 · 县级市</div>
        <div style={{ fontFamily: C.sans, fontSize: 52, fontWeight: 700, color: C.primary }}>89.3</div>
        <div style={{ width: '100%', height: 8, borderRadius: 4, background: C.scoreHigh }} />
      </div>
    );
  }
  if (kind === 'map') {
    return (
      <div style={card}>
        <svg width="230" height="230" viewBox="0 0 100 100">
          {Array.from({ length: 60 }).map((_, i) => {
            const rnd = mulberry32(i + 1); const x = 10 + rnd() * 80; const y = 20 + rnd() * 70;
            const col = rnd() > 0.5 ? C.scoreHigh : C.scoreLow;
            return <circle key={i} cx={x} cy={y} r={1.8} fill={col} opacity={0.7} />;
          })}
        </svg>
      </div>
    );
  }
  if (kind === 'radar') {
    return (
      <div style={card}>
        <svg width="220" height="220" viewBox="0 0 100 100">
          <polygon points="50,12 84,30 84,68 50,88 16,68 16,30" fill="none" stroke={C.border} strokeWidth="1" />
          <polygon points="50,22 74,36 78,64 50,78 20,60 22,36" fill="rgba(91,157,78,0.18)" stroke={C.primary} strokeWidth="2" />
        </svg>
      </div>
    );
  }
  if (kind === 'score') {
    return (
      <div style={{ ...card, flexDirection: 'column', gap: 6 }}>
        <div style={{ fontFamily: C.sans, fontSize: 20, color: C.muted }}>偏好匹配</div>
        <div style={{ fontFamily: C.sans, fontSize: 68, fontWeight: 700, color: C.primary }}>95.2</div>
        <div style={{ fontFamily: C.sans, fontSize: 16, color: C.muted }}>医疗安全感</div>
      </div>
    );
  }
  // persona chip
  return (
    <div style={{ ...card, gap: 14, padding: '0 26px' }}>
      <span style={{ fontFamily: C.serif, fontSize: 30, fontWeight: 700, color: C.primary }}>常年康养定居</span>
      <span style={{ fontFamily: C.sans, fontSize: 24, color: C.muted }}>低成本躺平 · 避寒避暑</span>
    </div>
  );
};

const BandLight: React.FC<{ frame: number }> = ({ frame }) => {
  const t = seg(frame, 2, 16, easeOut);
  const op = Math.sin(t * Math.PI) * 0.12;
  return (
    <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${-20 + t * 130}%`, width: 600, background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.9), transparent)', opacity: op, pointerEvents: 'none' }} />
  );
};

const StageGlow: React.FC<{ frame: number }> = ({ frame }) => {
  const t = seg(frame, 42, 58, easeSoft);
  const op = interpolate(t, [0, 0.5, 1], [0, 0.7, 0.4], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ position: 'absolute', top: -160, left: -360, width: 1200, height: 820, background: 'radial-gradient(ellipse at 50% 42%, rgba(247,237,201,0.9) 0%, rgba(247,237,201,0.35) 42%, rgba(247,237,201,0) 74%)', opacity: op, pointerEvents: 'none', zIndex: 1 }} />;
};

const GoldDust: React.FC<{ frame: number; dur: number }> = ({ frame, dur }) => {
  const rnd = mulberry32(4242);
  const parts = Array.from({ length: 24 }).map(() => ({ x: rnd() * 1920, y: rnd() * 1080, r: 2 + rnd() * 2.2, sp: 0.4 + rnd() * 1.2, ph: rnd() * Math.PI * 2, op: 0.35 + rnd() * 0.35 }));
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {parts.map((p, i) => {
        const y = (p.y - frame * p.sp * 0.6 + 1080) % 1080;
        const tw = 0.6 + 0.4 * Math.sin(frame * 0.12 + p.ph);
        const appear = seg(frame, 20 + i, 40 + i, easeOut);
        return <circle key={i} cx={p.x} cy={y} r={p.r} fill={C.sun} opacity={p.op * tw * appear} style={{ filter: 'blur(0.5px)' }} />;
      })}
    </AbsoluteFill>
  );
};
