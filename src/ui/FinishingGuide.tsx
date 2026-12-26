// Project-specific finishing guide. Each closure type has its own real steps,
// and the woven pattern is kept visually distinct from the finished wearable.
import React, { useMemo, useState } from 'react';
import type { BraceletSpec } from '../core/bracelet-spec';
import { finishStepKeys, threadLetter, type FinishStepKey } from '../core/instruction-model';
import type { BraceletSettings, Closure, Plan, WeaveGrid } from '../core/types';
import { DIAGRAM, KnotBead, threadPaint } from './Instructional';

export function closureName(c: Closure, fa: boolean): string {
  if (c === 'braids') return fa ? 'دو بند بافته' : 'two braided ties';
  if (c === 'loop') return fa ? 'حلقه و بند بافته' : 'loop + braided tie';
  return fa ? 'گره کشویی' : 'sliding knot';
}

export function FinishingGuide({ plan, grid, bracelet, spec, lang, compact = false }: {
  plan: Plan;
  grid?: WeaveGrid;
  bracelet?: Pick<BraceletSettings, 'closure' | 'wristCm' | 'straightEdges' | 'carry' | 'colorSwitch'>;
  spec?: Pick<BraceletSpec, 'wovenLengthCm' | 'wearableCircumferenceCm' | 'closureGapCm' | 'closureTieCm' | 'totalFlatLengthCm' | 'achievableWidthCm' | 'estimated'>;
  lang: 'en' | 'fa';
  compact?: boolean;
}) {
  const fa = lang === 'fa';
  const closure: Closure = bracelet?.closure ?? 'braids';
  const steps = finishStepKeys(closure);
  const [step, setStep] = useState(0);
  const [replay, setReplay] = useState(0);
  const n = (v: number, d = 0) => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
  const key = steps[step];
  const working = (plan.threads ?? []).filter((t) => t.tied > 0);
  const baseColor = plan.palette[plan.baseColor] ?? plan.palette[0] ?? '#e8d3b0';
  const widthCm = spec?.achievableWidthCm ?? plan.cols * 0.3;
  const wovenCm = spec?.wovenLengthCm ?? plan.rows * 0.4;
  const wearableCm = spec?.wearableCircumferenceCm ?? (bracelet?.wristCm ?? 16) + 1;
  const tieCm = spec?.closureTieCm ?? (closure === 'loop' ? 7 : closure === 'sliding' ? 13 : 12);
  const flatCm = spec?.totalFlatLengthCm ?? wovenCm + Math.max(0, wearableCm - wovenCm) + tieCm;
  const isLast = step === steps.length - 1;

  const copy: Record<FinishStepKey, { kicker: string; title: string; action: string; expected: string }> = {
    lastKnot: {
      kicker: fa ? 'گام ۱ · آخرین گره' : 'STEP 1 · LAST KNOT',
      title: fa ? 'آخرین گره رج آخر را کامل کن' : 'Complete the last knot of the last row',
      action: fa
        ? `آخرین گره را مثل بقیه با نخ ${threadLetter(plan.knots[plan.knots.length - 1]?.color ?? 0)} بزن و آرام بکش تا با رج هم‌تراز شود.`
        : `Tie the final knot with thread ${threadLetter(plan.knots[plan.knots.length - 1]?.color ?? 0)} like the others and pull it gently until it lines up with the row.`,
      expected: fa
        ? `نقش کامل بافته شده است، اما هنوز «دستبند تمام‌شده» نیست: دنباله‌ها بازند و بستن لازم دارد.`
        : `The woven pattern is complete, but this is not yet the finished wearable: the tails are loose and it still needs its closure.`,
    },
    secureWork: {
      kicker: fa ? 'گام ۲ · محکم کردن آخرین گره‌ها' : 'STEP 2 · SECURE THE LAST KNOTS',
      title: fa ? 'گره‌های لبه را محکم کن، ولی هیچ نخی را قیچی نکن' : 'Snug the edge knots — do not cut any thread yet',
      action: fa
        ? `گره‌های آخر دو لبه (روی پایه‌های ۱ و ${n(plan.cols)}) را با انگشت نگه دار و نخ‌های پایه را یک‌دست صاف بکش. نخ‌های کار را از پشت کار بیرون بکش.`
        : `Hold the final edge knots on base strings 1 and ${n(plan.cols)} and straighten the base strings together. Bring the working tails out to the back.`,
      expected: fa
        ? `لبه‌ها صاف می‌مانند و آخرین گره‌ها باز نمی‌شوند. نخ‌های پایه سالم و بلند پشت کارند.`
        : `The edges stay straight and the last knots do not loosen. All base strings are still long and intact at the back.`,
    },
    tails: {
      kicker: fa ? 'گام ۳ · دنباله‌های رنگ' : 'STEP 3 · WORKING TAILS',
      title: fa ? `${n(working.length)} دنباله رنگ گره‌زن را پشت کار پنهان کن` : `Hide the ${n(working.length)} working-colour tail${working.length === 1 ? '' : 's'} at the back`,
      action: fa
        ? `هر دنباله رنگ (${working.map((t) => threadLetter(t.color)).join('، ')}) را با نوک انگشت یا سوزن کند از زیر ۳ تا ۴ گره پشت کار رد کن و بگذار خشک شود.`
        : `Thread each colour tail (${working.map((t) => threadLetter(t.color)).join(', ')}) under 3–4 knots at the back with your fingers or a blunt needle, then let it settle.`,
      expected: fa
        ? 'پشت کار دنباله‌ها خوابیده‌اند و روی کار هیچ نخ اضافه‌ای دیده نمی‌شود. هنوز چیزی قیچی نکرده‌ای.'
        : `The tails lie flat at the back and no extra thread shows on the front. Nothing has been cut yet.`,
    },
    closure: {
      kicker: fa ? `گام ۴ · بستن (${closureName(closure, fa)})` : `STEP 4 · CLOSURE (${closureName(closure, fa)})`,
      title: closure === 'braids'
        ? (fa ? 'دو سر نخ‌های پایه را بباف' : 'Braid both ends of the base strings')
        : closure === 'loop'
          ? (fa ? 'یک سر را بباف و سر دیگر را حلقه کن' : 'Braid one end and make a loop at the other')
          : (fa ? 'دو بند را بباف و با نخ جدا گره کشویی بزن' : 'Braid both ties and add the sliding square-knot closure'),
      action: closure === 'braids'
        ? (fa
            ? `سر نخ‌های پایه در هر طرف را به دو دسته تقسیم کن و هر دسته را حدود ${n(3)} سانتی‌متر بباف. انتهای هر بند را یک گره ساده بزن و حدود ${n(3)} سانتی‌متر دنباله بگذار.`
            : `Split the base-string ends at each side into two equal groups and braid each group about ${n(3)} cm. Tie a simple overhand knot at the end of each braid, leaving about ${n(3)} cm of tail.`)
        : closure === 'loop'
          ? (fa
              ? `سر سمت راست را حدود ${n(3)} سانتی‌متر بباف و گره ساده بزن. سر سمت چپ را به شکل حلقه تا کن و با گره ساده محکم کن؛ اندازه دور مچت را امتحان کن.`
              : `Braid the right-hand ends about ${n(3)} cm and tie an overhand knot. Fold the left-hand ends into a loop and secure it with an overhand knot; test it around your wrist.`)
          : (fa
              ? `هر سر را حدود ${n(2.5)} سانتی‌متر بباف. نخ جداگانه (حدود ${n(35)} سانتی‌متر) را دور هر دو بند بگیر و دو گره مربعی پشت‌سرهم بزن تا گره کشویی روی بندها بلغزد.`
              : `Braid each end about ${n(2.5)} cm. Take the separate ${n(35)} cm thread around both ties and tie two square knots in a row so the sliding knot moves along them.`),
      expected: closure === 'braids'
        ? (fa ? `دو بند بافته قرینه‌اند و با گره ساده محکم شده‌اند؛ طول کل خوابیده حدود ${n(flatCm, 1)} سانتی‌متر است.` : `Two matching braids are tied off with overhand knots; the total laid-flat length is about ${n(flatCm, 1)} cm.`)
        : closure === 'loop'
          ? (fa ? `حلقه و بند بافته جفت می‌شوند و دور مچ ${n(wearableCm, 1)} سانتی‌متری را می‌گیرند.` : `The loop and braid meet around your ${n(wearableCm, 1)} cm wrist circumference.`)
          : (fa ? `گره کشویی روی دو بند حرکت می‌کند و باز و بسته می‌شود.` : `The sliding knot moves along both ties to open and close the bracelet.`),
    },
    trim: {
      kicker: fa ? 'گام ۵ · کوتاه کردن ایمن' : 'STEP 5 · TRIM SAFELY',
      title: fa ? 'دنباله‌های اضافه را با احتیاط کوتاه کن' : 'Trim the loose tails carefully',
      action: fa
        ? `دنباله دنباله‌های پنهان‌شده پشت کار را با ${n(4)} سانتی‌متر فاصله کوتاه کن. دنباله‌های بند را حدود ${n(1.5)} سانتی‌متر نگه دار. هرگز نخ پایه یا بافت بندها را قطع نکن.`
        : `Trim the hidden working tails at the back to ${n(4)} cm. Keep about ${n(1.5)} cm of loose tail beyond the braid knots. Never cut a base string or the braided section.`,
      expected: fa
        ? 'قیچی فقط دنباله‌های آزاد را کوتاه کرده؛ هیچ گره بافته‌ای باز نشده و نخ پایه سالم است.'
        : `The scissors only shortened loose tails; no woven knot opened and no base string was cut.`,
    },
    check: {
      kicker: fa ? 'گام ۶ · بررسی دستبند تمام‌شده' : 'STEP 6 · CHECK THE FINISHED BRACELET',
      title: fa ? 'بافت را با دستبند تمام‌شده مقایسه کن' : 'Compare the woven pattern with the finished wearable',
      action: fa
        ? `دستبند را دور مچ ${n(wearableCm, 1)} سانتی‌متری امتحان کن. لبه‌ها را صاف کن و آرام گره‌ها و بند را بکش.`
        : `Try the bracelet around your ${n(wearableCm, 1)} cm wrist. Smooth the edges and gently tug every closure knot.`,
      expected: fa
        ? `طول بافت‌شده ${n(wovenCm, 1)} سانتی‌متر و عرض ${n(widthCm, 1)} سانتی‌متر است؛ با بستن ${closureName(closure, fa)}، دستبند تمام‌شده دور مچ می‌نشیند و گره‌ها محکم‌اند.${spec?.estimated ? ' اندازه‌ها تخمینی‌اند و با نمونه کالیبره نشده‌اند.' : ''}`
        : `Woven length ${n(wovenCm, 1)} cm and width ${n(widthCm, 1)} cm; with the ${closureName(closure, fa)} the finished wearable fits your wrist and all knots hold firm.${spec?.estimated ? ' Measurements are estimates until calibrated with a sample.' : ''}`,
    },
  };
  const c = copy[key];
  const prev = () => setStep((s) => Math.max(0, s - 1));
  const next = () => setStep((s) => Math.min(steps.length - 1, s + 1));

  return (
    <section className={`finishing-guide${compact ? ' compact' : ''}`} data-testid="finishing-guide" data-closure={closure} data-step={key} data-replay={replay}>
      <div className="finish-head">
        <div>
          <span className="studio-eyebrow">{c.kicker}</span>
          <h3>{c.title}</h3>
        </div>
        <span className="finish-closure-badge">{fa ? 'بستن: ' : 'Closure: '}{closureName(closure, fa)}</span>
      </div>
      <div className="finish-visual" data-testid="finish-visual">
        <ClosureVisual plan={plan} grid={grid} closure={closure} step={key} lang={lang} widthCm={widthCm} wovenCm={wovenCm} wearableCm={wearableCm} tieCm={tieCm} working={working.map((t) => ({ color: t.color, hex: plan.palette[t.color] }))} baseColor={baseColor} />
      </div>
      <div className="finish-action" data-testid="finish-action">
        <span>{fa ? 'انجام بده' : 'DO THIS'}</span>
        <p>{c.action}</p>
      </div>
      <div className="finish-expected" data-testid="finish-expected">
        <b>{fa ? 'نتیجه‌ای که باید ببینی' : 'WHAT YOU SHOULD SEE'}</b>
        <p>{c.expected}</p>
      </div>
      <div className="finish-distinction">
        <span><i className="band" />{fa ? `بافت: ${n(wovenCm, 1)} × ${n(widthCm, 1)} سانتی‌متر` : `Woven pattern: ${n(wovenCm, 1)} × ${n(widthCm, 1)} cm`}</span>
        <span><i className="wearable" />{fa ? `تمام‌شده با بستن: دور مچ ${n(wearableCm, 1)} سانتی‌متر` : `Finished wearable: ${n(wearableCm, 1)} cm around the wrist`}</span>
      </div>
      <div className="finish-nav">
        <button type="button" className="btn btn-sm btn-ghost" onClick={prev} disabled={step === 0} data-testid="finish-prev">{fa ? 'قبلی' : 'Back'}</button>
        <div className="finish-dots" role="tablist" aria-label={fa ? 'گام‌های تمام کردن' : 'Finishing steps'}>
          {steps.map((s, i) => (
            <button key={s} type="button" role="tab" aria-selected={i === step} className={'finish-dot' + (i === step ? ' on' : i < step ? ' done' : '')}
              data-testid={`finish-step-${i}`} onClick={() => setStep(i)} aria-label={fa ? `گام ${i + 1}` : `Step ${i + 1}`}>{i < step ? '✓' : n(i + 1)}</button>
          ))}
        </div>
        {!isLast
          ? <button type="button" className="btn btn-sm btn-primary" onClick={next} data-testid="finish-next">{fa ? 'گام بعد' : 'Next step'}</button>
          : <button type="button" className="btn btn-sm btn-soft" onClick={() => { setStep(0); setReplay((r) => r + 1); }} data-testid="finish-replay">{fa ? '↻ از اول' : '↻ Replay'}</button>}
      </div>
    </section>
  );
}

function ClosureVisual({ plan, grid, closure, step, lang, widthCm, wovenCm, wearableCm, tieCm, working, baseColor }: {
  plan: Plan; grid?: WeaveGrid; closure: Closure; step: FinishStepKey; lang: 'en' | 'fa';
  widthCm: number; wovenCm: number; wearableCm: number; tieCm: number; working: { color: number; hex: string }[]; baseColor: string;
}) {
  const fa = lang === 'fa';
  const bp = threadPaint(baseColor);
  const W = 360, H = 212;
  const bandX = 76, bandW = 208, bandY = 68, bandH = 68;
  const rowsShown = Math.max(1, Math.min(plan.rows, 18));
  const colsShown = Math.max(1, plan.cols);
  const cellW = bandW / rowsShown;
  const cellH = bandH / colsShown;
  const cells: React.ReactNode[] = [];
  if (grid) {
    for (let rr = 0; rr < rowsShown; rr++) {
      const row = Math.round((rr / Math.max(1, rowsShown - 1)) * (grid.rows - 1));
      for (let cc = 0; cc < colsShown; cc++) {
        const idx = grid.cells[row * grid.cols + cc] ?? 0;
        const hex = grid.palette[idx] ?? '#888';
        cells.push(<rect key={`${rr}-${cc}`} x={bandX + rr * cellW} y={bandY + cc * cellH} width={cellW + 0.4} height={cellH + 0.4} fill={hex} />);
      }
    }
  } else {
    // Fallback uses the real knot colours from representative rows.
    for (let rr = 0; rr < rowsShown; rr++) {
      const rowIndex = Math.min(plan.rows - 1, Math.round((rr / Math.max(1, rowsShown - 1)) * (plan.rows - 1)));
      const start = plan.rowStart[rowIndex] ?? 0;
      for (let cc = 0; cc < colsShown; cc++) {
        const knot = plan.knots[start + cc];
        const hex = plan.palette[knot?.color ?? 0] ?? '#888';
        cells.push(<rect key={`${rr}-${cc}`} x={bandX + rr * cellW} y={bandY + cc * cellH} width={cellW + 0.4} height={cellH + 0.4} fill={hex} />);
      }
    }
  }
  const showWorkingTails = step === 'secureWork' || step === 'tails' || step === 'trim';
  const showClosure = step === 'closure' || step === 'trim' || step === 'check';
  const highlight = step === 'lastKnot' ? 1 : 0;
  const braid = (x: number, y: number, dir: 1 | -1) => <g>
    {[0, 1, 2, 3, 4, 5].map((i) => <ellipse key={i} cx={x + dir * (6 + i * 8)} cy={y + (i % 2 ? 4 : -4)} rx={7.5} ry={4.6} fill={baseColor} stroke={bp.halo} strokeWidth="2" transform={`rotate(${i % 2 ? 24 : -24} ${x + dir * (6 + i * 8)} ${y + (i % 2 ? 4 : -4)})`} />)}
    <circle cx={x + dir * 58} cy={y} r="6" fill={baseColor} stroke={bp.halo} strokeWidth="2.4" />
    <path d={`M${x + dir * 64} ${y} q${dir * 10} 8 ${dir * 20} 2`} stroke={baseColor} strokeWidth="4" fill="none" strokeLinecap="round" />
  </g>;
  return <svg className="finish-svg" viewBox={`0 0 ${W} ${H}`} role="img"
    aria-label={fa ? `نمودار دستبند بافته‌شده و بستن ${closureName(closure, fa)}` : `Woven bracelet and ${closureName(closure, fa)} closure diagram`}
    style={{ direction: 'ltr', background: DIAGRAM.bg }}>
    <rect x="2" y="2" width={W - 4} height={H - 4} rx="15" fill={DIAGRAM.bg} />
    {/* labels distinguishing the woven band from the finished wearable */}
    <g>
      <rect x={bandX} y="18" width="112" height="22" rx="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x={bandX + 56} y="33" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'بافت (نه تمام‌شده)' : 'WOVEN BAND'}</text>
      <rect x={bandX + bandW - 126} y="18" width="126" height="22" rx="11" fill={DIAGRAM.accentSoft} stroke={DIAGRAM.line} />
      <text x={bandX + bandW - 63} y="33" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'دستبند تمام‌شده' : 'FINISHED WEARABLE'}</text>
    </g>
    {/* base strings showing behind the band */}
    {Array.from({ length: Math.min(10, colsShown) }, (_, i) => {
      const y = bandY + (i + 0.5) * (bandH / Math.min(10, colsShown));
      return <g key={i} opacity="0.72">
        <line x1={bandX - 38} y1={y} x2={bandX + bandW + 38} y2={y} stroke={bp.halo} strokeWidth="5.5" strokeLinecap="round" />
        <line x1={bandX - 38} y1={y} x2={bandX + bandW + 38} y2={y} stroke={baseColor} strokeWidth="2.8" strokeLinecap="round" />
      </g>;
    })}
    {/* woven pattern cell band */}
    <g>
      <rect x={bandX - 2} y={bandY - 2} width={bandW + 4} height={bandH + 4} rx="7" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      {cells}
      <rect x={bandX - 2} y={bandY - 2} width={bandW + 4} height={bandH + 4} rx="7" fill="none" stroke={step === 'lastKnot' ? DIAGRAM.accent : DIAGRAM.line} strokeWidth={step === 'lastKnot' ? 2.6 : 1.2} />
      {step === 'lastKnot' && <g>
        <KnotBead cx={bandX + bandW - 5} cy={bandY + bandH - 7} rx={12} ry={9} color={plan.palette[plan.knots[plan.knots.length - 1]?.color ?? 0]} state="current" label="✓" />
        <text x={bandX + bandW / 2} y={bandY - 9} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'آخرین گره را کامل کن' : 'complete the final knot'}</text>
      </g>}
    </g>
    {/* closure drawings */}
    {showClosure && closure === 'braids' && <g>
      {braid(bandX - 8, bandY + bandH / 2, -1)}
      {braid(bandX + bandW + 8, bandY + bandH / 2, 1)}
      <text x={bandX - 58} y={bandY + bandH + 24} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'بند بافته' : 'braid'}</text>
      <text x={bandX + bandW + 58} y={bandY + bandH + 24} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'بند بافته' : 'braid'}</text>
    </g>}
    {showClosure && closure === 'loop' && <g>
      {braid(bandX + bandW + 8, bandY + bandH / 2, 1)}
      <ellipse cx={bandX - 34} cy={bandY + bandH / 2} rx="25" ry="17" fill="none" stroke={bp.halo} strokeWidth="11" />
      <ellipse cx={bandX - 34} cy={bandY + bandH / 2} rx="25" ry="17" fill="none" stroke={baseColor} strokeWidth="6" />
      <circle cx={bandX - 8} cy={bandY + bandH / 2} r="6" fill={baseColor} stroke={bp.halo} strokeWidth="2.4" />
      <text x={bandX - 34} y={bandY + bandH + 24} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'حلقه' : 'loop'}</text>
      <text x={bandX + bandW + 52} y={bandY + bandH + 24} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'بند بافته' : 'braid'}</text>
    </g>}
    {showClosure && closure === 'sliding' && <g>
      {braid(bandX - 8, bandY + bandH / 2, -1)}
      {braid(bandX + bandW + 8, bandY + bandH / 2, 1)}
      {/* sliding square-knot barrel sits on both ties */}
      {[0, 1, 2, 3].map((i) => <rect key={i} x={bandX + bandW / 2 - 15} y={bandY + bandH + 18 + i * 7} width="30" height="6.5" rx="3.2" fill={baseColor} stroke={bp.halo} strokeWidth="2" />)}
      <path d={`M${bandX - 62} ${bandY + bandH / 2} Q${bandX - 80} ${bandY + bandH + 30} ${bandX + bandW / 2} ${bandY + bandH + 40}`} fill="none" stroke={baseColor} strokeWidth="4" strokeDasharray="5 4" />
      <path d={`M${bandX + bandW + 62} ${bandY + bandH / 2} Q${bandX + bandW + 80} ${bandY + bandH + 30} ${bandX + bandW / 2} ${bandY + bandH + 40}`} fill="none" stroke={baseColor} strokeWidth="4" strokeDasharray="5 4" />
      <text x={bandX + bandW / 2 + 36} y={bandY + bandH + 42} textAnchor="start" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'گره کشویی' : 'sliding knot'}</text>
    </g>}

    {/* working tails at the back */}
    {showWorkingTails && <g>
      <rect x="18" y="150" width="324" height="44" rx="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="28" y="165" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{step === 'trim' ? (fa ? 'پشت کار — دنباله‌ها را حدود ۴ سانتی‌متر کوتاه کن' : 'BACK — trim hidden tails to about 4 cm') : (fa ? 'پشت کار — دنباله‌های رنگ را زیر گره‌ها پنهان کن' : 'BACK — hide working tails under the knots')}</text>
      {working.slice(0, 8).map((t, i) => {
        const p = threadPaint(t.hex);
        const x = 38 + i * 38;
        const len = step === 'trim' ? 26 : 58;
        return <g key={t.color}>
          <line x1={x} y1={172} x2={x + len} y2={172} stroke={p.halo} strokeWidth="10" strokeLinecap="round" />
          <line x1={x} y1={172} x2={x + len} y2={172} stroke={t.hex} strokeWidth="5.5" strokeLinecap="round" strokeDasharray={step === 'secureWork' ? '6 4' : undefined} />
          {step === 'trim' && <path d={`M${x + len + 4} 164 l8 16 M${x + len + 12} 164 l-8 16`} stroke={DIAGRAM.accent} strokeWidth="2" strokeLinecap="round" />}
        </g>;
      })}
    </g>}

    {/* check step: fit summary and back/front distinction */}
    {step === 'check' && <g>
      <rect x="18" y="150" width="194" height="48" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="30" y="166" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `بافت ${fmt(wovenCm)} × ${fmt(widthCm)} سانتی‌متر` : `Woven ${fmt(wovenCm)} × ${fmt(widthCm)} cm`}</text>
      <text x="30" y="181" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>{fa ? `دور مچ ${fmt(wearableCm)} سانتی‌متر + بستن ${fmt(tieCm)} سانتی‌متر` : `Wrist ${fmt(wearableCm)} cm + ${fmt(tieCm)} cm closure`}</text>
      <text x={bandX + bandW / 2} y={bandY + bandH + 12} textAnchor="middle" fontSize="8.5" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'روی کار: نقش تمیز' : 'front: clean pattern'} · {fa ? 'پشت کار: دنباله‌ها' : 'back: hidden tails'}</text>
    </g>}

    {/* side progress markers */}
    <g>
      <circle cx="22" cy="34" r="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="22" y="38" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{step === 'lastKnot' ? 1 : '✓'}</text>
      <text x="38" y="38" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'الگو' : 'pattern'}</text>
      <circle cx="338" cy="34" r="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="338" y="38" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{showClosure ? '✓' : '→'}</text>
    </g>
    {highlight < 0 && <g />}
  </svg>;
  function fmt(v: number) { return new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 }).format(v); }
}

