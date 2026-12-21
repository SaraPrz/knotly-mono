// Shared anatomical mesh deformation and bracelet-band cross-section, used by
// both the WebGL renderer and the Canvas2D fallback so they stay geometrically
// consistent.
import handData from '../assets/hand-mesh.json';
import type { BraceletFit } from './wrist-geometry';
import { handScaleFor } from './hand-view';

export const TAU = Math.PI * 2;
export const HAND_PROFILE_ROWS = 16;
export const HAND_BAND_SEGS = 140;

/** Radial-only anatomical wrist deformation.
 * - Full deformation through the wrist band region (±1.1 cm).
 * - Smooth blend into the forearm (out to -6 cm) and palm (out to +4.2 cm).
 * - Hand, fingers, palm beyond the blend and the whole forearm beyond the blend
 *   keep their original vertices: hand length, finger lengths, pose and wrist
 *   axial position never change with wrist circumference. */
export const WRIST_PLATEAU_CM = 1.1;
export const HAND_PALM_BLEND_CM = 4.2;
export const HAND_FOREARM_BLEND_CM = 6.0;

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

/** 1 inside the wrist, smoothly falling to 0 in palm/forearm. */
export function wristDeformationWeight(y: number): number {
  if (Math.abs(y) <= WRIST_PLATEAU_CM) return 1;
  if (y > 0) {
    if (y >= HAND_PALM_BLEND_CM) return 0;
    return 1 - smoothstep01((y - WRIST_PLATEAU_CM) / (HAND_PALM_BLEND_CM - WRIST_PLATEAU_CM));
  }
  if (y <= -HAND_FOREARM_BLEND_CM) return 0;
  return 1 - smoothstep01((-y - WRIST_PLATEAU_CM) / (HAND_FOREARM_BLEND_CM - WRIST_PLATEAU_CM));
}

export interface HandGeometryData {
  positions: number[];
  indices: number[];
  scale: number; // radial wrist circumference factor (not a whole-hand scale)
}

/** Anatomically deformed reference mesh: radial cross-section scaling around
 * the wrist axis, blended smoothly into untouched palm/fingers and forearm. */
export function handMeshData(wristCm: number): HandGeometryData {
  const scale = handScaleFor(wristCm);
  const k = scale - 1;
  const { cx, cz } = WRIST_AXIS;
  const positions = new Array<number>(RAW.length);
  for (let i = 0; i < RAW.length; i += 3) {
    const x = RAW[i], y = RAW[i + 1], z = RAW[i + 2];
    const w = wristDeformationWeight(y) * k;
    const f = 1 + w;
    positions[i] = cx + (x - cx) * f;
    positions[i + 1] = y; // axial coordinate untouched: hand/finger lengths and wrist position preserved
    positions[i + 2] = cz + (z - cz) * f;
  }
  return { positions, indices: handData.indices.slice(), scale };
}

/** Convex-hull perimeter of the wrist ring for measurement/verification. */
export function measureWristHullCm(positions: number[], halfSliceCm = 1.0): number {
  const pts: [number, number][] = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i + 1]) <= halfSliceCm) pts.push([positions[i], positions[i + 2]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const uniq = pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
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
