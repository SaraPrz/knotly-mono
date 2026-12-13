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

export function drawWristScene(canvas: HTMLCanvasElement, o: WristSceneOptions) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const fit = o.fit;
  const zoom = clamp(o.zoom ?? 1, 0.55, 2.4);
  const armLen = Math.max(11, fit.widthCm * 2 + 7);
  const halfW = fit.widthCm / 2;
  const yaw = o.yaw, pitch = o.pitch;
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
  const cpitch = Math.cos(pitch), spitch = Math.sin(pitch);
  const rotate = (v: V): V => {
    const x = v.x * cyaw - v.z * syaw;
    const z0 = v.x * syaw + v.z * cyaw;
    return { x, y: v.y * cpitch - z0 * spitch, z: v.y * spitch + z0 * cpitch };
  };
  const spanX = Math.max(fit.outer.a * 2.8, fit.widthCm * 0.8 + 3.2);
  const scale = Math.min((H - 120) / (armLen + 2.4), (W - 150) / spanX) * zoom;
  const cx = W * 0.52, cy = H * 0.52;
  const project = (v: V): P => {
    const r = rotate(v);
    return { x: cx + r.x * scale, y: cy - r.y * scale, z: r.z };
  };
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

  const skin = o.skin ?? '#d7a984';
  const baseColor = o.baseColor;

  // Forearm / wrist surface. The band sits at y = 0; the arm is slightly
  // narrower at the wrist and widens toward the forearm.
  const rings = 26, segs = 54;
  const yAt = (i: number) => -armLen / 2 + (i / rings) * armLen;
  const skinPoint = (theta: number, y: number): V => {
    const s = fit.wrist;
    const p = superellipsePoint(theta, s);
    const k = armScale(y, s.a);
    return { x: p.x * k, y, z: p.z * k };
  };
  for (let j = 0; j < rings; j++) {
    const y0 = yAt(j), y1 = yAt(j + 1);
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * TAU, t1 = ((i + 1) / segs) * TAU;
      addFace([skinPoint(t0, y0), skinPoint(t0, y1), skinPoint(t1, y1), skinPoint(t1, y0)], 'skin', undefined, skin);
    }
  }
  // Flat cuff at the hand side. This is deliberately a forearm section, not a
  // fabricated hand, so a clean cut end is more honest than modelled fingers.
  const endY = -armLen / 2;
  const endCenter: V = { x: 0, y: endY, z: 0 };
  for (let i = 0; i < segs; i++) {
    const t0 = (i / segs) * TAU, t1 = ((i + 1) / segs) * TAU;
    const p0 = skinPoint(t0, endY), p1 = skinPoint(t1, endY);
    addFace([endCenter, p0, p1], 'skin', undefined, shade(skin, -0.06));
  }
  // Flat forearm end cap.
  const capY = armLen / 2;
  const capCenter: V = { x: 0, y: capY, z: 0 };
  for (let i = 0; i < segs; i++) {
    const t0 = (i / segs) * TAU, t1 = ((i + 1) / segs) * TAU;
    const p0 = skinPoint(t0, capY), p1 = skinPoint(t1, capY);
    addFace([capCenter, p1, p0], 'skin', undefined, shade(skin, -0.08));
  }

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
        addFace([bandPoint(a, yy, false), bandPoint(a, yy, true), bandPoint(b, yy, true), bandPoint(b, yy, false)], 'edge', undefined, shade(baseColor, -0.08));
      }
    }
  }
  for (const edge of [0, 1]) {
    const u = edge ? 1 : 0;
    const theta = pointAtArc(fit.inner, innerTable, (start + u * fit.coverage) % 1).theta;
    for (let j = 0; j < bandRows; j++) {
      const y0 = -halfW + (j / bandRows) * fit.widthCm;
      const y1 = -halfW + ((j + 1) / bandRows) * fit.widthCm;
      addFace([bandPoint(theta, y0, false), bandPoint(theta, y1, false), bandPoint(theta, y1, true), bandPoint(theta, y0, true)], 'edge', undefined, shade(baseColor, -0.12));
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

  // Background.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#f7f3ea');
  bg.addColorStop(1, '#d9d2c3');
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
  for (let e = 0; e < 2; e++) {
    const theta = pointAtArc(fit.inner, table, ends[e] % 1).theta;
    const p = superellipsePoint(theta, fit.inner);
    const y = -halfW;
    const a = project({ x: p.x, y, z: p.z });
    const b = project({ x: p.x, y: y - 1.4, z: p.z });
    const c = project({ x: p.x, y: y - 2.7, z: p.z });
    ctx.lineCap = 'round';
    if (o.fit.closureTieCm <= 0) continue;
    if (e === 0 && fit.closure === 'loop') {
      // A loop closure: one loop at the first end, loose ends at the other.
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.6, o.fit.thicknessCm * 10);
      ctx.beginPath();
      ctx.ellipse(a.x, (a.y + c.y) / 2, 9, Math.max(12, (c.y - a.y) / 2), 0, 0, TAU);
      ctx.stroke();
      continue;
    }
    const strands = fit.closure === 'sliding' ? 2 : 3;
    for (let k = 0; k < strands; k++) {
      const off = (k - (strands - 1) / 2) * 2.2;
      ctx.strokeStyle = k === Math.floor(strands / 2) ? color : shade(color, -0.12);
      ctx.lineWidth = Math.max(1.4, o.fit.thicknessCm * 9);
      ctx.beginPath();
      ctx.moveTo(a.x + off * 0.3, a.y);
      ctx.quadraticCurveTo(b.x + off, b.y, c.x + off * 1.6, c.y);
      ctx.stroke();
    }
    if (fit.closure === 'sliding') {
      ctx.fillStyle = shade(color, 0.08);
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 6, 4, 0, 0, TAU);
      ctx.fill();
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
