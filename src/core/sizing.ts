// Sizing and materials planner built on the same composed weaving plan and
// measure() that drive Create, Review, Materials, Projects, PDF and the wrist
// simulator. Physical measurements and consumption remain estimates until
// checked against a real woven sample.
import { CLOSURE_GAP_CM, DEFAULT_CALIBRATION, WRIST_EASE_CM, defaultBracelet, effectiveCal, rowsForLength, wovenLength } from './compose';
import { buildBracelet, type BraceletSpec } from './bracelet-spec';
import { measure, type Measurements, type ThreadLine } from './calc';
import { stringsForWidth } from './wrist-fit';
import type {
  BraceletSettings, Calibration, CarryMode, Closure, Layout, Motif, Orientation, Tension, ThreadSize,
} from './types';

export type SizingStart = 'known' | 'wrist';

export interface SizingInput {
  /** A: user knows the desired woven length. B: fit is calculated from wrist. */
  start: SizingStart;
  wristCm: number;
  widthCm: number;
  /** Desired woven length in cm when start === 'known'. */
  wovenLengthCm?: number;
  thread?: ThreadSize;
  tension?: Tension;
  closure?: Closure;
  fitAllowanceCm?: number;
  calibration: Record<ThreadSize, Calibration>;
  orientation?: Orientation;
  layout?: Layout;
  repeatGap?: number;
  motif?: Motif | null;
  straightEdges?: boolean;
  carry?: CarryMode;
  colorSwitch?: 'regular' | 'flat';
  introduceWhenNeeded?: boolean;
}

export interface SizingPlan {
  start: SizingStart;
  requestedWidthCm: number;
  achievableWidthCm: number;
  calibratedKnotCm: number;
  calibratedRowCm: number;
  baseStrings: number;
  wristCm: number;
  fitAllowanceCm: number;
  wearableCircumferenceCm: number;
  lengthMode: 'auto' | 'manual';
  requestedWovenLengthCm: number;
  wovenLengthCm: number;
  rows: number;
  knots: number;
  closure: Closure;
  closureGapCm: number;
  closureTieCm: number;
  totalFlatLengthCm: number;
  motifWidthCm: number;
  motifLengthCm: number;
  motifRepeats: number;
  repeatGapCm: number;
  threads: ThreadLine[];
  workingThreads: ThreadLine[];
  baseThreadLines: ThreadLine[];
  estimatedTotalCm: number;
  practicalTotalCm: number;
  joinAllowanceCm: number;
  totalThreadM: number;
  practicalTotalM: number;
  estimated: boolean;
  calibrationSource: 'default' | 'sample';
  hasMotif: boolean;
  settings: BraceletSettings;
  spec: BraceletSpec;
  meas: Measurements;
  palette: string[];
}

function clamp(v: number, lo: number, hi: number, fallback: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
}

/** Blank background motif at the exact requested grid, used by the planner
 * before an image exists so rows, base threads and consumption still come
 * from the real engine instead of a separate bracelet formula. */
function blankMotifAt(orientation: Orientation, baseStrings: number, rows: number, bgColor: string): Motif {
  const w = orientation === 'horizontal' ? Math.max(1, rows) : baseStrings;
  const h = orientation === 'horizontal' ? baseStrings : Math.max(1, rows);
  return { w, h, palette: [bgColor], bg: 0, cells: new Array(w * h).fill(0) };
}

export function sizeBracelet(input: SizingInput, bgColor = '#f3ead8'): SizingPlan {
  const thread = input.thread ?? 'standard';
  const tension = input.tension ?? 'normal';
  const closure = input.closure ?? 'braids';
  const fitAllowanceCm = clamp(input.fitAllowanceCm ?? WRIST_EASE_CM, 0, 4, WRIST_EASE_CM);
  const wristCm = clamp(input.wristCm, 6, 40, 16);
  const requestedWidthCm = clamp(input.widthCm, 0.2, 30, 2.4);
  const baseCal = input.calibration[thread] ?? DEFAULT_CALIBRATION.standard;
  const cal = effectiveCal(baseCal, tension);
  const baseStrings = stringsForWidth(requestedWidthCm, cal.knotW);
  const start = input.start;
  const manual = start === 'known';
  const lengthMode: 'auto' | 'manual' = manual ? 'manual' : 'auto';
  const settings: BraceletSettings = {
    ...defaultBracelet(),
    wristCm,
    thread,
    tension,
    closure,
    fitAllowanceCm,
    widthRequestCm: requestedWidthCm,
    orientation: input.orientation ?? 'horizontal',
    layout: input.layout ?? (input.motif ? 'repeat' : 'single'),
    repeatGap: input.repeatGap ?? defaultBracelet().repeatGap,
    straightEdges: input.straightEdges ?? true,
    carry: input.carry ?? 'inside',
    colorSwitch: input.colorSwitch,
    introduceWhenNeeded: input.introduceWhenNeeded ?? true,
    lengthMode,
  };

  // A known target length is the user's chosen woven length. In wrist mode the
  // auto formula computes wrist + allowance - closure gap.
  if (manual) {
    const fallbackAuto = Math.max(4, wristCm + fitAllowanceCm - CLOSURE_GAP_CM[closure]);
    settings.wovenLengthCm = clamp(input.wovenLengthCm ?? fallbackAuto, 2, 120, fallbackAuto);
  } else {
    settings.wovenLengthCm = wovenLength({ ...settings, lengthMode: 'auto' });
  }

  const orientation = settings.orientation;
  const motif = input.motif ?? (() => {
    const targetLength = wovenLength(settings);
    const rows = rowsForLength(targetLength, cal);
    return blankMotifAt(orientation, baseStrings, rows, bgColor);
  })();

  // When a picture motif is supplied it already matches the requested grid in
  // Create. Its own background palette color sets the default base thread.
  const baseColor = Number.isInteger(motif.bg) && motif.bg >= 0 && motif.bg < motif.palette.length ? motif.bg : 0;
  const built = buildBracelet(motif, { ...settings, baseColor }, input.calibration);
  const workingThreads = built.meas.threads.filter((t) => t.role === 'leading');
  const baseThreadLines = built.meas.threads.filter((t) => t.role === 'base');

  return {
    start,
    requestedWidthCm,
    achievableWidthCm: built.meas.widthCm,
    calibratedKnotCm: built.cal.knotW,
    calibratedRowCm: built.cal.rowH,
    baseStrings: built.plan.cols,
    wristCm,
    fitAllowanceCm,
    wearableCircumferenceCm: built.spec.wearableCircumferenceCm,
    lengthMode,
    requestedWovenLengthCm: built.spec.requestedLengthCm,
    wovenLengthCm: built.meas.lengthCm,
    rows: built.meas.rows,
    knots: built.meas.knots,
    closure: settings.closure,
    closureGapCm: built.spec.closureGapCm,
    closureTieCm: built.spec.closureTieCm,
    totalFlatLengthCm: built.spec.totalFlatLengthCm,
    motifWidthCm: built.spec.motifWidthCm,
    motifLengthCm: built.spec.motifLengthCm,
    motifRepeats: built.spec.repeatCount,
    repeatGapCm: built.spec.repeatGapCm,
    threads: built.meas.threads,
    workingThreads,
    baseThreadLines,
    estimatedTotalCm: built.meas.estimatedTotalCm,
    practicalTotalCm: built.meas.practicalTotalCm,
    joinAllowanceCm: built.meas.joinAllowanceCm,
    totalThreadM: built.meas.totalThreadM,
    practicalTotalM: built.meas.practicalTotalCm / 100,
    estimated: built.spec.estimated,
    calibrationSource: built.spec.calibrationSource,
    hasMotif: !!input.motif,
    settings,
    spec: built.spec,
    meas: built.meas,
    palette: built.grid.palette.slice(),
  };
}

/** Practical cut instructions grouped per line, kept separate from the
 * estimated consumption so the two are never confused. */
export function practicalThreads(plan: SizingPlan): {
  base: { color: number; count: number; cutEachCm: number; totalCm: number };
  working: { color: number; estimatedNeedCm: number; pieces: number; startEachCm: number; joinAllowanceCm: number; practicalCutCm: number; knots: number }[];
} {
  const baseLine = plan.baseThreadLines[0];
  const baseExtra = plan.baseThreadLines.slice(1);
  return {
    base: {
      color: baseLine?.color ?? 0,
      count: baseLine?.count ?? plan.baseStrings,
      cutEachCm: baseLine?.practicalStartCm ?? 0,
      totalCm: plan.baseThreadLines.reduce((a, t) => a + t.practicalCutCm, 0),
    },
    working: [
      ...plan.workingThreads.map((t) => ({
        color: t.color,
        estimatedNeedCm: t.lengthCm,
        pieces: t.pieces,
        startEachCm: t.practicalStartCm,
        joinAllowanceCm: t.joinAllowanceCm,
        practicalCutCm: t.practicalCutCm,
        knots: t.knots,
      })),
      ...baseExtra.map((t) => ({
        color: t.color,
        estimatedNeedCm: t.lengthCm,
        pieces: t.pieces,
        startEachCm: t.practicalStartCm,
        joinAllowanceCm: t.joinAllowanceCm,
        practicalCutCm: t.practicalCutCm,
        knots: t.knots,
      })),
    ],
  };
}
