// One physical description of the finished bracelet, derived from the same
// composed grid and plan used by the preview, materials list and weaving coach.
// Nothing here estimates a second time from a different grid.
import { DEFAULT_CALIBRATION, composeBracelet, effectiveCal, fitAllowance, wovenLength } from './compose';
import { buildPlan, validatePlan } from './engine';
import { measure, type Measurements } from './calc';
import type { BraceletSettings, Calibration, Motif, Plan, ThreadSize, WeaveGrid } from './types';
import type { ComposeResult } from './compose';
import type { ValidationIssue } from './engine';

/** Finished loose tails beyond the woven part. Estimates, not thread-cutting
 * lengths; those come from `measure` and are usually much longer. */
export const CLOSURE_TIE_CM = { braids: 12, loop: 7, sliding: 13 } as const;

export interface BraceletSpec {
  wristCm: number;
  easeCm: number;
  wearableCircumferenceCm: number;
  requestedWidthCm: number;
  achievableWidthCm: number;
  baseStrings: number;
  requestedLengthCm: number;
  minimumMotifLengthCm: number;
  wovenLengthCm: number;
  motifWidthCm: number;
  motifLengthCm: number;
  backgroundBeforeCm: number;
  backgroundAfterCm: number;
  repeatCount: number;
  repeatGapCm: number;
  closureGapCm: number; // negative means the woven part overlaps
  closureTieCm: number;
  totalFlatLengthCm: number; // woven + open gap + loose tails
  coverage: number; // woven length / wearable circumference, capped at 1
  rows: number;
  knots: number;
  extended: boolean;
  calibrationSource: 'default' | 'sample';
  estimated: boolean;
}

export interface BuiltBracelet {
  cal: Calibration;
  comp: ComposeResult;
  plan: Plan;
  grid: WeaveGrid;
  meas: Measurements;
  spec: BraceletSpec;
  issues: ValidationIssue[];
  aspect: number;
}

function sameCalibration(a: Calibration, b: Calibration): boolean {
  return Math.abs(a.knotW - b.knotW) < 1e-6 && Math.abs(a.rowH - b.rowH) < 1e-6 && Math.abs(a.tiePerKnot - b.tiePerKnot) < 1e-6;
}

export function buildBracelet(motif: Motif, bracelet: BraceletSettings, calibration: Record<ThreadSize, Calibration>): BuiltBracelet {
  const thread = bracelet.thread ?? 'standard';
  const baseCal = calibration[thread] ?? DEFAULT_CALIBRATION[thread];
  const cal = effectiveCal(baseCal, bracelet.tension);
  const comp = composeBracelet(motif, bracelet, cal);
  const plan = buildPlan(comp.grid, {
    straightEdges: bracelet.straightEdges,
    carry: bracelet.carry,
    colorSwitch: bracelet.colorSwitch,
    introduceWhenNeeded: bracelet.introduceWhenNeeded,
    baseColor: Math.min(bracelet.baseColor, motif.palette.length - 1),
  });
  const issues = validatePlan(plan, comp.grid);
  const meas = measure(plan, bracelet, cal);
  const motifLengthCm = comp.motifRows * cal.rowH;
  const first = comp.motifOffsets[0] ?? 0;
  const last = comp.motifOffsets[comp.motifOffsets.length - 1] ?? 0;
  const backgroundBeforeCm = Math.max(0, first * cal.rowH);
  const backgroundAfterCm = Math.max(0, (comp.grid.rows - (last + comp.motifRows)) * cal.rowH);
  const requestedLengthCm = wovenLength(bracelet);
  const easeCm = fitAllowance(bracelet);
  const wearableCircumferenceCm = bracelet.wristCm + easeCm;
  const closureGapCm = wearableCircumferenceCm - meas.lengthCm;
  const closureTieCm = CLOSURE_TIE_CM[bracelet.closure] ?? 0;
  const calibrationSource = sameCalibration(baseCal, DEFAULT_CALIBRATION[thread]) ? 'default' : 'sample';
  const spec: BraceletSpec = {
    wristCm: bracelet.wristCm,
    easeCm,
    wearableCircumferenceCm,
    requestedWidthCm: bracelet.widthRequestCm ?? meas.widthCm,
    achievableWidthCm: meas.widthCm,
    baseStrings: plan.cols,
    requestedLengthCm,
    minimumMotifLengthCm: motifLengthCm,
    wovenLengthCm: meas.lengthCm,
    motifWidthCm: meas.widthCm,
    motifLengthCm,
    backgroundBeforeCm,
    backgroundAfterCm,
    repeatCount: comp.repeats,
    repeatGapCm: Math.max(0, bracelet.repeatGap) * cal.rowH,
    closureGapCm,
    closureTieCm,
    totalFlatLengthCm: meas.lengthCm + Math.max(0, closureGapCm) + closureTieCm,
    coverage: Math.min(1, meas.lengthCm / Math.max(0.001, wearableCircumferenceCm)),
    rows: plan.rows,
    knots: meas.knots,
    extended: comp.extended,
    calibrationSource,
    estimated: calibrationSource === 'default',
  };
  return { cal, comp, plan, grid: comp.grid, meas, spec, issues, aspect: cal.rowH / cal.knotW };
}
