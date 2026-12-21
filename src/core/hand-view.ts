// Pure camera framing and scale for the anatomical hand reference. Depends
// only on wrist circumference and zoom; bracelet width/length never enter.
import handData from '../assets/hand-mesh.json';

export const HAND_REFERENCE_WRIST_CM = handData.referenceWristCm;
export const HAND_TOP_CM = handData.bounds.y[1];
export const HAND_FOV_DEG = 32;

/** Convex-hull perimeter of the wrist ring in the bundled mesh (cm). The asset
 * was intended to be normalised to 16 cm, but its sparse vertex ring has a
 * smaller true hull perimeter. Measuring it here keeps the rendered wrist at
 * the user's actual circumference instead of ->~12 cm. */
function measureWristHullCm(): number {
  const p = handData.positions;
  const pts: [number, number][] = [];
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i + 1]) <= 1.0) pts.push([p[i], p[i + 2]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const uniq = pts.filter((pt, i) => i === 0 || pt[0] !== pts[i - 1][0] || pt[1] !== pts[i - 1][1]);
  if (uniq.length < 3) return HAND_REFERENCE_WRIST_CM;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const pt of uniq) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop();
    lower.push(pt);
  }
  const upper: [number, number][] = [];
  for (let i = uniq.length - 1; i >= 0; i--) {
    const pt = uniq[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop();
    upper.push(pt);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  let perimeter = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    perimeter += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return perimeter > 6 && perimeter < 30 ? perimeter : HAND_REFERENCE_WRIST_CM;
}

/** True measured wrist-ring perimeter of the bundled mesh in cm. */
export const HAND_MESH_WRIST_CM = measureWristHullCm();

/** Radial wrist factor for a user wrist circumference. It is applied only to
 * the wrist cross-section inside handMeshData() with a smooth palm/forearm
 * blend — never as a uniform whole-hand scale. */
export function handScaleFor(wristCm: number): number {
  return wristCm / HAND_MESH_WRIST_CM;
}

/** Fixed physical camera frame (base mesh cm), independent of wrist size and
 * bracelets. Because the mesh's axial coordinates are never scaled by wrist
 * size, a 14–20 cm wrist changes wrist thickness only; hand length, finger
 * length, pose, position and screen size stay identical at the same zoom. */
const HAND_FRAME_FOREARM_CM = -10;
const HAND_FRAME_Y_MIN = HAND_FRAME_FOREARM_CM;
const HAND_FRAME_Y_MAX = HAND_TOP_CM;
export const HAND_VIEW_HEIGHT_CM = (HAND_FRAME_Y_MAX - HAND_FRAME_Y_MIN) + 1.6;
export const HAND_VIEW_TARGET_Y_CM = (HAND_FRAME_Y_MIN + HAND_FRAME_Y_MAX) / 2;

export function handView(wristCm: number, zoom: number) {
  const scale = handScaleFor(wristCm); // radial wrist deformation factor (metadata only)
  const fov = (HAND_FOV_DEG * Math.PI) / 180;
  // Distance, target and view height are independent of wristCm and bracelet width.
  const distance = (HAND_VIEW_HEIGHT_CM / 2) / Math.tan(fov / 2) / Math.max(0.55, zoom);
  return {
    scale,
    yMin: HAND_FRAME_Y_MIN,
    yMax: HAND_FRAME_Y_MAX,
    viewHeight: HAND_VIEW_HEIGHT_CM,
    distance,
    targetY: HAND_VIEW_TARGET_Y_CM,
    fovDeg: HAND_FOV_DEG,
  };
}
