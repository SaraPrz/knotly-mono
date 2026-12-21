// Shared anatomical mesh extraction and bracelet-band cross-section, used by
// both the WebGL renderer and the Canvas2D fallback so they stay geometrically
// consistent.
import handData from '../assets/hand-mesh.json';
import type { BraceletFit } from './wrist-geometry';
import { handScaleFor } from './hand-view';

export const TAU = Math.PI * 2;
export const HAND_PROFILE_ROWS = 16;
export const HAND_BAND_SEGS = 140;

export interface HandGeometryData {
  positions: number[];
  indices: number[];
  scale: number;
}

/** Scaled anatomical reference mesh (all vertices; hand + forearm). */
export function handMeshData(wristCm: number): HandGeometryData {
  const scale = handScaleFor(wristCm);
  const src = handData.positions;
  const positions = new Array<number>(src.length);
  for (let i = 0; i < src.length; i++) positions[i] = src[i] * scale;
  return { positions, indices: handData.indices.slice(), scale };
}

export interface ProfileRow {
  y: number;
  cx: number;
  cz: number;
  a: number; // half-width along local X (cm), including ease
  b: number; // half-thickness along local Z (cm), including ease
}

/** Smooth mesh-derived cross-section per band row. Bounding extents of the
 * wrist ring avoid radial-bin spikes; a coverage correction keeps every source
 * vertex inside the band, and ease/thickness are added on top. */
export function handBandProfiles(fit: BraceletFit, wristCm: number, rows = HAND_PROFILE_ROWS, scaleOverride?: number): ProfileRow[] {
  const scale = scaleOverride ?? handScaleFor(wristCm);
  const src = handData.positions;
  const n = src.length / 3;
  const raw: { y: number; cx: number; cz: number; a: number; b: number }[] = [];
  const half = fit.widthCm / 2;
  for (let j = 0; j <= rows; j++) {
    const y = -half + (j / rows) * fit.widthCm;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, count = 0;
    for (let i = 0; i < n; i++) {
      const vy = src[i * 3 + 1] * scale;
      if (Math.abs(vy - y) > 1.15) continue;
      const x = src[i * 3] * scale, z = src[i * 3 + 2] * scale;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      count++;
    }
    if (!count) {
      // Sparse mesh ring: reuse nearest previous row until we find vertices.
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
      const vy = src[i * 3 + 1] * scale;
      if (Math.abs(vy - row.y) > 0.9) continue;
      const dx = (src[i * 3] * scale - row.cx) / row.a;
      const dz = (src[i * 3 + 2] * scale - row.cz) / row.b;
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
