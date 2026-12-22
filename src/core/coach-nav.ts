// Navigation model for the weaving coach. Everything is derived from the
// actual plan so preview/practice jumps, event lists and exact weaving progress
// always refer to real knots and thread states.
import type { Plan } from './types';

export type CoachEventKind =
  | 'first'
  | 'row'
  | 'new-color'
  | 'reuse-color'
  | 'interior-switch'
  | 'edge-switch'
  | 'finish';

export interface CoachEvent {
  id: string;
  kind: CoachEventKind;
  tags: CoachEventKind[];
  /** For the finishing entry this equals plan.knots.length (after last knot). */
  knotIndex: number;
  row: number;
  col: number;
  position: number;
  color: number | null;
  edge: 'left' | 'right' | null;
  technique?: 'standard' | 'flat';
  tuck?: boolean;
}

export interface CoachNavigation {
  events: CoachEvent[];
  /** Knot indices that introduce a new working colour or switch between colours. */
  switches: number[];
}

export function buildCoachNavigation(plan: Plan): CoachNavigation {
  const events: CoachEvent[] = [];
  const switches: number[] = [];
  for (const k of plan.knots) {
    const tags: CoachEventKind[] = [];
    if (k.i === 0) tags.push('first');
    if (k.pos === 1 && k.row > 1) tags.push('row');
    if (k.firstUse) tags.push('new-color');
    else if (k.colorChange) tags.push('reuse-color');
    const transition = k.i > 0 && (k.firstUse || k.colorChange || k.tuckPrevious !== undefined);
    if (transition) {
      tags.push(k.edge ? 'edge-switch' : 'interior-switch');
      switches.push(k.i);
    }
    if (!tags.length) continue;
    events.push({
      id: `k${k.i}`,
      kind: tags[0],
      tags,
      knotIndex: k.i,
      row: k.row,
      col: k.col,
      position: k.pos,
      color: k.color,
      edge: k.edge,
      technique: plan.colorSwitch === 'flat' ? 'flat' : 'standard',
      tuck: k.tuckPrevious !== undefined,
    });
  }
  events.push({
    id: 'finish',
    kind: 'finish',
    tags: ['finish'],
    knotIndex: plan.knots.length,
    row: plan.rows,
    col: plan.cols,
    position: plan.cols,
    color: null,
    edge: null,
  });
  return { events, switches };
}

export function knotIndexAt(plan: Plan, row: number, position: number): number | null {
  if (!Number.isInteger(row) || !Number.isInteger(position)) return null;
  if (row < 1 || row > plan.rows || position < 1 || position > plan.cols) return null;
  const idx = plan.rowStart[row - 1] + (position - 1);
  return idx >= 0 && idx < plan.knots.length ? idx : null;
}

/** Map a visual grid cell (row and base-string column, 1-based) to knot index. */
export function knotIndexAtCell(plan: Plan, row: number, col: number): number | null {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (row < 1 || row > plan.rows || col < 1 || col > plan.cols) return null;
  const start = plan.rowStart[row - 1];
  for (let p = 0; p < plan.cols; p++) {
    const idx = start + p;
    if (plan.knots[idx]?.col === col) return idx;
  }
  return null;
}

export function adjacentInList(list: number[], current: number, dir: 1 | -1): number | null {
  if (dir > 0) {
    const next = list.find((v) => v > current);
    return next === undefined ? null : next;
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i] < current) return list[i];
  return null;
}

export function firstSwitchStepIndex(steps: { kind: string }[]): number {
  const idx = steps.findIndex((s) => s.kind === 'switch' || s.kind === 'introduce' || s.kind === 'tuck');
  return idx >= 0 ? idx : 0;
}
