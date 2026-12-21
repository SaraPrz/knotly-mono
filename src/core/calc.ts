// Thread lengths, dimensions, difficulty and time estimates. All derived from the Plan.
import type { BraceletSettings, Calibration, Difficulty, Plan } from './types';

export const CLOSURE_ALLOWANCE = {
  // cm of thread needed beyond the woven part at the start / end of every string
  braids: { start: 14, end: 14, extra: 0 },
  loop: { start: 16, end: 14, extra: 0 },
  sliding: { start: 18, end: 18, extra: 35 }, // extra = separate thread for the sliding knot
} as const;

export const SAFETY = 1.15; // 15% safety margin
export const INTRO_TAIL = 6; // cm tail when a colour is introduced mid-bracelet
export const TRIM_TAIL = 4; // cm tail left when a colour is retired

/** Practical longest single working piece before joining is recommended.
 * Very long estimated totals are split into manageable pieces rather than
 * presented as one unwieldy cut. */
export const MAX_WORKING_PIECE_CM = 200;
export const JOIN_WHEN_REMAINING_CM = 15;

export interface ThreadLine {
  color: number;
  role: 'base' | 'leading';
  count: number;
  lengthCm: number; // estimated total length per string/colour, safety margin included
  pieces: number; // practical starting pieces (1 for base strings)
  practicalStartCm: number; // length of each practical starting piece
  knots: number;
}

function practicalPieces(totalCm: number): { pieces: number; practicalStartCm: number } {
  const pieces = Math.max(1, Math.ceil(totalCm / MAX_WORKING_PIECE_CM));
  let start = roundUp5(totalCm / pieces);
  while (start * pieces < totalCm) start += 5;
  return { pieces, practicalStartCm: start };
}

export interface Measurements {
  widthCm: number;
  lengthCm: number;
  totalLengthCm: number; // incl. closure
  rows: number;
  knots: number;
  baseStrings: number;
  leadingStrings: number;
  colors: number;
  colorChanges: number;
  threads: ThreadLine[];
  totalThreadM: number;
  difficulty: Difficulty;
  difficultyScore: number;
  difficultyReasons: string[];
  minutesLow: number;
  minutesHigh: number;
  maxFloat: number;
}

const roundUp5 = (v: number) => Math.ceil(v / 5) * 5;

export function measure(plan: Plan, s: BraceletSettings, cal: Calibration): Measurements {
  const W = plan.cols;
  const allow = CLOSURE_ALLOWANCE[s.closure];
  const widthCm = W * cal.knotW;
  const lengthCm = plan.rows * cal.rowH;
  const total = plan.knots.length;
  const lastIdx = total - 1;

  const threads: ThreadLine[] = [];
  // Base strings: straight through the work with slight take-up.
  const baseLen = roundUp5((lengthCm * 1.06 + allow.start + allow.end + 4) * SAFETY);
  threads.push({ color: plan.baseColor, role: 'base', count: W, lengthCm: baseLen, pieces: 1, practicalStartCm: baseLen, knots: 0 });

  let maxFloat = 0;
  for (const t of plan.threads) {
    let len = 0;
    // tying: each knot wraps the core (base string + carried strings)
    const avgCarried = plan.carry === 'inside' ? averageCarried(plan, t.color) : 0;
    const tucked=plan.knots.filter(k=>k.color===t.color&&k.tuckPrevious!==undefined).length;
    len += (t.tied * (1 + 0.15 * avgCarried)+tucked*0.08) * cal.tiePerKnot;
    // travelling inside other knots
    len += t.carried * cal.knotW * 1.1;
    // floats across the back
    len += (t.floatKnots * cal.knotW + t.floatRows * cal.rowH) * 1.15;
    const startsAtTop = t.firstKnot === 0 || (!s.introduceWhenNeeded);
    const endsAtBottom = t.lastKnot >= lastIdx - W || plan.carry === 'inside' && retiresAtEnd(plan, t.color);
    len += startsAtTop ? allow.start : INTRO_TAIL;
    len += endsAtBottom ? allow.end : TRIM_TAIL;
    maxFloat = Math.max(maxFloat, t.maxFloat);
    const totalLen = roundUp5(len * SAFETY);
    threads.push({ color: t.color, role: 'leading', count: 1, lengthCm: totalLen, ...practicalPieces(totalLen), knots: t.tied });
  }
  if (allow.extra) threads.push({ color: plan.baseColor, role: 'base', count: 1, lengthCm: allow.extra, pieces: 1, practicalStartCm: allow.extra, knots: 0 });

  const totalThreadM = threads.reduce((a, t) => a + t.count * t.lengthCm, 0) / 100;

  // Difficulty.
  const reasons: string[] = [];
  let score = 0;
  const colors = plan.threads.length;
  score += (colors - 1) * 10;
  if (colors > 3) reasons.push('colors');
  const changesPerRow = plan.colorChanges / plan.rows;
  score += changesPerRow * 9;
  if (changesPerRow > 2.5) reasons.push('changes');
  if (W > 16) {
    score += (W - 16) * 1.5;
    reasons.push('wide');
  }
  if (plan.rows > 80) score += 5;
  if (plan.carry === 'float' && maxFloat > 6) {
    score += 8;
    reasons.push('floats');
  }
  if (!plan.straightEdges) score -= 3;
  const difficulty: Difficulty = score < 22 ? 'beginner' : score < 48 ? 'intermediate' : 'advanced';

  // Time: seconds per knot (range) + colour changes + setup & finishing.
  const tucks=plan.knots.filter(k=>k.tuckPrevious!==undefined).length;
  const minutesLow = Math.round((total * 6 + plan.colorChanges * 8 + tucks*3) / 60 + 15);
  const minutesHigh = Math.round((total * 11 + plan.colorChanges * 15 + tucks*8) / 60 + 30);

  return {
    widthCm,
    lengthCm,
    totalLengthCm: lengthCm + (s.closure === 'sliding' ? 10 : 8),
    rows: plan.rows,
    knots: total,
    baseStrings: W,
    leadingStrings: colors,
    colors: new Set([plan.baseColor, ...plan.threads.map((t) => t.color)]).size,
    colorChanges: plan.colorChanges,
    threads,
    totalThreadM,
    difficulty,
    difficultyScore: Math.round(score),
    difficultyReasons: reasons,
    minutesLow,
    minutesHigh,
    maxFloat,
  };
}

function averageCarried(plan: Plan, color: number): number {
  let n = 0;
  let sum = 0;
  for (const k of plan.knots)
    if (k.color === color) {
      n++;
      sum += k.carried.length;
    }
  return n ? sum / n : 0;
}

function retiresAtEnd(plan: Plan, color: number): boolean {
  for (const k of plan.knots) if (k.retire.includes(color)) return false;
  return true;
}

/** Update a calibration from a woven sample. */
export function calibrateFromSample(
  cal: Calibration,
  sample: { rows?: number; lengthCm?: number; knotsWide?: number; widthCm?: number; knotsTied?: number; threadUsedCm?: number },
): Calibration {
  const out = { ...cal };
  if (sample.rows && sample.lengthCm && sample.rows > 0 && sample.lengthCm > 0) out.rowH = sample.lengthCm / sample.rows;
  if (sample.knotsWide && sample.widthCm && sample.knotsWide > 0 && sample.widthCm > 0) out.knotW = sample.widthCm / sample.knotsWide;
  if (sample.knotsTied && sample.threadUsedCm && sample.knotsTied > 0 && sample.threadUsedCm > 0)
    out.tiePerKnot = sample.threadUsedCm / sample.knotsTied;
  return out;
}

export function fmtMinutes(min: number, lang: 'en' | 'fa'): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const nf = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US');
  if (lang === 'fa') return h ? `${nf.format(h)} ساعت${m ? ' و ' + nf.format(m) + ' دقیقه' : ''}` : `${nf.format(m)} دقیقه`;
  return h ? `${h} h${m ? ' ' + m + ' min' : ''}` : `${m} min`;
}
