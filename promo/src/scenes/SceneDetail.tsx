import { AbsoluteFill, useCurrentFrame, interpolate, Img, staticFile } from 'remotion';
import { C } from '../theme';
import { seg, easeSoft, easeOut, easeRise } from '../ui';
import { DIMS } from '../theme';

// S6：单县详情 —— 真实抽屉推入，六维雷达从中心画出，气候/成本/交通卡依次浮入
const VALUES = [88.3, 95.2, 91.7, 81.7, 92.3, 84.4]; // 兴义市 气候/医疗/交通/成本/风物/安全

export const SceneDetail: React.FC = () => {
  const frame = useCurrentFrame();
  const dur = 180;

  // 抽屉推入（从右侧滑入 + 轻微缩放）
  const push = seg(frame, 0, 34, easeOut);
  const drawerX = interpolate(push, [0, 1], [520, 0]);
  const drawerOp = push;

  // 背景页面（虚化暗化）
  const bgZoom = interpolate(frame, [0, dur], [1.03, 1.08], { extrapolateRight: 'clamp' });

  // 雷达画出
  const radarT = seg(frame, 26, 78, easeSoft);

  // 右侧信息卡依次浮入
  const cardsT = (i: number) => seg(frame, 50 + i * 10, 74 + i * 10, easeRise);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* 背景：真实 rank 页虚化压暗 */}
      <AbsoluteFill style={{ transform: `scale(${bgZoom})`, transformOrigin: '50% 40%', filter: 'blur(7px) brightness(0.9)' }}>
        <Img src={staticFile('textures/live/rank-full.png')} style={{ position: 'absolute', width: 1920, height: 3853 }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: 'rgba(240,244,238,0.35)' }} />

      {/* 抽屉容器（右侧大面板） */}
      <div style={{ position: 'absolute', top: 60, right: 90, bottom: 60, width: 1000, opacity: drawerOp, transform: `translateX(${drawerX}px)` }}>
        <div style={{ width: '100%', height: '100%', background: C.white, borderRadius: 26, boxShadow: '0 30px 90px rgba(40,60,44,0.22)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {/* 头部：县名 + 总分 */}
          <div style={{ padding: '30px 40px 20px', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontFamily: C.sans, fontSize: 18, color: C.muted }}>贵州省 / 黔西南布依族苗族自治州 · 县级市</div>
              <div style={{ fontFamily: C.serif, fontSize: 46, fontWeight: 700, color: C.ink, marginTop: 6 }}>兴义市</div>
              <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                {['低纬温和常春型', '帕累托前沿', '双铁三甲直达'].map((t, i) => (
                  <span key={i} style={{ fontFamily: C.sans, fontSize: 15, padding: '4px 12px', borderRadius: 20, background: i === 1 ? '#fbf1d8' : C.secondary, color: i === 1 ? '#9a7220' : C.primary, border: `1px solid ${i === 1 ? '#e8d39a' : C.border}` }}>{t}</span>
                ))}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: C.sans, fontSize: 16, color: C.muted }}>当前六维偏好匹配分</div>
              <div style={{ fontFamily: C.sans, fontSize: 60, fontWeight: 700, color: C.primary, lineHeight: 1.1 }}>89.3</div>
            </div>
          </div>

          {/* 主体：左雷达 + 右信息 */}
          <div style={{ flex: 1, display: 'flex', padding: '26px 40px', gap: 30 }}>
            {/* 雷达 */}
            <div style={{ width: 480, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{ fontFamily: C.sans, fontSize: 17, color: C.muted, marginBottom: 4 }}>六维正交生活评分</div>
              <Radar values={VALUES} t={radarT} />
            </div>
            {/* 右侧信息卡 */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[
                { title: '冬季均温与舒适期', val: '1月 8.1°C / 7月 23.2°C', sub: '舒适 213 天 · 湿冷 31.0 天', icon: '❄' },
                { title: '空气呼吸与海拔', val: 'PM2.5 22.1 μg/m³', sub: '空气优良 353 天 · 海拔 1,250m', icon: '⛰' },
                { title: '居住成本与商业', val: '4,283 元/㎡', sub: '属地理 4,431 元/㎡ · 连锁门店 1 家', icon: '⌂' },
                { title: '高铁与三甲医疗', val: '高铁 6.3 km · 兴义南站', sub: '三甲 0.8 km · 黔西南州人民医院', icon: '✚' },
              ].map((c, i) => {
                const t = cardsT(i);
                return (
                  <div key={i} style={{ opacity: t, transform: `translateX(${interpolate(t, [0, 1], [34, 0])}px)`, background: C.bg, borderRadius: 16, border: `1px solid ${C.border}`, padding: '16px 20px' }}>
                    <div style={{ fontFamily: C.sans, fontSize: 15, color: C.muted }}>{c.icon} {c.title}</div>
                    <div style={{ fontFamily: C.sans, fontSize: 24, fontWeight: 600, color: C.ink, marginTop: 4 }}>{c.val}</div>
                    <div style={{ fontFamily: C.sans, fontSize: 14, color: C.muted, marginTop: 3 }}>{c.sub}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 动画六维雷达（多边形从中心展开）
const Radar: React.FC<{ values: number[]; t: number }> = ({ values, t }) => {
  const SZ = 440, cx = SZ / 2, cy = SZ / 2 + 6;
  const R = 128;
  const N = values.length;
  const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / N;
  const pt = (i: number, r: number) => ({ x: cx + Math.cos(angle(i)) * r, y: cy + Math.sin(angle(i)) * r });
  // 网格环
  const rings = [0.25, 0.5, 0.75, 1];
  const gridPath = (r: number) => Array.from({ length: N }).map((_, i) => { const p = pt(i, r); return `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`; }).join(' ') + ' Z';
  // 数据多边形
  const dataPts = values.map((v, i) => pt(i, (v / 100) * R * t));
  const dataPath = dataPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + (t >= 1 ? ' Z' : '');

  return (
    <svg width={SZ} height={SZ}>
      {rings.map((r, i) => (
        <path key={i} d={gridPath(R * r)} fill="none" stroke={C.border} strokeWidth={1.2} />
      ))}
      {Array.from({ length: N }).map((_, i) => { const p = pt(i, R); return <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={C.border} strokeWidth={1.2} />; })}
      {/* 数据面 */}
      <path d={dataPath} fill="rgba(91,157,78,0.16)" stroke={C.primary} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
      {/* 顶点 */}
      {dataPts.map((p, i) => (t > 0.05 ? <circle key={i} cx={p.x} cy={p.y} r={6} fill={C.scoreHigh} stroke={C.white} strokeWidth={2.5} /> : null))}
      {/* 维度标签 */}
      {values.map((v, i) => {
        const p = pt(i, R + 38);
        const show = t > (i / N) * 0.6;
        return (
          <g key={i} opacity={show ? 1 : 0}>
            <text x={p.x} y={p.y - 4} textAnchor="middle" fontFamily={C.sans} fontSize={16} fill={C.muted}>{DIMS[i].label}</text>
            <text x={p.x} y={p.y + 20} textAnchor="middle" fontFamily={C.sans} fontSize={20} fontWeight={700} fill={C.ink}>{v.toFixed(1)}</text>
          </g>
        );
      })}
    </svg>
  );
};
