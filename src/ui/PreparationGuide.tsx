// Project-specific preparation walkthrough, built from the real Plan and
// Measurements: materials, arranging/numbering, securing and a ready-before-
// first-knot reference. Every step has one action, an illustration and an
// expected result, with replay/revisit controls.
import React, { useMemo, useState } from 'react';
import type { Measurements, ThreadLine } from '../core/calc';
import type { Knot, Plan } from '../core/types';
import { colorName } from '../core/color';
import { colorLabel, type ColorSwitchInfo, type Lang } from '../core/instructions';
import { threadLetter } from '../core/instruction-model';
import { BaseNumberBadge, DIAGRAM, ThreadChip, ThreadStroke, threadPaint, KnotBead } from './Instructional';

const STEPS = ['materials', 'arrange', 'secure', 'ready'] as const;
type StepKey = typeof STEPS[number];

export function PreparationGuide({ plan, meas, lang, firstInfo, compact = false }: {
  plan: Plan;
  meas: Pick<Measurements, 'threads' | 'widthCm' | 'lengthCm' | 'totalLengthCm' | 'practicalTotalCm' | 'totalThreadM'> | null;
  lang: Lang;
  firstInfo?: ColorSwitchInfo | null;
  compact?: boolean;
}) {
  const fa = lang === 'fa';
  const n = (v: number, d = 0) => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
  const [step, setStep] = useState(0);
  const [replay, setReplay] = useState(0);
  const baseColor = plan.palette[plan.baseColor] ?? plan.palette[0] ?? '#e8d3b0';
  const baseCount = plan.cols;
  const firstKnot = plan.knots[0];
  const firstColor = plan.palette[firstKnot?.color ?? 1] ?? plan.palette[1] ?? plan.palette[0] ?? '#c4623a';
  const firstLetter = threadLetter(firstKnot?.color ?? 1);
  const baseThread = meas?.threads.find((t) => t.role === 'base');
  const workingLines = meas?.threads.filter((t) => t.role === 'leading') ?? [];
  const threads = plan.threads?.filter((t) => t.tied > 0) ?? [];
  const holdText = firstInfo?.holdText ?? (fa
    ? `نخ پایه ۱ را با دست آزاد صاف و کشیده نگه دار.`
    : `Hold base string 1 straight and taut with your free hand.`);
  const moveText = firstInfo?.moveText ?? (fa
    ? `نخ ${firstLetter} را از روی نخ پایه ۱ به سمت راست رد کن، از زیر و داخل حلقه بیاور و آرام بکش؛ دو نیم‌گره یک گره کامل است.`
    : `Move thread ${firstLetter} over base string 1 toward the right, under and through the loop, then pull gently; two half-hitches make one knot.`);
  const key = STEPS[step];
  const stepCopy: Record<StepKey, { kicker: string; title: string; action: string; expected: string }> = {
    materials: {
      kicker: fa ? 'گام ۱ از ۴ · نخ‌ها' : 'STEP 1 OF 4 · MATERIALS',
      title: fa ? `${n(baseCount)} نخ پایه و ${n(workingLines.length)} رنگ گره‌زن را آماده کن` : `Gather ${n(baseCount)} base strings and ${n(workingLines.length)} working colour${workingLines.length === 1 ? '' : 's'}`,
      action: fa
        ? `نخ‌ها را به طول‌های زیر ببر. نخ‌های پایه را یک‌دست کنار هم بگذار؛ نخ‌های گره‌زن را جدا نگه دار.`
        : `Cut the threads to the lengths below. Keep the base strings together and the working threads separate.`,
      expected: fa
        ? `اندازه‌ها روی میز دراز کشیده‌اند و با جدول همین پروژه مطابقت دارند. طول‌ها تخمینی‌اند${meas ? `؛ مجموع برش عملی ${n(meas.practicalTotalCm / 100, 1)} متر است` : ''}.`
        : `The cut pieces lie flat and match this project’s list. Lengths are estimates${meas ? `; practical cutting total is ${n(meas.practicalTotalCm / 100, 1)} m` : ''}.`,
    },
    arrange: {
      kicker: fa ? 'گام ۲ از ۴ · چیدمان و شماره‌گذاری' : 'STEP 2 OF 4 · ARRANGE & NUMBER',
      title: fa ? 'نخ‌های پایه را به ترتیب از ۱ تا آخر بچین' : 'Lay the base strings in order from 1 to the end',
      action: fa
        ? `نخ‌ها را صاف و موازی بچین. نخ پایه ۱ سمت چپِ توست؛ شماره‌ها را از چپ به راست بشمار. نخ‌های گره‌زن را کنار دستت بگذار و نخ ${firstLetter} را نزدیک پایه ۱ نگه دار.`
        : `Lay the base strings straight and parallel. Base string 1 is on your physical left; count left to right. Keep the working threads beside your hand and bring thread ${firstLetter} near base 1.`,
      expected: fa
        ? `همه ${n(baseCount)} نخ پایه موازی‌اند و نخ‌های گره‌زن گم نشده‌اند. رج ۱ از ${firstKnot?.dir === 'R' ? 'چپ به راست' : 'راست به چپ'} شروع می‌شود.`
        : `All ${n(baseCount)} base strings are parallel and no working colour is lost. Row 1 starts from the ${firstKnot?.dir === 'R' ? 'left to right' : 'right to left'}.`,
    },
    secure: {
      kicker: fa ? 'گام ۳ از ۴ · ثابت کردن' : 'STEP 3 OF 4 · SECURE',
      title: fa ? 'سرِ همه نخ‌های پایه را به میز یا تخته نوار بچسبان' : 'Tape the top of all base strings to the table or a clipboard',
      action: fa
        ? `یک نوار چسب پهن را از روی سر همه ${n(baseCount)} نخ پایه و بدنه تخته بچسبان. اگر تخته داری، گیره تخته را هم ببند. نخ‌های گره‌زن را با چسب ثابت نکن.`
        : `Press one wide strip of tape across the top of all ${n(baseCount)} base strings and onto the board. If you use a clipboard, close the clip too. Do not tape the working threads.`,
      expected: fa
        ? 'اگر آرام یکی از نخ‌های پایه را بکشی، سرش از زیر چسب بیرون نمی‌آید و نخ‌ها موازی می‌مانند. هیچ‌چیز معلق نیست.'
        : 'If you gently pull one base string, its top stays under the tape and the strings remain parallel. Nothing floats.',
    },
    ready: {
      kicker: fa ? 'گام ۴ از ۴ · آماده برای اولین گره' : 'STEP 4 OF 4 · READY BEFORE KNOT 1',
      title: fa ? `اولین گره را با نخ ${firstLetter} روی نخ پایه ۱ شروع کن` : `Start knot 1 with thread ${firstLetter} on base string 1`,
      action: fa
        ? `نخ پایه ۱ را با دست آزاد ثابت نگه دار؛ نخ گره‌زن ${firstLetter} باید آزاد باشد. نیم‌گره اول را از رو، از زیر و داخل حلقه بزن و به سمت جهت رج بکش.`
        : `Keep base string 1 held with your free hand, and leave working thread ${firstLetter} free. Cross it over, under and up through the loop, then pull in the row direction.`,
      expected: fa
        ? `یک گره ${colorLabel(plan, firstKnot?.color ?? 1, lang)} روی نخ پایه ۱ دیده می‌شود و نخ ${firstLetter} سمت ${firstKnot?.gapAfter === firstKnot?.col ? 'راست' : 'چپ'} پایه ۱ می‌ماند.`
        : `One ${colorLabel(plan, firstKnot?.color ?? 1, lang)} knot appears on base 1, with thread ${firstLetter} ending on its ${firstKnot?.gapAfter === firstKnot?.col ? 'right' : 'left'}.`,
    },
  };
  const copy = stepCopy[key];
  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const prev = () => setStep((s) => Math.max(0, s - 1));
  const rewind = () => { setStep(0); setReplay((r) => r + 1); };

  return (
    <section className={`prep-guide${compact ? ' compact' : ''}`} data-testid="preparation-guide" data-step={key} data-replay={replay}>
      <div className="prep-guide-head">
        <div>
          <span className="studio-eyebrow">{copy.kicker}</span>
          <h3>{copy.title}</h3>
        </div>
        <button type="button" className="chip prep-replay" data-testid="prep-replay" onClick={rewind} aria-label={fa ? 'نمایش دوباره آماده‌سازی' : 'Replay setup walkthrough'}>
          {fa ? '↻ دوباره' : '↻ Replay'}
        </button>
      </div>
      <div className="prep-visual" data-testid="prep-visual">
        {key === 'materials' && <MaterialsVisual plan={plan} meas={meas} lang={lang} baseThread={baseThread} workingLines={workingLines} firstColor={firstColor} />}
        {key === 'arrange' && <ArrangeVisual plan={plan} lang={lang} baseColor={baseColor} firstColor={firstColor} firstLetter={firstLetter} />}
        {key === 'secure' && <SecureVisual plan={plan} lang={lang} baseColor={baseColor} firstColor={firstColor} />}
        {key === 'ready' && <ReadyVisual plan={plan} lang={lang} baseColor={baseColor} firstColor={firstColor} firstLetter={firstLetter} firstKnot={firstKnot} />}
      </div>
      <div className="prep-action" data-testid="prep-action">
        <span>{fa ? 'انجام بده' : 'DO THIS'}</span>
        <p>{copy.action}</p>
      </div>
      <div className="prep-expected" data-testid="prep-expected">
        <b>{fa ? 'نتیجه‌ای که باید ببینی' : 'WHAT YOU SHOULD SEE'}</b>
        <p>{copy.expected}</p>
      </div>
      <div className="prep-first-ref" data-testid="prep-first-ref">
        <div>
          <span>{fa ? 'نگه دار' : 'HOLD'}</span>
          <b data-testid="setup-hold">{holdText}</b>
        </div>
        <div>
          <span>{fa ? 'حرکت بده' : 'MOVE'}</span>
          <b data-testid="setup-move">{moveText}</b>
        </div>
      </div>
      <div className="prep-guide-nav">
        <button type="button" className="btn btn-sm btn-ghost" onClick={prev} disabled={step === 0} data-testid="prep-prev">{fa ? 'قبلی' : 'Back'}</button>
        <div className="prep-dots" role="tablist" aria-label={fa ? 'گام‌های آماده‌سازی' : 'Setup steps'}>
          {STEPS.map((s, i) => (
            <button key={s} type="button" role="tab" aria-selected={i === step} className={'prep-dot' + (i === step ? ' on' : i < step ? ' done' : '')}
              data-testid={`prep-step-${i}`} onClick={() => setStep(i)} aria-label={fa ? `گام ${i + 1}` : `Step ${i + 1}`}>
              <i>{i < step ? '✓' : n(i + 1)}</i><span>{s === 'materials' ? (fa ? 'نخ‌ها' : 'Materials') : s === 'arrange' ? (fa ? 'چیدمان' : 'Arrange') : s === 'secure' ? (fa ? 'ثابت کردن' : 'Secure') : (fa ? 'آماده' : 'Ready')}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-sm btn-primary" onClick={next} disabled={step === STEPS.length - 1} data-testid="prep-next">
          {step === STEPS.length - 1 ? (fa ? 'آماده‌ای' : 'All set') : (fa ? 'گام بعد' : 'Next step')}
        </button>
      </div>
    </section>
  );
}

function MaterialsVisual({ plan, meas, lang, baseThread, workingLines, firstColor }: {
  plan: Plan; meas: { threads: ThreadLine[] } | null; lang: Lang; baseThread?: ThreadLine; workingLines: ThreadLine[]; firstColor: string;
}) {
  const fa = lang === 'fa';
  const n = (v: number, d = 0) => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
  const baseColor = plan.palette[plan.baseColor] ?? '#e8d3b0';
  const bp = threadPaint(baseColor);
  return <div className="prep-materials">
    <svg className="setup-diagram" viewBox="0 0 360 178" role="img" aria-label={fa ? 'نخ‌های پایه و گره‌زن بریده‌شده' : 'Cut base strings and working threads'} style={{ direction: 'ltr', background: DIAGRAM.bg }}>
      <rect x="2" y="2" width="356" height="174" rx="14" fill={DIAGRAM.bg} />
      <rect x="18" y="26" width="150" height="130" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="93" y="20" textAnchor="middle" fontSize="10.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نخ‌های پایه' : 'BASE STRINGS'}</text>
      {Array.from({ length: Math.min(6, plan.cols) }, (_, i) => {
        const x = 36 + i * 22;
        return <g key={i}>
          <line x1={x} y1="54" x2={x} y2="128" stroke={bp.halo} strokeWidth="9" strokeLinecap="round" />
          <line x1={x} y1="54" x2={x} y2="128" stroke={baseColor} strokeWidth="5" strokeLinecap="round" />
          <BaseNumberBadge x={x} y={142} n={i + 1} active={i === 0} fa={fa} />
        </g>;
      })}
      {plan.cols > 6 && <text x="150" y="146" textAnchor="end" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>+{plan.cols - 6}</text>}
      <rect x="186" y="26" width="156" height="130" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x="264" y="20" textAnchor="middle" fontSize="10.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نخ‌های گره‌زن' : 'WORKING THREADS'}</text>
      {workingLines.slice(0, 4).map((th, i) => {
        const y = 56 + i * 26;
        const p = threadPaint(plan.palette[th.color] ?? '#888');
        return <g key={th.color}>
          <line x1="206" y1={y} x2="286" y2={y} stroke={p.halo} strokeWidth="10" strokeLinecap="round" />
          <line x1="206" y1={y} x2="286" y2={y} stroke={p.color} strokeWidth="6" strokeLinecap="round" />
          <text x="296" y={y + 4} fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{threadLetter(th.color)}</text>
          {th.pieces > 1 && <text x="296" y={y + 14} fontSize="7" fontWeight="700" fill={DIAGRAM.muted}>{th.pieces}×</text>}
        </g>;
      })}
      {workingLines.length > 4 && <text x="332" y="150" textAnchor="end" fontSize="8.5" fontWeight="700" fill={DIAGRAM.muted}>+{workingLines.length - 4}</text>}
      <g>
        <path d="M28 162 l16 4 M36 156 l4 14" stroke={DIAGRAM.accent} strokeWidth="2.4" strokeLinecap="round" />
        <text x="54" y="168" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'قیچی و متر' : 'scissors + ruler'}</text>
      </g>
    </svg>
    <div className="prep-cut-list">
      {baseThread && <div className="prep-cut-row">
        <ThreadChip color={baseColor} label={fa ? `${n(baseThread.count)} نخ پایه` : `${n(baseThread.count)} base strings`} state="base" small />
        <b dir="ltr">{n(baseThread.count)} × {n(baseThread.practicalStartCm)} cm</b>
      </div>}
      {workingLines.map((th) => <div className="prep-cut-row" key={th.color}>
        <ThreadChip color={plan.palette[th.color]} label={fa ? `نخ گره‌زن ${threadLetter(th.color)}` : `Working thread ${threadLetter(th.color)}`} small />
        <b dir="ltr">{th.pieces > 1 ? `${n(th.pieces)} × ${n(th.practicalStartCm)} cm` : `${n(th.practicalStartCm)} cm`}</b>
        <small>{th.pieces > 1 ? (fa ? `شامل ${n(th.joinAllowanceCm)} cm اضافه اتصال` : `includes ${n(th.joinAllowanceCm)} cm join allowance`) : colorName(plan.palette[th.color], lang)}</small>
      </div>)}
      {!meas && <p className="muted small">{fa ? 'اندازه‌ها از نقشه فعلی محاسبه می‌شوند.' : 'Lengths are calculated from the current pattern.'}</p>}
    </div>
  </div>;
}

function ArrangeVisual({ plan, lang, baseColor, firstColor, firstLetter }: { plan: Plan; lang: Lang; baseColor: string; firstColor: string; firstLetter: string }) {
  const fa = lang === 'fa';
  const shown = Math.min(plan.cols, 10);
  const x0 = 46, gap = plan.cols > 10 ? 26 : 30;
  const bp = threadPaint(baseColor);
  const fp = threadPaint(firstColor);
  return <svg className="setup-diagram" viewBox="0 0 360 196" role="img"
    aria-label={fa ? 'چیدمان نخ‌های پایه از چپ به راست با شماره‌گذاری' : 'Base strings arranged left to right with numbers'} style={{ direction: 'ltr', background: DIAGRAM.bg }}>
    <rect x="2" y="2" width="356" height="192" rx="14" fill={DIAGRAM.bg} />
    <text x="18" y="22" fontSize="10.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'سمت چپ تو ← سمت راست تو' : 'YOUR LEFT ← → YOUR RIGHT'}</text>
    <path d="M46 34 H300" stroke={DIAGRAM.muted} strokeWidth="1.4" strokeDasharray="4 4" />
    {Array.from({ length: shown }, (_, i) => {
      const x = x0 + i * gap;
      return <g key={i}>
        <line x1={x} y1="46" x2={x} y2="148" stroke={bp.halo} strokeWidth="10" strokeLinecap="round" />
        <line x1={x} y1="46" x2={x} y2="148" stroke={baseColor} strokeWidth="5.5" strokeLinecap="round" />
        <line x1={x} y1="46" x2={x} y2="148" stroke="rgba(255,255,255,.4)" strokeWidth="1.2" strokeDasharray="4 5" />
        <BaseNumberBadge x={x} y={164} n={i + 1} active={i === 0} fa={fa} />
      </g>;
    })}
    {plan.cols > shown && <text x={x0 + shown * gap} y="168" textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.muted}>+{plan.cols - shown}</text>}
    <g>
      <rect x={x0 - 28} y="70" width="48" height="48" rx="12" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x={x0 - 4} y="34" textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نخ ۱' : 'base 1'}</text>
    </g>
    <ThreadStroke d={`M18 126 Q44 116 ${x0 - 8} 84 Q${x0} 70 ${x0 + 18} 72`} color={firstColor} width={6} />
    <circle cx={x0 + 18} cy="72" r="6" fill={firstColor} stroke={fp.halo} strokeWidth="2.4" />
    <text x={x0 + 58} y="48" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `نخ ${firstLetter} آماده` : `thread ${firstLetter} ready`}</text>
    <text x="340" y="184" textAnchor="end" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'رج ۱: چپ به راست →' : 'row 1: left to right →'}</text>
  </svg>;
}

function SecureVisual({ plan, lang, baseColor, firstColor }: { plan: Plan; lang: Lang; baseColor: string; firstColor: string }) {
  const fa = lang === 'fa';
  const shown = Math.min(plan.cols, 10);
  const x0 = 52, gap = plan.cols > 10 ? 24 : 28;
  const bp = threadPaint(baseColor);
  return <svg className="setup-diagram" viewBox="0 0 360 196" role="img"
    aria-label={fa ? 'نخ‌های پایه با نوار چسب به تخته یا میز ثابت شده‌اند' : 'Base strings taped to a board or table'} style={{ direction: 'ltr', background: DIAGRAM.bg }}>
    <rect x="2" y="2" width="356" height="192" rx="14" fill={DIAGRAM.bg} />
    <rect x="14" y="46" width="332" height="138" rx="12" fill="#e7d3b6" stroke="#b79c78" strokeWidth="1.5" />
    <rect x="14" y="46" width="332" height="24" rx="10" fill="#d5bd9c" />
    <text x="338" y="61" fontSize="8.5" fontWeight="800" fill="#5a3a28" textAnchor="end">{fa ? 'تخته یا لبه میز' : 'BOARD OR TABLE EDGE'}</text>
    {Array.from({ length: shown }, (_, i) => {
      const x = x0 + i * gap;
      return <g key={i}>
        <line x1={x} y1="48" x2={x} y2="166" stroke={bp.halo} strokeWidth="9" strokeLinecap="round" />
        <line x1={x} y1="48" x2={x} y2="166" stroke={baseColor} strokeWidth="5.5" strokeLinecap="round" />
        <line x1={x} y1="48" x2={x} y2="166" stroke="rgba(255,255,255,.42)" strokeWidth="1.1" strokeDasharray="4 5" />
      </g>;
    })}
    {plan.cols > shown && <text x={x0 + shown * gap} y="146" textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.muted}>+{plan.cols - shown}</text>}
    {/* one wide strip of tape physically overlaps the top of every base string and both sides of the board */}
    <g>
      <rect x="36" y="42" width={(shown - 1) * gap + 30} height="30" rx="7" fill="rgba(245,220,160,.82)" stroke="#a8874c" strokeWidth="1.2" />
      {Array.from({ length: 9 }, (_, i) => <line key={i} x1={44 + i * 32} y1="46" x2={52 + i * 32} y2="68" stroke="rgba(255,255,255,.38)" strokeWidth="2" />)}
      <text x={(shown - 1) * gap / 2 + 52} y="61" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#4b3621">{fa ? 'نوار چسب روی همه نخ‌ها' : 'tape across all base strings'}</text>
    </g>
    <g>
      <circle cx="326" cy="104" r="13" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <path d="M321 104 l4 4 l7 -8" fill="none" stroke={DIAGRAM.ok} strokeWidth="2.4" strokeLinecap="round" />
      <text x="304" y="128" textAnchor="middle" fontSize="8.5" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'محکم' : 'held firm'}</text>
    </g>
    <ThreadStroke d={`M${x0 + (shown - 1) * gap + 22} 122 Q${x0 + (shown - 1) * gap + 38} 102 ${x0 + (shown - 1) * gap + 34} 78`} color={firstColor} width={5} />
    <text x="20" y="184" fontSize="9" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'نخ‌های گره‌زن آزاد می‌مانند' : 'working threads stay free'}</text>
  </svg>;
}

function ReadyVisual({ plan, lang, baseColor, firstColor, firstLetter, firstKnot }: { plan: Plan; lang: Lang; baseColor: string; firstColor: string; firstLetter: string; firstKnot: Knot | null }) {
  const fa = lang === 'fa';
  const base = threadPaint(baseColor);
  const work = threadPaint(firstColor);
  const dir = firstKnot?.dir === 'R' ? 1 : -1;
  const bx = 180;
  return <svg className="setup-diagram" viewBox="0 0 360 204" role="img"
    aria-label={fa ? 'آماده برای گره اول: نگه داشتن نخ پایه و رد کردن نخ گره‌زن از رو، از زیر و داخل حلقه' : 'Ready for knot one: hold the base, cross the working thread over, under and through the loop'} style={{ direction: 'ltr', background: DIAGRAM.bg }}>
    <rect x="2" y="2" width="356" height="200" rx="14" fill={DIAGRAM.bg} />
    <rect x="76" y="10" width="208" height="20" rx="6" fill={DIAGRAM.goldSoft} stroke={DIAGRAM.line} />
    <text x="180" y="24" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'ثابت روی میز' : 'SECURED ON TABLE'}</text>
    <line x1={bx} y1="32" x2={bx} y2="182" stroke={base.halo} strokeWidth="22" strokeLinecap="round" />
    <line x1={bx} y1="32" x2={bx} y2="182" stroke={base.dark} strokeWidth="17" strokeLinecap="round" />
    <line x1={bx} y1="32" x2={bx} y2="182" stroke={baseColor} strokeWidth="13" strokeLinecap="round" />
    <line x1={bx} y1="32" x2={bx} y2="182" stroke="rgba(255,255,255,.36)" strokeWidth="2" strokeDasharray="5 6" />
    {/* hold hand bracket */}
    <g>
      <rect x={bx - 67} y="80" width="28" height="34" rx="9" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
      <path d={`M${bx - 59} 87 h12 M${bx - 59} 94 h12 M${bx - 59} 101 h12 M${bx - 59} 108 h12`} stroke={DIAGRAM.accent} strokeWidth="2.2" strokeLinecap="round" />
      <text x={bx - 70} y="76" textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نگه دار' : 'HOLD'}</text>
    </g>
    {/* first half-hitch loose shape in physical direction */}
    <path d={dir === 1
      ? `M${bx - 58} 168 Q${bx - 62} 98 ${bx - 6} 104 Q${bx + 51} 112 ${bx + 15} 140 Q${bx - 22} 164 ${bx - 52} 136 Q${bx - 64} 116 ${bx - 22} 88`
      : `M${bx + 58} 168 Q${bx + 62} 98 ${bx + 6} 104 Q${bx - 51} 112 ${bx - 15} 140 Q${bx + 22} 164 ${bx + 52} 136 Q${bx + 64} 116 ${bx + 22} 88`}
      fill="none" stroke={work.halo} strokeWidth="15" strokeLinecap="round" />
    <path d={dir === 1
      ? `M${bx - 58} 168 Q${bx - 62} 98 ${bx - 6} 104 Q${bx + 51} 112 ${bx + 15} 140 Q${bx - 22} 164 ${bx - 52} 136 Q${bx - 64} 116 ${bx - 22} 88`
      : `M${bx + 58} 168 Q${bx + 62} 98 ${bx + 6} 104 Q${bx - 51} 112 ${bx - 15} 140 Q${bx + 22} 164 ${bx + 52} 136 Q${bx + 64} 116 ${bx + 22} 88`}
      fill="none" stroke={firstColor} strokeWidth="9" strokeLinecap="round" />
    <path d={dir === 1
      ? `M${bx - 22} 88 Q${bx + 14} 78 ${bx + 46} 94`
      : `M${bx + 22} 88 Q${bx - 14} 78 ${bx - 46} 94`}
      fill="none" stroke={DIAGRAM.accent} strokeWidth="3" markerEnd="url(#prep-arrow)" />
    <defs><marker id="prep-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 10 5 0 10z" fill={DIAGRAM.accent} /></marker></defs>
    <text x={dir === 1 ? bx - 96 : bx + 96} y="156" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `نخ ${firstLetter}` : `thread ${firstLetter}`}</text>
    <circle cx={bx} cy="176" r="11" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
    <text x={bx} y="180" textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>1</text>
    <g transform="translate(292,52)">
      <KnotBead cx={0} cy={0} rx={15} ry={11} color={firstColor} state="done" label={firstLetter} />
      <text x="0" y="26" textAnchor="middle" fontSize="8.5" fontWeight="800" fill={DIAGRAM.ink}>{fa ? 'نتیجه' : 'RESULT'}</text>
    </g>
    <text x="180" y="196" textAnchor="middle" fontSize="8.2" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'روی پایه ← زیر پایه ← داخل حلقه ← بکش' : 'over base → under → through loop → pull'}</text>
  </svg>;
}

