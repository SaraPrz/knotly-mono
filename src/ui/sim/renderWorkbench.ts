// Procedural overhead workbench renderer (Canvas 2D). Draws a softly lit craft
// table/clipboard, realistic multi-layer thread strokes with fibre/highlight
// and contact shadows, the project's actual pattern growing from the top,
// inactive working threads, and a continuous parametric half-hitch path that
// can be sampled at any film time for playback or timeline scrubbing.
import { hexToRgb, mixHex, relLuminance, shade } from '../../core/color';
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const colorGap = (a: string, b: string) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) / (255 * Math.sqrt(3));
};
import type { Lang } from '../../core/instructions';
import { knotThreadContext, rowTransitionContext } from '../../core/instruction-model';
import { buildKnotFilm, filmCaption, hitchState, sampleSim, type KnotFilm } from '../../core/weaving-sim';
import type { Plan } from '../../core/types';

export const SIM_COL_W = 64;
export const SIM_ROW_H = 58;
export const SIM_MARGIN_X = 90;
export const SIM_BASE_TOP = 94;
export const SIM_ROW1_Y = 184;
export const SIM_BOTTOM_PAD = 154;

export interface WorkbenchLayout {
  cols: number;
  rows: number;
  colW: number;
  rowH: number;
  worldW: number;
  worldH: number;
  board: { x: number; y: number; w: number; h: number };
  tape: { x: number; y: number; w: number; h: number };
  baseTop: number;
  baseEnd: number;
  firstRowY: number;
  x: (col: number) => number;
  y: (row: number) => number;
  centerX: number;
  centerY: number;
}

export function makeWorkbenchLayout(plan: Plan): WorkbenchLayout {
  const cols = Math.max(1, plan.cols);
  const rows = Math.max(1, plan.rows);
  const worldW = Math.max(392, SIM_MARGIN_X * 2 + cols * SIM_COL_W);
  const firstRowY = SIM_ROW1_Y;
  const baseEnd = firstRowY + (rows - 1) * SIM_ROW_H + 124;
  const board = { x: 20, y: 20, w: worldW - 40, h: baseEnd + 58 - 20 };
  const tape = { x: SIM_MARGIN_X - 18, y: SIM_BASE_TOP - 26, w: cols * SIM_COL_W + 36, h: 30 };
  const x = (col: number) => SIM_MARGIN_X + (Math.max(1, Math.min(cols, col)) - 0.5) * SIM_COL_W;
  const y = (row: number) => firstRowY + (Math.max(1, Math.min(rows, row)) - 1) * SIM_ROW_H;
  return {
    cols, rows, colW: SIM_COL_W, rowH: SIM_ROW_H, worldW,
    worldH: board.y + board.h + 18,
    board, tape, baseTop: SIM_BASE_TOP, baseEnd, firstRowY, x, y,
    centerX: worldW / 2, centerY: (board.y + board.y + board.h) / 2,
  };
}

export interface SimCamera {
  scale: number;
  cx: number;
  cy: number;
  back?: boolean;
}

export interface SimCameraRequest {
  mode: 'closeup' | 'workbench';
  zoom: number;
  panX: number;
  panY: number;
  back: boolean;
}

export function simCameraTarget(layout: WorkbenchLayout, focus: { x: number; y: number }, req: SimCameraRequest, width: number, height: number): { scale: number; cx: number; cy: number } {
  if (req.mode === 'workbench') {
    const pad = 12;
    const fit = Math.min((width - pad * 2) / layout.worldW, (height - pad * 2) / layout.worldH);
    const scale = Math.max(0.05, fit * Math.max(0.7, Math.min(1.5, req.zoom)));
    return { scale, cx: layout.centerX + req.panX / scale, cy: layout.centerY + req.panY / scale };
  }
  // Close-up: fewer neighbouring columns/rows so the active loop is large and
  // legible on phones, while keeping enough context to read the row/base.
  const showCols = Math.min(layout.cols, 4) + 0.55;
  const showRows = 3.25;
  const fitW = width / (showCols * layout.colW + 64);
  const fitH = height / (showRows * layout.rowH + 94);
  const scale = Math.max(0.55, Math.min(3.0, Math.min(fitW, fitH) * req.zoom));
  const halfW = width / (2 * scale), halfH = height / (2 * scale);
  let cx = focus.x + req.panX / scale;
  if (halfW * 2 >= layout.worldW - 24) cx = layout.worldW / 2;
  else cx = Math.max(12 + halfW, Math.min(layout.worldW - 12 - halfW, cx));
  let cy = focus.y + req.panY / scale;
  if (halfH * 2 >= layout.board.h) cy = layout.board.y + layout.board.h / 2;
  else cy = Math.max(layout.board.y + Math.min(110, halfH * 0.45), Math.min(layout.board.y + layout.board.h - halfH * 0.5, cy));
  return { scale, cx, cy };
}

type Pt = [number, number];
interface CP { x: number; y: number; back: boolean; }

// Half-hitch control points in local units relative to the base string.
// The topology is identical for both directions; x is mirrored for backward
// half-hitches. Front/back flags drive real occlusion against the base string.
const HITCH_LOOSE: CP[] = [
  { x: -0.78, y: 0.42, back: false },
  { x: -0.48, y: 0.34, back: false },
  { x: -0.20, y: 0.26, back: false },
  { x: 0.08, y: 0.18, back: false },
  { x: 0.46, y: 0.08, back: false },
  { x: 0.66, y: -0.10, back: false },
  { x: 0.58, y: -0.26, back: true },
  { x: 0.16, y: -0.32, back: true },
  { x: -0.34, y: -0.28, back: true },
  { x: -0.56, y: -0.10, back: false },
  { x: -0.48, y: 0.10, back: false },
  { x: -0.16, y: 0.18, back: false },
  { x: 0.18, y: 0.08, back: false },
  { x: 0.39, y: -0.14, back: false },
  { x: 0.58, y: -0.40, back: false },
  { x: 0.86, y: -0.48, back: false },
];
const HITCH_TIGHT: CP[] = [
  { x: -0.68, y: 0.24, back: false },
  { x: -0.42, y: 0.20, back: false },
  { x: -0.20, y: 0.14, back: false },
  { x: -0.02, y: 0.08, back: false },
  { x: 0.18, y: 0.05, back: false },
  { x: 0.27, y: -0.02, back: false },
  { x: 0.21, y: -0.10, back: true },
  { x: 0.06, y: -0.13, back: true },
  { x: -0.12, y: -0.11, back: true },
  { x: -0.22, y: -0.04, back: false },
  { x: -0.20, y: 0.04, back: false },
  { x: -0.08, y: 0.08, back: false },
  { x: 0.08, y: 0.04, back: false },
  { x: 0.18, y: -0.04, back: false },
  { x: 0.26, y: -0.14, back: false },
  { x: 0.44, y: -0.18, back: false },
];

export function catmull(points: Pt[], per = 11): Pt[] {
  if (points.length < 2) return points.slice();
  const p = [points[0], ...points, points[points.length - 1]];
  const out: Pt[] = [];
  for (let i = 1; i < p.length - 2; i++) {
    const p0 = p[i - 1], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2];
    for (let j = 0; j < per; j++) {
      const u = j / per, u2 = u * u, u3 = u2 * u;
      out.push([
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
      ]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function strokePath(ctx: CanvasRenderingContext2D, pts: Pt[], color: string, width: number, opts: {
  behind?: boolean; alpha?: number; shadow?: boolean; dash?: number; halo?: string; fibre?: boolean; taper?: boolean; highlight?: boolean;
} = {}) {
  if (pts.length < 2) return;
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0.01) return;
  const light = relLuminance(color) > 0.44;
  const halo = opts.halo ?? (light ? 'rgba(48,30,16,.62)' : 'rgba(255,248,236,.68)');
  const bodyDark = shade(color, opts.behind ? -0.15 : -0.13);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); };
  // Soft contact shadow painted with canvas shadow blur so threads sit on the
  // board rather than looking pasted on top.
  if (opts.shadow && !opts.behind) {
    ctx.save();
    ctx.shadowColor = 'rgba(42,25,11,.34)';
    ctx.shadowBlur = Math.max(1.8, width * 0.42);
    ctx.shadowOffsetX = width * 0.12;
    ctx.shadowOffsetY = Math.max(1.4, width * 0.28);
    path();
    ctx.strokeStyle = shade(color, -0.18);
    ctx.lineWidth = Math.max(1, width - 0.6);
    ctx.stroke();
    ctx.restore();
  }
  // Tasteful optional glow when working/base colours are similar.
  if (opts.highlight) {
    ctx.save();
    path();
    ctx.strokeStyle = 'rgba(255,197,112,.56)';
    ctx.lineWidth = width + Math.max(6.5, width * 0.72);
    ctx.stroke();
    path();
    ctx.strokeStyle = 'rgba(255,231,184,.52)';
    ctx.lineWidth = width + Math.max(3.2, width * 0.34);
    ctx.stroke();
    ctx.restore();
  }
  // Soft contrast halo (keeps light threads legible on cream base strings).
  path();
  ctx.strokeStyle = halo;
  ctx.lineWidth = width + Math.max(2.2, width * 0.28);
  ctx.stroke();
  // Matte cotton body.
  path();
  ctx.strokeStyle = opts.behind ? bodyDark : color;
  ctx.lineWidth = width;
  ctx.stroke();
  // Gentle lower-edge shading gives roundness without a plastic rim.
  if (!opts.behind) {
    ctx.save();
    ctx.translate(width * 0.06, width * 0.14);
    path();
    ctx.strokeStyle = 'rgba(32,19,10,.15)';
    ctx.lineWidth = Math.max(0.7, width * 0.14);
    ctx.stroke();
    ctx.restore();
  }
  // Twisted plies + fine cotton fibres (two dry, low-contrast passes).
  if (opts.fibre !== false) {
    ctx.save();
    ctx.setLineDash([Math.max(2.0, width * 0.30), Math.max(2.2, width * 0.38)]);
    ctx.lineDashOffset = opts.dash ?? 0;
    path();
    ctx.strokeStyle = light ? 'rgba(70,48,30,.14)' : 'rgba(255,250,242,.17)';
    ctx.lineWidth = Math.max(0.85, width * 0.13);
    ctx.stroke();
    ctx.setLineDash([Math.max(1.1, width * 0.15), Math.max(3.4, width * 0.48)]);
    ctx.lineDashOffset = (opts.dash ?? 0) + width * 0.55;
    path();
    ctx.strokeStyle = light ? 'rgba(255,252,246,.22)' : 'rgba(255,255,255,.11)';
    ctx.lineWidth = Math.max(0.55, width * 0.07);
    ctx.stroke();
    ctx.restore();
  }
  // Very soft matte top sheen (avoid plastic/metallic highlights).
  if (!opts.behind) {
    ctx.save();
    ctx.translate(-width * 0.08, -width * 0.12);
    path();
    ctx.strokeStyle = light ? 'rgba(255,255,255,.17)' : 'rgba(255,249,238,.20)';
    ctx.lineWidth = Math.max(0.65, width * 0.13);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export interface WovenKnotOptions {
  w?: number;
  h?: number;
  alpha?: number;
  back?: boolean;
  detailed?: boolean;
  seed?: number;
  edgeLeft?: boolean;
  edgeRight?: boolean;
}

/** Dense interlocking knot for the completed woven band. The cell fills the
 * compiled grid pitch (with a tiny overlap) so adjacent knots read as one
 * continuous cotton band instead of isolated beads. */
export function drawWovenKnot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, dir: 'R' | 'L', opts: WovenKnotOptions = {}) {
  const { w = 60, h = 48, alpha = 1, back = false, detailed = true, seed = 1, edgeLeft = false, edgeRight = false } = opts;
  if (alpha <= 0.01 || w <= 0 || h <= 0) return;
  const light = relLuminance(color) > 0.5;
  let s = (Math.imul(seed + 11, 2654435761) >>> 0) || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const r = Math.min(8.5, h * (0.16 + rnd() * 0.025), w * (0.12 + rnd() * 0.02));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + (rnd() - 0.5) * w * 0.016, y + (rnd() - 0.5) * h * 0.018);
  ctx.rotate((rnd() - 0.5) * 0.028);

  if (back) {
    // Reverse side: flatter, slightly muted weave with crossing floats visible.
    ctx.save();
    ctx.shadowColor = 'rgba(42,25,12,.26)'; ctx.shadowBlur = Math.min(5, h * 0.1); ctx.shadowOffsetY = Math.min(2.4, h * 0.06);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
    ctx.fillStyle = shade(mixHex(color, '#c8ad87', 0.16), -0.17);
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
    const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    bg.addColorStop(0, 'rgba(255,244,224,.16)'); bg.addColorStop(0.5, 'rgba(255,255,255,0)'); bg.addColorStop(1, 'rgba(35,20,10,.14)');
    ctx.fillStyle = bg; ctx.fillRect(-w / 2, -h / 2, w, h);
    // crossing float threads characteristic of the back
    ctx.strokeStyle = light ? 'rgba(88,60,38,.24)' : 'rgba(255,248,238,.22)';
    ctx.lineWidth = Math.max(1.1, h * 0.035); ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const yy = i * h * 0.24;
      ctx.beginPath();
      ctx.moveTo(-w / 2 - 1, yy + h * 0.08);
      ctx.quadraticCurveTo(0, yy - h * 0.1, w / 2 + 1, yy + h * 0.06);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(42,25,12,.16)'; ctx.lineWidth = Math.max(0.8, h * 0.025);
    for (let i = -2; i <= 2; i++) {
      const xx = i * w * 0.2;
      ctx.beginPath(); ctx.moveTo(xx, -h / 2); ctx.lineTo(xx + w * 0.03, h / 2); ctx.stroke();
    }
    ctx.restore();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
    ctx.strokeStyle = 'rgba(48,29,15,.32)'; ctx.lineWidth = Math.max(0.9, h * 0.026); ctx.stroke();
    ctx.restore();
    return;
  }

  // Soft grounded shadow so the packed knots form a band with gentle relief.
  ctx.save();
  ctx.shadowColor = 'rgba(46,27,12,.20)';
  ctx.shadowBlur = Math.min(4.5, h * 0.095 + 1);
  ctx.shadowOffsetY = Math.min(2.0, h * 0.045);
  roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fillStyle = shade(color, -0.09);
  ctx.fill();
  ctx.restore();

  // Soft matte cotton cushion with restrained shading (no plastic gradient).
  const body = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  body.addColorStop(0, shade(color, light ? 0.035 : 0.055));
  body.addColorStop(0.45, color);
  body.addColorStop(0.82, shade(color, light ? -0.045 : -0.06));
  body.addColorStop(1, shade(color, light ? -0.10 : -0.12));
  roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fillStyle = body; ctx.fill();

  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, r); ctx.clip();
  const sideSign = dir === 'R' ? 1 : -1;
  const phase = (rnd() - 0.5) * h * 0.06;
  // Broad, low-contrast thread folds that read as wrapped floss rather than
  // hard corrugated stripes.
  const folds = detailed ? 3 : 2;
  const pitch = h / folds;
  for (let i = 0; i < folds; i++) {
    const cy = -h / 2 + (i + 0.5) * pitch + phase * (i - 1) * 0.3;
    const sway = sideSign * (i % 2 ? -1 : 1) * pitch * 0.07;
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 1, cy + sway * 0.4);
    ctx.quadraticCurveTo(0, cy - sway, w / 2 + 1, cy + sway * 0.4);
    ctx.lineWidth = pitch * 0.86;
    ctx.lineCap = 'round';
    ctx.strokeStyle = i % 2 ? shade(color, light ? 0.014 : 0.026) : shade(color, light ? -0.018 : -0.024);
    ctx.stroke();
    // soft crevice between folds
    ctx.beginPath();
    ctx.moveTo(-w / 2 + r * 0.5, cy + pitch * 0.5 + sway * 0.35);
    ctx.quadraticCurveTo(0, cy + pitch * 0.56 + sway * 0.1, w / 2 - r * 0.5, cy + pitch * 0.5 + sway * 0.35);
    ctx.lineWidth = Math.max(0.85, h * 0.02);
    ctx.strokeStyle = light ? 'rgba(66,44,26,.12)' : 'rgba(24,14,8,.17)';
    ctx.stroke();
    // fine twisted-ply lines inside each fold
    for (const [off, a] of [[-0.14, light ? 0.15 : 0.10], [0.10, light ? 0.08 : 0.07], [0.22, light ? 0.07 : 0.05]] as [number, number][]) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + r * 0.7, cy + pitch * off);
      ctx.quadraticCurveTo(0, cy + pitch * (off - 0.10) - sway * 0.45, w / 2 - r * 0.7, cy + pitch * off);
      ctx.lineWidth = Math.max(0.65, h * 0.013);
      ctx.strokeStyle = off < 0
        ? (light ? `rgba(255,253,248,${a})` : `rgba(255,250,242,${a})`)
        : (light ? `rgba(66,44,26,${a})` : `rgba(20,12,7,${a})`);
      ctx.stroke();
    }
  }
  // Parallel floss strands inside the woven cushion: fine, dry, slightly
  // wavy lines that catch light like six-strand embroidery cotton.
  const strands = detailed ? 7 : 4;
  for (let i = 0; i < strands; i++) {
    const sy = -h / 2 + (i + 0.5) * (h / strands);
    const wobble = Math.sin(i * 1.9 + phase * 0.08 + (dir === 'R' ? 0 : 1.4)) * h * 0.022;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + r * 0.35, sy + wobble * 0.25);
    ctx.quadraticCurveTo(0, sy + wobble, w / 2 - r * 0.35, sy - wobble * 0.2);
    ctx.lineWidth = Math.max(0.55, h * 0.011);
    ctx.lineCap = 'round';
    ctx.strokeStyle = i % 2
      ? (light ? 'rgba(255,253,247,.20)' : 'rgba(255,250,242,.14)')
      : (light ? 'rgba(62,42,26,.09)' : 'rgba(22,13,8,.11)');
    ctx.stroke();
  }
  // Occasional tiny cross-ply marks for a hand-twisted cotton feel.
  for (let i = 0; i < (detailed ? 5 : 2); i++) {
    const fx = (rnd() - 0.5) * w * 0.64;
    const fy = (rnd() - 0.5) * h * 0.64;
    const fl = Math.max(1.8, Math.min(4.6, w * 0.05));
    ctx.strokeStyle = light ? 'rgba(62,42,26,.10)' : 'rgba(255,250,242,.10)';
    ctx.lineWidth = Math.max(0.55, h * 0.012);
    ctx.beginPath();
    ctx.moveTo(fx - fl * 0.5, fy + fl * 0.34);
    ctx.lineTo(fx + fl * 0.5, fy - fl * 0.34);
    ctx.stroke();
  }
  // Dry cotton fibres: deterministic tiny slubs, very low contrast.
  ctx.lineCap = 'round';
  for (let i = 0; i < (detailed ? 7 : 3); i++) {
    const fx = (rnd() - 0.5) * w * 0.78;
    const fy = (rnd() - 0.5) * h * 0.78;
    const fl = Math.max(1.5, w * (0.022 + rnd() * 0.032));
    ctx.strokeStyle = light ? `rgba(86,60,38,${0.07 + rnd() * 0.05})` : `rgba(255,250,242,${0.06 + rnd() * 0.05})`;
    ctx.lineWidth = Math.max(0.5, h * 0.014);
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + fl * (rnd() < 0.5 ? -1 : 1), fy + fl * 0.24);
    ctx.stroke();
  }
  // Soft daylight wash from upper-left and subtle bottom occlusion.
  const wash = ctx.createRadialGradient(-w * 0.22, -h * 0.3, 1, 0, 0, Math.max(w, h) * 0.72);
  wash.addColorStop(0, 'rgba(255,251,241,.16)');
  wash.addColorStop(0.55, 'rgba(255,255,255,0)');
  wash.addColorStop(1, 'rgba(42,24,11,.10)');
  ctx.fillStyle = wash; ctx.fillRect(-w / 2, -h / 2, w, h);
  // Subtle per-knot dye/tension variation (keeps the plan colour exact while
  // avoiding a mechanically flat tiled look).
  ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,250,238,.035)' : 'rgba(42,24,12,.035)';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  // Edge binding wraps when this knot sits on the outer edge of the band.
  if (edgeLeft || edgeRight) {
    const ex = edgeLeft ? -w / 2 + Math.max(2.8, w * 0.055) : w / 2 - Math.max(2.8, w * 0.055);
    ctx.strokeStyle = shade(color, light ? -0.13 : -0.16);
    ctx.lineWidth = Math.max(2.6, w * 0.06);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ex, -h / 2 + 1.5); ctx.lineTo(ex, h / 2 - 1.5); ctx.stroke();
    ctx.strokeStyle = light ? 'rgba(255,250,238,.20)' : 'rgba(255,250,242,.13)';
    ctx.lineWidth = Math.max(0.75, w * 0.014);
    ctx.beginPath(); ctx.moveTo(ex - 1.2, -h / 2 + 2); ctx.lineTo(ex - 1.2, h / 2 - 2); ctx.stroke();
  }
  ctx.restore();

  // Soft contour + upper-left highlight rim (matte, not glossy).
  roundRectPath(ctx, -w / 2, -h / 2, w, h, r);
  ctx.strokeStyle = light ? 'rgba(78,53,32,.25)' : 'rgba(28,17,10,.28)';
  ctx.lineWidth = Math.max(0.8, h * 0.018); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-w / 2 + r * 0.72, -h / 2 + 1.1);
  ctx.lineTo(w / 2 - r * 0.72, -h / 2 + 1.1);
  ctx.strokeStyle = light ? 'rgba(255,252,244,.20)' : 'rgba(255,248,236,.12)';
  ctx.lineWidth = Math.max(0.65, h * 0.015); ctx.stroke();
  ctx.restore();
}

export function drawKnotBead(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, dir: 'R' | 'L', scale = 1, alpha = 1, back = false, detailed = true) {
  if (scale <= 0.01 || alpha <= 0.01) return;
  drawWovenKnot(ctx, x, y, color, dir, {
    w: 52 * scale, h: 40 * scale, alpha, back, detailed, seed: Math.round(x * 13 + y * 7),
  });
}

export function drawThreadTag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, active = false, r = 11) {
  const c = hexToRgb(color);
  const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  ctx.save();
  ctx.shadowColor = 'rgba(42,26,12,.28)'; ctx.shadowBlur = 4.5; ctx.shadowOffsetY = 2.2;
  if (active) {
    ctx.beginPath(); ctx.arc(x, y, r + 2.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,246,225,.88)'; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = active ? color : '#faf1e1';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = active ? '#fff7e8' : 'rgba(122,91,58,.5)';
  ctx.lineWidth = active ? 1.8 : 1.3;
  ctx.stroke();
  if (active) {
    ctx.beginPath(); ctx.arc(x, y, r + 2.4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(168,110,58,.42)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.fillStyle = active ? (lum > 0.58 ? '#2b2018' : '#fffaf2') : (lum > 0.52 ? '#2b2018' : '#4a3222');
  ctx.font = `800 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawBaseString(ctx: CanvasRenderingContext2D, l: WorkbenchLayout, c: number, color: string, top = l.baseTop, bottom = l.baseEnd, width = 8.7) {
  const x = l.x(c);
  const sway = Math.sin(c * 1.7 + 0.5) * 1.25;
  const pts = catmull([
    [x, top],
    [x + sway * 0.25, top + (bottom - top) * 0.18],
    [x - sway * 0.3, top + (bottom - top) * 0.48],
    [x + sway * 0.25, top + (bottom - top) * 0.78],
    [x, bottom],
  ], 8);
  strokePath(ctx, pts, color, width, { shadow: false, halo: relLuminance(color) > 0.44 ? 'rgba(58,38,22,.44)' : 'rgba(255,249,238,.70)', dash: c * 5, fibre: true });
}

export function paintCraftBackground(ctx: CanvasRenderingContext2D, w: number, h: number, dpr = 1) {
  ctx.save();
  drawBackgroundScreen(ctx, w, h, getPaperPattern(ctx, dpr));
  ctx.restore();
}

/** World-space half-hitch control points reused by the preparation and
 * finishing animations so every scene shares one geometry. */
export function halfHitchWorldPoints(dir: 'f' | 'b', baseX: number, rowY: number, u: number, tighten: number): CP[] {
  const sign = dir === 'f' ? 1 : -1;
  return HITCH_LOOSE.map((loose, i) => {
    const tight = HITCH_TIGHT[i];
    return {
      x: baseX + sign * u * (loose.x + (tight.x - loose.x) * tighten),
      y: rowY + u * (loose.y + (tight.y - loose.y) * tighten),
      back: loose.back,
    };
  });
}

function tapePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const teeth = Math.max(3, Math.min(6, Math.round(h / 5)));
  const th = h / teeth;
  ctx.beginPath();
  ctx.moveTo(x + 2.2, y + 0.4);
  ctx.lineTo(x + w - 2.2, y + 0.4);
  for (let i = 0; i < teeth; i++) ctx.lineTo(x + w - (i % 2 ? 0.2 : 2.4), y + 0.4 + (i + 0.5) * th);
  ctx.lineTo(x + w - 2.2, y + h - 0.4);
  ctx.lineTo(x + 2.2, y + h - 0.4);
  for (let i = teeth - 1; i >= 0; i--) ctx.lineTo(x + (i % 2 ? 0.2 : 2.4), y + 0.4 + (i + 0.5) * th);
  ctx.closePath();
}

export function drawTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(55,35,16,.25)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2.8;
  tapePath(ctx, x, y, w, h);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(250,235,203,.93)');
  g.addColorStop(0.55, 'rgba(244,226,187,.90)');
  g.addColorStop(1, 'rgba(231,208,164,.90)');
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();
  ctx.save();
  tapePath(ctx, x, y, w, h); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.40)'; ctx.lineWidth = 0.8;
  for (let xx = x - h; xx < x + w + h; xx += 12) {
    ctx.beginPath(); ctx.moveTo(xx, y + h); ctx.lineTo(xx + h * 0.68, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(130,98,58,.14)'; ctx.lineWidth = 0.8;
  for (let yy = y + 3; yy < y + h; yy += 5) {
    ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + 0.4); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,251,238,.28)'; ctx.fillRect(x, y + 1, w, h * 0.28);
  ctx.restore();
  ctx.save();
  tapePath(ctx, x, y, w, h);
  ctx.strokeStyle = 'rgba(132,99,60,.25)'; ctx.lineWidth = 0.9; ctx.stroke();
  ctx.restore();
}

function drawWoodBoard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius = 20) {
  ctx.save();
  ctx.shadowColor = 'rgba(62,36,15,.28)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10;
  roundRectPath(ctx, x, y, w, h, radius);
  const base = ctx.createLinearGradient(x, y, x + w, y + h);
  base.addColorStop(0, '#ead7b6');
  base.addColorStop(0.45, '#dfc7a2');
  base.addColorStop(1, '#cfb189');
  ctx.fillStyle = base; ctx.fill();
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius); ctx.clip();
  // Soft daylight wash across the beech board.
  const light = ctx.createLinearGradient(x, y, x + w * 0.75, y + h);
  light.addColorStop(0, 'rgba(255,250,238,.34)'); light.addColorStop(0.48, 'rgba(255,249,236,.04)'); light.addColorStop(1, 'rgba(78,45,20,.12)');
  ctx.fillStyle = light; ctx.fillRect(x, y, w, h);
  // Long organic wood grain curves, subtle and warm.
  ctx.lineCap = 'round';
  for (let i = 0; i < Math.max(7, Math.floor(w / 34)); i++) {
    const baseX = x + ((i + 0.5) / Math.max(7, Math.floor(w / 34))) * w;
    const phase = i * 1.7;
    ctx.beginPath();
    for (let py = y - 4; py <= y + h + 4; py += 18) {
      const px = baseX + Math.sin(py * 0.017 + phase) * (5 + (i % 3) * 2.2) + Math.sin(py * 0.006 + phase * 0.5) * 3;
      if (py === y - 4) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(122,84,48,.13)' : 'rgba(122,84,48,.075)';
    ctx.lineWidth = i % 4 === 0 ? 1.15 : 0.85;
    ctx.stroke();
  }
  // A few soft cathedral grain arcs.
  ctx.strokeStyle = 'rgba(120,82,46,.08)'; ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const gy = y + h * (0.22 + i * 0.3);
    ctx.beginPath(); ctx.ellipse(x + w * (0.25 + i * 0.27), gy, w * 0.16, h * 0.055, -0.08, 0, Math.PI * 2); ctx.stroke();
  }
  // Fine matte grain speckle.
  let s = Math.imul(Math.round(x + y + w), 2246822519) >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 90; i++) {
    const px = x + rnd() * w, py = y + rnd() * h;
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,247,232,.16)' : 'rgba(90,58,30,.08)';
    ctx.fillRect(px, py, 1 + rnd() * 2.4, 0.7);
  }
  ctx.restore();
  // Beveled rim: bright upper-left, soft shaded lower-right.
  ctx.save();
  roundRectPath(ctx, x + 1.2, y + 1.2, w - 2.4, h - 2.4, radius - 1);
  ctx.strokeStyle = 'rgba(255,250,238,.38)'; ctx.lineWidth = 1.5; ctx.stroke();
  roundRectPath(ctx, x + 0.7, y + 0.7, w - 1.4, h - 1.4, radius - 0.7);
  ctx.strokeStyle = 'rgba(106,71,40,.32)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}

function drawMetalClip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(42,25,10,.32)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
  roundRectPath(ctx, x, y, w, h, 7);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#c9bfae'); g.addColorStop(0.32, '#f5efe2'); g.addColorStop(0.62, '#d7ccb9'); g.addColorStop(1, '#9b8d78');
  ctx.fillStyle = g; ctx.fill();
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 7);
  ctx.strokeStyle = 'rgba(66,48,30,.44)'; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,252,244,.55)'; ctx.fillRect(x + 6, y + 2.4, w - 12, 1.5);
  for (const dx of [-w * 0.34, w * 0.34]) {
    ctx.beginPath(); ctx.arc(x + w / 2 + dx, y + h / 2, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(72,55,38,.55)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x + w / 2 + dx - 0.7, y + h / 2 - 0.7, 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,250,238,.65)'; ctx.fill();
  }
  ctx.restore();
}

export function drawClipboard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tape?: { x: number; y: number; w: number; h: number }) {
  drawWoodBoard(ctx, x, y, w, h, 16);
  const cw = Math.min(150, w * 0.5);
  drawMetalClip(ctx, x + w / 2 - cw / 2, y + 5, cw, 20);
  if (tape) drawTape(ctx, tape.x, tape.y, tape.w, tape.h);
}

export function drawScissors(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0, scale = 1, open = 0.35) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(45,28,12,.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  // Blades: brushed steel rather than bright chrome.
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#74797c'; ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-44, -8 - open * 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-44, 8 + open * 14); ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(248,246,240,.52)'; ctx.lineWidth = 1.05;
  ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(-38, -7 - open * 11); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, 1); ctx.lineTo(-38, 7 + open * 11); ctx.stroke();
  // Warm wooden/copper handles.
  ctx.strokeStyle = '#9f5c35'; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.ellipse(11, -10, 12, 7, -0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11, 10, 12, 7, 0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(4, -7); ctx.moveTo(-2, 0); ctx.lineTo(4, 7); ctx.stroke();
  ctx.restore();
}

function drawBackgroundScreen(ctx: CanvasRenderingContext2D, w: number, h: number, pattern: CanvasPattern | null) {
  // Calm oatmeal linen craft mat under soft daylight.
  const grad = ctx.createLinearGradient(0, 0, w * 0.82, h);
  grad.addColorStop(0, '#f4ead9');
  grad.addColorStop(0.46, '#e7d8c0');
  grad.addColorStop(1, '#d4c0a4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  if (pattern) {
    ctx.save(); ctx.globalAlpha = 0.72; ctx.fillStyle = pattern; ctx.fillRect(0, 0, w, h); ctx.restore();
  }
  // Window daylight from upper-left + gentle falloff into lower-right.
  const day = ctx.createRadialGradient(w * 0.26, h * 0.12, 10, w * 0.3, h * 0.2, Math.max(w, h) * 0.95);
  day.addColorStop(0, 'rgba(255,252,243,.46)');
  day.addColorStop(0.45, 'rgba(255,250,238,.12)');
  day.addColorStop(1, 'rgba(255,250,238,0)');
  ctx.fillStyle = day; ctx.fillRect(0, 0, w, h);
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, 'rgba(255,252,242,.12)'); wash.addColorStop(0.5, 'rgba(255,255,255,0)'); wash.addColorStop(1, 'rgba(64,38,18,.16)');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, w, h);
}

let paperPatternSource: HTMLCanvasElement | null = null;
function getPaperPattern(ctx: CanvasRenderingContext2D, dpr: number): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!paperPatternSource) {
    const c = document.createElement('canvas'); c.width = 220; c.height = 220;
    const g = c.getContext('2d')!;
    // Fine natural linen weave, irregular and low-contrast (not graph paper).
    for (let y = 0; y < 220; y += 4) {
      g.strokeStyle = `rgba(112,82,52,${0.045 + (Math.sin(y * 0.9) * 0.02 + 0.02)})`;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(220, y + 0.7); g.stroke();
    }
    for (let x = 0; x < 220; x += 6) {
      g.strokeStyle = `rgba(255,250,240,${0.07 + (Math.cos(x * 0.7) * 0.025 + 0.02)})`;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.8, 220); g.stroke();
    }
    let s = 12345;
    const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(90,62,38,.055)' : 'rgba(255,251,241,.08)';
      g.fillRect(rnd() * 220, rnd() * 220, 0.8 + rnd() * 2.8, 0.7 + rnd() * 1.2);
    }
    paperPatternSource = c;
  }
  const p = ctx.createPattern(paperPatternSource, 'repeat');
  if (p && 'setTransform' in p) { try { (p as CanvasPattern).setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0])); } catch { /* older canvas */ } }
  return p;
}

export interface WorkbenchDrawOptions {
  plan: Plan;
  ki: number;
  filmT: number;
  view: 'front' | 'back';
  camera: SimCamera;
  width: number;
  height: number;
  dpr: number;
  lang: Lang;
  /** Preview/finished rendering: draw every knot completed (used by lessons). */
  allDone?: boolean;
  /** Optional title marker for tiny lesson examples. */
  quiet?: boolean;
  /** Softly highlight the working thread when its colour is close to the base. */
  highlightActiveThread?: boolean;
}

export class WorkbenchRenderer {
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = '';
  private patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

  private ensureLayer(width: number, height: number, dpr: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    if (!this.cache) this.cache = document.createElement('canvas');
    if (this.cache.width !== Math.round(width * dpr) || this.cache.height !== Math.round(height * dpr)) {
      this.cache.width = Math.round(width * dpr);
      this.cache.height = Math.round(height * dpr);
      this.cacheKey = '';
    }
    const ctx = this.cache.getContext('2d')!;
    return { canvas: this.cache, ctx };
  }

  draw(canvas: HTMLCanvasElement, o: WorkbenchDrawOptions) {
    const pxW = Math.max(1, Math.round(o.width * o.dpr));
    const pxH = Math.max(1, Math.round(o.height * o.dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) { canvas.width = pxW; canvas.height = pxH; }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const layout = makeWorkbenchLayout(o.plan);
    const cam = o.camera;
    let planHash = 0;
    for (const k of o.plan.knots) planHash = (Math.imul(planHash, 31) + k.color) | 0;
    const staticKey = [
      o.ki, o.view, o.width, o.height, o.dpr, o.plan.cols, o.plan.rows, o.plan.knots.length,
      o.plan.palette.join(','), planHash, o.allDone ? 'done' : 'live', o.quiet ? 'q' : 'full',
      cam.scale.toFixed(4), cam.cx.toFixed(2), cam.cy.toFixed(2),
    ].join('|');
    if (staticKey !== this.cacheKey) {
      const layer = this.ensureLayer(o.width, o.height, o.dpr);
      layer.ctx.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
      this.drawStatic(layer.ctx, o, layout);
      this.cacheKey = staticKey;
    }
    ctx.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
    ctx.clearRect(0, 0, o.width, o.height);
    ctx.drawImage(this.cache!, 0, 0, o.width, o.height);
    this.drawDynamic(ctx, o, layout);
  }

  private worldTransform(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions) {
    ctx.translate(o.width / 2, o.height / 2);
    ctx.scale(o.camera.scale, o.camera.scale);
    ctx.translate(-o.camera.cx, -o.camera.cy);
  }

  private drawStatic(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions, l: WorkbenchLayout) {
    const dpr = o.dpr;
    if (!this.patterns.has(ctx)) this.patterns.set(ctx, getPaperPattern(ctx, dpr));
    const pattern = this.patterns.get(ctx) ?? null;
    ctx.save();
    drawBackgroundScreen(ctx, o.width, o.height, pattern);
    ctx.restore();
    ctx.save();
    this.worldTransform(ctx, o);
    const plan = o.plan;
    const wovenLimit = o.allDone ? plan.knots.length : Math.min(plan.knots.length, Math.max(0, o.ki));
    const cam = o.camera;
    const halfW = o.width / (2 * cam.scale) + l.colW * 2;
    const halfH = o.height / (2 * cam.scale) + l.rowH * 2;
    const xMin = cam.cx - halfW, xMax = cam.cx + halfW;
    const yMin = cam.cy - halfH, yMax = cam.cy + halfH;

    // Warm beech work board with soft daylight, natural grain and a beveled rim.
    drawWoodBoard(ctx, l.board.x, l.board.y, l.board.w, l.board.h, 20);

    // Inactive / previously used working threads resting neatly beside the board.
    const activeColor = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, o.ki))]?.color;
    const threads = plan.threads ?? [];
    const sideGroups: { left: number; right: number } = { left: 0, right: 0 };
    for (const th of threads) {
      if (th.color === activeColor) continue;
      const hex = plan.palette[th.color] ?? '#b76e4e';
      const intro = o.allDone ? true : th.firstKnot <= o.ki;
      const side = th.color % 2 === 0 ? 'left' : 'right';
      const idx = side === 'left' ? sideGroups.left++ : sideGroups.right++;
      const marginW = Math.max(18, l.board.x + 10 + idx * 15);
      const bx = side === 'left' ? Math.max(l.board.x + 13, l.baseTop * 0 + marginW) : Math.min(l.board.x + l.board.w - 13, l.board.x + l.board.w - 13 - idx * 15);
      const top = l.baseTop + 28 + (th.color % 3) * 12;
      const bot = l.baseEnd - 26 - (th.color % 2) * 18;
      const pts = catmull([
        [bx, top],
        [bx + Math.sin(th.color + 0.4) * 8, top + (bot - top) * 0.24],
        [bx - 5 + Math.cos(th.color) * 5, top + (bot - top) * 0.52],
        [bx + 6, top + (bot - top) * 0.78],
        [bx - 7, bot],
      ], 9);
      ctx.save();
      ctx.globalAlpha = intro ? 0.86 : 0.38;
      strokePath(ctx, pts, hex, 7.2, { shadow: true, halo: relLuminance(hex) > 0.44 ? 'rgba(58,38,22,.42)' : 'rgba(255,248,236,.65)', dash: th.color * 4 });
      // natural loose curl at the resting tail end
      const curl = catmull([[bx - 7, bot], [bx - 18, bot + 9], [bx - 9, bot + 19], [bx + 5, bot + 15], [bx + 10, bot + 8]], 9);
      strokePath(ctx, curl, hex, 6.4, { shadow: false, halo: relLuminance(hex) > 0.44 ? 'rgba(58,38,22,.40)' : 'rgba(255,248,236,.6)' });
      ctx.restore();
      if (bx > xMin - 26 && bx < xMax + 26) drawThreadTag(ctx, bx, top - 16, String.fromCharCode(65 + (th.color % 26)) + (th.color >= 26 ? Math.floor(th.color / 26) : ''), hex, false, 9.5);
    }

    // Base strings.
    if (o.view === 'back') {
      // The reverse side hides most base strings under the dense woven back;
      // only the ends show above/below the band.
      for (let c = 1; c <= l.cols; c++) {
        if (l.x(c) < xMin || l.x(c) > xMax) continue;
        drawBaseString(ctx, l, c, plan.palette[plan.baseColor] ?? '#d9c2a1');
      }
      this.drawCompletedBand(ctx, o, l, wovenLimit, true, xMin, xMax, yMin, yMax);
    } else {
      const activeCol = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, o.ki))]?.col;
      const baseHex = plan.palette[plan.baseColor] ?? '#d9c2a1';
      for (let c = 1; c <= l.cols; c++) {
        if (l.x(c) < xMin || l.x(c) > xMax) continue;
        const active = c === activeCol;
        drawBaseString(ctx, l, c, active ? mixHex(baseHex, '#fff8ea', 0.34) : baseHex, l.baseTop, l.baseEnd, active ? 9.4 : 8.7);
      }
      this.drawCompletedBand(ctx, o, l, wovenLimit, false, xMin, xMax, yMin, yMax);
    }

    // Clipboard clip + wide tape across the tops of all base strings.
    this.drawAnchor(ctx, l);

    // Base number tags along the bottom (kept readable, no overlapping labels).
    if (l.baseEnd + 22 > yMin && l.baseEnd - 20 < yMax) {
      for (let c = 1; c <= l.cols; c++) {
        const x = l.x(c);
        if (x < xMin - 20 || x > xMax + 20) continue;
        const active = o.view === 'front' && c === (plan.knots[Math.max(0, Math.min(plan.knots.length - 1, o.ki))]?.col ?? -1);
        const px = x;
        const py = l.baseEnd + 16;
        ctx.save();
        ctx.shadowColor = 'rgba(48,28,12,.24)'; ctx.shadowBlur = 3.5; ctx.shadowOffsetY = 1.6;
        ctx.beginPath(); ctx.arc(px, py, active ? 11.5 : 10.5, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#a85424' : '#fbf3e4';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = active ? '#fff4e0' : 'rgba(118,86,54,.46)'; ctx.lineWidth = active ? 1.8 : 1.15; ctx.stroke();
        if (active) {
          ctx.beginPath(); ctx.arc(px, py, 13.4, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(168,84,36,.34)'; ctx.lineWidth = 1.2; ctx.stroke();
        }
        ctx.fillStyle = active ? '#fffaf2' : '#3d2c20';
        ctx.font = `800 ${active ? 11.5 : 10.5}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(c), px, py + 0.5);
        ctx.restore();
      }
    }
    // subtle table fibre grain
    if (!o.quiet) {
      ctx.save(); ctx.globalAlpha = 0.05; ctx.fillStyle = '#fff';
      for (let i = 0; i < 46; i++) {
        const px = l.board.x + ((i * 97.3) % l.board.w);
        const py = l.board.y + ((i * 53.7) % l.board.h);
        ctx.fillRect(px, py, 1.5, 1.5);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAnchor(ctx: CanvasRenderingContext2D, l: WorkbenchLayout) {
    // Brushed-steel clip at the top center of the beech board.
    const cx = l.worldW / 2;
    const clipW = Math.min(230, l.tape.w * 0.72);
    drawMetalClip(ctx, cx - clipW / 2, l.board.y + 7, clipW, 27);
    // Translucent washi/masking tape across all base strings.
    drawTape(ctx, l.tape.x, l.tape.y, l.tape.w, l.tape.h);
  }

  private drawCompletedBand(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions, l: WorkbenchLayout, limit: number, back: boolean, xMin: number, xMax: number, yMin: number, yMax: number) {
    const plan = o.plan;
    const cellW = l.colW * 1.05;
    const cellH = l.rowH * 1.035;
    type KnotItem = (typeof plan.knots)[number];
    const cells: { k: KnotItem; x: number; y: number; color: string }[] = [];
    const rows = new Map<number, { min: number; max: number; count: number }>();
    for (let i = 0; i < limit; i++) {
      const k = plan.knots[i];
      if (!k || k.row < 1 || k.row > l.rows) continue;
      const x = l.x(k.col), y = l.y(k.row);
      if (x < xMin - cellW || x > xMax + cellW || y < yMin - cellH || y > yMax + cellH) continue;
      cells.push({ k, x, y, color: plan.palette[k.color] ?? '#b85436' });
      const row = rows.get(k.row);
      if (row) { row.min = Math.min(row.min, k.col); row.max = Math.max(row.max, k.col); row.count++; }
      else rows.set(k.row, { min: k.col, max: k.col, count: 1 });
    }
    // Dense woven substrate behind each completed row: closes the gaps between
    // cushions so the result reads as one continuous band, never beads on strings.
    const baseHex = plan.palette[plan.baseColor] ?? '#d9c2a1';
    const gapHex = shade(mixHex(baseHex, '#8f7354', back ? 0.25 : 0.12), -0.19);
    for (const [rowNo, info] of rows) {
      const x1 = l.x(info.min) - l.colW * 0.5 - 1;
      const x2 = l.x(info.max) + l.colW * 0.5 + 1;
      const y = l.y(rowNo);
      ctx.save();
      ctx.shadowColor = 'rgba(42,25,11,.24)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
      roundRectPath(ctx, x1, y - cellH * 0.5, x2 - x1, cellH, Math.min(13, cellH * 0.23));
      const gg = ctx.createLinearGradient(0, y - cellH * 0.5, 0, y + cellH * 0.5);
      gg.addColorStop(0, shade(gapHex, 0.07)); gg.addColorStop(0.5, gapHex); gg.addColorStop(1, shade(gapHex, -0.08));
      ctx.fillStyle = gg; ctx.fill();
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x1, y - cellH * 0.5, x2 - x1, cellH, Math.min(13, cellH * 0.23)); ctx.clip();
      ctx.strokeStyle = 'rgba(255,246,230,.10)'; ctx.lineWidth = 1;
      for (let yy = y - cellH * 0.5 + 4; yy < y + cellH * 0.5; yy += 5) {
        ctx.beginPath(); ctx.moveTo(x1, yy); ctx.lineTo(x2, yy + 0.6); ctx.stroke();
      }
      ctx.restore();
    }
    // Draw top-down so each lower row nests into the one above, like weaving.
    cells.sort((a, b) => a.k.row - b.k.row || a.k.col - b.k.col);
    const detailed = cellW * o.camera.scale > 24 || back;
    for (const { k, x, y, color } of cells) {
      const edgeLeft = k.col === 1;
      const edgeRight = k.col === l.cols;
      drawWovenKnot(ctx, x, y, color, k.dir, {
        w: cellW, h: cellH, back, detailed,
        seed: k.row * 97 + k.col * 31 + (back ? 7 : 0),
        edgeLeft, edgeRight,
      });
    }
    if (back) {
      // Carried floats / travelling threads visible across the reverse side.
      for (const { k, x, y } of cells) {
        if (k.carried.length) {
          k.carried.slice(0, 4).forEach((c, ci) => {
            const hx = plan.palette[c];
            if (!hx) return;
            const yy = y + (ci - (Math.min(4, k.carried.length) - 1) / 2) * (cellH * 0.14);
            const sag = cellH * (0.12 + (ci % 2) * 0.05);
            const pts = catmull([
              [x - cellW * 0.5, yy - sag * 0.35],
              [x - cellW * 0.16, yy + sag * 0.4],
              [x + cellW * 0.2, yy - sag * 0.15],
              [x + cellW * 0.5, yy + sag * 0.15],
            ], 5);
            strokePath(ctx, pts, hx, 3.5, { shadow: false, halo: relLuminance(hx) > 0.44 ? 'rgba(48,30,16,.42)' : 'rgba(255,248,238,.52)', fibre: false, alpha: 0.78 });
          });
        }
        if (k.float) {
          const hx = plan.palette[k.color];
          if (hx) {
            const pts = catmull([[x - cellW * 0.42, y + cellH * 0.16], [x - cellW * 0.1, y + cellH * 0.42], [x + cellW * 0.2, y + cellH * 0.2], [x + cellW * 0.42, y + cellH * 0.3]], 5);
            strokePath(ctx, pts, hx, 3.2, { shadow: false, halo: relLuminance(hx) > 0.44 ? 'rgba(48,30,16,.42)' : 'rgba(255,248,238,.5)', fibre: false, alpha: 0.72 });
          }
        }
      }
    }
    // Subtle continuous binding along the top and growing bottom band edges.
    const rowNums = [...rows.keys()].sort((a, b) => a - b);
    if (rowNums.length) {
      const topRow = rowNums[0];
      const botRow = rowNums[rowNums.length - 1];
      const drawEdge = (row: number, topEdge: boolean) => {
        const info = rows.get(row)!;
        const x1 = l.x(info.min) - cellW * 0.5, x2 = l.x(info.max) + cellW * 0.5;
        const y = l.y(row) + (topEdge ? -cellH * 0.5 : cellH * 0.5);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = topEdge ? 'rgba(255,249,236,.34)' : 'rgba(44,26,12,.32)';
        ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.moveTo(x1 + 4, y + (topEdge ? 1.1 : -1.1)); ctx.lineTo(x2 - 4, y + (topEdge ? 1.1 : -1.1)); ctx.stroke();
        ctx.restore();
      };
      drawEdge(topRow, true);
      if (botRow !== topRow) drawEdge(botRow, false);
    }
  }

  private drawDynamic(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions, l: WorkbenchLayout) {
    const plan = o.plan;
    const film = buildKnotFilm(plan, o.ki, o.lang);
    const k = plan.knots[film.knotIndex];
    if (!k) return;
    const t = clamp01(o.filmT);
    const sample = sampleSim(plan, o.ki, t, o.lang);
    const baseX = l.x(k.col), rowY = l.y(k.row);
    const u = Math.min(l.colW * 0.78, l.rowH * 0.84);
    const threads = plan.threads ?? [];
    const activeIdx = threads.findIndex((th) => th.color === k.color);
    const tctx = knotThreadContext(plan, o.ki);
    const sw = film.switchInfo;
    const baseHex = plan.palette[plan.baseColor] ?? '#d9c2a1';
    const back = o.view === 'back';
    const similarThreads = colorGap(film.hex, baseHex) < 0.26;
    const activeHighlight = !!o.highlightActiveThread && similarThreads;
    ctx.save();
    this.worldTransform(ctx, o);

    // Soft active-base and active-row highlight, kept narrow and quiet so the
    // selected base string is unmistakable without tinting the whole board.
    ctx.save();
    ctx.globalAlpha = 0.15;
    const bandGrad = ctx.createLinearGradient(0, rowY - l.rowH * 0.48, 0, rowY + l.rowH * 0.48);
    bandGrad.addColorStop(0, 'rgba(255,246,216,0)'); bandGrad.addColorStop(0.5, 'rgba(255,244,208,.85)'); bandGrad.addColorStop(1, 'rgba(255,246,216,0)');
    ctx.fillStyle = bandGrad;
    roundRectPath(ctx, l.baseTop + 4, rowY - l.rowH * 0.46, l.cols * l.colW + l.colW, l.rowH * 0.92, 18);
    ctx.fill();
    const colGrad = ctx.createLinearGradient(baseX - l.colW * 0.36, 0, baseX + l.colW * 0.36, 0);
    colGrad.addColorStop(0, 'rgba(255,238,188,0)'); colGrad.addColorStop(0.5, 'rgba(255,238,188,.78)'); colGrad.addColorStop(1, 'rgba(255,238,188,0)');
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = colGrad;
    roundRectPath(ctx, baseX - l.colW * 0.36, l.baseTop + 8, l.colW * 0.72, (l.baseEnd - l.baseTop) - 16, 18);
    ctx.fill();
    ctx.restore();

    // Helper closures for layer-ordered drawing.
    const backDraws: (() => void)[] = [];
    const frontDraws: (() => void)[] = [];

    const previewProgress = (segKey: string): number => {
      const seg = film.segments.find((s) => s.key === segKey);
      if (!seg) return t >= 0.9 ? 1 : 0;
      return clamp01((t - seg.start) / Math.max(0.0001, seg.end - seg.start));
    };
    const ease = (x: number) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

    // ---- Old / outgoing thread at a colour switch -------------------------
    if (sw && sw.from !== null) {
      const oldHex = plan.palette[sw.from] ?? '#b08b6a';
      const oldSideSign = sw.oldPosition < sw.base ? -1 : 1;
      const startOld: Pt = [baseX + oldSideSign * l.colW * 0.52, rowY + l.rowH * 0.08];
      if (film.tuck && sw.tuck) {
        const liftSeg = film.segments.find((s) => s.key === 'lift-old');
        const tuckSeg = film.segments.find((s) => s.key === 'tuck');
        const liftP = liftSeg ? ease(clamp01((t - liftSeg.start) / Math.max(0.0001, liftSeg.end - liftSeg.start))) : 1;
        const tuckP = tuckSeg ? ease(clamp01((t - tuckSeg.start) / Math.max(0.0001, tuckSeg.end - tuckSeg.start))) : (t > film.hitches[1].tighten.start ? 1 : 0);
        const lifted: Pt = [baseX + oldSideSign * u * 0.85, rowY - u * 1.35];
        const across: Pt[] = [
          [baseX + oldSideSign * u * 0.82, rowY - u * 0.16],
          [baseX + oldSideSign * u * 0.35, rowY - u * 0.10],
          [baseX, rowY + u * 0.02],
          [baseX - oldSideSign * u * 0.42, rowY + u * 0.10],
          [baseX - oldSideSign * u * 0.82, rowY + u * 0.24],
        ];
        const liftedPts: Pt[] = [
          [startOld[0], startOld[1]],
          [baseX + oldSideSign * u * 0.65, rowY + u * 0.25],
          [baseX + oldSideSign * u * 0.85, rowY - u * 0.55],
          lifted,
        ];
        let oldPts: Pt[];
        if (tuckP <= 0) {
          const p = liftP;
          oldPts = liftedPts.map((pt, i) => {
            const f = i === 0 ? 0 : i === 1 ? Math.min(1, p * 2) : Math.min(1, Math.max(0, p * 2 - 1 + (i === 3 ? 1 : 0) * 0));
            return [startOld[0] + (pt[0] - startOld[0]) * Math.min(1, p * 1.25), startOld[1] + (pt[1] - startOld[1]) * Math.min(1, p * 1.25 + 0.05 * f)] as Pt;
          });
          oldPts[2] = [baseX + oldSideSign * u * (0.65 + 0.2 * p), rowY - u * (1.15 * p)];
          oldPts[3] = [lifted[0], lifted[1] * liftP + startOld[1] * (1 - liftP)];
        } else {
          // Move from lifted above to laid across behind the first half-hitch.
          oldPts = [];
          const liftEnd: Pt[] = [startOld, [baseX + oldSideSign * u * 0.65, rowY + u * 0.25], [baseX + oldSideSign * u * 0.85, rowY - u * 1.0], lifted];
          // After tuck, old thread connects from lifted side across the back and stays trapped at the far side.
          const mixToAcross = (p: number): Pt[] => {
            const from: Pt[] = [lifted, [baseX + oldSideSign * u * 0.95, rowY - u * 0.72], [baseX + oldSideSign * u * 0.62, rowY - u * 0.24], across[0]];
            const to: Pt[] = [across[0], across[1], across[2], across[3], across[4]];
            const maxPts = Math.max(from.length, to.length);
            const out: Pt[] = [];
            for (let i = 0; i < maxPts; i++) {
              const a = from[Math.min(from.length - 1, i)], b = to[Math.min(to.length - 1, i)];
              out.push([a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p]);
            }
            return out;
          };
          oldPts = mixToAcross(tuckP);
          void liftEnd;
        }
        const oldSampled = catmull(oldPts, 10);
        const canBeTrapped = tuckP >= 0.98;
        if (back) {
          frontDraws.push(() => {
            strokePath(ctx, oldSampled, oldHex, 9.3, { shadow: true, halo: relLuminance(oldHex) > 0.44 ? 'rgba(48,30,16,.58)' : 'rgba(255,248,236,.8)', alpha: 0.96 });
            if (canBeTrapped) drawThreadTag(ctx, oldPts[oldPts.length - 1][0], oldPts[oldPts.length - 1][1] - 14, letterOf(sw.from!), oldHex, false, 9);
          });
        } else {
          if (tuckP > 0.04) backDraws.push(() => strokePath(ctx, oldSampled.slice(Math.floor(oldSampled.length * 0.35)), oldHex, 9.0, { shadow: false, alpha: 0.68, behind: true }));
          frontDraws.push(() => strokePath(ctx, oldSampled.slice(0, Math.max(2, Math.floor(oldSampled.length * 0.55))), oldHex, 9.1, { shadow: true, alpha: 0.94 }));
        }
      } else {
        // Standard / Flat edge: move the old thread behind the work and out of the knot.
        const moveSeg = film.segments.find((s) => s.key === 'move-old');
        const p = moveSeg ? ease(clamp01((t - moveSeg.start) / Math.max(0.0001, moveSeg.end - moveSeg.start))) : 0;
        const outX = baseX + oldSideSign * l.colW * (sw.location === 'inside the row' ? 0.84 : 1.04);
        const outY = rowY + l.rowH * 0.34;
        const oldPts = catmull([
          [baseX + oldSideSign * l.colW * 0.46, rowY + l.rowH * 0.05],
          [baseX + oldSideSign * l.colW * (0.58 + 0.08 * p), rowY + l.rowH * 0.12],
          [baseX + oldSideSign * l.colW * (0.72 + 0.10 * p), rowY + l.rowH * (0.28 + 0.05 * p)],
          [outX + oldSideSign * 2, outY + l.rowH * 0.30],
          [outX + oldSideSign * 8, rowY + l.rowH * (0.92 + 0.22 * p)],
          [outX - oldSideSign * 5, rowY + l.rowH * (1.28 + 0.36 * p)],
        ], 10);
        if (p <= 0.001 && t < (moveSeg?.start ?? 0)) {
          // old thread is still active before the switch segment
        } else {
          frontDraws.push(() => strokePath(ctx, oldPts, oldHex, 9.0, {
            shadow: true, alpha: back ? 0.92 : 0.84,
            halo: relLuminance(oldHex) > 0.44 ? 'rgba(48,30,16,.46)' : 'rgba(255,248,236,.62)',
            highlight: false,
          }));
        }
      }
    }

    // ---- inactive relevant threads (carried / trapped) near the knot ------
    if (tctx) {
      for (const inact of tctx.inactive) {
        if (inact.status === 'finished') continue;
        // carried threads sit alongside the base in the row; trapped threads are visible from the back
        if (inact.status === 'trapped' && back) {
          const tx = l.x(inact.color === k.col ? k.col : k.col);
          void tx;
          frontDraws.push(() => {
            const pts = catmull([[baseX - u * 0.55, rowY + u * 0.1], [baseX, rowY + u * 0.16], [baseX + u * 0.55, rowY + u * 0.24]], 6);
            strokePath(ctx, pts, inact.hex, 8.6, { shadow: true, halo: relLuminance(inact.hex) > 0.44 ? 'rgba(48,30,16,.55)' : 'rgba(255,248,236,.72)', alpha: 0.9 });
          });
        }
      }
    }

    // Soft moving working-end cue used while approaching, looping or tightening.
    const drawTip = (tip: Pt) => {
      ctx.save();
      if (activeHighlight) {
        ctx.beginPath(); ctx.arc(tip[0], tip[1], 8.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,230,172,.38)'; ctx.fill();
      }
      ctx.shadowColor = 'rgba(46,26,10,.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.4;
      ctx.beginPath(); ctx.arc(tip[0], tip[1], 5.4, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3df'; ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = film.hex; ctx.lineWidth = 2.1; ctx.stroke();
      ctx.beginPath(); ctx.arc(tip[0] - 1.2, tip[1] - 1.2, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fill();
      ctx.restore();
    };

    // ---- Row transition / working thread approach connector ----------------
    const rowSeg = film.segments.find((s) => s.kind === 'row');
    const rowP = rowSeg ? clamp01((t - rowSeg.start) / Math.max(0.0001, rowSeg.end - rowSeg.start)) : 1;
    const approachSeg = film.segments.find((s) => s.key === 'approach');
    const approachP = approachSeg ? ease(clamp01((t - approachSeg.start) / Math.max(0.0001, approachSeg.end - approachSeg.start))) : 1;
    const startSign = sample.startSide === 'left' ? -1 : 1;
    const entry: Pt = [baseX + startSign * l.colW * 0.52, rowY + l.rowH * 0.13];
    const prevKnot = o.ki > 0 ? plan.knots[o.ki - 1] : null;
    const rowTurnContext = film.rowTurn ? rowTransitionContext(plan, o.ki) : null;
    const hasRowConnector = !!rowTurnContext || (k.pos > 1 && !!prevKnot && prevKnot.color === k.color);
    let connectorPts: Pt[] = [];
    if (rowTurnContext && rowTurnContext.lastKnot) {
      const pk = rowTurnContext.lastKnot;
      const px = l.x(pk.col), py = l.y(pk.row);
      const sideSign = rowTurnContext.sideAfter === 'right' ? 1 : -1;
      const edgeX = sideSign === 1 ? l.x(l.cols) + l.colW * 0.62 : l.x(1) - l.colW * 0.62;
      connectorPts = catmull([
        [px + sideSign * 16, py + 4],
        [edgeX, py + l.rowH * (0.35 + 0.2 * (1 - rowP))],
        [edgeX, rowY - l.rowH * 0.55 + 12],
        [entry[0] + startSign * 20, entry[1] + l.rowH * 0.2],
        entry,
      ], 10);
    } else if (hasRowConnector && prevKnot) {
      const px = l.x(prevKnot.col), py = l.y(prevKnot.row);
      connectorPts = catmull([[px + startSign * 16, py + 4], [(px + entry[0]) / 2, rowY + l.rowH * 0.16], entry], 10);
    }
    const connectorReveal = film.rowTurn ? ease(rowP) : (hasRowConnector ? ease(approachP) : 1);
    if (hasRowConnector && connectorPts.length > 2) {
      const cSamples = connectorPts.slice(0, Math.max(2, Math.ceil(connectorPts.length * Math.max(0.04, connectorReveal))));
      if (connectorReveal > 0.02) frontDraws.push(() => strokePath(ctx, cSamples, film.hex, 9.8, { shadow: true, halo: relLuminance(film.hex) > 0.44 ? 'rgba(48,30,16,.62)' : 'rgba(255,248,236,.70)', dash: -t * 28, highlight: activeHighlight }));
      if (connectorReveal < 0.995 && cSamples.length) frontDraws.push(() => drawTip(cSamples[cSamples.length - 1]));
    }
    // Loose working thread rises from below in the gap when there is no
    // previous-knot connector (first knot, first use, colour switch, row start).
    let approachingTail = false;
    let approachTipY: number | null = null;
    if (!back && !hasRowConnector) {
      const visibleBottom = o.camera.cy + o.height / (2 * Math.max(0.01, o.camera.scale));
      const tailBottomY = Math.max(entry[1] + l.rowH * 1.7, Math.min(l.baseEnd + 14, visibleBottom - 4));
      const tailPts = catmull([
        [entry[0] + startSign * 9, tailBottomY],
        [entry[0] + startSign * 13, lerp(tailBottomY, entry[1], 0.36)],
        [entry[0] - 3, lerp(tailBottomY, entry[1], 0.68)],
        [entry[0] + startSign * 6, entry[1] + l.rowH * 0.36],
        entry,
      ], 10);
      const tailReveal = Math.max(0.06, approachP);
      const tSamples = tailPts.slice(0, Math.max(2, Math.ceil(tailPts.length * tailReveal)));
      frontDraws.push(() => strokePath(ctx, tSamples, film.hex, 9.5, { shadow: true, halo: relLuminance(film.hex) > 0.44 ? 'rgba(48,30,16,.62)' : 'rgba(255,248,236,.70)', dash: t * 20, highlight: activeHighlight }));
      if (approachP < 0.995 && tSamples.length) {
        const tipPt = tSamples[tSamples.length - 1];
        approachingTail = true; approachTipY = tipPt[1];
        frontDraws.push(() => drawTip(tipPt));
      }
    }

    // ---- Active half-hitch wraps -----------------------------------------
    const drawHitchRuns = (n: 1 | 2, hDir: 'f' | 'b', reveal: number, tighten: number, active: boolean) => {
      if (reveal <= 0.001 && tighten <= 0.001) return;
      const sign = hDir === 'f' ? 1 : -1;
      const pts: CP[] = HITCH_LOOSE.map((loose, i) => {
        const tight = HITCH_TIGHT[i];
        return {
          x: baseX + sign * u * (loose.x + (tight.x - loose.x) * tighten),
          y: rowY + u * (loose.y + (tight.y - loose.y) * tighten),
          back: loose.back,
        };
      });
      // sample layered path; fill tip of loop/through gradually
      const per = 11;
      const segs: { pts: Pt[]; back: boolean }[] = [];
      const expanded: { p: Pt; back: boolean }[] = [];
      const cpPts = pts.map((p) => [p.x, p.y] as Pt);
      const full = catmull(cpPts, per);
      for (let i = 0; i < full.length; i++) {
        const ci = Math.min(pts.length - 1, Math.round(i / per));
        const targetIdx = Math.min(pts.length - 1, Math.max(1, Math.round(i / per)));
        expanded.push({ p: full[i], back: pts[targetIdx].back });
      }
      const shown = Math.max(2, Math.floor(expanded.length * Math.min(1, reveal)));
      // trim settled earlier wrap so it only shows tight wrap around the base (no long tail)
      let slice = expanded.slice(0, shown);
      if (!active && tighten >= 0.999) {
        slice = slice.filter((s) => Math.abs(s.p[0] - baseX) <= u * 0.62);
      }
      // split into runs of same layer
      let cur: Pt[] = [];
      let curBack: boolean | null = null;
      const flush = () => {
        if (cur.length >= 2 && curBack !== null) segs.push({ pts: cur, back: curBack });
        cur = []; curBack = null;
      };
      for (const s of slice) {
        if (curBack === null || s.back === curBack) {
          if (cur.length === 0 && curBack === null) cur.push(s.p);
          else if (cur.length === 0) cur.push(s.p);
          cur.push(s.p);
          curBack = s.back;
        } else {
          // connect across layer transition with overlapping endpoint
          const lastPt = cur[cur.length - 1];
          flush();
          cur = [lastPt, s.p];
          curBack = s.back;
        }
      }
      flush();
      // avoid immediate duplicate point in runs
      const cleaned = segs.map((seg) => {
        const out: Pt[] = [];
        for (const p of seg.pts) {
          const prev = out[out.length - 1];
          if (!prev || Math.hypot(prev[0] - p[0], prev[1] - p[1]) > 0.3) out.push(p);
        }
        return { pts: out, back: seg.back };
      }).filter((s) => s.pts.length >= 2);
      const drawRun = (seg: { pts: Pt[]; back: boolean }, isBack: boolean) => {
        const w = active ? 10.0 : 9.4;
        strokePath(ctx, seg.pts, film.hex, w, { shadow: active && !isBack, behind: isBack, alpha: isBack ? 0.86 : 1, halo: relLuminance(film.hex) > 0.44 ? 'rgba(48,30,16,.56)' : 'rgba(255,248,236,.68)', dash: t * 52, fibre: true, highlight: active && activeHighlight });
      };
      for (const seg of cleaned) {
        if (!back) {
          if (seg.back) backDraws.push(() => drawRun(seg, true));
          else frontDraws.push(() => drawRun(seg, false));
        } else {
          if (!seg.back) backDraws.push(() => strokePath(ctx, seg.pts, film.hex, active ? 9.6 : 9.1, { shadow: false, alpha: 0.44, halo: 'rgba(255,248,236,.34)', fibre: false }));
          else frontDraws.push(() => drawRun(seg, true));
        }
      }
      // Soft moving working-end cue while the loop is being laid or tightened.
      if (active && (reveal < 0.995 || tighten < 0.62)) {
        const tip = slice[slice.length - 1]?.p;
        if (tip) frontDraws.push(() => drawTip(tip));
      }
    };

    const soft = (x: number) => { const c = clamp01(x); return c * c * (3 - 2 * c); };
    const h1 = hitchState(film, 1, t);
    const h2 = hitchState(film, 2, t);
    const h2Started = t >= film.hitches[1].start;
    if (h1.reveal > 0) drawHitchRuns(1, film.hitches[0].dir, soft(h1.reveal), soft(h1.tighten), !h2Started && t <= film.hitches[0].end + 0.0001);
    if (h2Started) {
      // Draw first wrap tight underneath, then the second hitch on top.
      drawHitchRuns(1, film.hitches[0].dir, 1, 1, false);
      drawHitchRuns(2, film.hitches[1].dir, soft(h2.reveal), soft(h2.tighten), true);
    }

    // ---- Final exit tail after the knot settles ----------------------------
    const settleSeg = film.segments.find((s) => s.key === 'settle')!;
    if (t >= settleSeg.start) {
      const exitSign = sample.endSide === 'right' ? 1 : -1;
      const exitP: Pt = [baseX + exitSign * l.colW * 0.52, rowY + l.rowH * 0.08];
      const exitTail = catmull([
        [baseX + exitSign * u * 0.32, rowY - u * 0.08],
        [baseX + exitSign * u * 0.5, rowY + u * 0.02],
        exitP,
        [exitP[0] + exitSign * 5, entry[1] + l.rowH * 0.42],
        [exitP[0] - exitSign * 3, entry[1] + l.rowH * 0.95],
        [exitP[0] + exitSign * 6, entry[1] + l.rowH * 1.42],
        [exitP[0] - exitSign * 2, l.baseEnd - 44],
      ], 9);
      const tailSlice = exitTail.slice(0, Math.max(2, Math.ceil(exitTail.length * clamp01((t - settleSeg.start) / 0.06))));
      frontDraws.push(() => strokePath(ctx, tailSlice, film.hex, 8.9, { shadow: false, alpha: 0.92, halo: relLuminance(film.hex) > 0.44 ? 'rgba(48,30,16,.56)' : 'rgba(255,248,236,.66)' }));
    }
    // Visible active-thread tag near the working tail (always inside close-up).
    if (!back) {
      const tagSide = sample.settled ? (sample.endSide === 'right' ? 1 : -1) : startSign;
      const tagX = baseX + tagSide * l.colW * 0.52;
      const tagY = rowY + l.rowH * 1.08;
      const tagHasReached = !approachingTail || (approachTipY !== null && approachTipY <= tagY + 4);
      if (tagHasReached) frontDraws.push(() => drawThreadTag(ctx, tagX, tagY, letterOf(k.color), film.hex, true, 9.5));
      // In close-up, pin the active base number right above the knot so the
      // selected base string is unmistakable even when colours are similar.
      if (o.camera.scale > 0.72) {
        const baseTagY = rowY - l.rowH * 0.98;
        frontDraws.push(() => {
          ctx.save();
          ctx.shadowColor = 'rgba(42,25,10,.32)'; ctx.shadowBlur = 4.5; ctx.shadowOffsetY = 2;
          ctx.beginPath(); ctx.arc(baseX, baseTagY, 10.4, 0, Math.PI * 2);
          ctx.fillStyle = '#a85424'; ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = '#fff5e4'; ctx.lineWidth = 1.8; ctx.stroke();
          ctx.fillStyle = '#fffaf2'; ctx.font = '800 10.5px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(k.col), baseX, baseTagY + 0.5);
          ctx.restore();
        });
      }
    }

    // ---- Draw layered dynamic content -------------------------------------
    // base patch dimensions used to hide behind-base runs in front view
    const patchPts = catmull([[baseX, rowY - u * 1.15], [baseX, rowY + u * 0.72]], 6);
    if (!back) {
      for (const fn of backDraws) fn();
      // redraw base string over behind-layer working/old thread for correct occlusion
      if (backDraws.length) {
        strokePath(ctx, patchPts, baseHex, 8.7, { shadow: false, halo: relLuminance(baseHex) > 0.44 ? 'rgba(58,38,22,.44)' : 'rgba(255,249,238,.70)', fibre: true, dash: k.col * 5 });
      }
      for (const fn of frontDraws) fn();
    } else {
      // Back view: base is closer to the viewer than front loops; back-layer runs are key.
      for (const fn of frontDraws) fn();
      // subtle redraw of base strings over front-layer parts only where other threads aren't wrapping back
    }

    // Current knot settles into the same dense woven cell used by the band so
    // advancing to the next knot produces no visual pop.
    if (sample.settled) {
      const beadP = clamp01((t - settleSeg.start) / Math.max(0.0001, settleSeg.end - settleSeg.start));
      const scaleP = 0.90 + 0.10 * ease(beadP);
      const cellW = l.colW * 1.05 * scaleP;
      const cellH = l.rowH * 1.035 * scaleP;
      drawWovenKnot(ctx, baseX, rowY, film.hex, film.dir === 'R' ? 'R' : 'L', {
        w: cellW, h: cellH, alpha: clamp01(beadP * 1.7), back,
        detailed: cellW * o.camera.scale > 24 || back,
        seed: k.row * 97 + k.col * 31 + (back ? 7 : 0),
        edgeLeft: k.col === 1, edgeRight: k.col === l.cols,
      });
    }
    ctx.restore();
  }
}

function letterOf(c: number): string {
  return String.fromCharCode(65 + (c % 26)) + (c >= 26 ? String(Math.floor(c / 26)) : '');
}

export function describeSimLabel(plan: Plan, ki: number, t: number, lang: Lang): string {
  const film = buildKnotFilm(plan, ki, lang);
  return filmCaption(film, t, lang);
}
