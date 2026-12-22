// Shared data model. The motif, weave grid, plan, instructions, thread maths,
// animations and renderer are all derived from these structures.

export type KnotType = 'F' | 'B' | 'FB' | 'BF';
export type Dir = 'R' | 'L'; // physical direction the leading string travels in a row
export type ThreadSize = 'fine' | 'standard' | 'thick';
export type Tension = 'loose' | 'normal' | 'tight';
export type Closure = 'braids' | 'loop' | 'sliding';
export type CarryMode = 'inside' | 'float';
export type Orientation = 'horizontal' | 'vertical';
export type Layout = 'single' | 'repeat';
export type Difficulty = 'beginner' | 'intermediate' | 'advanced';

/**
 * A motif in "art" coordinates: exactly what you see when looking at the
 * finished bracelet laid flat horizontally (start on the left).
 * cells[y * w + x] is a palette index.
 */
export interface Motif {
  w: number;
  h: number;
  cells: number[];
  palette: string[]; // hex colors
  bg: number; // palette index used as background
}

export interface BraceletSettings {
  wristCm: number;
  lengthMode: 'auto' | 'manual';
  wovenLengthCm: number; // used when lengthMode === 'manual'
  thread: ThreadSize;
  tension: Tension;
  layout: Layout;
  repeatGap: number; // background rows between repeats
  orientation: Orientation;
  closure: Closure;
  straightEdges: boolean; // BF / FB edge knots (independent of colour-switch technique)
  carry: CarryMode;
  colorSwitch?: 'regular' | 'flat'; // flat switch requires float carry
  introduceWhenNeeded: boolean;
  baseColor: number; // palette index for the base strings
  /** Width the user asked for in cm, before whole-knot rounding. Optional for
   * projects saved before this field existed. */
  widthRequestCm?: number;
  /** Extra circumference ease/allowance in cm on top of the measured wrist.
   * Optional so projects saved before this field keep the 1 cm default. */
  fitAllowanceCm?: number;
}

export interface Calibration {
  knotW: number; // cm, width of one knot across the bracelet
  rowH: number; // cm, height of one row along the bracelet
  tiePerKnot: number; // cm of leading string consumed per knot
}

/** Weaving grid: rows top->bottom as woven, columns = base strings left->right as you face the work. */
export interface WeaveGrid {
  cols: number;
  rows: number;
  cells: number[]; // cells[r * cols + c]
  palette: string[];
  bg: number;
}

export interface FloatInfo {
  fromGap: number;
  fromRow: number; // 1-based row where the string was last tied (0 = start)
  gaps: number; // horizontal distance in knots
  rowsBack: number;
}

export interface Knot {
  i: number; // 0-based index in weaving order
  row: number; // 1-based
  col: number; // 1-based base string number (counted from the LEFT as you face the work)
  pos: number; // 1-based position within the row in weaving order
  dir: Dir;
  type: KnotType;
  color: number; // palette index of the leading (working) string that ties this knot
  prevColor: number | null;
  colorChange: boolean;
  tuckPrevious?: number; // previous working thread sandwiched between the two half-hitches
  firstUse: boolean; // first knot ever tied with this colour (thread must be introduced)
  lastUse: boolean; // last knot ever tied with this colour
  edge: 'left' | 'right' | null;
  turn: boolean; // second consecutive edge knot on the same base string (row turn)
  gapBefore: number; // gap index where the leading string must be before tying (gap g = between base g and g+1)
  gapAfter: number;
  carried: number[]; // inactive leading strings enclosed in this knot (carry mode 'inside')
  float: FloatInfo | null; // inactive string brought along the back (carry mode 'float')
  retire: number[]; // colours that can be trimmed after this knot
}

export interface ThreadUse {
  color: number;
  tied: number;
  carried: number;
  floatKnots: number;
  floatRows: number;
  firstKnot: number;
  lastKnot: number;
  maxFloat: number;
}

export interface Plan {
  cols: number;
  rows: number;
  knots: Knot[];
  rowStart: number[]; // index of first knot of each row (0-based rows)
  threads: ThreadUse[];
  palette: string[];
  baseColor: number;
  straightEdges: boolean;
  carry: CarryMode;
  colorSwitch?: 'regular' | 'flat';
  colorChanges: number;
}

export interface Progress {
  knot: number; // number of completed knots
  action?: number; // confirmed physical actions within the current knot
  hitchPhase?: number; // confirmed subactions within a half-hitch (0, 1, 2)
  done: boolean;
  seconds: number;
  updatedAt: number;
}

export type ProjectStatus = 'design' | 'weaving' | 'done';
export type ProjectStage = 'design' | 'prepare' | 'weave' | 'complete';

export interface Project {
  schema: 1;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  favorite: boolean;
  status: ProjectStatus;
  /** Optional lifecycle stage introduced for the guided workspace. Older
   * projects derive the same stages from existing status/progress fields. */
  stage?: ProjectStage;
  motif: Motif;
  bracelet: BraceletSettings;
  progress: Progress;
  imageId?: string;
  thumb?: string; // data URL
  builtinId?: string;
  notes?: string;
  /** True once the user has applied manual cell edits. Automatic width
   * regeneration must not silently replace those edits. */
  manualEdited?: boolean;
  /** Original conversion settings, strategy, protected details and edited
   * master. Optional for backward compatibility with earlier projects. */
  sourceConversion?: SourceConversion;
  /** Immutable manual pattern master for projects edited outside the image
   * conversion flow (or legacy imports). Width changes always derive from it. */
  editMaster?: Motif;
}

export interface ProtectedPointData {
  id: string;
  kind: 'hole' | 'mark';
  nx: number;
  ny: number;
  color: string;
  label?: string;
}

/** Immutable conversion provenance saved with a generated project. Optional
 * so projects created before this field still load unchanged. */
export interface SourceConversion {
  orientation: Orientation;
  strategy: 'recommended' | 'closest' | 'simplified' | 'easy';
  selectedCandidate?: string;
  protectedPoints: ProtectedPointData[];
  editedMaster: Motif | null;
  params: unknown;
  source: { width: number; height: number };
  savedAt: number;
}

export interface SavedImage {
  id: string;
  name: string;
  createdAt: number;
  blob: Blob;
  thumb: string;
}

export interface AppSettings {
  lang: 'en' | 'fa';
  theme: 'light' | 'dark' | 'system';
  voice: boolean;
  wakeLock: boolean;
  animSpeed: number;
  calibration: Record<ThreadSize, Calibration>;
  onboarded: boolean;
}
