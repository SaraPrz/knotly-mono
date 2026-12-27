// Continuous project-specific finishing animation: last knot settles, edge
// knots secure, working tails are hidden at the back, the selected closure is
// made (braids / loop / sliding), only loose tails are trimmed and the finished
// bracelet is inspected. Shares the craft Canvas visuals of the workbench.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BraceletSpec } from '../core/bracelet-spec';
import type { Lang } from '../core/instructions';
import { threadLetter } from '../core/instruction-model';
import type { BraceletSettings, Closure, Plan, WeaveGrid } from '../core/types';
import { mixHex, relLuminance, shade } from '../core/color';
import { catmull, drawScissors, drawThreadTag, paintCraftBackground, roundRectPath, strokePath } from './sim/renderWorkbench';

export interface FinishingPlayerProps {
  plan: Plan;
  grid?: WeaveGrid;
  bracelet?: Pick<BraceletSettings, 'closure' | 'wristCm' | 'straightEdges' | 'carry' | 'colorSwitch'>;
  spec?: Pick<BraceletSpec, 'wovenLengthCm' | 'wearableCircumferenceCm' | 'closureGapCm' | 'closureTieCm' | 'totalFlatLengthCm' | 'achievableWidthCm' | 'estimated'>;
  lang: Lang;
  stage: number;
  onStage?: (stage: number) => void;
  compact?: boolean;
}

const PHASES = [
  { key: 'lastKnot', start: 0, end: 0.12 },
  { key: 'secureWork', start: 0.12, end: 0.26 },
  { key: 'tails', start: 0.26, end: 0.44 },
  { key: 'closure', start: 0.44, end: 0.72 },
  { key: 'trim', start: 0.72, end: 0.86 },
  { key: 'check', start: 0.86, end: 1 },
] as const;
const STAGE_START: number[] = PHASES.map((p) => p.start);
const ease = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2; };

function closureLabel(c: Closure, fa: boolean) {
  if (c === 'braids') return fa ? 'دو بند بافته' : 'two braided ends';
  if (c === 'loop') return fa ? 'حلقه و بند بافته' : 'loop + braid';
  return fa ? 'گره کشویی' : 'sliding knot';
}

export function FinishingPlayer({ plan, grid, bracelet, spec, lang, stage, onStage, compact }: FinishingPlayerProps) {
  const fa = lang === 'fa';
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [t, setT] = useState<number>(() => STAGE_START[Math.max(0, Math.min(5, stage))] ?? 0);
  const [playing, setPlaying] = useState(true);
  const tRef = useRef(t); tRef.current = t;
  const stageRef = useRef(stage); stageRef.current = stage;
  const playingRef = useRef(false);
  const fullPlayRef = useRef(false);
  const targetRef = useRef(1);
  const stageEnd = (s: number) => (s < PHASES.length - 1 ? PHASES[s + 1].start : 1) - 0.001;
  const propsRef = useRef({ plan, grid, bracelet, spec, lang, fa });
  propsRef.current = { plan, grid, bracelet, spec, lang, fa };
  const closure: Closure = bracelet?.closure ?? 'braids';

  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); const w = Math.max(1, Math.round(r.width)); const h = Math.max(1, Math.round(r.height)); setSize((prev) => prev.w === w && prev.h === h ? prev : { w, h }); };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (fullPlayRef.current) return;
    const start = STAGE_START[Math.max(0, Math.min(5, stage))] ?? 0;
    tRef.current = start; setT(start);
    targetRef.current = stageEnd(stage);
    setPlaying(true);
  }, [stage]);

  const phaseAt = (time: number) => PHASES.find((p, i) => time >= p.start && (time < p.end || i === PHASES.length - 1)) ?? PHASES[PHASES.length - 1];
  const phase = phaseAt(t);
  const caption = useMemo(() => {
    const ph = phaseAt(t);
    const c = closure;
    const map: Record<typeof ph.key, [string, string]> = {
      lastKnot: ['The last knot settles into the woven pattern', 'آخرین گره در بافت جا می‌نشیند'],
      secureWork: ['Snug the two edge knots — do not cut any thread yet', 'دو گره لبه را محکم کن — هنوز چیزی را قیچی نکن'],
      tails: ['Hide every working-colour tail under 3–4 knots at the back', 'همه دنباله‌های رنگ را زیر ۳ تا ۴ گره پشت کار پنهان کن'],
      closure: [`Make the ${closureLabel(c, fa)} closure from the base-string ends`, `بستن (${closureLabel(c, fa)}) را از سر نخ‌های پایه بساز`],
      trim: ['Trim only loose tails — never base strings or braids', 'فقط دنباله‌های آزاد را کوتاه کن — نه نخ پایه و نه بافت بند'],
      check: ['Inspect the finished wearable — pattern front, tidy back', 'دستبند تمام‌شده را ببین — نقش روی کار، پشت مرتب'],
    };
    return { key: ph.key, text: fa ? map[ph.key][1] : map[ph.key][0] };
  }, [t, fa, closure]);

  const draw = useCallback((time: number) => {
    const canvas = canvasRef.current; if (!canvas || size.w < 2 || size.h < 2) return;
    const dpr = Math.min(2, Math.max(1, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1));
    const pw = Math.round(size.w * dpr), ph = Math.round(size.h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    paintCraftBackground(ctx, size.w, size.h, dpr);
    const scale = Math.min(size.w / 360, size.h / 200);
    ctx.save();
    ctx.translate((size.w - 360 * scale) / 2, (size.h - 200 * scale) / 2);
    ctx.scale(scale, scale);
    const { plan: pl, grid: gr, spec: sp, lang: lg } = propsRef.current;
    const isFa = lg === 'fa';
    const cl: Closure = propsRef.current.bracelet?.closure ?? 'braids';
    const phNow = phaseAt(time);
    const p = Math.max(0, Math.min(1, (time - phNow.start) / Math.max(0.0001, phNow.end - phNow.start)));
    const pe = ease(p);
    const baseHex = pl.palette[pl.baseColor] ?? '#d8c09a';
    const baseDark = '#a88963';
    const workingColors = (pl.threads ?? []).filter((th) => th.tied > 0).map((th) => ({ color: th.color, hex: pl.palette[th.color] ?? '#b85436' })).slice(0, 5);
    const rows = Math.max(1, pl.rows), cols = Math.max(2, pl.cols);
    const bandX = 64, bandW = 232, bandY = 68;
    const cellH = Math.min(8.2, 68 / cols);
    const bandH = cellH * cols;
    const bandCY = bandY + bandH / 2;
    const backView = phNow.key === 'tails' || (phNow.key === 'trim' && p < 0.45);
    const strand = (pts: [number, number][], color: string, width = 5.4, opts: any = {}) => strokePath(ctx, catmull(pts, 10), color, width, { shadow: true, ...opts });
    const label = (x: number, y: number, text: string) => {
      ctx.save(); ctx.font = '800 8.5px system-ui, sans-serif'; const w = ctx.measureText(text).width + 14;
      ctx.fillStyle = 'rgba(255,249,238,.92)'; roundRectPath(ctx, x - w / 2, y - 8, w, 16, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,58,.34)'; ctx.lineWidth = .8; ctx.stroke();
      ctx.fillStyle = '#2b2119'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + .5); ctx.restore();
    };

    // Finished woven pattern, laid horizontally: rows along x, base strings across y.
    const cellW = bandW / rows;
    const drawBand = (back: boolean) => {
      ctx.save();
      // Soft contact shadow grounds the finished band on the board.
      if (!back) {
        ctx.save();
        ctx.shadowColor = 'rgba(44,25,10,.32)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 5;
        roundRectPath(ctx, bandX, bandY, bandW, bandH, 7); ctx.fillStyle = '#b89a74'; ctx.fill();
        ctx.restore();
      }
      ctx.save();
      roundRectPath(ctx, bandX, bandY, bandW, bandH, 7); ctx.clip();
      // Continuous woven substrate so cells never look like loose beads.
      const sg = ctx.createLinearGradient(0, bandY, 0, bandY + bandH);
      sg.addColorStop(0, back ? '#c4ad90' : '#c19f77');
      sg.addColorStop(0.5, back ? '#b9a184' : '#b2946f');
      sg.addColorStop(1, '#967a58');
      ctx.fillStyle = sg; ctx.fillRect(bandX, bandY, bandW, bandH);
      if (back) {
        // Reverse side: muted pattern with travelling floats visible across the back.
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const idx = pl.knots[r * cols + c]; if (!idx) continue;
          const color = pl.palette[idx.color] ?? '#b85436';
          const x = bandX + r * cellW, y = bandY + c * cellH;
          ctx.save();
          ctx.globalAlpha = .58;
          const cg = ctx.createLinearGradient(0, y, 0, y + cellH);
          cg.addColorStop(0, shade(color, 0.03)); cg.addColorStop(1, shade(mixHex(color, '#9b8162', 0.18), -0.12));
          ctx.fillStyle = cg;
          roundRectPath(ctx, x - 0.2, y - 0.2, cellW + 0.4, cellH + 0.4, 2.2); ctx.fill();
          ctx.restore();
        }
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const k = pl.knots[r * cols + c]; if (!k) continue;
          const x = bandX + (r + .5) * cellW, y = bandY + (c + .5) * cellH;
          k.carried.slice(0, 2).forEach((cc, ci) => {
            const hx = pl.palette[cc]; if (!hx) return;
            const yy = y + (ci - .5) * cellH * .28;
            strokePath(ctx, catmull([[x - cellW * .48, yy - 1], [x, yy + cellH * .18], [x + cellW * .48, yy]], 4), hx, 2.6, { shadow: false, halo: 'rgba(255,248,238,.4)', fibre: false, alpha: .62 });
          });
        }
        ctx.strokeStyle = 'rgba(52,34,18,.17)'; ctx.lineWidth = .8;
        for (let r = 0; r <= rows; r++) { ctx.beginPath(); ctx.moveTo(bandX + r * cellW, bandY); ctx.lineTo(bandX + r * cellW + 1.4, bandY + bandH); ctx.stroke(); }
      } else {
        // Front: dense interlocking knot cells with matte cotton shading.
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const idx = pl.knots[r * cols + c]; if (!idx) continue;
          const color = gr ? (gr.palette[gr.cells[r * gr.cols + c]] ?? pl.palette[idx.color]) : (pl.palette[idx.color] ?? '#b85436');
          const x = bandX + r * cellW, y = bandY + c * cellH;
          const light = relLuminance(color) > 0.5;
          const cg = ctx.createLinearGradient(0, y, 0, y + cellH);
          cg.addColorStop(0, shade(color, light ? .055 : .07));
          cg.addColorStop(.5, color);
          cg.addColorStop(1, shade(color, light ? -.09 : -.11));
          ctx.fillStyle = cg;
          roundRectPath(ctx, x - .35, y - .25, cellW + .7, cellH + .55, Math.min(3.1, cellH * .34)); ctx.fill();
          // soft woven fold + fibre flecks
          ctx.strokeStyle = light ? 'rgba(255,252,246,.24)' : 'rgba(255,250,242,.14)';
          ctx.lineWidth = Math.max(.65, cellH * .12);
          ctx.beginPath(); ctx.moveTo(x + 2, y + cellH * .34); ctx.lineTo(x + cellW - 2, y + cellH * .34); ctx.stroke();
          ctx.strokeStyle = light ? 'rgba(62,42,24,.12)' : 'rgba(20,12,7,.18)';
          ctx.lineWidth = .8;
          ctx.beginPath(); ctx.moveTo(x + 1, y + cellH - 1); ctx.lineTo(x + cellW - 1, y + cellH - 1); ctx.stroke();
          if (cellW > 14 && cellH > 5.5) {
            ctx.strokeStyle = light ? 'rgba(74,50,30,.10)' : 'rgba(255,250,242,.10)';
            ctx.lineWidth = .55;
            ctx.beginPath();
            ctx.moveTo(x + cellW * .28, y + 1); ctx.lineTo(x + cellW * .4, y + cellH - 1);
            ctx.moveTo(x + cellW * .7, y + 1); ctx.lineTo(x + cellW * .78, y + cellH - 1); ctx.stroke();
          }
        }
      }
      ctx.restore();
      // Edge binding along both woven selvedges.
      const sel = back ? shade(mixHex(baseHex, '#9b8162', .3), -.18) : shade(baseHex, -.1);
      for (const [ey, alpha] of [[bandY + 1.2, .95], [bandY + bandH - 1.2, .9]] as [number, number][]) {
        ctx.save();
        ctx.shadowColor = 'rgba(42,24,10,.28)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1.2;
        ctx.strokeStyle = sel; ctx.globalAlpha = alpha; ctx.lineWidth = Math.max(2.4, cellH * .38); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bandX + 2, ey); ctx.lineTo(bandX + bandW - 2, ey); ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(255,250,238,.26)'; ctx.lineWidth = Math.max(.6, cellH * .1);
        ctx.beginPath(); ctx.moveTo(bandX + 4, ey - cellH * .12); ctx.lineTo(bandX + bandW - 4, ey - cellH * .12); ctx.stroke();
        ctx.restore();
      }
      roundRectPath(ctx, bandX, bandY, bandW, bandH, 7);
      ctx.strokeStyle = 'rgba(64,40,20,.36)'; ctx.lineWidth = 1.15; ctx.stroke();
      const sheen = ctx.createLinearGradient(0, bandY, 0, bandY + bandH);
      sheen.addColorStop(0, 'rgba(255,250,238,.18)'); sheen.addColorStop(.4, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(46,26,11,.12)');
      roundRectPath(ctx, bandX, bandY, bandW, bandH, 7); ctx.fillStyle = sheen; ctx.fill();
      ctx.restore();
    };
    // base strings extending behind the band ends
    for (let c = 0; c < cols; c++) {
      const y = bandY + (c + .5) * cellH;
      strokePath(ctx, [[34, y], [bandX + 2, y]], baseHex, 4.2, { shadow: false, alpha: .8, halo: 'rgba(255,248,236,.75)' });
      strokePath(ctx, [[bandX + bandW - 2, y], [326, y]], baseHex, 4.2, { shadow: false, alpha: .8, halo: 'rgba(255,248,236,.75)' });
    }

    if (phNow.key === 'lastKnot') {
      drawBand(false);
      // final knot settles at the right end of the last row
      const last = pl.knots[pl.knots.length - 1];
      let lx = bandX + bandW - cellW * 0.5, ly = bandY + ((last?.col ?? cols) - .5) * cellH;
      const hex = pl.palette[last?.color ?? 0] ?? '#b85436';
      const k = pe;
      ctx.save(); ctx.shadowColor = 'rgba(50,28,12,.32)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 3;
      ctx.fillStyle = hex; ctx.beginPath(); ctx.ellipse(lx, ly, 4.2 + 3.2 * k, 3.2 + 2.6 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.strokeStyle = 'rgba(255,248,236,.75)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(lx, ly, 5.2, 4.2, 0, 0, Math.PI * 2); ctx.stroke();
      // working tail settles out of the last knot
      const wc = workingColors.find((w) => w.color === last?.color)?.hex ?? hex;
      strand([[bandX + bandW + 4, bandCY + 4], [bandX + bandW + 18, bandCY + 18 + 8 * k], [bandX + bandW + 34, bandCY + 32]], wc, 6.2, { shadow: true, dash: time * 24 });
      drawThreadTag(ctx, bandX + bandW + 38, bandCY + 34, threadLetter(last?.color ?? 0), wc, true, 8.6);
      label(180, 180, isFa ? 'بافت کامل شد — حالا تمام کردن' : 'woven pattern complete — now finish it');
    } else if (phNow.key === 'secureWork') {
      drawBand(false);
      // highlight the edge knots being snugged
      ctx.save(); ctx.globalAlpha = .5 + .3 * Math.sin(p * Math.PI * 3); ctx.strokeStyle = '#b77a20'; ctx.lineWidth = 2.4; ctx.setLineDash([4, 3]);
      roundRectPath(ctx, bandX - 3, bandY - 3, bandW + 6, bandH + 6, 10); ctx.stroke(); ctx.restore();
      const lastColor = pl.palette[pl.knots[pl.knots.length - 1]?.color ?? 0] ?? '#b85436';
      workingColors.forEach((w, i) => {
        const y = bandY + 6 + i * Math.min(8, (bandH - 12) / Math.max(1, workingColors.length));
        const k = ease(Math.max(0, Math.min(1, (p - i * 0.08) / 0.75)));
        strand([[bandX + bandW + 3, y], [bandX + bandW + 15, y - 4 - 5 * k], [bandX + bandW + 28, y + 8 + 10 * k]], w.hex, 5.2, { shadow: true, alpha: .55 + .45 * k });
      });
      void lastColor;
      label(180, 180, isFa ? 'گره‌های لبه را محکم کن — قیچی نکن' : 'snug edge knots — do not cut yet');
    } else if (phNow.key === 'tails') {
      // BACK of work: hide all working-colour tails under 3–4 knots
      drawBand(true);
      const count = Math.max(1, workingColors.length);
      workingColors.forEach((w, i) => {
        const y = bandY + 8 + i * Math.min(9, (bandH - 16) / Math.max(1, count));
        const k = ease(Math.max(0, Math.min(1, (p - i * 0.1) / 0.7)));
        const startX = bandX + bandW - 18 - i * 12;
        const endX = startX - 46;
        const pts: [number, number][] = [
          [bandX + bandW + 22 - i * 4, y + 16 - 8 * k],
          [startX, y + 2],
          [startX - 18 * k, y - 1.5],
          [endX, y + 0.5],
        ];
        strand(pts, w.hex, 4.8, { shadow: true, alpha: .9, dash: -time * 20 });
        drawThreadTag(ctx, bandX + bandW + 26 - i * 10, y + 19, threadLetter(w.color), w.hex, false, 7.4);
      });
      label(180, 180, isFa ? 'پشت کار — دنباله‌ها را زیر ۳ تا ۴ گره پنهان کن' : 'BACK — hide working tails under 3–4 knots');
    } else if (phNow.key === 'closure') {
      drawBand(false);
      const tieCm = sp?.closureTieCm ?? (cl === 'loop' ? 7 : cl === 'sliding' ? 13 : 12);
      const braidP = cl === 'sliding' ? Math.min(1, pe * 1.15) : pe;
      const drawBraid = (fromX: number, dir: -1 | 1, len: number, yBase: number, phaseOffset = 0) => {
        const L = Math.max(2, len);
        const x0 = fromX + dir * 7;
        // converge base ends into the braid root
        for (let c = 0; c < cols; c++) {
          const sy = bandY + (c + .5) * cellH;
          const gy = yBase + ((c % 3) - 1) * 2.4;
          strokePath(ctx, catmull([[fromX, sy], [fromX + dir * (L * .26), sy + (gy - sy) * .45], [x0 + dir * L * .34, gy]], 7), baseHex, 3.8, { shadow: false, alpha: .92, halo: 'rgba(255,248,236,.7)' });
        }
        // interlaced braid strokes
        const steps = Math.max(1, Math.round(L / 9));
        for (let s = 0; s < steps; s++) {
          const kk = Math.min(1, (braidP * steps) / (s + 1));
          if (kk <= 0) break;
          const xx = x0 + dir * (s * 9) * Math.min(1, braidP);
          const yy1 = yBase + Math.sin((s + phaseOffset) * 1.7) * 3.2;
          const yy2 = yBase + Math.sin((s + phaseOffset) * 1.7 + Math.PI) * 3.2;
          ctx.save(); ctx.globalAlpha = kk;
          strand([[xx, yy1], [xx + dir * 9, yy2], [xx + dir * 18, yy1]], baseHex, 5.4, { shadow: true });
          strand([[xx, yy2], [xx + dir * 9, yy1], [xx + dir * 18, yy2]], baseDark, 4.6, { shadow: true, halo: 'rgba(255,248,236,.7)' });
          ctx.restore();
        }
        const actualLen = L * braidP;
        if (braidP > 0.78) {
          const tx = x0 + dir * actualLen;
          // overhand knot + loose tail (~3 cm)
          ctx.save(); ctx.globalAlpha = Math.min(1, (braidP - .78) / .22);
          ctx.fillStyle = baseHex; ctx.strokeStyle = baseDark; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.ellipse(tx + dir * 3, yBase, 5.5, 4.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          const extra = phNow.key === 'closure' ? 1 : 1; // tail stays tidy
          strand([[tx + dir * 7, yBase], [tx + dir * (12 + 5 * extra), yBase + 1], [tx + dir * (16 + 4 * extra), yBase + 4]], baseHex, 4.4, { shadow: true });
          ctx.restore();
        }
      };
      if (cl === 'braids') {
        drawBraid(bandX - 2, -1, 34, bandCY, 0);
        drawBraid(bandX + bandW + 2, 1, 34, bandCY, 0.8);
      } else if (cl === 'loop') {
        drawBraid(bandX + bandW + 2, 1, 34, bandCY, 0.4);
        // loop on the left
        const k = ease(Math.max(0, Math.min(1, (p - 0.08) / 0.8)));
        const lx = bandX - 32, ly = bandCY, rx = 24 * (0.3 + 0.7 * k), ry = 15 * (0.3 + 0.7 * k);
        for (let c = 0; c < cols; c++) {
          const sy = bandY + (c + .5) * cellH;
          const gy = bandCY + ((c % 3) - 1) * 2.2;
          strokePath(ctx, catmull([[bandX, sy], [bandX - 12, sy + (gy - sy) * .4], [lx + rx * .6, gy]], 7), baseHex, 3.8, { shadow: false, alpha: .92, halo: 'rgba(255,248,236,.7)' });
        }
        ctx.save(); ctx.globalAlpha = .25 + .75 * k;
        ctx.beginPath(); ctx.ellipse(lx, ly, rx, ry, -0.12, 0, Math.PI * 2); ctx.lineWidth = 10.2; ctx.strokeStyle = 'rgba(52,33,19,.6)'; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(lx, ly, rx, ry, -0.12, 0, Math.PI * 2); ctx.lineWidth = 7.2; ctx.strokeStyle = baseHex; ctx.stroke();
        ctx.restore();
        ctx.fillStyle = baseHex; ctx.strokeStyle = baseDark; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(lx + rx * .82, ly, 5.2, 4.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        // sliding knot: two braids meet a square-knot barrel
        const k = ease(Math.max(0, Math.min(1, (p - 0.25) / 0.75)));
        drawBraid(bandX - 2, -1, 24, bandCY, 0.2);
        drawBraid(bandX + bandW + 2, 1, 24, bandCY, 0.7);
        // bring the two braided ties together and wrap the sliding barrel
        const bx = 180, by = bandCY;
        ctx.save(); ctx.globalAlpha = .35 + .65 * k;
        strand([[bandX - 38, bandCY], [bx - 26, by + 12], [bx - 8, by + 2]], baseHex, 6.4, { shadow: true });
        strand([[bandX + bandW + 38, bandCY], [bx + 26, by + 12], [bx + 8, by + 2]], baseHex, 6.4, { shadow: true });
        const wrapCount = 4, shownWraps = Math.max(0, Math.min(wrapCount, Math.floor(k * wrapCount + .25)));
        for (let i = 0; i < shownWraps; i++) {
          ctx.fillStyle = i % 2 ? baseHex : baseDark;
          roundRectPath(ctx, bx - 14, by - 9 + i * 4.6, 28, 4, 2); ctx.fill();
        }
        // two loose ends of the separate sliding thread
        strand([[bx - 14, by - 7], [bx - 30, by - 13], [bx - 42, by - 5]], '#d7a65c', 4.4, { shadow: true });
        strand([[bx + 14, by + 9], [bx + 30, by + 14], [bx + 42, by + 7]], '#d7a65c', 4.4, { shadow: true });
        ctx.restore();
      }
      label(180, 180, `${closureLabel(cl, isFa)} · ties ≈ ${new Intl.NumberFormat(isFa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 }).format(tieCm)} cm`);
    } else if (phNow.key === 'trim') {
      if (p < 0.45) {
        drawBand(true);
        // small back-side check: hidden working tails trimmed to ~4 cm
        const k = ease(p / 0.45);
        workingColors.slice(0, 3).forEach((w, i) => {
          const y = bandY + 10 + i * 12;
          const x = bandX + bandW - 8;
          const len = 18 * (1 - .55 * k);
          strand([[x, y], [x - len, y - 2]], w.hex, 4.8, { shadow: true });
        });
        drawScissors(ctx, bandX + bandW - 34, bandY + 22, Math.PI, 0.55, 0.5 + 0.2 * Math.sin(p * 14));
        label(180, 180, isFa ? 'پشت کار — دنباله‌های پنهان ≈ ۴ cm' : 'BACK — hidden working tails ≈ 4 cm');
      } else {
        drawBand(false);
        // front closure tails already made; trim only loose closure tails
        const k = ease((p - 0.45) / 0.55);
        if (cl === 'braids') {
          strand([[bandX - 30, bandCY - 2], [bandX - 44 + 6 * k, bandCY], [bandX - 50 + 10 * k, bandCY + 4]], baseHex, 5.2, { shadow: true });
          strand([[bandX + bandW + 30, bandCY - 2], [bandX + bandW + 44 - 6 * k, bandCY], [bandX + bandW + 50 - 10 * k, bandCY + 4]], baseHex, 5.2, { shadow: true });
          drawScissors(ctx, bandX + bandW + 46 - 10 * k, bandCY + 6, Math.PI * .8, 0.58, .4);
        } else if (cl === 'loop') {
          strand([[bandX + bandW + 30, bandCY - 2], [bandX + bandW + 44 - 6 * k, bandCY], [bandX + bandW + 50 - 10 * k, bandCY + 4]], baseHex, 5.2, { shadow: true });
          drawScissors(ctx, bandX + bandW + 46 - 10 * k, bandCY + 6, Math.PI * .8, 0.58, .4);
        } else {
          strand([[180 - 14, bandCY - 10], [180 - 28 - 6 * k, bandCY - 16], [180 - 42 + 8 * k, bandCY - 8]], '#d7a65c', 4.6, { shadow: true });
          strand([[180 + 14, bandCY + 10], [180 + 28 + 6 * k, bandCY + 16], [180 + 42 - 8 * k, bandCY + 8]], '#d7a65c', 4.6, { shadow: true });
          drawScissors(ctx, 180 + 40 - 8 * k, bandCY + 10, Math.PI * .85, 0.58, .4);
        }
        label(180, 180, isFa ? 'فقط دنباله‌های آزاد را کوتاه کن' : 'trim ONLY loose tails');
      }
    } else {
      drawBand(false);
      // final closure, fully made
      if (cl === 'braids') {
        strand([[bandX - 2, bandCY], [bandX - 24, bandCY - 2], [bandX - 48, bandCY + 1]], baseHex, 8.2, { shadow: true });
        strand([[bandX - 2, bandCY], [bandX - 24, bandCY + 2], [bandX - 48, bandCY - 1]], baseDark, 6.4, { shadow: true });
        strand([[bandX + bandW + 2, bandCY], [bandX + bandW + 24, bandCY - 2], [bandX + bandW + 48, bandCY + 1]], baseHex, 8.2, { shadow: true });
        strand([[bandX + bandW + 2, bandCY], [bandX + bandW + 24, bandCY + 2], [bandX + bandW + 48, bandCY - 1]], baseDark, 6.4, { shadow: true });
        ctx.fillStyle = baseHex; ctx.strokeStyle = baseDark; ctx.lineWidth = 1.2;
        for (const x of [bandX - 52, bandX + bandW + 52]) { ctx.beginPath(); ctx.ellipse(x, bandCY, 5.4, 4.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      } else if (cl === 'loop') {
        const lx = bandX - 30, ly = bandCY;
        ctx.beginPath(); ctx.ellipse(lx, ly, 22, 14, -.12, 0, Math.PI * 2); ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(52,33,19,.6)'; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(lx, ly, 22, 14, -.12, 0, Math.PI * 2); ctx.lineWidth = 7; ctx.strokeStyle = baseHex; ctx.stroke();
        strand([[bandX + bandW + 2, bandCY], [bandX + bandW + 24, bandCY - 2], [bandX + bandW + 48, bandCY + 1]], baseHex, 8.2, { shadow: true });
        strand([[bandX + bandW + 2, bandCY], [bandX + bandW + 24, bandCY + 2], [bandX + bandW + 48, bandCY - 1]], baseDark, 6.4, { shadow: true });
      } else {
        const bx = 180, by = bandCY;
        strand([[bandX - 2, bandCY], [bx - 20, by + 10], [bx - 14, by + 2]], baseHex, 6.4, { shadow: true });
        strand([[bandX + bandW + 2, bandCY], [bx + 20, by + 10], [bx + 14, by + 2]], baseHex, 6.4, { shadow: true });
        for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? baseHex : baseDark; roundRectPath(ctx, bx - 14, by - 5 + i * 4.6, 28, 4, 2); ctx.fill(); }
      }
      // finished highlight sweep
      ctx.save(); ctx.globalAlpha = .25 + .15 * Math.sin(time * Math.PI * 6); ctx.strokeStyle = '#3f7654'; ctx.lineWidth = 2.2;
      roundRectPath(ctx, bandX - 54, bandY - 12, bandW + 108, bandH + 24, 14); ctx.stroke(); ctx.restore();
      label(180, 180, isFa ? 'تمام شد — دستبند آماده پوشیدن' : 'finished wearable — ready to wear');
    }
    ctx.restore();
  }, [size.w, size.h]);

  const drawRef = useRef(draw); drawRef.current = draw;
  useEffect(() => { drawRef.current(tRef.current); }, [t, size.w, size.h, plan, grid, bracelet, spec, lang, stage]);
  useEffect(() => {
    if (!playing) { playingRef.current = false; return; }
    playingRef.current = true;
    let raf = 0, last = 0;
    const tick = (ts: number) => {
      const dt = Math.min(.06, last ? (ts - last) / 1000 : .016); last = ts;
      const target = targetRef.current;
      const next = Math.min(target, tRef.current + dt / 8.5);
      tRef.current = next; setT(next);
      const ph = phaseAt(next);
      const idx = PHASES.findIndex((x) => x.key === ph.key);
      if (fullPlayRef.current && idx !== stageRef.current) onStage?.(idx);
      if (next < target - .0001) raf = requestAnimationFrame(tick);
      else { setPlaying(false); playingRef.current = false; fullPlayRef.current = false; }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, onStage]);

  const toggle = () => { if (playing) { setPlaying(false); fullPlayRef.current = false; return; } if (tRef.current >= .999) { setT(0); tRef.current = 0; } fullPlayRef.current = true; targetRef.current = 1; setPlaying(true); };
  const replay = () => { const s = STAGE_START[Math.max(0, Math.min(5, stage))] ?? 0; setT(s); tRef.current = s; fullPlayRef.current = false; targetRef.current = stageEnd(stage); setPlaying(true); };
  const scrub = (v: number) => { setPlaying(false); fullPlayRef.current = false; setT(v); const idx = PHASES.findIndex((x) => x.key === phaseAt(v).key); if (idx !== stage) onStage?.(idx); };
  return (
    <div className={`finishing-player ${compact ? 'compact' : ''}`} data-testid="finishing-player" data-phase={caption.key} data-closure={closure}>
      <div ref={wrapRef} className="finish-canvas-wrap">
        <canvas ref={canvasRef} className="finish-canvas" data-testid="finish-canvas" role="img" aria-label={caption.text} />
      </div>
      <div className="prep-media-caption"><b>{caption.text}</b></div>
      <div className="prep-media">
        <button type="button" className="prep-media-btn" data-testid="finish-play" aria-pressed={playing} aria-label={playing ? (fa ? 'توقف' : 'Pause finishing') : (fa ? 'پخش مراحل تمام کردن' : 'Play finishing')} onClick={toggle}>{playing ? '❚❚' : '▶'}</button>
        <input type="range" className="prep-scrub" data-testid="finish-scrub" min="0" max="1" step="0.002" value={t} aria-label={fa ? 'خط زمانی تمام کردن' : 'Finishing timeline'} onChange={(e) => scrub(Number(e.target.value))} />
        <button type="button" className="prep-media-btn text" data-testid="finish-media-replay" onClick={replay}>{fa ? '↻ این مرحله' : '↻ Stage'}</button>
      </div>
    </div>
  );
}
