// Shared instructional visual language: neutral light diagram paper in every
// theme, contrast halos around every thread colour, numbered base strings,
// real-plan pattern overviews and project-specific knot context.
import React, { useEffect, useRef } from 'react';
import { contrastRatio, relLuminance, shade, hexToRgb } from '../core/color';
import type { Motif, Plan, WeaveGrid } from '../core/types';
import { knotThreadContext, threadLetter, type InactiveThreadState, type KnotThreadContext } from '../core/instruction-model';

export const DIAGRAM = {
  bg: '#f7f0e4',
  paper: '#fffaf1',
  ink: '#2b2119',
  muted: '#6b5a4c',
  line: '#d2c3b0',
  accent: '#a85424',
  accentSoft: '#f1dfc9',
  ok: '#3f7654',
  okSoft: '#dfeade',
  gold: '#b77a20',
  goldSoft: '#f6e8c9',
};

export interface ThreadPaint {
  color: string;
  halo: string;
  ink: string;
  sheen: string;
  dark: string;
  light: boolean;
}

/** Contrast-casing for a real thread colour. The inner stroke stays the exact
 * project colour; only the halo/highlight adapt so black, white and near-theme
 * threads remain visible on the neutral diagram paper and in dark mode. */
export function threadPaint(hex: string): ThreadPaint {
  const lum = relLuminance(hex);
  const light = lum < 0.32;
  return {
    color: hex,
    halo: light ? '#fff9ee' : '#33241a',
    ink: contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#1c1410') ? '#ffffff' : '#1c1410',
    sheen: light ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.48)',
    dark: shade(hex, -0.09),
    light,
  };
}

export function ThreadStroke({ d, color, width = 9, opacity = 1, behind = false, dash, halo = true }: {
  d: string;
  color: string;
  width?: number;
  opacity?: number;
  behind?: boolean;
  dash?: string;
  halo?: boolean;
}) {
  const p = threadPaint(color);
  return <g opacity={opacity} className={behind ? 'thread-behind' : 'thread-front'}>
    {halo && <path d={d} fill="none" stroke={p.halo} strokeWidth={width + 5} strokeLinecap="round" strokeLinejoin="round" opacity={behind ? 0.72 : 0.98} />}
    <path d={d} fill="none" stroke={behind ? p.dark : p.color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dash} />
    <path d={d} fill="none" stroke={p.sheen} strokeWidth={Math.max(1.2, width * 0.22)} strokeLinecap="round" strokeDasharray="4 5" opacity={behind ? 0.35 : 0.72} />
  </g>;
}

export function ThreadChip({ color, label, state = 'active', small = false }: {
  color: string;
  label: string;
  state?: 'active' | 'inactive' | 'trapped' | 'finished' | 'base';
  small?: boolean;
}) {
  const p = threadPaint(color);
  return <span className={`thread-chip ${state}${small ? ' small' : ''}`}>
    <i style={{ background: color, boxShadow: `0 0 0 2px ${p.halo}, 0 0 0 3px ${DIAGRAM.line}` }} aria-hidden="true" />
    <span>{label}</span>
  </span>;
}

export function DiagramLegend({ items }: { items: { color?: string; label: string; kind?: string }[] }) {
  return <div className="instruction-legend">
    {items.map((it, i) => <span key={i} className={it.kind || ''}>
      {it.color ? <i style={{ background: it.color, boxShadow: `0 0 0 2px ${threadPaint(it.color).halo}, 0 0 0 3px ${DIAGRAM.line}` }} /> : <b />}
      {it.label}
    </span>)}
  </div>;
}

export function ViewBadge({ view, fa }: { view: 'front' | 'back'; fa: boolean }) {
  return <span className={`view-badge ${view}`} data-testid="instruction-view-badge">
    {view === 'front'
      ? (fa ? 'نمای رو — همان‌طور که کار را می‌بینی' : 'FRONT — facing you')
      : (fa ? 'نمای پشت — پشت نخ‌های پایه' : 'BACK — behind the base strings')}
  </span>;
}

export function KnotBead({ cx, cy, rx = 14, ry = 11, color, state = 'done', label, tilt = 0 }: {
  cx: number; cy: number; rx?: number; ry?: number; color: string;
  state?: 'done' | 'current' | 'remaining'; label?: string; tilt?: number;
}) {
  const p = threadPaint(color);
  if (state === 'remaining') {
    return <g className="knot-remaining" opacity="0.7">
      <rect x={cx - rx} y={cy - ry} width={rx * 2} height={ry * 2} rx={Math.min(rx, ry) * 0.55}
        fill={color} fillOpacity="0.13" stroke={p.halo} strokeWidth="4" strokeDasharray="3 3" />
      <rect x={cx - rx} y={cy - ry} width={rx * 2} height={ry * 2} rx={Math.min(rx, ry) * 0.55}
        fill="none" stroke={p.dark} strokeWidth="1.3" strokeDasharray="3 3" />
    </g>;
  }
  return <g transform={`rotate(${tilt} ${cx} ${cy})`} className={`knot-bead ${state}`}>
    {state === 'current' && <rect x={cx - rx - 5} y={cy - ry - 5} width={(rx + 5) * 2} height={(ry + 5) * 2} rx={(ry + 5) * 0.8} fill="none" stroke={DIAGRAM.accent} strokeWidth="2.6" strokeDasharray="5 3" />}
    <ellipse cx={cx} cy={cy + 1.6} rx={rx + 1.2} ry={ry + 1.2} fill={p.halo} />
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={color} stroke={p.dark} strokeWidth="1.1" />
    <path d={`M${cx - rx * 0.58} ${cy - ry * 0.15} Q${cx} ${cy - ry * 0.86} ${cx + rx * 0.58} ${cy - ry * 0.15}`} fill="none" stroke={p.sheen} strokeWidth={Math.max(1.2, rx * 0.16)} strokeLinecap="round" />
    <path d={`M${cx - rx * 0.45} ${cy + ry * 0.5} Q${cx} ${cy + ry * 0.82} ${cx + rx * 0.45} ${cy + ry * 0.5}`} fill="none" stroke="rgba(0,0,0,.18)" strokeWidth={Math.max(1, rx * 0.1)} strokeLinecap="round" />
    {label && <text x={cx} y={cy + 4} textAnchor="middle" fontSize={Math.max(8, ry * 0.82)} fontWeight="800" fill={p.ink} style={{ pointerEvents: 'none' }}>{label}</text>}
  </g>;
}

export function BaseNumberBadge({ x, y, n, active = false, fa }: { x: number; y: number; n: number; active?: boolean; fa: boolean }) {
  void fa;
  return <g>
    <circle cx={x} cy={y} r="10.5" fill={active ? DIAGRAM.accent : DIAGRAM.paper} stroke={active ? DIAGRAM.accent : DIAGRAM.line} strokeWidth="1.2" />
    <text x={x} y={y + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={active ? '#fff' : DIAGRAM.ink}>{n}</text>
  </g>;
}

/** Miniature, project-specific overview of the whole bracelet. Rows run left to
 * right so long patterns stay short enough to fit beside the threads. */
export function BraceletOverview({ plan, grid, ki, done = false, onJump, testIdPrefix = 'mini-cell-', label, fa = false }: {
  plan: Plan; grid: WeaveGrid; ki: number; done?: boolean; onJump?: (i: number) => void;
  testIdPrefix?: string; label?: string; fa?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const current = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, ki))];
  const byCell = new Map<number, number>();
  for (const k of plan.knots) byCell.set((k.row - 1) * plan.cols + (k.col - 1), k.i);
  const cellColor = (row: number, col: number) => {
    const idx = byCell.get((row - 1) * plan.cols + (col - 1));
    if (idx == null) return grid.palette[0] ?? '#888888';
    const cellIndex = row * grid.cols + col;
    const paletteIndex = grid.cells[cellIndex] ?? 0;
    return grid.palette[paletteIndex] ?? plan.palette[0] ?? '#888888';
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const row = done ? plan.rows - 1 : current ? current.row - 1 : 0;
    const target = el.querySelector<HTMLElement>(`[data-row="${row}"]`);
    if (target) el.scrollLeft = Math.max(0, target.offsetLeft - el.clientWidth / 2 + 5);
  }, [ki, done, plan.rows, plan.cols]);
  return <div className="bracelet-overview-wrap" data-testid="bracelet-overview">
    <div className="bracelet-overview-head">
      <b>{label ?? (fa ? 'دستبند تو — کل نقش' : 'Your bracelet — full pattern')}</b>
      <small>{fa ? 'هر ستون یک رج؛ ضربه بزن تا همان گره باز شود' : 'Each column is one row; tap a knot to inspect it'}</small>
    </div>
    <div className="bracelet-overview-scroll" ref={scrollRef} dir="ltr">
      <div className="bracelet-overview" role="grid" aria-label={fa ? 'نمای کلی نقش دستبند' : 'Full bracelet pattern overview'}
        style={{ gridAutoFlow: 'column', gridTemplateColumns: `repeat(${plan.rows}, 7px)`, gridTemplateRows: `repeat(${plan.cols}, 7px)` }}>
        {Array.from({ length: plan.rows }, (_, row) => Array.from({ length: plan.cols }, (_, col) => {
          const idx = byCell.get(row * plan.cols + col);
          if (idx == null) return <span key={`${row}-${col}`} className="bo-cell empty" />;
          const state = done || idx < ki ? 'woven' : idx === ki && !done ? 'current' : 'remaining';
          const color = cellColor(row + 1, col + 1);
          const k = plan.knots[idx];
          const isSwitch = k.firstUse || k.colorChange || k.tuckPrevious !== undefined;
          const aria = fa ? `رج ${k.row}، گره ${k.pos}، گره کلی ${idx + 1}` : `Row ${k.row}, knot ${k.pos}, overall knot ${idx + 1}`;
          const style = { ['--cell-color' as any]: color, background: state === 'remaining' ? `color-mix(in srgb, ${color} 22%, transparent)` : color };
          return onJump
            ? <button key={idx} type="button" role="gridcell" aria-label={aria} data-testid={`${testIdPrefix}${idx}`} data-row={row} data-col={col} data-knot={idx}
                className={`bo-cell ${state}${isSwitch ? ' switch' : ''}`} style={style} onClick={() => onJump(idx)} />
            : <span key={idx} role="gridcell" aria-label={aria} data-testid={`${testIdPrefix}${idx}`} data-row={row} data-col={col} data-knot={idx}
                className={`bo-cell ${state}${isSwitch ? ' switch' : ''}`} style={style} />;
        }))}
      </div>
    </div>
    <div className="bracelet-overview-legend">
      <span><i className="bo-key woven" />{fa ? 'بافته‌شده' : 'Woven'}</span>
      <span><i className="bo-key current" />{fa ? 'گره فعلی' : 'Current knot'}</span>
      <span><i className="bo-key remaining" />{fa ? 'باقی‌مانده' : 'Not woven yet'}</span>
      <span><i className="bo-key sw" />{fa ? 'تعویض رنگ' : 'Colour change'}</span>
    </div>
  </div>;
}

/** Detailed local view of the current row and its neighbours, built from the
 * actual pattern, progress and active/inactive threads. */
export function LocalBraceletView({ plan, grid, ki, done = false, compact = false, fa = false }: {
  plan: Plan; grid: WeaveGrid; ki: number; done?: boolean; compact?: boolean; fa?: boolean;
}) {
  const k = plan.knots[Math.max(0, Math.min(plan.knots.length - 1, ki))];
  if (!k) return null;
  const ctx = knotThreadContext(plan, ki);
  const rowsAll = Array.from({ length: plan.rows }, (_, i) => i);
  const currentRow = k.row - 1;
  const shownRows = compact ? [currentRow] : rowsAll.slice(Math.max(0, currentRow - 1), Math.min(plan.rows, currentRow + 2));
  const cols = plan.cols;
  const colW = Math.max(34, Math.min(48, 420 / Math.max(1, cols)));
  const rowH = compact ? 46 : 50;
  const top = 28, left = 34, right = 20, bottom = 34;
  const width = left + cols * colW + right;
  const height = top + shownRows.length * rowH + bottom;
  const cx = (col: number) => left + (col - 1) * colW + colW / 2;
  const cy = (rowIndex: number) => top + (rowIndex - shownRows[0]) * rowH + rowH / 2;
  const currentX = cx(k.col), currentY = cy(currentRow);
  const activeColor = plan.palette[k.color] ?? '#888888';
  const baseColor = plan.palette[plan.baseColor] ?? '#e8d3b0';
  // Actual working-thread approach from the side recorded by the engine.
  const side = ctx?.active.sideBefore ?? 'left';
  const startX = side === 'left' ? Math.max(8, currentX - colW * 1.35) : Math.min(width - 8, currentX + colW * 1.35);
  const startY = currentY - rowH * 0.22;
  const approach = `M${startX} ${startY} Q${(startX + currentX) / 2} ${currentY - rowH * 0.42} ${currentX} ${currentY}`;
  const direction = k.dir === 'R' ? (fa ? 'چپ به راست →' : 'left to right →') : (fa ? 'راست به چپ ←' : 'right to left ←');
  return <div className="local-bracelet-wrap" data-testid="local-bracelet-view">
    <div className="local-bracelet-head">
      <b>{fa ? 'جای این گره روی دستبند' : 'Where this knot sits on your bracelet'}</b>
      <small>{fa ? `رج ${k.row} از ${plan.rows} · ${direction}` : `Row ${k.row} of ${plan.rows} · ${direction}`}</small>
    </div>
    <div className="local-bracelet-scroll" dir="ltr">
      <svg viewBox={`0 0 ${width} ${height}`} className="local-bracelet-svg" role="img"
        aria-label={fa ? `نمای محلی دستبند: رج ${k.row}، گره ${k.pos}، نخ پایه ${k.col}` : `Local bracelet view: row ${k.row}, knot ${k.pos}, base string ${k.col}`}
        style={{ minWidth: Math.min(width, 720), background: DIAGRAM.bg }}>
        {/* current row band */}
        <rect x={left - 10} y={cy(currentRow) - rowH / 2 + 3} width={cols * colW + 16} height={rowH - 6} rx="11" fill={DIAGRAM.accentSoft} opacity="0.7" />
        {/* base strings */}
        {Array.from({ length: cols }, (_, c) => {
          const x = cx(c + 1);
          const activeBase = c + 1 === k.col;
          const pb = threadPaint(baseColor);
          return <g key={c}>
            {activeBase && <rect x={x - 13} y={top - 6} width="26" height={height - top - 18} rx="9" fill={DIAGRAM.goldSoft} opacity="0.85" />}
            <line x1={x} y1={top} x2={x} y2={height - bottom + 4} stroke={pb.halo} strokeWidth="9" strokeLinecap="round" opacity="0.9" />
            <line x1={x} y1={top} x2={x} y2={height - bottom + 4} stroke={baseColor} strokeWidth="5.5" strokeLinecap="round" />
            <line x1={x} y1={top} x2={x} y2={height - bottom + 4} stroke="rgba(255,255,255,.35)" strokeWidth="1.2" strokeDasharray="4 5" />
            <BaseNumberBadge x={x} y={height - 14} n={c + 1} active={activeBase} fa={fa} />
          </g>;
        })}
        {/* knots in the local rows */}
        {shownRows.map((rowIndex) => Array.from({ length: cols }, (_, c) => {
          const idx = plan.knots[(plan.rowStart[rowIndex] ?? 0) + c];
          if (!idx) return null;
          const cellIndex = (idx.row - 1) * grid.cols + (idx.col - 1);
          const color = grid.palette[grid.cells[cellIndex] ?? 0] ?? activeColor;
          const x = cx(idx.col), y = cy(rowIndex);
          const state = done || idx.i < ki ? 'done' : idx.i === ki ? 'current' : 'remaining';
          const isSwitch = idx.firstUse || idx.colorChange || idx.tuckPrevious !== undefined;
          return <g key={idx.i}>
            <KnotBead cx={x} cy={y} rx={Math.min(14, colW * 0.31)} ry={10.5} color={color} state={state}
              label={state === 'current' ? threadLetter(idx.color) : state === 'done' ? '✓' : undefined}
              tilt={idx.dir === 'R' ? -16 : 16} />
            {isSwitch && state !== 'remaining' && <circle cx={x + 10} cy={y - 10} r="3.4" fill={DIAGRAM.gold} stroke={DIAGRAM.paper} strokeWidth="1.2" />}
          </g>;
        }))}
        {/* active working thread coming in from its physical side */}
        {!done && <g>
          <ThreadStroke d={approach} color={activeColor} width={7} />
          <circle cx={currentX} cy={currentY} r="4.2" fill={activeColor} stroke={threadPaint(activeColor).halo} strokeWidth="2.4" />
        </g>}
        <text x={Math.max(20, left - 6)} y={16} className="lb-caption" fill={DIAGRAM.muted}>
          {fa ? `رج ${k.row}` : `row ${k.row}`} · {direction} · {fa ? `نخ ${threadLetter(k.color)}` : `thread ${threadLetter(k.color)}`}
        </text>
      </svg>
    </div>
    <div className="local-bracelet-threads">
      <ThreadChip color={activeColor} label={fa ? `نخ گره‌زن فعال ${threadLetter(k.color)}` : `Active working thread ${threadLetter(k.color)}`} state="active" small />
      <ThreadChip color={baseColor} label={fa ? `نخ پایه ${k.col} (ثابت)` : `Base string ${k.col} (held still)`} state="base" small />
      {ctx?.inactive.filter((t) => t.status !== 'finished').map((t) => <ThreadChip key={t.color} color={t.hex} state={t.status === 'trapped' ? 'trapped' : 'inactive'} small
        label={inactiveLabel(t, fa)} />)}
    </div>
  </div>;
}

export function inactiveLabel(t: InactiveThreadState, fa: boolean): string {
  if (t.status === 'carried') return fa ? `نخ ${t.letter} داخل گره حمل می‌شود` : `Thread ${t.letter} carried inside`;
  if (t.status === 'trapped') return fa ? `نخ ${t.letter} بین دو نیم‌گره گیر می‌کند` : `Thread ${t.letter} trapped between half-hitches`;
  if (t.status === 'finished') return fa ? `نخ ${t.letter} تمام‌شده (دنباله پشت کار)` : `Thread ${t.letter} finished (tail behind)`;
  return fa ? `نخ ${t.letter} پشت کار / کنار` : `Thread ${t.letter} waiting at the back`;
}

/** Small expected-result preview for the current knot (front/back). */
export function KnotResultPreview({ context, baseColor, view, fa, workingColor }: {
  context: KnotThreadContext | null; baseColor: string; view: 'front' | 'back'; fa: boolean; workingColor: string;
}) {
  const p = threadPaint(baseColor), w = threadPaint(workingColor);
  void context;
  return <svg className="knot-result-svg" viewBox="0 0 160 118" role="img" aria-label={fa ? 'شکل گره کامل' : 'Expected completed knot'} style={{ background: DIAGRAM.bg }}>
    <rect x="2" y="2" width="156" height="114" rx="12" fill={DIAGRAM.bg} />
    <text x="12" y="20" fontSize="12.5" fontWeight="800" fill={DIAGRAM.muted}>{view === 'front' ? (fa ? 'نمای رو' : 'FRONT') : (fa ? 'نمای پشت' : 'BACK')}</text>
    <line x1="80" y1="28" x2="80" y2="104" stroke={p.halo} strokeWidth="14" strokeLinecap="round" />
    <line x1="80" y1="28" x2="80" y2="104" stroke={baseColor} strokeWidth="8" strokeLinecap="round" />
    {view === 'front'
      ? <KnotBead cx={80} cy={66} rx={23} ry={17} color={workingColor} state="done" />
      : <g>
          <path d="M48 62 C64 50 96 50 112 62" fill="none" stroke={w.halo} strokeWidth="10" strokeLinecap="round" />
          <path d="M48 62 C64 50 96 50 112 62" fill="none" stroke={workingColor} strokeWidth="5.5" strokeLinecap="round" strokeDasharray="6 4" />
          <path d="M66 82 H104" fill="none" stroke={w.halo} strokeWidth="9" strokeLinecap="round" />
          <path d="M66 82 H104" fill="none" stroke={workingColor} strokeWidth="5" strokeLinecap="round" />
        </g>}
  </svg>;
}
