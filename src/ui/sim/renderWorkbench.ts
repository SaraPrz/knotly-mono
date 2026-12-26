// Procedural overhead workbench renderer (Canvas 2D). Draws a softly lit craft
// table/clipboard, realistic multi-layer thread strokes with fibre/highlight
// and contact shadows, the project's actual pattern growing from the top,
// inactive working threads, and a continuous parametric half-hitch path that
// can be sampled at any film time for playback or timeline scrubbing.
import { hexToRgb, relLuminance, shade } from '../../core/color';
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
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
  // Close-up: enough base strings for context and rows for the loop; the
  // current knot stays the visual centre while the camera pans smoothly.
  const showCols = Math.min(layout.cols, 5) + 0.7;
  const showRows = 4.15;
  const fitW = width / (showCols * layout.colW + 86);
  const fitH = height / (showRows * layout.rowH + 124);
  const scale = Math.max(0.45, Math.min(2.8, Math.min(fitW, fitH) * req.zoom));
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
  behind?: boolean; alpha?: number; shadow?: boolean; dash?: number; halo?: string; fibre?: boolean; taper?: boolean;
} = {}) {
  if (pts.length < 2) return;
  const alpha = opts.alpha ?? 1;
  if (alpha <= 0.01) return;
  const light = relLuminance(color) > 0.42;
  const halo = opts.halo ?? (light ? 'rgba(52,33,19,.88)' : 'rgba(255,248,236,.95)');
  const bodyDark = shade(color, opts.behind ? -0.25 : -0.14);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); };
  // soft contact shadow, offset like a thread lying on cloth/board
  if (opts.shadow && !opts.behind) {
    ctx.save();
    ctx.translate(1.6, Math.max(2, width * 0.26));
    path();
    ctx.strokeStyle = 'rgba(48,28,12,.22)';
    ctx.lineWidth = width + 1.5;
    ctx.stroke();
    ctx.restore();
  }
  // Contrast halo (also acts as a crisp dark thread edge on light craft paper).
  path();
  ctx.strokeStyle = halo;
  ctx.lineWidth = width + Math.max(3.2, width * 0.40);
  ctx.stroke();
  // cylindrical body
  path();
  ctx.strokeStyle = opts.behind ? bodyDark : color;
  ctx.lineWidth = width;
  ctx.stroke();
  // deep edge
  ctx.save();
  ctx.translate(width * 0.10, width * 0.19);
  path(); ctx.strokeStyle = 'rgba(25,14,7,.18)'; ctx.lineWidth = Math.max(0.8, width * 0.18); ctx.stroke();
  ctx.restore();
  // top sheen
  ctx.save();
  ctx.translate(-width * 0.18, -width * 0.17);
  path(); ctx.strokeStyle = light ? 'rgba(255,255,255,.38)' : 'rgba(255,255,255,.32)'; ctx.lineWidth = Math.max(1, width * 0.26); ctx.stroke();
  ctx.restore();
  // twisted fibres
  if (opts.fibre !== false) {
    ctx.save();
    ctx.setLineDash([Math.max(2.2, width * 0.34), Math.max(2.6, width * 0.42)]);
    ctx.lineDashOffset = opts.dash ?? 0;
    path();
    ctx.strokeStyle = light ? 'rgba(70,48,30,.15)' : 'rgba(255,255,255,.19)';
    ctx.lineWidth = Math.max(0.9, width * 0.16);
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

export function drawKnotBead(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, dir: 'R' | 'L', scale = 1, alpha = 1, back = false, detailed = true) {
  if (scale <= 0.01 || alpha <= 0.01) return;
  const w = 43 * scale, h = 27 * scale;
  const light = relLuminance(color) > 0.48;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate((dir === 'R' ? 1 : -1) * 0.025);
  if (back) {
    // Back side of a knot: muted woven base with crossing threads.
    ctx.save();
    ctx.shadowColor = 'rgba(45,26,12,.26)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2.5;
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 9 * scale);
    ctx.fillStyle = shade(color, -0.1); ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 9 * scale); ctx.clip();
    ctx.strokeStyle = light ? 'rgba(90,62,40,.38)' : 'rgba(255,245,230,.34)';
    ctx.lineWidth = 2 * scale;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(-w / 2 - 2, i * 5.2 * scale); ctx.lineTo(w / 2 + 2, -i * 4.5 * scale); ctx.stroke();
    }
    ctx.restore();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 9 * scale);
    ctx.strokeStyle = 'rgba(58,36,20,.32)'; ctx.lineWidth = 1.4 * scale; ctx.stroke();
    ctx.restore();
    return;
  }
  // soft contact shadow
  ctx.save();
  ctx.shadowColor = 'rgba(53,31,14,.36)';
  ctx.shadowBlur = 6.5 * scale; ctx.shadowOffsetY = 3.4 * scale;
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 10 * scale);
  ctx.fillStyle = shade(color, -0.20); ctx.fill();
  ctx.restore();
  // satin body
  const bodyGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  bodyGrad.addColorStop(0, shade(color, light ? -0.04 : 0.13));
  bodyGrad.addColorStop(0.55, color);
  bodyGrad.addColorStop(1, shade(color, light ? -0.17 : -0.12));
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 10 * scale);
  ctx.fillStyle = bodyGrad; ctx.fill();
  // satin ridges across the knot (real knot texture)
  const ridges = detailed ? 6 : 3;
  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 10 * scale); ctx.clip();
  for (let r = 0; r < ridges; r++) {
    const yy = -h / 2 + 2 * scale + r * (h - 4 * scale) / Math.max(1, ridges - 1);
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 2, yy + 2.5 * scale);
    ctx.quadraticCurveTo(0, yy - 4 * scale, w / 2 + 2, yy + 2.5 * scale);
    ctx.lineWidth = (h / ridges) * 0.92;
    ctx.strokeStyle = r % 2 ? shade(color, light ? 0.06 : 0.16) : shade(color, light ? -0.07 : -0.13);
    ctx.globalAlpha = alpha * 0.95;
    ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 5 * scale, yy + 0.4 * scale);
    ctx.quadraticCurveTo(0, yy - 4.2 * scale, w / 2 - 5 * scale, yy + 0.4 * scale);
    ctx.lineWidth = 1.35 * scale;
    ctx.strokeStyle = light ? 'rgba(80,55,35,.22)' : 'rgba(255,255,255,.26)';
    ctx.stroke();
  }
  // side wrap highlights
  ctx.strokeStyle = light ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.18)';
  ctx.lineWidth = 1.7 * scale;
  ctx.beginPath(); ctx.moveTo(-w / 2 + 3 * scale, -h / 2 + 3 * scale); ctx.lineTo(-w / 2 + 3 * scale, h / 2 - 3 * scale); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w / 2 - 3 * scale, -h / 2 + 3 * scale); ctx.lineTo(w / 2 - 3 * scale, h / 2 - 3 * scale); ctx.stroke();
  ctx.restore();
  // edge contour
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 10 * scale);
  ctx.strokeStyle = light ? 'rgba(80,54,32,.55)' : 'rgba(22,13,8,.52)';
  ctx.lineWidth = 1.5 * scale; ctx.stroke();
  // halo ring for high contrast on paper
  ctx.restore();
}

export function drawThreadTag(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, active = false, r = 11) {
  const c = hexToRgb(color);
  const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  ctx.save();
  ctx.shadowColor = 'rgba(45,28,14,.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = active ? color : '#fbf3e6';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = active ? '#fff8ec' : shade(color, -0.15);
  ctx.lineWidth = active ? 2 : 1.6;
  ctx.stroke();
  ctx.fillStyle = active ? (lum > 0.58 ? '#2b2018' : '#fffaf2') : (lum > 0.52 ? '#2b2018' : '#4a3222');
  ctx.font = `800 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawBaseString(ctx: CanvasRenderingContext2D, l: WorkbenchLayout, c: number, color: string, top = l.baseTop, bottom = l.baseEnd) {
  const x = l.x(c);
  const sway = Math.sin(c * 1.7 + 0.5) * 1.4;
  const pts = catmull([
    [x, top],
    [x + sway * 0.25, top + (bottom - top) * 0.18],
    [x - sway * 0.3, top + (bottom - top) * 0.48],
    [x + sway * 0.25, top + (bottom - top) * 0.78],
    [x, bottom],
  ], 8);
  strokePath(ctx, pts, color, 8.2, { shadow: false, halo: relLuminance(color) > 0.42 ? 'rgba(58,38,24,.58)' : 'rgba(255,249,238,.85)', dash: c * 5, fibre: true });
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

export function drawClipboard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tape?: { x: number; y: number; w: number; h: number }) {
  ctx.save();
  ctx.shadowColor = 'rgba(70,42,18,.30)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
  roundRectPath(ctx, x, y, w, h, 16); ctx.fillStyle = '#c8ac86'; ctx.fill();
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 16); ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, 'rgba(255,249,236,.24)'); g.addColorStop(0.55, 'rgba(255,246,230,.02)'); g.addColorStop(1, 'rgba(70,40,18,.18)');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.1; ctx.strokeStyle = '#6f4e32'; ctx.lineWidth = 1;
  for (let yy = y + 8; yy < y + h; yy += 9) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + Math.sin(yy * .02) * 2); ctx.stroke(); }
  ctx.restore();
  roundRectPath(ctx, x, y, w, h, 16); ctx.strokeStyle = 'rgba(112,80,48,.3)'; ctx.lineWidth = 1.2; ctx.stroke();
  // clipboard clip
  const cw = Math.min(150, w * 0.5);
  ctx.save();
  ctx.shadowColor = 'rgba(45,28,12,.28)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
  roundRectPath(ctx, x + w / 2 - cw / 2, y + 5, cw, 20, 6);
  const cg = ctx.createLinearGradient(0, y + 5, 0, y + 25); cg.addColorStop(0, '#b7aa94'); cg.addColorStop(.45, '#efe6d4'); cg.addColorStop(1, '#8f8069');
  ctx.fillStyle = cg; ctx.fill(); ctx.restore();
  if (tape) {
    ctx.save();
    ctx.shadowColor = 'rgba(55,35,16,.26)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2.5;
    roundRectPath(ctx, tape.x, tape.y, tape.w, tape.h, 5); ctx.fillStyle = 'rgba(246,226,180,.94)'; ctx.fill();
    ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(tape.x + 2, tape.y + 1, tape.w - 4, tape.h - 2); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.46)'; ctx.lineWidth = 1;
    for (let xx = tape.x - tape.h; xx < tape.x + tape.w; xx += 13) { ctx.beginPath(); ctx.moveTo(xx, tape.y + tape.h); ctx.lineTo(xx + tape.h * .7, tape.y); ctx.stroke(); }
    ctx.restore();
  }
}

export function drawScissors(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0, scale = 1, open = 0.35) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
  ctx.shadowColor = 'rgba(45,28,12,.25)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
  // blades
  ctx.strokeStyle = '#7b7f82'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-44, -8 - open * 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(-44, 8 + open * 14); ctx.stroke();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(-38, -7 - open * 11); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, 1); ctx.lineTo(-38, 7 + open * 11); ctx.stroke();
  // handles
  ctx.strokeStyle = '#a85424'; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.ellipse(11, -10, 12, 7, -0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(11, 10, 12, 7, 0.35, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(4, -7); ctx.moveTo(-2, 0); ctx.lineTo(4, 7); ctx.stroke();
  ctx.restore();
}

function drawBackgroundScreen(ctx: CanvasRenderingContext2D, w: number, h: number, pattern: CanvasPattern | null) {
  const light = ctx.createRadialGradient(w * 0.38, h * 0.22, 20, w * 0.5, h * 0.52, Math.max(w, h) * 0.95);
  light.addColorStop(0, '#f8f0e2');
  light.addColorStop(0.5, '#eadbc4');
  light.addColorStop(1, '#cdb797');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  if (pattern) {
    ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = pattern; ctx.fillRect(0, 0, w, h); ctx.restore();
  }
  // soft window light wash + vignette
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, 'rgba(255,250,238,.34)'); wash.addColorStop(0.45, 'rgba(255,255,255,0)'); wash.addColorStop(1, 'rgba(72,44,22,.12)');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, w, h);
}

let paperPatternSource: HTMLCanvasElement | null = null;
function getPaperPattern(ctx: CanvasRenderingContext2D, dpr: number): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!paperPatternSource) {
    const c = document.createElement('canvas'); c.width = 180; c.height = 180;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e7d8c1'; g.fillRect(0, 0, 180, 180);
    g.strokeStyle = 'rgba(116,86,54,.35)'; g.lineWidth = 1;
    for (let y = 2; y < 180; y += 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(180, y + 1); g.stroke(); }
    for (let x = 3; x < 180; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 1, 180); g.stroke(); }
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

    // Clipboard board with soft drop shadow.
    ctx.save();
    ctx.shadowColor = 'rgba(70,42,18,.30)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 10;
    roundRectPath(ctx, l.board.x, l.board.y, l.board.w, l.board.h, 20);
    ctx.fillStyle = '#c8ac86'; ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, l.board.x, l.board.y, l.board.w, l.board.h, 20); ctx.clip();
    const boardGrad = ctx.createLinearGradient(l.board.x, l.board.y, l.board.x + l.board.w, l.board.y + l.board.h);
    boardGrad.addColorStop(0, 'rgba(255,249,236,.24)'); boardGrad.addColorStop(0.55, 'rgba(255,246,230,.02)'); boardGrad.addColorStop(1, 'rgba(70,40,18,.18)');
    ctx.fillStyle = boardGrad; ctx.fillRect(l.board.x, l.board.y, l.board.w, l.board.h);
    ctx.globalAlpha = 0.11; ctx.strokeStyle = '#6f4e32'; ctx.lineWidth = 1.1;
    const rowsStride = l.board.h > 1600 ? 14 : 9;
    for (let y = l.board.y + 8; y < l.board.y + l.board.h; y += rowsStride) {
      ctx.beginPath(); ctx.moveTo(l.board.x, y); ctx.lineTo(l.board.x + l.board.w, y + Math.sin(y * 0.02) * 3); ctx.stroke();
    }
    ctx.restore();
    roundRectPath(ctx, l.board.x, l.board.y, l.board.w, l.board.h, 20);
    ctx.strokeStyle = 'rgba(112,80,48,.30)'; ctx.lineWidth = 1.4; ctx.stroke();

    // Inactive / previously used working threads resting beside the board.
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
      const top = l.baseTop + 26 + (th.color % 3) * 12;
      const bot = l.baseEnd - 24 - (th.color % 2) * 18;
      const pts = catmull([
        [bx, top],
        [bx + Math.sin(th.color) * 5, top + (bot - top) * 0.28],
        [bx - 4 + Math.cos(th.color) * 3, top + (bot - top) * 0.55],
        [bx + 4, top + (bot - top) * 0.8],
        [bx - 6, bot],
      ], 8);
      ctx.save();
      ctx.globalAlpha = intro ? 0.88 : 0.42;
      strokePath(ctx, pts, hex, 6.2, { shadow: true, halo: relLuminance(hex) > 0.42 ? 'rgba(58,38,24,.55)' : 'rgba(255,248,236,.8)', dash: th.color * 4 });
      // loose curl at the lower end
      const curl = catmull([[bx - 6, bot], [bx - 14, bot + 9], [bx - 4, bot + 17], [bx + 8, bot + 11]], 8);
      strokePath(ctx, curl, hex, 5.6, { shadow: false, halo: relLuminance(hex) > 0.42 ? 'rgba(58,38,24,.5)' : 'rgba(255,248,236,.78)' });
      ctx.restore();
      if (bx > xMin - 20 && bx < xMax + 20) drawThreadTag(ctx, bx, top - 15, String.fromCharCode(65 + (th.color % 26)) + (th.color >= 26 ? Math.floor(th.color / 26) : ''), hex, false, 9.5);
    }

    // Base strings.
    if (o.view === 'back') {
      // Backside woven band first, then base strings on top.
      this.drawCompletedBand(ctx, o, l, wovenLimit, true, xMin, xMax, yMin, yMax);
      for (let c = 1; c <= l.cols; c++) {
        if (l.x(c) < xMin || l.x(c) > xMax) continue;
        drawBaseString(ctx, l, c, plan.palette[plan.baseColor] ?? '#d9c2a1');
      }
    } else {
      for (let c = 1; c <= l.cols; c++) {
        if (l.x(c) < xMin || l.x(c) > xMax) continue;
        drawBaseString(ctx, l, c, plan.palette[plan.baseColor] ?? '#d9c2a1');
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
        ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#a85424' : '#fff8ec';
        ctx.fill();
        ctx.strokeStyle = active ? '#a85424' : 'rgba(110,82,55,.4)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = active ? '#fff' : '#3a2b21';
        ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
    // clipboard clip at top center
    const cx = l.worldW / 2;
    const clipW = Math.min(230, l.tape.w * 0.72);
    ctx.save();
    ctx.shadowColor = 'rgba(45,28,12,.32)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    roundRectPath(ctx, cx - clipW / 2, l.board.y + 7, clipW, 27, 7);
    const g = ctx.createLinearGradient(0, l.board.y + 7, 0, l.board.y + 34);
    g.addColorStop(0, '#b7aa94'); g.addColorStop(0.45, '#efe6d4'); g.addColorStop(1, '#8f8069');
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, cx - clipW / 2, l.board.y + 7, clipW, 27, 7);
    ctx.strokeStyle = 'rgba(74,55,34,.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = 'rgba(60,45,30,.5)';
    for (const dx of [-clipW * 0.34, clipW * 0.34]) { ctx.beginPath(); ctx.arc(cx + dx, l.board.y + 20.5, 3.2, 0, 7); ctx.fill(); }
    ctx.restore();
    // wide masking tape across all base strings
    ctx.save();
    ctx.shadowColor = 'rgba(55,35,16,.29)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
    roundRectPath(ctx, l.tape.x, l.tape.y, l.tape.w, l.tape.h, 5);
    ctx.fillStyle = 'rgba(246,226,180,.93)'; ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(l.tape.x + 2, l.tape.y + 1, l.tape.w - 4, l.tape.h - 2); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.48)'; ctx.lineWidth = 1;
    for (let x = l.tape.x - l.tape.h; x < l.tape.x + l.tape.w; x += 14) {
      ctx.beginPath(); ctx.moveTo(x, l.tape.y + l.tape.h); ctx.lineTo(x + l.tape.h * 0.7, l.tape.y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(118,88,50,.24)';
    ctx.beginPath(); ctx.moveTo(l.tape.x + 3, l.tape.y + l.tape.h - 4); ctx.lineTo(l.tape.x + l.tape.w - 3, l.tape.y + l.tape.h - 4); ctx.stroke();
    ctx.restore();
  }

  private drawCompletedBand(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions, l: WorkbenchLayout, limit: number, back: boolean, xMin: number, xMax: number, yMin: number, yMax: number) {
    const plan = o.plan;
    const start = Math.max(0, limit - l.cols * 2);
    for (let i = 0; i < limit; i++) {
      const k = plan.knots[i];
      if (!k) continue;
      if (k.row < 1 || k.row > l.rows) continue;
      const x = l.x(k.col), y = l.y(k.row);
      if (x < xMin - l.colW || x > xMax + l.colW || y < yMin - l.rowH || y > yMax + l.rowH) continue;
      const color = plan.palette[k.color] ?? '#b85436';
      const pxSize = 42 * o.camera.scale;
      drawKnotBead(ctx, x, y, color, k.dir, 1, 1, back, pxSize > 22 || back);
      if (back) {
        // carried strings / floats visible on the back of woven rows
        if (k.carried.length) {
          ctx.save(); ctx.globalAlpha = 0.75;
          k.carried.slice(0, 3).forEach((c, ci) => {
            const hx = plan.palette[c];
            if (!hx) return;
            const pts = catmull([[x - l.colW * 0.5, y - 14 + ci * 7], [x, y - 18 + ci * 9], [x + l.colW * 0.5, y - 8 + ci * 5]], 4);
            strokePath(ctx, pts, hx, 3.2, { shadow: false, halo: 'rgba(255,248,236,.6)', fibre: false });
          });
          ctx.restore();
        }
        if (k.float) {
          const hx = plan.palette[k.color];
          if (hx) {
            const pts = catmull([[x - l.colW * 0.45, y + 10], [x - l.colW * 0.1, y + 24], [x + l.colW * 0.25, y + 12]], 4);
            strokePath(ctx, pts, hx, 3.2, { shadow: false, halo: 'rgba(255,248,236,.65)', fibre: false, alpha: 0.72 });
          }
        }
      }
    }
    void start;
  }

  private drawDynamic(ctx: CanvasRenderingContext2D, o: WorkbenchDrawOptions, l: WorkbenchLayout) {
    const plan = o.plan;
    const film = buildKnotFilm(plan, o.ki, o.lang);
    const k = plan.knots[film.knotIndex];
    if (!k) return;
    const t = clamp01(o.filmT);
    const sample = sampleSim(plan, o.ki, t, o.lang);
    const baseX = l.x(k.col), rowY = l.y(k.row);
    const u = Math.min(l.colW * 0.72, l.rowH * 0.80);
    const threads = plan.threads ?? [];
    const activeIdx = threads.findIndex((th) => th.color === k.color);
    const tctx = knotThreadContext(plan, o.ki);
    const sw = film.switchInfo;
    const baseHex = plan.palette[plan.baseColor] ?? '#d9c2a1';
    const back = o.view === 'back';
    ctx.save();
    this.worldTransform(ctx, o);

    // Soft active-base highlight band on the board (behind threads).
    ctx.save();
    ctx.globalAlpha = 0.20;
    const bandGrad = ctx.createLinearGradient(0, rowY - l.rowH * 0.55, 0, rowY + l.rowH * 0.55);
    bandGrad.addColorStop(0, 'rgba(255,246,214,0)'); bandGrad.addColorStop(0.5, 'rgba(255,244,205,.9)'); bandGrad.addColorStop(1, 'rgba(255,246,214,0)');
    ctx.fillStyle = bandGrad;
    roundRectPath(ctx, l.baseTop + 2, rowY - l.rowH * 0.5, l.cols * l.colW + l.colW, l.rowH, 18);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,238,188,.42)';
    roundRectPath(ctx, baseX - l.colW * 0.42, l.baseTop + 8, l.colW * 0.84, (l.baseEnd - l.baseTop) - 16, 18);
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
            strokePath(ctx, oldSampled, oldHex, 9.5, { shadow: true, halo: relLuminance(oldHex) > 0.42 ? 'rgba(58,38,24,.55)' : 'rgba(255,248,236,.9)', alpha: 0.96 });
            if (canBeTrapped) drawThreadTag(ctx, oldPts[oldPts.length - 1][0], oldPts[oldPts.length - 1][1] - 14, letterOf(sw.from!), oldHex, false, 9);
          });
        } else {
          if (tuckP > 0.04) backDraws.push(() => strokePath(ctx, oldSampled.slice(Math.floor(oldSampled.length * 0.35)), oldHex, 9.0, { shadow: false, alpha: 0.62, behind: true }));
          frontDraws.push(() => strokePath(ctx, oldSampled.slice(0, Math.max(2, Math.floor(oldSampled.length * 0.55))), oldHex, 9.0, { shadow: true, alpha: 0.9 }));
        }
      } else {
        // Standard / Flat edge: move the old thread behind the work and out of the knot.
        const moveSeg = film.segments.find((s) => s.key === 'move-old');
        const p = moveSeg ? ease(clamp01((t - moveSeg.start) / Math.max(0.0001, moveSeg.end - moveSeg.start))) : 0;
        const outX = baseX + oldSideSign * l.colW * (sw.location === 'inside the row' ? 0.72 : 0.95);
        const outY = rowY + l.rowH * 0.42;
        const oldPts = catmull([
          startOld,
          [baseX + oldSideSign * l.colW * 0.58, rowY + l.rowH * 0.16],
          [baseX + oldSideSign * l.colW * (0.62 + 0.16 * p), rowY + l.rowH * (0.28 + 0.12 * p)],
          [outX, outY + 10],
          [outX + oldSideSign * 12, outY + 52 + p * 24],
        ], 10);
        if (p <= 0.001 && t < (moveSeg?.start ?? 0)) {
          // old thread is still active before the switch segment
        } else if (back) {
          frontDraws.push(() => strokePath(ctx, oldPts, oldHex, 9.2, { shadow: true, halo: relLuminance(oldHex) > 0.42 ? 'rgba(58,38,24,.55)' : 'rgba(255,248,236,.9)', alpha: 0.9 }));
        } else {
          backDraws.push(() => strokePath(ctx, oldPts, oldHex, 8.6, { shadow: false, alpha: 0.52, behind: true }));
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
            strokePath(ctx, pts, inact.hex, 7.4, { shadow: true, halo: relLuminance(inact.hex) > 0.42 ? 'rgba(58,38,24,.55)' : 'rgba(255,248,236,.85)', alpha: 0.85 });
          });
        }
      }
    }

    // ---- Row transition / working thread approach connector ----------------
    const rowSeg = film.segments.find((s) => s.kind === 'row');
    const rowP = rowSeg ? clamp01((t - rowSeg.start) / Math.max(0.0001, rowSeg.end - rowSeg.start)) : 1;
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
    const connectorReveal = film.rowTurn ? ease(rowP) : 1;
    if (hasRowConnector && connectorPts.length > 2) {
      const cSamples = connectorPts.slice(0, Math.max(2, Math.ceil(connectorPts.length * connectorReveal)));
      if (connectorReveal > 0.02) frontDraws.push(() => strokePath(ctx, cSamples, film.hex, 11.4, { shadow: true, halo: relLuminance(film.hex) > 0.42 ? 'rgba(52,33,19,.88)' : 'rgba(255,248,236,.95)', dash: -t * 28 }));
    }
    // Loose working thread rises from below in the gap when there is no
    // previous-knot connector (first knot, first use, colour switch, row start).
    if (!back && !hasRowConnector) {
      const tailPts = catmull([
        [entry[0] + startSign * 4, l.baseEnd + 6],
        [entry[0] + startSign * 9, l.baseEnd - 80],
        [entry[0] - 3, rowY + l.rowH * 1.35],
        [entry[0] + startSign * 5, rowY + l.rowH * 0.55],
        entry,
      ], 10);
      frontDraws.push(() => strokePath(ctx, tailPts, film.hex, 10.8, { shadow: true, halo: relLuminance(film.hex) > 0.42 ? 'rgba(52,33,19,.88)' : 'rgba(255,248,236,.95)', dash: t * 20 }));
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
        const w = active ? 12.2 : 11.4;
        strokePath(ctx, seg.pts, film.hex, w, { shadow: active && !isBack, behind: isBack, alpha: isBack ? 0.82 : 1, halo: relLuminance(film.hex) > 0.42 ? 'rgba(58,38,24,.65)' : 'rgba(255,248,236,.95)', dash: t * 52, fibre: true });
      };
      for (const seg of cleaned) {
        if (!back) {
          if (seg.back) backDraws.push(() => drawRun(seg, true));
          else frontDraws.push(() => drawRun(seg, false));
        } else {
          if (!seg.back) backDraws.push(() => strokePath(ctx, seg.pts, film.hex, active ? 10.8 : 10, { shadow: false, alpha: 0.42, halo: 'rgba(255,248,236,.4)', fibre: false }));
          else frontDraws.push(() => drawRun(seg, true));
        }
      }
      // thread tip highlight while path is still being laid
      if (active && reveal < 0.995 && tighten < 0.5) {
        const tip = slice[slice.length - 1]?.p;
        if (tip) {
          frontDraws.push(() => {
            ctx.save();
            ctx.beginPath(); ctx.arc(tip[0], tip[1], 5.2, 0, Math.PI * 2);
            ctx.fillStyle = '#fff3df'; ctx.fill();
            ctx.strokeStyle = film.hex; ctx.lineWidth = 2; ctx.stroke();
            ctx.restore();
          });
        }
      }
    };

    const h1 = hitchState(film, 1, t);
    const h2 = hitchState(film, 2, t);
    const h2Started = t >= film.hitches[1].start;
    if (h1.reveal > 0) drawHitchRuns(1, film.hitches[0].dir, h1.reveal, h1.tighten, !h2Started && t <= film.hitches[0].end + 0.0001);
    if (h2Started) {
      // Draw first wrap tight underneath, then the second hitch on top.
      drawHitchRuns(1, film.hitches[0].dir, 1, 1, false);
      drawHitchRuns(2, film.hitches[1].dir, h2.reveal, h2.tighten, true);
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
        [exitP[0] + exitSign * 2, entry[1] + l.rowH * 0.6],
        [exitP[0] - exitSign * 4, entry[1] + l.rowH * 1.3],
        [exitP[0] + 8, l.baseEnd - 28],
      ], 9);
      const tailSlice = exitTail.slice(0, Math.max(2, Math.ceil(exitTail.length * clamp01((t - settleSeg.start) / 0.06))));
      frontDraws.push(() => strokePath(ctx, tailSlice, film.hex, 8.0, { shadow: false, alpha: 0.88 }));
    }
    // Visible active-thread tag near the working tail (always inside close-up).
    if (!back) {
      const tagSide = sample.settled ? (sample.endSide === 'right' ? 1 : -1) : startSign;
      const tagX = baseX + tagSide * l.colW * 0.52;
      const tagY = rowY + l.rowH * 1.08;
      frontDraws.push(() => drawThreadTag(ctx, tagX, tagY, letterOf(k.color), film.hex, true, 9.5));
    }

    // ---- Draw layered dynamic content -------------------------------------
    // base patch dimensions used to hide behind-base runs in front view
    const patchPts = catmull([[baseX, rowY - u * 1.15], [baseX, rowY + u * 0.72]], 6);
    if (!back) {
      for (const fn of backDraws) fn();
      // redraw base string over behind-layer working/old thread for correct occlusion
      if (backDraws.length) {
        strokePath(ctx, patchPts, baseHex, 8.2, { shadow: false, halo: relLuminance(baseHex) > 0.42 ? 'rgba(58,38,24,.58)' : 'rgba(255,249,238,.85)', fibre: true, dash: k.col * 5 });
      }
      for (const fn of frontDraws) fn();
    } else {
      // Back view: base is closer to the viewer than front loops; back-layer runs are key.
      for (const fn of frontDraws) fn();
      // subtle redraw of base strings over front-layer parts only where other threads aren't wrapping back
    }

    // current knot bead settles over the tight wraps, growing over settle
    if (sample.settled) {
      const beadP = clamp01((t - settleSeg.start) / Math.max(0.0001, settleSeg.end - settleSeg.start));
      const scaleP = 0.72 + 0.28 * ease(beadP);
      drawKnotBead(ctx, baseX, rowY, film.hex, film.dir === 'R' ? 'R' : 'L', scaleP, clamp01(beadP * 1.4), back, 42 * o.camera.scale > 20);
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
