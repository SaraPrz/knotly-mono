import { resampleEdited } from './gridops';
import type { Motif, Orientation, Project } from './types';

/** Return the immutable pattern that manual width resizes must start from.
 * Converted projects store it in sourceConversion.editedMaster; projects that
 * were edited later (for example in the full editor) keep it in editMaster. */
export function projectManualMaster(proj: Pick<Project, 'sourceConversion' | 'editMaster'>): Motif | null {
  return proj.sourceConversion?.editedMaster ?? proj.editMaster ?? null;
}

/** Resize a master motif independently to a new base-string count. Each call
 * starts from the same master, so repeated width changes never compound. */
export function resampleProjectMaster(master: Motif, orientation: Orientation, strings: number): Motif {
  const count = Math.max(4, Math.round(strings));
  if (orientation === 'vertical') {
    const w = count;
    const h = Math.max(4, Math.round((master.h * count) / Math.max(1, master.w)));
    return resampleEdited(master, w, h);
  }
  const h = count;
  const w = Math.max(4, Math.round((master.w * count) / Math.max(1, master.h)));
  return resampleEdited(master, w, h);
}

/** Persist an edited pattern as the new immutable manual master. Never mutates
 * the source conversion parameters or any previously stored master. */
export function projectWithEditedMaster(proj: Project, motif: Motif): Project {
  const master: Motif = structuredClone(motif);
  return proj.sourceConversion
    ? { ...proj, sourceConversion: { ...proj.sourceConversion, editedMaster: master } }
    : { ...proj, editMaster: master };
}
