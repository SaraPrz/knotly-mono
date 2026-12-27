// Continuous project-specific setup tutorial: real materials/measurements →
// measuring → cutting → arranging/numbering → closure allowance → taping →
// introducing the first working thread → first half-hitch. Uses the same
// Canvas 2D craft-thread drawing conventions as the weaving workbench.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '../core/instructions';
import { threadLetter, workingSides } from '../core/instruction-model';
import type { Closure, Plan } from '../core/types';
import { relLuminance } from '../core/color';
import {
  catmull, drawClipboard, drawScissors, drawThreadTag, drawWovenKnot, halfHitchWorldPoints, paintCraftBackground, roundRectPath, strokePath,
} from './sim/renderWorkbench';

export interface PrepMeasureInfo {
  threads: { color: number; role: 'base' | 'leading'; count: number; lengthCm: number; pieces: number; practicalStartCm: number; joinAllowanceCm?: number }[];
  widthCm?: number;
  lengthCm?: number;
  practicalTotalCm?: number;
}

export interface PreparationPlayerProps {
  plan: Plan;
  meas: PrepMeasureInfo | null;
  lang: Lang;
  closure?: Closure;
  closureTieCm?: number;
  stage: number; // 0 materials, 1 arrange, 2 secure, 3 ready
  onStage?: (stage: number) => void;
  compact?: boolean;
}

const PHASES = [
  { key: 'materials', start: 0, end: 0.10, stage: 0 },
  { key: 'measure', start: 0.10, end: 0.22, stage: 0 },
  { key: 'cut', start: 0.22, end: 0.34, stage: 0 },
  { key: 'arrange', start: 0.34, end: 0.48, stage: 1 },
  { key: 'allowance', start: 0.48, end: 0.60, stage: 1 },
  { key: 'secure', start: 0.60, end: 0.72, stage: 2 },
  { key: 'introduce', start: 0.72, end: 0.86, stage: 3 },
  { key: 'knot', start: 0.86, end: 1, stage: 3 },
] as const;
type PhaseKey = typeof PHASES[number]['key'];
const STAGE_START = [0, 0.34, 0.60, 0.72];

const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const fmt = (lang: Lang, v: number, d = 0) => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);

function closureLabel(c: Closure, fa: boolean): string {
  if (c === 'braids') return fa ? 'دو بند بافته' : 'two braided ties';
  if (c === 'loop') return fa ? 'حلقه و بند' : 'loop + braid';
  return fa ? 'گره کشویی' : 'sliding knot';
}

export function PreparationPlayer({ plan, meas, lang, closure = 'braids', closureTieCm, stage, onStage, compact }: PreparationPlayerProps) {
  const fa = lang === 'fa';
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [t, setT] = useState<number>(() => STAGE_START[Math.max(0, Math.min(3, stage))] ?? 0);
  const [playing, setPlaying] = useState(true);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const playingRef = useRef(false);
  const fullPlayRef = useRef(false);
  const targetRef = useRef(1);
  const stageRef = useRef(stage); stageRef.current = stage;
  const tRef = useRef(t); tRef.current = t;
  const propsRef = useRef({ plan, meas, lang, closure, closureTieCm, fa });
  propsRef.current = { plan, meas, lang, closure, closureTieCm, fa };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); const w = Math.max(1, Math.round(r.width)); const h = Math.max(1, Math.round(r.height)); setSize((prev) => prev.w === w && prev.h === h ? prev : { w, h }); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stageEnd = (s: number) => (s < 3 ? STAGE_START[s + 1] : 1) - 0.001;
  // Selecting a stage plays that stage's continuous animation; Play can run
  // the whole setup film across all stages.
  useEffect(() => {
    if (fullPlayRef.current) return;
    const start = STAGE_START[Math.max(0, Math.min(3, stage))] ?? 0;
    tRef.current = start;
    setT(start);
    targetRef.current = stageEnd(stage);
    setPlaying(true);
  }, [stage]);

  const phaseAt = (time: number) => PHASES.find((p, i) => time >= p.start && (time < p.end || i === PHASES.length - 1)) ?? PHASES[PHASES.length - 1];
  const phase = phaseAt(t);
  const caption = useMemo(() => {
    const p = phaseAt(t);
    const base = meas?.threads.find((x) => x.role === 'base');
    const working = meas?.threads.filter((x) => x.role === 'leading') ?? [];
    const firstKnot = plan.knots[0];
    const firstL = threadLetter(firstKnot?.color ?? 1);
    const tie = closureTieCm ?? (closure === 'loop' ? 7 : closure === 'sliding' ? 13 : 12);
    const copy: Record<PhaseKey, [string, string, string, string]> = {
      materials: ['Lay out the threads', 'نخ‌ها را آماده کن', `${fmt(lang, plan.cols)} base${base ? ` · ${fmt(lang, base.practicalStartCm)} cm each` : ''} · ${fmt(lang, working.length)} working colour${working.length === 1 ? '' : 's'}`, `${fmt(lang, plan.cols)} نخ پایه${base ? ` · هر کدام ${fmt(lang, base.practicalStartCm)} cm` : ''} · ${fmt(lang, working.length)} رنگ گره‌زن`],
      measure: ['Measure each length', 'هر طول را اندازه بگیر', 'Match the measured practical cut lengths below — estimates until calibrated.', 'طول‌های برش عملی را اندازه بگیر — تا کالیبره نشده تخمینی‌اند.'],
      cut: ['Cut the threads cleanly', 'نخ‌ها را تمیز ببر', 'Cut the base strings and working colours to the measured lengths.', 'نخ‌های پایه و رنگ‌های گره‌زن را به طول‌های اندازه‌گیری‌شده ببر.'],
      arrange: ['Arrange base 1 on the physical left', 'نخ پایه ۱ را سمت چپ بچین', `Lay all ${fmt(lang, plan.cols)} base strings parallel; base 1 is on your physical left.`, `همه ${fmt(lang, plan.cols)} نخ پایه را موازی بچین؛ نخ ۱ سمت چپ توست.`],
      allowance: [`Leave allowance for ${closureLabel(closure, fa)}`, `جای بستن (${closureLabel(closure, fa)}) را باز بگذار`, `Keep the ends long for the closure — about ${fmt(lang, tie, 1)} cm of loose ties.`, `سر نخ‌ها را برای بستن بلند نگه دار — حدود ${fmt(lang, tie, 1)} سانتی‌متر دنباله.`],
      secure: ['Tape every base string to the board', 'همه نخ‌های پایه را به تخته بچسبان', `Press one tape strip across all ${fmt(lang, plan.cols)} base strings; keep working threads free.`, `یک نوار چسب را روی همه ${fmt(lang, plan.cols)} نخ پایه بچسبان؛ نخ‌های گره‌زن آزاد بمانند.`],
      introduce: [`Bring in working thread ${firstL}`, `نخ گره‌زن ${firstL} را بیاور`, 'Leave a 6 cm tail behind the work and place it beside base 1.', '۶ سانتی‌متر دنباله پشت کار بگذار و آن را کنار نخ پایه ۱ قرار بده.'],
      knot: [`First knot on base ${firstKnot?.col ?? 1}`, `اولین گره روی پایه ${firstKnot?.col ?? 1}`, `Watch the ${firstL} thread form the first half-hitch — then the coach continues.`, `تشکیل نیم‌گره اول با نخ ${firstL} را ببین — بعد مربی ادامه می‌دهد.`],
    };
    const c = copy[p.key];
    return { key: p.key, title: fa ? c[1] : c[0], titleAlt: fa ? c[0] : c[1], detail: fa ? c[3] : c[2] };
  }, [phase.key, t, lang, plan.cols, plan.knots, meas, closure, closureTieCm, fa]);

  const draw = useCallback((time: number) => {
    const canvas = canvasRef.current;
    if (!canvas || size.w < 2 || size.h < 2) return;
    const dpr = Math.min(2, Math.max(1, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1));
    const pw = Math.round(size.w * dpr), ph = Math.round(size.h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    paintCraftBackground(ctx, size.w, size.h, dpr);
    const scale = Math.min(size.w / 360, size.h / 200);
    ctx.save();
    ctx.translate((size.w - 360 * scale) / 2, (size.h - 200 * scale) / 2);
    ctx.scale(scale, scale);
    const { plan: pl, meas: ms, lang: lg, closure: cl, closureTieCm: tieProp } = propsRef.current;
    const isFa = lg === 'fa';
    const baseHex = pl.palette[pl.baseColor] ?? '#d9c2a1';
    const baseLine = ms?.threads.find((x) => x.role === 'base');
    const working = ms?.threads.filter((x) => x.role === 'leading') ?? [];
    const firstKnot = pl.knots[0];
    const firstHex = pl.palette[firstKnot?.color ?? 1] ?? '#b85436';
    const firstLetter = threadLetter(firstKnot?.color ?? 1);
    const shown = Math.min(pl.cols, 10);
    const spacing = shown <= 7 ? 27 : 22;
    const centerX = 180;
    const baseX = (i: number) => centerX + (i - (shown - 1) / 2) * spacing;
    const baseTop = 58, baseBottom = 162;
    const phase = phaseAt(time);
    const p = Math.max(0, Math.min(1, (time - phase.start) / Math.max(0.0001, phase.end - phase.start)));
    const pe = ease(p);
    const drawLabel = (x: number, y: number, text: string, opts: { align?: CanvasTextAlign; size?: number; bg?: string; color?: string; w?: number } = {}) => {
      ctx.save();
      ctx.font = `800 ${opts.size ?? 9.5}px system-ui, sans-serif`;
      const w = opts.w ?? Math.max(24, ctx.measureText(text).width + 12);
      const align = opts.align ?? 'left';
      const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
      ctx.fillStyle = opts.bg ?? 'rgba(255,249,238,.92)';
      roundRectPath(ctx, left, y - 7, w, 16, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,58,.34)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = opts.color ?? '#2b2119'; ctx.textBaseline = 'middle'; ctx.textAlign = align;
      ctx.fillText(text, align === 'center' ? x : align === 'right' ? x - 6 : x + 6, y + 1);
      ctx.restore();
    };
    const strand = (pts: [number, number][], color: string, width = 6.4, opts: any = {}) => strokePath(ctx, catmull(pts, 10), color, width, { shadow: true, halo: undefined, ...opts });
    const drawTag = (x: number, y: number, text: string, color: string, active = true, r = 8.5) => drawThreadTag(ctx, x, y, text, color, active, r);
    const drawVerticalBase = (i: number, k = 1, top = baseTop, bottom = baseBottom) => {
      const x = baseX(i);
      strand([[x, top], [x + Math.sin(i * 1.7) * 1.1, lerp(top, bottom, .45)], [x, bottom]], baseHex, 8.2, { shadow: true });
      if (k > 0.4) drawTag(x, bottom + 13, String(i + 1), baseHex, i === 0, 8.0);
    };

    // clipboard appears from arrange onward; during materials/measure/cut show
    // a calm linen cutting mat under the materials.
    const showBoard = phase.key === 'arrange' || phase.key === 'allowance' || phase.key === 'secure' || phase.key === 'introduce' || phase.key === 'knot';
    if (!showBoard) {
      ctx.save();
      ctx.shadowColor = 'rgba(44,27,11,.26)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
      roundRectPath(ctx, 16, 36, 328, 154, 16);
      const mg = ctx.createLinearGradient(16, 36, 344, 190);
      mg.addColorStop(0, '#ddd6c6'); mg.addColorStop(0.55, '#d0c8b5'); mg.addColorStop(1, '#bfb5a0');
      ctx.fillStyle = mg; ctx.fill();
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, 16, 36, 328, 154, 16); ctx.clip();
      ctx.strokeStyle = 'rgba(255,251,240,.26)'; ctx.lineWidth = 1;
      for (let xx = 24; xx < 340; xx += 12) { ctx.beginPath(); ctx.moveTo(xx, 36); ctx.lineTo(xx, 190); ctx.stroke(); }
      for (let yy = 44; yy < 190; yy += 12) { ctx.beginPath(); ctx.moveTo(16, yy); ctx.lineTo(344, yy); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(94,72,46,.20)'; ctx.lineWidth = 1.1; ctx.setLineDash([4, 4]);
      roundRectPath(ctx, 24, 44, 312, 138, 11); ctx.stroke();
      ctx.restore();
      roundRectPath(ctx, 16, 36, 328, 154, 16);
      ctx.strokeStyle = 'rgba(94,70,42,.32)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    if (showBoard) {
      drawClipboard(ctx, 22, 16, 316, 168);
      // base strings on board
      for (let i = 0; i < shown; i++) {
        if (phase.key === 'arrange') {
          const startTop: [number, number] = [50 + i * 7, 118 + (i % 3) * 3];
          const startBot: [number, number] = [118 + i * 6, 158 - (i % 4) * 4];
          const tx = baseX(i), ty = baseTop, by = baseBottom;
          const k = ease(Math.max(0, Math.min(1, (p - i * 0.025) / 0.8)));
          const pts: [number, number][] = [
            [lerp(startTop[0], tx, k), lerp(startTop[1], ty, k)],
            [lerp((startTop[0] + startBot[0]) / 2, tx + Math.sin(i * 1.7) * 1.1, k), lerp((startTop[1] + startBot[1]) / 2, (ty + by) / 2, k)],
            [lerp(startBot[0], tx, k), lerp(startBot[1], by, k)],
          ];
          strand(pts, baseHex, 8.2, { shadow: true });
          if (k > 0.65) drawTag(tx, by + 13, String(i + 1), baseHex, i === 0, 8.0 * Math.min(1, (k - .6) / .4));
        } else {
          drawVerticalBase(i);
        }
      }
      if (pl.cols > shown) drawLabel(328, 174, `+${fmt(lg, pl.cols - shown)}`, { align: 'right', size: 8.2 });
    }

    if (phase.key === 'materials') {
      // left: base-string bundle with actual colour & count/length
      const baseY = 86;
      for (let i = 0; i < Math.min(shown, 6); i++) {
        const k = ease(Math.max(0, Math.min(1, (p - i * 0.05) / 0.6)));
        const y = baseY + i * 7;
        strand([[44 + (1 - k) * -22, y + 8], [90, y + 3], [140, y + 2]], baseHex, 7.8, { alpha: 0.25 + 0.75 * k, shadow: true });
      }
      drawLabel(92, 138, `${fmt(lg, pl.cols)} × ${fmt(lg, baseLine?.practicalStartCm ?? 55)} cm`, { align: 'center', size: 9 });
      // right: working colour strands with actual lengths
      const w = working.slice(0, 4);
      for (let i = 0; i < w.length; i++) {
        const k = ease(Math.max(0, Math.min(1, (p - .12 - i * .08) / .55)));
        const hex = pl.palette[w[i].color] ?? '#b85436';
        const cy = 62 + i * 23;
        const pts: [number, number][] = [[252 - (1 - k) * 30, cy + 6], [278, cy - 5], [304, cy + 5], [286, cy + 11], [266, cy + 4]];
        strand(pts, hex, 8.0, { alpha: .15 + .85 * k, shadow: true });
        drawTag(314, cy + 2, threadLetter(w[i].color), hex, false, 7.2);
        drawLabel(236, cy + 18, `${w[i].pieces > 1 ? `${fmt(lg, w[i].pieces)}×` : ''}${fmt(lg, w[i].practicalStartCm)} cm`, { align: 'left', size: 7.8 });
      }
      if (!w.length) drawLabel(268, 96, fa ? 'نخ‌های گره‌زن را جدا کن' : 'working threads', { align: 'center', size: 8.6 });
    }

    if (phase.key === 'measure' || phase.key === 'cut') {
      // lengths laid out along a ruler; cut sweeps scissors across each end
      const lines = [
        ...(baseLine ? [{ color: baseHex, len: baseLine.practicalStartCm, label: `${fmt(lg, baseLine.count)} × ${fmt(lg, baseLine.practicalStartCm)} cm`, letter: '|' }] : []),
        ...working.slice(0, 4).map((th, i) => ({ color: pl.palette[th.color] ?? '#b85436', len: th.practicalStartCm, label: `${th.pieces > 1 ? `${fmt(lg, th.pieces)}×` : ''}${fmt(lg, th.practicalStartCm)} cm`, letter: threadLetter(th.color) })),
      ];
      const maxLen = Math.max(10, ...lines.map((l) => l.len));
      const x0 = 44;
      const maxPx = 226;
      if (phase.key === 'cut') {
        const cutProg = ease(p);
        const sx = 40 + cutProg * 264;
        drawScissors(ctx, sx, 151, -Math.PI / 2 + 0.2, 0.72, 0.75);
      }
      lines.forEach((ln, i) => {
        const y = 62 + i * 19;
        const endX = x0 + Math.max(40, (ln.len / maxLen) * maxPx);
        const uncut = phase.key === 'cut' && (40 + ease(p) * 264) < endX;
        strand([[x0, y], [x0 + (endX - x0) * 0.5, y - 2], [endX + (uncut ? 30 : 0), y]], ln.color, 6.4, { shadow: true });
        if (phase.key === 'cut' && !uncut) drawTag(endX + 9, y, ln.letter, ln.color, false, 6.8);
        else drawTag(endX + 11, y, ln.letter, ln.color, false, 6.8);
        drawLabel(Math.min(338, endX + 22), y + 5.5, ln.label, { align: 'right', size: 7.6 });
        if (phase.key === 'measure') {
          const mk = ease(Math.max(0, Math.min(1, (p - i * .08) / .55)));
          if (mk > 0.02) {
            ctx.save(); ctx.globalAlpha = .25 + .35 * mk;
            ctx.strokeStyle = '#a85424'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(x0, y - 8); ctx.lineTo(lerp(x0, endX, mk), y - 8); ctx.stroke();
            ctx.restore();
          }
        }
      });
      // ruler
      const rx = 42, ry = 158, rw = 232, rh = 22;
      ctx.save();
      roundRectPath(ctx, rx, ry, rw, rh, 4); ctx.fillStyle = '#f4e6c9'; ctx.fill();
      ctx.strokeStyle = 'rgba(112,82,52,.45)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(70,48,28,.68)';
      for (let i = 0; i <= 10; i++) { const xx = rx + (i / 10) * rw; ctx.fillRect(xx, ry + (i % 5 === 0 ? 2 : 8), 1, i % 5 === 0 ? 10 : 5); }
      ctx.fillStyle = 'rgba(70,48,28,.72)'; ctx.font = '700 7px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(fa ? 'خط‌کش' : 'ruler', rx + rw / 2, ry + 21);
      ctx.restore();
    }

    if (phase.key === 'arrange' && p > 0.3) {
      // working coils slide to the side of the board
      working.slice(0, 4).forEach((th, i) => {
        const hex = pl.palette[th.color] ?? '#b85436';
        const k = ease(Math.max(0, Math.min(1, (p - .25 - i * .04) / .5)));
        const x = lerp(150 + i * 14, i % 2 ? 326 : 34, k);
        const y = lerp(128, 86 + i * 22, k);
        strand([[x, y], [x + 5, y + 14], [x - 3, y + 27], [x + 4, y + 36]], hex, 7.8, { shadow: true, alpha: .35 + .65 * k });
      });
      if (shown > 1) drawLabel(baseX(0), baseBottom + 27, fa ? 'نخ ۱ = چپ' : 'base 1 = left', { align: 'center', size: 8 });
    }

    if (phase.key === 'allowance') {
      const tieCm = tieProp ?? (cl === 'loop' ? 7 : cl === 'sliding' ? 13 : 12);
      const tiePx = Math.max(12, Math.min(30, 10 + tieCm * 0.9));
      for (let i = 0; i < shown; i++) {
        const x = baseX(i);
        ctx.save(); ctx.globalAlpha = .30 + .22 * pe;
        roundRectPath(ctx, x - 6, baseBottom - tiePx, 12, tiePx, 5); ctx.fillStyle = '#f3cc7d'; ctx.fill();
        ctx.restore();
      }
      // small closure sketch at bottom ends
      const xc = centerX;
      if (cl === 'braids') {
        strand([[xc - 22, baseBottom + 8], [xc - 8, baseBottom + 13], [xc + 8, baseBottom + 9], [xc + 22, baseBottom + 14]], baseHex, 5.4, { shadow: true });
      } else if (cl === 'loop') {
        strand([[xc - 26, baseBottom + 10], [xc - 36, baseBottom + 2], [xc - 26, baseBottom - 5], [xc - 16, baseBottom + 4], [xc - 20, baseBottom + 12], [xc + 6, baseBottom + 10]], baseHex, 5.2, { shadow: true });
      } else {
        strand([[xc - 26, baseBottom + 8], [xc + 20, baseBottom + 12]], baseHex, 5.0, { shadow: true });
        [0, 1, 2].forEach((i) => { ctx.save(); roundRectPath(ctx, xc - 8, baseBottom + 3 + i * 4.2, 16, 3.6, 1.8); ctx.fillStyle = '#f3ead8'; ctx.fill(); ctx.strokeStyle = 'rgba(80,55,35,.5)'; ctx.stroke(); ctx.restore(); });
      }
      drawLabel(centerX, 190, `${closureLabel(cl, isFa)} · ≈${fmt(lg, tieCm, 1)} cm`, { align: 'center', size: 8 });
    }

    if (phase.key === 'secure') {
      const tapeX = baseX(0) - spacing * 0.7;
      const tapeW = (shown - 1) * spacing + spacing * 1.4;
      const targetY = baseTop - 15;
      const ty = lerp(-6, targetY, ease(p));
      const tapeH = 19;
      ctx.save();
      ctx.shadowColor = 'rgba(55,35,16,.28)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2.5;
      roundRectPath(ctx, baseX(0) - spacing * 0.7, ty, tapeW, tapeH, 5);
      ctx.fillStyle = 'rgba(246,226,180,.95)'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(baseX(0) - spacing * 0.7 + 2, ty + 1, tapeW - 4, tapeH - 2); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,.46)'; ctx.lineWidth = 1;
      for (let xx = baseX(0) - spacing * 0.7 - tapeH; xx < baseX(0) + tapeW; xx += 13) { ctx.beginPath(); ctx.moveTo(xx, ty + tapeH); ctx.lineTo(xx + tapeH * .7, ty); ctx.stroke(); }
      ctx.restore();
      working.slice(0, 4).forEach((th, i) => {
        const hex = pl.palette[th.color] ?? '#b85436'; const x = i % 2 ? 326 : 34; const y = 84 + i * 20;
        strand([[x, y], [x + 4, y + 12], [x - 3, y + 25], [x + 3, y + 34]], hex, 7.8, { shadow: true, alpha: .88 });
        drawTag(x, y - 10, threadLetter(th.color), hex, false, 7);
      });
      drawLabel(centerX, 190, fa ? 'نخ‌های پایه ثابت — نخ‌ها آزاد' : 'base strings secured · working threads free', { align: 'center', size: 8 });
    }

    if (phase.key === 'introduce' || phase.key === 'knot') {
      // tape fully on
      const tapeY = baseTop - 15, tapeH = 19;
      ctx.save();
      ctx.shadowColor = 'rgba(55,35,16,.28)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2.5;
      roundRectPath(ctx, baseX(0) - spacing * 0.7, tapeY, (shown - 1) * spacing + spacing * 1.4, tapeH, 5);
      ctx.fillStyle = 'rgba(246,226,180,.95)'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(baseX(0) - spacing * 0.7 + 2, tapeY + 1, (shown - 1) * spacing + spacing * 1.4 - 4, tapeH - 2); ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,.46)'; ctx.lineWidth = 1;
      for (let xx = baseX(0) - spacing * 0.7 - tapeH; xx < baseX(0) + spacing * 1.4 + 10; xx += 13) { ctx.beginPath(); ctx.moveTo(xx, tapeY + tapeH); ctx.lineTo(xx + tapeH * .7, tapeY); ctx.stroke(); }
      ctx.restore();
      working.slice(0, 4).forEach((th, i) => {
        const hex = pl.palette[th.color] ?? '#b85436'; const x = i % 2 ? 328 : 32; const y = 84 + i * 20;
        strand([[x, y], [x + 4, y + 13], [x - 3, y + 26], [x + 3, y + 36]], hex, 7.8, { shadow: true, alpha: .9 });
      });
      const col0 = Math.max(1, Math.min(shown, firstKnot?.col ?? 1));
      const bx = baseX(col0 - 1);
      const sides = firstKnot ? workingSides(firstKnot) : { before: 'left' as const, after: 'right' as const };
      const sign = sides.before === 'left' ? -1 : 1;
      const gapX = bx + sign * spacing * 0.5;
      const rowY = 86;
      // 6cm tail behind the base
      ctx.save(); ctx.globalAlpha = .65;
      strokePath(ctx, catmull([[gapX, rowY - 4], [gapX - sign * 2, rowY + 12], [gapX + 2, rowY + 26]], 8), firstHex, 7.8, { behind: true, shadow: false, halo: 'rgba(255,248,236,.7)' });
      ctx.restore();
      if (phase.key === 'introduce') {
        const k = ease(p);
        const supply: [number, number][] = [[gapX + sign * 46, 172], [gapX + sign * 38, 140], [gapX + sign * 20, 108], [gapX + sign * 4, rowY + 2], [gapX, rowY]];
        const sampled = catmull(supply, 10);
        const shownPts = sampled.slice(0, Math.max(2, Math.ceil(sampled.length * k)));
        strokePath(ctx, shownPts, firstHex, 8.8, { shadow: true, halo: relLuminance(firstHex) > 0.44 ? 'rgba(52,33,19,.62)' : 'rgba(255,248,236,.7)', dash: time * 20, highlight: relLuminance(firstHex) > 0.44 && Math.abs(relLuminance(firstHex) - relLuminance(baseHex)) < 0.25 });
        drawTag(gapX + sign * 12, rowY + 14, firstLetter, firstHex, true, 9.5);
        // highlight base 1
        ctx.save(); ctx.globalAlpha = .35 + .2 * Math.sin(p * Math.PI * 4); ctx.fillStyle = '#f1c86f';
        roundRectPath(ctx, bx - spacing * 0.4, baseTop + 6, spacing * 0.8, baseBottom - baseTop - 8, 10); ctx.fill(); ctx.restore();
        drawLabel(centerX, 190, fa ? `۶ cm دنباله پشت کار` : '6 cm tail behind work', { align: 'center', size: 8 });
      } else {
        // first half-hitch forming, sharing the coach geometry
        const dir = firstKnot?.type === 'B' || firstKnot?.type === 'BF' ? 'b' : 'f';
        const u = Math.min(24, spacing * 0.82);
        const reveal = ease(Math.min(1, p / 0.72));
        const tighten = p > 0.72 ? ease((p - 0.72) / 0.28) : 0;
        const cps = halfHitchWorldPoints(dir, bx, rowY, u, tighten);
        const per = 10;
        const full = catmull(cps.map((c) => [c.x, c.y] as [number, number]), per);
        const expanded: { p: [number, number]; back: boolean }[] = full.map((pt, i) => ({ p: pt, back: cps[Math.min(cps.length - 1, Math.max(1, Math.round(i / per)))].back }));
        const shownSlice = expanded.slice(0, Math.max(2, Math.floor(expanded.length * reveal)));
        const runs: { pts: [number, number][]; back: boolean }[] = [];
        let cur: [number, number][] = []; let curB: boolean | null = null;
        for (const s of shownSlice) {
          if (curB === null) { cur = [s.p]; curB = s.back; }
          else if (s.back === curB) cur.push(s.p);
          else { if (cur.length > 1) runs.push({ pts: cur, back: curB }); const lastPt = cur[cur.length - 1]; cur = [lastPt, s.p]; curB = s.back; }
        }
        if (cur.length > 1 && curB !== null) runs.push({ pts: cur, back: curB });
        for (const r of runs.filter((r) => r.back)) strokePath(ctx, r.pts, firstHex, 8.2, { behind: true, alpha: .8, shadow: false, halo: 'rgba(52,33,19,.62)' });
        // base occlusion patch
        strokePath(ctx, catmull([[bx, rowY - u * 1.15], [bx, rowY + u * 0.72]], 6), baseHex, 8.2, { shadow: false, halo: 'rgba(255,248,236,.70)' });
        for (const r of runs.filter((r) => !r.back)) strokePath(ctx, r.pts, firstHex, 8.9, { shadow: true, halo: relLuminance(firstHex) > 0.44 ? 'rgba(52,33,19,.60)' : 'rgba(255,248,236,.70)', dash: time * 30 });
        drawTag(gapX, rowY + 26, firstLetter, firstHex, true, 9);
        if (tighten > .8) drawWovenKnot(ctx, bx, rowY, firstHex, firstKnot?.dir === 'R' ? 'R' : 'L', { w: Math.min(36, spacing * 1.2), h: 29, alpha: Math.min(1, (tighten - .8) / .2), detailed: true, seed: 9, edgeLeft: col0 === 1, edgeRight: col0 === shown });
        drawLabel(centerX, 190, fa ? `آماده اولین گره` : 'ready for the first knot', { align: 'center', size: 8 });
      }
    }
    ctx.restore();
  }, [size.w, size.h]);

  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => { drawRef.current(tRef.current); }, [t, size.w, size.h, plan, meas, lang, closure, closureTieCm, stage]);

  useEffect(() => {
    if (!playing) { playingRef.current = false; return; }
    playingRef.current = true;
    let raf = 0; let last = 0;
    const tick = (ts: number) => {
      const dt = Math.min(0.06, last ? (ts - last) / 1000 : 0.016); last = ts;
      const target = targetRef.current;
      const next = Math.min(target, tRef.current + dt / 8.2); // ~8s full setup film
      tRef.current = next;
      setT(next);
      const ph = phaseAt(next);
      if (fullPlayRef.current && ph.stage !== stageRef.current) onStage?.(ph.stage);
      if (next < target - 0.0001) raf = requestAnimationFrame(tick);
      else { setPlaying(false); playingRef.current = false; fullPlayRef.current = false; }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, onStage]);

  const toggle = () => {
    if (playing) { setPlaying(false); fullPlayRef.current = false; return; }
    if (tRef.current >= 0.999) { tRef.current = 0; setT(0); }
    fullPlayRef.current = true;
    targetRef.current = 1;
    setPlaying(true);
  };
  const replay = () => {
    const start = STAGE_START[Math.max(0, Math.min(3, stage))] ?? 0;
    tRef.current = start; setT(start);
    fullPlayRef.current = false;
    targetRef.current = stageEnd(stage);
    setPlaying(true);
  };
  const scrub = (v: number) => { setPlaying(false); fullPlayRef.current = false; setT(v); const st = phaseAt(v).stage; if (st !== stage) onStage?.(st); };

  return (
    <div className={`prep-player ${compact ? 'compact' : ''}`} data-testid="prep-player" data-phase={caption.key}>
      <div ref={wrapRef} className="setup-diagram prep-canvas-wrap">
        <canvas ref={canvasRef} className="prep-canvas" data-testid="prep-canvas" role="img" aria-label={caption.title} />
      </div>
      <div className="prep-media-caption" data-testid="prep-caption">
        <b>{caption.title}</b>
        <span>{caption.detail}</span>
      </div>
      <div className="prep-media">
        <button type="button" className="prep-media-btn" data-testid="prep-play" aria-label={playing ? (fa ? 'توقف' : 'Pause setup') : (fa ? 'پخش آماده‌سازی' : 'Play setup')} aria-pressed={playing} onClick={toggle}>{playing ? '❚❚' : '▶'}</button>
        <input type="range" className="prep-scrub" data-testid="prep-scrub" min="0" max="1" step="0.002" value={t} aria-label={fa ? 'خط زمانی آماده‌سازی' : 'Setup timeline'} onChange={(e) => scrub(Number(e.target.value))} />
        <button type="button" className="prep-media-btn text" data-testid="prep-media-replay" onClick={replay}>{fa ? '↻ این مرحله' : '↻ Stage'}</button>
      </div>
    </div>
  );
}
