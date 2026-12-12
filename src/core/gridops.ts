// Pure motif operations used by the editor. Every function returns a new Motif.
import type { Motif } from './types';
import { hexDist } from './color';

export const clone = (m: Motif): Motif => ({ ...m, cells: m.cells.slice(), palette: m.palette.slice() });
export const get = (m: Motif, x: number, y: number) => m.cells[y * m.w + x];

export function blank(w: number, h: number, palette = ['#f3ead8', '#2f7fc1'], bg = 0): Motif {
  return { w, h, cells: new Array(w * h).fill(bg), palette: palette.slice(), bg };
}

export function setCell(m: Motif, x: number, y: number, v: number): Motif {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h || m.cells[y * m.w + x] === v) return m;
  const n = clone(m);
  n.cells[y * m.w + x] = v;
  return n;
}

/** Bresenham line so fast strokes don't leave gaps. */
export function line(m: Motif, x0: number, y0: number, x1: number, y1: number, v: number): Motif {
  const n = clone(m);
  let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    if (x0 >= 0 && y0 >= 0 && x0 < n.w && y0 < n.h) n.cells[y0 * n.w + x0] = v;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return n;
}

export function floodFill(m: Motif, x: number, y: number, v: number): Motif {
  const target = get(m, x, y);
  if (target === v) return m;
  const n = clone(m);
  const stack = [x, y];
  while (stack.length) {
    const yy = stack.pop()!;
    const xx = stack.pop()!;
    if (xx < 0 || yy < 0 || xx >= n.w || yy >= n.h) continue;
    const idx = yy * n.w + xx;
    if (n.cells[idx] !== target) continue;
    n.cells[idx] = v;
    stack.push(xx + 1, yy, xx - 1, yy, xx, yy + 1, xx, yy - 1);
  }
  return n;
}

export function flipH(m: Motif): Motif {
  const n = clone(m);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) n.cells[y * m.w + x] = get(m, m.w - 1 - x, y);
  return n;
}
export function flipV(m: Motif): Motif {
  const n = clone(m);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) n.cells[y * m.w + x] = get(m, x, m.h - 1 - y);
  return n;
}
export function rotateCW(m: Motif): Motif {
  const w = m.h, h = m.w;
  const cells = new Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[y * w + x] = get(m, y, m.h - 1 - x);
  return { ...m, w, h, cells, palette: m.palette.slice() };
}
export function rotateCCW(m: Motif): Motif {
  return rotateCW(rotateCW(rotateCW(m)));
}

export type Anchor = 'start' | 'center' | 'end';
export function resize(m: Motif, w: number, h: number, ax: Anchor = 'center', ay: Anchor = 'center'): Motif {
  w = Math.max(1, Math.min(200, Math.round(w)));
  h = Math.max(1, Math.min(200, Math.round(h)));
  const off = (a: Anchor, from: number, to: number) => (a === 'start' ? 0 : a === 'end' ? to - from : Math.floor((to - from) / 2));
  const ox = off(ax, m.w, w), oy = off(ay, m.h, h);
  const cells = new Array(w * h).fill(m.bg);
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const nx = x + ox, ny = y + oy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) cells[ny * w + nx] = get(m, x, y);
    }
  return { ...m, w, h, cells, palette: m.palette.slice() };
}

export function insertRow(m: Motif, at: number, copyFrom?: number): Motif {
  const h = m.h + 1;
  const cells: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < m.w; x++) {
      if (y < at) cells.push(get(m, x, y));
      else if (y === at) cells.push(copyFrom !== undefined ? get(m, x, copyFrom) : m.bg);
      else cells.push(get(m, x, y - 1));
    }
  }
  return { ...m, h, cells, palette: m.palette.slice() };
}
export function deleteRow(m: Motif, at: number): Motif {
  if (m.h <= 1) return m;
  const cells = m.cells.filter((_, i) => Math.floor(i / m.w) !== at);
  return { ...m, h: m.h - 1, cells, palette: m.palette.slice() };
}
export function insertCol(m: Motif, at: number, copyFrom?: number): Motif {
  return rotateCCW(insertRow(rotateCW(m), at, copyFrom));
}
export function deleteCol(m: Motif, at: number): Motif {
  if (m.w <= 1) return m;
  const cells: number[] = [];
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (x !== at) cells.push(get(m, x, y));
  return { ...m, w: m.w - 1, cells, palette: m.palette.slice() };
}

export function shift(m: Motif, dx: number, dy: number): Motif {
  const n = clone(m);
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) n.cells[y * m.w + x] = get(m, (((x - dx) % m.w) + m.w) % m.w, (((y - dy) % m.h) + m.h) % m.h);
  return n;
}

export function bounds(m: Motif): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++)
      if (get(m, x, y) !== m.bg) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

export function centerMotif(m: Motif): Motif {
  const b = bounds(m);
  if (!b) return m;
  const cx = Math.floor((m.w - (b.x1 - b.x0 + 1)) / 2) - b.x0;
  const cy = Math.floor((m.h - (b.y1 - b.y0 + 1)) / 2) - b.y0;
  const n = clone(m);
  n.cells.fill(m.bg);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) n.cells[(y + cy) * m.w + x + cx] = get(m, x, y);
  return n;
}

export function trimToContent(m: Motif, axis: 'x' | 'y' | 'both', margin = 1): Motif {
  const b = bounds(m);
  if (!b) return m;
  let x0 = 0, x1 = m.w - 1, y0 = 0, y1 = m.h - 1;
  if (axis !== 'y') { x0 = Math.max(0, b.x0 - margin); x1 = Math.min(m.w - 1, b.x1 + margin); }
  if (axis !== 'x') { y0 = Math.max(0, b.y0 - margin); y1 = Math.min(m.h - 1, b.y1 + margin); }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const cells: number[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push(get(m, x, y));
  return { ...m, w, h, cells, palette: m.palette.slice() };
}

/** Tile the motif `times` along x (the bracelet length when horizontal) with `gap` background columns. */
export function repeatMotif(m: Motif, times: number, gap: number, axis: 'x' | 'y' = 'x'): Motif {
  times = Math.max(1, Math.min(20, times));
  if (axis === 'y') return rotateCCW(repeatMotif(rotateCW(m), times, gap, 'x'));
  const w = m.w * times + gap * (times - 1);
  const cells = new Array(w * m.h).fill(m.bg);
  for (let t = 0; t < times; t++)
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) cells[y * w + t * (m.w + gap) + x] = get(m, x, y);
  return { ...m, w, cells, palette: m.palette.slice() };
}

export function replaceColor(m: Motif, from: number, to: number): Motif {
  const n = clone(m);
  n.cells = n.cells.map((v) => (v === from ? to : v));
  return n;
}

/** Remove a palette entry, mapping its pixels to `into`. */
export function removePaletteColor(m: Motif, idx: number, into: number): Motif {
  if (m.palette.length <= 1 || idx === into) return m;
  const palette = m.palette.filter((_, i) => i !== idx);
  const map = (v: number) => {
    const t = v === idx ? into : v;
    return t > idx ? t - 1 : t;
  };
  return { ...m, palette, cells: m.cells.map(map), bg: map(m.bg) };
}

/** Drop palette colours that are not used anywhere (keeps background). */
export function compactPalette(m: Motif): Motif {
  const used = new Set(m.cells);
  used.add(m.bg);
  const keep = m.palette.map((_, i) => i).filter((i) => used.has(i));
  const remap = new Map(keep.map((old, n) => [old, n]));
  return { ...m, palette: keep.map((i) => m.palette[i]), cells: m.cells.map((v) => remap.get(v)!), bg: remap.get(m.bg)! };
}

/** Merge near-identical colours (ΔE OKLab below threshold). */
export function mergeSimilar(m: Motif, threshold = 0.035): Motif {
  let cur = m;
  for (let i = 0; i < cur.palette.length; i++)
    for (let j = i + 1; j < cur.palette.length; j++)
      if (hexDist(cur.palette[i], cur.palette[j]) < threshold) {
        cur = removePaletteColor(cur, j, i);
        j--;
      }
  return cur;
}

export interface DetailReport {
  isolated: number; // pixels with no same-colour 4-neighbour
  thin: number; // 1-knot-wide features (pixels with same-colour neighbours on only one axis)
  changesPerRow: number; // average colour changes per weaving row
  maxChangesInRow: number;
  colors: number;
  level: 'ok' | 'busy' | 'too-detailed';
}

export function analyzeDetail(m: Motif, orientation: 'horizontal' | 'vertical'): DetailReport {
  let isolated = 0, thin = 0;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const v = get(m, x, y);
      if (v === m.bg) continue;
      const l = x > 0 && get(m, x - 1, y) === v, r = x < m.w - 1 && get(m, x + 1, y) === v;
      const u = y > 0 && get(m, x, y - 1) === v, d = y < m.h - 1 && get(m, x, y + 1) === v;
      if (!l && !r && !u && !d) isolated++;
      else if ((l || r) !== (u || d)) thin++;
    }
  // Weaving rows: horizontal => columns of art; vertical => rows of art.
  let total = 0, maxRow = 0;
  const rows = orientation === 'horizontal' ? m.w : m.h;
  const cols = orientation === 'horizontal' ? m.h : m.w;
  for (let r = 0; r < rows; r++) {
    let ch = 0;
    for (let c = 1; c < cols; c++) {
      const a = orientation === 'horizontal' ? get(m, r, c - 1) : get(m, c - 1, r);
      const b = orientation === 'horizontal' ? get(m, r, c) : get(m, c, r);
      if (a !== b) ch++;
    }
    total += ch;
    maxRow = Math.max(maxRow, ch);
  }
  const changesPerRow = total / Math.max(1, rows);
  const colors = new Set(m.cells).size;
  const fg = m.cells.filter((v) => v !== m.bg).length || 1;
  let level: DetailReport['level'] = 'ok';
  if (isolated / fg > 0.08 || changesPerRow > cols * 0.45 || colors > 6) level = 'too-detailed';
  else if (isolated / fg > 0.03 || changesPerRow > cols * 0.3 || colors > 4) level = 'busy';
  return { isolated, thin, changesPerRow, maxChangesInRow: maxRow, colors, level };
}

/** Despeckle: replace isolated pixels by their most common neighbour. */
export function despeckle(m: Motif, passes = 1): Motif {
  let cur = m;
  for (let p = 0; p < passes; p++) {
    const n = clone(cur);
    for (let y = 0; y < cur.h; y++)
      for (let x = 0; x < cur.w; x++) {
        const v = get(cur, x, y);
        const nb: number[] = [];
        if (x > 0) nb.push(get(cur, x - 1, y));
        if (x < cur.w - 1) nb.push(get(cur, x + 1, y));
        if (y > 0) nb.push(get(cur, x, y - 1));
        if (y < cur.h - 1) nb.push(get(cur, x, y + 1));
        if (nb.includes(v) || !nb.length) continue;
        const cnt = new Map<number, number>();
        nb.forEach((c) => cnt.set(c, (cnt.get(c) || 0) + 1));
        let best = nb[0], bc = 0;
        cnt.forEach((c, k) => { if (c > bc) { bc = c; best = k; } });
        n.cells[y * cur.w + x] = best;
      }
    cur = n;
  }
  return cur;
}

/** Add a 1-knot outline around non-background shapes. */
export function outline(m: Motif, colorHex: string): Motif {
  const n = clone(m);
  let idx = n.palette.findIndex((p) => p.toLowerCase() === colorHex.toLowerCase());
  if (idx < 0) { n.palette.push(colorHex); idx = n.palette.length - 1; }
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      if (get(m, x, y) !== m.bg) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const xx = x + dx, yy = y + dy;
        return xx >= 0 && yy >= 0 && xx < m.w && yy < m.h && get(m, xx, yy) !== m.bg;
      });
      if (near) n.cells[y * m.w + x] = idx;
    }
  return n;
}

/** Parse a motif from an ASCII picture: each char maps to a palette index. */
export function fromAscii(rows: string[], map: Record<string, number>, palette: string[], bg = 0): Motif {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const cells: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(map[rows[y][x] ?? '.'] ?? bg);
  return { w, h, cells, palette, bg };
}


/**
 * Conservative source-aware cleanup for image conversion. A one-knot detail
 * can be a real eye, a hole, or part of a diagonal stroke. Do not remove a
 * source-supported cell just because its four neighbours have another colour.
 * Counts are the original supersampled colour votes, before palette merging.
 */
export function refineSupportedCells(
  w: number, h: number, labels: ArrayLike<number>,
  votes: ReadonlyArray<ArrayLike<number>>, passes: number
): number[] {
  let cells = Array.from(labels);
  for (let pass = 0; pass < Math.max(0, Math.min(3, passes)); pass++) {
    const next = cells.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, current = cells[i], v = votes[i];
      const total = Array.from(v).reduce((a, b) => a + b, 0);
      if (!total || (v[current] ?? 0) / total >= 0.25) continue;
      const adjacent: number[] = [];
      let connected = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
        const c = cells[(y + dy) * w + x + dx];
        if (c === current) connected = true;
        if (Math.abs(dx) + Math.abs(dy) === 1) adjacent.push(c);
      }
      if (connected || !adjacent.length) continue;
      let best = current, evidence = (v[current] ?? 0) / total;
      for (const candidate of new Set(adjacent)) {
        const support = adjacent.filter(c => c === candidate).length;
        const coverage = (v[candidate] ?? 0) / total;
        // Only replace an isolated, weakly supported cell if the actual image
        // and a majority of its orthogonal neighbours both support replacement.
        if (support > adjacent.length / 2 && coverage >= 0.5 && coverage > evidence) {
          best = candidate; evidence = coverage;
        }
      }
      next[i] = best;
    }
    cells = next;
  }
  return cells;
}

/** Number of background regions fully enclosed by the motif (eyes, holes,
 * counters). Four-connectivity keeps diagonal background joins separate, so a
 * one-cell eye is counted as a hole rather than leaking into the outside. */
export function countEnclosedBackground(m: Motif, maxShare = 0.2): number {
  const { w, h, cells, bg } = m;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let holes = 0;
  for (let start = 0; start < cells.length; start++) {
    if (seen[start] || cells[start] !== bg) continue;
    let top = 0, border = false, area = 0;
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      area++;
      if (!x || !y || x === w - 1 || y === h - 1) border = true;
      for (const j of [x ? i - 1 : -1, x + 1 < w ? i + 1 : -1, y ? i - w : -1, y + 1 < h ? i + w : -1]) {
        if (j >= 0 && !seen[j] && cells[j] === bg) { seen[j] = 1; stack[top++] = j; }
      }
    }
    if (!border && area <= Math.max(1, Math.floor(w * h * maxShare))) holes++;
  }
  return holes;
}

/** Enclosed background holes plus small enclosed foreground marks (eyes,
 * highlights, counters). Used for width guidance; a geometric proxy, not
 * semantic recognition. */
export function countEnclosedDetails(m: Motif): number {
  let n = countEnclosedBackground(m);
  const { w, h, cells, bg } = m;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const maxArea = Math.max(2, Math.round(w * h * 0.02));
  for (let start = 0; start < cells.length; start++) {
    if (seen[start] || cells[start] === bg) continue;
    const color = cells[start];
    let top = 0, border = false, area = 0;
    const perimeter = new Map<number, number>();
    stack[top++] = start; seen[start] = 1;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0;
      area++;
      if (!x || !y || x === w - 1 || y === h - 1) border = true;
      for (const j of [x ? i - 1 : -1, x + 1 < w ? i + 1 : -1, y ? i - w : -1, y + 1 < h ? i + w : -1]) {
        if (j < 0) continue;
        if (cells[j] === color) { if (!seen[j]) { seen[j] = 1; stack[top++] = j; } }
        else perimeter.set(cells[j], (perimeter.get(cells[j]) ?? 0) + 1);
      }
    }
    if (border || area > maxArea || perimeter.size !== 1) continue;
    const surround = [...perimeter.keys()][0];
    // Interior marks (eyes, highlights) sit inside another colour. A pale
    // shoulder mark surrounded by the bracelet background is edge decoration,
    // not an enclosed detail, and is not counted here.
    if (surround === bg || surround === color || hexDist(m.palette[color], m.palette[surround]) < 0.1) continue;
    n++;
  }
  return n;
}

/**
 * Resample an edited motif from its original edit grid (never chained previews).
 * Downscaling uses area-majority instead of dropping every other cell, then
 * re-locks small enclosed source features (an eye, highlight or counters) into
 * one target cell. Without this a 1–2 cell eye can silently vanish when the
 * bracelet gets narrower; the source grid remains authoritative.
 */
export function resampleEdited(m:Motif,w:number,h:number):Motif{
 if(w===m.w&&h===m.h)return m;
 if(w>=m.w&&h>=m.h){
  const cells=Array.from({length:w*h},(_,i)=>m.cells[Math.min(m.h-1,Math.floor((Math.floor(i/w)+.5)*m.h/h))*m.w+Math.min(m.w-1,Math.floor((i%w+.5)*m.w/w))]);
  return {...m,w,h,cells,palette:m.palette.slice()};
 }
 const cells=new Array<number>(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const x0=Math.floor(x*m.w/w),x1=Math.max(x0+1,Math.floor((x+1)*m.w/w));
  const y0=Math.floor(y*m.h/h),y1=Math.max(y0+1,Math.floor((y+1)*m.h/h));
  const count=new Map<number,number>();
  for(let sy=y0;sy<y1;sy++)for(let sx=x0;sx<x1;sx++){const v=m.cells[sy*m.w+sx];count.set(v,(count.get(v)??0)+1);}
  let best=m.bg,top=-1;
  for(const [v,n] of count)if(n>top||(n===top&&v===m.bg)){top=n;best=v;}
  cells[y*w+x]=best;
 }
 // Find small enclosed components in the source and keep one representative cell.
 const seen=new Uint8Array(m.w*m.h),stack=new Int32Array(m.w*m.h);
 const maxArea=Math.max(2,Math.round(m.w*m.h*0.025));
 const locks=new Map<number,{color:number;score:number}>();
 for(let start=0;start<m.cells.length;start++){
  if(seen[start])continue;
  const color=m.cells[start];
  let top=0,border=false,area=0,minX=m.w,maxX=0,minY=m.h,maxY=0;
  const perimeter=new Map<number,number>();
  stack[top++]=start;seen[start]=1;
  while(top){
   const i=stack[--top],x=i%m.w,y=(i/m.w)|0;
   area++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   if(!x||!y||x===m.w-1||y===m.h-1)border=true;
   for(const j of [x?i-1:-1,x+1<m.w?i+1:-1,y?i-m.w:-1,y+1<m.h?i+m.w:-1]){
    if(j<0)continue;
    if(m.cells[j]===color){if(!seen[j]){seen[j]=1;stack[top++]=j;}}
    else perimeter.set(m.cells[j],(perimeter.get(m.cells[j])??0)+1);
   }
  }
  if(border||area>maxArea||area>m.w*m.h*0.08||!perimeter.size)continue;
  const [surround,count]=[...perimeter].sort((a,b)=>b[1]-a[1])[0];
  const perimeterTotal=[...perimeter.values()].reduce((a,b)=>a+b,0);
  if(perimeter.size!==1||count/perimeterTotal<0.92||surround===color)continue;
  if(hexDist(m.palette[color],m.palette[surround])<0.1)continue;
  const cx=(minX+maxX+1)/2,cy=(minY+maxY+1)/2;
  const tx=Math.max(0,Math.min(w-1,Math.floor(cx/m.w*w))),ty=Math.max(0,Math.min(h-1,Math.floor(cy/m.h*h)));
  const ti=ty*w+tx;
  if(cells[ti]===color)continue;
  // Only preserve a feature where the reduced cell really is mostly the
  // surrounding colour; do not displace a larger region's majority vote.
  if(cells[ti]!==surround)continue;
  const score=area*hexDist(m.palette[color],m.palette[surround]);
  const prev=locks.get(ti);
  if(!prev||score>prev.score)locks.set(ti,{color,score});
 }
 const maxLocks=Math.max(2,Math.round(w*h*0.06));
 const ordered=[...locks].sort((a,b)=>b[1].score-a[1].score).slice(0,maxLocks);
 for(const [i,v] of ordered)cells[i]=v.color;
 return {...m,w,h,cells,palette:m.palette.slice()};
}
