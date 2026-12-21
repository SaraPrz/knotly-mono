// Canvas2D functional fallback for the anatomical hand simulator. It projects
// the same mesh, band profiles, camera framing and woven texture as the WebGL
// scene using a painter's-algorithm renderer, so hand, wrist and bracelet stay
// visible and interactive without WebGL/WebGL2 or the Three.js chunk.
import handData from '../assets/hand-mesh.json';
import type { BraceletFit } from './wrist-geometry';
import { handView } from './hand-view';
import {
  TAU, HAND_PROFILE_ROWS, handMeshData, handBandProfiles, bandPoint, bandStartAngle,
} from './hand-geometry';

type Vec3 = [number, number, number];

export interface HandCanvasInput {
  fit: BraceletFit;
  texture: HTMLCanvasElement;
  yaw: number;
  pitch: number;
  zoom: number;
  skin: string;
  baseColor: string;
  width?: number;
  height?: number;
}

interface Camera {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  f: number;
  W: number;
  H: number;
  cx: number;
  cy: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const LIGHT = norm([-5, 8, 9]);

function makeCamera(fit: BraceletFit, yaw: number, pitch: number, zoom: number, W: number, H: number): Camera {
  const view = handView(fit.wrist.circumferenceCm, zoom);
  const target: Vec3 = [0, view.targetY, 0];
  const elev = -pitch;
  const d = view.distance;
  const pos: Vec3 = [
    target[0] + d * Math.sin(yaw) * Math.cos(elev),
    target[1] + d * Math.sin(elev),
    target[2] + d * Math.cos(yaw) * Math.cos(elev),
  ];
  const forward = norm(sub(target, pos));
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const f = (H / 2) / Math.tan((view.fovDeg * Math.PI) / 360);
  return { pos, right, up, forward, f, W, H, cx: W / 2, cy: H / 2 };
}

function project(p: Vec3, c: Camera): { x: number; y: number; z: number } {
  const v = sub(p, c.pos);
  const z = dot(v, c.forward);
  const inv = c.f / Math.max(0.05, z);
  return { x: c.cx + dot(v, c.right) * inv, y: c.cy - dot(v, c.up) * inv, z };
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const v = parseInt(full, 16);
  return isNaN(v) ? [217, 169, 133] : [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
const rgb = (r: number, g: number, b: number, a = 1) =>
  `rgba(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(0, Math.min(255, Math.round(g)))},${Math.max(0, Math.min(255, Math.round(b)))},${a})`;

function shade(color: [number, number, number], factor: number): string {
  return rgb(color[0] * factor, color[1] * factor, color[2] * factor);
}

const normalsCache = new Map<number, Float32Array>();
function vertexNormals(wristCm: number, p: number[]): Float32Array {
  const cached = normalsCache.get(wristCm);
  if (cached) return cached;
  const n = new Float32Array(p.length);
  const idx = handData.indices;
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
    const A: Vec3 = [p[a], p[a + 1], p[a + 2]], B: Vec3 = [p[b], p[b + 1], p[b + 2]], C: Vec3 = [p[c], p[c + 1], p[c + 2]];
    const fn = cross(sub(B, A), sub(C, A));
    for (const off of [a, b, c]) { n[off] += fn[0]; n[off + 1] += fn[1]; n[off + 2] += fn[2]; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const v = norm([n[i], n[i + 1], n[i + 2]]);
    n[i] = v[0]; n[i + 1] = v[1]; n[i + 2] = v[2];
  }
  normalsCache.set(wristCm, n);
  return n;
}

const texCache = new WeakMap<HTMLCanvasElement, ImageData>();
function texturePixels(canvas: HTMLCanvasElement): ImageData | null {
  const cached = texCache.get(canvas);
  if (cached) return cached;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || !canvas.width || !canvas.height) return null;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    texCache.set(canvas, data);
    return data;
  } catch { return null; }
}

interface DrawItem {
  depth: number;
  kind: 'tri' | 'quad' | 'line';
  pts: { x: number; y: number }[];
  fill?: string;
  stroke?: string;
  width?: number;
}

/** Render the hand, wrist and bracelet into a 900×720 Canvas2D surface. */
export function drawHandScene(canvas: HTMLCanvasElement, input: HandCanvasInput): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const W = input.width ?? 900, H = input.height ?? 720;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  ctx.clearRect(0, 0, W, H);

  const fit = input.fit;
  const wristCm = fit.wrist.circumferenceCm;
  const cam = makeCamera(fit, input.yaw, input.pitch, input.zoom, W, H);
  const mesh = handMeshData(wristCm);
  const src = mesh.positions;
  const vn = vertexNormals(wristCm, src);
  const skin = parseHex(input.skin);
  const items: DrawItem[] = [];
  const projected: { x: number; y: number; z: number }[] = new Array(src.length / 3);
  for (let i = 0; i < projected.length; i++) {
    projected[i] = project([src[i * 3], src[i * 3 + 1], src[i * 3 + 2]], cam);
  }

  // Hand and forearm triangles, smoothly shaded from vertex normals.
  const idx = mesh.indices;
  for (let k = 0; k < idx.length; k += 3) {
    const ia = idx[k], ib = idx[k + 1], ic = idx[k + 2];
    const a = projected[ia], b = projected[ib], c = projected[ic];
    if (a.z <= 0.1 || b.z <= 0.1 || c.z <= 0.1) continue;
    let nx = (vn[ia * 3] + vn[ib * 3] + vn[ic * 3]) / 3;
    let ny = (vn[ia * 3 + 1] + vn[ib * 3 + 1] + vn[ic * 3 + 1]) / 3;
    let nz = (vn[ia * 3 + 2] + vn[ib * 3 + 2] + vn[ic * 3 + 2]) / 3;
    const center: Vec3 = [
      (src[ia * 3] + src[ib * 3] + src[ic * 3]) / 3,
      (src[ia * 3 + 1] + src[ib * 3 + 1] + src[ic * 3 + 1]) / 3,
      (src[ia * 3 + 2] + src[ib * 3 + 2] + src[ic * 3 + 2]) / 3,
    ];
    const toCam = sub(cam.pos, center);
    if (dot([nx, ny, nz], toCam) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const n = norm([nx, ny, nz]);
    const lambert = Math.max(0, dot(n, LIGHT));
    const head = Math.max(0, dot(n, norm(toCam)));
    // A camera-relative fill keeps the palm/underside views readable, like the
    // 3D scene's headlight, while the fixed key light models the silhouette.
    const fillFactor = 0.52 + 0.28 * lambert + 0.30 * head;
    const col = shade(skin, fillFactor);
    items.push({ depth: (a.z + b.z + c.z) / 3, kind: 'tri', pts: [a, b, c], fill: col, stroke: col });
  }

  // Bracelet outer surface quads, textured from the actual woven canvas.
  const rows = HAND_PROFILE_ROWS;
  const segs = 96;
  const profiles = handBandProfiles(fit, wristCm, rows);
  const start = bandStartAngle(fit);
  const tex = texturePixels(input.texture);
  const baseCol = parseHex(input.baseColor);
  const texW = input.texture.width, texH = input.texture.height;
  const pts: { x: number; y: number; z: number }[][] = [];
  for (let j = 0; j <= rows; j++) {
    pts[j] = [];
    const thetaRow: Vec3[] = [];
    for (let i = 0; i <= segs; i++) {
      const theta = start + (i / segs) * fit.coverage * TAU;
      const wp = bandPoint(profiles[j], theta, fit.thicknessCm);
      thetaRow.push(wp);
      pts[j][i] = project(wp, cam);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = pts[j][i], b = pts[j][i + 1], c = pts[j + 1][i + 1], d = pts[j + 1][i];
    if (a.z <= 0.1 || b.z <= 0.1 || c.z <= 0.1 || d.z <= 0.1) continue;
    const theta = start + ((i + 0.5) / segs) * fit.coverage * TAU;
    const p0 = bandPoint(profiles[j], theta, fit.thicknessCm);
    const p1 = bandPoint(profiles[j + 1], theta, fit.thicknessCm);
    const theta2 = theta + 0.04;
    const p2 = bandPoint(profiles[j], theta2, fit.thicknessCm);
    const nrm = norm(cross(sub(p1, p0), sub(p2, p0)));
    const center: Vec3 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
    if (dot(nrm, sub(cam.pos, center)) <= 0) continue;
    let color: [number, number, number] = baseCol;
    if (tex) {
      const tx = Math.max(0, Math.min(texW - 1, Math.floor(((j + 0.5) / rows) * texW)));
      const ty = Math.max(0, Math.min(texH - 1, Math.floor(((i + 0.5) / segs) * texH)));
      const ti = (ty * texW + tx) * 4;
      if (tex.data[ti + 3] >= 128) color = [tex.data[ti], tex.data[ti + 1], tex.data[ti + 2]];
    }
    const factor = 0.68 + 0.38 * Math.max(0, dot(nrm, LIGHT));
    const col = shade(color, factor);
    items.push({ depth: (a.z + b.z + c.z + d.z) / 4 + 0.12, kind: 'quad', pts: [a, b, c, d], fill: col, stroke: col });
  }

  // Simple closure ties hanging from the two band ends.
  const mid = profiles[Math.round(rows / 2)];
  const tieCol = rgb(baseCol[0] * 0.7 + 80, baseCol[1] * 0.7 + 70, baseCol[2] * 0.7 + 55);
  const thetaAt = (u: number) => start + u * fit.coverage * TAU;
  for (let e = 0; e < 2; e++) {
    const theta = thetaAt(e);
    const [px,, pz] = bandPoint(mid, theta, fit.thicknessCm * 0.5);
    const strands = fit.closure === 'sliding' ? 2 : 3;
    const offsets = strands === 3 ? [-fit.widthCm * 0.3, 0, fit.widthCm * 0.3] : [-fit.widthCm * 0.18, fit.widthCm * 0.18];
    for (const y0 of offsets) {
      const path: Vec3[] = [
        [px, y0, pz],
        [px * 1.01, y0 - 1.3, pz * 1.01],
        [px * 1.02, y0 - 2.9, pz * 1.01],
      ].map((p) => p as Vec3);
      const proj = path.map((p) => project(p, cam));
      if (proj.some((p) => p.z <= 0.1)) continue;
      items.push({ depth: proj[2].z - 0.2, kind: 'line', pts: proj, stroke: tieCol, width: 2.4 });
    }
  }

  items.sort((a, b) => b.depth - a.depth);
  ctx.lineJoin = 'round';
  for (const item of items) {
    if (item.kind === 'line') {
      ctx.beginPath();
      const q = item.pts[0], r = item.pts[1], t = item.pts[2];
      ctx.moveTo(q.x, q.y);
      ctx.quadraticCurveTo(r.x, r.y, t.x, t.y);
      ctx.strokeStyle = item.stroke!;
      ctx.lineWidth = item.width ?? 2;
      ctx.lineCap = 'round';
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(item.pts[0].x, item.pts[0].y);
    for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i].x, item.pts[i].y);
    ctx.closePath();
    ctx.fillStyle = item.fill!;
    ctx.fill();
    if (item.kind === 'tri') {
      ctx.strokeStyle = item.stroke!;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    } else if (item.stroke) {
      ctx.strokeStyle = item.stroke;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  }
  return true;
}
