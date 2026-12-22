// Turns an art-space motif + bracelet settings into the full weaving grid.
import type { BraceletSettings, Calibration, Motif, WeaveGrid } from './types';

export const DEFAULT_CALIBRATION: Record<'fine' | 'standard' | 'thick', Calibration> = {
  // Estimates for typical cotton threads. Users calibrate after a sample.
  fine: { knotW: 0.24, rowH: 0.2, tiePerKnot: 0.75 },
  standard: { knotW: 0.3, rowH: 0.25, tiePerKnot: 0.9 },
  thick: { knotW: 0.4, rowH: 0.33, tiePerKnot: 1.2 },
};

export const TENSION_FACTOR = { loose: 1.08, normal: 1, tight: 0.94 } as const;

export function effectiveCal(cal: Calibration, tension: keyof typeof TENSION_FACTOR): Calibration {
  const f = TENSION_FACTOR[tension];
  return { knotW: cal.knotW * f, rowH: cal.rowH * f, tiePerKnot: cal.tiePerKnot * (2 - f) };
}

/** Gap left by each closure type (how much of the wrist the woven part does not cover). */
export const CLOSURE_GAP_CM = { braids: 2.5, loop: 1.5, sliding: 2 } as const;
export const WRIST_EASE_CM = 1;

export function defaultBracelet(): BraceletSettings {
  return {
    wristCm: 16,
    lengthMode: 'auto',
    wovenLengthCm: 15,
    thread: 'standard',
    tension: 'normal',
    layout: 'repeat',
    repeatGap: 3,
    orientation: 'horizontal',
    closure: 'braids',
    straightEdges: true,
    carry: 'inside',
    introduceWhenNeeded: true,
    baseColor: 0,
    fitAllowanceCm: WRIST_EASE_CM,
  };
}

/** Optional fit allowance around the wrist (cm), defaulting to 1 cm for
 * older saved projects that do not have the field. */
export function fitAllowance(s: Pick<BraceletSettings, 'fitAllowanceCm'>): number {
  const v = s.fitAllowanceCm;
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(4, v)) : WRIST_EASE_CM;
}

export function wovenLength(s: BraceletSettings): number {
  if (s.lengthMode === 'manual') return Math.max(2, s.wovenLengthCm);
  return Math.max(4, s.wristCm + fitAllowance(s) - CLOSURE_GAP_CM[s.closure]);
}

/** Number of base strings implied by the motif and orientation. */
export function baseStringsFor(m: Motif, o: BraceletSettings['orientation']): number {
  return o === 'horizontal' ? m.h : m.w;
}

/** Motif converted to weaving space (rows x cols). */
export function motifToWeave(m: Motif, o: BraceletSettings['orientation']): WeaveGrid {
  if (o === 'vertical') {
    return { cols: m.w, rows: m.h, cells: m.cells.slice(), palette: m.palette.slice(), bg: m.bg };
  }
  // Horizontal: art x runs along the bracelet (weaving rows), art y across it.
  // Looking at the work while weaving, base string 1 (left) ends up at the bottom
  // of the art when the bracelet is laid horizontally with row 1 on the left.
  const cols = m.h;
  const rows = m.w;
  const cells = new Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) cells[r * cols + c] = m.cells[(m.h - 1 - c) * m.w + r];
  return { cols, rows, cells, palette: m.palette.slice(), bg: m.bg };
}

/** Inverse mapping: weave (row, col) 0-based -> art (x, y). */
export function weaveToArt(r: number, c: number, m: { w: number; h: number }, o: BraceletSettings['orientation']) {
  if (o === 'vertical') return { x: c, y: r };
  return { x: r, y: m.h - 1 - c };
}

export interface ComposeResult {
  grid: WeaveGrid;
  motifRows: number;
  repeats: number;
  motifOffsets: number[]; // starting weave row (0-based) of each motif copy
  extended: boolean; // bracelet had to be lengthened to fit the motif
  targetRows: number;
}

export function rowsForLength(lengthCm: number, cal: Calibration): number {
  return Math.max(2, Math.round(lengthCm / cal.rowH));
}

export function composeBracelet(m: Motif, s: BraceletSettings, cal: Calibration): ComposeResult {
  const mw = motifToWeave(m, s.orientation);
  const target = rowsForLength(wovenLength(s), cal);
  const cols = mw.cols;
  let rows = target;
  let extended = false;
  if (mw.rows > rows) {
    rows = mw.rows;
    extended = true;
  }
  const cells = new Array(cols * rows).fill(m.bg);
  const offsets: number[] = [];
  if (s.layout === 'single') {
    offsets.push(Math.floor((rows - mw.rows) / 2));
  } else {
    const gap = Math.max(0, s.repeatGap);
    const period = mw.rows + gap;
    const n = Math.max(1, Math.floor((rows + gap) / period));
    const used = n * mw.rows + (n - 1) * gap;
    const start = Math.floor((rows - used) / 2);
    for (let k = 0; k < n; k++) offsets.push(start + k * period);
  }
  for (const off of offsets)
    for (let r = 0; r < mw.rows; r++)
      for (let c = 0; c < cols; c++) {
        const rr = off + r;
        if (rr >= 0 && rr < rows) cells[rr * cols + c] = mw.cells[r * cols + c];
      }
  return {
    grid: { cols, rows, cells, palette: m.palette.slice(), bg: m.bg },
    motifRows: mw.rows,
    repeats: offsets.length,
    motifOffsets: offsets,
    extended,
    targetRows: target,
  };
}
