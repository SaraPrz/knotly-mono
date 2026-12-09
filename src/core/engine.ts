// Deterministic Alpha engine, with separate edge, carry and colour-switch techniques.
//
// Physical model (as you face the work, the top of the bracelet pinned away from you):
//  * Base strings hang vertically and never move. Base string 1 is the leftmost.
//  * Leading (working) strings travel horizontally. A leading string sits in a
//    "gap": gap g is the space between base string g and base string g+1
//    (gap 0 = left of base 1, gap W = right of base W).
//  * Odd rows travel to the RIGHT with forward knots (F), even rows travel to
//    the LEFT with backward knots (B). Every knot is tied by the leading string
//    of the pixel's colour around one base string, so that colour shows on top.
//  * Straight edges: the edge knot on the leftmost base string is a
//    backward-forward knot (BF) and the edge knot on the rightmost base string is
//    a forward-backward knot (FB). At a row turn the leading string ties two edge
//    knots in a row on the same base string (last knot of one row + first knot of
//    the next). BF and FB return the leading string to the gap it started in.
//  * Carry 'inside': inactive leading strings are held against the base string and
//    enclosed inside each knot so they travel with the row (clean back).
//    Carry 'float': inactive strings hang at the back where they were last used and
//    are brought across the back when they are needed again.

import type { CarryMode, Dir, Knot, KnotType, Plan, ThreadUse, WeaveGrid } from './types';

export interface EngineOptions {
  straightEdges: boolean;
  carry: CarryMode;
  colorSwitch?: 'regular' | 'flat';
  introduceWhenNeeded: boolean;
  baseColor: number;
  retireAfter?: number; // knots to keep carrying a finished colour before trimming
}

export function rowDir(row1: number): Dir {
  return row1 % 2 === 1 ? 'R' : 'L';
}

export function knotTypeFor(dir: Dir, col: number, W: number, straight: boolean): KnotType {
  if (straight) {
    if (col === 1) return 'BF';
    if (col === W) return 'FB';
  }
  return dir === 'R' ? 'F' : 'B';
}

/** Gap the leading string must occupy before tying a knot on base string `col`. */
export function gapBefore(dir: Dir, col: number, W: number, straight: boolean): number {
  if (dir === 'R') {
    if (straight && col === 1) return 1;
    return col - 1;
  }
  if (straight && col === W) return W - 1;
  return col;
}

/** Gap the leading string occupies after tying. */
export function gapAfter(dir: Dir, col: number, W: number, straight: boolean): number {
  const t = knotTypeFor(dir, col, W, straight);
  if (t === 'BF') return 1; // B half-hitch moves it left of base 1, F half-hitch brings it back
  if (t === 'FB') return W - 1;
  return dir === 'R' ? col : col - 1;
}

/** The half-hitch sequence for a knot type. 'f' = forward half-hitch, 'b' = backward half-hitch. */
export function halfHitches(t: KnotType): ('f' | 'b')[] {
  switch (t) {
    case 'F':
      return ['f', 'f'];
    case 'B':
      return ['b', 'b'];
    case 'FB':
      return ['f', 'b'];
    case 'BF':
      return ['b', 'f'];
  }
}

/**
 * Which side of the base string the knotting string ends on.
 * A forward half-hitch wraps the base string from the left and leaves the knotting
 * string on the right; a backward half-hitch wraps from the right and leaves it on the
 * left. The first half-hitch therefore fixes the side the knotting string must start on,
 * and the last half-hitch fixes where it ends.
 */
export function simulateSide(start: 'left' | 'right', t: KnotType): 'left' | 'right' {
  const h = halfHitches(t);
  const need = h[0] === 'f' ? 'left' : 'right';
  if (start !== need)
    throw new Error(h[0] === 'f' ? 'forward half-hitch needs the knotting string on the left' : 'backward half-hitch needs the knotting string on the right');
  return h[h.length - 1] === 'f' ? 'right' : 'left';
}

export function buildPlan(grid: WeaveGrid, opts: EngineOptions): Plan {
  const W = grid.cols;
  const H = grid.rows;
  if (W < 2) throw new Error('At least 2 base strings are required');
  if (H < 1) throw new Error('At least 1 row is required');
  if (grid.cells.length !== W * H) throw new Error('Grid size mismatch');
  const straight = opts.straightEdges;
  const retireAfter = opts.retireAfter ?? 3;
  const flatSwitch=opts.carry==='float' && opts.colorSwitch==='flat';

  // Order of knots: row by row, alternating direction.
  const order: { row: number; col: number; dir: Dir }[] = [];
  const rowStart: number[] = [];
  for (let r = 1; r <= H; r++) {
    const dir = rowDir(r);
    rowStart.push(order.length);
    if (dir === 'R') for (let c = 1; c <= W; c++) order.push({ row: r, col: c, dir });
    else for (let c = W; c >= 1; c--) order.push({ row: r, col: c, dir });
  }

  const colorAt = (row: number, col: number) => grid.cells[(row - 1) * W + (col - 1)];
  for (const v of grid.cells) {
    if (!(v >= 0 && v < grid.palette.length)) throw new Error('Invalid colour index in grid: ' + v);
  }

  // First/last use of each colour.
  const first = new Map<number, number>();
  const last = new Map<number, number>();
  order.forEach((o, i) => {
    const c = colorAt(o.row, o.col);
    if (!first.has(c)) first.set(c, i);
    last.set(c, i);
  });
  const used = [...first.keys()].sort((a, b) => first.get(a)! - first.get(b)!);

  // Thread state.
  const startGap = straight ? 1 : 0;
  const gapOf = new Map<number, number>(); // float mode position of each string
  const lastRowOf = new Map<number, number>();
  const lastKnotOf = new Map<number, number>();
  const introduced = new Set<number>();
  const retired = new Set<number>();
  if (!opts.introduceWhenNeeded) {
    for (const c of used) {
      introduced.add(c);
      gapOf.set(c, startGap);
      lastRowOf.set(c, 0);
    }
  }
  const usage = new Map<number, ThreadUse>();
  for (const c of used)
    usage.set(c, { color: c, tied: 0, carried: 0, floatKnots: 0, floatRows: 0, firstKnot: first.get(c)!, lastKnot: last.get(c)!, maxFloat: 0 });

  const knots: Knot[] = [];
  let prevColor: number | null = null;
  let bundleGap = startGap; // carry mode: all strings travel together
  let changes = 0;

  for (let i = 0; i < order.length; i++) {
    const { row, col, dir } = order[i];
    const color = colorAt(row, col);
    const type = knotTypeFor(dir, col, W, straight);
    const gb = gapBefore(dir, col, W, straight);
    const ga = gapAfter(dir, col, W, straight);
    const edge: Knot['edge'] = col === 1 ? 'left' : col === W ? 'right' : null;
    const prev = order[i - 1];
    const turn = !!prev && prev.col === col && prev.row !== row;
    const firstUse = first.get(color) === i;
    const lastUse = last.get(color) === i;
    // Standard Flat Alpha: sandwich old leading string only at an interior switch.
    // At either row edge use an ordinary switch to avoid visible side loops.
    const tuckPrevious=flatSwitch && edge===null && prevColor!==null && prevColor!==color ? prevColor : undefined;
    let float: Knot['float'] = null;

    if (!introduced.has(color)) {
      introduced.add(color);
      gapOf.set(color, gb);
      lastRowOf.set(color, row);
    }

    if (opts.carry === 'inside') {
      if (bundleGap !== gb) throw new Error(`Engine continuity error at knot ${i}: bundle in gap ${bundleGap}, needs ${gb}`);
    } else {
      const g = gapOf.get(color)!;
      const lk = lastKnotOf.get(color);
      if ((lk !== undefined && lk !== i - 1) || g !== gb) {
        if (lk !== undefined && lk !== i - 1) {
          const fromRow = lastRowOf.get(color) ?? 0;
          float = { fromGap: g, fromRow, gaps: Math.abs(g - gb), rowsBack: Math.max(0, row - fromRow) };
        } else if (lk === undefined && g !== gb) {
          float = { fromGap: g, fromRow: 0, gaps: Math.abs(g - gb), rowsBack: row };
        }
      }
    }

    // Carried strings: introduced, not retired, not active.
    const carried: number[] = [];
    if (opts.carry === 'inside') {
      for (const c of used) if (c !== color && introduced.has(c) && !retired.has(c)) carried.push(c);
    }

    // Side check: physically simulate the half-hitches.
    const startSide: 'left' | 'right' = gb === col - 1 ? 'left' : 'right';
    const endSide = simulateSide(startSide, type);
    const expectEnd = ga === col - 1 ? 'left' : 'right';
    if (endSide !== expectEnd) throw new Error(`Knot ${i}: side mismatch`);

    const k: Knot = {
      i,
      row,
      col,
      pos: i - rowStart[row - 1] + 1,
      dir,
      type,
      color,
      prevColor,
      colorChange: prevColor !== null && prevColor !== color,
      ...(tuckPrevious!==undefined?{tuckPrevious}:{}),
      firstUse,
      lastUse,
      edge,
      turn,
      gapBefore: gb,
      gapAfter: ga,
      carried,
      float,
      retire: [],
    };
    if (k.colorChange) changes++;
    knots.push(k);

    // Update state.
    const u = usage.get(color)!;
    u.tied++;
    if (float) {
      u.floatKnots += float.gaps;
      u.floatRows += float.rowsBack;
      u.maxFloat = Math.max(u.maxFloat, float.gaps + float.rowsBack);
    }
    for (const c of carried) usage.get(c)!.carried++;
    if(tuckPrevious!==undefined){
      // The previous colour travels across this base string once, but stays inactive.
      usage.get(tuckPrevious)!.carried++;
      gapOf.set(tuckPrevious,ga);
      lastRowOf.set(tuckPrevious,row);
      lastKnotOf.set(tuckPrevious,i);
    }
    gapOf.set(color, ga);
    lastRowOf.set(color, row);
    lastKnotOf.set(color, i);
    bundleGap = ga;
    prevColor = color;

    // Retire colours that are no longer needed.
    for (const c of used) {
      if (retired.has(c) || !introduced.has(c)) continue;
      const lu = last.get(c)!;
      const wait = opts.carry === 'inside' ? retireAfter : 0;
      if (i >= lu + wait && i !== order.length - 1 && c !== color) {
        retired.add(c);
        k.retire.push(c);
      } else if (opts.carry === 'float' && lu === i && i !== order.length - 1) {
        const next=order[i+1];
        if(flatSwitch && next.col>1 && next.col<W && colorAt(next.row,next.col)!==c) continue; // needed for next sandwich
        retired.add(c);
        k.retire.push(c);
      }
    }
  }

  return {
    cols: W,
    rows: H,
    knots,
    rowStart,
    threads: used.map((c) => usage.get(c)!),
    palette: grid.palette.slice(),
    baseColor: opts.baseColor,
    straightEdges: straight,
    carry: opts.carry,
    colorSwitch: flatSwitch?'flat':'regular',
    colorChanges: changes,
  };
}

export interface ValidationIssue {
  knot?: number;
  row?: number;
  msg: string;
}

/** Independent validator: re-derives every rule and checks the plan against the grid. */
export function validatePlan(plan: Plan, grid: WeaveGrid): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const W = plan.cols;
  if (plan.knots.length !== W * plan.rows) issues.push({ msg: `Expected ${W * plan.rows} knots, got ${plan.knots.length}` });
  for (let r = 1; r <= plan.rows; r++) {
    const ks = plan.knots.filter((k) => k.row === r);
    if (ks.length !== W) issues.push({ row: r, msg: `Row ${r} has ${ks.length} knots, expected ${W}` });
    const cols = new Set(ks.map((k) => k.col));
    if (cols.size !== W) issues.push({ row: r, msg: `Row ${r} does not visit every base string exactly once` });
    const dir = r % 2 ? 'R' : 'L';
    ks.forEach((k, j) => {
      if (k.dir !== dir) issues.push({ knot: k.i, msg: 'wrong direction' });
      const expCol = dir === 'R' ? j + 1 : W - j;
      if (k.col !== expCol) issues.push({ knot: k.i, msg: `order: expected col ${expCol}` });
    });
  }
  let bundle: number | null = null;
  const pos = new Map<number, number>();
  plan.knots.forEach((k, idx) => {
    if (k.i !== idx) issues.push({ knot: idx, msg: 'index mismatch' });
    const expectColor = grid.cells[(k.row - 1) * W + (k.col - 1)];
    if (k.color !== expectColor) issues.push({ knot: k.i, msg: 'colour does not match pattern pixel' });
    // knot type rules
    let exp: KnotType = k.dir === 'R' ? 'F' : 'B';
    if (plan.straightEdges && k.col === 1) exp = 'BF';
    if (plan.straightEdges && k.col === W) exp = 'FB';
    if (k.type !== exp) issues.push({ knot: k.i, msg: `type ${k.type} expected ${exp}` });
    // physical side simulation
    const startSide = k.gapBefore === k.col - 1 ? 'left' : k.gapBefore === k.col ? 'right' : null;
    if (!startSide) issues.push({ knot: k.i, msg: 'leading string not adjacent to base string' });
    else {
      try {
        const end = simulateSide(startSide, k.type);
        const g = end === 'left' ? k.col - 1 : k.col;
        if (g !== k.gapAfter) issues.push({ knot: k.i, msg: 'gapAfter mismatch' });
      } catch (e) {
        issues.push({ knot: k.i, msg: String(e) });
      }
    }
    const expectedTuck=plan.colorSwitch==='flat' && plan.carry==='float' && k.col>1 && k.col<W && idx>0 && plan.knots[idx-1].color!==k.color?plan.knots[idx-1].color:undefined;
    if(k.tuckPrevious!==expectedTuck)issues.push({knot:k.i,msg:'invalid Flat Alpha colour-switch location'});
    // continuity
    if (plan.carry === 'inside') {
      if (bundle !== null && bundle !== k.gapBefore) issues.push({ knot: k.i, msg: 'bundle discontinuity' });
      bundle = k.gapAfter;
      if (k.carried.includes(k.color)) issues.push({ knot: k.i, msg: 'active colour listed as carried' });
    } else {
      const p = pos.get(k.color);
      if (p !== undefined && p !== k.gapBefore && !k.float) issues.push({ knot: k.i, msg: 'string teleported without float' });
      if(k.tuckPrevious!==undefined){
        if(pos.get(k.tuckPrevious)!==k.gapBefore)issues.push({knot:k.i,msg:'previous thread not at Flat Alpha switch'});
        if(plan.knots[idx-1]?.retire.includes(k.tuckPrevious))issues.push({knot:k.i,msg:'previous thread retired before Flat Alpha tuck'});
        pos.set(k.tuckPrevious,k.gapAfter);
      }
      pos.set(k.color, k.gapAfter);
    }
    // turns
    const prev = plan.knots[idx - 1];
    if (prev && prev.row !== k.row) {
      if (plan.straightEdges && (prev.col !== k.col || k.type !== prev.type)) issues.push({ knot: k.i, msg: 'turn must repeat the edge knot on the same base string' });
      if (!plan.straightEdges && prev.col !== k.col) issues.push({ knot: k.i, msg: 'row should start on the base string where the previous ended' });
    }
    if (prev && k.colorChange !== (prev.color !== k.color)) issues.push({ knot: k.i, msg: 'colour change flag wrong' });
  });
  return issues;
}

/** Compressed row instructions: runs of the same colour + knot type. */
export interface Run {
  type: KnotType;
  color: number;
  count: number;
  fromCol: number;
  toCol: number;
}
export function rowRuns(plan: Plan, row1: number): Run[] {
  const start = plan.rowStart[row1 - 1];
  const ks = plan.knots.slice(start, start + plan.cols);
  const runs: Run[] = [];
  for (const k of ks) {
    const last = runs[runs.length - 1];
    if (last && last.type === k.type && last.color === k.color) {
      last.count++;
      last.toCol = k.col;
    } else runs.push({ type: k.type, color: k.color, count: 1, fromCol: k.col, toCol: k.col });
  }
  return runs;
}
