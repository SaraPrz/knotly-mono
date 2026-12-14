// Pure camera framing for the anatomical hand reference. Depends only on wrist
// circumference and zoom; bracelet width/length never enter this function.
import handData from '../assets/hand-mesh.json';

export const HAND_REFERENCE_WRIST_CM = handData.referenceWristCm;
export const HAND_TOP_CM = handData.bounds.y[1];
export const HAND_FOV_DEG = 32;

export function handView(wristCm: number, zoom: number) {
  const scale = wristCm / HAND_REFERENCE_WRIST_CM;
  // Frame to mid-forearm; the reference mesh extraction boundary sits below
  // the viewport so no open cut is shown.
  const yMin = -14 * scale;
  const yMax = HAND_TOP_CM * scale;
  const viewHeight = Math.max(24, (yMax - yMin) + 1.2);
  const fov = (HAND_FOV_DEG * Math.PI) / 180;
  const distance = (viewHeight / 2) / Math.tan(fov / 2) / Math.max(0.55, zoom);
  return { scale, yMin, yMax, viewHeight, distance, targetY: (yMin + yMax) / 2, fovDeg: HAND_FOV_DEG };
}

/** Radial profile helpers are driven by scaled mesh vertices; the same scale
 * is used for the mesh, band and closure ties. */
export function handScaleFor(wristCm: number): number {
  return wristCm / HAND_REFERENCE_WRIST_CM;
}
