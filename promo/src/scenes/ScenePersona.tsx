import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeLand, easeRise, mulberry32 } from '../ui';

// S3：五大生活画像发牌飞入 —— 五张画像卡按阅读序硬加速甩入，落地压实，收尾 hold
const PERSONAS = [
  { label: '常年康养定居', note: '四季体感 · 三甲医疗 · 低风险均衡', w: [28, 22, 14, 14, 10, 12] },
  { label: '低成本躺平', note: '房价亲民 · 高铁便利 · 低生活门槛', w: [22, 10, 18, 32, 10, 8] },
  { label: '冬季南飞避寒', note: '暖冬干爽 · 呼吸洁净 · 旅居配套', w: [45, 15, 15, 10, 10, 5] },
  { label: '夏季清凉避暑', note: '盛夏清凉 · 生态氧吧 · 安全', w: [45, 12, 13, 10, 12, 8] },
  { label: '山水古村旅居', note: '景区古村 · 非遗饮食 · 好气候', w: [25, 8, 12, 12, 33, 10] },
];
const DIM_LABELS = ['气候', '医疗', '交通', '成本', '风物', '安全'];

// 发牌 cue：硬加速
const cueAt = (k: number) => 30 + 6 * k - 0.11 * k * (k - 1);
const DEAL = 12;

export const ScenePersona: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 150;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* 背景：极淡的山峦渐变，呼应产品 */}
      <AbsoluteFill style={{ opacity: 0.5 }}>
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, #eef3ea 0%, ${C.bg} 55%)` }} />
      </AbsoluteFill>

      {/* 标题 */}
      <div style={{ position: 'absolute', top: 120, left: 0, right: 0, textAlign: 'center' }}>
        <div style={{ fontFamily: C.sans, fontSize: 20, fontWeight: 600, letterSpacing: 8, color: C.primary, opacity: seg(frame, 0, 16) }}>START WITH WHAT MATTERS</div>
        <div style={{ fontFamily: C.serif, fontSize: 62, fontWeight: 700, color: C.ink, letterSpacing: 3, marginTop: 14, opacity: seg(frame, 4, 22), transform: `translateY(${interpolate(seg(frame, 4, 22), [0, 1], [20, 0])}px)` }}>你向往怎样的生活？</div>
      </div>

      {/* 五张画像卡：一行铺开 */}
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingTop: 40 }}>
        <div style={{ display: 'flex', gap: 26, perspective: 1600 }}>
          {PERSONAS.map((p, k) => {
            const cue = cueAt(k);
            const fly = seg(frame, cue, cue + DEAL, easeRise);
            const settle = seg(frame, cue + DEAL, cue + DEAL + 5, easeLand);
            const landed = frame >= cue + DEAL;
            const press = landed ? 1 + (settle - 1) * (1 - settle) * 0 + (1 - seg(frame, cue + DEAL + 4, cue + DEAL + 7)) * 0.004 : 1;
            // 起点：从右上牌堆飞出
            const startX = 760 + k * 12;
            const startY = -420;
            const startRot = -18 + k * 4;
            const x = interpolate(fly, [0, 1], [startX, 0]);
            const y = interpolate(fly, [0, 1], [startY, 0]);
            const rot = interpolate(settle, [0, 1], [startRot, 0]);
            const scale = interpolate(fly, [0, 1], [1.1, 1]) * (landed ? 1 + (1 - seg(frame, cue + DEAL + 4, cue + DEAL + 8)) * 0.01 : 1);
            return (
              <div
                key={k}
                style={{
                  width: 300,
                  height: 360,
                  borderRadius: 20,
                  background: C.white,
                  border: `1px solid ${C.border}`,
                  boxShadow: '0 18px 44px rgba(48,72,48,0.10)',
                  padding: '26px 26px',
                  display: 'flex',
                  flexDirection: 'column',
                  opacity: frame >= cue ? 1 : 0,
                  transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`,
                  transformOrigin: '50% 50%',
                }}
              >
                <div style={{ fontFamily: C.serif, fontSize: 32, fontWeight: 700, color: C.primary, letterSpacing: 1, lineHeight: 1.3 }}>{p.label}</div>
                <div style={{ fontFamily: C.sans, fontSize: 15, color: C.muted, lineHeight: 1.5, marginTop: 12, minHeight: 88 }}>{p.note}</div>
                {/* 六维权重条 */}
                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {p.w.map((wpct, i) => {
                    const barT = seg(frame, cue + DEAL + 4 + i * 2, cue + DEAL + 14 + i * 2, easeSoft);
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontFamily: C.sans, fontSize: 12, color: C.muted, width: 30 }}>{DIM_LABELS[i]}</span>
                        <div style={{ flex: 1, height: 7, borderRadius: 4, background: C.secondary, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${wpct * barT * 2.1}%`, maxWidth: '100%', borderRadius: 4, background: i === 0 ? C.scoreHigh : C.hillMid }} />
                        </div>
                        <span style={{ fontFamily: C.sans, fontSize: 12, color: C.ink, width: 30, textAlign: 'right' }}>{wpct}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
