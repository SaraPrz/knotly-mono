// Pure project-state helpers for the shared instructional visuals. Everything
// is derived from the compiled Plan and the current knot; nothing here invents
// thread positions or generic two-colour examples.
import type { Closure, Knot, Plan } from './types';

export interface WorkingThreadState {
  color: number;
  hex: string;
  letter: string;
  sideBefore: 'left' | 'right';
  sideAfter: 'left' | 'right';
}

export interface InactiveThreadState {
  color: number;
  hex: string;
  letter: string;
  /** Introduced before/at the current knot, not the active working thread. */
  status: 'carried' | 'trapped' | 'behind' | 'finished';
}

export interface KnotThreadContext {
  active: WorkingThreadState;
  baseColor: string;
  baseNumber: number;
  carried: InactiveThreadState[];
  tuck: InactiveThreadState | null;
  inactive: InactiveThreadState[];
  totalWorking: number;
}

export const threadLetter = (c: number) => (c >= 0 ? String.fromCharCode(65 + (c % 26)) + (c >= 26 ? String(Math.floor(c / 26)) : '') : '—');

/** Physical side of a working thread relative to a base string, from the real
 * gap positions used by the engine. */
export function workingSides(k: Knot): { before: 'left' | 'right'; after: 'left' | 'right' } {
  return {
    before: k.gapBefore === k.col - 1 ? 'left' : 'right',
    after: k.gapAfter === k.col ? 'right' : 'left',
  };
}

export function knotThreadContext(plan: Plan, ki: number): KnotThreadContext | null {
  const k = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, ki))];
  if (!k) return null;
  const sides = workingSides(k);
  const active: WorkingThreadState = {
    color: k.color,
    hex: plan.palette[k.color] ?? plan.palette[0] ?? '#888888',
    letter: threadLetter(k.color),
    sideBefore: sides.before,
    sideAfter: sides.after,
  };
  const working = (plan.threads ?? []).filter((t) => t.color !== k.color && t.tied > 0);
  const retiredBefore = new Set<number>();
  for (let i = 0; i < k.i; i++) for (const c of plan.knots[i]?.retire ?? []) retiredBefore.add(c);
  const inactive: InactiveThreadState[] = working
    .filter((t) => t.firstKnot <= k.i)
    .map((t) => {
      let status: InactiveThreadState['status'];
      if (k.carried.includes(t.color)) status = 'carried';
      else if (k.tuckPrevious === t.color) status = 'trapped';
      else if (retiredBefore.has(t.color) || t.lastKnot < k.i) status = 'finished';
      else status = 'behind';
      return {
        color: t.color,
        hex: plan.palette[t.color] ?? '#888888',
        letter: threadLetter(t.color),
        status,
      };
    });
  // Do not show threads that belong to future rows before they are introduced.
  const carried = inactive.filter((t) => t.status === 'carried');
  const tuck = inactive.find((t) => t.status === 'trapped') ?? null;
  return {
    active,
    baseColor: plan.palette[plan.baseColor] ?? plan.palette[0] ?? '#e8d3b0',
    baseNumber: k.col,
    carried,
    tuck,
    inactive,
    totalWorking: Math.max(1, plan.threads?.length ?? 1),
  };
}

export interface RowTransitionContext {
  row: number;
  rows: number;
  dir: Knot['dir'];
  previousRow: number | null;
  previousDir: Knot['dir'] | null;
  firstBase: number;
  lastBase: number;
  startBase: number;
  previousLastBase: number | null;
  lastKnot: Knot | null;
  nextKnot: Knot | null;
  reverses: boolean;
  sideBefore: 'left' | 'right';
  sideAfter: 'left' | 'right';
}

/** Describes the physical transition INTO the current row (used at the row
 * start action): the previous row's completed last knot, its working-thread
 * side, the direction reversal and the current row's exact first base. */
export function rowTransitionContext(plan: Plan, ki: number): RowTransitionContext {
  const k = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, ki))];
  const previousRow = k.row > 1 ? k.row - 1 : null;
  const prevStart = previousRow != null ? plan.rowStart[previousRow - 1] : null;
  const lastKnot = prevStart != null ? plan.knots[prevStart + plan.cols - 1] ?? null : null;
  const start = plan.rowStart[k.row - 1] ?? 0;
  const nextKnot = plan.knots[start] ?? k;
  const firstBase = k.dir === 'R' ? 1 : plan.cols;
  const lastBase = k.dir === 'R' ? plan.cols : 1;
  const startBase = k.col;
  const prevDir = lastKnot?.dir ?? null;
  return {
    row: k.row,
    rows: plan.rows,
    dir: k.dir,
    previousRow,
    previousDir: prevDir,
    firstBase,
    lastBase,
    startBase,
    previousLastBase: lastKnot?.col ?? null,
    lastKnot,
    nextKnot,
    reverses: !!lastKnot && k.dir !== lastKnot.dir,
    sideBefore: workingSides(nextKnot ?? k).before,
    sideAfter: workingSides(lastKnot ?? k).after,
  };
}

export type SwitchPhaseKey = 'before' | 'moveOld' | 'liftOld' | 'firstHitch' | 'tuck' | 'secondHitch' | 'finished';

/** Ordered physical frames for one real colour transition. Edge switches never
 * receive an interior tuck frame, including Flat Alpha edge switches. */
export function switchPhaseKeys(info: { firstUse: boolean; tuck: boolean; from: number | null; oldLastUse: boolean }): SwitchPhaseKey[] {
  const keys: SwitchPhaseKey[] = ['before'];
  if (info.from !== null && !info.firstUse) keys.push(info.tuck ? 'liftOld' : 'moveOld');
  else if (info.from !== null) keys.push('moveOld');
  keys.push('firstHitch');
  if (info.tuck) keys.push('tuck');
  keys.push('secondHitch', 'finished');
  return keys;
}

export type FinishStepKey = 'lastKnot' | 'secureWork' | 'tails' | 'closure' | 'trim' | 'check';

export function finishStepKeys(closure: Closure): FinishStepKey[] {
  void closure;
  return ['lastKnot', 'secureWork', 'tails', 'closure', 'trim', 'check'];
}
