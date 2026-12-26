// One physical action at a time. Generated from the Plan, shared by the weaving
// assistant, PDF and PNG exports. Left/right always mean the weaver's
// physical left/right while facing the work, in every language.
import type { Knot, Plan } from './types';
import { colorName } from './color';

export type Lang = 'en' | 'fa';
export type StepKind = 'row' | 'float' | 'introduce' | 'switch' | 'hold' | 'hitch' | 'tuck' | 'retire' | 'edge';

export interface Step {
  kind: StepKind;
  text: string;
  hitch?: { n: 1 | 2; dir: 'f' | 'b' };
}

export interface SwitchMove {
  key: string;
  text: string;
}

export interface ColorSwitchInfo {
  from: number | null;
  to: number;
  base: number;
  direction: 'R' | 'L';
  location: 'left edge' | 'right edge' | 'inside the row';
  technique: 'standard' | 'flat';
  carry: 'inside' | 'float';
  firstUse: boolean;
  reuse: boolean;
  oldLastUse: boolean;
  tuck: boolean;
  oldPosition: number;
  newPosition: number;
  newWasFloating: boolean;
  oldText: string;
  newText: string;
  holdText: string;
  moveText: string;
  oldPlacement: string;
  newPlacement: string;
  expected: string;
  sequence: SwitchMove[];
}

export const letter = (i: number) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');

const nf = (lang: Lang) => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US');

export function colorLabel(plan: Plan, c: number, lang: Lang): string {
  const name = colorName(plan.palette[c], lang);
  return lang === 'fa' ? `رنگ ${letter(c)} (${name})` : `colour ${letter(c)} (${name})`;
}

function gapText(g: number, W: number, lang: Lang): string {
  const n = nf(lang).format;
  if (g <= 0) return lang === 'fa' ? `سمت چپِ نخ پایه ${n(1)}` : `left of base string 1`;
  if (g >= W) return lang === 'fa' ? `سمت راستِ نخ پایه ${n(W)}` : `right of base string ${W}`;
  return lang === 'fa' ? `بین نخ‌های پایه ${n(g)} و ${n(g + 1)}` : `between base strings ${g} and ${g + 1}`;
}

export function knotName(t: Knot['type'], lang: Lang): string {
  const en = { F: 'forward knot (F)', B: 'backward knot (B)', FB: 'forward-backward knot (FB)', BF: 'backward-forward knot (BF)' };
  const fa = { F: 'گره رو به جلو (F)', B: 'گره رو به عقب (B)', FB: 'گره جلو-عقب (FB)', BF: 'گره عقب-جلو (BF)' };
  return (lang === 'fa' ? fa : en)[t];
}

/** Everything the weaver needs at an actual colour transition, derived from
 * the plan's thread state. Returns null when this knot is not a transition. */
export function colorSwitchInfo(plan: Plan, k: Knot, lang: Lang): ColorSwitchInfo | null {
  const prev = k.prevColor;
  const transition = k.firstUse || k.colorChange || k.tuckPrevious !== undefined;
  if (!transition || (prev === null && !k.firstUse)) return null;
  const fa = lang === 'fa';
  const oldThread = prev !== null ? plan.threads.find((t) => t.color === prev) : undefined;
  const oldLastUse = !!oldThread && oldThread.lastKnot < k.i;
  const firstUse = k.firstUse;
  const reuse = !firstUse && prev !== null;
  const technique: 'standard' | 'flat' = plan.colorSwitch === 'flat' ? 'flat' : 'standard';
  const location = k.edge === 'left' ? 'left edge' : k.edge === 'right' ? 'right edge' : 'inside the row';
  const tuck = k.tuckPrevious !== undefined;
  const oldPosition = k.gapBefore;
  const newPosition = k.float?.fromGap ?? k.gapBefore;
  const oldLabel = prev !== null ? colorLabel(plan, prev, lang) : fa ? 'هیچ نخ قبلی' : 'no previous thread';
  const newLabel = colorLabel(plan, k.color, lang);
  const base = k.col;
  const dir = k.dir;
  const side = dir === 'R' ? (fa ? 'راست' : 'right') : (fa ? 'چپ' : 'left');
  const isEdge = location !== 'inside the row';
  const oldPlacement = prev === null
    ? fa
      ? 'نخ قبلی وجود ندارد؛ این اولین گره با این رنگ است.'
      : 'There is no previous working thread; this is the first knot with this colour.'
    : tuck
      ? fa
        ? `${oldLabel} فعلاً بالای کار است؛ بعد از نیم‌گره اول روی آن خوابانده و سپس پشت کار برده می‌شود.`
        : `${cap(oldLabel)} is lifted toward the top for now; after the first half-hitch it is laid across and then taken behind.`
      : isEdge
        ? fa
          ? `${oldLabel} را پشت کار و کنار نخ پایه ${base} به سمت ${side} بگذار؛ آن را داخل این گره نپیچ.`
          : `Move ${oldLabel} behind the work, beside base string ${base} on the ${side}; keep it out of this knot.`
        : fa
          ? `${oldLabel} را پشت کار و از مسیر این گره کنار بگذار؛ آن را داخل گره جدید نپیچ.`
          : `Move ${oldLabel} behind the work and out of this knot’s path; do not lay it inside the new knot.`;
  const newPlacement = k.float
    ? fa
      ? `${newLabel} از پشت کار، از ${gapText(newPosition, plan.cols, lang)} به ${gapText(k.gapBefore, plan.cols, lang)} آورده می‌شود.`
      : `Bring ${newLabel} across the BACK from ${gapText(newPosition, plan.cols, lang)} to ${gapText(k.gapBefore, plan.cols, lang)}.`
    : firstUse
      ? fa
        ? `${newLabel} نخ جدید است. حدود ۶ سانتی‌متر دنباله پشت کار بگذار و آن را ${gapText(k.gapBefore, plan.cols, lang)} بگیر.`
        : `${cap(newLabel)} is new. Leave a 6 cm tail at the back and hold it ${gapText(k.gapBefore, plan.cols, lang)}.`
      : fa
        ? `${newLabel} از دسته نخ‌ها بیرون کشیده می‌شود؛ این نخ گره را می‌زند.`
        : `Pull ${newLabel} free of the bundle; it ties this knot.`;
  const expected = prev === null
    ? fa
      ? `روی کار یک گره ${newLabel} دیده می‌شود. این اولین نخ است؛ نخ قبلی وجود ندارد که پشت کار بماند.`
      : `The front shows one ${newLabel} knot. This is the first working thread; there is no old thread to leave behind.`
    : tuck
      ? fa
        ? `روی کار یک گره ${newLabel} دیده می‌شود. ${oldLabel} بین دو نیم‌گره گیر کرده و پشت کار می‌ماند.`
        : `The front shows one ${newLabel} knot. ${cap(oldLabel)} is trapped between the two half-hitches and stays at the back.`
      : isEdge
        ? fa
          ? `روی کار یک گره ${newLabel} دیده می‌شود. ${oldLabel} پشت کار در لبه می‌ماند و داخل این گره نیست.`
          : `The front shows one ${newLabel} knot. ${cap(oldLabel)} stays behind the work at the edge, outside this knot.`
        : fa
          ? `روی کار یک گره ${newLabel} دیده می‌شود. ${oldLabel} پشت کار و بیرون از این گره می‌ماند؛ بین دو نیم‌گره گیر نمی‌کند.`
          : `The front shows one ${newLabel} knot. ${cap(oldLabel)} stays behind the work and outside this knot; it is not trapped between the half-hitches.`;
  const sequence: SwitchMove[] = [];
  if (prev !== null) sequence.push({ key: 'old', text: oldPlacement });
  if (firstUse) sequence.push({ key: 'new', text: newPlacement });
  else if (k.float) sequence.push({ key: 'new', text: newPlacement });
  else sequence.push({ key: 'new', text: newPlacement });
  sequence.push({ key: 'hold', text: fa ? `نخ پایه ${base} را سفت نگه دار.` : `Hold base string ${base} taut.` });
  sequence.push({ key: 'first', text: fa ? `نیم‌گره اول را با ${newLabel} بزن.` : `Tie the first half-hitch with ${newLabel}.` });
  if (tuck) sequence.push({ key: 'tuck', text: fa ? `${oldLabel} را روی نیم‌گره اول بخوابان و به سمت ${side} ببر.` : `Lay ${oldLabel} across the first half-hitch toward the ${side}.` });
  sequence.push({ key: 'second', text: fa ? `نیم‌گره دوم را با ${newLabel} کامل کن.` : `Complete the second half-hitch with ${newLabel}.` });
  sequence.push({ key: 'settle', text: expected });
  if (oldLastUse) sequence.push({ key: 'retire', text: fa ? `${oldLabel} دیگر در این طرح استفاده نمی‌شود. دنباله‌اش را پشت کار نگه دار؛ الان قیچی نکن.` : `${cap(oldLabel)} is not used again in this pattern. Keep its tail at the back; do not cut it yet.` });
  return {
    from: prev, to: k.color, base, direction: dir, location, technique, carry: plan.carry,
    firstUse, reuse, oldLastUse, tuck, oldPosition, newPosition, newWasFloating: !!k.float,
    oldText: oldLabel, newText: newLabel,
    holdText: fa ? `نخ پایه ${base} را با دست آزاد سفت و صاف نگه دار.` : `Hold base string ${base} taut and straight with your free hand.`,
    moveText: fa ? `${newLabel} را از روی نخ پایه به سمت ${side} حرکت بده؛ نیم‌گره‌ها با همین نخ زده می‌شوند.` : `Move ${newLabel} over the base toward the ${side}; both half-hitches use this thread.`,
    oldPlacement, newPlacement, expected, sequence,
  };
}

export function stepsForKnot(plan: Plan, k: Knot, lang: Lang): Step[] {
  const n = nf(lang).format;
  const fa = lang === 'fa';
  const C = (c: number) => colorLabel(plan, c, lang);
  const W = plan.cols;
  const steps: Step[] = [];

  if (k.pos === 1) {
    steps.push({
      kind: 'row',
      text: fa
        ? `ردیف ${n(k.row)}: از ${k.dir === 'R' ? 'چپ به راست' : 'راست به چپ'} کار کنید (${k.dir === 'R' ? '→' : '←'}).`
        : `Row ${k.row}: work from ${k.dir === 'R' ? 'LEFT to RIGHT →' : 'RIGHT to LEFT ←'}.`,
    });
  }
  if (k.turn && plan.straightEdges) {
    steps.push({
      kind: 'edge',
      text: fa
        ? `لبه صاف: این دومین گره پشت‌سرهم روی نخ پایه ${n(k.col)} است. آن را جا نیندازید؛ وگرنه ردیف‌ها کج می‌شوند.`
        : `Straight edge: this is the second knot in a row on base string ${k.col}. Don't skip it or the rows will curve.`,
    });
  }
  if (k.float) {
    const f = k.float;
    steps.push({
      kind: 'float',
      text: fa
        ? `${C(k.color)} پشت دستبند آویزان است (${gapText(f.fromGap, W, lang)}${f.fromRow ? `، ردیف ${n(f.fromRow)}` : ''}). آن را از پشت کار بیاورید و ${gapText(k.gapBefore, W, lang)} بیرون بیاورید. نخ را شل نگذارید ولی نکشید.`
        : `${cap(C(k.color))} is hanging at the back (${gapText(f.fromGap, W, lang)}${f.fromRow ? `, row ${f.fromRow}` : ''}). Bring it across the BACK and out ${gapText(k.gapBefore, W, lang)}. Keep it flat, not tight.`,
    });
  }
  if (k.tuckPrevious!==undefined) {
    steps.push({kind:'switch',text:fa?`تغییر رنگ آلفای تخت: نخ ${C(k.tuckPrevious)} را فعلاً رو به بالا کنار بگذارید؛ هنوز آن را پشت کار نبرید. نخ ${C(k.color)} را برای نیم‌گره اول آماده کنید.`:`Flat Alpha switch: set ${C(k.tuckPrevious)} aside toward the top for now. Prepare ${C(k.color)} for the first half-hitch.`});
  }
  if (k.firstUse) {
    const moveOld = k.prevColor !== null && k.colorChange && plan.carry !== 'float' && k.tuckPrevious === undefined
      ? (fa
          ? (k.edge
              ? ` پیش از گره، ${C(k.prevColor)} را پشت کار و به سمت ${k.dir === 'R' ? 'راست' : 'چپ'} بیرون از مسیر گره بگذار؛ آن را داخل گره جدید نپیچ.`
              : ` پیش از گره، ${C(k.prevColor)} را پشت کار و از مسیر این گره کنار بگذار؛ آن را داخل گره جدید نپیچ.`)
          : (k.edge
              ? ` Before tying, move ${C(k.prevColor)} behind the work and to the ${k.dir === 'R' ? 'right' : 'left'}, out of the knot path; do not lay it inside the new knot.`
              : ` Before tying, move ${C(k.prevColor)} behind the work and out of this knot’s path; do not lay it inside the new knot.`))
      : '';
    steps.push({
      kind: 'introduce',
      text: (fa
        ? `نخ جدید: ${C(k.color)} را بردارید. حدود ${n(6)} سانتی‌متر دنباله پشت کار بگذارید و آن را ${gapText(k.gapBefore, W, lang)} قرار دهید.${plan.carry === 'inside' ? ' از این به بعد وقتی استفاده نمی‌شود، داخل گره‌ها همراه برده می‌شود.' : ''}`
        : `New thread: take ${C(k.color)}. Leave a ${6} cm tail at the back and place it ${gapText(k.gapBefore, W, lang)}.${plan.carry === 'inside' ? ' From now on it travels inside the knots whenever it is not tying.' : ''}`) + moveOld,
    });
  } else if (k.colorChange && k.prevColor !== null && k.tuckPrevious===undefined) {
    steps.push({
      kind: 'switch',
      text: k.edge
        ? fa
          ? `تعویض رنگ در لبه: ${C(k.prevColor)} را پشت کار و به سمت ${k.dir === 'R' ? 'راست' : 'چپ'} ببر و از مسیر گره خارج کن. ${C(k.color)} هر دو نیم‌گره را روی نخ پایه ${n(k.col)} می‌زند؛ نخ قبلی را داخل این گره تاک نکن.`
          : `Colour switch at the edge: move ${C(k.prevColor)} behind the work and to the ${k.dir === 'R' ? 'right' : 'left'}, out of the knot path. ${C(k.color)} ties both half-hitches over base string ${n(k.col)}; do not tuck the old thread into this knot.`
        : fa
          ? `تعویض رنگ: ${C(k.prevColor)} را پشت کار و از مسیر این گره کنار بگذارید؛ آن را داخل گره جدید نپیچید. ${C(k.color)} را از دسته بیرون بکشید؛ این نخ هر دو نیم‌گره را می‌زند.`
          : `Colour switch: move ${C(k.prevColor)} behind the work and out of this knot’s path — do not lay it inside the new knot. Pull ${C(k.color)} out of the bundle; it ties both half-hitches.`,
    });
  }
  if(k.firstUse && k.prevColor!==null && k.colorChange && plan.carry==='float' && k.tuckPrevious===undefined){
    steps.push({kind:'switch',text:k.edge
      ? (fa?`نخ قبلی (${C(k.prevColor)}) را پشت کار و به سمت ${k.dir==='R'?'راست':'چپ'} کنار بگذار (خارج از گره)؛ ${C(k.color)} هر دو نیم‌گره را می‌زند.`:`Move the previous thread (${C(k.prevColor)}) behind the work and to the ${k.dir==='R'?'right':'left'}, out of the knot path; ${C(k.color)} ties both half-hitches.`)
      : (fa?`نخ قبلی (${C(k.prevColor)}) را پشت کار و از مسیر این گره کنار بگذار؛ ${C(k.color)} هر دو نیم‌گره را می‌زند.`:`Move the previous thread (${C(k.prevColor)}) behind the work and out of this knot’s path; ${C(k.color)} ties both half-hitches.`)});
  }
  const carriedTxt = k.carried.length
    ? fa
      ? ` همراه با نخ‌های حمل‌شونده (${k.carried.map((c) => letter(c)).join('، ')})`
      : ` together with the carried threads (${k.carried.map((c) => letter(c)).join(', ')})`
    : '';
  steps.push({
    kind: 'hold',
    text: fa
      ? `نخ پایه ${n(k.col)}${carriedTxt} را با دست آزاد صاف و کشیده نگه دارید. ${C(k.color)} ${k.gapBefore === k.col - 1 ? 'سمت چپ' : 'سمت راست'} آن است. گره: ${knotName(k.type, lang)}.`
      : `Hold base string ${k.col}${carriedTxt} straight and taut with your free hand. ${cap(C(k.color))} is on its ${k.gapBefore === k.col - 1 ? 'LEFT' : 'RIGHT'}. Knot: ${knotName(k.type, lang)}.`,
  });
  const hs: ('f' | 'b')[] = k.type === 'F' ? ['f', 'f'] : k.type === 'B' ? ['b', 'b'] : k.type === 'FB' ? ['f', 'b'] : ['b', 'f'];
  hs.forEach((h, j) => {
    const num = (j + 1) as 1 | 2;
    steps.push({ kind: 'hitch', hitch: { n: num, dir: h }, text: hitchText(h, num, k.col, C(k.color), lang) });
    if(num===1 && k.tuckPrevious!==undefined){
      steps.push({kind:'tuck',text:fa?`حالا نخ قبلی (${C(k.tuckPrevious)}) را روی نیم‌گره اول قرار دهید و به سمت ${k.dir==='R'?'راست':'چپ'} ببرید. نخ جدید را دوباره بردارید؛ نیم‌گره دوم باید روی نخ قبلی بسته شود.`:`Lay the previous working thread (${C(k.tuckPrevious)}) across the first half-knot toward the ${k.dir==='R'?'right':'left'}. Pick up the new thread again; its second half-hitch will trap the old thread.`});
    }
    if(num===2 && k.tuckPrevious!==undefined){
      steps.push({kind:'switch',text:fa?'نخ قبلی را به پشت کار هدایت کنید و فقط به اندازه‌ای تنظیم کنید که حلقه اضافه دیده نشود. نخ جدید برای ادامه ردیف فعال است.':'Guide the trapped old thread behind the work and gently adjust any slack. Continue the row with the new thread.'});
    }
  });
  for (const c of k.retire) {
    steps.push({
      kind: 'retire',
      text: plan.carry === 'inside'
        ? fa
          ? `${C(c)} دیگر لازم نیست. آن را پشت کار ببرید و با ${n(4)} سانتی‌متر فاصله قیچی کنید.`
          : `${cap(C(c))} is not needed any more. Bring it to the back and trim it, leaving a 4 cm tail.`
        : fa
          ? `${C(c)} دیگر لازم نیست. بعداً دنباله‌اش را پشت کار گره بزنید یا داخل گره‌ها پنهان کنید.`
          : `${cap(C(c))} is not needed any more. Later, secure its tail at the back or weave it under a few knots.`,
    });
  }
  return steps;
}

function hitchText(h: 'f' | 'b', n: 1 | 2, col: number, color: string, lang: Lang): string {
  const fa = lang === 'fa';
  const N = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US').format;
  if (h === 'f')
    return fa
      ? `نیم‌گره ${N(n)} (رو به جلو): ${color} را از روی نخ پایه ${N(col)} به سمت راست رد کنید تا شکل «۴» بسازد. سر نخ را از زیر نخ پایه و از داخل حلقه بالا بیاورید. به سمت بالا و راست بکشید تا گره به بالا برسد.`
      : `Half-hitch ${n} (forward): cross ${color} OVER base string ${col} to the right, making a "4" shape. Pass the end UNDER the base string and up through the loop. Pull up and to the RIGHT until it slides to the top.`;
  return fa
    ? `نیم‌گره ${N(n)} (رو به عقب): ${color} را از روی نخ پایه ${N(col)} به سمت چپ رد کنید تا شکل «۴» برعکس بسازد. سر نخ را از زیر نخ پایه و از داخل حلقه بالا بیاورید. به سمت بالا و چپ بکشید تا گره به بالا برسد.`
    : `Half-hitch ${n} (backward): cross ${color} OVER base string ${col} to the left, making a mirrored "4". Pass the end UNDER the base string and up through the loop. Pull up and to the LEFT until it slides to the top.`;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Compact written instructions for a row, e.g. "→ BF·A, F×3·B, F×2·A, FB·A". */
export function rowSummary(plan: Plan, row: number, lang: Lang): string {
  const start = plan.rowStart[row - 1];
  const ks = plan.knots.slice(start, start + plan.cols);
  const parts: string[] = [];
  const nfm = nf(lang).format;
  let cur: { t: string; c: number; n: number } | null = null;
  for (const k of ks) {
    if (cur && cur.t === k.type && cur.c === k.color) cur.n++;
    else {
      if (cur) parts.push(fmt(cur));
      cur = { t: k.type, c: k.color, n: 1 };
    }
  }
  if (cur) parts.push(fmt(cur));
  const arrow = ks[0].dir === 'R' ? '→' : '←';
  function fmt(r: { t: string; c: number; n: number }) {
    return `${r.t}${r.n > 1 ? '×' + nfm(r.n) : ''}·${letter(r.c)}`;
  }
  return `${arrow} ${parts.join(lang === 'fa' ? '، ' : ', ')}`;
}
