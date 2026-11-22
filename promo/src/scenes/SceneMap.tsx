import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut, mulberry32 } from '../ui';
import pts from '../data/counties-map.json';

// S4：2,978 座县城点阵点亮成版图 —— 真实 lat/lng 投影，逐点点亮，红→绿按综合分着色
type P = { n: string; lat: number; lng: number; s: number | null };
const POINTS = pts as P[];

// 经纬度 → 屏幕（简化墨卡托-ish，中国范围）
const LNG0 = 73, LNG1 = 136, LAT0 = 54, LAT1 = 17;
const MAP_W = 1440, MAP_H = 900, OFF_X = 240, OFF_Y = 120;
const proj = (lng: number, lat: number) => ({
  x: OFF_X + ((lng - LNG0) / (LNG1 - LNG0)) * MAP_W,
  y: OFF_Y + ((LAT0 - lat) / (LAT0 - LAT1)) * MAP_H,
});

// 颜色：综合分 → 红→黄→绿
const scoreColor = (s: number | null) => {
  if (s == null) return '#c9cdc6';
  const t = Math.max(0, Math.min(1, (s - 25) / 55));
  // 红(201,106,74) → 黄(217,154,63) → 绿(91,157,78)
  if (t < 0.5) {
    const u = t / 0.5;
    return `rgb(${Math.round(201 + (217 - 201) * u)},${Math.round(106 + (154 - 106) * u)},${Math.round(74 + (63 - 74) * u)})`;
  }
  const u = (t - 0.5) / 0.5;
  return `rgb(${Math.round(217 + (91 - 217) * u)},${Math.round(154 + (157 - 154) * u)},${Math.round(63 + (78 - 63) * u)})`;
};

// 确定性：每点一个点亮延迟（按经度从左到右 + 轻微噪声）
const rnd = mulberry32(20261119);
const DELAYS = POINTS.map((p) => {
  const lngT = (p.lng - LNG0) / (LNG1 - LNG0);
  return lngT * 90 + rnd() * 28;
});

export const SceneMap: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 180;

  // 相机缓推
  const zoom = interpolate(frame, [0, dur], [1.0, 1.09], { extrapolateRight: 'clamp', easing: easeOut });
  // 计数
  const counterT = seg(frame, 6, 130, easeSoft);
  const count = Math.round(counterT * POINTS.length);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* 顶部标题 */}
      <div style={{ position: 'absolute', top: 74, left: 0, right: 0, textAlign: 'center', zIndex: 5 }}>
        <div style={{ fontFamily: C.sans, fontSize: 19, fontWeight: 600, letterSpacing: 8, color: C.primary, opacity: seg(frame, 0, 14) }}>MAP · 2,978 DESTINATIONS</div>
        <div style={{ fontFamily: C.serif, fontSize: 54, fontWeight: 700, color: C.ink, letterSpacing: 3, marginTop: 10, opacity: seg(frame, 3, 20) }}>点亮你的下一站</div>
        <div style={{ fontFamily: C.sans, fontSize: 30, fontWeight: 600, color: C.primary, marginTop: 12, opacity: seg(frame, 12, 32), fontVariantNumeric: 'tabular-nums' }}>
          {count.toLocaleString()} <span style={{ fontSize: 20, color: C.muted, fontWeight: 500 }}>座县域已点亮</span>
        </div>
      </div>

      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: '52% 56%' }}>
        {/* 极淡的中国地图轮廓暗示：用点云本身形成，不加底图 */}
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          {POINTS.map((p, i) => {
            const { x, y } = proj(p.lng, p.lat);
            const d = DELAYS[i];
            const on = seg(frame, 6 + d, 6 + d + 10, easeOut);
            const r = 3.4;
            const pop = 1 + (on > 0 && on < 1 ? Math.sin(on * Math.PI) * 0.9 : 0);
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={r * pop}
                fill={on > 0 ? scoreColor(p.s) : 'transparent'}
                opacity={0.9 * on}
              />
            );
          })}
        </svg>
      </AbsoluteFill>

      {/* 右下角图例 */}
      <div style={{ position: 'absolute', right: 200, bottom: 200, display: 'flex', alignItems: 'center', gap: 12, opacity: seg(frame, 60, 90) }}>
        <span style={{ fontFamily: C.sans, fontSize: 16, color: C.muted }}>分数</span>
        <div style={{ width: 160, height: 10, borderRadius: 5, background: `linear-gradient(90deg, rgb(201,106,74), rgb(217,154,63), rgb(91,157,78))` }} />
        <span style={{ fontFamily: C.sans, fontSize: 15, color: C.muted }}>由低到高</span>
      </div>
    </AbsoluteFill>
  );
};
