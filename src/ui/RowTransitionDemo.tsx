// Project-specific row transition demonstration: the completed last knot of
// the previous row, the working-thread side, the direction reversal and the
// exact first base of the current row. Physical left/right stay LTR diagram
// coordinates in every language.
import React from 'react';
import type { Plan } from '../core/types';
import { rowTransitionContext, threadLetter } from '../core/instruction-model';
import { BaseNumberBadge, DIAGRAM, KnotBead, ThreadStroke, threadPaint } from './Instructional';

export function RowTransitionDemo({ plan, ki, lang, compact = false }: { plan: Plan; ki: number; lang: 'en' | 'fa'; compact?: boolean }) {
  const fa = lang === 'fa';
  const ctx = rowTransitionContext(plan, ki);
  const k = plan.knots[ki];
  const workingColor = plan.palette[k.color] ?? '#888888';
  const baseColor = plan.palette[plan.baseColor] ?? '#e8d3b0';
  const prevColor = plan.palette[(ctx.lastKnot?.color ?? k.color)] ?? workingColor;
  const basePaint = threadPaint(baseColor);
  const colsShown = Math.min(plan.cols, 8);
  const colW = 42;
  const left = 78;
  const width = Math.max(372, left + (colsShown - 1) * colW + 38);
  const height = ctx.previousRow != null ? 244 : 190;
  const x = (col: number) => left + (Math.min(colsShown, col) - 1) * colW;
  const startBase = ctx.startBase;
  const prevBase = ctx.previousLastBase ?? startBase;
  const directionText = (d: 'L' | 'R') => d === 'R' ? (fa ? 'چپ به راست →' : 'left to right →') : (fa ? 'راست به چپ ←' : 'right to left ←');
  const shortDir = (d: 'L' | 'R') => d === 'R' ? '→' : '←';
  const heading = ctx.previousRow == null
    ? (fa ? `شروع رج ۱ از ${directionText(ctx.dir)}` : `Start row 1: ${directionText(ctx.dir)}`)
    : (fa
        ? `رج ${ctx.previousRow} → رج ${ctx.row}${ctx.reverses ? ' — جهت برمی‌گردد' : ''}`
        : `Row ${ctx.previousRow} → row ${ctx.row}${ctx.reverses ? ' — direction reverses' : ''}`);
  const expected = ctx.previousRow == null
    ? (fa
        ? `نخ پایه ${startBase} با نخ ${threadLetter(k.color)} اولین گره را می‌گیرد؛ بعد به ترتیب تا نخ پایه ${ctx.lastBase} برو.`
        : `Base ${startBase} receives the first knot with thread ${threadLetter(k.color)}; then work in order toward base ${ctx.lastBase}.`)
    : (fa
        ? `آخرین گره رج ${ctx.previousRow} روی نخ پایه ${prevBase} کامل شده است. نخ ${threadLetter(k.color)} سمت ${ctx.sideAfter === 'left' ? 'چپ' : 'راست'} آن است؛ حالا رج ${ctx.row} از نخ پایه ${startBase} و ${directionText(ctx.dir)} شروع می‌شود.`
        : `The last knot of row ${ctx.previousRow} on base ${prevBase} is complete. Your working thread is on its ${ctx.sideAfter}. Now start row ${ctx.row} on base ${startBase}, ${directionText(ctx.dir)}.`);
  const dirArrow = (y: number, dir: 'L' | 'R', muted = false) => {
    const x1 = dir === 'R' ? left : left + (colsShown - 1) * colW;
    const x2 = dir === 'R' ? left + (colsShown - 1) * colW : left;
    return <g opacity={muted ? 0.6 : 1}>
      <line x1={x1} y1={y} x2={x2} y2={y} stroke={DIAGRAM.accent} strokeWidth="2.8" markerEnd="url(#rt-arrow)" strokeDasharray={muted ? '5 4' : undefined} />
    </g>;
  };
  const pill = (cx: number, top: number, w: number, text: string, accent = false) => {
    const c = Math.max(w / 2 + 6, Math.min(width - w / 2 - 6, cx));
    return <g>
      <rect x={c - w / 2} y={top} width={w} height="22" rx="11" fill={accent ? DIAGRAM.accentSoft : DIAGRAM.paper} stroke={DIAGRAM.line} />
      <text x={c} y={top + 15} textAnchor="middle" fontSize="10.5" fontWeight="800" fill={DIAGRAM.ink}>{text}</text>
    </g>;
  };
  return (
    <section className={`row-transition${compact ? ' compact' : ''}`} data-testid="row-transition-demo" data-row={ctx.row} data-previous-row={ctx.previousRow ?? ''} data-reverses={ctx.reverses ? '1' : '0'} data-start-base={startBase} data-previous-last-base={ctx.previousLastBase ?? ''}>
      <div className="row-transition-head">
        <span className="studio-eyebrow">{ctx.previousRow == null ? (fa ? 'شروع رج' : 'ROW START') : (fa ? 'انتقال رج' : 'ROW TRANSITION')}</span>
        <b>{heading}</b>
      </div>
      <div className="row-transition-scroll" dir="ltr">
        <svg className="row-transition-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={heading} style={{ direction: 'ltr', background: DIAGRAM.bg }}>
          <rect x="1" y="1" width={width - 2} height={height - 2} rx="13" fill={DIAGRAM.bg} />
          {Array.from({ length: colsShown }, (_, c) => {
            const activeBase = c + 1 === startBase;
            return <g key={c}>
              {activeBase && <rect x={x(c + 1) - 15} y="26" width="30" height={height - 58} rx="10" fill={DIAGRAM.goldSoft} opacity="0.9" />}
              <line x1={x(c + 1)} y1="28" x2={x(c + 1)} y2={height - 34} stroke={basePaint.halo} strokeWidth="8" strokeLinecap="round" />
              <line x1={x(c + 1)} y1="28" x2={x(c + 1)} y2={height - 34} stroke={baseColor} strokeWidth="4.5" strokeLinecap="round" />
              <BaseNumberBadge x={x(c + 1)} y={height - 18} n={c + 1} active={activeBase} fa={fa} />
            </g>;
          })}
          {plan.cols > colsShown && <text x={width - 10} y={height - 14} textAnchor="end" fontSize="10" fontWeight="700" fill={DIAGRAM.muted}>+{plan.cols - colsShown}</text>}

          {ctx.previousRow == null ? (
            <g>
              <text x="8" y="20" fontSize="10" fontWeight="800" fill={DIAGRAM.muted}>{fa ? `رج ۱ ${shortDir(ctx.dir)}` : `row 1 ${shortDir(ctx.dir)}`}</text>
              <KnotBead cx={x(startBase)} cy={70} rx={17} ry={13} color={workingColor} state="current" label={threadLetter(k.color)} tilt={k.dir === 'R' ? -14 : 14} />
              <ThreadStroke d={`M${x(startBase) + (ctx.sideBefore === 'left' ? -colW * 1.1 : colW * 1.1)} 84 Q${x(startBase) + (ctx.sideBefore === 'left' ? -28 : 28)} 42 ${x(startBase) + (ctx.sideBefore === 'left' ? -16 : 16)} 68`} color={workingColor} width={6} />
              {dirArrow(96, ctx.dir, true)}
              <text x={Math.max(left + 8, x(startBase) + (ctx.sideBefore === 'left' ? 16 : -16))} y={120} textAnchor="middle" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `گره ۱ روی پایه ${startBase}` : `knot 1 on base ${startBase}`}</text>
              {pill(width / 2, 128, Math.min(width - 20, 236), fa ? `نخ ${threadLetter(k.color)} از سمت ${ctx.sideBefore === 'left' ? 'چپ' : 'راست'} می‌آید` : `thread ${threadLetter(k.color)} comes from the ${ctx.sideBefore}`)}
            </g>
          ) : (
            <g>
              {/* previous row completion */}
              <text x="8" y="20" fontSize="10" fontWeight="800" fill={DIAGRAM.muted}>{fa ? `رج ${ctx.previousRow} ${shortDir(ctx.previousDir ?? ctx.dir)}` : `row ${ctx.previousRow} ${shortDir(ctx.previousDir ?? ctx.dir)}`}</text>
              <KnotBead cx={x(prevBase)} cy={60} rx={17} ry={13} color={prevColor} state="done" label="✓" tilt={ctx.previousDir === 'R' ? -14 : 14} />
              <ThreadStroke d={`M${x(prevBase) + (ctx.sideAfter === 'right' ? 15 : -15)} 62 Q${x(prevBase) + (ctx.sideAfter === 'right' ? 34 : -34)} 118 ${x(startBase) + (ctx.dir === 'R' ? -24 : 24)} 142 Q${x(startBase)} 150 ${x(startBase)} 158`} color={workingColor} width={6} />
              {pill(x(prevBase), 80, 186, fa ? `آخرین گره رج ${ctx.previousRow} کامل` : `last knot of row ${ctx.previousRow} done`)}
              {pill(x(prevBase), 105, 186, fa ? `نخ ${threadLetter(k.color)} سمت ${ctx.sideAfter === 'left' ? 'چپ' : 'راست'}` : `thread ${threadLetter(k.color)} on the ${ctx.sideAfter}`)}
              {/* current row start */}
              <text x="8" y="132" fontSize="10" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `رج ${ctx.row} ${shortDir(ctx.dir)}` : `row ${ctx.row} ${shortDir(ctx.dir)}`}</text>
              {dirArrow(129, ctx.dir, true)}
              <KnotBead cx={x(startBase)} cy={168} rx={17} ry={13} color={workingColor} state="current" label={threadLetter(k.color)} tilt={k.dir === 'R' ? -14 : 14} />
              {pill(x(startBase), 190, 196, fa ? `شروع رج ${ctx.row} روی پایه ${startBase}` : `start row ${ctx.row} on base ${startBase}`, true)}
              {ctx.reverses && <g>
                <path d={`M${width - 36} 148 C${width - 14} 148 ${width - 14} 174 ${width - 36} 174`} fill="none" stroke={DIAGRAM.accent} strokeWidth="3" markerEnd="url(#rt-arrow)" />
                <text x={width - 24} y="187" textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.accent}>{fa ? 'برگشت' : 'TURN'}</text>
              </g>}
            </g>
          )}
          <defs><marker id="rt-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto"><path d="M0 0 10 5 0 10z" fill={DIAGRAM.accent} /></marker></defs>
        </svg>
      </div>
      <p className={`row-transition-expected${compact ? ' sr-only' : ''}`} data-testid="row-transition-expected">{expected}</p>
      {ctx.previousRow != null && plan.straightEdges && !compact && <p className="row-transition-edge">{fa
        ? `لبه صاف: گره لبه روی نخ پایه ${startBase} را جا نینداز؛ جا انداختنش رج‌ها را کج می‌کند.`
        : `Straight edge: do not skip the edge knot on base ${startBase}; skipping it makes the rows curve.`}</p>}
    </section>
  );
}
