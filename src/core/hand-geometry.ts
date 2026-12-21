// Shared anatomical mesh deformation and bracelet-band cross-section, used by
// both the WebGL renderer and the Canvas2D fallback so they stay geometrically
// consistent.
import handData from '../assets/hand-mesh.json';
import type { BraceletFit } from './wrist-geometry';
import { handScaleFor } from './hand-view';

export const TAU = Math.PI * 2;
export const HAND_PROFILE_ROWS = 16;
export const HAND_BAND_SEGS = 140;

/** Anatomical thickness-profile model.
 *
 * Instead of scaling the whole mesh (uniform zoom) or scaling a narrow wrist
 * slice (which amplifies sparse-mesh bumps into lumps), wrist circumference adds
 * a smooth radial tissue offset:
 *   - full near the wrist;
 *   - tapering gently down the forearm (residual thickness carried toward the
 *     elbow so the forearm-to-wrist taper stays continuous);
 *   - shared partially with the palm, then fading to zero before the fingers.
 * Vertices move only in the X/Z cross-section along their radial direction;
 * axial Y (hand/finger length, pose, wrist position) is never changed. Local
 * mesh bumps keep their original absolute size instead of being multiplied. */
export const HAND_PALM_JOIN_CM = 4.6;
export const HAND_PALM_END_CM = 7.2;
export const HAND_FOREARM_TAPER_CM = 20;
export const HAND_FOREARM_RESIDUAL = 0.42;

const RAW = handData.positions;

function computeWristAxis(): { cx: number; cz: number } {
  let sx = 0, sz = 0, n = 0;
  for (let i = 0; i < RAW.length; i += 3) {
    if (Math.abs(RAW[i + 1]) > 1.0) continue;
    sx += RAW[i]; sz += RAW[i + 2]; n++;
  }
  return n ? { cx: sx / n, cz: sz / n } : { cx: 0, cz: 0 };
}
export const WRIST_AXIS = computeWristAxis();

export function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Fraction of the wrist tissue offset applied at axial position y (cm). */
export function axialWristWeight(y: number): number {
  if (y >= 0) {
    if (y >= HAND_PALM_END_CM) return 0; // fingers and finger bases stay untouched
    if (y <= HAND_PALM_JOIN_CM) return 1 - 0.48 * smoothstep01(y / HAND_PALM_JOIN_CM);
    return 0.52 * (1 - smoothstep01((y - HAND_PALM_JOIN_CM) / (HAND_PALM_END_CM - HAND_PALM_JOIN_CM)));
  }
  const t = Math.min(1, -y / HAND_FOREARM_TAPER_CM);
  return HAND_FOREARM_RESIDUAL + (1 - HAND_FOREARM_RESIDUAL) * (1 - smoothstep01(t));
}

function hullPerimeter(points: [number, number][]): number {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const uniq = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  if (uniq.length < 3) return 0;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const pt of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper: [number, number][] = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const pt = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let perimeter = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    perimeter += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return perimeter;
}

/** Convex-hull perimeter of the wrist ring for measurement/verification. */
export function measureWristHullCm(positions: number[], halfSliceCm = 1.0): number {
  const pts: [number, number][] = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1]) <= halfSliceCm) pts.push([positions[i], positions[i + 2]]);
  }
  return hullPerimeter(pts);
}

// Precompute raw radial ring used by the offset solver.
const RING: { x: number; z: number; ux: number; uz: number; s: number }[] = [];
for (let i = 0; i < RAW.length; i += 3) {
  const x = RAW[i], y = RAW[i + 1], z = RAW[i + 2];
  if (Math.abs(y) > 1.0) continue;
  const dx = x - WRIST_AXIS.cx, dz = z - WRIST_AXIS.cz;
  const r = Math.hypot(dx, dz) || 1;
  RING.push({ x, z, ux: dx / r, uz: dz / r, s: axialWristWeight(y) });
}

function ringPerimeterAtOffset(offsetCm: number): number {
  return hullPerimeter(RING.map((p) => [p.x + p.ux * p.s * offsetCm, p.z + p.uz * p.s * offsetCm] as [number, number]));
}

const offsetCache = new Map<string, number>();

/** Radial tissue offset (cm) solved so the deformed wrist-ring hull perimeter
 * matches the requested circumference exactly. */
export function wristOffsetCm(wristCm: number): number {
  const target = Math.max(6, Math.min(32, wristCm));
  const key = target.toFixed(4);
  const cached = offsetCache.get(key);
  if (cached !== undefined) return cached;
  let lo = -0.8, hi = 0.5;
  while (ringPerimeterAtOffset(hi) < target && hi < 6) hi = hi * 1.8 + 0.5;
  while (ringPerimeterAtOffset(lo) > target && lo > -4) lo = lo * 1.8 - 0.5;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ringPerimeterAtOffset(mid) < target) lo = mid; else hi = mid;
  }
  const solved = (lo + hi) / 2;
  offsetCache.set(key, solved);
  return solved;
}

export interface HandGeometryData {
  positions: number[];
  indices: number[];
  scale: number; // circumference ratio metadata (not a whole-hand transform)
  offsetCm: number; // radial wrist tissue offset after solving
}

/** Anatomically profiled reference mesh: radial wrist/forearm/palm offset with
 * axial coordinates untouched. */
export function handMeshData(wristCm: number): HandGeometryData {
  const offset = wristOffsetCm(wristCm);
  const { cx, cz } = WRIST_AXIS;
  const positions = new Array<number>(RAW.length);
  for (let i = 0; i < RAW.length; i += 3) {
    const x = RAW[i], y = RAW[i + 1], z = RAW[i + 2];
    const w = axialWristWeight(y);
    if (w === 0 || offset === 0) {
      positions[i] = x; positions[i + 1] = y; positions[i + 2] = z;
      continue;
    }
    const dx = x - cx, dz = z - cz;
    const r = Math.hypot(dx, dz);
    if (r < 1e-6) { positions[i] = x; positions[i + 1] = y; positions[i + 2] = z; continue; }
    const add = offset * w;
    positions[i] = x + (dx / r) * add;
    positions[i + 1] = y; // axial coordinate untouched: hand/finger lengths, pose, wrist position preserved
    positions[i + 2] = z + (dz / r) * add;
  }
  return { positions, indices: handData.indices.slice(), scale: handScaleFor(wristCm), offsetCm: offset };
}

export interface ProfileRow {
  y: number;
  cx: number;
  cz: number;
  a: number; // half-width along local X (cm), including ease
  b: number; // half-thickness along local Z (cm), including ease
}

/** Smooth deformed-mesh cross-section per band row. Bounding extents of the
 * wrist ring avoid radial-bin spikes; a coverage correction keeps every source
 * vertex inside the band, and ease/thickness are added on top. */
export function handBandProfiles(fit: BraceletFit, wristCm: number, rows = HAND_PROFILE_ROWS): ProfileRow[] {
  const src = handMeshData(wristCm).positions;
  const n = src.length / 3;
  const raw: { y: number; cx: number; cz: number; a: number; b: number }[] = [];
  const half = fit.widthCm / 2;
  for (let j = 0; j <= rows; j++) {
    const y = -half + (j / rows) * fit.widthCm;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, count = 0;
    for (let i = 0; i < n; i++) {
      const vy = src[i * 3 + 1];
      if (Math.abs(vy - y) > 1.15) continue;
      const x = src[i * 3], z = src[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      count++;
    }
    if (!count) {
      const prev = raw[raw.length - 1] ?? { y, cx: 0, cz: 0, a: 2, b: 2 };
      raw.push({ y, cx: prev.cx, cz: prev.cz, a: prev.a, b: prev.b });
      continue;
    }
    raw.push({
      y,
      cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2,
      a: Math.max(0.5, (maxX - minX) / 2), b: Math.max(0.5, (maxZ - minZ) / 2),
    });
  }
  // Smooth the cross-section axes and centres along the forearm, including
  // the end rows, so the band edge has no sudden flap/spike.
  for (let pass = 0; pass < 3; pass++) {
    const copy = raw.map((r) => ({ ...r }));
    for (let j = 0; j < raw.length; j++) {
      const p = copy[Math.max(0, j - 1)], c = copy[j], q = copy[Math.min(copy.length - 1, j + 1)];
      raw[j].cx = (p.cx + c.cx * 2 + q.cx) / 4;
      raw[j].cz = (p.cz + c.cz * 2 + q.cz) / 4;
      raw[j].a = (p.a + c.a * 2 + q.a) / 4;
      raw[j].b = (p.b + c.b * 2 + q.b) / 4;
    }
  }
  // Coverage pass: ensure the smoothed ellipse contains every nearby mesh
  // vertex, then add ease and fabric thickness.
  const easeR = fit.easeCm / (2 * Math.PI);
  const out: ProfileRow[] = raw.map((r) => ({ ...r }));
  for (let j = 0; j < out.length; j++) {
    const row = out[j];
    let maxMetric = 1;
    for (let i = 0; i < n; i++) {
      const vy = src[i * 3 + 1];
      if (Math.abs(vy - row.y) > 0.9) continue;
      const dx = (src[i * 3] - row.cx) / row.a;
      const dz = (src[i * 3 + 2] - row.cz) / row.b;
      const metric = dx * dx + dz * dz;
      if (metric > maxMetric) maxMetric = metric;
    }
    const expand = Math.sqrt(maxMetric) * 1.015;
    row.a = row.a * expand + easeR;
    row.b = row.b * expand + easeR;
  }
  return out;
}

export function bandPoint(row: ProfileRow, theta: number, extraRadius: number): [number, number, number] {
  return [
    row.cx + (row.a + extraRadius) * Math.cos(theta),
    row.y,
    row.cz + (row.b + extraRadius) * Math.sin(theta),
  ];
}

/** Start angle around the wrist for the closure opening at the back (-Z). */
export function bandStartAngle(fit: BraceletFit): number {
  const gap = Math.max(0, 1 - fit.coverage);
  return -Math.PI / 2 + (gap * TAU) / 2;
}
