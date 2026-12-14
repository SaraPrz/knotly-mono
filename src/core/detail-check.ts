// Width ↔ detail check. The source feature set is measured once by
// source-details.ts and compared against the actual candidate motif that the
// selected width will use. Generated patterns are never used as the denominator.
import { generateCandidates } from './candidates';
import { drawFramed } from './imageproc';
import { analyzeDetail, resampleEdited } from './gridops';
import { hexToLab, labDist, rgbToOklab, hexDist } from './color';
import { holeIsIntact } from './topology';
import { applyProtection, type PatternStrategy, type ProtectedPoint } from './narrow-strategies';
import type { SourceFeature } from './source-details';
import type { Motif, Orientation } from './types';

export type CandidateKey = 'recommended' | 'easy' | 'detail' | 'protected' | 'manual' | 'baseline' | 'topology' | 'closest' | 'simplified' | 'easyWeave' | 'edited';

export interface WidthOption {
  strings: number;
  w: number;
  h: number;
  motif: Motif;
  candidateKey: CandidateKey;
  holes: number; // kept source features; filled by the caller
  keepsHoles: boolean;
  changesPerRow: number;
  isolated: number;
  recommended: boolean;
}

export interface WidthCheck {
  options: WidthOption[];
  sourceHoles: number | null;
  recommendedStrings: number | null;
  allDetailsStrings: number | null;
  basedOn: 'photo' | 'edited';
  uncertain: boolean;
}

export interface SourceHoles {
  count: number;
  detected: boolean;
  uncertain?: boolean;
}

export const PRACTICAL_MAX_CM = 4.8;
/** Below this width a picture-led bracelet loses too much recognizable shape
 * even when a single detail happens to survive. */
export const PRACTICAL_MIN_CM = 2.4;

export function dimsForStrings(src: HTMLCanvasElement, p: { frame: { rotate: number } }, orientation: Orientation, strings: number, cellAspect: number) {
  const rad = (p.frame.rotate * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  const A = (src.width * c + src.height * s) / (src.width * s + src.height * c);
  if (orientation === 'horizontal') {
    return { w: Math.max(4, Math.min(160, Math.round((A * strings) / cellAspect))), h: strings };
  }
  return { w: strings, h: Math.max(4, Math.min(160, Math.round((strings / A) * cellAspect))) };
}

/** Convert one width option using the exact candidate key that will become the
 * active result. If that key is unavailable, the previewed fallback key is
 * returned too, so selecting the width can activate the same candidate. */
export function widthOption(
  src: HTMLCanvasElement,
  p: ConvertParamsLike,
  orientation: Orientation,
  strings: number,
  cellAspect: number,
  edited: Motif | null,
  strategy: PatternStrategy | 'recommended' = 'recommended',
  protectedPoints: ProtectedPoint[] = [],
): WidthOption {
  const { w, h } = dimsForStrings(src, p, orientation, strings, cellAspect);
  let motif: Motif;
  let candidateKey: CandidateKey;
  if (edited) {
    const resampled = resampleEdited(edited, w, h);
    motif = protectedPoints.length ? applyProtection(resampled, protectedPoints).motif : resampled;
    candidateKey = 'edited';
  } else {
    const set = generateCandidates(src, { ...p, w, h, cellAspect }, orientation, protectedPoints);
    // Use the selected strategy's candidate for this width so selecting a
    // width card activates exactly what was previewed.
    const key: CandidateKey = strategy === 'closest' ? 'closest' : strategy === 'simplified' ? 'simplified' : strategy === 'easy' ? 'easyWeave' : 'recommended';
    const chosen = set[key] ?? set.recommended;
    motif = chosen.motif;
    candidateKey = set[key] ? key : 'recommended';
  }
  const detail = analyzeDetail(motif, orientation);
  return {
    strings, w, h, motif, candidateKey,
    holes: 0, keepsHoles: false,
    changesPerRow: detail.changesPerRow,
    isolated: detail.isolated,
    recommended: false,
  };
}

type ConvertParamsLike = Parameters<typeof generateCandidates>[1];

/** Count how many independently detected source features the motif still
 * represents. Two features landing on the same/adjacent knot count as one. */
export function countFeatureMatches(m: Motif, features: SourceFeature[]): number {
  let kept = 0;
  const used: { x: number; y: number }[] = [];
  for (const f of features) {
    const cx = Math.max(0, Math.min(m.w - 1, Math.floor(f.nx * m.w)));
    const cy = Math.max(0, Math.min(m.h - 1, Math.floor(f.ny * m.h)));
    const ci = cy * m.w + cx;
    const hit = f.kind === 'hole' ? holeIsIntact(m.cells, m.w, m.h, ci, m.bg) : hexDist(m.palette[m.cells[ci]], f.color) < 0.16;
    if (hit && !used.some((u) => Math.abs(u.x - cx) + Math.abs(u.y - cy) <= 1)) {
      used.push({ x: cx, y: cy });
      kept++;
    }
  }
  return kept;
}

export function finishWidthCheck(
  options: WidthOption[],
  source: SourceHoles,
  basedOn: 'photo' | 'edited',
  knotW = 0.3,
  practicalMaxCm = PRACTICAL_MAX_CM,
): WidthCheck {
  const practicalMax = Math.max(4, Math.round(practicalMaxCm / knotW));
  const practicalMin = Math.max(4, Math.round(PRACTICAL_MIN_CM / knotW));
  let recommendedStrings: number | null = null;
  let allDetailsStrings: number | null = null;
  const uncertain = !source.detected || !!source.uncertain;
  if (!uncertain && source.count > 0) {
    const keeping = options.filter((o) => o.holes >= source.count).sort((a, b) => a.strings - b.strings);
    allDetailsStrings = keeping[0]?.strings ?? null;
    const practicalKeep = options
      .filter((o) => o.strings >= practicalMin && o.strings <= practicalMax && o.holes >= source.count)
      .sort((a, b) => a.strings - b.strings);
    // Never recommend a width that visibly loses a source detail, and do not
    // send a beginner to a technically detail-safe but unusably narrow strip.
    recommendedStrings = practicalKeep[0]?.strings ?? null;
  }
  return {
    options: options.map((o) => ({
      ...o,
      keepsHoles: !uncertain && o.holes >= source.count,
      recommended: o.strings === recommendedStrings,
    })),
    sourceHoles: source.detected ? source.count : null,
    recommendedStrings,
    allDetailsStrings,
    basedOn,
    uncertain,
  };
}

/** Legacy two-tone hole counter kept for the existing browser regression. The
 * width screen no longer uses it as a denominator. */
export function countSourceHoles(src: HTMLCanvasElement, p: ConvertParamsLike, profile: { twoTone: boolean; transparent: boolean; bgColor?: string }): SourceHoles {
  if (!profile.twoTone || profile.transparent || !profile.bgColor) return { count: 0, detected: false };
  const size = 240;
  const framed = drawFramed(src, p.frame, size, size);
  const d = framed.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, size, size).data;
  const bg = hexToLab(profile.bgColor);
  const isBg = (i: number) => d[i + 3] < 128 || labDist(rgbToOklab([d[i], d[i + 1], d[i + 2]]), bg) < 0.1;
  const seen = new Uint8Array(size * size);
  const stack = new Int32Array(size * size);
  let count = 0;
  const minArea = Math.max(6, Math.round(size * size * 0.0008));
  const maxArea = Math.round(size * size * 0.12);
  for (let start = 0; start < size * size; start++) {
    if (seen[start] || !isBg(start * 4)) continue;
    let top = 0, border = false, area = 0, minX = size, maxX = 0, minY = size, maxY = 0;
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const i = stack[--top], x = i % size, y = (i / size) | 0;
      area++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (!x || !y || x === size - 1 || y === size - 1) border = true;
      for (const j of [x ? i - 1 : -1, x + 1 < size ? i + 1 : -1, y ? i - size : -1, y + 1 < size ? i + size : -1]) {
        if (j >= 0 && !seen[j] && isBg(j * 4)) { seen[j] = 1; stack[top++] = j; }
      }
    }
    if (!border && area >= minArea && area <= maxArea && maxX - minX + 1 < size * 0.4 && maxY - minY + 1 < size * 0.4) count++;
  }
  return { count, detected: true };
}
