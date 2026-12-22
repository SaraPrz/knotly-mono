// Resolution-aware narrow-width strategies and optional feature protection.
// These build on the existing candidate pool so previous algorithms stay
// available as fallbacks; they do not replace or re-rank the legacy candidate.
import { analyzeDetail, compactPalette } from './gridops';
import { hexDist } from './color';
import { holeIsIntact } from './topology';
import type { Candidate, CandidateSet } from './candidates';
import type { Motif, Orientation } from './types';

export type PatternStrategy = 'closest' | 'simplified' | 'easy';

export interface ProtectedPoint {
  id: string;
  kind: 'hole' | 'mark';
  nx: number;
  ny: number;
  color: string;
  label?: string;
}

export interface ProtectionReport {
  total: number;
  kept: number;
  conflicts: string[];
}

export function strategyKey(s: PatternStrategy): 'closest' | 'simplified' | 'easyWeave' {
  return s === 'easy' ? 'easyWeave' : s;
}

function cellFor(point: ProtectedPoint, m: Motif): number {
  const x = Math.max(0, Math.min(m.w - 1, Math.floor(point.nx * m.w)));
  const y = Math.max(0, Math.min(m.h - 1, Math.floor(point.ny * m.h)));
  return y * m.w + x;
}

function nearestIndex(palette: string[], color: string): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const d = hexDist(palette[i], color);
    if (d < bd) { bd = d; best = i; }
  }
  return bd < 0.16 ? best : -1;
}

function requirement(m: Motif, point: ProtectedPoint, palette: string[]): number {
  if (point.kind === 'hole') return m.bg;
  const idx = nearestIndex(palette, point.color);
  return idx >= 0 ? idx : palette.length - 1;
}

/** Check protected marks without changing a motif. */
export function assessProtection(m: Motif, points: ProtectedPoint[]): ProtectionReport {
  if (!points.length) return { total: 0, kept: 0, conflicts: [] };
  const conflicts: string[] = [];
  const groups = new Map<number, ProtectedPoint[]>();
  for (const p of points) {
    const cell = cellFor(p, m);
    const g = groups.get(cell) ?? [];
    g.push(p);
    groups.set(cell, g);
  }
  let kept = 0;
  for (const p of points) {
    const cell = cellFor(p, m);
    const group = groups.get(cell)!;
    const mixed = group.length > 1 && (
      group.some((g) => g.kind === 'hole') !== (p.kind === 'hole') ||
      (p.kind === 'mark' && group.some((g) => g.kind === 'mark' && hexDist(g.color, p.color) >= 0.16))
    );
    if (mixed) {
      conflicts.push('overlap');
      continue;
    }
    const ok = p.kind === 'hole'
      ? m.cells[cell] === m.bg && holeIsIntact(m.cells, m.w, m.h, cell, m.bg)
      : nearestIndex(m.palette, p.color) >= 0 && hexDist(m.palette[m.cells[cell]], p.color) < 0.16;
    if (ok) kept++;
    else conflicts.push(p.kind === 'hole' ? 'hole' : 'mark');
  }
  const unique = [...new Set(conflicts)];
  return { total: points.length, kept, conflicts: unique };
}

/** Force selected source details onto their nearest knot. When two protected
 * details collapse onto one knot or a hole cannot stay enclosed, return an
 * explicit conflict instead of silently pretending the detail survived. */
export function applyProtection(input: Motif, points: ProtectedPoint[]): { motif: Motif; report: ProtectionReport } {
  if (!points.length) return { motif: input, report: { total: 0, kept: 0, conflicts: [] } };
  const motif: Motif = { ...input, cells: input.cells.slice(), palette: input.palette.slice() };
  const conflicts: string[] = [];
  // Add requested mark colours so protection does not snap to a wrong thread.
  for (const p of points) {
    if (p.kind !== 'mark') continue;
    if (nearestIndex(motif.palette, p.color) < 0) motif.palette.push(p.color);
  }
  const groups = new Map<number, ProtectedPoint[]>();
  for (const p of points) {
    const cell = cellFor(p, motif);
    const g = groups.get(cell) ?? [];
    g.push(p);
    groups.set(cell, g);
  }
  for (const [cell, group] of groups) {
    const holes = group.filter((p) => p.kind === 'hole');
    const marks = group.filter((p) => p.kind === 'mark');
    if (holes.length && marks.length) { conflicts.push('Two protected details land on the same knot at this width.'); continue; }
    if (marks.length) {
      const first = marks[0];
      if (marks.some((p) => hexDist(p.color, first.color) >= 0.16)) {
        conflicts.push('Two protected details of different colours land on the same knot at this width.');
        continue;
      }
      motif.cells[cell] = requirement(motif, first, motif.palette);
      continue;
    }
    // Hole: make sure it remains an enclosed opening, not a notch into the edge.
    motif.cells[cell] = motif.bg;
    const x = cell % motif.w, y = Math.floor(cell / motif.w);
    const fgIndex = () => {
      const counts = new Map<number, number>();
      for (let k = 0; k < motif.palette.length; k++) if (k !== motif.bg) counts.set(k, 0);
      for (const v of motif.cells) if (v !== motif.bg) counts.set(v, (counts.get(v) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    };
    const enclosed = () => {
      let n = 0;
      if (x > 0 && motif.cells[cell - 1] !== motif.bg) n++;
      if (x + 1 < motif.w && motif.cells[cell + 1] !== motif.bg) n++;
      if (y > 0 && motif.cells[cell - motif.w] !== motif.bg) n++;
      if (y + 1 < motif.h && motif.cells[cell + motif.w] !== motif.bg) n++;
      return n;
    };
    if (enclosed() < 2) {
      const fg = fgIndex();
      if (fg < 0) { conflicts.push('A protected hole cannot be enclosed at this width.'); continue; }
      const neighbours = [
        x > 0 ? cell - 1 : -1, x + 1 < motif.w ? cell + 1 : -1,
        y > 0 ? cell - motif.w : -1, y + 1 < motif.h ? cell + motif.w : -1,
      ].filter((j) => j >= 0);
      for (const j of neighbours) {
        if (motif.cells[j] === motif.bg) motif.cells[j] = fg;
        if (enclosed() >= 2) break;
      }
      if (enclosed() < 2) conflicts.push('A protected hole cannot be enclosed at this width.');
    }
  }
  const assessment = assessProtection(motif, points);
  const allConflicts = [...new Set([...conflicts, ...assessment.conflicts.map((c) => c === 'overlap'
    ? 'Two protected details land on the same knot at this width.'
    : c === 'hole'
      ? 'A protected opening is too small to stay enclosed at this width.'
      : 'A protected colour could not be matched at this width.')])];
  return { motif: compactPalette(motif), report: { total: points.length, kept: assessment.kept, conflicts: allConflicts } };
}

function components(m: Motif): { color: number; cells: number[] }[] {
  const seen = new Uint8Array(m.cells.length);
  const out: { color: number; cells: number[] }[] = [];
  const stack = new Int32Array(m.cells.length);
  for (let start = 0; start < m.cells.length; start++) {
    if (seen[start] || m.cells[start] === m.bg) continue;
    const color = m.cells[start];
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    const cells: number[] = [];
    while (top) {
      const i = stack[--top];
      cells.push(i);
      const x = i % m.w, y = Math.floor(i / m.w);
      for (const j of [x ? i - 1 : -1, x + 1 < m.w ? i + 1 : -1, y ? i - m.w : -1, y + 1 < m.h ? i + m.w : -1]) {
        if (j >= 0 && !seen[j] && m.cells[j] === color) { seen[j] = 1; stack[top++] = j; }
      }
    }
    out.push({ color, cells });
  }
  return out;
}

function componentAt(m: Motif, target: number): number[] {
  const color = m.cells[target];
  if (color === m.bg) return [];
  const seen = new Uint8Array(m.cells.length);
  const stack = new Int32Array(m.cells.length);
  let top = 0;
  stack[top++] = target;
  seen[target] = 1;
  const cells: number[] = [];
  while (top) {
    const i = stack[--top];
    cells.push(i);
    const x = i % m.w, y = Math.floor(i / m.w);
    for (const j of [x ? i - 1 : -1, x + 1 < m.w ? i + 1 : -1, y ? i - m.w : -1, y + 1 < m.h ? i + m.w : -1]) {
      if (j >= 0 && !seen[j] && m.cells[j] === color) { seen[j] = 1; stack[top++] = j; }
    }
  }
  return cells;
}

function smoothCells(m: Motif, protectedCells: Set<number>, strength: 1 | 2): void {
  const n = m.cells.length;
  const width = m.w, height = m.h;
  for (let pass = 0; pass < strength; pass++) {
    const copy = m.cells.slice();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (protectedCells.has(i)) continue;
      const ns: number[] = [];
      if (x) ns.push(copy[i - 1]);
      if (x + 1 < width) ns.push(copy[i + 1]);
      if (y) ns.push(copy[i - width]);
      if (y + 1 < height) ns.push(copy[i + width]);
      if (!ns.length) continue;
      const same = ns.filter((v) => v === copy[i]).length;
      if (same === 0 && ns.every((v) => v === ns[0])) {
        const counts = new Map<number, number>();
        for (const v of ns) counts.set(v, (counts.get(v) ?? 0) + 1);
        const best = [...counts].sort((a, b) => b[1] - a[1] || (a[0] === m.bg ? -1 : 1))[0];
        if (best && best[1] === ns.length) m.cells[i] = best[0];
      }
    }
    // Short horizontal runs are expensive to weave; merge isolated runs.
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        let end = x + 1;
        while (end < width && m.cells[y * width + end] === m.cells[y * width + x]) end++;
        const len = end - x;
        const limit = strength === 1 ? 1 : 2;
        if (len <= limit && width >= 6) {
          const left = x > 0 ? m.cells[y * width + x - 1] : null;
          const right = end < width ? m.cells[y * width + end] : null;
          const hasProtected = Array.from({ length: len }, (_, k) => y * width + x + k).some((i) => protectedCells.has(i));
          // Only remove a short island trapped between the same colour on both
          // sides; never shift an edge run or invent a new shape direction.
          if (!hasProtected && left !== null && right !== null && left === right) {
            for (let k = x; k < end; k++) m.cells[y * width + k] = left;
          }
        }
        x = end;
      }
    }
  }
}

/** Shape-preserving discrete simplification for narrow grids. */
export function simplifyMotif(input: Motif, mode: 'simplified' | 'easy', points: ProtectedPoint[] = []): { motif: Motif; report: ProtectionReport } {
  const motif: Motif = { ...input, cells: input.cells.slice(), palette: input.palette.slice() };
  const protectedCells = new Set(points.filter((p) => p.kind === 'mark').map((p) => cellFor(p, motif)));
  const total = motif.w * motif.h;
  const comps = components(motif);
  const minArea = mode === 'simplified'
    ? Math.max(1, Math.round(total * 0.004))
    : Math.max(1, Math.round(total * 0.02));
  const largest = Math.max(1, ...comps.map((c) => c.cells.length));
  for (const comp of comps) {
    const touchesProtected = comp.cells.some((i) => protectedCells.has(i));
    if (touchesProtected) continue;
    const isTiny = comp.cells.length < minArea ||
      (mode === 'simplified' && comp.cells.length === 1 && comps.length > 3 && largest >= 3) ||
      (mode === 'easy' && comp.cells.length === 1 && comps.length > 2);
    if (isTiny && comp.cells.length < largest) {
      for (const i of comp.cells) motif.cells[i] = motif.bg;
    }
  }
  // Fill tiny enclosed noise openings in Easy mode unless they are protected.
  if (mode === 'easy') {
    const seen = new Uint8Array(total);
    for (let start = 0; start < total; start++) {
      if (seen[start] || motif.cells[start] !== motif.bg) continue;
      let top = 0, border = false;
      const stack = new Int32Array(total);
      const cells: number[] = [];
      stack[top++] = start;
      seen[start] = 1;
      while (top) {
        const i = stack[--top];
        cells.push(i);
        const x = i % motif.w, y = Math.floor(i / motif.w);
        if (!x || !y || x === motif.w - 1 || y === motif.h - 1) border = true;
        for (const j of [x ? i - 1 : -1, x + 1 < motif.w ? i + 1 : -1, y ? i - motif.w : -1, y + 1 < motif.h ? i + motif.w : -1]) {
          if (j >= 0 && !seen[j] && motif.cells[j] === motif.bg) { seen[j] = 1; stack[top++] = j; }
        }
      }
      const protectedHole = points.some((p) => p.kind === 'hole' && cells.includes(cellFor(p, motif)));
      if (!border && !protectedHole && cells.length <= Math.max(1, Math.round(total * 0.012))) {
        // Fill from the dominant foreground colour around the opening.
        const counts = new Map<number, number>();
        for (const i of cells) {
          const x = i % motif.w, y = Math.floor(i / motif.w);
          for (const j of [x ? i - 1 : -1, x + 1 < motif.w ? i + 1 : -1, y ? i - motif.w : -1, y + 1 < motif.h ? i + motif.w : -1]) {
            if (j >= 0 && motif.cells[j] !== motif.bg) counts.set(motif.cells[j], (counts.get(motif.cells[j]) ?? 0) + 1);
          }
        }
        const fill = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (fill !== undefined) for (const i of cells) motif.cells[i] = fill;
      }
    }
  }
  smoothCells(motif, protectedCells, mode === 'simplified' ? 1 : 2);

  if (mode === 'easy') {
    // Keep the background, the two largest foreground colours and any
    // protected colours. Remaining colours snap to the nearest kept thread.
    const usage = new Map<number, number>();
    for (const v of motif.cells) if (v !== motif.bg) usage.set(v, (usage.get(v) ?? 0) + 1);
    const keep = new Set<number>([motif.bg]);
    for (const [v] of [...usage].sort((a, b) => b[1] - a[1]).slice(0, 2)) keep.add(v);
    for (const p of points) if (p.kind === 'mark') {
      const idx = nearestIndex(motif.palette, p.color);
      if (idx >= 0) keep.add(idx);
    }
    if (keep.size > 1) {
      for (const v of [...usage.keys()]) {
        if (keep.has(v)) continue;
        const targets = [...keep].filter((k) => k !== motif.bg);
        let best = targets[0] ?? motif.bg, bd = Infinity;
        for (const k of targets.length ? targets : [motif.bg]) {
          const d = hexDist(motif.palette[v], motif.palette[k]);
          if (d < bd) { bd = d; best = k; }
        }
        for (let i = 0; i < motif.cells.length; i++) if (motif.cells[i] === v) motif.cells[i] = best;
      }
    }
  }
  const protectedResult = applyProtection(motif, points);
  return { motif: compactPalette(protectedResult.motif), report: protectedResult.report };
}

function clampProtection(motif: Motif, points: ProtectedPoint[]): Motif {
  if (!points.length) return motif;
  return applyProtection(motif, points).motif;
}

function recomputeComplexity(m: Motif, orientation: Orientation): number {
  const d = analyzeDetail(m, orientation);
  const across = orientation === 'horizontal' ? m.h : m.w;
  return d.changesPerRow / Math.max(1, across - 1) + d.isolated / Math.max(1, m.cells.length) * 0.4;
}

const sig = (m: Motif) => `${m.w}x${m.h}:${m.cells.join(',')}:${m.palette.join(',')}`;

function cloneCandidate(base: Candidate, motif: Motif, id: string, orientation: Orientation): Candidate {
  return {
    ...base,
    id,
    motif,
    complexity: recomputeComplexity(motif, orientation),
  };
}

/** Add the three user-facing strategies to an existing candidate set while
 * keeping every legacy field untouched. */
export function withStrategies(set: CandidateSet, orientation: Orientation, points: ProtectedPoint[] = []): CandidateSet {
  const pool: Candidate[] = [];
  const seen = new Set<string>();
  for (const c of [set.recommended, set.topology, set.protected, set.detail, set.easy, set.baseline, set.previous, set.manual, ...set.all]) {
    if (!c) continue;
    const key = sig(c.motif);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(c);
  }
  if (!pool.length) return set;
  const visual = (c: Candidate) => c.error + 0.65 * c.edgeError;
  const loss = (c: Candidate) => 0.55 * (c.featureLoss ?? 0) + 0.35 * (c.silhouetteLoss ?? 0);
  const srcFeatures = set.sourceFeatures ?? [];
  const match = (c: Candidate) => {
    const m = c.motif;
    if (!srcFeatures.length) return 0;
    let hits = 0;
    for (const f of srcFeatures) {
      if (f.kind !== 'hole' && f.kind !== 'mark') continue;
      const x = Math.max(0, Math.min(m.w - 1, Math.floor(f.nx * m.w)));
      const y = Math.max(0, Math.min(m.h - 1, Math.floor(f.ny * m.h)));
      const ci = y * m.w + x;
      if (f.kind === 'hole' ? holeIsIntact(m.cells, m.w, m.h, ci, m.bg) : hexDist(m.palette[m.cells[ci]], f.color) < 0.16) hits++;
    }
    return hits / srcFeatures.length;
  };
  const narrow = (role: string) => set.all.find((c) => c.id === `narrow-${role}`);
  const fallbackClosest = pool.slice().sort((a, b) =>
    (match(b) - match(a)) || (visual(a) + loss(a) + 0.05 * a.complexity - (visual(b) + loss(b) + 0.05 * b.complexity)))[0];
  const closestBase = narrow('closest') ?? fallbackClosest;
  const closestProtect = clampProtection(closestBase.motif, points);
  const closest = cloneCandidate(closestBase, closestProtect, 'strategy-closest', orientation);

  // Minimalist interpretation: shape-first simplified silhouette at the same
  // requested width (falls back to the legacy simplification path).
  let simplifiedBase = narrow('minimalist') ?? pool.find((c) => c.id === 'topo-balanced') ?? closestBase;
  let simplifiedMotif = narrow('minimalist')
    ? clampProtection(narrow('minimalist')!.motif, points)
    : simplifyMotif(closest.motif, 'simplified', points).motif;
  if (sig(simplifiedMotif) === sig(closest.motif) && !narrow('minimalist')) {
    const alt = pool
      .filter((c) => sig(c.motif) !== sig(closest.motif) && visual(c) <= visual(closestBase) + 0.12)
      .sort((a, b) => a.complexity - b.complexity || visual(a) - visual(b))[0];
    if (alt) {
      simplifiedBase = alt;
      simplifiedMotif = simplifyMotif(alt.motif, 'simplified', points).motif;
    }
  }
  const simplified = cloneCandidate(simplifiedBase, simplifiedMotif, 'strategy-simplified', orientation);
  // Easiest to weave: same width, fewer colours and smoother runs.
  let easyBase = narrow('easy') ?? simplifiedBase;
  let easyMotif = narrow('easy')
    ? clampProtection(narrow('easy')!.motif, points)
    : simplifyMotif(simplified.motif, 'easy', points).motif;
  if (!narrow('easy')) {
    if (sig(easyMotif) === sig(simplified.motif)) {
      easyMotif = simplifyMotif(closest.motif, 'easy', points).motif;
      easyBase = closestBase;
    }
    if (sig(easyMotif) === sig(simplified.motif) || sig(easyMotif) === sig(closest.motif)) {
      const alt = pool
        .filter((c) => sig(c.motif) !== sig(simplified.motif) && sig(c.motif) !== sig(closest.motif))
        .sort((a, b) => a.complexity - b.complexity || visual(a) - visual(b))[0];
      if (alt) {
        easyBase = alt;
        easyMotif = simplifyMotif(alt.motif, 'easy', points).motif;
      }
    }
  }
  const easyWeave = cloneCandidate(easyBase, easyMotif, 'strategy-easy', orientation);
  closest.strategy = 'closest';
  simplified.strategy = 'simplified';
  easyWeave.strategy = 'easy';
  closest.featureLoss = closestBase.featureLoss;
  simplified.featureLoss = simplifiedBase.featureLoss;
  easyWeave.featureLoss = easyBase.featureLoss;
  return { ...set, closest, simplified, easyWeave };
}
