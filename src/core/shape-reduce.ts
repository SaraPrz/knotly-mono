// Shape-aware narrow-width pixel-art simplification.
// Works directly on the framed source (or immutable edited master) at the
// requested knot grid: preserves silhouette mass and negative space, locks
// source holes/marks, detects near-symmetry, and produces four genuinely
// different interpretations without changing the requested physical width.
import { rgbToOklab, hexToLab, labDist, hexToRgb, oklabToRgb, rgbToHex, type Lab } from './color';
import { compactPalette, resampleEdited } from './gridops';
import { exteriorMask } from './subject-background';
import { holeIsIntact, type TopologyResult } from './topology';
import { simplifyMotif, applyProtection, type ProtectedPoint } from './narrow-strategies';
import { kmeans } from './imageproc';
import type { Motif, Orientation } from './types';

export type NarrowRole = 'recognizable' | 'minimalist' | 'closest' | 'easy';

export interface NarrowCandidate {
  role: NarrowRole;
  id: string;
  motif: Motif;
  symmetry: number;
  symmetryApplied: boolean;
  maskUsed: boolean;
  featureTotal: number;
  featureKept: number;
}

export interface ShapeReduceInput {
  /** Prepared, framed image to simplify (exactly the source the converter sees). */
  framed: HTMLCanvasElement;
  w: number;
  h: number;
  orientation: Orientation;
  palette: string[];
  bg: number;
  /** Palette budget including the background. */
  colors: number;
  topology?: TopologyResult | null;
  protectedPoints?: ProtectedPoint[];
  /** Direct conversion retained as the "closest to original" reference. */
  closest?: Motif | null;
}

const SAMPLE = 4;

function nearestPalette(labs: Lab[], p: Lab): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < labs.length; i++) {
    const d = labDist(labs[i], p);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

function motifFromLabels(cells: number[], palette: string[], bg: number, w: number, h: number): Motif {
  const m: Motif = { w, h, cells: cells.slice(), palette: palette.slice(), bg };
  return compactPalette(m);
}

/** Build a subject-focused palette from the framed source. Existing foreground
 * colours and feature colours are kept first; extra palette slots (for example
 * pale fills/outline colours lost when a global quantizer merged them into a
 * similar background) are filled by clustering only foreground pixels. */
function buildSubjectPalette(
  reduced: Uint8ClampedArray,
  RW: number,
  RH: number,
  fgMask: Uint8Array | null,
  originalPalette: string[],
  originalBg: number,
  budget: number,
  featureColors: string[],
  syntheticBg: boolean,
): string[] {
  const bgHex = originalPalette[originalBg] ?? originalPalette[0] ?? '#ffffff';
  const bgLab = hexToLab(bgHex);
  const maxColors = Math.max(1, Math.floor(budget));
  if (maxColors <= 1) return [bgHex];
  const out: string[] = [bgHex];
  const labs: Lab[] = [bgLab];
  const add = (hex: string, minDist = 0.04) => {
    if (out.length >= maxColors) return false;
    const lab = hexToLab(hex);
    // A synthetic/replaced background is not part of the artwork. Never keep
    // a foreground thread colour that is visually indistinguishable from it,
    // otherwise dark parts of transparent characters vanish into the ground.
    if (labDist(lab, bgLab) < (syntheticBg ? 0.12 : 0.025)) return false;
    if (labs.some((l) => labDist(l, lab) < minDist)) return false;
    out.push(hex);
    labs.push(lab);
    return true;
  };

  const points: Lab[] = [];
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const step = Math.max(1, Math.floor((RW * RH) / 6000));
  for (let s = 0; s < RW * RH; s += step) {
    const si = s * 4;
    if (reduced[si + 3] < 128) continue;
    if (fgMask && !fgMask[s]) continue;
    const r = reduced[si], g = reduced[si + 1], b = reduced[si + 2];
    points.push(rgbToOklab([r, g, b]));
    // Only fully opaque pixels contribute to flat-colour votes; edge
    // anti-aliasing blends with transparency and invents grey thread colours.
    if (reduced[si + 3] < 250) continue;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bucket = buckets.get(key);
    if (bucket) { bucket.n++; bucket.r += r; bucket.g += g; bucket.b += b; }
    else buckets.set(key, { n: 1, r, g, b });
  }
  if (points.length < 4) return out;
  const frequent = [...buckets.values()]
    .filter((b) => b.n / Math.max(1, points.length) >= 0.025)
    .sort((a, b) => b.n - a.n);

  const addOriginal = () => {
    for (let i = 0; i < originalPalette.length; i++) {
      if (i === originalBg) continue;
      if (out.length >= maxColors) return;
      add(originalPalette[i], 0.055);
    }
  };
  const addFrequent = () => {
    for (const b of frequent) {
      if (out.length >= maxColors) return;
      add(rgbToHex([Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)]), 0.055);
    }
  };
  const addFeatures = () => {
    for (const hex of featureColors) {
      if (out.length >= maxColors) return;
      add(hex, 0.055);
    }
  };
  // On a synthetic/replaced background, exact flat subject fills are more
  // trustworthy than a global quantizer's edge-blended palette entries.
  if (syntheticBg) {
    addFrequent();
    addFeatures();
    addOriginal();
  } else {
    addOriginal();
    addFrequent();
    addFeatures();
  }
  if (out.length >= maxColors) return out;
  const k = Math.max(1, Math.min(6, maxColors - 1));
  const centers = kmeans(points, points.map(() => 1), k, 7);
  const counts = new Array(centers.length).fill(0);
  for (const p of points) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < centers.length; i++) {
      const d = labDist(centers[i], p);
      if (d < bd) { bd = d; best = i; }
    }
    counts[best]++;
  }
  const ordered = centers
    .map((c, i) => ({ lab: c, count: counts[i] }))
    .sort((a, b) => b.count - a.count);
  for (const c of ordered) {
    if (out.length >= maxColors) break;
    const rgb = oklabToRgb(c.lab);
    add(rgbToHex(rgb), 0.048);
  }
  return out;
}

function optimizeLabels(
  motif: Motif,
  counts: Float32Array,
  sourcePalette: string[],
  sourceBg: number,
  keptSource: number[],
  opts: { transition: number; symmetry: boolean; locked: Map<number, number>; mask?: Uint8Array | null },
): Motif {
  const { w, h } = motif;
  const cells = w * h;
  const K = keptSource.length;
  const lookup = new Map<number, number>();
  keptSource.forEach((src, i) => lookup.set(src, i + 1));
  const labels = new Int16Array(cells);
  for (let i = 0; i < cells; i++) {
    const src = motif.cells[i];
    labels[i] = src === sourceBg ? 0 : (lookup.get(src) ?? 0);
    if (opts.mask && !opts.mask[i]) labels[i] = 0;
    const lock = opts.locked.get(i);
    if (lock !== undefined) labels[i] = lookup.get(lock) ?? labels[i];
  }
  const mirror = (i: number) => {
    const x = i % w, y = Math.floor(i / w);
    return y * w + (w - 1 - x);
  };
  const total = 20;
  for (let pass = 0; pass < 3; pass++) {
    let changed = 0;
    for (let i = 0; i < cells; i++) {
      if (opts.locked.has(i)) continue;
      if (opts.mask && !opts.mask[i]) { labels[i] = 0; continue; }
      if (opts.mask && opts.mask[i] && labels[i] === 0) labels[i] = K ? 1 : 0;
      const x = i % w, y = Math.floor(i / w);
      const ns: number[] = [];
      if (x) ns.push(labels[i - 1]);
      if (x + 1 < w) ns.push(labels[i + 1]);
      if (y) ns.push(labels[i - w]);
      if (y + 1 < h) ns.push(labels[i + w]);
      const mIdx = opts.symmetry ? mirror(i) : -1;
      const mLabel = mIdx >= 0 ? labels[mIdx] : -1;
      let best = labels[i], bestScore = Infinity;
      const candidates = opts.mask ? (opts.mask[i] ? Array.from({ length: K }, (_, k) => k + 1) : [0]) : Array.from({ length: K + 1 }, (_, k) => k);
      for (const label of candidates) {
        const srcIdx = label === 0 ? sourceBg : keptSource[label - 1];
        const unary = 1 - counts[i * sourcePalette.length + srcIdx] / total;
        let pair = 0;
        for (const n of ns) if (n !== label) pair += opts.transition;
        pair /= Math.max(1, ns.length);
        let symPenalty = 0;
        if (opts.symmetry && mIdx >= 0 && mIdx !== i && !opts.locked.has(i) && !opts.locked.has(mIdx)) {
          if (opts.mask && opts.mask[mIdx] !== opts.mask[i]) symPenalty = 0;
          else if (opts.mask && !opts.mask[i]) symPenalty = 0;
          else symPenalty = mLabel !== label ? opts.transition * 0.65 : 0;
        }
        const score = unary + pair + symPenalty;
        if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) < 1e-9 && label === labels[i])) {
          bestScore = score;
          best = label;
        }
      }
      if (best !== labels[i]) { labels[i] = best; changed++; }
    }
    if (!changed) break;
  }
  const outPalette = [sourcePalette[sourceBg], ...keptSource.map((i) => sourcePalette[i])];
  const outCells = Array.from(labels, (v) => v);
  return motifFromLabels(outCells, outPalette, 0, w, h);
}

interface ShapeFeature {
  kind: 'hole' | 'mark';
  cell: number;
  cells: number[];
  colorIndex: number;
  color: string;
}

function buildFeatures(input: ShapeReduceInput, palette: string[]): ShapeFeature[] {
  const labs = palette.map(hexToLab);
  const features: ShapeFeature[] = [];
  const topo = input.topology;
  if (topo?.detected) {
    for (const f of topo.features) {
      if (f.kind !== 'hole' && f.kind !== 'mark') continue;
      const x = Math.max(0, Math.min(input.w - 1, Math.floor(f.nx * input.w)));
      const y = Math.max(0, Math.min(input.h - 1, Math.floor(f.ny * input.h)));
      const validCells = [f.cell, y * input.w + x, ...(f.cells ?? [])]
        .filter((ci) => Number.isInteger(ci) && ci >= 0 && ci < input.w * input.h);
      const cell = validCells[0] ?? y * input.w + x;
      const colorIndex = f.kind === 'mark' ? nearestPalette(labs, hexToLab(f.color)) : -1;
      features.push({ kind: f.kind, cell, cells: [...new Set(validCells)], colorIndex, color: f.color });
    }
  }
  for (const p of input.protectedPoints ?? []) {
    const x = Math.max(0, Math.min(input.w - 1, Math.floor(p.nx * input.w)));
    const y = Math.max(0, Math.min(input.h - 1, Math.floor(p.ny * input.h)));
    features.push({
      kind: p.kind,
      cell: y * input.w + x,
      cells: [y * input.w + x],
      colorIndex: p.kind === 'mark' ? nearestPalette(labs, hexToLab(p.color)) : -1,
      color: p.color,
    });
  }
  return features;
}

function selectShapeMask(
  input: ShapeReduceInput,
  cov: Float32Array,
  holeSamples: Float32Array,
  fgFraction: number,
  symScore: number,
  colorSym: number,
  role: NarrowRole,
  features: ShapeFeature[],
): { mask: Uint8Array; lockedFg: Uint8Array; lockedBg: Uint8Array; markColor: Map<number, number>; symmetryApplied: boolean; kept: number } | null {
  const { w, h } = input;
  const cells = w * h;
  if (!(fgFraction > 0.005 && fgFraction < 0.995)) return null;
  // Symmetry is only trusted when both occupancy and colour distributions
  // mirror each other. Detailed photos can have balanced occupancy by accident.
  const symmetryApplied = symScore >= (role === 'minimalist' ? 0.74 : role === 'easy' ? 0.76 : 0.78) && colorSym >= 0.72 && fgFraction <= 0.78 && w >= 4;
  // Thin line art (rings, outlines, lettering) occupies more footprint cells
  // than its raw ink mass. A minimum one-knot stroke must be allowed to grow
  // in cell count so the outline can close, without widening the bracelet.
  let footprint = 0;
  for (let i = 0; i < cells; i++) {
    if (cov[i] > 0.06) footprint += Math.min(1, cov[i] / 0.18);
  }
  footprint /= cells;
  const lineArt = footprint > fgFraction * 2.35;
  // For solid shapes, allow a small silhouette-footprint margin so partial
  // edge cells (heart lobes, ear tips, facial outline) are not discarded in
  // favour of filling every interior cell.
  let footprintCount = 0;
  for (let i = 0; i < cells; i++) if (cov[i] >= 0.3) footprintCount++;
  const thresholdFraction = footprintCount / cells;
  const effectiveFraction = lineArt
    ? Math.min(footprint, fgFraction * 2.5)
    : Math.max(fgFraction, Math.min(thresholdFraction, fgFraction * 1.15));
  const target = Math.max(1, Math.min(cells - 1, Math.round(effectiveFraction * cells)));
  const pickMask = (cellScore: Float32Array): Uint8Array => {
    const out = new Uint8Array(cells);
    if (symmetryApplied) {
      type Item = { cells: number[]; score: number };
      const items: Item[] = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < Math.floor(w / 2); x++) {
          const a = y * w + x, b = y * w + (w - 1 - x);
          items.push({ cells: [a, b], score: (cellScore[a] + cellScore[b]) / 2 });
        }
        if (w % 2) {
          const c = y * w + Math.floor(w / 2);
          items.push({ cells: [c], score: cellScore[c] });
        }
      }
      items.sort((a, b) => b.score - a.score || a.cells[0] - b.cells[0]);
      let selected = 0;
      for (const item of items) {
        if (selected >= target) break;
        if (selected + item.cells.length <= target + 1) {
          for (const ci of item.cells) out[ci] = 1;
          selected += item.cells.length;
        }
      }
      if (selected === 0) for (const ci of items[0].cells) out[ci] = 1;
    } else {
      const order = Array.from({ length: cells }, (_, i) => i)
        .sort((a, b) => cellScore[b] - cellScore[a] || a - b);
      for (let k = 0; k < target; k++) out[order[k]] = 1;
    }
    return out;
  };
  const baseScore = new Float32Array(cells);
  for (let i = 0; i < cells; i++) baseScore[i] = Math.pow(cov[i], 0.74);
  let mask = pickMask(baseScore);
  // Locally refine the placement: reward neighbours already in the silhouette
  // so thin outlines (rings, lettering) stay connected instead of leaving
  // isolated high-coverage specks.
  const coherenceWeight = lineArt ? 0.3 : role === 'recognizable' ? 0.08 : role === 'minimalist' ? 0.16 : 0.14;
  for (let iter = 0; iter < 2; iter++) {
    const scores = new Float32Array(cells);
    const prev = mask;
    for (let i = 0; i < cells; i++) {
      const x = i % w, y = Math.floor(i / w);
      let n = 0, t = 0;
      if (x) { t++; n += prev[i - 1]; }
      if (x + 1 < w) { t++; n += prev[i + 1]; }
      if (y) { t++; n += prev[i - w]; }
      if (y + 1 < h) { t++; n += prev[i + w]; }
      scores[i] = baseScore[i] + coherenceWeight * (t ? n / t : 0);
    }
    mask = pickMask(scores);
  }
  const mirrorOf = (ci: number) => {
    const x = ci % w, y = Math.floor(ci / w);
    return y * w + (w - 1 - x);
  };
  const symmetrizeMask = () => {
    if (!symmetryApplied) return;
    for (let y = 0; y < h; y++) for (let x = 0; x < Math.floor(w / 2); x++) {
      const a = y * w + x, b = y * w + (w - 1 - x);
      if (mask[a] !== mask[b]) mask[a] = mask[b] = Math.max(mask[a], mask[b]);
    }
  };
  // Source-supported feature cells are protected from the noise cleanup so an
  // eye or highlight is never filled in before it can be locked.
  const protectedCells = new Set<number>();
  for (const f of features) {
    if (f.cell >= 0 && f.cell < cells) protectedCells.add(f.cell);
    for (const ci of f.cells) if (ci >= 0 && ci < cells) protectedCells.add(ci);
  }
  // Mild cleanup of single-cell noise before feature locking.
  for (let pass = 0; pass < (role === 'recognizable' ? 1 : 2); pass++) {
    const copy = mask.slice();
    for (let i = 0; i < cells; i++) {
      if (protectedCells.has(i)) continue;
      const x = i % w, y = Math.floor(i / w);
      let fg4 = 0, fg8 = 0;
      if (x) { fg4 += copy[i - 1]; fg8 += copy[i - 1]; }
      if (x + 1 < w) { fg4 += copy[i + 1]; fg8 += copy[i + 1]; }
      if (y) { fg4 += copy[i - w]; fg8 += copy[i - w]; }
      if (y + 1 < h) { fg4 += copy[i + w]; fg8 += copy[i + w]; }
      if (x && y) fg8 += copy[i - w - 1];
      if (x + 1 < w && y) fg8 += copy[i - w + 1];
      if (x && y + 1 < h) fg8 += copy[i + w - 1];
      if (x + 1 < w && y + 1 < h) fg8 += copy[i + w + 1];
      if (copy[i] === 1 && fg8 === 0) mask[i] = 0;
      if (copy[i] === 0 && fg4 === 4 && w >= 4 && h >= 4) mask[i] = 1;
      if (copy[i] === 0 && fg4 === 3 && role !== 'recognizable' && w >= 4 && h >= 4) mask[i] = 1;
    }
  }
  symmetrizeMask();
  const lockedFg = new Uint8Array(cells);
  const lockedBg = new Uint8Array(cells);
  const markColor = new Map<number, number>();
  let kept = 0;
  const orth = (ci: number): number[] => {
    const x = ci % w, y = Math.floor(ci / w);
    const out: number[] = [];
    if (x) out.push(ci - 1);
    if (x + 1 < w) out.push(ci + 1);
    if (y) out.push(ci - w);
    if (y + 1 < h) out.push(ci + w);
    return out;
  };
  // Holes: only carve when the opening can be enclosed by real nearby subject
  // cells. If one surrounding cell is missing, add the strongest source-
  // supported neighbour (cov >= 0.14) rather than inventing a large new shape.
  const holePlacements: { f: ShapeFeature; ci: number }[] = [];
  const minHoleSamples = Math.max(0.5, SAMPLE * SAMPLE * 0.035);
  const carveHole = (ci: number): boolean => {
    const x = ci % w, y = Math.floor(ci / w);
    if (x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1) return false;
    if (lockedFg[ci] || lockedBg[ci] || markColor.has(ci)) return false;
    const previous = mask[ci];
    const added: number[] = [];
    mask[ci] = 0;
    let fgN = orth(ci).filter((n) => mask[n] === 1).length;
    if (fgN < 2) {
      const options = orth(ci).filter((n) => !mask[n] && !lockedBg[n]).sort((a, b) => cov[b] - cov[a]);
      for (const n of options) {
        if (fgN >= 2) break;
        if (cov[n] < 0.14) break;
        mask[n] = 1;
        added.push(n);
        fgN++;
      }
    }
    if (fgN >= 2 && holeIsIntact(mask, w, h, ci, 0)) {
      lockedBg[ci] = 1;
      return true;
    }
    mask[ci] = previous;
    for (const n of added) mask[n] = 0;
    return false;
  };
  for (const f of features.filter((x) => x.kind === 'hole')) {
    let placed = false;
    const ordered = [...new Set([f.cell, ...f.cells])].filter((ci) => ci >= 0 && ci < cells);
    if (ordered.some((ci) => lockedBg[ci])) {
      placed = true;
    } else {
      for (const ci of ordered) {
        if (holeSamples[ci] < minHoleSamples) continue;
        if (carveHole(ci)) {
          holePlacements.push({ f, ci });
          placed = true;
          break;
        }
      }
    }
    if (placed) kept++;
  }
  // Two separate eye-like holes landing on touching knots merge into a large
  // notch. Try source-supported alternatives first; mirror-symmetric sources
  // may only move both eyes to a symmetric non-touching pair. If no separated
  // placement exists, drop those locks and keep the silhouette intact.
  const adjacency = (ci: number): boolean => orth(ci).some((n) => lockedBg[n]);
  const attemptedPairs = new Set<string>();
  for (const p of holePlacements) {
    if (!lockedBg[p.ci] || !adjacency(p.ci)) continue;
    if (symmetryApplied) {
      const mi = mirrorOf(p.ci);
      const q = holePlacements.find((other) => other !== p && other.ci === mi);
      if (!q || !lockedBg[q.ci]) continue;
      const pairKey = p.ci < q.ci ? `${p.ci}-${q.ci}` : `${q.ci}-${p.ci}`;
      if (attemptedPairs.has(pairKey)) continue;
      attemptedPairs.add(pairKey);
      const oldP = p.ci, oldQ = q.ci;
      const pCells = new Set([p.f.cell, ...p.f.cells]);
      const qCells = new Set([q.f.cell, ...q.f.cells]);
      const candidates: { a: number; b: number; score: number }[] = [];
      for (const a of pCells) {
        if (a < 0 || a >= cells) continue;
        const b = mirrorOf(a);
        if (!qCells.has(b) || a === b) continue;
        if (a === oldP || a === oldQ || b === oldP || b === oldQ) continue;
        if (lockedFg[a] || lockedBg[a] || lockedFg[b] || lockedBg[b] || markColor.has(a) || markColor.has(b)) continue;
        if (orth(a).includes(b)) continue;
        if (orth(a).some((n) => lockedBg[n] && n !== oldP && n !== oldQ)) continue;
        if (orth(b).some((n) => lockedBg[n] && n !== oldP && n !== oldQ)) continue;
        candidates.push({ a, b, score: cov[a] + cov[b] });
      }
      candidates.sort((x, y) => y.score - x.score);
      for (const cnd of candidates) {
        const snapMask = mask.slice(), snapBg = lockedBg.slice();
        lockedBg[oldP] = 0; mask[oldP] = 1;
        lockedBg[oldQ] = 0; mask[oldQ] = 1;
        if (carveHole(cnd.a) && carveHole(cnd.b)) {
          p.ci = cnd.a;
          q.ci = cnd.b;
          break;
        }
        mask.set(snapMask);
        lockedBg.set(snapBg);
      }
    } else {
      const old = p.ci;
      const ordered = [...new Set([p.f.cell, ...p.f.cells])]
        .filter((ci) => ci >= 0 && ci < cells && ci !== old)
        .filter((ci) => {
          const x = ci % w, y = Math.floor(ci / w);
          return x > 0 && y > 0 && x < w - 1 && y < h - 1;
        })
        .filter((ci) => !lockedFg[ci] && !lockedBg[ci] && !markColor.has(ci) && holeSamples[ci] >= minHoleSamples && !orth(ci).some((n) => lockedBg[n] && n !== old))
        .sort((a, b) => cov[b] - cov[a]);
      for (const ci of ordered) {
        const snapMask = mask.slice(), snapBg = lockedBg.slice();
        lockedBg[old] = 0;
        mask[old] = 1;
        if (carveHole(ci)) { p.ci = ci; break; }
        mask.set(snapMask);
        lockedBg.set(snapBg);
      }
    }
  }
  const mergedHoles = new Set<number>();
  for (const p of holePlacements) {
    if (!lockedBg[p.ci]) continue;
    for (const n of orth(p.ci)) if (lockedBg[n]) { mergedHoles.add(p.ci); mergedHoles.add(n); }
  }
  if (mergedHoles.size) {
    for (const ci of mergedHoles) {
      lockedBg[ci] = 0;
      mask[ci] = 1;
    }
  }
  if (symmetryApplied) {
    // Mirror any single-sided eye/hole to its symmetric partner; if that is
    // impossible, drop the lone notch instead of leaving an asymmetric face.
    for (let ci = 0; ci < cells; ci++) {
      if (!lockedBg[ci]) continue;
      const mi = mirrorOf(ci);
      if (mi === ci || lockedBg[mi]) continue;
      if (holeSamples[mi] >= Math.max(0.25, minHoleSamples * 0.5) && carveHole(mi)) continue;
      lockedBg[ci] = 0;
      mask[ci] = 1;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < Math.floor(w / 2); x++) {
      const a = y * w + x, b = y * w + (w - 1 - x);
      if (lockedBg[a] !== lockedBg[b]) {
        if (lockedBg[a]) { lockedBg[a] = 0; mask[a] = 1; }
        if (lockedBg[b]) { lockedBg[b] = 0; mask[b] = 1; }
      }
      if (mask[a] !== mask[b]) mask[a] = mask[b] = Math.max(mask[a], mask[b]);
    }
  }
  // Marks (highlights, eyes/stars with own colour): keep one source-supported cell.
  const occupied = new Set<number>();
  for (const f of features.filter((x) => x.kind === 'mark')) {
    if (f.colorIndex < 0 || f.colorIndex === input.bg) continue;
    let chosen = -1;
    const ordered = [...new Set([f.cell, ...f.cells])].filter((ci) => ci >= 0 && ci < cells);
    for (const prefer of ordered) {
      if (lockedBg[prefer] || occupied.has(prefer)) continue;
      chosen = prefer;
      break;
    }
    if (chosen < 0) continue;
    const bx = chosen % w, by = Math.floor(chosen / w);
    const onBorder = bx === 0 || by === 0 || bx === w - 1 || by === h - 1;
    if (onBorder && !orth(chosen).some((n) => mask[n] === 1)) continue;
    mask[chosen] = 1;
    lockedFg[chosen] = 1;
    occupied.add(chosen);
    markColor.set(chosen, f.colorIndex);
    kept++;
  }
  symmetrizeMask();
  // Keep at least one source mark/hole or a valid silhouette cell.
  let any = 0;
  for (const v of mask) any += v;
  if (!any) mask[Math.floor(cells / 2)] = 1;
  return { mask, lockedFg, lockedBg, markColor, symmetryApplied, kept };
}

function reducePalette(
  input: ShapeReduceInput,
  counts: Float32Array,
  mask: Uint8Array | null,
  markColor: Map<number, number>,
  role: NarrowRole,
): { palette: string[]; sourcePalette: string[]; kept: number[]; bg: number } {
  const sourcePalette = input.palette.slice();
  const bg = input.bg;
  const K = sourcePalette.length;
  const cells = input.w * input.h;
  const weight = new Map<number, number>();
  for (let k = 0; k < K; k++) if (k !== bg) weight.set(k, 0);
  for (let i = 0; i < cells; i++) {
    if (mask && !mask[i]) continue;
    for (let k = 0; k < K; k++) if (k !== bg) weight.set(k, (weight.get(k) ?? 0) + counts[i * K + k]);
  }
  for (const k of markColor.values()) if (k !== bg) weight.set(k, (weight.get(k) ?? 0) + 0.01);
  const maxFg = Math.max(1, Math.min(role === 'recognizable' ? 6 : 2, Math.max(1, input.colors - 1)));
  const sorted = [...weight.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([k]) => k);
  const featureColors = [...new Set([...markColor.values()].filter((k) => k !== bg))];
  const kept: number[] = [];
  for (const k of featureColors) if (kept.length < maxFg && !kept.includes(k)) kept.push(k);
  for (const k of sorted) if (kept.length < maxFg && !kept.includes(k)) kept.push(k);
  if (!kept.length) {
    const fallback = sourcePalette.findIndex((_, i) => i !== bg);
    if (fallback >= 0) kept.push(fallback);
  }
  return { palette: sourcePalette, sourcePalette, kept, bg };
}

function maskCandidate(
  input: ShapeReduceInput,
  counts: Float32Array,
  cov: Float32Array,
  holeSamples: Float32Array,
  fgFraction: number,
  symmetry: number,
  colorSym: number,
  role: NarrowRole,
  features: ShapeFeature[],
): { motif: Motif; symmetryApplied: boolean; maskUsed: boolean; featureTotal: number; featureKept: number } | null {
  const selected = selectShapeMask(input, cov, holeSamples, fgFraction, symmetry, colorSym, role, features);
  if (!selected) return null;
  const { mask, markColor, symmetryApplied, lockedBg } = selected;
  const reduced = reducePalette(input, counts, mask, markColor, role);
  const K = input.palette.length;
  const lookup = new Map<number, number>();
  reduced.kept.forEach((src, i) => lookup.set(src, i + 1));
  const nearestKept = (src: number): number => {
    if (reduced.kept.includes(src)) return src;
    const target = hexToLab(input.palette[src] ?? input.palette[input.bg]);
    let best = reduced.kept[0] ?? input.bg, bd = Infinity;
    for (const k of reduced.kept) {
      const d = labDist(target, hexToLab(input.palette[k]));
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  const cells = input.w * input.h;
  // Work in the original palette indices first; optimizeLabels maps them to the
  // reduced palette itself.
  const outCells = new Array<number>(cells).fill(input.bg);
  for (let i = 0; i < cells; i++) {
    if (!mask[i]) continue;
    if (markColor.has(i)) {
      const mk = markColor.get(i)!;
      outCells[i] = nearestKept(mk);
      continue;
    }
    let best = reduced.kept[0] ?? input.bg, bestN = -1;
    for (const k of reduced.kept) {
      const n = counts[i * K + k];
      if (n > bestN) { bestN = n; best = k; }
    }
    outCells[i] = best;
  }
  // Enforce/smooth colour symmetry where source symmetry is strong.
  if (symmetryApplied) {
    for (let i = 0; i < cells; i++) {
      const x = i % input.w, y = Math.floor(i / input.w);
      const j = y * input.w + (input.w - 1 - x);
      if (j <= i || !mask[i] || !mask[j]) continue;
      if (markColor.has(i) || markColor.has(j)) continue;
      let best = reduced.kept[0] ?? input.bg, bestN = -1;
      for (const k of reduced.kept) {
        const n = counts[i * K + k] + counts[j * K + k];
        if (n > bestN) { bestN = n; best = k; }
      }
      outCells[i] = best; outCells[j] = best;
    }
  }
  const locked = new Map<number, number>();
  for (const [i, k] of markColor) {
    const mapTo = nearestKept(k);
    locked.set(i, mapTo);
  }
  const sourceKept = reduced.kept;
  const transition = role === 'recognizable' ? 0.045 : role === 'minimalist' ? 0.13 : 0.32;
  let final = optimizeLabels(
    { w: input.w, h: input.h, palette: input.palette.slice(), bg: input.bg, cells: outCells },
    counts,
    input.palette,
    input.bg,
    sourceKept,
    { transition, symmetry: symmetryApplied, locked, mask },
  );
  // Preserve the locked mark colours after label optimization/simplification,
  // re-adding the colour if a role reduction dropped it.
  const restoreMark = (m: Motif, i: number, src: number) => {
    const targetHex = input.palette[src] ?? input.palette[input.bg];
    const target = hexToLab(targetHex);
    let best = -1, bd = Infinity;
    for (let k = 0; k < m.palette.length; k++) {
      if (k === m.bg) continue;
      const d = labDist(hexToLab(m.palette[k]), target);
      if (d < bd) { bd = d; best = k; }
    }
    if ((best < 0 || bd > 0.16) && targetHex && m.palette.length < Math.max(2, input.colors)) {
      m.palette.push(targetHex);
      best = m.palette.length - 1;
    }
    if (best >= 0 && i < m.cells.length) m.cells[i] = best;
  };
  for (const [i, src] of locked) restoreMark(final, i, src);
  if (symmetryApplied) {
    for (let y = 0; y < final.h; y++) for (let x = 0; x < Math.floor(final.w / 2); x++) {
      const i = y * final.w + x, j = y * final.w + (final.w - 1 - x);
      if (final.cells[i] === final.bg || final.cells[j] === final.bg) continue;
      if (final.cells[i] === final.cells[j]) continue;
      if (locked.has(i) || locked.has(j)) continue;
      let bestSrc = reduced.kept[0] ?? input.bg, bestN = -1;
      for (const src of reduced.kept) {
        const n = counts[i * K + src] + counts[j * K + src];
        if (n > bestN) { bestN = n; bestSrc = src; }
      }
      const lab = reduced.kept.indexOf(bestSrc) + 1;
      if (lab > 0) { final.cells[i] = lab; final.cells[j] = lab; }
    }
  }
  // Role-specific final shaping.
  if (role === 'minimalist') {
    // A bolder/cleaner silhouette: erase tiny non-feature foreground islands.
    const seen = new Uint8Array(cells);
    for (let start = 0; start < cells; start++) {
      if (seen[start] || final.cells[start] === final.bg) continue;
      const stack = [start]; seen[start] = 1; const comp: number[] = [];
      while (stack.length) {
        const i = stack.pop()!; comp.push(i);
        const x = i % final.w, y = Math.floor(i / final.w);
        for (const j of [x ? i - 1 : -1, x + 1 < final.w ? i + 1 : -1, y ? i - final.w : -1, y + 1 < final.h ? i + final.w : -1]) {
          if (j >= 0 && !seen[j] && final.cells[j] !== final.bg) { seen[j] = 1; stack.push(j); }
        }
      }
      if (comp.length === 1 && !comp.some((i) => locked.has(i))) final.cells[comp[0]] = final.bg;
    }
  } else if (role === 'easy') {
    const easy = simplifyMotif(final, 'easy', input.protectedPoints ?? []);
    if (easy.motif.w === final.w && easy.motif.h === final.h) {
      // Restore locked feature holes and mark colours after simplification.
      for (let i = 0; i < cells; i++) {
        if (lockedBg[i]) easy.motif.cells[i] = easy.motif.bg;
      }
      for (const f of features) {
        if (f.kind !== 'hole' || !lockedBg[f.cell]) continue;
        const x = f.cell % final.w, y = Math.floor(f.cell / final.w);
        let fgN = 0;
        if (x && easy.motif.cells[f.cell - 1] !== easy.motif.bg) fgN++;
        if (x + 1 < final.w && easy.motif.cells[f.cell + 1] !== easy.motif.bg) fgN++;
        if (y && easy.motif.cells[f.cell - final.w] !== easy.motif.bg) fgN++;
        if (y + 1 < final.h && easy.motif.cells[f.cell + final.w] !== easy.motif.bg) fgN++;
        if (fgN < 2) {
          const ns = [x ? f.cell - 1 : -1, x + 1 < final.w ? f.cell + 1 : -1, y ? f.cell - final.w : -1, y + 1 < final.h ? f.cell + final.w : -1]
            .filter((n) => n >= 0 && !lockedBg[n] && easy.motif.cells[n] === easy.motif.bg)
            .sort((a, b) => cov[b] - cov[a]);
          const fgLabel = easy.motif.palette.findIndex((_, k) => k !== easy.motif.bg);
          if (fgLabel > 0) for (const n of ns) {
            if (fgN >= 2) break;
            easy.motif.cells[n] = fgLabel;
            fgN++;
          }
        }
      }
      for (const [i, src] of locked) restoreMark(easy.motif, i, src);
      const beforeFg = final.cells.reduce((n, v) => n + (v !== final.bg ? 1 : 0), 0);
      const easyFg = easy.motif.cells.reduce((n, v) => n + (v !== easy.motif.bg ? 1 : 0), 0);
      // Do not let generic simplification erase a large part of a thin shape
      // (for example a ring outline); keep it recognizable within the width.
      if (easyFg >= Math.ceil(beforeFg * 0.75)) final = compactPalette(easy.motif);
    }
  }
  let survived = 0;
  for (const f of features) {
    if (f.kind === 'hole') {
      if (f.cells.some((ci) => ci >= 0 && ci < final.cells.length && holeIsIntact(final.cells, final.w, final.h, ci, final.bg))) survived++;
    } else {
      if (f.cells.some((ci) => ci >= 0 && ci < final.cells.length && final.cells[ci] !== final.bg)) survived++;
    }
  }
  return { motif: compactPalette(final), symmetryApplied, maskUsed: true, featureTotal: features.length, featureKept: survived };
}

export function generateNarrowCandidates(input: ShapeReduceInput): NarrowCandidate[] {
  const { w, h, colors } = input;
  const cells = w * h;
  const W = input.framed.width, H = input.framed.height;
  const data = input.framed.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const RW = w * SAMPLE, RH = h * SAMPLE;
  const reduced = new Uint8ClampedArray(RW * RH * 4);
  let transparentSamples = 0;
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const sx = Math.min(W - 1, Math.max(0, Math.floor((x + 0.5) * W / RW)));
    const sy = Math.min(H - 1, Math.max(0, Math.floor((y + 0.5) * H / RH)));
    const si = (sy * W + sx) * 4, di = (y * RW + x) * 4;
    for (let k = 0; k < 4; k++) reduced[di + k] = data[si + k];
    if (data[si + 3] < 128) transparentSamples++;
  }
  let fgMask: Uint8Array | null = null;
  const transparentShare = transparentSamples / (RW * RH);
  if (transparentShare > 0.02) {
    let fgc = 0;
    fgMask = new Uint8Array(RW * RH);
    for (let s = 0; s < RW * RH; s++) { const fg = reduced[s * 4 + 3] >= 128 ? 1 : 0; fgMask[s] = fg; fgc += fg; }
    if (fgc === 0 || fgc > RW * RH * 0.995) fgMask = null;
  } else {
    const ex = exteriorMask({ width: RW, height: RH, data: reduced }, { mode: 'replace', tolerance: 16 });
    if (ex.detected) {
      fgMask = Uint8Array.from(ex.mask, (v) => (v ? 0 : 1));
      let fgc = 0; for (const v of fgMask) fgc += v;
      if (fgc === 0 || fgc > RW * RH * 0.995) fgMask = null;
    }
  }
  // Background colour distance and enclosed pale-fill classification are
  // computed from raw source colours before palette reduction, so a light fill
  // enclosed by an outline is not mistaken for an eye-style hole.
  const origBgHex = input.palette[input.bg] ?? input.palette[0] ?? '#ffffff';
  const bgRgb = hexToRgb(origBgHex);
  const bgDist = new Float32Array(RW * RH);
  for (let s = 0; s < RW * RH; s++) {
    const si = s * 4;
    if (reduced[si + 3] < 128) { bgDist[s] = 255; continue; }
    bgDist[s] = Math.hypot(reduced[si] - bgRgb[0], reduced[si + 1] - bgRgb[1], reduced[si + 2] - bgRgb[2]) / Math.sqrt(3);
  }
  const paleFill = new Uint8Array(RW * RH);
  if (fgMask && transparentShare <= 0.02) {
    const bgLikeRaw = new Uint8Array(RW * RH);
    for (let s = 0; s < RW * RH; s++) if (reduced[s * 4 + 3] >= 128 && bgDist[s] <= 16) bgLikeRaw[s] = 1;
    const exteriorRaw = new Uint8Array(RW * RH);
    const q = new Int32Array(RW * RH);
    let qhRaw = 0, qtRaw = 0;
    const pushRaw = (s: number) => { if (!exteriorRaw[s] && bgLikeRaw[s]) { exteriorRaw[s] = 1; q[qtRaw++] = s; } };
    for (let x = 0; x < RW; x++) { pushRaw(x); pushRaw((RH - 1) * RW + x); }
    for (let y = 0; y < RH; y++) { pushRaw(y * RW); pushRaw(y * RW + RW - 1); }
    while (qhRaw < qtRaw) {
      const s = q[qhRaw++], x = s % RW, y = (s / RW) | 0;
      if (x && bgLikeRaw[s - 1] && !exteriorRaw[s - 1]) { exteriorRaw[s - 1] = 1; q[qtRaw++] = s - 1; }
      if (x + 1 < RW && bgLikeRaw[s + 1] && !exteriorRaw[s + 1]) { exteriorRaw[s + 1] = 1; q[qtRaw++] = s + 1; }
      if (y && bgLikeRaw[s - RW] && !exteriorRaw[s - RW]) { exteriorRaw[s - RW] = 1; q[qtRaw++] = s - RW; }
      if (y + 1 < RH && bgLikeRaw[s + RW] && !exteriorRaw[s + RW]) { exteriorRaw[s + RW] = 1; q[qtRaw++] = s + RW; }
    }
    const seen = new Uint8Array(RW * RH);
    const stack = new Int32Array(RW * RH);
    for (let start = 0; start < RW * RH; start++) {
      if (seen[start] || !bgLikeRaw[start] || exteriorRaw[start]) continue;
      let top = 0; const comp: number[] = [];
      let minX = RW, maxX = 0, minY = RH, maxY = 0, sumDist = 0, border = false;
      stack[top++] = start; seen[start] = 1;
      while (top) {
        const s = stack[--top]; comp.push(s);
        const x = s % RW, y = (s / RW) | 0;
        if (!x || !y || x === RW - 1 || y === RH - 1) border = true;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        sumDist += bgDist[s];
        for (const n of [x ? s - 1 : -1, x + 1 < RW ? s + 1 : -1, y ? s - RW : -1, y + 1 < RH ? s + RW : -1]) {
          if (n >= 0 && !seen[n] && !exteriorRaw[n] && bgLikeRaw[n]) { seen[n] = 1; stack[top++] = n; }
        }
      }
      if (border) continue;
      const area = comp.length;
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const small = bw <= SAMPLE * 2.5 && bh <= SAMPLE * 2.5 && area <= SAMPLE * SAMPLE * 4;
      const exact = sumDist / Math.max(1, area) <= 6;
      if (!small && !exact) for (const s of comp) paleFill[s] = 1;
    }
  }
  // Recover subject-specific colours (including pale fills lost when a global
  // quantizer merged them with the background) before classifying pixels.
  const featureColors = (input.topology?.features ?? []).filter((f) => f.kind === 'mark').map((f) => f.color);
  const paletteMask = fgMask ? Uint8Array.from(fgMask, (v, i) => (v || paleFill[i] ? 1 : 0)) : null;
  const enhancedPalette = buildSubjectPalette(reduced, RW, RH, paletteMask, input.palette, input.bg, input.colors, featureColors, transparentShare > 0.02);
  if (enhancedPalette.length > 1) {
    input = { ...input, palette: enhancedPalette, bg: 0 };
  }
  const palette = input.palette;
  const bg = input.bg;
  const labs = palette.map(hexToLab);
  const K = palette.length;
  const counts = new Float32Array(cells * K);
  // Palette classification per reduced sample; transparent samples are bg.
  const pixK = new Uint8Array(RW * RH);
  for (let s = 0; s < RW * RH; s++) {
    const si = s * 4;
    if (reduced[si + 3] < 128) { pixK[s] = bg; continue; }
    pixK[s] = nearestPalette(labs, rgbToOklab([reduced[si], reduced[si + 1], reduced[si + 2]]));
  }
  const isBgLike = new Uint8Array(RW * RH);
  for (let s = 0; s < RW * RH; s++) isBgLike[s] = pixK[s] === bg ? 1 : 0;
  // Border-connected background-like pixels. Any bg-coloured region NOT
  // connected to the border is an enclosed negative-space hole (eyes, ring
  // counters), not foreground.
  const extBg = new Uint8Array(RW * RH);
  const queue = new Int32Array(RW * RH);
  let qh = 0, qt = 0;
  const pushBg = (s: number) => { if (!extBg[s] && isBgLike[s]) { extBg[s] = 1; queue[qt++] = s; } };
  for (let x = 0; x < RW; x++) { pushBg(x); pushBg((RH - 1) * RW + x); }
  for (let y = 0; y < RH; y++) { pushBg(y * RW); pushBg(y * RW + RW - 1); }
  while (qh < qt) {
    const s = queue[qh++], x = s % RW, y = (s / RW) | 0;
    if (x && isBgLike[s - 1] && !extBg[s - 1]) { extBg[s - 1] = 1; queue[qt++] = s - 1; }
    if (x + 1 < RW && isBgLike[s + 1] && !extBg[s + 1]) { extBg[s + 1] = 1; queue[qt++] = s + 1; }
    if (y && isBgLike[s - RW] && !extBg[s - RW]) { extBg[s - RW] = 1; queue[qt++] = s - RW; }
    if (y + 1 < RH && isBgLike[s + RW] && !extBg[s + RW]) { extBg[s + RW] = 1; queue[qt++] = s + RW; }
  }
  const contentFg = new Uint8Array(RW * RH);
  for (let s = 0; s < RW * RH; s++) {
    const transparent = reduced[s * 4 + 3] < 128;
    let fg = false;
    if (!transparent) {
      fg = fgMask ? fgMask[s] === 1 : !isBgLike[s];
      if (paleFill[s]) fg = true;
      else if (fgMask && isBgLike[s] && !extBg[s]) fg = false;
    }
    contentFg[s] = fg ? 1 : 0;
  }
  // Detected enclosed background components at the reduced resolution. Small
  // enclosed openings (eyes) still belong to the silhouette mass so the mask
  // keeps a face/head intact before carving the hole; large enclosed regions
  // (ring counters) remain negative space and are not filled into the shape.
  const ownHoles: ShapeFeature[] = [];
  const holeFill = new Uint8Array(RW * RH);
  {
    const seen = new Uint8Array(RW * RH);
    const stack = new Int32Array(RW * RH);
    for (let start = 0; start < RW * RH; start++) {
      if (seen[start] || contentFg[start] || extBg[start] || !isBgLike[start]) continue;
      let top = 0; const stackLocal: number[] = [];
      stack[top++] = start; seen[start] = 1;
      let touchesBorder = false, minX = RW, maxX = 0, minY = RH, maxY = 0;
      while (top) {
        const s = stack[--top]; stackLocal.push(s);
        const x = s % RW, y = (s / RW) | 0;
        if (!x || !y || x === RW - 1 || y === RH - 1) touchesBorder = true;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        for (const n of [x ? s - 1 : -1, x + 1 < RW ? s + 1 : -1, y ? s - RW : -1, y + 1 < RH ? s + RW : -1]) {
          if (n >= 0 && !seen[n] && !contentFg[n] && !extBg[n] && isBgLike[n]) { seen[n] = 1; stack[top++] = n; }
        }
      }
      if (touchesBorder) continue;
      const area = stackLocal.length;
      if (area < 2 || area > RW * RH * 0.2) continue;
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      if (bw <= SAMPLE * 2.5 && bh <= SAMPLE * 2.5 && area <= SAMPLE * SAMPLE * 4) {
        for (const s of stackLocal) holeFill[s] = 1;
      }
      const cellHits = new Map<number, number>();
      for (const s of stackLocal) {
        const x = s % RW, y = (s / RW) | 0;
        const cx = Math.min(w - 1, Math.floor((x + 0.5) * w / RW));
        const cy = Math.min(h - 1, Math.floor((y + 0.5) * h / RH));
        const ci = cy * w + cx;
        cellHits.set(ci, (cellHits.get(ci) ?? 0) + 1);
      }
      const ordered = [...cellHits.entries()]
        .filter(([ci]) => {
          const x = ci % w, y = Math.floor(ci / w);
          return x > 0 && y > 0 && x < w - 1 && y < h - 1;
        })
        .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      if (!ordered.length) continue;
      ownHoles.push({
        kind: 'hole', cell: ordered[0][0], cells: ordered.map(([ci]) => ci),
        colorIndex: -1, color: palette[bg],
      });
    }
    ownHoles.sort((a, b) => (b.cells.length - a.cells.length));
    ownHoles.splice(8);
  }
  // Accumulate per-cell palette statistics and silhouette coverage.
  const silCount = new Float32Array(cells);
  const holeSamples = new Float32Array(cells);
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const s = y * RW + x;
    const ci = Math.min(h - 1, Math.floor((y + 0.5) * h / RH)) * w + Math.min(w - 1, Math.floor((x + 0.5) * w / RW));
    const si = s * 4;
    if (!contentFg[s]) {
      counts[ci * K + bg] += 1;
      if (holeFill[s]) { silCount[ci] += 1; holeSamples[ci] += 1; }
      continue;
    }
    silCount[ci] += 1;
    let k = pixK[s];
    // A foreground pixel whose colour is close to the background colour (for
    // example a pale mushroom stem on a cream background) still belongs to the
    // subject silhouette. Snap it to the nearest non-background palette entry
    // instead of silently deleting it from the foreground mask.
    if (k === bg) {
      const lab = rgbToOklab([reduced[si], reduced[si + 1], reduced[si + 2]]);
      let best = -1, bd = Infinity;
      for (let j = 0; j < K; j++) {
        if (j === bg) continue;
        const d = labDist(labs[j], lab);
        if (d < bd) { bd = d; best = j; }
      }
      if (best >= 0) k = best;
    }
    counts[ci * K + k] += 1;
  }
  const cov = new Float32Array(cells);
  let fgSum = 0;
  for (let i = 0; i < cells; i++) {
    cov[i] = Math.min(1, silCount[i] / (SAMPLE * SAMPLE));
    fgSum += cov[i];
  }
  const fgFraction = fgSum / cells;
  // Source symmetry across the vertical centre line, using both occupancy and
  // colour agreement so detailed asymmetric photos don't get mirrored.
  let symmetry = 0;
  let colorSym = 0;
  {
    let inter = 0, union = 0, simSum = 0, pairs = 0;
    const cellTotal = SAMPLE * SAMPLE;
    for (let y = 0; y < h; y++) for (let x = 0; x < Math.floor(w / 2); x++) {
      const a = y * w + x, b = y * w + (w - 1 - x);
      const fa = cov[a] >= 0.2, fb = cov[b] >= 0.2;
      if (fa || fb) union++;
      if (fa && fb) inter++;
      if (!fa && !fb) continue;
      let diff = 0;
      for (let k = 0; k < K; k++) diff += Math.abs(counts[a * K + k] - counts[b * K + k]);
      simSum += 1 - diff / (2 * cellTotal);
      pairs++;
    }
    symmetry = union ? inter / union : 0;
    colorSym = pairs ? simSum / pairs : 0;
  }
  // Minority palette colours inside the subject are real accents (heart
  // highlights, eyes, stars). Treat them as source marks so palette reduction
  // and colour scoring don't silently drop a tiny but essential detail.
  const minorityMarks: ShapeFeature[] = [];
  {
    const cellTotal = SAMPLE * SAMPLE;
    const totals = new Float64Array(K);
    for (let i = 0; i < cells; i++) for (let k = 0; k < K; k++) if (k !== bg) totals[k] += counts[i * K + k];
    let totalFg = 0;
    for (let k = 0; k < K; k++) if (k !== bg) totalFg += totals[k];
    let dominant = -1, bestTotal = -1;
    for (let k = 0; k < K; k++) if (k !== bg && totals[k] > bestTotal) { bestTotal = totals[k]; dominant = k; }
    const found: { k: number; total: number; cells: number[] }[] = [];
    if (dominant >= 0 && totalFg > 0) {
      for (let k = 0; k < K; k++) {
        if (k === bg || k === dominant) continue;
        const total = totals[k];
        if (total < Math.max(3, cellTotal * 0.18)) continue;
        if (total / totalFg > 0.28) continue;
        if (labDist(labs[k], labs[dominant]) < 0.11) continue;
        const strong: { i: number; n: number }[] = [];
        let bestCell = -1, bestN = 0;
        for (let i = 0; i < cells; i++) {
          const n = counts[i * K + k];
          if (n > bestN) { bestN = n; bestCell = i; }
          if (n >= cellTotal * 0.5) strong.push({ i, n });
        }
        strong.sort((a, b) => b.n - a.n || a.i - b.i);
        const markCells = (strong.length ? strong.map((s) => s.i) : bestCell >= 0 ? [bestCell] : []).slice(0, 12);
        if (markCells.length) found.push({ k, total, cells: markCells });
      }
    }
    found.sort((a, b) => b.total - a.total);
    for (const f of found.slice(0, 3)) {
      for (const ci of f.cells) {
        minorityMarks.push({ kind: 'mark', cell: ci, cells: [ci], colorIndex: f.k, color: palette[f.k] });
      }
    }
  }
  // Merge topology/protected features with reduced-grid detections. Holes are
  // deduplicated by overlapping claim cells so one eye is never carved twice.
  const topologyFeatures = buildFeatures(input, palette);
  const features: ShapeFeature[] = [];
  {
    const claimed = new Set<number>();
    const addHole = (f: ShapeFeature) => {
      const cellsIn = [...new Set([f.cell, ...f.cells])].filter((ci) => ci >= 0 && ci < cells);
      if (!cellsIn.length) return;
      // Deduplicate overlapping hole detections without merging two separate
      // eyes that merely share one fringe cell at a coarse grid.
      const duplicate = features.some((ex) => {
        if (ex.kind !== 'hole') return false;
        const overlap = cellsIn.filter((ci) => ex.cells.includes(ci)).length;
        return overlap >= Math.max(1, Math.ceil(0.5 * Math.min(ex.cells.length, cellsIn.length)));
      });
      if (duplicate) return;
      const primary = f.cell >= 0 && f.cell < cells ? f.cell : cellsIn[0];
      if (claimed.has(primary)) return;
      claimed.add(primary);
      features.push({ ...f, cell: primary, cells: cellsIn });
    };
    for (const f of topologyFeatures) if (f.kind === 'hole') addHole(f);
    for (const f of ownHoles) addHole(f);
    const markCells = new Set<number>();
    const addMark = (f: ShapeFeature) => {
      const ci = [f.cell, ...f.cells].find((x) => x >= 0 && x < cells && !markCells.has(x) && !claimed.has(x));
      if (ci === undefined) return;
      if (f.colorIndex < 0 || f.colorIndex === bg) return;
      markCells.add(ci);
      features.push({ ...f, cell: ci, cells: [ci] });
    };
    for (const f of topologyFeatures) if (f.kind === 'mark') addMark(f);
    for (const f of minorityMarks) addMark(f);
  }
  const direct = input.closest && input.closest.w === w && input.closest.h === h ? input.closest : null;
  let closestMotif = direct ? compactPalette({ ...direct, cells: direct.cells.slice(), palette: direct.palette.slice() }) : null;
  if (!closestMotif) {
    // Dominant-colour reconstruction from the same framed source.
    const cellsOut = new Array<number>(cells);
    for (let i = 0; i < cells; i++) {
      let best = bg, bestN = -1;
      for (let k = 0; k < K; k++) { const n = counts[i * K + k]; if (n > bestN) { bestN = n; best = k; } }
      cellsOut[i] = best;
    }
    closestMotif = compactPalette({ w, h, palette: palette.slice(), bg, cells: cellsOut });
  }
  const results: Record<NarrowRole, NarrowCandidate> = {} as any;
  const used = new Set<string>();
  // Compare the colours each knot actually shows, not palette index ordering:
  // two palettes that are permutations of each other are visually identical.
  const signature = (m: Motif) => `${m.w}x${m.h}:${m.cells.map((v) => (m.palette[v] ?? '').toLowerCase()).join(',')}`;

  const makeResult = (role: NarrowRole, motif: Motif, meta?: Partial<NarrowCandidate>): NarrowCandidate => ({
    role,
    id: `narrow-${role}`,
    motif,
    symmetry,
    symmetryApplied: meta?.symmetryApplied ?? false,
    maskUsed: meta?.maskUsed ?? !!fgMask,
    featureTotal: meta?.featureTotal ?? features.length,
    featureKept: meta?.featureKept ?? 0,
  });
  const featureKeptIn = (m: Motif): number => {
    let n = 0;
    for (const f of features) {
      if (f.cell < 0 || f.cell >= m.cells.length) continue;
      if (f.kind === 'hole') {
        if (holeIsIntact(m.cells, m.w, m.h, f.cell, m.bg)) n++;
      } else if (m.cells[f.cell] !== m.bg) {
        const hex = m.palette[m.cells[f.cell]];
        if (hex && labDist(hexToLab(hex), hexToLab(f.color)) < 0.16) n++;
      }
    }
    return n;
  };

  // Closest to original: direct color conversion, untouched by shape masks.
  results.closest = makeResult('closest', closestMotif, { featureKept: featureKeptIn(closestMotif) });
  used.add(signature(results.closest.motif));

  const tryShape = (role: NarrowRole): NarrowCandidate | null => {
    if (!fgMask) return null;
    const made = maskCandidate(input, counts, cov, holeSamples, fgFraction, symmetry, colorSym, role, features);
    if (!made) return null;
    return makeResult(role, made.motif, {
      symmetryApplied: made.symmetryApplied, maskUsed: true,
      featureTotal: features.length, featureKept: made.featureKept,
    });
  };

  // Recognizable: area-preserving silhouette + source features + controlled palette.
  let recognizable = tryShape('recognizable');
  if (!recognizable) {
    // Photo/no-silhouette fallback: local color placement with mild smoothing.
    const base = direct ?? closestMotif;
    const reduced = reducePalette(input, counts, null, new Map(), 'recognizable');
    const opt = optimizeLabels(base, counts, input.palette, input.bg, reduced.kept, { transition: 0.05, symmetry: false, locked: new Map() });
    recognizable = makeResult('recognizable', opt);
  }
  results.recognizable = recognizable;
  used.add(signature(recognizable.motif));

  // Minimalist: bold simplified silhouette, fewer colours, cleaner regions.
  let minimalist = tryShape('minimalist');
  if (!minimalist) {
    const base = results.recognizable.motif;
    const reduced = reducePalette(input, counts, fgMask ? new Uint8Array(cells).fill(1) : null, new Map(), 'minimalist');
    let alt = optimizeLabels(base, counts, input.palette, input.bg, reduced.kept, {
      transition: 0.16, symmetry: symmetry >= 0.78 && colorSym >= 0.72 && fgFraction <= 0.78, locked: new Map(),
      mask: fgMask ? Uint8Array.from({ length: cells }, (_, i) => (base.cells[i] !== base.bg ? 1 : 0)) : null,
    });
    if (used.has(signature(alt)) || !alt.cells.some((v) => v !== alt.bg)) alt = simplifyMotif(base, 'simplified', input.protectedPoints ?? []).motif;
    if (used.has(signature(alt))) {
      const simple = simplifyMotif(base, 'easy', input.protectedPoints ?? []).motif;
      if (!used.has(signature(simple))) alt = simple;
    }
    minimalist = makeResult('minimalist', alt, { symmetryApplied: symmetry >= 0.78 && colorSym >= 0.72 });
  }
  results.minimalist = minimalist;
  used.add(signature(minimalist.motif));

  // Easiest to weave: minimal colour changes and runs, same requested grid.
  let easy = tryShape('easy');
  if (!easy) {
    const base = results.minimalist.motif;
    const reduced = reducePalette(input, counts, fgMask ? new Uint8Array(cells).fill(1) : null, new Map(), 'easy');
    let alt = optimizeLabels(base, counts, input.palette, input.bg, reduced.kept, { transition: 0.36, symmetry: symmetry >= 0.78 && colorSym >= 0.72 && fgFraction <= 0.78, locked: new Map() });
    if (used.has(signature(alt))) alt = simplifyMotif(base, 'easy', input.protectedPoints ?? []).motif;
    if (used.has(signature(alt))) {
      // Guaranteed distinct, still same width: collapse to a single working
      // colour silhouette if the more detailed interpretations coincide.
      const bgIdx = alt.bg;
      const fgIdx = alt.palette.findIndex((_, i) => i !== bgIdx);
      const cells2 = alt.cells.map((v) => (v === bgIdx ? bgIdx : fgIdx >= 0 ? fgIdx : v));
      alt = motifFromLabels(cells2, alt.palette, bgIdx, w, h);
    }
    easy = makeResult('easy', alt, { symmetryApplied: symmetry >= 0.78 && colorSym >= 0.72 });
  }
  results.easy = easy;

  // Every non-empty source deserves a visible pattern in every role. If a
  // mask simplified away completely, retain the strongest source-supported
  // knot instead of showing an empty grid as a "candidate".
  const dominantFgColor = (m: Motif): number => {
    const usage = new Map<number, number>();
    for (const v of m.cells) if (v !== m.bg) usage.set(v, (usage.get(v) ?? 0) + 1);
    const best = [...usage.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return best ? best[0] : m.palette.findIndex((_, i) => i !== m.bg);
  };
  const covOrder = Array.from({ length: cells }, (_, i) => i)
    .sort((a, b) => cov[b] - cov[a] || a - b);
  const ensureVisible = (m: Motif): Motif => {
    if (m.cells.some((v) => v !== m.bg)) return m;
    const out = { ...m, cells: m.cells.slice(), palette: m.palette.slice() };
    let fg = out.palette.findIndex((_, i) => i !== out.bg);
    if (fg < 0) {
      let bestK = -1, bestN = -1;
      for (let k = 0; k < K; k++) {
        if (k === bg) continue;
        let total = 0;
        for (let i = 0; i < cells; i++) total += counts[i * K + k];
        if (total > bestN) { bestN = total; bestK = k; }
      }
      const hex = bestK >= 0 ? input.palette[bestK] : undefined;
      if (hex) { out.palette.push(hex); fg = out.palette.length - 1; }
    }
    if (fg < 0) return m;
    out.cells[covOrder.find((i) => cov[i] > 0) ?? 0] = fg;
    return compactPalette(out);
  };
  const simplifyWithFeatures = (m: Motif, mode: 'simplified' | 'easy'): Motif => {
    const holes: number[] = [];
    const marks: { cell: number; color: string }[] = [];
    for (const f of features) {
      if (f.cell < 0 || f.cell >= m.cells.length) continue;
      if (f.kind === 'hole') {
        if (holeIsIntact(m.cells, m.w, m.h, f.cell, m.bg)) holes.push(f.cell);
      } else if (m.cells[f.cell] !== m.bg) {
        const hex = m.palette[m.cells[f.cell]];
        if (hex && labDist(hexToLab(hex), hexToLab(f.color)) < 0.16) marks.push({ cell: f.cell, color: f.color });
      }
    }
    const s = simplifyMotif(m, mode, input.protectedPoints ?? []).motif;
    if (s.w !== m.w || s.h !== m.h) return s;
    const out = { ...s, cells: s.cells.slice(), palette: s.palette.slice() };
    const fgSource = m.cells.find((v) => v !== m.bg);
    const fgHex = fgSource !== undefined ? m.palette[fgSource] : null;
    let fgLabel = -1;
    if (fgHex) {
      let bd = Infinity;
      for (let k = 0; k < out.palette.length; k++) {
        if (k === out.bg) continue;
        const d = labDist(hexToLab(out.palette[k]), hexToLab(fgHex));
        if (d < bd) { bd = d; fgLabel = k; }
      }
    }
    for (const ci of holes) {
      out.cells[ci] = out.bg;
      const x = ci % out.w, y = Math.floor(ci / out.w);
      const ns = [x ? ci - 1 : -1, x + 1 < out.w ? ci + 1 : -1, y ? ci - out.w : -1, y + 1 < out.h ? ci + out.w : -1]
        .filter((n) => n >= 0 && !holes.includes(n));
      let fgN = ns.filter((n) => out.cells[n] !== out.bg).length;
      if (fgN < 2 && fgLabel >= 0) {
        for (const n of ns) {
          if (fgN >= 2) break;
          if (out.cells[n] === out.bg) { out.cells[n] = fgLabel; fgN++; }
        }
      }
    }
    for (const mk of marks) {
      const target = hexToLab(mk.color);
      let best = -1, bd = Infinity;
      for (let k = 0; k < out.palette.length; k++) {
        if (k === out.bg) continue;
        const d = labDist(hexToLab(out.palette[k]), target);
        if (d < bd) { bd = d; best = k; }
      }
      if (best < 0 || bd > 0.16) {
        const srcIdx = m.palette.findIndex((h) => labDist(hexToLab(h), target) < 0.16);
        if (srcIdx >= 0 && out.palette.length < Math.max(2, colors)) {
          out.palette.push(m.palette[srcIdx]);
          out.cells[mk.cell] = out.palette.length - 1;
        } else if (best >= 0) out.cells[mk.cell] = best;
      } else out.cells[mk.cell] = best;
    }
    return compactPalette(out);
  };
  const sourceHasInk = fgFraction > 0.005;
  if (sourceHasInk) {
    for (const role of ['recognizable', 'minimalist', 'easy'] as NarrowRole[]) {
      const fixed = ensureVisible(results[role].motif);
      if (fixed !== results[role].motif) {
        results[role] = { ...results[role], motif: fixed, featureKept: featureKeptIn(fixed) };
      }
    }
    used.clear();
    for (const role of ['recognizable', 'minimalist', 'closest', 'easy'] as NarrowRole[]) used.add(signature(results[role].motif));
  }

  // Final distinctness guard: derive genuinely different interpretations at
  // the same grid, preferring meaningful simplification and otherwise the
  // lowest-confidence source boundary knot. Feature cells are changed last.
  const featureCells = new Set<number>();
  for (const f of features) {
    if (f.cell >= 0) featureCells.add(f.cell);
    for (const ci of f.cells) if (ci >= 0) featureCells.add(ci);
  }
  const symmetricSource = symmetry >= 0.78 && colorSym >= 0.72 && fgFraction <= 0.78 && w >= 4;
  const roleOrder: NarrowRole[] = ['minimalist', 'easy', 'recognizable', 'closest'];
  for (let pass = 0; pass < 6; pass++) {
    let changedAny = false;
    for (const role of roleOrder) {
      if (role === 'closest') continue;
      const c = results[role];
      const sig = signature(c.motif);
      const others = new Set(roleOrder.filter((other) => other !== role).map((other) => signature(results[other].motif)));
      if (!others.has(sig)) continue;
      let alt: Motif | null = null;
      const dominant = dominantFgColor(c.motif);
      const fgColors = c.motif.palette.map((_, i) => i).filter((i) => i !== c.motif.bg);
      const preferRemove = role === 'minimalist' || role === 'easy';
      const fgNeighbors = (m: Motif, ci: number): number => {
        const x = ci % w, y = Math.floor(ci / w);
        let n = 0;
        for (const j of [x ? ci - 1 : -1, x + 1 < w ? ci + 1 : -1, y ? ci - w : -1, y + 1 < h ? ci + w : -1]) {
          if (j >= 0 && m.cells[j] !== m.bg) n++;
        }
        return n;
      };
      const order = Array.from({ length: cells }, (_, i) => i)
        .sort((a, b) => {
          const fa = featureCells.has(a) ? 1 : 0, fb = featureCells.has(b) ? 1 : 0;
          if (fa !== fb) return fa - fb;
          const aBg = c.motif.cells[a] === c.motif.bg ? 0 : 1;
          const bBg = c.motif.cells[b] === c.motif.bg ? 0 : 1;
          if (aBg !== bBg) return preferRemove ? bBg - aBg : aBg - bBg;
          if (aBg === 0) return cov[b] - cov[a];
          // Remove protruding/low-support edge cells before carving notches
          // into a solid shape.
          const an = fgNeighbors(c.motif, a), bn = fgNeighbors(c.motif, b);
          return an - bn || cov[a] - cov[b];
        });
      for (const i of order) {
        const copy = { ...c.motif, cells: c.motif.cells.slice(), palette: c.motif.palette.slice() };
        const x = i % w, y = Math.floor(i / w);
        const mi = y * w + (w - 1 - x);
        if (symmetricSource && mi !== i && (featureCells.has(i) || featureCells.has(mi))) continue;
        if (symmetricSource && Math.max(cov[i], cov[mi]) <= 0.08) continue;
        const original = copy.cells[i];
        if (!symmetricSource && original === copy.bg && cov[i] <= 0.08) continue;
        const tries: number[] = [];
        if (original === copy.bg) {
          if (dominant > 0) tries.push(dominant);
          for (const fg of fgColors) if (!tries.includes(fg)) tries.push(fg);
        } else {
          tries.push(copy.bg);
          for (const fg of fgColors) if (fg !== original) tries.push(fg);
        }
        for (const target of tries) {
          copy.cells[i] = target;
          if (symmetricSource && mi !== i) copy.cells[mi] = target;
          if (sourceHasInk && !copy.cells.some((v) => v !== copy.bg)) continue;
          const cand = compactPalette(copy);
          const csig = signature(cand);
          if (csig !== sig && !others.has(csig)) { alt = cand; break; }
        }
        if (alt) break;
      }
      if (!alt && role !== 'recognizable') {
        const simp = simplifyWithFeatures(c.motif, role === 'minimalist' ? 'simplified' : 'easy');
        const fgCount = c.motif.cells.filter((v) => v !== c.motif.bg).length;
        const simpFg = simp.cells.filter((v) => v !== simp.bg).length;
        const enoughArea = !sourceHasInk || simpFg >= Math.max(1, Math.ceil(fgCount * 0.8));
        const keepsFeatures = featureKeptIn(simp) >= featureKeptIn(c.motif);
        if (enoughArea && keepsFeatures && signature(simp) !== sig && !others.has(signature(simp))) alt = simp;
      }
      if (alt) {
        results[role] = { ...c, motif: alt, featureKept: featureKeptIn(alt) };
        changedAny = true;
      }
    }
    if (!changedAny) break;
  }
  return [results.recognizable, results.minimalist, results.closest, results.easy];
}

/** Four candidates derived from an immutable manually edited master, at the
 * exact same requested grid. No cumulative resampling is performed. */
export function generateEditedNarrowCandidates(
  master: Motif,
  w: number,
  h: number,
  orientation: Orientation,
  points: ProtectedPoint[] = [],
  colors = 4,
): NarrowCandidate[] {
  const base = resampleEdited(master, w, h);
  const withProtection = points.length ? applyProtection(base, points).motif : base;
  const closest = compactPalette({ ...withProtection, cells: withProtection.cells.slice(), palette: withProtection.palette.slice() });
  const simplified = simplifyMotif(closest, 'simplified', points).motif;
  const easy = simplifyMotif(closest, 'easy', points).motif;
  const recognizable = refinedRecognizableFromMotif(closest, colors);
  const sig = (m: Motif) => `${m.cells.join(',')}:${m.palette.join(',')}`;
  const used = new Set<string>();
  const make = (role: NarrowRole, motif: Motif): NarrowCandidate => ({
    role, id: `edited-${role}`, motif, symmetry: 0, symmetryApplied: false, maskUsed: false,
    featureTotal: points.length, featureKept: points.length,
  });
  const list: NarrowCandidate[] = [];
  const outClosest = make('closest', closest);
  list.push(outClosest); used.add(sig(closest));
  let outRecognizable = make('recognizable', sig(recognizable) !== sig(closest) ? recognizable : deriveDistinct(closest, 'recognizable', points));
  if (used.has(sig(outRecognizable.motif))) outRecognizable = make('recognizable', deriveDistinct(closest, 'recognizable', points));
  list.unshift(outRecognizable); used.add(sig(outRecognizable.motif));
  let outMin = make('minimalist', sig(simplified) !== sig(closest) && !used.has(sig(simplified)) ? simplified : deriveDistinct(closest, 'minimalist', points));
  if (used.has(sig(outMin.motif))) outMin = make('minimalist', deriveDistinct(closest, 'minimalist', points));
  list.push(outMin); used.add(sig(outMin.motif));
  let outEasy = make('easy', sig(easy) !== sig(closest) && !used.has(sig(easy)) ? easy : deriveDistinct(closest, 'easy', points));
  if (used.has(sig(outEasy.motif))) outEasy = make('easy', deriveDistinct(closest, 'easy', points));
  list.push(outEasy);
  return [outRecognizable, outMin, outClosest, outEasy];
}

function refinedRecognizableFromMotif(base: Motif, colors: number): Motif {
  const counts = new Map<number, number>();
  base.cells.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  // Remove single-cell specks only when they are not a separate palette feature.
  const out = { ...base, cells: base.cells.slice(), palette: base.palette.slice() };
  for (let y = 1; y < base.h - 1; y++) for (let x = 1; x < base.w - 1; x++) {
    const i = y * base.w + x;
    const v = base.cells[i];
    if (v === base.bg) continue;
    const ns = [base.cells[i - 1], base.cells[i + 1], base.cells[i - base.w], base.cells[i + base.w]];
    if (ns.every((n) => n !== v) && ns.every((n) => n === ns[0])) out.cells[i] = ns[0];
  }
  return compactPalette(out);
}

function deriveDistinct(base: Motif, role: NarrowRole, points: ProtectedPoint[]): Motif {
  if (role === 'minimalist') {
    const s = simplifyMotif(base, 'simplified', points).motif;
    if (`${s.cells.join(',')}` !== `${base.cells.join(',')}`) return s;
  }
  if (role === 'easy') {
    const s = simplifyMotif(base, 'easy', points).motif;
    if (`${s.cells.join(',')}` !== `${base.cells.join(',')}`) return s;
  }
  // Edge-aware fallback: shift one unprotected interior boundary cell to the
  // majority of its neighbours, preserving width, height and palette.
  const copy = { ...base, cells: base.cells.slice(), palette: base.palette.slice() };
  for (let y = 1; y < copy.h - 1; y++) for (let x = 1; x < copy.w - 1; x++) {
    const i = y * copy.w + x;
    if (points.some((p) => Math.floor(p.nx * copy.w) === x && Math.floor(p.ny * copy.h) === y)) continue;
    const ns = [copy.cells[i - 1], copy.cells[i + 1], copy.cells[i - copy.w], copy.cells[i + copy.w]];
    const alt = role === 'easy' ? ns.find((n) => n !== copy.cells[i]) : ns.find((n) => n !== copy.cells[i] && n !== copy.bg) ?? ns.find((n) => n !== copy.cells[i]);
    if (alt !== undefined) { copy.cells[i] = alt; return compactPalette(copy); }
  }
  return compactPalette(copy);
}
