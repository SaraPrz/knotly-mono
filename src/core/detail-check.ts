// Width ↔ detail check. Converts the same picture at four real bracelet
// widths and reports whether small enclosed features (eyes, holes, counters)
// survive. This is a geometric count on the actual generated grids, not a
// semantic recogniser or a claim about every source image.
import { drawFramed, type ConvertParams } from './imageproc';
import { generateCandidates } from './candidates';
import { analyzeDetail, countEnclosedDetails, resampleEdited } from './gridops';
import { hexToLab, labDist, rgbToOklab, hexDist } from './color';
import type { Motif, Orientation } from './types';

export interface FeatureProbe { kind: 'hole' | 'mark' | 'thin'; nx: number; ny: number; color: string }
export interface WidthOption {
  strings: number;
  w: number;
  h: number;
  motif: Motif;
  holes: number;
  keepsHoles: boolean;
  changesPerRow: number;
  isolated: number;
  recommended: boolean;
  sourceDetailCount?: number;
  sourceFeatures?: FeatureProbe[];
}

export interface WidthCheck {
  options: WidthOption[];
  sourceHoles: number | null;
  recommendedStrings: number | null;
  allDetailsStrings: number | null;
  basedOn: 'photo' | 'edited';
}

export interface SourceHoles {
  count: number;
  detected: boolean;
}

/** Count small enclosed background regions in a confidently two-tone source. */
export function countSourceHoles(src: HTMLCanvasElement, p: ConvertParams, profile: { twoTone: boolean; transparent: boolean; bgColor?: string }): SourceHoles {
  // Transparent artwork needs a different question: its eyes are usually
  // opaque marks, not background holes. Do not invent a comparison there.
  if (!profile.twoTone || profile.transparent || !profile.bgColor) return { count: 0, detected: false };
  const size = 240;
  const framed = drawFramed(src, p.frame, size, size, 1);
  const d = framed.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, size, size).data;
  const bg = hexToLab(profile.bgColor);
  const isBg = (i: number) => {
    if (d[i + 3] < 128) return true;
    return labDist(rgbToOklab([d[i], d[i + 1], d[i + 2]]), bg) < 0.1;
  };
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
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (!border && area >= minArea && area <= maxArea && bw < size * 0.4 && bh < size * 0.4) count++;
  }
  return { count, detected: true };
}

export function dimsForStrings(src: HTMLCanvasElement, p: ConvertParams, orientation: Orientation, strings: number, cellAspect: number) {
  const rad = (p.frame.rotate * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  const A = (src.width * c + src.height * s) / (src.width * s + src.height * c);
  if (orientation === 'horizontal') {
    return { w: Math.max(4, Math.min(160, Math.round((A * strings) / cellAspect))), h: strings };
  }
  return { w: strings, h: Math.max(4, Math.min(160, Math.round((strings / A) * cellAspect))) };
}

/** Convert one width option. The caller runs this across widths so the UI can
 * paint between conversions instead of freezing on a single long task. */
export function widthOption(src: HTMLCanvasElement, p: ConvertParams, orientation: Orientation, strings: number, cellAspect: number, edited: Motif | null): WidthOption {
  const { w, h } = dimsForStrings(src, p, orientation, strings, cellAspect);
  const set = edited ? null : generateCandidates(src, { ...p, w, h, cellAspect }, orientation);
  const candidate = edited
    ? { motif: resampleEdited(edited, w, h) }
    : (set!.topology ?? set!.recommended);
  const motif = candidate.motif;
  const detail = analyzeDetail(motif, orientation);
  return {
    strings, w, h, motif,
    holes: countEnclosedDetails(motif),
    keepsHoles: false,
    changesPerRow: detail.changesPerRow,
    isolated: detail.isolated,
    recommended: false,
    sourceDetailCount: set?.sourceDetailCount,
    sourceFeatures: set?.sourceFeatures,
  };
}

/** Count how many source-supported features a motif still represents. Features
 * are normalized, so one fixed reference set can be compared across widths. */
export function countFeatureMatches(m: Motif, features: FeatureProbe[]): number {
  let kept = 0;
  const used: { x: number; y: number }[] = [];
  for (const f of features) {
    const cx = Math.max(0, Math.min(m.w - 1, Math.floor(f.nx * m.w)));
    const cy = Math.max(0, Math.min(m.h - 1, Math.floor(f.ny * m.h)));
    const matchCell = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
      const ci = y * m.w + x;
      return f.kind === 'hole' ? m.cells[ci] === m.bg : hexDist(m.palette[m.cells[ci]], f.color) < 0.16;
    };
    let hit = matchCell(cx, cy) ? { x: cx, y: cy } : null;
    if (!hit && f.kind === 'thin') {
      for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) {
        if ((dx || dy) && matchCell(cx + dx, cy + dy)) hit = { x: cx + dx, y: cy + dy };
      }
    }
    // Two source features landing on the same or adjacent knots are merged in
    // the pattern; count that as one preserved detail, not two.
    if (hit && !used.some((u) => Math.abs(u.x - hit!.x) + Math.abs(u.y - hit!.y) <= 1)) {
      used.push(hit); kept++;
    }
  }
  return kept;
}

export function finishWidthCheck(options: WidthOption[], source: SourceHoles, basedOn: 'photo' | 'edited'): WidthCheck {
  const practicalMax = 16; // 4.8 cm at the standard knot width
  let recommendedStrings: number | null = null;
  let allDetailsStrings: number | null = null;
  if (source.detected && source.count > 0) {
    const keeping = options.filter((o) => o.holes >= source.count).sort((a, b) => a.strings - b.strings);
    allDetailsStrings = keeping[0]?.strings ?? null;
    const practical = options.filter((o) => o.strings <= practicalMax);
    const practicalKeep = practical.filter((o) => o.holes >= source.count).sort((a, b) => a.strings - b.strings);
    // Prefer the narrowest width that keeps every feature. If that would be an
    // excessively wide cuff, recommend the best practical width and state
    // separately which wider width keeps everything.
    recommendedStrings = (practicalKeep[0] ?? practical.slice().sort((a, b) => b.holes - a.holes || a.strings - b.strings)[0])?.strings ?? null;
  }
  return {
    options: options.map((o) => ({ ...o, keepsHoles: source.detected ? o.holes >= source.count : false, recommended: o.strings === recommendedStrings })),
    sourceHoles: source.detected ? source.count : null,
    recommendedStrings,
    allDetailsStrings,
    basedOn,
  };
}
