// Dependency-free software 3D renderer for a parametric wrist/forearm section
// with the actual woven band wrapped around it. No hand anatomy is invented:
// the model is a tapered forearm with a rounded cuff end, labelled as such.
import { arcTable, armScale, pointAtArc, superellipsePoint, type BraceletFit, type WristSection } from './wrist-geometry';
import { shade } from './color';

type V = { x: number; y: number; z: number };
type P = { x: number; y: number; z: number };

interface Face {
  p: P[];
  depth: number;
  shade: number;
  kind: 'skin' | 'band' | 'edge' | 'cord';
  uv?: [number, number, number, number]; // source x, y, w, h
  color?: string;
}

export interface WristSceneOptions {
  fit: BraceletFit;
  texture: HTMLCanvasElement;
  yaw: number;
  pitch: number;
  zoom?: number;
  skin?: string;
  baseColor: string;
  showLabels?: boolean;
}

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface WristCamera {
  scale: number;
  cx: number;
  cy: number;
  armLen: number;
  yaw: number;
  pitch: number;
}

/** Camera framing depends only on the wrist section, viewport and explicit
 * zoom/angles. Bracelet width and length must never change it. */
export function wristCamera(fit: BraceletFit, W: number, H: number, zoom = 1, yaw = 0, pitch = -0.14): WristCamera {
  const armLen = Math.max(11, fit.wrist.a * 6.4);
  const spanX = fit.outer.a * 2.8;
  const scale = Math.min((H - 120) / (armLen + 2.4), (W - 150) / spanX) * clamp(zoom, 0.55, 2.4);
  return { scale, cx: W * 0.52, cy: H * 0.52, armLen, yaw, pitch };
}

export function projectWorld(cam: WristCamera, v: V): P {
  const cyaw = Math.cos(cam.yaw), syaw = Math.sin(cam.yaw);
  const cpitch = Math.cos(cam.pitch), spitch = Math.sin(cam.pitch);
  const x = v.x * cyaw - v.z * syaw;
  const z0 = v.x * syaw + v.z * cyaw;
  const y = v.y * cpitch - z0 * spitch;
  const z = v.y * spitch + z0 * cpitch;
  return { x: cam.cx + x * cam.scale, y: cam.cy - y * cam.scale, z };
}

export function drawWristScene(canvas: HTMLCanvasElement, o: WristSceneOptions) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const fit = o.fit;
  const camera = wristCamera(fit, W, H, o.zoom ?? 1, o.yaw, o.pitch);
  const yaw = o.yaw, pitch = o.pitch;
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
  const cpitch = Math.cos(pitch), spitch = Math.sin(pitch);
  const rotate = (v: V): V => {
    const x = v.x * cyaw - v.z * syaw;
    const z0 = v.x * syaw + v.z * cyaw;
    return { x, y: v.y * cpitch - z0 * spitch, z: v.y * spitch + z0 * cpitch };
  };
  const armLen = camera.armLen;
  const scale = camera.scale;
  const cx = camera.cx, cy = camera.cy;
  const project = (v: V): P => {
    const r = rotate(v);
    return { x: cx + r.x * scale, y: cy - r.y * scale, z: r.z };
  };
  const halfW = fit.widthCm / 2;
  const faces: Face[] = [];
  const light: V = { x: 0.38, y: 0.55, z: 0.74 };
  const lightLen = Math.hypot(light.x, light.y, light.z);
  light.x /= lightLen; light.y /= lightLen; light.z /= lightLen;

  function addFace(pts: V[], kind: Face['kind'], uv?: Face['uv'], color?: string, twoSided = false) {
    const cam = pts.map(rotate);
    const n = normal(cam[0], cam[1], cam[2]);
    const len = Math.hypot(n.x, n.y, n.z) || 1;
    n.x /= len; n.y /= len; n.z /= len;
    if (n.z <= 0.008) {
      if (!twoSided) return;
      n.x = -n.x; n.y = -n.y; n.z = -n.z;
    }
    const diff = Math.max(0, n.x * light.x + n.y * light.y + n.z * light.z);
    const shadeV = clamp(0.48 + 0.52 * diff, 0.36, 1.05);
    faces.push({ p: pts.map(project), depth: meanZ(cam), shade: shadeV, kind, uv, color });
  }

  const skin = o.skin ?? '#d9a985';
  const baseColor = o.baseColor;

  // The arm is drawn as a smooth silhouette with soft gradients instead of a
  // field of flat-shaded quads. The band remains true 3D geometry on top.
  const armSamples = 64, thetaSamples = 64, armEnd = 1.5;
  // Draw the limb longer than the framed area so no cut cap is visible; the
  // camera scale still uses the shorter visible span, keeping the band size.
  const drawLen = armLen * 1.8;
  const armScaleAt = (y: number) => {
    const over = y < -drawLen / 2 ? -drawLen / 2 - y : y > drawLen / 2 ? y - drawLen / 2 : 0;
    const cap = over > 0 ? Math.sqrt(Math.max(0, 1 - (over / armEnd) ** 2)) : 1;
    return armScale(y, fit.wrist.a) * cap;
  };
  const left: P[] = [], right: P[] = [];
  for (let j = 0; j <= armSamples; j++) {
    const y = -drawLen / 2 - armEnd + (j / armSamples) * (drawLen + armEnd * 2);
    const k = armScaleAt(y);
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < thetaSamples; i++) {
      const p = superellipsePoint((i / thetaSamples) * TAU, fit.wrist);
      const q = project({ x: p.x * k, y, z: p.z * k });
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
    }
    const center = project({ x: 0, y, z: 0 });
    left.push({ x: minX, y: center.y, z: 0 });
    right.push({ x: maxX, y: center.y, z: 0 });
  }
  const armPath = new Path2D();
  armPath.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) armPath.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) armPath.lineTo(right[i].x, right[i].y);
  armPath.closePath();
  const armMinX = Math.min(...left.map((p) => p.x));
  const armMaxX = Math.max(...right.map((p) => p.x));
  const armTopY = Math.min(...left.map((p) => p.y));
  const armBottomY = Math.max(...left.map((p) => p.y));

  // Band surfaces. Equal-arc sampling keeps the woven texture proportional.
  const innerTable = arcTable(fit.inner);
  const bandSegs = 72, bandRows = 9;
  const gapFrac = 1 - fit.coverage;
  // The closure gap sits at the back (-z, theta = 3π/2), so the front view is
  // continuous and the underside view shows the opening.
  const start = 0.75 + gapFrac / 2;
  const bandPoint = (theta: number, y: number, outer: boolean): V => {
    const sec = outer ? fit.outer : fit.inner;
    const p = superellipsePoint(theta, sec);
    const k = armScale(y, fit.wrist.a);
    return { x: p.x * k, y, z: p.z * k };
  };
  for (let j = 0; j < bandRows; j++) {
    const y0 = -halfW + (j / bandRows) * fit.widthCm;
    const y1 = -halfW + ((j + 1) / bandRows) * fit.widthCm;
    for (let i = 0; i < bandSegs; i++) {
      const u0 = i / bandSegs, u1 = (i + 1) / bandSegs;
      const t0 = start + u0 * fit.coverage, t1 = start + u1 * fit.coverage;
      const a = pointAtArc(fit.inner, innerTable, t0 % 1).theta;
      const b = pointAtArc(fit.inner, innerTable, t1 % 1).theta;
      addFace([
        bandPoint(a, y0, true),
        bandPoint(a, y1, true),
        bandPoint(b, y1, true),
        bandPoint(b, y0, true),
      ], 'band', [
        (j / bandRows) * o.texture.width,
        u0 * o.texture.height,
        o.texture.width / bandRows,
        (u1 - u0) * o.texture.height,
      ]);
    }
  }

  // Inner surface. Mostly hidden by the arm, but visible through the closure
  // opening so the band reads as a real sleeve rather than a decal.
  for (let j = 0; j < bandRows; j++) {
    const y0 = -halfW + (j / bandRows) * fit.widthCm;
    const y1 = -halfW + ((j + 1) / bandRows) * fit.widthCm;
    for (let i = 0; i < bandSegs; i++) {
      const u0 = i / bandSegs, u1 = (i + 1) / bandSegs;
      const a = pointAtArc(fit.inner, innerTable, (start + u0 * fit.coverage) % 1).theta;
      const b = pointAtArc(fit.inner, innerTable, (start + u1 * fit.coverage) % 1).theta;
      addFace([bandPoint(a, y0, false), bandPoint(b, y0, false), bandPoint(b, y1, false), bandPoint(a, y1, false)], 'edge', undefined, shade(baseColor, -0.34), true);
    }
  }

  // Thickness walls along the two long edges and the two closure ends.
  for (let j = 0; j < bandRows; j++) {
    const y0 = -halfW + (j / bandRows) * fit.widthCm;
    const y1 = -halfW + ((j + 1) / bandRows) * fit.widthCm;
    for (const edge of [0, 1]) {
      for (let i = 0; i < bandSegs; i++) {
        const u0 = i / bandSegs, u1 = (i + 1) / bandSegs;
        const a = pointAtArc(fit.inner, innerTable, (start + u0 * fit.coverage) % 1).theta;
        const b = pointAtArc(fit.inner, innerTable, (start + u1 * fit.coverage) % 1).theta;
        const yy = edge ? y1 : y0;
        addFace([bandPoint(a, yy, false), bandPoint(a, yy, true), bandPoint(b, yy, true), bandPoint(b, yy, false)], 'edge', undefined, shade(baseColor, edge ? 0.16 : -0.04));
      }
    }
  }
  for (const edge of [0, 1]) {
    const u = edge ? 1 : 0;
    const theta = pointAtArc(fit.inner, innerTable, (start + u * fit.coverage) % 1).theta;
    for (let j = 0; j < bandRows; j++) {
      const y0 = -halfW + (j / bandRows) * fit.widthCm;
      const y1 = -halfW + ((j + 1) / bandRows) * fit.widthCm;
      addFace([bandPoint(theta, y0, false), bandPoint(theta, y1, false), bandPoint(theta, y1, true), bandPoint(theta, y0, true)], 'edge', undefined, shade(baseColor, 0.08));
    }
  }

  // Overlap is shown as a raised end, not silently squeezed into the wrist.
  if (fit.overlapCm > 0.05) {
    const ov = Math.min(0.35, fit.overlapCm / Math.max(0.001, fit.wearableCircumferenceCm));
    const flapOuter = { ...fit.outer, a: fit.outer.a + fit.thicknessCm * 1.15, b: fit.outer.b + fit.thicknessCm * 1.15 };
    const rows = 4;
    for (let j = 0; j < rows; j++) {
      const y0 = -halfW + (j / rows) * fit.widthCm;
      const y1 = -halfW + ((j + 1) / rows) * fit.widthCm;
      for (let i = 0; i < 12; i++) {
        const u0 = i / 12, u1 = (i + 1) / 12;
        const t0 = start + u0 * ov, t1 = start + u1 * ov;
        const a = pointAtArc(fit.inner, innerTable, t0 % 1).theta;
        const b = pointAtArc(fit.inner, innerTable, t1 % 1).theta;
        const p0 = superellipsePoint(a, flapOuter), p1 = superellipsePoint(b, flapOuter);
        addFace([
          { x: p0.x, y: y0, z: p0.z }, { x: p0.x, y: y1, z: p0.z },
          { x: p1.x, y: y1, z: p1.z }, { x: p1.x, y: y0, z: p1.z },
        ], 'band', [
          (j / rows) * o.texture.width,
          u0 * o.texture.height,
          o.texture.width / rows,
          (u1 - u0) * o.texture.height,
        ]);
      }
    }
  }

  // Background: warm linen with a soft light behind the wrist.
  const bg = ctx.createRadialGradient(W * 0.42, H * 0.38, 20, W * 0.5, H * 0.55, W * 0.8);
  bg.addColorStop(0, '#fbf7ef');
  bg.addColorStop(0.62, '#eee7d9');
  bg.addColorStop(1, '#d3c9b8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // Soft floor shadow.
  ctx.save();
  ctx.translate(cx, cy + armLen * scale * 0.42);
  ctx.scale(1, 0.28);
  const shadow = ctx.createRadialGradient(0, 0, 4, 0, 0, Math.max(40, fit.outer.a * scale * 1.5));
  shadow.addColorStop(0, 'rgba(40,32,20,.22)');
  shadow.addColorStop(1, 'rgba(40,32,20,0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(40, fit.outer.a * scale * 1.5), 0, TAU);
  ctx.fill();
  ctx.restore();

  // Smooth skin silhouette with a soft key light and ambient shading.
  const skinGrad = ctx.createLinearGradient(armMinX, 0, armMaxX, 0);
  skinGrad.addColorStop(0, shade(skin, -0.16));
  skinGrad.addColorStop(0.24, shade(skin, 0.1));
  skinGrad.addColorStop(0.58, skin);
  skinGrad.addColorStop(1, shade(skin, -0.2));
  ctx.fillStyle = skinGrad;
  ctx.fill(armPath);
  ctx.save();
  ctx.clip(armPath);
  const vertical = ctx.createLinearGradient(0, armTopY, 0, armBottomY);
  vertical.addColorStop(0, 'rgba(255,255,255,.12)');
  vertical.addColorStop(0.32, 'rgba(255,255,255,0)');
  vertical.addColorStop(0.78, 'rgba(70,35,25,0)');
  vertical.addColorStop(1, 'rgba(70,35,25,.16)');
  ctx.fillStyle = vertical;
  ctx.fillRect(armMinX, armTopY, armMaxX - armMinX, armBottomY - armTopY);
  // Soft wrist crease and band contact shadow.
  const bandTop = project({ x: 0, y: -halfW, z: 0 }).y;
  const bandBottom = project({ x: 0, y: halfW, z: 0 }).y;
  const contact = ctx.createLinearGradient(0, bandTop - 8, 0, bandBottom + 8);
  contact.addColorStop(0, 'rgba(72,38,26,0)');
  contact.addColorStop(0.25, 'rgba(72,38,26,.2)');
  contact.addColorStop(0.75, 'rgba(72,38,26,.2)');
  contact.addColorStop(1, 'rgba(72,38,26,0)');
  ctx.fillStyle = contact;
  ctx.fillRect(armMinX, bandTop - 8, armMaxX - armMinX, bandBottom - bandTop + 16);
  // A subtle warm highlight down the left third.
  const hi = ctx.createLinearGradient(armMinX, 0, armMinX + (armMaxX - armMinX) * 0.55, 0);
  hi.addColorStop(0, 'rgba(255,245,230,.16)');
  hi.addColorStop(1, 'rgba(255,245,230,0)');
  ctx.fillStyle = hi;
  ctx.fillRect(armMinX, armTopY, armMaxX - armMinX, armBottomY - armTopY);
  ctx.restore();
  // Soft outline keeps the silhouette readable on the linen background.
  ctx.strokeStyle = 'rgba(115,72,52,.18)';
  ctx.lineWidth = 1;
  ctx.stroke(armPath);

  // Fine skin grain, deterministic so repeated frames do not shimmer.
  ctx.save();
  ctx.clip(armPath);
  const grain = ctx.createPattern(skinGrain(), 'repeat');
  if (grain) {
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = grain;
    ctx.fillRect(armMinX, armTopY, armMaxX - armMinX, armBottomY - armTopY);
    ctx.globalAlpha = 1;
  }
  // Let the forearm emerge from the linen instead of showing two cut caps.
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, '#fbf7ef');
  fade.addColorStop(0.12, 'rgba(251,247,239,0)');
  fade.addColorStop(0.86, 'rgba(211,201,184,0)');
  fade.addColorStop(1, '#d3c9b8');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  faces.sort((a, b) => a.depth - b.depth);
  const path = (p: P[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
    ctx.closePath();
  };
  for (const f of faces) {
    if (f.kind === 'band' && f.uv) {
      const [sx, sy, sw, sh] = f.uv;
      const p = f.p;
      ctx.save();
      path(p);
      ctx.clip();
      const dx = p[1].x - p[0].x, dy = p[1].y - p[0].y;
      const ex = p[3].x - p[0].x, ey = p[3].y - p[0].y;
      ctx.transform(dx / Math.max(1, sw), dy / Math.max(1, sw), ex / Math.max(1, sh), ey / Math.max(1, sh), p[0].x, p[0].y);
      ctx.drawImage(o.texture, sx, sy, Math.max(1, sw), Math.max(1, sh), 0, 0, Math.max(1, sw) + 0.5, Math.max(1, sh) + 0.5);
      ctx.restore();
      path(p);
      ctx.fillStyle = `rgba(24,16,10,${clamp((1 - f.shade) * 0.62, 0, 0.48).toFixed(3)})`;
      ctx.fill();
    } else {
      path(f.p);
      const c = f.color ?? '#d7a984';
      ctx.fillStyle = shade(c, (f.shade - 0.75) * 0.9);
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 0.45;
      ctx.stroke();
    }
  }

  // Closure ties at the two band ends.
  drawTies(ctx, o, project, fit, start, innerTable, halfW);

  if (o.showLabels !== false) drawLabels(ctx, o, W, H, scale, project, fit);
}

function normal(a: P, b: P, c: P): V {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  return { x: uy * vz - uz * vy, y: uz * vx - ux * vz, z: ux * vy - uy * vx };
}
function meanZ(p: P[]) { return p.reduce((s, v) => s + v.z, 0) / p.length; }

let grainCanvas: HTMLCanvasElement | null = null;
function skinGrain(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const ctx = c.getContext('2d')!;
  let seed = 0x9e3779b9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 520; i++) {
    const light = rnd() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,245,230,.5)' : 'rgba(90,50,35,.35)';
    ctx.fillRect(rnd() * 96, rnd() * 96, 1, rnd() > 0.85 ? 2 : 1);
  }
  grainCanvas = c;
  return c;
}

function drawTies(
  ctx: CanvasRenderingContext2D,
  o: WristSceneOptions,
  project: (v: V) => P,
  fit: BraceletFit,
  start: number,
  table: ReturnType<typeof arcTable>,
  halfW: number,
) {
  const ends = [start, start + fit.coverage];
  const color = o.baseColor;
  const under = 'rgba(255,246,226,.4)';
  for (let e = 0; e < 2; e++) {
    const theta = pointAtArc(fit.inner, table, ends[e] % 1).theta;
    const p = superellipsePoint(theta, fit.inner);
    ctx.lineCap = 'round';
    if (o.fit.closureTieCm <= 0) continue;
    const center = project({ x: p.x, y: 0, z: p.z });
    ctx.fillStyle = shade(color, 0.08);
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, 5, 3.5, 0, 0, TAU);
    ctx.fill();
    if (e === 0 && fit.closure === 'loop') {
      const c = project({ x: p.x, y: -2.7, z: p.z });
      ctx.strokeStyle = under;
      ctx.lineWidth = Math.max(3.2, o.fit.thicknessCm * 12);
      ctx.beginPath(); ctx.ellipse(center.x, (center.y + c.y) / 2, 10, Math.max(13, (c.y - center.y) / 2), 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.8, o.fit.thicknessCm * 9);
      ctx.beginPath(); ctx.ellipse(center.x, (center.y + c.y) / 2, 9, Math.max(12, (c.y - center.y) / 2), 0, 0, TAU); ctx.stroke();
      continue;
    }
    const strands = fit.closure === 'sliding' ? 2 : 3;
    const ys = strands === 3 ? [-halfW * 0.55, 0, halfW * 0.55] : [-halfW * 0.3, halfW * 0.3];
    for (let k = 0; k < strands; k++) {
      const y0 = ys[k];
      const a = project({ x: p.x, y: y0, z: p.z });
      const b = project({ x: p.x, y: y0 - 1.4, z: p.z });
      const c = project({ x: p.x, y: y0 - 2.7, z: p.z });
      const off = (k - (strands - 1) / 2) * 1.6;
      const w = Math.max(1.6, o.fit.thicknessCm * 9);
      ctx.strokeStyle = under;
      ctx.lineWidth = w + 2.2;
      ctx.beginPath(); ctx.moveTo(a.x + off * 0.3, a.y); ctx.quadraticCurveTo(b.x + off, b.y, c.x + off * 1.6, c.y); ctx.stroke();
      ctx.strokeStyle = k === Math.floor(strands / 2) ? color : shade(color, -0.1);
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(a.x + off * 0.3, a.y); ctx.quadraticCurveTo(b.x + off, b.y, c.x + off * 1.6, c.y); ctx.stroke();
    }
    if (fit.closure === 'sliding') {
      ctx.fillStyle = shade(color, 0.1);
      ctx.beginPath(); ctx.ellipse(center.x, center.y - 2.7, 7, 4.5, 0, 0, TAU); ctx.fill();
    }
  }
}

function drawLabels(
  ctx: CanvasRenderingContext2D,
  o: WristSceneOptions,
  W: number,
  H: number,
  scale: number,
  project: (v: V) => P,
  fit: BraceletFit,
) {
  const ink = '#3f3a30';
  ctx.save();
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.2;
  // Width bracket at the front of the band.
  const top = project({ x: fit.outer.a + 0.35, y: -fit.widthCm / 2, z: 0 });
  const bot = project({ x: fit.outer.a + 0.35, y: fit.widthCm / 2, z: 0 });
  const x = Math.max(18, Math.min(top.x, bot.x) - 14);
  ctx.beginPath();
  ctx.moveTo(x, top.y); ctx.lineTo(x, bot.y);
  ctx.moveTo(x - 5, top.y); ctx.lineTo(x + 5, top.y);
  ctx.moveTo(x - 5, bot.y); ctx.lineTo(x + 5, bot.y);
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillText(`${fit.widthCm.toFixed(1)} cm`, x - 8, (top.y + bot.y) / 2);
  // Coverage / closure note.
  ctx.textAlign = 'left';
  const note = fit.status === 'long'
    ? `Woven ${fit.wovenCm.toFixed(1)} cm · overlaps ${fit.overlapCm.toFixed(1)} cm`
    : fit.status === 'short'
      ? `Woven ${fit.wovenCm.toFixed(1)} cm · ${fit.gapCm.toFixed(1)} cm gap (too short)`
      : `Woven ${fit.wovenCm.toFixed(1)} cm · ${fit.gapCm.toFixed(1)} cm closure gap`;
  ctx.fillText(note, 18, H - 30);
  // Scale bar, one centimetre.
  ctx.beginPath();
  ctx.moveTo(18, H - 14); ctx.lineTo(18 + scale, H - 14);
  ctx.moveTo(18, H - 19); ctx.lineTo(18, H - 9);
  ctx.moveTo(18 + scale, H - 19); ctx.lineTo(18 + scale, H - 9);
  ctx.stroke();
  ctx.fillText('1 cm', 24 + scale, H - 12);
  ctx.restore();
}
