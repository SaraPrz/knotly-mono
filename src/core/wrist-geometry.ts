// Parametric wrist and bracelet geometry. All lengths are centimetres. This is
// a measured-section model (a superellipse swept along the forearm), not a hand
// scan: it deliberately has no fingers or palm. The band follows the section,
// so width and circumference changes are geometric, not a stretched picture.
import { CLOSURE_TIE_CM } from './bracelet-spec';
import type { Closure } from './types';

export interface WristSection {
  a: number; // half width (x)
  b: number; // half thickness (z)
  n: number; // superellipse exponent: 2 = ellipse, higher = flatter sides
  circumferenceCm: number;
}

export interface BraceletFitInput {
  wristCm: number;
  widthCm: number;
  wovenCm: number;
  closure: Closure;
  easeCm?: number;
  thicknessCm?: number;
  wristWidthCm?: number;
  wristThicknessCm?: number;
  shape?: number; // 0 = ellipse, 1 = boxier
}

export interface BraceletFit {
  wrist: WristSection;
  inner: WristSection;
  outer: WristSection;
  easeCm: number;
  thicknessCm: number;
  wearableCircumferenceCm: number;
  wovenCm: number;
  widthCm: number;
  coverage: number; // 0..1
  coverageAngle: number; // radians of the outer band
  gapCm: number; // signed: positive open gap, negative overlap
  overlapCm: number;
  maxClosureGapCm: number;
  closureTieCm: number;
  closure: Closure;
  status: 'short' | 'ok' | 'long';
  ratio: number; // thickness / width
  shape: number;
}

export const MAX_CLOSURE_GAP_CM: Record<Closure, number> = {
  // How much open circumference the closure can reasonably bridge.
  braids: 5,
  loop: 3.5,
  sliding: 3.5,
};

const TAU = Math.PI * 2;

export function superellipsePoint(theta: number, s: Pick<WristSection, 'a' | 'b' | 'n'>) {
  const c = Math.cos(theta), si = Math.sin(theta);
  const e = 2 / s.n;
  return {
    x: s.a * Math.sign(c) * Math.pow(Math.abs(c), e),
    z: s.b * Math.sign(si) * Math.pow(Math.abs(si), e),
  };
}

export function sectionPerimeter(a: number, b: number, n: number, samples = 720): number {
  let sum = 0;
  let px = superellipsePoint(0, { a, b, n }).x;
  let pz = superellipsePoint(0, { a, b, n }).z;
  for (let i = 1; i <= samples; i++) {
    const p = superellipsePoint((i / samples) * TAU, { a, b, n });
    sum += Math.hypot(p.x - px, p.z - pz);
    px = p.x;
    pz = p.z;
  }
  return sum;
}

/** Solve half-width for a target circumference and thickness/width ratio. */
export function solveSection(circumferenceCm: number, ratio = 0.72, shape = 0.45): WristSection {
  const c = Math.max(1, circumferenceCm);
  const r = Math.max(0.35, Math.min(1.2, ratio));
  const sh = Math.max(0, Math.min(1, shape));
  const n = 2 + sh * 1.2;
  let lo = 0.05, hi = c / 2;
  for (let i = 0; i < 46; i++) {
    const mid = (lo + hi) / 2;
    const p = sectionPerimeter(mid, mid * r, n);
    if (p < c) lo = mid;
    else hi = mid;
  }
  const a = (lo + hi) / 2;
  const b = a * r;
  return { a, b, n, circumferenceCm: sectionPerimeter(a, b, n) };
}

/** Equal-arc-length lookup so woven length maps uniformly around the section. */
export function arcTable(s: WristSection, samples = 720) {
  const cum = new Float64Array(samples + 1);
  const angles = new Float64Array(samples + 1);
  let prev = superellipsePoint(0, s);
  for (let i = 1; i <= samples; i++) {
    const theta = (i / samples) * TAU;
    const p = superellipsePoint(theta, s);
    cum[i] = cum[i - 1] + Math.hypot(p.x - prev.x, p.z - prev.z);
    angles[i] = theta;
    prev = p;
  }
  return { cum, angles, total: cum[samples], samples };
}

export function pointAtArc(s: WristSection, table: ReturnType<typeof arcTable>, t: number) {
  const target = Math.max(0, Math.min(1, t)) * table.total;
  let lo = 0, hi = table.samples;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table.cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const span = table.cum[hi] - table.cum[lo] || 1;
  const f = (target - table.cum[lo]) / span;
  const theta = table.angles[lo] + (table.angles[hi] - table.angles[lo]) * f;
  return { ...superellipsePoint(theta, s), theta };
}

/** Thickness/width ratio from optional measurements; shape otherwise. */
export function wristRatio(wristWidthCm?: number, wristThicknessCm?: number): number {
  if (wristWidthCm && wristThicknessCm && wristWidthCm > 0 && wristThicknessCm > 0) {
    return Math.max(0.35, Math.min(1.2, wristThicknessCm / wristWidthCm));
  }
  return 0.72;
}

export function fitBracelet(input: BraceletFitInput): BraceletFit {
  const easeCm = Math.max(0, input.easeCm ?? 1);
  const thicknessCm = Math.max(0.05, input.thicknessCm ?? 0.16);
  const ratio = wristRatio(input.wristWidthCm, input.wristThicknessCm);
  const shape = Math.max(0, Math.min(1, input.shape ?? 0.45));
  const wrist = solveSection(input.wristCm, ratio, shape);
  const inner = solveSection(input.wristCm + easeCm, ratio, shape);
  const outer = solveSection(inner.circumferenceCm + TAU * thicknessCm, ratio, shape);
  const wearable = input.wristCm + easeCm;
  const gap = wearable - input.wovenCm;
  const overlap = Math.max(0, -gap);
  const maxGap = MAX_CLOSURE_GAP_CM[input.closure] ?? 4;
  const status = overlap > 0.2 ? 'long' : gap > maxGap ? 'short' : 'ok';
  const coverage = Math.max(0, Math.min(1, input.wovenCm / Math.max(0.001, wearable)));
  return {
    wrist,
    inner,
    outer,
    easeCm,
    thicknessCm,
    wearableCircumferenceCm: wearable,
    wovenCm: input.wovenCm,
    widthCm: input.widthCm,
    coverage,
    coverageAngle: coverage * TAU,
    gapCm: gap,
    overlapCm: overlap,
    maxClosureGapCm: maxGap,
    closureTieCm: CLOSURE_TIE_CM[input.closure] ?? 0,
    closure: input.closure,
    status,
    ratio,
    shape,
  };
}

/** Forearm radius scale at a signed distance along the arm from the band centre.
 * The wrist is the narrowest point; the forearm widens gradually. There is no
 * hand-side anatomy, only a rounded cuff end. */
export function armScale(alongCm: number, wristHalfWidth: number): number {
  const t = alongCm / Math.max(1, wristHalfWidth * 5.2);
  if (t >= 0) return 1 + Math.min(0.34, t * 0.34);
  return 1 + Math.max(-0.12, t * 0.14);
}
