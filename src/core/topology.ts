// Topology-aware conversion candidate. Works on a high-resolution source
// classification: it detects enclosed background holes, small coherent
// foreground marks and thin protrusions, then locks at least one target knot
// for each source-supported feature before ordinary area sampling. Features are
// never invented: every lock must cover real source pixels and survive an
// enclosure check on the finished grid. Not a semantic recogniser.
import { hexToLab, labDist, rgbToOklab, type Lab } from './color';
import { compactPalette } from './gridops';
import type { Motif } from './types';

const S = 8;
type FeatureKind = 'hole' | 'mark' | 'thin';
interface Feature { kind: FeatureKind; color: number; pixels: number[]; cells: Map<number, number>; cx: number; cy: number; area: number; strong: boolean }

/** A hole is only preserved when it still reads as an enclosed opening: the
 * knot itself is background AND at least two orthogonal neighbours are
 * foreground. Without that check an almost blank grid would "keep" every
 * source hole and could win the ranking by deleting the artwork. */
export function holeIsIntact(cells: ArrayLike<number>, w: number, h: number, cell: number, bg: number): boolean {
  if (cell < 0 || cell >= w * h || cells[cell] !== bg) return false;
  const x = cell % w, y = Math.floor(cell / w);
  let fg = 0;
  if (x > 0 && cells[cell - 1] !== bg) fg++;
  if (x + 1 < w && cells[cell + 1] !== bg) fg++;
  if (y > 0 && cells[cell - w] !== bg) fg++;
  if (y + 1 < h && cells[cell + w] !== bg) fg++;
  return fg >= 2;
}

export interface TopologyInput {
  framed: HTMLCanvasElement;
  palette: string[];
  bg: number;
  w: number;
  h: number;
  base?: Motif;
}
export interface TopologyFeature { kind: FeatureKind; cell: number; cells: number[]; color: string; nx: number; ny: number }
export interface TopologyResult {
  patterns: { id: string; motif: Motif }[];
  sourceHoles: number;
  sourceMarks: number;
  sourceThin: number;
  features: TopologyFeature[];
  silhouette: Uint8Array;
  detected: boolean;
}

function distanceTransform(fg: Uint8Array, W: number, H: number): Float32Array {
  const d = new Float32Array(W * H);
  const INF = 1e6;
  for (let i = 0; i < W * H; i++) d[i] = fg[i] ? INF : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!fg[i]) continue;
    let m = d[i];
    if (x) m = Math.min(m, d[i - 1] + 1);
    if (y) m = Math.min(m, d[i - W] + 1);
    if (x && y) m = Math.min(m, d[i - W - 1] + 1.414);
    if (x + 1 < W && y) m = Math.min(m, d[i - W + 1] + 1.414);
    d[i] = m;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; if (!fg[i]) continue;
    let m = d[i];
    if (x + 1 < W) m = Math.min(m, d[i + 1] + 1);
    if (y + 1 < H) m = Math.min(m, d[i + W] + 1);
    if (x + 1 < W && y + 1 < H) m = Math.min(m, d[i + W + 1] + 1.414);
    if (x && y + 1 < H) m = Math.min(m, d[i + W - 1] + 1.414);
    d[i] = m;
  }
  return d;
}

export function topologyPatterns(input: TopologyInput): TopologyResult {
  const { framed, palette, bg, w, h } = input;
  const W = framed.width, H = framed.height, N = W * H;
  if (palette.length < 2 || W < w * S - 1 || H < h * S - 1) return { patterns: [], sourceHoles: 0, sourceMarks: 0, sourceThin: 0, features: [], silhouette: new Uint8Array(0), detected: false };
  const d = framed.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const palLab: Lab[] = palette.map(hexToLab);
  const cls = new Int16Array(N);
  const fg = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    if (d[j + 3] < 128) { cls[i] = bg; continue; }
    const a = rgbToOklab([d[j], d[j + 1], d[j + 2]]);
    let bi = 0, bd = Infinity;
    for (let k = 0; k < palLab.length; k++) { const dd = labDist(a, palLab[k]); if (dd < bd) { bd = dd; bi = k; } }
    cls[i] = bi; fg[i] = bi === bg ? 0 : 1;
  }

  // Cell statistics with a mild centre weight.
  const cells = w * h;
  const counts = Array.from({ length: cells }, () => new Float64Array(palette.length));
  const fgPix = new Float32Array(cells);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ci = Math.floor(y / S) * w + Math.floor(x / S);
    const lx = x % S, ly = y % S;
    const wx = 1 - Math.abs((lx + 0.5) / S - 0.5);
    const wy = 1 - Math.abs((ly + 0.5) / S - 0.5);
    const weight = 0.5 + wx * wy;
    const i = y * W + x;
    counts[ci][cls[i]] += weight;
    if (fg[i]) fgPix[ci]++;
  }
  const cellArea = S * S;
  const coverage = Array.from(fgPix, (v) => v / cellArea);

  // Thin protrusions: foreground pixels close to the outside on both sides.
  const dist = distanceTransform(fg, W, H);
  const thin = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (fg[i] && dist[i] <= S * 0.48) thin[i] = 1;
  const thinPix = new Float32Array(cells);
  for (let i = 0; i < N; i++) if (thin[i]) thinPix[Math.floor((i / W) / S) * w + Math.floor((i % W) / S)]++;

  const markBfs = (isSeed: (i: number) => boolean, conn8: boolean, minArea: number, maxArea: number, minDim: number, maxDim: number, borderMust: boolean) => {
    const seen = new Uint8Array(N), stack = new Int32Array(N), list: number[][] = [];
    for (let st = 0; st < N; st++) {
      if (seen[st] || !isSeed(st)) continue;
      let top = 0, border = false, area = 0, minX = W, maxX = 0, minY = H, maxY = 0;
      stack[top++] = st; seen[st] = 1; const pixels: number[] = [];
      while (top) {
        const i = stack[--top], x = i % W, y = (i / W) | 0;
        pixels.push(i); area++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        if (!x || !y || x === W - 1 || y === H - 1) border = true;
        const nbs = conn8 ? [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y ? i - W : -1, y + 1 < H ? i + W : -1, x && y ? i - W - 1 : -1, x + 1 < W && y ? i - W + 1 : -1, x && y + 1 < H ? i + W - 1 : -1, x + 1 < W && y + 1 < H ? i + W + 1 : -1] : [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y ? i - W : -1, y + 1 < H ? i + W : -1];
        for (const z of nbs) if (z >= 0 && !seen[z] && isSeed(z)) { seen[z] = 1; stack[top++] = z; }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      if (border !== borderMust) continue;
      if (area < minArea || area > maxArea || bw < minDim || bh < minDim || bw > maxDim || bh > maxDim) continue;
      list.push(pixels);
    }
    return list;
  };

  // Enclosed background holes (eyes, logo counters). Four-connectivity keeps
  // diagonal joins from leaking into the outside.
  const holePixels = markBfs((i) => cls[i] === bg, false, S * S * 0.08, S * S * 8, S * 0.4, S * 5, false);
  const features: Feature[] = [];
  for (const pixels of holePixels) {
    const cellMap = new Map<number, number>();
    let sx = 0, sy = 0;
    for (const i of pixels) {
      const ci = Math.floor((i / W) / S) * w + Math.floor((i % W) / S);
      cellMap.set(ci, (cellMap.get(ci) ?? 0) + 1);
      sx += i % W; sy += (i / W) | 0;
    }
    features.push({ kind: 'hole', color: bg, pixels, cells: cellMap, cx: sx / pixels.length, cy: sy / pixels.length, area: pixels.length, strong: true });
  }
  // Small coherent foreground marks (highlight, eye, star, window).
  const markPixels = markBfs((i) => fg[i] === 1, true, S * S * 0.06, S * S * 8, S * 0.35, S * 5, false);
  for (const pixels of markPixels) {
    const per = new Map<number, number>();
    for (const i of pixels) per.set(cls[i], (per.get(cls[i]) ?? 0) + 1);
    const color = [...per].sort((a, b) => b[1] - a[1])[0][0];
    if (color === bg) continue;
    // Contrast against the dominant surrounding class.
    const surround = new Map<number, number>();
    for (const i of pixels) {
      const x = i % W, y = (i / W) | 0;
      for (const z of [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y ? i - W : -1, y + 1 < H ? i + W : -1]) {
        if (z < 0 || cls[z] === color) continue;
        surround.set(cls[z], (surround.get(cls[z]) ?? 0) + 1);
      }
    }
    const sk = [...surround].sort((a, b) => b[1] - a[1])[0]?.[0] ?? bg;
    if (labDist(palLab[color], palLab[sk]) < 0.1) continue;
    const cellMap = new Map<number, number>();
    let sx = 0, sy = 0;
    for (const i of pixels) { const ci = Math.floor((i / W) / S) * w + Math.floor((i % W) / S); cellMap.set(ci, (cellMap.get(ci) ?? 0) + 1); sx += i % W; sy += (i / W) | 0; }
    features.push({ kind: 'mark', color, pixels, cells: cellMap, cx: sx / pixels.length, cy: sy / pixels.length, area: pixels.length, strong: pixels.length >= S * S * 0.12 });
  }
  const sourceHoles = features.filter((f) => f.kind === 'hole').length;
  const sourceMarks = features.filter((f) => f.kind === 'mark').length;
  const featureList: TopologyFeature[] = features.map((f) => {
    let cell = 0, best = -1;
    for (const [ci, n] of f.cells) if (n > best) { best = n; cell = ci; }
    return { kind: f.kind, cell, cells: [...f.cells.keys()], color: palette[f.color], nx: (cell % w + 0.5) / w, ny: (Math.floor(cell / w) + 0.5) / h };
  });
  const thinComps = markBfs((i) => thin[i] === 1, true, S * S * 0.2, S * S * 10, S * 0.25, S * 6, false);
  for (const pixels of thinComps) {
    const per = new Map<number, number>(), cellsHit = new Map<number, number>();
    for (const i of pixels) {
      per.set(cls[i], (per.get(cls[i]) ?? 0) + 1);
      const ci = Math.floor((i / W) / S) * w + Math.floor((i % W) / S);
      cellsHit.set(ci, (cellsHit.get(ci) ?? 0) + 1);
    }
    const color = [...per].sort((a, b) => b[1] - a[1])[0]?.[0] ?? bg;
    if (color === bg) continue;
    let cell = 0, best = -1;
    for (const [ci, n] of cellsHit) if (n > best) { best = n; cell = ci; }
    featureList.push({ kind: 'thin', cell, cells: [...cellsHit.keys()], color: palette[color], nx: (cell % w + 0.5) / w, ny: (Math.floor(cell / w) + 0.5) / h });
  }
  const sourceThin = thinComps.length;
  const silhouette = Uint8Array.from(coverage, (v) => v >= 0.5 ? 1 : 0);
  // Hybrid bases come from another engine (shape-clean / masked-balanced).
  // Remap their colours into this source palette so feature locks are safe.
  const nearestPalette = (hex: string): number => {
    const lab = hexToLab(hex);
    let best = 0, bd = Infinity;
    for (let k = 0; k < palLab.length; k++) { const dd = labDist(lab, palLab[k]); if (dd < bd) { bd = dd; best = k; } }
    return best;
  };
  const mappedBase = input.base && input.base.w === w && input.base.h === h
    ? input.base.cells.map((v) => nearestPalette(input.base!.palette[v]))
    : null;

  const initial = (threshold: number) => {
    const out = new Int16Array(cells);
    for (let i = 0; i < cells; i++) {
      const total = counts[i].reduce((a, b) => a + b, 0) || 1;
      let best = bg, bestN = counts[i][bg];
      for (let k = 0; k < palette.length; k++) if (k !== bg && counts[i][k] > bestN) { best = k; bestN = counts[i][k]; }
      const fgShare = 1 - counts[i][bg] / total;
      out[i] = fgShare >= threshold ? best : bg;
    }
    return out;
  };
  const dominantFg = (ci: number): number => {
    const total = counts[ci].reduce((a, b) => a + b, 0) || 1;
    let best = -1, bestN = 0;
    for (let k = 0; k < palette.length; k++) if (k !== bg && counts[ci][k] > bestN) { best = k; bestN = counts[ci][k]; }
    return best >= 0 && bestN / total >= 0.3 ? best : -1;
  };

  const build = (id: string, threshold: number, includeMarks: boolean, includeThin: boolean, thinMin: number, useBase = false): Motif | null => {
    const base = useBase && mappedBase ? Int16Array.from(mappedBase) : initial(threshold);
    const arr = base.slice();
    const lock = new Int8Array(cells).fill(-1);
    const priority = new Int8Array(cells);
    const holeLocks: number[] = [];
    // Holes first: each hole may claim its own cell so two eyes can survive.
    const enclosureInBase = (ci: number): number => {
      const x = ci % w, y = (ci / w) | 0;
      let n = 0;
      if (x && base[ci - 1] !== bg) n++;
      if (x + 1 < w && base[ci + 1] !== bg) n++;
      if (y && base[ci - w] !== bg) n++;
      if (y + 1 < h && base[ci + w] !== bg) n++;
      return n;
    };
    for (const f of features.filter((x) => x.kind === 'hole')) {
      const order = [...f.cells]
        .filter(([ci, n]) => n >= Math.max(2, cellArea * 0.06) && ci % w > 0 && ci % w < w - 1 && Math.floor(ci / w) > 0 && Math.floor(ci / w) < h - 1)
        .map(([ci, n]) => ({ ci, n, encl: enclosureInBase(ci) }))
        .filter((o) => !useBase || o.encl >= 1)
        .sort((a, b) => (useBase ? b.encl - a.encl : 0) || b.n - a.n);
      let chosen = -1;
      for (const o of order) if (lock[o.ci] === -1) { chosen = o.ci; break; }
      if (chosen < 0) continue;
      lock[chosen] = bg; priority[chosen] = 3; holeLocks.push(chosen);
    }
    if (includeMarks) {
      for (const f of features.filter((x) => x.kind === 'mark' && (x.strong || x.area >= S * S * 0.06))) {
        const order = [...f.cells].filter(([ci, n]) => n >= Math.max(2, cellArea * 0.05)).sort((a, b) => b[1] - a[1]);
        for (const [ci] of order) {
          if (priority[ci] > 2) continue;
          if (lock[ci] === -1) { lock[ci] = f.color; priority[ci] = 2; break; }
        }
      }
    }
    if (includeThin) {
      for (let ci = 0; ci < cells; ci++) {
        if (lock[ci] !== -1 && priority[ci] >= 2) continue;
        if (thinPix[ci] / cellArea < thinMin) continue;
        if (coverage[ci] < 0.08 || coverage[ci] > 0.72) continue;
        const total = counts[ci].reduce((a, b) => a + b, 0) || 1;
        let best = -1, bestN = 0;
        for (let k = 0; k < palette.length; k++) if (k !== bg && counts[ci][k] > bestN) { best = k; bestN = counts[ci][k]; }
        if (best >= 0 && bestN / total >= 0.1) { lock[ci] = best; priority[ci] = 1; }
      }
    }
    for (let ci = 0; ci < cells; ci++) if (lock[ci] >= 0) arr[ci] = lock[ci];
    // A hole only reads as a hole if it is enclosed on at least three sides;
    // otherwise it would simply merge into the outside background.
    for (const ci of holeLocks) {
      if (arr[ci] !== bg) continue;
      const x = ci % w, y = (ci / w) | 0;
      const enclosedCount = () => {
        let n = 0;
        if (x && arr[ci - 1] !== bg) n++;
        if (x + 1 < w && arr[ci + 1] !== bg) n++;
        if (y && arr[ci - w] !== bg) n++;
        if (y + 1 < h && arr[ci + w] !== bg) n++;
        return n;
      };
      if (useBase && enclosedCount() < 3) {
        // A feature may sit just outside the base silhouette. Add one or two
        // source-supported foreground cells around it so a real eye is not
        // discarded merely because the fallback outline was one cell short.
        const neighbours = [x ? ci - 1 : -1, x + 1 < w ? ci + 1 : -1, y ? ci - w : -1, y + 1 < h ? ci + w : -1]
          .filter((j) => j >= 0 && arr[j] === bg)
          .map((j) => ({ j, fg: dominantFg(j), cov: coverage[j] }))
          .filter((o) => o.fg >= 0)
          .sort((a, b) => b.cov - a.cov);
        for (const n of neighbours) {
          arr[n.j] = n.fg;
          if (enclosedCount() >= 3) break;
        }
      }
      if (enclosedCount() < 3) arr[ci] = base[ci];
    }
    return compactPalette({ w, h, cells: Array.from(arr), palette: palette.slice(), bg });
  };

  const patterns: { id: string; motif: Motif }[] = [];
  for (const v of [
    { id: 'topo-detail', threshold: 0.42, marks: true, thin: true, thinMin: 0.10, useBase: false },
    { id: 'topo-balanced', threshold: 0.5, marks: true, thin: true, thinMin: 0.18, useBase: false },
    { id: 'topo-clean', threshold: 0.56, marks: false, thin: false, thinMin: 1, useBase: false },
    ...(mappedBase ? [
      { id: 'topo-hybrid', threshold: 0.5, marks: true, thin: false, thinMin: 1, useBase: true },
      { id: 'topo-hybrid-thin', threshold: 0.5, marks: true, thin: true, thinMin: 0.18, useBase: true },
    ] : []),
  ]) {
    const motif = build(v.id, v.threshold, v.marks, v.thin, v.thinMin, v.useBase);
    if (!motif) continue;
    let out = motif;
    if (v.useBase) {
      const balanced = patterns.find((p) => p.id === 'topo-balanced')?.motif;
      if (balanced) {
        const cells = out.cells.slice();
        let changed = false;
        for (const f of features.filter((x) => x.kind === 'hole')) {
          // Skip a hole if this feature already has an enclosed cell.
          if ([...f.cells.keys()].some((ci) => cells[ci] === out.bg)) continue;
          const order = [...f.cells].sort((a, b) => b[1] - a[1]);
          for (const [ci] of order) {
            if (balanced.cells[ci] !== balanced.bg || cells[ci] === out.bg) continue;
            const x = ci % w, y = (ci / w) | 0;
            let enclosed = 0;
            if (x && cells[ci - 1] !== out.bg) enclosed++;
            if (x + 1 < w && cells[ci + 1] !== out.bg) enclosed++;
            if (y && cells[ci - w] !== out.bg) enclosed++;
            if (y + 1 < h && cells[ci + w] !== out.bg) enclosed++;
            if (enclosed >= 3) { cells[ci] = out.bg; changed = true; break; }
          }
        }
        if (changed) out = compactPalette({ ...out, cells });
      }
    }
    patterns.push({ id: v.id, motif: out });
  }
  return { patterns, sourceHoles, sourceMarks, sourceThin, features: featureList, silhouette, detected: true };
}
