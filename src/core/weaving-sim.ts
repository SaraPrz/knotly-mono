// Continuous, project-specific weaving film model. One knot is one
// uninterrupted timeline (0..1); scrubbing/playback sample the same model so
// thread identity, direction, loop formation, tuck placement and final side
// always agree with the compiled Plan.
import { colorSwitchInfo, type ColorSwitchInfo, type Lang, type Step } from './instructions';
import { knotThreadContext, rowTransitionContext, threadLetter, workingSides } from './instruction-model';
import type { Knot, Plan } from './types';

export type HitchDir = 'f' | 'b';

export interface FilmSegment {
  key: string;
  label: string;
  labelFa: string;
  start: number;
  end: number;
  kind: 'approach' | 'row' | 'switch' | 'new-thread' | 'hitch' | 'tuck' | 'settle' | 'retire';
  hitch?: 1 | 2;
  motion?: 'loop' | 'through' | 'tighten';
}

export interface HitchFilm {
  n: 1 | 2;
  dir: HitchDir;
  start: number;
  end: number;
  loop: FilmSegment;
  through: FilmSegment;
  tighten: FilmSegment;
}

export interface KnotFilm {
  knotIndex: number;
  row: number;
  pos: number;
  col: number;
  dir: 'R' | 'L';
  type: Knot['type'];
  color: number;
  hex: string;
  baseColor: string;
  baseNumber: number;
  hitches: [HitchFilm, HitchFilm];
  segments: FilmSegment[];
  switchInfo: ColorSwitchInfo | null;
  tuck: boolean;
  rowTurn: boolean;
  markers: { t: number; label: string; labelFa: string }[];
  totalMs: number;
}

export const hitchDirs = (t: Knot['type']): [HitchDir, HitchDir] =>
  t === 'F' ? ['f', 'f'] : t === 'B' ? ['b', 'b'] : t === 'FB' ? ['f', 'b'] : ['b', 'f'];

export function buildKnotFilm(plan: Plan, ki: number, lang: Lang = 'en'): KnotFilm {
  const k = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, ki))];
  const sw = colorSwitchInfo(plan, k, lang);
  const hitches = hitchDirs(k.type);
  const tuck = k.tuckPrevious !== undefined;
  const hasOld = sw?.from !== null && sw?.from !== undefined;
  const hasNew = !!sw?.firstUse || !!sw?.newWasFloating;
  const segments: FilmSegment[] = [];
  let cursor = 0;
  const push = (s: Omit<FilmSegment, 'start' | 'end'>, dur: number) => {
    const seg: FilmSegment = { ...s, start: round(cursor), end: round(cursor + dur) };
    cursor += dur;
    segments.push(seg);
    return seg;
  };
  const r = 1;
  if (k.pos === 1 && k.row > 1) {
    push({ key: 'row', kind: 'row', label: `Move to row ${k.row}`, labelFa: `رفتن به رج ${k.row}` }, 0.9);
  }
  push({ key: 'approach', kind: 'approach', label: 'Approach the base string', labelFa: 'نزدیک شدن به نخ پایه' }, 0.8);
  if (hasOld) {
    push({
      key: tuck ? 'lift-old' : 'move-old',
      kind: 'switch',
      label: tuck ? 'Lift the old thread aside' : 'Move the old thread behind',
      labelFa: tuck ? 'بالا بردن نخ قبلی' : 'بردن نخ قبلی به پشت',
    }, 0.88);
  }
  if (hasNew) {
    push({ key: 'new-thread', kind: 'new-thread', label: sw?.firstUse ? 'Introduce the new thread' : 'Bring the thread across the back', labelFa: sw?.firstUse ? 'معرفی نخ جدید' : 'آوردن نخ از پشت' }, 0.78);
  }
  push({ key: 'prepare', kind: 'approach', label: 'Hold the base taut', labelFa: 'نگه داشتن نخ پایه' }, 0.56);

  const hitch = (n: 1 | 2, dir: HitchDir, dur: number): HitchFilm => {
    const loop = push({ key: `h${n}-loop`, kind: 'hitch', hitch: n, motion: 'loop', label: n === 1 ? 'Form loop — over the base' : 'Second loop — over the base', labelFa: n === 1 ? 'حلقه اول — از روی پایه' : 'حلقه دوم — از روی پایه' }, dur * 0.34);
    const through = push({ key: `h${n}-through`, kind: 'hitch', hitch: n, motion: 'through', label: 'Pass under and through the loop', labelFa: 'از زیر و داخل حلقه رد کن' }, dur * 0.30);
    const tighten = push({ key: `h${n}-tighten`, kind: 'hitch', hitch: n, motion: 'tighten', label: n === 1 ? 'Pull the first half-hitch tight' : 'Pull the second half-hitch tight', labelFa: n === 1 ? 'محکم کردن نیم‌گره اول' : 'محکم کردن نیم‌گره دوم' }, dur * 0.36);
    return { n, dir, start: loop.start, end: tighten.end, loop, through, tighten };
  };
  const h1 = hitch(1, hitches[0], 2.5);
  if (tuck) {
    push({ key: 'tuck', kind: 'tuck', label: 'Lay the old thread across the first half-hitch', labelFa: 'خواباندن نخ قبلی روی نیم‌گره اول' }, 0.92);
  }
  const h2 = hitch(2, hitches[1], tuck ? 2.7 : 2.95);
  push({ key: 'settle', kind: 'settle', label: 'Knot settles into the row', labelFa: 'نشستن گره در رج' }, 0.82);
  push({
    key: 'retire',
    kind: 'retire',
    label: k.retire.length ? 'Secure finished tail — do not cut yet' : 'Ready for the next base',
    labelFa: k.retire.length ? 'نگه داشتن دنباله تمام‌شده — الان قیچی نکن' : 'آماده نخ پایه بعد',
  }, 0.56);
  // Normalise to exact 0..1 (guards rounding).
  const lastEnd = segments[segments.length - 1].end || 1;
  for (const s of segments) { s.start = round(s.start / lastEnd); s.end = round(s.end / lastEnd); }
  for (const h of [h1, h2]) { h.start = round(h.start / lastEnd); h.end = round(h.end / lastEnd); }
  const markers = [
    { t: 0, label: 'Approach', labelFa: 'نزدیک شدن' },
    { t: h1.loop.start + (h1.loop.end - h1.loop.start) * 0.55, label: 'Form loop', labelFa: 'تشکیل حلقه' },
    { t: (h1.through.start + h1.through.end) / 2, label: 'Pass through', labelFa: 'عبور از حلقه' },
    { t: (h1.tighten.start + h1.tighten.end) / 2, label: 'Tighten', labelFa: 'محکم کردن' },
    ...(tuck ? [{ t: segments.find((s) => s.key === 'tuck')!.start + 0.02, label: 'Tuck old thread', labelFa: 'جا دادن نخ قبلی' }] : []),
    { t: (h2.loop.start + h2.loop.end) / 2, label: 'Form loop 2', labelFa: 'حلقه دوم' },
    { t: (h2.through.start + h2.through.end) / 2, label: 'Pass through', labelFa: 'عبور از حلقه' },
    { t: (h2.tighten.start + h2.tighten.end) / 2, label: 'Tighten', labelFa: 'محکم کردن' },
    { t: segments[segments.length - 1].start + 0.05, label: 'Settle', labelFa: 'نشستن گره' },
  ].sort((a, b) => a.t - b.t);
  return {
    knotIndex: k.i, row: k.row, pos: k.pos, col: k.col, dir: k.dir, type: k.type,
    color: k.color, hex: plan.palette[k.color] ?? '#b73b2e', baseColor: plan.palette[plan.baseColor] ?? '#d8c3a5', baseNumber: k.col,
    hitches: [h1, h2], segments, switchInfo: sw, tuck, rowTurn: k.pos === 1 && k.row > 1,
    markers, totalMs: 6200,
  };
}

function round(n: number): number { return Math.round(n * 10000) / 10000; }
function clamp01(n: number): number { return Math.max(0, Math.min(1, n)); }

export function segmentAt(film: KnotFilm, t: number): FilmSegment {
  const x = clamp01(t);
  return film.segments.find((s) => x >= s.start && x <= s.end) ?? film.segments[film.segments.length - 1];
}

/** Map the existing step/action + half-hitch subphase state onto one continuous
 * film time for the knot. `phase` is the legacy 0.35/0.719/1 visual subphase. */
export function filmTimeForStep(film: KnotFilm, step: Step, hitchPhase: number, phase = 0.35): number {
  if (step.kind === 'hitch' && step.hitch) {
    const h = film.hitches[step.hitch.n - 1];
    const p = Math.max(0.05, Math.min(1, phase));
    return h.start + (h.end - h.start) * p;
  }
  switch (step.kind) {
    case 'row': return film.segments.find((s) => s.kind === 'row')?.start ?? 0.01;
    case 'tuck': return (film.segments.find((s) => s.key === 'tuck')?.start ?? film.hitches[1].start) + 0.025;
    case 'retire': return film.segments.find((s) => s.key === 'retire')?.start ?? 0.97;
    case 'switch': {
      const seg = film.segments.find((s) => s.key === 'lift-old' || s.key === 'move-old');
      return seg ? (seg.start + seg.end) / 2 : film.hitches[0].start - 0.03;
    }
    case 'introduce':
    case 'float': {
      const seg = film.segments.find((s) => s.kind === 'new-thread');
      return seg ? (seg.start + seg.end) / 2 : film.hitches[0].start - 0.02;
    }
    case 'hold': return Math.max(0.01, film.hitches[0].start - 0.035);
    default: return Math.max(0.01, Math.min(0.99, (film.hitches[0].start + film.hitches[1].end) / 2));
  }
}

export interface SimSample {
  film: KnotFilm;
  t: number;
  segment: FilmSegment;
  activeColor: string;
  baseColor: string;
  baseNumber: number;
  previousColor: string | null;
  tuckColor: string | null;
  row: number;
  pos: number;
  col: number;
  hitch: 1 | 2 | null;
  motion: 'loop' | 'through' | 'tighten' | null;
  /** Local half-hitch progress for the active hitch (0..1); null outside hitches. */
  hitchProgress: number | null;
  /** Tighten amount for the active hitch (0..1); 1 after it tightens. */
  tighten: number;
  /** Independent reveal / tighten state per half-hitch (continuous). */
  firstReveal: number;
  firstTighten: number;
  secondReveal: number;
  secondTighten: number;
  /** How much of the current knot is physically formed (0..1) for bead blending. */
  knotProgress: number;
  /** Final working-thread side after this knot (from the compiled plan). */
  endSide: 'left' | 'right';
  startSide: 'left' | 'right';
  /** Active knot has been settled enough to show the full knot bead. */
  settled: boolean;
}

export function hitchState(film: KnotFilm, n: 1 | 2, t: number) {
  const h = film.hitches[n - 1];
  if (t <= h.start) return { reveal: 0, tighten: 0, progress: 0, active: false };
  if (t >= h.end) return { reveal: 1, tighten: 1, progress: 1, active: t <= h.end + 0.0001 };
  const progress = clamp01((t - h.start) / Math.max(0.0001, h.end - h.start));
  if (t <= h.through.end) {
    const reveal = clamp01((t - h.start) / Math.max(0.0001, h.through.end - h.start));
    return { reveal, tighten: 0, progress, active: true };
  }
  const tighten = clamp01((t - h.tighten.start) / Math.max(0.0001, h.tighten.end - h.tighten.start));
  return { reveal: 1, tighten, progress, active: true };
}

export function sampleSim(plan: Plan, ki: number, t: number, lang: Lang = 'en'): SimSample {
  const film = buildKnotFilm(plan, ki, lang);
  const k = plan.knots[film.knotIndex];
  const sw = film.switchInfo;
  const seg = segmentAt(film, t);
  const dirs = hitchDirs(k.type);
  const sides = workingSides(k);
  const h1 = hitchState(film, 1, t);
  const h2 = hitchState(film, 2, t);
  const inH1 = t >= film.hitches[0].start && t <= film.hitches[0].end;
  const inH2 = t >= film.hitches[1].start && t <= film.hitches[1].end;
  const hitch: 1 | 2 | null = inH1 ? 1 : inH2 ? 2 : null;
  const motion = (seg.kind === 'hitch' && seg.motion) ? seg.motion : null;
  const active = inH1 ? h1 : inH2 ? h2 : null;
  const hitchProgress = active ? active.progress : null;
  const tighten = active ? active.tighten : t > film.hitches[1].tighten.end ? 1 : t > film.hitches[0].tighten.end ? 1 : 0;
  const knotProgress = h2.tighten;
  const startSide = dirs[0] === 'f' ? 'left' : 'right';
  const endSide = dirs[1] === 'f' ? 'right' : 'left';
  void sides;
  return {
    film, t: clamp01(t), segment: seg,
    activeColor: film.hex, baseColor: film.baseColor, baseNumber: film.baseNumber,
    previousColor: sw && sw.from !== null ? plan.palette[sw.from] : null,
    tuckColor: k.tuckPrevious !== undefined ? plan.palette[k.tuckPrevious] : null,
    row: k.row, pos: k.pos, col: k.col,
    hitch, motion, hitchProgress, tighten,
    firstReveal: h1.reveal, firstTighten: h1.tighten, secondReveal: h2.reveal, secondTighten: h2.tighten,
    knotProgress, endSide, startSide,
    settled: t >= film.segments.find((s) => s.key === 'settle')!.start + 0.02,
  };
}

/** Ordered phase label for UI timeline/caption at film time t. */
export function filmCaption(film: KnotFilm, t: number, lang: Lang): string {
  const s = segmentAt(film, t);
  return lang === 'fa' ? s.labelFa : s.label;
}

/** Existing step/subphase markers that line up with the current knot film. */
/** The film range corresponding to one action step (used for guided playback
 * of the current action only; preview demo mode plays 0..1 and advances). */
export function filmActionRange(film: KnotFilm, step: Step): [number, number] {
  if (step.kind === 'hitch' && step.hitch) {
    const h = film.hitches[step.hitch.n - 1];
    return [h.start, h.end];
  }
  const span = (keys: string[]): [number, number] | null => {
    const segs = film.segments.filter((s) => keys.includes(s.key));
    if (!segs.length) return null;
    return [segs[0].start, segs[segs.length - 1].end];
  };
  if (step.kind === 'row') return span(['row']) ?? [0, Math.max(0.02, film.segments[0].end)];
  if (step.kind === 'switch') return span(['lift-old', 'move-old', 'new-thread']) ?? [film.hitches[0].start - 0.08, film.hitches[0].start];
  if (step.kind === 'introduce' || step.kind === 'float') return span(['new-thread']) ?? [film.segments[0].start, film.hitches[0].start];
  if (step.kind === 'tuck') return span(['tuck']) ?? [film.hitches[0].end, film.hitches[1].start];
  if (step.kind === 'retire') return span(['retire', 'settle']) ?? [0.9, 1];
  if (step.kind === 'hold') return [film.segments[0].start, film.hitches[0].start];
  return [0, 1];
}

export function filmPhaseLabel(film: KnotFilm, t: number, lang: Lang): string {
  return filmCaption(film, t, lang);
}

export function phaseMarkersForStep(film: KnotFilm, step: Step): { testId: string; label: string; labelFa: string; t: number }[] {
  if (step.kind !== 'hitch' || !step.hitch) return [];
  const h = film.hitches[step.hitch.n - 1];
  const span = h.end - h.start;
  return [
    { testId: 'coach-phase-0', label: '1. Loop', labelFa: '۱. حلقه', t: h.start + span * 0.35 },
    { testId: 'coach-phase-1', label: '2. Through', labelFa: '۲. داخل حلقه', t: h.start + span * 0.719 },
    { testId: 'coach-phase-2', label: '3. Tighten', labelFa: '۳. محکم کن', t: h.end },
  ];
}

export function threadTrailContext(plan: Plan, ki: number, lang: Lang) {
  const film = buildKnotFilm(plan, ki, lang);
  const current = knotThreadContext(plan, ki);
  const row = rowTransitionContext(plan, ki);
  return { film, current, row, letter: threadLetter(film.color) };
}
