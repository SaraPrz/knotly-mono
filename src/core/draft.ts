// Persist the in-progress creation draft. IndexedDB survives a full page
// reload; the in-memory draft never did. Canvases are stored as data URLs and
// only re-encoded when their identity changes. The original image is kept.
import * as db from './storage';
import { defaultFrame, defaultParams, loadImage, type ConvertParams } from './imageproc';
import type { Closure, Motif, Orientation, ThreadSize } from './types';
import type { PatternStrategy, ProtectedPoint } from './narrow-strategies';

const KEY = 'create-draft';
const VERSION = 1;

export interface DraftState {
  stage: 0 | 1 | 2 | 3 | 4;
  prepChecks?: string[];
  imgName: string;
  imageId?: string;
  orientation: Orientation;
  strings: number;
  widthRequestCm?: number | null;
  lenAuto: boolean;
  len: number;
  wrist: number;
  layout: 'single' | 'repeat';
  manualLength: number | null;
  baseThread: string | null;
  focusApplied: boolean;
  params: ConvertParams;
  editedMaster: Motif | null;
  strategy?: PatternStrategy | 'recommended';
  protectedPoints?: ProtectedPoint[];
  thread?: ThreadSize;
  closure?: Closure;
  fitAllowanceCm?: number;
}

interface StoredDraft extends DraftState {
  v: number;
  savedAt: number;
  src: string | null;
  sourceOriginal: string | null;
  subjectMask: string | null;
}

export interface LoadedDraft {
  state: DraftState;
  src: HTMLCanvasElement | null;
  sourceOriginal: HTMLCanvasElement | null;
  subjectMask: HTMLCanvasElement | null;
}

export function encodeCanvas(c: HTMLCanvasElement): string {
  // Lossless PNG keeps an interrupted draft pixel-identical after reload, so
  // conversion, masks and manual edits reproduce the exact same pattern.
  return c.toDataURL('image/png');
}

async function decodeCanvas(url: string | null): Promise<HTMLCanvasElement | null> {
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    return await loadImage(blob);
  } catch {
    return null;
  }
}

export async function loadDraft(): Promise<LoadedDraft | null> {
  try {
    const d = await db.getKV<StoredDraft>(KEY);
    if (!d || d.v !== VERSION || !d.params || !Number.isFinite(d.params.w) || !Number.isFinite(d.params.h)) return null;
    const [src, sourceOriginal, subjectMask] = await Promise.all([
      decodeCanvas(d.src),
      decodeCanvas(d.sourceOriginal),
      decodeCanvas(d.subjectMask),
    ]);
    if (!src) return null;
    const stage = (Number.isInteger(d.stage) && d.stage >= 0 && d.stage <= 4 ? d.stage : 0) as DraftState['stage'];
    const prepChecks = Array.isArray(d.prepChecks) ? d.prepChecks.filter((x) => typeof x === 'string') : [];
    const motif = d.editedMaster && validMotif(d.editedMaster) ? d.editedMaster : null;
    const strategy = d.strategy === 'closest' || d.strategy === 'simplified' || d.strategy === 'easy' ? d.strategy : 'recommended';
    const protectedPoints = validProtected(d.protectedPoints) ? d.protectedPoints : [];
    const thread: ThreadSize = d.thread === 'fine' || d.thread === 'thick' ? d.thread : 'standard';
    const closure: Closure = d.closure === 'loop' || d.closure === 'sliding' ? d.closure : 'braids';
    const fitAllowanceCm = clampNum(d.fitAllowanceCm, 0, 4, 1);
    // Merge with current defaults so a draft written by an older build keeps
    // working when new conversion fields are added.
    const params = { ...defaultParams(24, 16, 1), ...d.params, frame: { ...defaultFrame(), ...(d.params as any).frame } };
    return {
      state: {
        stage,
        prepChecks,
        imgName: typeof d.imgName === 'string' ? d.imgName : '',
        imageId: typeof d.imageId === 'string' ? d.imageId : undefined,
        orientation: d.orientation === 'vertical' ? 'vertical' : 'horizontal',
        strings: clampInt(d.strings, 4, 40, 16),
        lenAuto: d.lenAuto !== false,
        len: clampInt(d.len, 4, 160, 24),
        wrist: clampNum(d.wrist, 10, 26, 16),
        layout: d.layout === 'repeat' ? 'repeat' : 'single',
        manualLength: Number.isFinite(d.manualLength) ? (d.manualLength as number) : null,
        baseThread: typeof d.baseThread === 'string' ? d.baseThread : null,
        focusApplied: !!d.focusApplied,
        params,
        editedMaster: motif,
        strategy,
        protectedPoints,
        thread,
        closure,
        fitAllowanceCm,
      },
      src,
      sourceOriginal: sourceOriginal ?? src,
      subjectMask,
    };
  } catch {
    return null;
  }
}

export interface SaveDraftInput {
  state: DraftState;
  src: HTMLCanvasElement | null;
  sourceOriginal: HTMLCanvasElement | null;
  subjectMask: HTMLCanvasElement | null;
}

// Identity cache: dragging a slider rewrites only the small state object.
const encoded = new WeakMap<HTMLCanvasElement, string>();
// Canvas encoding is slower than a later state change. Without an ordering
// guard an older snapshot (for example editedMaster = null) could finish after
// a newer edited snapshot and silently overwrite it.
let latestRevision = 0;
export function nextSaveRevision(): number {
  return ++latestRevision;
}
let writeQueue: Promise<unknown> = Promise.resolve();
function enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
  const task = writeQueue.catch(() => {}).then(fn);
  writeQueue = task;
  return task;
}
export function saveDraft(input: SaveDraftInput, revision: number): Promise<boolean> {
  if (!input.src) return Promise.resolve(true);
  if (revision > latestRevision) latestRevision = revision;
  const encode = (c: HTMLCanvasElement | null) => {
    if (!c) return null;
    let url = encoded.get(c);
    if (!url) {
      url = encodeCanvas(c);
      encoded.set(c, url);
    }
    return url;
  };
  const data: StoredDraft = {
    ...input.state,
    v: VERSION,
    savedAt: Date.now(),
    src: encode(input.src),
    sourceOriginal: encode(input.sourceOriginal),
    subjectMask: encode(input.subjectMask),
  };
  if (revision < latestRevision) return Promise.resolve(true);
  return enqueueWrite(async () => {
    // Re-check after waiting for other writes and encoding.
    if (revision < latestRevision) return true;
    return db.setKV(KEY, data);
  });
}

export function clearDraft(): Promise<void> {
  latestRevision++;
  return enqueueWrite(async () => { await db.deleteKV(KEY); });
}

function validProtected(v: unknown): v is ProtectedPoint[] {
  return Array.isArray(v) && v.every((p) => p && typeof p === 'object' &&
    ((p as any).kind === 'hole' || (p as any).kind === 'mark') &&
    Number.isFinite((p as any).nx) && Number.isFinite((p as any).ny) && typeof (p as any).color === 'string');
}

function validMotif(m: Motif): boolean {
  return !!m && Number.isFinite(m.w) && Number.isFinite(m.h) && m.w > 0 && m.h > 0 &&
    Array.isArray(m.cells) && m.cells.length === m.w * m.h && Array.isArray(m.palette) &&
    m.palette.length > 0 && m.bg >= 0 && m.bg < m.palette.length &&
    m.cells.every((v) => v >= 0 && v < m.palette.length);
}
function clampInt(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.max(lo, Math.min(hi, n));
}
function clampNum(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(lo, Math.min(hi, n));
}
