// Procedural bracelet renderer. Everything is drawn from the WeaveGrid + Plan:
// knot colours, knot slant (F/B/FB/BF), the back wraps, floats, and the strings that
// actually leave each end of the work for the braids.
import type { Closure, Plan, WeaveGrid } from './types';
import { shade, mixHex, hexToRgb } from './color';

export interface RenderOpts {
  px: number; // knot width in px
  aspect: number; // rowH / knotW
  view: 'front' | 'back';
  shape: 'flat' | 'wrist';
  closure: Closure;
  ends: boolean;
  progress?: number; // knots completed (rest shown as outline)
  highlight?: number; // knot index to highlight
  baseColor: string;
  simple?: boolean; // flat cells only (thumbnails)
  background?: string | null;
}

type Ctx = CanvasRenderingContext2D;

function mk(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d')!];
}

function tiltFor(t: string): number {
  // Forward knots lean one way, backward knots the other, edge knots stand straight.
  return t === 'F' ? -0.32 : t === 'B' ? 0.32 : 0;
}

function drawKnot(ctx: Ctx, cx: number, cy: number, w: number, h: number, color: string, tilt: number, ghost: boolean) {
  ctx.save();
  ctx.translate(cx, cy);
  if (ghost) {
    ctx.globalAlpha = 0.22;
  }
  // shadow
  ctx.beginPath();
  ctx.ellipse(0, h * 0.09, w * 0.5, h * 0.55, tilt * 0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fill();
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.52, h * 0.56, tilt * 0.6, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-w * 0.18, -h * 0.22, w * 0.05, 0, 0, w * 0.62);
  g.addColorStop(0, shade(color, 0.09));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.12));
  ctx.fillStyle = g;
  ctx.fill();
  // floss strands (wrap direction)
  ctx.save();
  ctx.clip();
  ctx.rotate(tilt + 0.95);
  const lw = Math.max(0.6, w * 0.07);
  ctx.lineWidth = lw;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-w, i * w * 0.15);
    ctx.lineTo(w, i * w * 0.15);
    ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

function drawBackWrap(ctx: Ctx, cx: number, cy: number, w: number, h: number, color: string, ghost: boolean) {
  ctx.save();
  ctx.translate(cx, cy);
  if (ghost) ctx.globalAlpha = 0.22;
  for (const dy of [-h * 0.22, h * 0.22]) {
    ctx.beginPath();
    const rh = h * 0.2;
    ctx.ellipse(0, dy, w * 0.5, rh, 0, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(0, dy - rh, 0, dy + rh);
    g.addColorStop(0, shade(color, 0.06));
    g.addColorStop(1, shade(color, -0.12));
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();
}

/** Colours of all strings leaving the top (start) and bottom (end) of the work. */
export function endStrings(plan: Plan, baseColor: string): { start: string[]; end: string[] } {
  const base = new Array(plan.cols).fill(baseColor);
  const startLead: string[] = [];
  const endLead: string[] = [];
  for (const t of plan.threads) {
    if (t.firstKnot === 0 || plan.knots[t.firstKnot].row === 1) startLead.push(plan.palette[t.color]);
    const retiredEarly = plan.knots.some((k) => k.retire.includes(t.color));
    if (!retiredEarly) endLead.push(plan.palette[t.color]);
  }
  return { start: [...base, ...startLead], end: [...base, ...endLead] };
}

function braid(ctx: Ctx, x: number, y0: number, len: number, w: number, colors: string[], dirDown: boolean) {
  // three strands, chevron ovals alternating
  const seg = w * 0.62;
  const n = Math.max(2, Math.floor(len / seg));
  const groups = [0, 1, 2].map((g) => {
    const cs = colors.filter((_, i) => i % 3 === g);
    return cs.length ? dominant(cs) : colors[0];
  });
  for (let i = 0; i < n; i++) {
    const yy = dirDown ? y0 + i * seg : y0 - i * seg;
    const side = i % 2 ? 1 : -1;
    const col = groups[i % 3];
    ctx.save();
    ctx.translate(x + side * w * 0.17, yy);
    ctx.rotate(side * (dirDown ? 0.6 : -0.6));
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.32, seg * 0.62, 0, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
    g.addColorStop(0, shade(col, -0.1));
    g.addColorStop(0.5, shade(col, 0.07));
    g.addColorStop(1, shade(col, -0.12));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }
  // tail tassel
  const ty = dirDown ? y0 + n * seg : y0 - n * seg;
  ctx.save();
  ctx.strokeStyle = shade(groups[0], -0.05);
  ctx.lineWidth = Math.max(1, w * 0.08);
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(x, ty);
    ctx.lineTo(x + i * w * 0.1, ty + (dirDown ? 1 : -1) * seg * 1.6);
    ctx.stroke();
  }
  ctx.restore();
  return ty;
}

function dominant(cs: string[]): string {
  const m = new Map<string, number>();
  cs.forEach((c) => m.set(c, (m.get(c) || 0) + 1));
  let best = cs[0], n = 0;
  m.forEach((v, k) => { if (v > n) { n = v; best = k; } });
  return best;
}

function fan(ctx: Ctx, xs: number[], yEdge: number, targets: number[], yT: number, colors: string[], lw: number) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = lw;
  xs.forEach((x, i) => {
    ctx.beginPath();
    ctx.moveTo(x, yEdge);
    const tx = targets[i];
    ctx.bezierCurveTo(x, (yEdge + yT) / 2, tx, (yEdge + yT) / 2, tx, yT);
    ctx.strokeStyle = shade(colors[i] ?? colors[0], -0.04);
    ctx.stroke();
  });
  ctx.restore();
}

/** Draw the woven strip in weaving space (top = start, left = base string 1 as you face the work). */
export function renderStrip(grid: WeaveGrid, plan: Plan | null, o: RenderOpts): HTMLCanvasElement {
  const kw = o.px;
  const rh = o.px * o.aspect;
  const W = grid.cols, H = grid.rows;
  const bodyW = W * kw, bodyH = H * rh;
  const endLen = o.ends ? kw * 14 : 0;
  const pad = o.ends ? kw * 1.2 : 0;
  const [c, ctx] = mk(bodyW + pad * 2, bodyH + endLen * 2);
  const ox = pad, oy = endLen;
  const back = o.view === 'back';
  const prog = o.progress ?? Infinity;

  // knot index lookup
  const idxAt = new Int32Array(W * H).fill(-1);
  const typeAt: string[] = new Array(W * H).fill('F');
  if (plan) plan.knots.forEach((k) => { idxAt[(k.row - 1) * W + k.col - 1] = k.i; typeAt[(k.row - 1) * W + k.col - 1] = k.type; });

  // ends
  if (o.ends && plan) {
    const es = endStrings(plan, o.baseColor);
    const lw = Math.max(1, kw * 0.22);
    const drawEnd = (colors: string[], top: boolean) => {
      const yEdge = top ? oy : oy + bodyH;
      const n = colors.length;
      const xs = colors.map((_, i) => ox + ((i + 0.5) / n) * bodyW);
      const two = o.closure !== 'loop' || !top;
      const centers = two ? [ox + bodyW * 0.3, ox + bodyW * 0.7] : [ox + bodyW / 2];
      const targets = xs.map((x) => (two ? (x < ox + bodyW / 2 ? centers[0] : centers[1]) : centers[0]));
      const yT = top ? yEdge - kw * 2.2 : yEdge + kw * 2.2;
      fan(ctx, xs, yEdge, targets, yT, colors, lw);
      if (o.closure === 'loop' && top) {
        // braided loop
        const r = Math.min(bodyW * 0.34, kw * 4);
        const cy = yT - r * 1.1;
        ctx.save();
        const seg = kw * 0.62;
        const steps = Math.floor((2 * Math.PI * r) / seg);
        const col = dominant(colors);
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2 + Math.PI / 2;
          const x = centers[0] + Math.cos(a) * r * 0.75;
          const y = cy + Math.sin(a) * r;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + (i % 2 ? 0.6 : -0.6));
          ctx.beginPath();
          ctx.ellipse(0, 0, kw * 0.3, seg * 0.6, 0, 0, Math.PI * 2);
          ctx.fillStyle = i % 3 ? shade(col, -0.05) : shade(col, 0.06);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      } else {
        const half = Math.ceil(colors.length / 2);
        const groups = two ? [colors.slice(0, half), colors.slice(half)] : [colors];
        centers.forEach((cx, gi) => braid(ctx, cx, yT, endLen - kw * 4.5, kw, groups[gi].length ? groups[gi] : colors, !top));
        if (o.closure === 'sliding' && !top) {
          // a sliding knot is tied when the ends are crossed; show the wrapped knot on the end braids
          const y = yT + kw * 3.2;
          ctx.save();
          ctx.fillStyle = shade(o.baseColor, -0.06);
          for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            ctx.ellipse(ox + bodyW / 2, y + i * kw * 0.42, bodyW * 0.36, kw * 0.24, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,.18)';
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    };
    drawEnd(back ? es.start : es.start, true);
    drawEnd(es.end, false);
  }

  // body background (gaps between knots show the core)
  ctx.fillStyle = shade(o.baseColor, -0.22);
  roundRect(ctx, ox - kw * 0.05, oy - rh * 0.05, bodyW + kw * 0.1, bodyH + rh * 0.1, kw * 0.3);
  ctx.fill();

  for (let r = 0; r < H; r++)
    for (let cc = 0; cc < W; cc++) {
      const col = back ? W - 1 - cc : cc; // mirrored when seen from the back
      const v = grid.cells[r * W + col];
      const color = grid.palette[v];
      const ki = idxAt[r * W + col];
      const ghost = ki >= 0 && ki >= prog;
      const x = ox + cc * kw + kw / 2, y = oy + r * rh + rh / 2;
      if (o.simple) {
        ctx.fillStyle = ghost ? mixHex(color, '#ffffff', 0.7) : color;
        ctx.fillRect(x - kw / 2, y - rh / 2, kw + 0.5, rh + 0.5);
      } else if (back) drawBackWrap(ctx, x, y, kw, rh, color, ghost);
      else drawKnot(ctx, x, y, kw * 0.98, rh * 0.98, color, tiltFor(typeAt[r * W + col]), ghost);
    }

  // floats on the back
  if (back && plan && plan.carry === 'float' && !o.simple) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, kw * 0.16);
    for (const k of plan.knots) {
      if(k.i>=prog)continue;
      if(k.tuckPrevious!==undefined){
        const y=oy+(k.row-0.5)*rh;
        ctx.strokeStyle=shade(grid.palette[k.tuckPrevious],-0.05);ctx.beginPath();ctx.moveTo(ox+(W-k.gapBefore)*kw,y-rh*0.12);ctx.lineTo(ox+(W-k.gapAfter)*kw,y+rh*0.12);ctx.stroke();
      }
      if (!k.float) continue;
      const gx = (g: number) => ox + (W - g) * kw; // mirrored gap position
      const y1 = oy + (k.row - 0.5) * rh;
      const y0 = oy + (Math.max(1, k.float.fromRow) - 0.5) * rh;
      ctx.strokeStyle = shade(grid.palette[k.color], -0.05);
      ctx.beginPath();
      ctx.moveTo(gx(k.float.fromGap), y0);
      ctx.lineTo(gx(k.gapBefore), y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (o.highlight !== undefined && plan && plan.knots[o.highlight]) {
    const k = plan.knots[o.highlight];
    const cc = back ? W - k.col : k.col - 1;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, kw * 0.14);
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 4;
    roundRect(ctx, ox + cc * kw - 1, oy + (k.row - 1) * rh - 1, kw + 2, rh + 2, kw * 0.2);
    ctx.stroke();
    ctx.restore();
  }
  return c;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Bracelet as worn/laid out: horizontal, start on the left, base string 1 at the bottom. */
export function renderBracelet(grid: WeaveGrid, plan: Plan | null, o: RenderOpts): HTMLCanvasElement {
  if (o.shape === 'wrist') return renderWrist(grid, plan, o);
  const strip = renderStrip(grid, plan, o);
  const [c, ctx] = mk(strip.height, strip.width);
  if (o.background) {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.translate(0, strip.width);
  ctx.rotate(-Math.PI / 2);
  if (o.view === 'back') {
    // flipping the bracelet over its long axis mirrors base strings; already done in strip
  }
  ctx.drawImage(strip, 0, 0);
  return c;
}

/** Wrist-shaped preview: the woven band wrapped around an oval, seen slightly from above. */
function renderWrist(grid: WeaveGrid, plan: Plan | null, o: RenderOpts): HTMLCanvasElement {
  const front = renderStrip(grid, plan, { ...o, ends: false, view: 'front', shape: 'flat' });
  const backS = renderStrip(grid, plan, { ...o, ends: false, view: 'back', shape: 'flat' });
  const L = front.height, Wd = front.width; // strip: width = band width, height = length
  const gapFrac = 0.06; // closure gap at the back
  const R = L / (2 * Math.PI * (1 - gapFrac));
  const ry = R * 0.38;
  const outW = R * 2 + Wd * 1.2, outH = ry * 2 + Wd * 1.8;
  const [c, ctx] = mk(outW, outH);
  if (o.background) {
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  const cx = outW / 2, cy = outH / 2 - Wd * 0.1;
  const slices = Math.max(60, Math.ceil(L / 2));
  const pt = (t: number) => {
    const a = Math.PI / 2 + (gapFrac / 2 + t * (1 - gapFrac)) * Math.PI * 2; // start right after the gap at the back
    return { x: cx + Math.cos(a + Math.PI) * R, y: cy + Math.sin(a + Math.PI) * ry, s: Math.sin(a + Math.PI) };
  };
  const draw = (frontHalf: boolean) => {
    for (let i = 0; i < slices; i++) {
      const p0 = pt(i / slices), p1 = pt((i + 1) / slices);
      const isFront = (p0.s + p1.s) / 2 >= 0;
      if (frontHalf !== isFront) continue;
      const sy = (i / slices) * L;
      const sh = L / slices;
      const src = isFront ? front : backS;
      ctx.save();
      // local x (across the band) -> screen y, local y (along the band) -> tangent step
      ctx.setTransform(0, 1, (p1.x - p0.x) / sh, (p1.y - p0.y) / sh, p0.x, p0.y - Wd / 2);
      ctx.drawImage(src, 0, sy, Wd, sh + 0.6, 0, 0, Wd, sh + 0.6);
      if (!isFront) {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(0, 0, Wd, sh + 0.6);
      } else {
        // soft shading towards the sides
        const shadeA = 0.28 * (1 - Math.abs((p0.s + p1.s) / 2));
        ctx.fillStyle = `rgba(0,0,0,${shadeA.toFixed(3)})`;
        ctx.fillRect(0, 0, Wd, sh + 0.6);
      }
      ctx.restore();
    }
  };
  draw(false);
  draw(true);
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), type, 0.92));
}

export function downloadBlob(b: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export function rgbaOf(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
