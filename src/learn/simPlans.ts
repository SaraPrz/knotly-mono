// Small generated practice plans for the Academy, compiled through the same
// bracelet engine so lesson animations show real knots, colours and directions.
import { buildBracelet } from '../core/bracelet-spec';
import { DEFAULT_CALIBRATION, defaultBracelet } from '../core/compose';
import { fromAscii } from '../core/gridops';
import type { KnotType, Plan, WeaveGrid } from '../core/types';
import type { Measurements } from '../core/calc';

export interface LessonPlan {
  plan: Plan;
  grid: WeaveGrid;
  aspect: number;
  meas: Measurements;
}

const cache = new Map<string, LessonPlan>();

function makeSample(rows: string[], colors: number, lengthCm = 2.4): LessonPlan {
  const palette = ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c', '#3f8f6b', '#8e5ba6'].slice(0, colors);
  const map: Record<string, number> = {};
  for (let i = 1; i < colors; i++) map[String(i)] = i;
  const motif = fromAscii(rows, map, palette, 0);
  const built = buildBracelet(
    motif,
    {
      ...defaultBracelet(),
      orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: lengthCm, layout: 'single',
      straightEdges: true, carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0, closure: 'braids',
    },
    DEFAULT_CALIBRATION,
  );
  return { plan: built.plan, grid: built.grid, aspect: built.aspect, meas: built.meas };
}

export function knotPracticePlan(type: KnotType): LessonPlan & { ki: number } {
  const key = 'knot:' + type;
  if (!cache.has(key)) {
    cache.set(key, makeSample(['121212', '212121', '121212', '212121', '121212', '212121'], 3, 2.2));
  }
  const lp = cache.get(key)!;
  const ki = Math.max(0, lp.plan.knots.findIndex((k) => k.type === type));
  return { ...lp, ki };
}

export function prepLessonPlan(): LessonPlan {
  const key = 'prep';
  if (!cache.has(key)) cache.set(key, makeSample(['111111', '122221', '121121', '122221', '111111', '111111'], 3, 2.2));
  return cache.get(key)!;
}

export function rowLessonPlan(): LessonPlan {
  const key = 'row';
  if (!cache.has(key)) cache.set(key, makeSample(['121212', '212121', '121212', '212121', '121212', '212121', '121212', '212121'], 3, 2.4));
  return cache.get(key)!;
}

/** A small multicolour sample shared by the Flat Alpha / switch lessons. */
export function switchLabPlan(flat: boolean): Plan {
  const key = 'switch:' + (flat ? 'flat' : 'standard');
  if (!cache.has(key)) {
    const rows = ['111111', '111111', '222222', '222222', '112211', '112211', '111111', '111111'];
    const palette = ['#f3ead8', '#e8673c', '#2f7fc1'];
    const motif = fromAscii(rows, { '1': 1, '2': 2 }, palette, 0);
    const built = buildBracelet(
      motif,
      {
        ...defaultBracelet(), orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2.2, layout: 'single',
        straightEdges: true, carry: flat ? 'float' : 'inside', colorSwitch: flat ? 'flat' : 'regular',
        introduceWhenNeeded: true, baseColor: 0, closure: 'braids',
      },
      DEFAULT_CALIBRATION,
    );
    cache.set(key, { plan: built.plan, grid: built.grid, aspect: built.aspect, meas: built.meas });
  }
  return cache.get(key)!.plan;
}
