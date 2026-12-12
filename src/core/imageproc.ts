// Local image-to-pattern pipeline (no network, no AI):
// frame (crop/rotate/scale/pan) -> adjust -> background removal -> sharpen ->
// palette (k-means++ in OKLab, deterministic) -> per-knot sampling with
// saliency-weighted voting -> despeckle -> optional outline.
import { clamp, hexToLab, labDist, linearToOklab, oklabToRgb, rgbToHex, srgbToLinear8, nearestThread, type Lab } from './color';
import { makeCanvas } from './canvas';
import type { Motif } from './types';
import { refineSupportedCells, outline, mergeSimilar, compactPalette } from './gridops';

export interface Frame {
  rotate: number; // degrees
  zoom: number; // 1 = selected fit
  fit?: 'contain' | 'cover'; // old saved frames without fit retain cover
  panX: number; // -1..1 fraction of frame width
  panY: number;
  flipH: boolean;
}

export interface ConvertParams {
  w: number; // art width in knots
  h: number; // art height in knots
  cellAspect: number; // physical width/height of one art cell
  colors: number; // total colours including background
  frame: Frame;
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  detail: number; // 0..100 (saliency + sharpening)
  bgMode: 'auto' | 'none'; // auto: flood-remove background similar to the border
  bgTolerance: number; // 0..100
  bgColor: string; // colour for background/transparent areas
  explicitBackground?: boolean; // separate source exterior and selected bracelet background
  threshold: number | null; // two-colour mode: luminance threshold 0..255
  invert: boolean;
  sampling: 'sharp' | 'smooth' | 'structure';
  despeckle: number; // 0..2 passes
  outline: string | null;
  snapThreads: boolean;
  seed: number;
}

export const defaultFrame = (): Frame => ({ rotate: 0, zoom: 1, panX: 0, panY: 0, flipH: false, fit: 'contain' });

export function defaultParams(w: number, h: number, cellAspect: number): ConvertParams {
  return {
    w, h, cellAspect, colors: 3, frame: defaultFrame(), brightness: 0, contrast: 0, saturation: 0, detail: 55,
    bgMode: 'none', bgTolerance: 28, bgColor: '#f3ead8', threshold: null, invert: false, sampling: 'sharp',
    despeckle: 1, outline: null, snapThreads: false, seed: 7,
  };
}

/** Decode a File/Blob into a canvas (max 1400px), keeping transparency. */
export async function loadImage(blob: Blob, maxDim = 1400): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap | HTMLImageElement;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    bmp = await new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('decode'));
      img.src = URL.createObjectURL(blob);
    });
  }
  const sw = (bmp as any).width, sh = (bmp as any).height;
  const s = Math.min(1, maxDim / Math.max(sw, sh));
  const c = makeCanvas();
  c.width = Math.max(1, Math.round(sw * s));
  c.height = Math.max(1, Math.round(sh * s));
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp as any, 0, 0, c.width, c.height);
  return c;
}

/** Draw the source into a box of outW x outH using the frame transform ("cover" fit at zoom 1). */
const opaquePadCache = new WeakMap<HTMLCanvasElement, string | null>();
/** Padding colour for an opaque source. Transparent sources keep transparent
 * padding; opaque sources must not gain fake transparency from letterboxing,
 * otherwise the converter misreads them as transparent artwork and collapses
 * their palette. */
function opaquePad(src: HTMLCanvasElement): string | null {
  if (opaquePadCache.has(src)) return opaquePadCache.get(src)!;
  const c = makeCanvas(); c.width = 24; c.height = 24;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, 24, 24);
  const d = x.getImageData(0, 0, 24, 24).data;
  const border: [number, number, number][] = [];
  for (let y = 0; y < 24; y++) for (let X = 0; X < 24; X++) {
    if (X && y && X !== 23 && y !== 23) continue;
    const i = (y * 24 + X) * 4;
    if (d[i + 3] < 128) { opaquePadCache.set(src, null); return null; }
    border.push([d[i], d[i + 1], d[i + 2]]);
  }
  const med = [0, 1, 2].map((ch) => border.map((v) => v[ch]).sort((a, b) => a - b)[Math.floor(border.length / 2)]);
  const hex = '#' + med.map((v) => v.toString(16).padStart(2, '0')).join('');
  opaquePadCache.set(src, hex);
  return hex;
}
export function drawFramed(src: HTMLCanvasElement, frame: Frame, outW: number, outH: number, aspectFix = 1): HTMLCanvasElement {
  const c = makeCanvas();
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const pad = opaquePad(src);
  if (pad) { ctx.fillStyle = pad; ctx.fillRect(0, 0, outW, outH); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const rad = (frame.rotate * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  // Rotated source bounding box
  const bw = src.width * cos + src.height * sin;
  const bh = src.width * sin + src.height * cos;
  // aspectFix = physical width/height of one output cell. Measured in horizontal-pixel units the
  // box is outW wide and outH/aspectFix tall; the vertical axis is then stretched by aspectFix.
  const physH = outH / aspectFix;
  const scale = (frame.fit === 'contain' ? Math.min(outW / bw, physH / bh) : Math.max(outW / bw, physH / bh)) * frame.zoom;
  ctx.translate(outW / 2 + frame.panX * outW, outH / 2 + frame.panY * outH);
  ctx.scale(1, aspectFix);
  ctx.rotate(rad);
  ctx.scale(scale * (frame.flipH ? -1 : 1), scale);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Brightness / contrast / saturation in place on 8-bit RGBA. */
export function adjust(img: ImageData, brightness: number, contrast: number, saturation: number) {
  const d = img.data;
  const b = brightness * 1.28;
  const c = (259 * (contrast * 1.275 + 255)) / (255 * (259 - contrast * 1.275));
  const s = 1 + saturation / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], bl = d[i + 2];
    r = c * (r - 128) + 128 + b; g = c * (g - 128) + 128 + b; bl = c * (bl - 128) + 128 + b;
    const l = 0.299 * r + 0.587 * g + 0.114 * bl;
    r = l + (r - l) * s; g = l + (g - l) * s; bl = l + (bl - l) * s;
    d[i] = clamp(r, 0, 255); d[i + 1] = clamp(g, 0, 255); d[i + 2] = clamp(bl, 0, 255);
  }
}

/** Unsharp mask (3x3 box blur based). amount 0..2 */
export function sharpen(img: ImageData, amount: number) {
  if (amount <= 0) return;
  const { width: w, height: h, data: d } = img;
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        let s = 0;
        for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) s += src[((y + yy) * w + x + xx) * 4 + ch];
        const blur = s / 9;
        d[i + ch] = clamp(src[i + ch] + (src[i + ch] - blur) * amount, 0, 255);
      }
    }
}

/** Mark pixels connected to the border and similar to the border colour as transparent. */
export function removeBackground(img: ImageData, tolerance: number): number {
  const { width: w, height: h, data: d } = img;
  const lab = (i: number): Lab => linearToOklab(srgbToLinear8(d[i]), srgbToLinear8(d[i + 1]), srgbToLinear8(d[i + 2]));
  // Estimate background from opaque border pixels (median in L, mean of the closest half).
  const border: Lab[] = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = (y * w + x) * 4; if (d[i + 3] > 128) border.push(lab(i)); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = (y * w + x) * 4; if (d[i + 3] > 128) border.push(lab(i)); }
  if (border.length < 4) return 0;
  // Find the densest border colour: pick the border sample with most neighbours within tol.
  const tol = 0.02 + (tolerance / 100) * 0.22;
  let best = border[0], bestN = -1;
  const step = Math.max(1, Math.floor(border.length / 120));
  for (let i = 0; i < border.length; i += step) {
    let n = 0;
    for (let j = 0; j < border.length; j += step) if (labDist(border[i], border[j]) < tol) n++;
    if (n > bestN) { bestN = n; best = border[i]; }
  }
  if (bestN < border.length / step / 4) return 0; // border is not uniform enough
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => { const p = y * w + x; if (!seen[p]) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  let removed = 0;
  while (stack.length) {
    const p = stack.pop()!;
    const i = p * 4;
    const transparent = d[i + 3] < 128;
    if (!transparent && labDist(lab(i), best) > tol) continue;
    d[i + 3] = 0;
    removed++;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return removed;
}

/** Weighted k-means++ in OKLab. Deterministic for a given seed. */
export function kmeans(points: Lab[], weights: number[], k: number, seed: number, iters = 14): Lab[] {
  if (!points.length) return [];
  k = Math.min(k, points.length);
  const r = rng(seed);
  const centers: Lab[] = [];
  // Start from the heaviest point for stability.
  let hi = 0;
  weights.forEach((w, i) => { if (w > weights[hi]) hi = i; });
  centers.push(points[hi].slice() as Lab);
  const d2 = new Float64Array(points.length);
  while (centers.length < k) {
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      let m = Infinity;
      for (const c of centers) m = Math.min(m, labDist(points[i], c) ** 2);
      d2[i] = m * weights[i];
      sum += d2[i];
    }
    if (sum <= 0) break;
    let t = r() * sum;
    let pick = 0;
    for (let i = 0; i < points.length; i++) { t -= d2[i]; if (t <= 0) { pick = i; break; } }
    centers.push(points[pick].slice() as Lab);
  }
  const assign = new Int32Array(points.length);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < points.length; i++) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) { const dd = labDist(points[i], centers[c]); if (dd < bd) { bd = dd; bi = c; } }
      assign[i] = bi;
    }
    const acc = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < points.length; i++) {
      const a = acc[assign[i]], w = weights[i];
      a[0] += points[i][0] * w; a[1] += points[i][1] * w; a[2] += points[i][2] * w; a[3] += w;
    }
    centers.forEach((c, j) => { const a = acc[j]; if (a[3] > 0) { c[0] = a[0] / a[3]; c[1] = a[1] / a[3]; c[2] = a[2] / a[3]; } });
  }
  return centers;
}

export interface ConvertResult {
  motif: Motif;
  framed: HTMLCanvasElement; // what the converter saw (after framing, adjustments, bg removal)
  bgRemovedPx: number;
}

/** Full conversion. */
export function convert(src: HTMLCanvasElement, p: ConvertParams): ConvertResult {
  const S = 8; // supersampling per knot
  const pw = p.w * S;
  const ph = Math.max(1, Math.round(p.h * S));
  // Art cells are cellAspect wide per 1 tall physically; render so each cell is SxS px while
  // keeping the image's physical proportions.
  const framed = drawFramed(src, p.frame, pw, ph, p.cellAspect);
  const ctx = framed.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, pw, ph);
  adjust(img, p.brightness, p.contrast, p.saturation);
  let bgRemovedPx = 0;
  if (p.bgMode === 'auto') bgRemovedPx = removeBackground(img, p.bgTolerance);
  sharpen(img, (p.detail / 100) * 1.2);
  ctx.putImageData(img, 0, 0);

  const d = img.data;
  const N = pw * ph;
  const labs: Lab[] = new Array(N);
  const alpha = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    alpha[i] = d[j + 3];
    labs[i] = linearToOklab(srgbToLinear8(d[j]), srgbToLinear8(d[j + 1]), srgbToLinear8(d[j + 2]));
  }
  const bgLab = hexToLab(p.bgColor);
  const opaque = (i: number) => alpha[i] >= 128;

  // ---- Palette (index 0 = background) ----
  let anyTransparent = false;
  for (let i = 0; i < N; i++) if (!opaque(i)) { anyTransparent = true; break; }
  const tL = p.threshold !== null ? Math.cbrt(srgbToLinear8(p.threshold)) : 0; // OKLab L of the threshold grey
  let pal: Lab[];
  let bgHex = p.bgColor;
  if (p.threshold !== null) {
    let sum: Lab = [0, 0, 0], n = 0;
    for (let i = 0; i < N; i++)
      if (opaque(i) && (labs[i][0] < tL) !== p.invert) { sum = [sum[0] + labs[i][0], sum[1] + labs[i][1], sum[2] + labs[i][2]]; n++; }
    pal = [bgLab, n ? [sum[0] / n, sum[1] / n, sum[2] / n] : [0.25, 0, 0]];
  } else {
    const pts: Lab[] = [];
    const ws: number[] = [];
    const stride = Math.max(1, Math.floor(N / 6000));
    for (let i = 0; i < N; i += stride) if (opaque(i)) { pts.push(labs[i]); ws.push(1); }
    if (anyTransparent) {
      pal = [bgLab, ...kmeans(pts, ws, Math.max(1, p.colors - 1), p.seed)];
    } else {
      // Opaque image: learn all colours, the cluster covering most of the border is the background.
      const all = kmeans(pts, ws, Math.max(2, p.colors), p.seed);
      const borderCount = new Array(all.length).fill(0);
      const tally = (i: number) => { borderCount[nearest(all, labs[i], 0)]++; };
      for (let x = 0; x < pw; x++) { tally(x); tally((ph - 1) * pw + x); }
      for (let y = 0; y < ph; y++) { tally(y * pw); tally(y * pw + pw - 1); }
      let bi = 0;
      for (let j = 1; j < all.length; j++) if (borderCount[j] > borderCount[bi]) bi = j;
      pal = [all[bi], ...all.filter((_, j) => j !== bi)];
      // If no background was actually removed, preserve the learned source colour.
      // Otherwise labels were learned against one colour but rendered with another.
      bgHex = rgbToHex(oklabToRgb(all[bi]));
    }
  }

  // Label every pixel.
  const label = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    if (!opaque(i)) label[i] = 0;
    else if (p.threshold !== null) label[i] = (labs[i][0] < tL) !== p.invert ? 1 : 0;
    else label[i] = nearest(pal, labs[i], 0);
  }

  // ---- Per knot sampling ----
  const K = pal.length;
  const cellLabel = new Int16Array(p.w * p.h);
  const cellMean: Lab[] = [];
  const counts: Float64Array[] = [];
  for (let cy = 0; cy < p.h; cy++)
    for (let cx = 0; cx < p.w; cx++) {
      const y0 = Math.floor((cy * ph) / p.h), y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * ph) / p.h));
      const x0 = cx * S, x1 = x0 + S;
      const cnt = new Float64Array(K);
      let m: Lab = [0, 0, 0], tw = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = y * pw + x;
          // centre-weighted
          const wx = 1 - Math.abs((x - x0 + 0.5) / S - 0.5);
          const wy = 1 - Math.abs((y - y0 + 0.5) / (y1 - y0) - 0.5);
          const w = 0.5 + wx * wy;
          cnt[label[i]] += w;
          const L = opaque(i) ? labs[i] : bgLab;
          m = [m[0] + L[0] * w, m[1] + L[1] * w, m[2] + L[2] * w];
          tw += w;
        }
      m = [m[0] / tw, m[1] / tw, m[2] / tw];
      cellMean.push(m);
      counts.push(cnt);
    }
  const sal = p.detail / 100;
  // Estimate the dominant source colour in each cell before spatial refinement.
  const dominant = counts.map(c => { let best = 0; for (let j = 1; j < c.length; j++) if (c[j] > c[best]) best = j; return best; });
  for (let cy = 0; cy < p.h; cy++)
    for (let cx = 0; cx < p.w; cx++) {
      const idx = cy * p.w + cx;
      const cnt = counts[idx];
      if (p.sampling === 'smooth') {
        // Threshold is a binary mask, not a nearest-colour operation. This also
        // preserves the selected polarity when background and ink are similar.
        cellLabel[idx] = p.threshold !== null ? (cnt[1] > cnt[0] ? 1 : 0) : nearest(pal, cellMean[idx], 0);
        continue;
      }
      // neighbourhood mean (3x3) for saliency
      let nm: Lab = [0, 0, 0], nn = 0;
      for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) {
        const X = cx + xx, Y = cy + yy;
        if (X < 0 || Y < 0 || X >= p.w || Y >= p.h) continue;
        const q = cellMean[Y * p.w + X]; nm = [nm[0] + q[0], nm[1] + q[1], nm[2] + q[2]]; nn++;
      }
      nm = [nm[0] / nn, nm[1] / nn, nm[2] / nn];
      const tot = cnt.reduce((a, b) => a + b, 0);
      let best = 0, bs = -1;
      for (let j = 0; j < K; j++) {
        if (!cnt[j]) continue;
        const cov = cnt[j] / tot;
        const saliency = Math.min(1, labDist(pal[j], nm) / 0.35);
        let score = cov * (1 + sal * 2.2 * saliency * (cov > 0.12 ? 1 : 0));
        if (p.sampling === 'structure') {
          // A narrow stroke supported by adjacent cells is different from random noise.
          // Preserve negative space and diagonals symmetrically, including background holes.
          let support = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || cx+dx < 0 || cx+dx >= p.w || cy+dy < 0 || cy+dy >= p.h) continue;
            const ni = (cy+dy)*p.w+cx+dx, nc = counts[ni];
            const nt = nc.reduce((a,b)=>a+b,0);
            if (dominant[ni] === j || (nt && nc[j]/nt >= 0.28)) support++;
          }
          score = cov + (cov >= 0.16 ? 0.19 * saliency * Math.min(1,support/2) : 0);
          // Retain a high-contrast enclosed one-cell detail even without same-colour neighbours.
          if (cov >= 0.23 && saliency > 0.8 && support === 0) score += 0.14;
        }
        if (score > bs) { bs = score; best = j; }
      }
      cellLabel[idx] = best;
    }

  // Build motif
  let palette = pal.map((l, i) => (i === 0 ? bgHex : rgbToHex(oklabToRgb(l))));
  if (p.snapThreads) palette = palette.map((h, i) => (i === 0 ? h : nearestThread(h).hex));
  const cells = refineSupportedCells(p.w, p.h, cellLabel, counts, p.despeckle);
  let motif: Motif = { w: p.w, h: p.h, cells, palette, bg: 0 };
  motif = mergeSimilar(motif, 0.03);
  if (p.outline) motif = outline(motif, p.outline);
  motif = compactPalette(motif);
  return { motif, framed, bgRemovedPx };
}

function nearest(pal: Lab[], c: Lab, from: number): number {
  let bi = from, bd = Infinity;
  for (let j = from; j < pal.length; j++) { const d = labDist(pal[j], c); if (d < bd) { bd = d; bi = j; } }
  return bi;
}

/** Score how well a given knot count reproduces the framed image (lower = better). */
export function reconstructionError(src: HTMLCanvasElement, p: ConvertParams): number {
  const r = convert(src, p);
  const f = r.framed;
  const fd = f.getContext('2d')!.getImageData(0, 0, f.width, f.height).data;
  const pal = r.motif.palette.map(hexToLab);
  const bg = hexToLab(r.motif.palette[r.motif.bg]);
  let err = 0, n = 0;
  const step = Math.max(1, Math.floor(f.width / 64));
  for (let y = 0; y < f.height; y += step)
    for (let x = 0; x < f.width; x += step) {
      const i = (y * f.width + x) * 4;
      const L: Lab = fd[i + 3] < 128 ? bg : linearToOklab(srgbToLinear8(fd[i]), srgbToLinear8(fd[i + 1]), srgbToLinear8(fd[i + 2]));
      const cx = Math.min(r.motif.w - 1, Math.floor((x / f.width) * r.motif.w));
      const cy = Math.min(r.motif.h - 1, Math.floor((y / f.height) * r.motif.h));
      err += labDist(L, pal[r.motif.cells[cy * r.motif.w + cx]]);
      n++;
    }
  return err / n;
}
