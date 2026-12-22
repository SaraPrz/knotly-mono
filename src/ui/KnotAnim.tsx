// Animated, physically ordered half-hitch diagram.
// Forward half-hitch: the knotting string crosses OVER the base string to the right
// ("4" shape), goes BEHIND the base string, comes up THROUGH the loop on the front,
// then is pulled up and to the right. Backward is the exact mirror image.
import React, { useEffect, useRef, useState } from 'react';
import { shade, hexDist } from '../core/color';

type Pt = [number, number];
type Layer = 'f' | 'b';

const LOOSE: Pt[] = [
  [140, 2], [118, 30], [92, 75], [110, 92], [150, 86], [195, 78], [222, 95], [215, 125],
  [180, 138], [150, 140], [118, 136], [122, 100], [128, 62], [162, 40], [232, 12],
];
const TIGHT: Pt[] = [
  [141, 2], [139, 4], [137, 8], [141, 12], [150, 12], [159, 11], [163, 9], [162, 14],
  [156, 17], [150, 17], [144, 16], [139, 12], [142, 7], [160, 3], [205, -16],
];
// layer of the segment that ENDS at point i (i >= 1)
const LAYERS: Layer[] = ['f', 'f', 'f', 'f', 'f', 'f', 'f', 'f', 'b', 'b', 'b', 'b', 'b', 'f', 'f'];
const PHASE_END = [6, 12, 14]; // last point index drawn by phase 1 (over), 2 (under+through)

function lerp(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function shapeAt(dir: 'f' | 'b', y0: number, t: number, mirrorView: boolean): { pts: Pt[]; upto: number } {
  // t in [0,1]: 0-.36 cross over, .36-.72 under & through, .72-1 pull tight
  let pts: Pt[];
  let upto: number;
  if (t < 0.72) {
    pts = LOOSE.map((p) => [p[0], p[1]] as Pt);
    const f = t < 0.36 ? (t / 0.36) * PHASE_END[0] : PHASE_END[0] + ((t - 0.36) / 0.36) * (PHASE_END[2] - PHASE_END[0]);
    upto = f;
  } else {
    const k = ease((t - 0.72) / 0.28);
    pts = LOOSE.map((p, i) => lerp(p, TIGHT[i], k));
    upto = LOOSE.length - 1;
  }
  const mx = (dir === 'b') !== mirrorView;
  pts = pts.map(([x, y]) => [mx ? 300 - x : x, y + y0]);
  return { pts, upto };
}

function partial(pts: Pt[], upto: number): { segs: { a: Pt; b: Pt; layer: Layer }[]; tip: Pt } {
  const segs: { a: Pt; b: Pt; layer: Layer }[] = [];
  const whole = Math.floor(upto);
  for (let i = 1; i <= whole && i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], layer: LAYERS[i] });
  let tip = pts[Math.min(whole, pts.length - 1)];
  const frac = upto - whole;
  if (frac > 0 && whole + 1 < pts.length) {
    tip = lerp(pts[whole], pts[whole + 1], frac);
    segs.push({ a: pts[whole], b: tip, layer: LAYERS[whole + 1] });
  }
  return { segs, tip };
}

function smoothPath(points: Pt[]): string {
  if (points.length < 2) return '';
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1], p1 = points[i];
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
    d += i === 1 ? ` L${mx.toFixed(1)},${my.toFixed(1)}` : ` Q${p0[0].toFixed(1)},${p0[1].toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  const l = points[points.length - 1];
  return d + ` L${l[0].toFixed(1)},${l[1].toFixed(1)}`;
}

function runs(segs: { a: Pt; b: Pt; layer: Layer }[], layer: Layer, swap: boolean): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] | null = null;
  for (const s of segs) {
    const L = swap ? (s.layer === 'f' ? 'b' : 'f') : s.layer;
    if (L === layer) {
      if (!cur) { cur = [s.a]; out.push(cur); }
      cur.push(s.b);
    } else cur = null;
  }
  return out;
}

export interface KnotAnimProps {
  hitches: ('f' | 'b')[];
  active: number; // index of the hitch being animated; -1 = none yet; hitches.length = all done
  color: string;
  baseColor: string;
  carried?: string[];
  playing: boolean;
  speed: number;
  view: 'front' | 'back';
  labels: { over: string; under: string; through: string; pull: string; base: string; carried: string };
  baseLabel?: string;
  onDone?: () => void;
  replayKey?: number;
  manualProgress?: number;
  contrastNote?: string;
  tuckColor?: string;
  tuckLabel?: string;
}

export function KnotAnim(p: KnotAnimProps) {
  const [elapsed, setT] = useState(0);
  const t = p.manualProgress === undefined ? elapsed : Math.max(0,Math.min(1,p.manualProgress));
  const raf = useRef(0);
  const last = useRef(0);
  const tRef = useRef(0);
  useEffect(() => {
    tRef.current = 0;
    setT(0);
  }, [p.active, p.replayKey, p.hitches.join('')]);
  useEffect(() => {
    if (p.manualProgress !== undefined || !p.playing || p.active < 0 || p.active >= p.hitches.length) return;
    const step = (ts: number) => {
      const dt = last.current ? (ts - last.current) / 1000 : 0;
      last.current = ts;
      tRef.current = Math.min(1, tRef.current + (dt * p.speed) / 4.2);
      setT(tRef.current);
      if (tRef.current < 1) raf.current = requestAnimationFrame(step);
      else p.onDone?.();
    };
    last.current = 0;
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [p.playing, p.active, p.speed, p.replayKey, p.manualProgress, p.hitches.join('')]);

  const back = p.view === 'back';
  const Y0 = 70, STEP = 20;
  const bx = 150;
  const thread = p.color;
  // Contrast aid only; this does not change the actual colour in the pattern.
  const similar = hexDist(p.color,p.baseColor)<0.12;
  const baseVisual = similar ? (hexDist(p.color,'#ffffff')>0.5?'#b8b2a7':'#57534e') : p.baseColor;
  const sw = 14;
  const done = Math.max(0, Math.min(p.active, p.hitches.length));
  const completed = p.hitches.slice(0, done).map((d, i) => shapeAt(d, Y0 + i * STEP, 1, back));
  const anim = p.active >= 0 && p.active < p.hitches.length ? shapeAt(p.hitches[p.active], Y0 + p.active * STEP, t, back) : null;
  const animParts = anim ? partial(anim.pts, anim.upto) : null;
  const all = [...completed.map((c) => partial(c.pts, c.upto)), ...(animParts ? [animParts] : [])];
  const phase = t < 0.36 ? 0 : t < 0.72 ? 1 : 2;
  const dirSign = anim ? ((p.hitches[p.active] === 'b') !== back ? -1 : 1) : 1;
  const strokeThread = (pts: Pt[], key: string) => (
    <g key={key}>
      <path d={smoothPath(pts)} stroke={shade(thread, -0.32)} strokeWidth={sw + 3.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={smoothPath(pts)} stroke={thread} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={smoothPath(pts)} stroke="rgba(255,255,255,.4)" strokeWidth={2.4} fill="none" strokeLinecap="round" strokeDasharray="5 6" />
    </g>
  );
  return (
    <svg viewBox="0 0 300 300" className="knot-anim" role="img" aria-label={p.labels.base} style={{ direction: 'ltr' }}>
      <defs>
        <pattern id="twist" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="8" height="8" fill="none" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,.25)" strokeWidth="2" />
        </pattern>
      </defs>
      {/* back layer of the thread */}
      {all.map((a, i) => runs(a.segs, 'b', back).map((r, j) => <g key={`b${i}${j}`} opacity={0.6}>{strokeThread(r, `b${i}${j}`)}</g>))}
      {/* base string (+ carried bundle) */}
      <ellipse cx={bx} cy={150} rx={96} ry={126} fill="none" stroke="currentColor" strokeOpacity=".06" strokeWidth="1.5" strokeDasharray="5 7" />
      {(p.carried ?? []).map((c, i) => (
        <line key={i} x1={bx + (i % 2 ? 1 : -1) * (6 + 4 * Math.floor(i / 2))} y1={0} x2={bx + (i % 2 ? 1 : -1) * (6 + 4 * Math.floor(i / 2))} y2={300} stroke={c} strokeWidth={6} opacity={0.9} />
      ))}
      <line x1={bx} y1={0} x2={bx} y2={300} stroke={shade(baseVisual, -0.32)} strokeWidth={18} strokeLinecap="round" />
      <line x1={bx} y1={0} x2={bx} y2={300} stroke={baseVisual} strokeWidth={14} />
      <line x1={bx} y1={0} x2={bx} y2={300} stroke="url(#twist)" strokeWidth={14} />
      {/* waiting thread before the first half-hitch */}
      {p.active < 0 && p.hitches.length > 0 && (() => {
        const side = ((p.hitches[0] === 'f') !== back ? -1 : 1);
        const x = bx + side * 26;
        return strokeThread([[bx + side * 8, Y0 - 30], [x, Y0], [x + side * 4, Y0 + 60], [x + side * 2, Y0 + 130]], 'wait');
      })()}
      {/* front layer: show the old working string between the half-hitches. */}
      {all.slice(0,1).map((a,i)=>runs(a.segs,'f',back).map((r,j)=>strokeThread(r,`f${i}${j}`)))}
      {p.tuckColor && (()=>{const direction=((p.hitches[0]==='b')!==back)?-1:1;const y=Y0+STEP-3;return <g>
        <path d={`M${bx-direction*96},${y-32} Q${bx-direction*40},${y-6} ${bx},${y} Q${bx+direction*48},${y+4} ${bx+direction*98},${y+38}`} fill="none" stroke={shade(p.tuckColor,-0.25)} strokeWidth={8} strokeLinecap="round"/>
        <path d={`M${bx-direction*96},${y-32} Q${bx-direction*40},${y-6} ${bx},${y} Q${bx+direction*48},${y+4} ${bx+direction*98},${y+38}`} fill="none" stroke={p.tuckColor} strokeWidth={5} strokeLinecap="round"/>
        <text x={bx} y={36} textAnchor="middle" fontSize="12" fill="currentColor">{p.tuckLabel}</text>
      </g>;})()}
      {all.slice(1).map((a,i)=>runs(a.segs,'f',back).map((r,j)=>strokeThread(r,`f${i+1}${j}`)))}
      {/* hints */}
      {anim && p.playing !== undefined && (
        <g className="anim-hint" fontSize="17" fontWeight={800} fill="currentColor" style={{ paintOrder: 'stroke', stroke: 'var(--card)', strokeWidth: 6 } as any}>
          {phase === 0 && (
            <>
              <path d={`M${bx - dirSign * 58},${Y0 + p.active * STEP + 124} l${dirSign * 98},-12`} stroke="currentColor" strokeWidth={3} markerEnd="" fill="none" strokeDasharray="5 4" />
              <text x={bx + dirSign * 44} y={Y0 + p.active * STEP + 142} textAnchor="middle">{p.labels.over}</text>
            </>
          )}
          {phase === 1 && (
            <text x={bx} y={Y0 + p.active * STEP + 174} textAnchor="middle">{p.labels.under} · {p.labels.through}</text>
          )}
          {phase === 2 && (
            <>
              <path d={`M${bx + dirSign * 34},${Y0 + p.active * STEP + 22} l${dirSign * 50},-44`} stroke="currentColor" strokeWidth={3.5} fill="none" />
              <path d={`M${bx + dirSign * 84},${Y0 + p.active * STEP - 22} l${-dirSign * 16},2 M${bx + dirSign * 84},${Y0 + p.active * STEP - 22} l${-dirSign * 2},16`} stroke="currentColor" strokeWidth={3.5} fill="none" strokeLinecap="round" />
              <text x={bx + dirSign * 78} y={Y0 + p.active * STEP + 32} textAnchor="middle">{p.labels.pull}</text>
            </>
          )}
        </g>
      )}
      {similar && p.contrastNote && <text x={bx} y={258} textAnchor="middle" fontSize="11" fill="currentColor">{p.contrastNote}</text>}
      <text x={bx} y={292} textAnchor="middle" fontSize="15" fontWeight={700} fill="currentColor" opacity={0.82}>{p.baseLabel ?? p.labels.base}</text>
      {(p.carried?.length ?? 0) > 0 && <text x={bx + 24} y={276} fontSize="12" fontWeight={600} fill="currentColor" opacity={0.75}>+ {p.labels.carried}</text>}
    </svg>
  );
}
