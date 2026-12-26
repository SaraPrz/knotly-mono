import React from 'react';
import { Btn, Seg } from './components';
import { colorName } from '../core/color';
import type { SizingPlan, SizingStart } from '../core/sizing';
import { practicalThreads } from '../core/sizing';
import type { Closure, ThreadSize } from '../core/types';
import { CLOSURE_GAP_CM } from '../core/compose';

export interface SizePlannerProps {
  plan: SizingPlan;
  lang: 'en' | 'fa';
  n: (v: number, digits?: number) => string;
  start: SizingStart;
  onStart: (v: SizingStart) => void;
  wrist: number;
  onWrist: (v: number) => void;
  widthValueCm: number;
  onWidth: (v: number) => void;
  desiredLengthCm: number | null;
  onDesiredLength: (v: number | null) => void;
  closure: Closure;
  onClosure: (v: Closure) => void;
  fitAllowanceCm: number;
  onFitAllowance: (v: number) => void;
  thread: ThreadSize;
  onThread: (v: ThreadSize) => void;
  onCalibrate: () => void;
  showPrimaryInputs?: boolean;
  hasImage?: boolean;
  patternHint?: string;
  widthNote?: string;
  compact?: boolean;
}

function DimensionDiagram({ plan, lang, n }: { plan: SizingPlan; lang: 'en' | 'fa'; n: (v: number, d?: number) => string }) {
  const fa = lang === 'fa';
  const bandW = Math.max(160, Math.min(300, plan.wovenLengthCm * 14));
  const bandH = Math.max(26, Math.min(68, plan.achievableWidthCm * 10));
  const x = 24, y = 38;
  return (
    <svg className="planner-diagram" data-testid="planner-diagram" viewBox="0 0 360 160" role="img"
      aria-label={fa ? 'نمودار ابعاد دستبند: عرض و طول بافته‌شده' : 'Bracelet dimension diagram: width and woven length'}>
      <defs>
        <marker id="planner-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--ink-3,#6b5a4c)" />
        </marker>
      </defs>
      <rect x={x} y={y} width={bandW} height={bandH} rx="5" fill="var(--accent-soft,#ead8c8)" stroke="var(--accent,#9b5332)" strokeWidth="1.5" />
      {plan.closureTieCm > 0 && (
        <>
          <path d={`M${x - 18} ${y + bandH / 2} H${x - 4}`} stroke="var(--ink-3,#6b5a4c)" strokeWidth="2" strokeDasharray="3 3" />
          <path d={`M${x + bandW + 4} ${y + bandH / 2} H${x + bandW + 18}`} stroke="var(--ink-3,#6b5a4c)" strokeWidth="2" strokeDasharray="3 3" />
        </>
      )}
      {/* width dimension on the right */}
      <path d={`M${x + bandW + 12} ${y} V${y + bandH}`} stroke="var(--ink-3,#6b5a4c)" strokeWidth="1.2" markerStart="url(#planner-arrow)" markerEnd="url(#planner-arrow)" />
      <text x={x + bandW + 18} y={y + bandH / 2 + 4} className="planner-diagram-text">
        {n(plan.achievableWidthCm, 1)} cm
      </text>
      <text x={x + bandW + 18} y={y + bandH / 2 + 18} className="planner-diagram-sub">
        {fa ? 'عرض' : 'width'} · {n(plan.baseStrings)} {fa ? 'نخ' : 'str.'}
      </text>
      {/* length dimension below */}
      <path d={`M${x} ${y + bandH + 18} H${x + bandW}`} stroke="var(--ink-3,#6b5a4c)" strokeWidth="1.2" markerStart="url(#planner-arrow)" markerEnd="url(#planner-arrow)" />
      <text x={x} y={y + bandH + 34} className="planner-diagram-text">
        {fa ? 'طول بافته‌شده' : 'woven length'} {n(plan.wovenLengthCm, 1)} cm · {n(plan.rows)} {fa ? 'رج' : 'rows'}
      </text>
      <text x={x} y={20} className="planner-diagram-sub">
        {fa ? `بستن: ${plan.closure === 'braids' ? 'بند بافته' : plan.closure === 'loop' ? 'حلقه' : 'گره کشویی'} · دنباله ≈ ${n(plan.closureTieCm, 1)} cm` :
          `Closure: ${plan.closure} · loose ties ≈ ${n(plan.closureTieCm, 1)} cm (not in woven length)`}
      </text>
    </svg>
  );
}

export function SizePlanner(props: SizePlannerProps) {
  const {
    plan, lang, n, start, onStart, wrist, onWrist, widthValueCm, onWidth,
    desiredLengthCm, onDesiredLength, closure, onClosure, fitAllowanceCm,
    onFitAllowance, thread, onThread, onCalibrate, showPrimaryInputs,
    hasImage, patternHint, widthNote, compact,
  } = props;
  const fa = lang === 'fa';
  const practical = practicalThreads(plan);
  const expectedLength = start === 'known' ? (desiredLengthCm ?? plan.requestedWovenLengthCm) : plan.requestedWovenLengthCm;

  return (
    <section className={'card size-planner-card'+(compact?' compact':'')} data-testid="size-planner" data-estimated={plan.estimated ? 'true' : 'false'} data-calibration={plan.calibrationSource}>
      {compact ? (
        <div className="size-planner-compact-title">
          <b>{fa ? 'طول بافت و نخ‌های لازم' : 'Length & thread plan'}</b>
          <small>{fa ? 'از همان نقشه واقعی بافت' : 'From the real weaving plan'}</small>
        </div>
      ) : (
        <div className="size-planner-head">
          <div>
            <span className="studio-eyebrow">{fa ? 'محاسبه‌گر اندازه و نخ' : 'SIZING & MATERIALS PLANNER'}</span>
            <h3>{fa ? 'اندازه و نخ‌ها را از همین حالا بدان' : 'Know your size and threads before you start'}</h3>
            <p className="muted small">{fa ? 'دور مچ، عرض دلخواه و طول دلخواه را بده؛ تعداد نخ‌های پایه، طول بافت و نخ‌های لازم از همان نقشه واقعی بافت حساب می‌شود.' : 'Enter your wrist, desired width and desired length. Base strings, woven length and thread needs are calculated from the real weaving plan.'}</p>
          </div>
        </div>
      )}

      <div className="planner-start" role="radiogroup" aria-label={fa ? 'حالت طول بافت' : 'Woven length mode'}>
        <Seg
          value={start}
          onChange={(v) => onStart(v)}
          options={[
            { v: 'wrist', l: fa ? 'طول خودکار از مچ' : 'Automatic length' },
            { v: 'known', l: fa ? 'طول را خودم تعیین می‌کنم' : 'Set length myself' },
          ]}
          label={fa ? 'حالت طول' : 'Length mode'}
        />
        <input type="hidden" data-testid="planner-start-value" value={start} />
      </div>

      {showPrimaryInputs && (
        <div className="planner-fields">
          <label>
            <span>{fa ? 'دور مچ (سانتی‌متر)' : 'Wrist circumference (cm)'}</span>
            <input type="number" inputMode="decimal" min={10} max={26} step={0.5} value={wrist} data-testid="planner-wrist"
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 6 && v <= 40) onWrist(v); }} />
          </label>
          <label>
            <span>{fa ? 'عرض دلخواه (سانتی‌متر)' : 'Desired width (cm)'}</span>
            <input type="number" inputMode="decimal" min={1} max={12} step={0.1} value={Number(widthValueCm.toFixed(2))} data-testid="planner-width"
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v > 0) onWidth(v); }} />
            <small className="muted" data-testid="planner-width-achievable">
              {fa ? `${n(plan.achievableWidthCm, 1)} cm با ${n(plan.baseStrings)} نخ پایه` : `${n(plan.achievableWidthCm, 1)} cm with ${n(plan.baseStrings)} base strings`}
            </small>
          </label>
          <label>
            <span>{start === 'known' ? (fa ? 'طول بافته‌شده دلخواه (سانتی‌متر)' : 'Desired woven length (cm)') : (fa ? 'طول بافته‌شده (خودکار)' : 'Woven length (automatic)')}</span>
            {start === 'known' ? (
              <input type="number" inputMode="decimal" min={3} max={60} step={0.5} value={Number((desiredLengthCm ?? expectedLength).toFixed(1))} data-testid="planner-length"
                onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 2 && v <= 80) onDesiredLength(v); }} />
            ) : (
              <b className="planner-auto-length" data-testid="planner-length-auto" dir="ltr">{n(plan.requestedWovenLengthCm, 1)} cm</b>
            )}
            <small className="muted">{start === 'known'
              ? (fa ? 'طول بافته‌شده را خودت تعیین می‌کنی؛ دور مچ فقط برای بررسی تناسب است.' : 'You set the woven length; wrist size only checks fit.')
              : (fa ? 'طول خودکار = دور مچ + لقی − فاصله بستن.' : 'Auto length = wrist + allowance − closure gap.')}</small>
          </label>
        </div>
      )}

      {compact && (
        <div className="planner-compact-summary" data-testid="planner-compact-summary">
          <span>{fa ? 'نخ پایه' : 'Base'}: <b dir="ltr">{n(practical.base.count)} × {n(practical.base.cutEachCm)} cm</b></span>
          <span>{fa ? 'نخ گره‌زن' : 'Working'}: <b>{n(practical.working.length)}</b> {fa ? 'رنگ' : 'thread(s)'}</span>
          <span>{fa ? 'برش عملی' : 'Practical cut'}: <b dir="ltr">{n(plan.practicalTotalM, 1)} m</b></span>
        </div>
      )}
      {!showPrimaryInputs && (
        <div className="planner-inline-mode">
          {start === 'known' ? (
            <label className="planner-inline-length">
              <span>{fa ? 'طول بافته‌شده دلخواه (سانتی‌متر)' : 'Desired woven length (cm)'}</span>
              <input type="number" inputMode="decimal" min={3} max={60} step={0.5} value={Number((desiredLengthCm ?? expectedLength).toFixed(1))} data-testid="planner-length"
                onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 2 && v <= 80) onDesiredLength(v); }} />
            </label>
          ) : (
            <p className="muted small">{fa ? `طول خودکار از دور مچ ${n(wrist, 1)} cm و فاصله بستن حساب می‌شود: ${n(plan.requestedWovenLengthCm, 1)} cm.` : `Automatic length from your ${n(wrist, 1)} cm wrist and closure gap: ${n(plan.requestedWovenLengthCm, 1)} cm.`}</p>
          )}
        </div>
      )}

      <div className="planner-result" data-testid="planner-result">
        <div className="planner-answers">
          <div data-testid="answer-width">
            <small>{fa ? 'عرض واقعی' : 'Actual width'}</small>
            <b dir="ltr">{n(plan.achievableWidthCm, 1)} cm</b>
            <span>{Math.abs(plan.achievableWidthCm - plan.requestedWidthCm) > 0.011
              ? (fa ? `درخواست ${n(plan.requestedWidthCm, 1)} cm → با گره‌های کامل ${n(plan.achievableWidthCm, 1)} cm` : `requested ${n(plan.requestedWidthCm, 1)} cm → ${n(plan.achievableWidthCm, 1)} cm with whole knots`)
              : (fa ? 'همان عرض درخواستی' : 'matches requested width')}</span>
          </div>
          <div data-testid="answer-strings">
            <small>{fa ? 'نخ پایه' : 'Base strings'}</small>
            <b>{n(plan.baseStrings)}</b>
            <span>{fa ? `از گره ${n(plan.calibratedKnotCm * 10, 2)} میلی‌متری` : `from ${n(plan.calibratedKnotCm * 10, 2)} mm knots`}</span>
          </div>
          <div data-testid="answer-length">
            <small>{fa ? 'طول بافته‌شده' : 'Woven length'}</small>
            <b dir="ltr">{n(plan.wovenLengthCm, 1)} cm</b>
            <span>{n(plan.rows)} {fa ? 'رج' : 'rows'} · {n(plan.knots)} {fa ? 'گره' : 'knots'}{plan.wovenLengthCm > plan.requestedWovenLengthCm + 0.2 ? (fa ? ' (طول نقش بیشتر شد)' : ' (motif is longer)') : ''}</span>
          </div>
          <div data-testid="answer-fit">
            <small>{fa ? 'تناسب با مچ' : 'Wrist fit'}</small>
            <b dir="ltr">{n(Math.abs(plan.closureGapCm), 1)} cm</b>
            <span>{plan.closureGapCm < 0 ? (fa ? 'همپوشانی بسته' : 'closure overlap') : (fa ? 'فاصله بسته شدن' : 'closure gap')} · {fa ? 'قابل پوشیدن' : 'wearable'} {n(plan.wearableCircumferenceCm, 1)} cm</span>
          </div>
        </div>
        <DimensionDiagram plan={plan} lang={lang} n={n} />
      </div>

      {!compact && <div className="planner-pattern-answer" data-testid="planner-pattern-answer">
        <b>{fa ? 'بهترین نقش در این عرض:' : 'Best pattern at this width:'}</b>{' '}
        <span>{hasImage
          ? (patternHint ?? (fa ? `طرح روی همین ${n(plan.baseStrings)} نخ پایه ساخته می‌شود؛ عرض دستبند بیشتر نمی‌شود.` : `Converted on exactly ${n(plan.baseStrings)} base strings; the bracelet width is never forced wider.`))
          : (fa ? `تصویرت را اضافه کن؛ دقیقاً برای ${n(plan.baseStrings)} نخ پایه (${n(plan.achievableWidthCm, 1)} سانتی‌متر) تبدیل می‌شود و عرض را بیشتر نمی‌کنیم.` : `Add your picture — it will be converted for exactly ${n(plan.baseStrings)} base strings (${n(plan.achievableWidthCm, 1)} cm), never forced wider.`)}</span>
      </div>}
      {widthNote && <p className="width-check-note" data-testid="planner-width-note">{widthNote}</p>}

      <div className="planner-threads" data-testid="planner-threads">
        <div className="planner-thread-head">
          <b>{fa ? 'برای بافت چه نخ‌هایی آماده کنی؟' : 'Exactly what threads to prepare'}</b>
          <span>{plan.hasMotif ? (fa ? 'از نقشه واقعی همین الگو' : 'from this pattern’s real plan') : (fa ? 'پیش‌نمایش باند ساده؛ با افزودن تصویر رنگ‌ها به‌روز می‌شوند' : 'plain-band preview; colours update when you add a picture')}</span>
        </div>
        <ul className="planner-thread-list">
          <li data-testid="planner-base-thread">
            <i className="thread-swatch base" style={{ background: '#d9b99b' }} />
            <div>
              <b>{fa ? 'نخ‌های پایه' : 'Base threads'}</b>
              <small>{fa ? 'برش عملی' : 'Practical cut'}: <span dir="ltr">{n(practical.base.count)} × {n(practical.base.cutEachCm)} cm</span>{plan.closure === 'sliding' ? (fa ? ' + نخ گره کشویی' : ' + sliding-knot thread') : ''}</small>
            </div>
            <strong dir="ltr">{n(practical.base.totalCm)} cm</strong>
          </li>
          {practical.working.map((t, idx) => {
            const threadHex = plan.palette[t.color] ?? '#888888';
            return (
              <li key={idx} data-testid={'planner-thread-' + idx}>
                <i className="thread-swatch" style={{ background: threadHex }} />
                <div>
                  <b>{fa ? `نخ گره‌زن ${colorName(threadHex, lang)}` : `Working thread — ${colorName(threadHex, lang)}`}</b>
                  {compact ? (
                    <small>{t.pieces > 1
                      ? (fa ? `${n(t.startEachCm)} cm × ${n(t.pieces)} تکه` : `${n(t.startEachCm)} cm × ${n(t.pieces)} pieces`)
                      : (fa ? `یک تکه ${n(t.startEachCm)} cm` : `one piece, ${n(t.startEachCm)} cm`)}</small>
                  ) : (
                    <>
                      <small>
                        {fa ? 'مصرف تخمینی' : 'Estimated need'}: <span dir="ltr">{n(t.estimatedNeedCm)} cm</span>
                        {' · '}
                        {t.pieces > 1
                          ? (fa ? `شروع عملی: ${n(t.pieces)} × ${n(t.startEachCm)} cm` : `practical start: ${n(t.pieces)} × ${n(t.startEachCm)} cm`)
                          : (fa ? `یک تکه ${n(t.startEachCm)} cm` : `one piece, ${n(t.startEachCm)} cm`)}
                      </small>
                      {t.pieces > 1 && <small className="thread-join-hint">{fa ? `شامل ${n(t.joinAllowanceCm)} cm اضافه برای اتصال (۶ cm هم‌پوشانی در هر اتصال)` : `includes ${n(t.joinAllowanceCm)} cm join allowance (6 cm overlap per join)`}</small>}
                    </>
                  )}
                </div>
                <strong dir="ltr">{n(t.practicalCutCm)} cm</strong>
              </li>
            );
          })}
        </ul>
        <p className="muted small" data-testid="planner-distinction">
          {compact
            ? (fa
              ? `برش عملی ${n(plan.practicalTotalM, 1)} متر · مصرف تخمینی ${n(plan.totalThreadM, 1)} متر؛ تخمینی تا کالیبره با نمونه.`
              : `Practical cut ${n(plan.practicalTotalM, 1)} m · estimated need ${n(plan.totalThreadM, 1)} m; estimates until calibrated with a sample.`)
            : (fa
              ? `جمع تخمینی مصرف ${n(plan.totalThreadM, 1)} متر (با ۱۵٪ حاشیه اطمینان)؛ برش عملی ${n(plan.practicalTotalM, 1)} متر شامل گرد کردن، دنباله‌ها و ${n(plan.joinAllowanceCm)} cm اضافه اتصال. این‌ها تخمین‌اند تا با نمونه واقعی کالیبره شوند.`
              : `Estimated consumption ${n(plan.totalThreadM, 1)} m (includes 15% safety); practical cutting total ${n(plan.practicalTotalM, 1)} m includes rounding, closure tails and ${n(plan.joinAllowanceCm)} cm join allowance. These remain estimates until checked with a real sample.`)}
        </p>
      </div>

      <details className="planner-details" data-testid="planner-details">
        <summary>{fa ? 'محاسبات کامل و جزئیات فنی' : 'All calculations & technical details'}</summary>
        <div className="planner-technical-grid">
          {[
            [fa ? 'عرض درخواستی' : 'Requested width', `${n(plan.requestedWidthCm, 1)} cm`],
            [fa ? 'عرض قابل ساخت' : 'Achievable width', `${n(plan.achievableWidthCm, 1)} cm`],
            [fa ? 'اندازه گره' : 'Knot size', `${n(plan.calibratedKnotCm * 10, 2)} × ${n(plan.calibratedRowCm * 10, 2)} mm`],
            [fa ? 'نخ پایه' : 'Base strings', n(plan.baseStrings)],
            [fa ? 'دور مچ' : 'Wrist circumference', `${n(plan.wristCm, 1)} cm`],
            [fa ? 'لقی انتخابی' : 'Fit allowance', `${n(plan.fitAllowanceCm, 1)} cm`],
            [fa ? 'دور قابل پوشیدن' : 'Wearable circumference', `${n(plan.wearableCircumferenceCm, 1)} cm`],
            [fa ? 'طول درخواستی' : 'Desired woven length', `${n(plan.requestedWovenLengthCm, 1)} cm`],
            [fa ? 'طول واقعی بافت' : 'Actual woven length', `${n(plan.wovenLengthCm, 1)} cm`],
            [fa ? 'رج‌ها و گره‌ها' : 'Rows & knots', `${n(plan.rows)} / ${n(plan.knots)}`],
            [fa ? 'ابعاد نقش' : 'Motif dimensions', `${n(plan.motifWidthCm, 1)} × ${n(plan.motifLengthCm, 1)} cm`],
            [fa ? 'تکرار نقش' : 'Motif repeats', n(plan.motifRepeats)],
            [fa ? 'فاصله تکرار' : 'Repeat gap', `${n(plan.repeatGapCm, 1)} cm`],
            [fa ? 'فاصله بستن' : 'Closure gap', `${n(Math.max(0, plan.closureGapCm), 1)} cm`],
            [fa ? 'دنباله بند (تخمینی)' : 'Loose tie tails (est.)', `${n(plan.closureTieCm, 1)} cm`],
            [fa ? 'طول کل خوابیده' : 'Total laid-flat length', `${n(plan.totalFlatLengthCm, 1)} cm`],
            [fa ? 'مصرف تخمینی کل' : 'Estimated consumption', `${n(plan.totalThreadM, 2)} m`],
            [fa ? 'برش عملی کل' : 'Practical cutting total', `${n(plan.practicalTotalM, 2)} m`],
            [fa ? 'اضافه اتصال' : 'Join allowance', `${n(plan.joinAllowanceCm)} cm`],
          ].map(([label, value]) => (
            <span key={label}><small>{label}</small><b dir="ltr">{value}</b></span>
          ))}
        </div>
        <p className="muted small">{plan.estimated
          ? (fa ? 'این اعداد تخمینی‌اند؛ برای دقت بیشتر یک نمونه کوچک بباف و کالیبره کن.' : 'These numbers are estimates; weave a small sample and calibrate for accuracy.')
          : (fa ? 'محاسبه بر اساس نمونه بافته‌شده تو است.' : 'Calculated using your woven-sample calibration.')}</p>
      </details>

      <details className="planner-details planner-fit-details" data-testid="planner-advanced">
        <summary>{fa ? 'بستن، لقی و ضخامت نخ (کالیبراسیون)' : 'Closure, fit allowance & thread calibration (optional)'}</summary>
        <div className="planner-adv-grid">
          <div>
            <span className="field-label">{fa ? 'نوع بستن' : 'Closure'}</span>
            <Seg value={closure} onChange={(v) => onClosure(v)}
              options={[
                { v: 'braids', l: fa ? 'بند بافته' : 'Braided ties' },
                { v: 'loop', l: fa ? 'حلقه و گره' : 'Loop & knot' },
                { v: 'sliding', l: fa ? 'گره کشویی' : 'Sliding knot' },
              ]}
              label={fa ? 'نوع بستن' : 'Closure'} />
            <p className="muted small">{fa ? `فاصله بستن: ${n(CLOSURE_GAP_CM[closure], 1)} cm · دنباله‌ها جدا از طول بافته‌شده‌اند.` : `Closure gap: ${n(CLOSURE_GAP_CM[closure], 1)} cm · loose ties are counted separately from woven length.`}</p>
          </div>
          <label className="planner-adv-field">
            <span>{fa ? 'لقی اضافه (سانتی‌متر)' : 'Fit allowance (cm)'}</span>
            <input type="number" inputMode="decimal" min={0} max={4} step={0.5} value={fitAllowanceCm} data-testid="planner-allowance"
              onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v >= 0 && v <= 4) onFitAllowance(v); }} />
            <small className="muted">{fa ? 'پیش‌فرض ۱ cm؛ برای مچ شل‌تر یا گره‌های ضخیم‌تر بیشتر کن.' : 'Default 1 cm; increase for a looser fit or bulkier knots.'}</small>
          </label>
          <div>
            <span className="field-label">{fa ? 'ضخامت نخ' : 'Thread thickness'}</span>
            <Seg value={thread} onChange={(v) => onThread(v)}
              options={[
                { v: 'fine', l: fa ? 'نازک' : 'Fine' },
                { v: 'standard', l: fa ? 'متوسط' : 'Standard' },
                { v: 'thick', l: fa ? 'ضخیم' : 'Thick' },
              ]}
              label={fa ? 'ضخامت نخ' : 'Thread thickness'} />
            <div className="planner-cal-row">
              <span className="muted small">{fa ? `گره ${n(plan.calibratedKnotCm * 10, 2)} × ${n(plan.calibratedRowCm * 10, 2)} mm` : `Knot ${n(plan.calibratedKnotCm * 10, 2)} × ${n(plan.calibratedRowCm * 10, 2)} mm`}</span>
              <Btn small kind="ghost" icon="ruler" onClick={onCalibrate} data-testid="planner-calibrate">{fa ? 'کالیبره با نمونه بافت' : 'Calibrate from a sample'}</Btn>
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}
