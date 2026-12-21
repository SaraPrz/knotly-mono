import type { Project, ProjectStage } from './types';

/** Four user-facing project stages. Older saved projects (schema 1 without
 * `stage`) derive the same states from their existing fields:
 * done/complete -> complete; woven knots -> weave; projects created through
 * the image flow keep their conversion provenance -> prepare; ready-made
 * library projects start in design. */
export function deriveProjectStage(p: Project): ProjectStage {
  if (p.progress.done || p.status === 'done') return 'complete';
  if (p.progress.knot > 0 || (p.progress.action ?? 0) > 0 || p.status === 'weaving') return 'weave';
  if (p.stage) return p.stage;
  if (p.sourceConversion) return 'prepare';
  return 'design';
}

export function projectStageLabel(stage: ProjectStage, fa: boolean): string {
  if (stage === 'design') return fa ? 'طرح' : 'Design';
  if (stage === 'prepare') return fa ? 'آماده‌سازی' : 'Prepare';
  if (stage === 'weave') return fa ? 'در حال بافت' : 'Weave';
  return fa ? 'تمام‌شده' : 'Complete';
}
