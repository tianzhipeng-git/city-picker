import { interpolate, Easing } from 'remotion';
import { C } from './theme';

// 平静关怀预设的缓动（品牌→动效表）：ease-in-out 对称缓
export const easeSoft = Easing.bezier(0.33, 0, 0.15, 1);
export const easeOut = Easing.bezier(0.22, 1, 0.36, 1);
// 落地要弹的过冲缓动（Q 判例：y1>1）
export const easeLand = Easing.bezier(0.2, 1.18, 0.3, 1);
export const easeRise = Easing.bezier(0.16, 1, 0.3, 1);

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// 把 [start,end] 帧映射到 0..1
export const seg = (frame: number, start: number, end: number, ease = easeSoft) =>
  interpolate(frame, [start, end], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });

// 确定性伪随机（禁 Math.random）
export const mulberry32 = (seed: number) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// 字幕样式：有效字高 ≥56px（Q11）
export const captionStyle: React.CSSProperties = {
  fontFamily: C.sans,
  fontWeight: 600,
  fontSize: 60,
  letterSpacing: 1,
  color: C.ink,
  lineHeight: 1.3,
  textShadow: '0 2px 24px rgba(247,248,244,0.9)',
};
