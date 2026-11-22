import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut, mulberry32 } from '../ui';
import data from '../data/clusters-pca.json';

// S5：七个生活原型 —— 真实 PCA 坐标散点从中心铺开成 7 个簇
type Pt = { x: number; y: number; c: number };
type Cl = { id: number; name: string; color: string; count: number };
const POINTS = data.points as Pt[];
const CLUSTERS = data.clusters as Cl[];
const XR = data.xrange, YR = data.yrange;

const PLOT_W = 1180, PLOT_H = 560, OFF_X = 260, OFF_Y = 250;
// 簇颜色：用产品原生簇色（来自 clusters.json）
const CL_COLOR: Record<number, string> = {};
CLUSTERS.forEach((c) => (CL_COLOR[c.id] = c.color));
const proj = (x: number, y: number) => ({
  px: OFF_X + ((x - XR[0]) / (XR[1] - XR[0])) * PLOT_W,
  py: OFF_Y + 1 - 0 + ((YR[1] - y) / (YR[1] - YR[0])) * PLOT_H,
});
const rnd = mulberry32(777);
const JITTER = POINTS.map(() => ({ bx: 0, by: 0, d: rnd() * 70 }));

export const SceneCluster: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 170;

  const camZoom = interpolate(frame, [0, dur], [1.04, 1.0], { extrapolateRight: 'clamp', easing: easeOut });

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* 标题 */}
      <div style={{ position: 'absolute', top: 66, left: 0, right: 0, textAlign: 'center', zIndex: 5 }}>
        <div style={{ fontFamily: C.sans, fontSize: 19, fontWeight: 600, letterSpacing: 8, color: C.primary, opacity: seg(frame, 0, 14) }}>DATA MINING · PCA + GMM</div>
        <div style={{ fontFamily: C.serif, fontSize: 52, fontWeight: 700, color: C.ink, letterSpacing: 3, marginTop: 10, opacity: seg(frame, 3, 20) }}>七个生活原型</div>
      </div>

      <AbsoluteFill style={{ transform: `scale(${camZoom})`, transformOrigin: '50% 50%' }}>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          {/* 坐标轴淡框 */}
          <rect x={OFF_X} y={OFF_Y} width={PLOT_W} height={PLOT_H} fill="none" stroke={C.border} strokeWidth={1.5} rx={16} />
          <text x={OFF_X + PLOT_W / 2} y={OFF_Y + PLOT_H + 46} textAnchor="middle" fontFamily={C.sans} fontSize={20} fill={C.muted}>PCA 第一主成分 · 气候湿润度</text>
          <text x={OFF_X - 30} y={OFF_Y + PLOT_H / 2} textAnchor="middle" fontFamily={C.sans} fontSize={20} fill={C.muted} transform={`rotate(-90 ${OFF_X - 30} ${OFF_Y + PLOT_H / 2})`}>PCA 第二主成分 · 生活便利度</text>

          {/* 散点：从中心铺开 */}
          {POINTS.map((p, i) => {
            const { px, py } = proj(p.x, p.y);
            const d = JITTER[i].d;
            const t = seg(frame, 14 + d, 14 + d + 22, easeOut);
            const cx = 960, cy = OFF_Y + PLOT_H / 2;
            const x = cx + (px - cx) * t;
            const y = cy + (py - cy) * t;
            return <circle key={i} cx={x} cy={y} r={4.2} fill={CL_COLOR[p.c]} opacity={0.82 * t} />;
          })}
        </svg>
      </AbsoluteFill>

      {/* 图例（7 簇，右侧竖排） */}
      <div style={{ position: 'absolute', right: 96, top: 300, display: 'flex', flexDirection: 'column', gap: 16, opacity: seg(frame, 90, 120) }}>
        {CLUSTERS.map((c) => (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 13, height: 13, borderRadius: 7, background: c.color, flexShrink: 0 }} />
            <span style={{ fontFamily: C.sans, fontSize: 19, color: C.ink, whiteSpace: 'nowrap' }}>{c.name}</span>
            <span style={{ fontFamily: C.sans, fontSize: 16, color: C.muted }}>{c.count}</span>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
