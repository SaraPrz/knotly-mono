// Animated, physically ordered half-hitch diagram.
// Forward half-hitch: the knotting string crosses OVER the base string to the right
// ("4" shape), goes BEHIND the base string, comes up THROUGH the loop on the front,
// then is pulled up and to the right. Backward is the exact mirror image.
// Shared by the coach, Knot School, the Alpha course and knot lessons.
import React, { useEffect, useRef, useState } from 'react';
import { hexDist } from '../core/color';
import { DIAGRAM, threadPaint } from './Instructional';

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
  inactive?: { color: string; label: string }[];
  playing: boolean;
  speed: number;
  view: 'front' | 'back';
  labels: { over: string; under: string; through: string; pull: string; base: string; carried: string };
  baseLabel?: string;
  baseNumber?: number;
  onDone?: () => void;
  replayKey?: number;
  manualProgress?: number;
  contrastNote?: string;
  tuckColor?: string;
  tuckLabel?: string;
  compact?: boolean;
  fa?: boolean;
}

export function KnotAnim(p: KnotAnimProps) {
  const [elapsed, setT] = useState(0);
  const t = p.manualProgress === undefined ? elapsed : Math.max(0, Math.min(1, p.manualProgress));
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
      // Compact mode plays the same physical phases faster, never differently.
      tRef.current = Math.min(1, tRef.current + (dt * p.speed * (p.compact ? 1.45 : 1)) / 4.2);
      setT(tRef.current);
      if (tRef.current < 1) raf.current = requestAnimationFrame(step);
      else p.onDone?.();
    };
    last.current = 0;
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [p.playing, p.active, p.speed, p.replayKey, p.manualProgress, p.hitches.join(''), p.compact]);

  const back = p.view === 'back';
  const Y0 = 70, STEP = 20;
  const bx = 150;
  const thread = p.color;
  const tp = threadPaint(thread);
  // Contrast aid only; this does not change the actual colour in the pattern.
  const similar = hexDist(p.color, p.baseColor) < 0.12;
  const baseVisual = similar ? (hexDist(p.color, '#ffffff') > 0.5 ? '#b8b2a7' : '#57534e') : p.baseColor;
  const bp = threadPaint(baseVisual);
  const sw = 14;
  const done = Math.max(0, Math.min(p.active, p.hitches.length));
  const completed = p.hitches.slice(0, done).map((d, i) => shapeAt(d, Y0 + i * STEP, 1, back));
  const anim = p.active >= 0 && p.active < p.hitches.length ? shapeAt(p.hitches[p.active], Y0 + p.active * STEP, t, back) : null;
  const animParts = anim ? partial(anim.pts, anim.upto) : null;
  const all = [...completed.map((c) => partial(c.pts, c.upto)), ...(animParts ? [animParts] : [])];
  const phase = t < 0.36 ? 0 : t < 0.72 ? 1 : 2;
  const dirSign = anim ? ((p.hitches[p.active] === 'b') !== back ? -1 : 1) : 1;
  const activeY = p.active >= 0 ? Y0 + p.active * STEP : Y0;
  const fa = !!p.fa;

  const strokeThread = (pts: Pt[], key: string, behind = false) => (
    <g key={key} opacity={behind ? 0.62 : 1}>
      <path d={smoothPath(pts)} stroke={tp.halo} strokeWidth={sw + 5} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={behind ? 0.72 : 0.96} />
      <path d={smoothPath(pts)} stroke={behind ? tp.dark : thread} strokeWidth={sw} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={smoothPath(pts)} stroke={tp.sheen} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeDasharray="5 6" opacity={behind ? 0.35 : 0.75} />
    </g>
  );

  return (
    <svg viewBox="0 0 300 300" className={'knot-anim' + (p.compact ? ' compact' : '')} role="img"
      aria-label={p.labels.base} style={{ direction: 'ltr', background: DIAGRAM.bg, color: DIAGRAM.ink, borderRadius: 16 }}>
      <defs>
        <pattern id="twist" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="8" height="8" fill="none" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(255,255,255,.28)" strokeWidth="2" />
        </pattern>
        <marker id="ka-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" fill={DIAGRAM.accent} />
        </marker>
      </defs>
      <rect x="1" y="1" width="298" height="298" rx="16" fill={DIAGRAM.bg} />
      {/* base anchor tape sits below the view badge, overlapping the tops of the threads */}
      <g>
        <rect x={bx - 44} y="30" width="88" height="14" rx="5" fill={DIAGRAM.goldSoft} stroke={DIAGRAM.line} />
        <line x1={bx - 30} y1="37" x2={bx + 30} y2="37" stroke={DIAGRAM.muted} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.65" />
      </g>
      {/* physical view badge */}
      <g>
        <rect x="8" y="5" width="202" height="24" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x="109" y="22" textAnchor="middle" fontSize="11.5" fontWeight="800" fill={DIAGRAM.ink}>
          {back ? (fa ? 'نمای پشت کار' : 'BACK — behind work') : (fa ? 'نمای رو — روبه‌رو' : 'FRONT — facing you')}
        </text>
      </g>
      {/* back layer of the thread */}
      {all.map((a, i) => runs(a.segs, 'b', back).map((r, j) => strokeThread(r, `b${i}${j}`, true)))}
      {/* base string (+ carried bundle + other inactive threads) */}
      <ellipse cx={bx} cy={150} rx={96} ry={126} fill="none" stroke={DIAGRAM.line} strokeOpacity=".8" strokeWidth="1.5" strokeDasharray="5 7" />
      {(p.inactive ?? []).map((t, i) => {
        const x = bx + (i % 2 ? 1 : -1) * (38 + 11 * Math.floor(i / 2));
        const ip = threadPaint(t.color);
        return <g key={`in-${i}`} opacity="0.62">
          <line x1={x} y1="40" x2={x} y2="286" stroke={ip.halo} strokeWidth="8" strokeLinecap="round" opacity="0.9" />
          <line x1={x} y1="40" x2={x} y2="286" stroke={t.color} strokeWidth="4.5" strokeLinecap="round" strokeDasharray="7 5" />
        </g>;
      })}
      {(p.carried ?? []).map((c, i) => {
        const x = bx + (i % 2 ? 1 : -1) * (6 + 4 * Math.floor(i / 2));
        const cp = threadPaint(c);
        return <g key={i}>
          <line x1={x} y1="40" x2={x} y2="286" stroke={cp.halo} strokeWidth="9" strokeLinecap="round" />
          <line x1={x} y1="40" x2={x} y2="286" stroke={c} strokeWidth="6" opacity="0.94" />
        </g>;
      })}
      <line x1={bx} y1="38" x2={bx} y2="286" stroke={bp.halo} strokeWidth="22" strokeLinecap="round" />
      <line x1={bx} y1="38" x2={bx} y2="286" stroke={bp.dark} strokeWidth="18" strokeLinecap="round" />
      <line x1={bx} y1="38" x2={bx} y2="286" stroke={baseVisual} strokeWidth="14" />
      <line x1={bx} y1="38" x2={bx} y2="286" stroke="url(#twist)" strokeWidth="14" />

      {/* hold marker: the base string stays straight and taut */}
      <g>
        <rect x={bx - 62} y={activeY - 12} width="25" height="32" rx="8" fill={DIAGRAM.paper} stroke={DIAGRAM.line} strokeWidth="1.2" />
        <path d={`M${bx - 55} ${activeY - 6} h11 M${bx - 55} ${activeY + 1} h11 M${bx - 55} ${activeY + 8} h11`} stroke={DIAGRAM.accent} strokeWidth="2.2" strokeLinecap="round" />
        <rect x={bx - 128} y={activeY - 17} width="64" height="22" rx="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x={bx - 96} y={activeY - 2} textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نگه دار' : 'HOLD'}</text>
      </g>

      {/* waiting thread before the first half-hitch */}
      {p.active < 0 && p.hitches.length > 0 && (() => {
        const side = ((p.hitches[0] === 'f') !== back ? -1 : 1);
        const x = bx + side * 26;
        return <g>
          {strokeThread([[bx + side * 8, Y0 - 30], [x, Y0], [x + side * 4, Y0 + 60], [x + side * 2, Y0 + 130]], 'wait')}
          <circle cx={x + side * 2} cy={Y0 + 130} r="6.5" fill={tp.halo} stroke={thread} strokeWidth="2.4" />
        </g>;
      })()}
      {/* front layer: show the old working string between the half-hitches. */}
      {all.slice(0, 1).map((a, i) => runs(a.segs, 'f', back).map((r, j) => strokeThread(r, `f${i}${j}`)))}
      {p.tuckColor && (() => {
        const direction = ((p.hitches[0] === 'b') !== back) ? -1 : 1;
        const y = Y0 + STEP - 3;
        const tc = threadPaint(p.tuckColor);
        const d = `M${bx - direction * 96},${y - 32} Q${bx - direction * 40},${y - 6} ${bx},${y} Q${bx + direction * 48},${y + 4} ${bx + direction * 98},${y + 38}`;
        return <g>
          <path d={d} fill="none" stroke={tc.halo} strokeWidth="13" strokeLinecap="round" />
          <path d={d} fill="none" stroke={p.tuckColor} strokeWidth="8" strokeLinecap="round" />
          <path d={d} fill="none" stroke={tc.sheen} strokeWidth="2" strokeLinecap="round" strokeDasharray="4 5" />
          <rect x={bx - 68} y="244" width="136" height="24" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
          <text x={bx} y="260" textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>{p.tuckLabel}</text>
        </g>;
      })()}
      {all.slice(1).map((a, i) => runs(a.segs, 'f', back).map((r, j) => strokeThread(r, `f${i + 1}${j}`)))}

      {/* attached directional hints */}
      {anim && p.playing !== undefined && (
        <g className="anim-hint" fontSize="15" fontWeight={800} fill={DIAGRAM.ink} style={{ paintOrder: 'stroke', stroke: DIAGRAM.paper, strokeWidth: 5 } as any}>
          {phase === 0 && (
            <>
              <path d={`M${bx - dirSign * 66},${activeY + 124} Q${bx - dirSign * 8},${activeY + 98} ${bx + dirSign * 54},${activeY + 116}`}
                stroke={DIAGRAM.accent} strokeWidth="3.2" markerEnd="url(#ka-arrow)" fill="none" strokeDasharray="6 4" />
              <text x={bx} y={activeY + 152} textAnchor="middle">{p.labels.over}</text>
            </>
          )}
          {phase === 1 && (
            <>
              <path d={`M${bx - dirSign * 64},${activeY + 126} Q${bx - dirSign * 42},${activeY + 58} ${bx - dirSign * 6},${activeY + 52} Q${bx + dirSign * 48},${activeY + 54} ${bx + dirSign * 74},${activeY + 108}`}
                stroke={DIAGRAM.accent} strokeWidth="3.2" markerEnd="url(#ka-arrow)" fill="none" />
              <text x={bx} y={activeY + 152} textAnchor="middle">{p.labels.under} · {p.labels.through}</text>
            </>
          )}
          {phase === 2 && (
            <>
              <path d={`M${bx + dirSign * 22},${activeY + 20} L${bx + dirSign * 74},${activeY - 24}`} stroke={DIAGRAM.accent} strokeWidth="3.6" fill="none" markerEnd="url(#ka-arrow)" />
              <text x={bx + dirSign * 78} y={activeY + 6} textAnchor="middle">{p.labels.pull}</text>
            </>
          )}
        </g>
      )}

      {/* labels: fixed ink on the neutral diagram paper, never theme-inverted */}
      {similar && p.contrastNote && <text x={bx} y="250" textAnchor="middle" fontSize="9.5" fill={DIAGRAM.muted}>{p.contrastNote}</text>}
      <g>
        <circle cx={bx - 62} cy="276" r="10" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x={bx - 62} y="280" textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>{p.baseNumber ?? 1}</text>
        <text x={bx + 4} y="280" textAnchor="middle" fontSize="13" fontWeight="800" fill={DIAGRAM.ink} opacity={0.86}>{p.baseLabel ?? p.labels.base}</text>
      </g>
      {(p.carried?.length ?? 0) > 0 && <text x="286" y="42" textAnchor="end" fontSize="10.5" fontWeight="700" fill={DIAGRAM.muted}>+ {p.labels.carried}</text>}
      {(p.inactive?.length ?? 0) > 0 && <text x="286" y="58" textAnchor="end" fontSize="10" fontWeight="700" fill={DIAGRAM.muted}>+ {p.inactive!.length} {fa ? 'نخ غیرفعال' : 'inactive'}</text>}
    </svg>
  );
}
