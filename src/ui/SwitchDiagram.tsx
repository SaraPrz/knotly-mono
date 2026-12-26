import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ColorSwitchInfo } from '../core/instructions';
import type { Plan } from '../core/types';
import { switchPhaseKeys, threadLetter, type InactiveThreadState, type SwitchPhaseKey } from '../core/instruction-model';
import { DIAGRAM, KnotBead, ThreadStroke, threadPaint, ViewBadge } from './Instructional';

/** Project-specific, phase-driven colour-switch diagram. Every path comes from
 * the actual thread state recorded on the knot (old position, new position,
 * base string, Standard vs Flat Alpha, edge vs interior, first use/reuse). */
export function SwitchDiagram({ plan, info, lang, phaseKey = 'finished', view = 'front', inactive = [], compact = false }: {
  plan: Plan;
  info: ColorSwitchInfo;
  lang: 'en' | 'fa';
  phaseKey?: SwitchPhaseKey;
  view?: 'front' | 'back';
  inactive?: InactiveThreadState[];
  compact?: boolean;
}) {
  const fa = lang === 'fa';
  const old = info.from !== null ? plan.palette[info.from] : '#b8ad9d';
  const next = plan.palette[info.to];
  const base = plan.palette[plan.baseColor];
  const oldLetter = info.from !== null ? threadLetter(info.from) : '—';
  const newLetter = threadLetter(info.to);
  const tuck = info.tuck && info.location === 'inside the row';
  const bx = 320;
  const top = 34, bottom = 216;
  const oldSide: 'left' | 'right' = info.from === null ? 'left' : info.oldPosition < info.base ? 'left' : 'right';
  const newSide: 'left' | 'right' = info.newPosition < info.base ? 'left' : 'right';
  const oldX = oldSide === 'left' ? 64 : 576;
  const newX = newSide === 'left' ? 104 : 536;
  const knotY = 125;
  const back = view === 'back';
  const oldPaint = threadPaint(old);
  const newPaint = threadPaint(next);
  const basePaint = threadPaint(base);
  const isBefore = phaseKey === 'before';
  const isMoveOld = phaseKey === 'moveOld';
  const isLiftOld = phaseKey === 'liftOld';
  const isFirst = phaseKey === 'firstHitch';
  const isTuck = phaseKey === 'tuck';
  const isSecond = phaseKey === 'secondHitch';
  const isFinished = phaseKey === 'finished';

  const oldBehind = info.from !== null && !isBefore && !isLiftOld;
  const oldGone = info.from !== null && isFinished && info.oldLastUse;
  const stepTitle: Record<SwitchPhaseKey, string> = {
    before: fa ? 'قبل از تعویض' : 'Before the switch',
    moveOld: fa ? `نخ قبلی ${oldLetter} را از مسیر گره کنار ببر` : `Move old thread ${oldLetter} out of the knot`,
    liftOld: fa ? `نخ قبلی ${oldLetter} را موقتاً بالا نگه دار` : `Lift old thread ${oldLetter} toward the top`,
    firstHitch: fa ? `نیم‌گره اول را با ${newLetter} ببند` : `Tie the first half-hitch with ${newLetter}`,
    tuck: fa ? `${oldLetter} را روی نیم‌گره اول بخوابان` : `Lay ${oldLetter} across the first half-hitch`,
    secondHitch: fa ? `نیم‌گره دوم را کامل کن` : 'Complete the second half-hitch',
    finished: fa ? 'نتیجه روی کار' : 'Finished knot — front result',
  };
  const shortPhase: Record<SwitchPhaseKey, string> = {
    before: fa ? 'قبل' : 'Before',
    moveOld: fa ? 'کنار بگذار' : 'Move old',
    liftOld: fa ? 'بالا' : 'Lift old',
    firstHitch: fa ? 'نیم‌گره ۱' : '1st half',
    tuck: fa ? 'جا بده' : 'Tuck old',
    secondHitch: fa ? 'نیم‌گره ۲' : '2nd half',
    finished: fa ? 'تمام' : 'Done',
  };
  const oldPathFront = (() => {
    if (isLiftOld) return `M${oldX} 178 Q${oldX + (bx - oldX) * 0.45} 128 ${bx - 92} 56`;
    if (tuck && (isTuck || isSecond)) return oldSide === 'left'
      ? `M${oldX} 190 Q${oldX + 110} 148 ${bx - 30} ${knotY + 4} Q${bx + 92} ${knotY + 22} ${oldX < bx ? 566 : 74} ${knotY + 72}`
      : `M${oldX} 190 Q${oldX - 110} 148 ${bx + 30} ${knotY + 4} Q${bx - 92} ${knotY + 22} ${oldX > bx ? 74 : 566} ${knotY + 72}`;
    if (oldBehind) return oldSide === 'left'
      ? `M${oldX} ${knotY + 4} Q${oldX + 90} ${knotY - 10} ${bx - 46} ${knotY + (tuck ? 6 : 26)}`
      : `M${oldX} ${knotY + 4} Q${oldX - 90} ${knotY - 10} ${bx + 46} ${knotY + (tuck ? 6 : 26)}`;
    return oldSide === 'left'
      ? `M${oldX} ${knotY - 4} Q${oldX + 110} ${knotY - 34} ${bx} ${knotY + 6}`
      : `M${oldX} ${knotY - 4} Q${oldX - 110} ${knotY - 34} ${bx} ${knotY + 6}`;
  })();
  const newPath = (() => {
    if (isFirst || isSecond || isFinished) return newSide === 'left'
      ? `M${newX} 64 Q${newX + 60} 86 ${bx - 58} ${knotY + 6} Q${bx} ${knotY + 54} ${bx + 58} ${knotY + 8}`
      : `M${newX} 64 Q${newX - 60} 86 ${bx + 58} ${knotY + 6} Q${bx} ${knotY + 54} ${bx - 58} ${knotY + 8}`;
    return newSide === 'left'
      ? `M${newX} 84 Q${newX + 70} 98 ${bx - 44} ${knotY + 16}`
      : `M${newX} 84 Q${newX - 70} 98 ${bx + 44} ${knotY + 16}`;
  })();

  const halfHitch = (x: number, y: number, side: 'left' | 'right') => {
    const d = side === 'left'
      ? `M${x - 52} ${y + 30} Q${x - 26} ${y - 38} ${x} ${y} Q${x + 26} ${y + 38} ${x + 48} ${y + 4}`
      : `M${x + 52} ${y + 30} Q${x + 26} ${y - 38} ${x} ${y} Q${x - 26} ${y + 38} ${x - 48} ${y + 4}`;
    return <ThreadStroke d={d} color={next} width={8} />;
  };

  return (
    <svg className="switch-diagram" viewBox="0 0 640 250" role="img"
      aria-label={fa ? `تعویض رنگ از ${oldLetter} به ${newLetter} روی نخ پایه ${info.base}، ${stepTitle[phaseKey]}` : `Colour switch from ${oldLetter} to ${newLetter} on base string ${info.base}, ${stepTitle[phaseKey]}`}
      style={{ direction: 'ltr', background: DIAGRAM.bg }}>
      <defs>
        <marker id="sw-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" fill={DIAGRAM.accent} />
        </marker>
      </defs>
      <rect x="2" y="2" width="636" height="246" rx="16" fill={DIAGRAM.bg} />
      {/* fixed neutral front/back caption inside the diagram */}
      <g>
        <rect x="12" y="8" width="204" height="28" rx="14" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x="114" y="28" textAnchor="middle" fontSize="19" fontWeight="800" fill={DIAGRAM.ink}>
          {back ? (fa ? 'پشت کار' : 'BACK of work') : (fa ? 'روی کار' : 'FRONT of work')}
        </text>
        <rect x="424" y="8" width="208" height="28" rx="14" fill={DIAGRAM.accentSoft} stroke={DIAGRAM.line} />
        <text x="528" y="28" textAnchor="middle" fontSize="18" fontWeight="800" fill={DIAGRAM.ink}>{shortPhase[phaseKey]}</text>
      </g>

      {/* other inactive threads, drawn from real plan context */}
      {inactive.filter((t) => t.color !== info.from && t.color !== info.to).slice(0, 3).map((t, i) => {
        const x = 140 + i * 176;
        const p = threadPaint(t.hex);
        return <g key={t.color} opacity="0.55">
          <line x1={x} y1="48" x2={x} y2="212" stroke={p.halo} strokeWidth="9" strokeLinecap="round" />
          <line x1={x} y1="48" x2={x} y2="212" stroke={t.hex} strokeWidth="5" strokeLinecap="round" strokeDasharray="6 5" />
          <text x={x} y="210" textAnchor="middle" fontSize="14" fontWeight="700" fill={DIAGRAM.muted}>{t.letter} · {fa ? 'غیرفعال' : 'inactive'}</text>
        </g>;
      })}

      {/* base string: in front view it passes over threads that go behind */}
      {!back && <g>
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke={basePaint.halo} strokeWidth="24" strokeLinecap="round" />
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke={basePaint.dark} strokeWidth="18" strokeLinecap="round" />
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke={base} strokeWidth="14" strokeLinecap="round" />
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke="rgba(255,255,255,.35)" strokeWidth="2" strokeDasharray="5 6" />
      </g>}

      {/* old thread, under or over base depending on view */}
      {info.from !== null && (
        <g opacity={oldGone ? 0.28 : oldBehind && !back ? 0.66 : 1}>
          {oldBehind && !back
            ? <line x1={oldX} y1={knotY} x2={bx + (oldSide === 'left' ? -1 : 1) * 22} y2={knotY + (tuck ? 4 : 26)} stroke={old} strokeWidth="9" strokeLinecap="round" strokeDasharray="7 5" opacity="0.55" />
            : null}
          {!(oldBehind && !back) && <ThreadStroke d={oldPathFront} color={old} width={9} dash={oldBehind && !tuck && !isLiftOld ? '7 5' : undefined} />}
          {isLiftOld && <path d={`M${oldX + (oldSide === 'left' ? 28 : -28)} 146 q${oldSide === 'left' ? 18 : -18} -34 ${oldSide === 'left' ? 48 : -48} -64`} fill="none" stroke={DIAGRAM.accent} strokeWidth="3" strokeDasharray="5 4" markerEnd="url(#sw-arrow)" />}
        </g>
      )}

      {/* old thread placed behind / trapped in back view is drawn clearly over base */}
      {back && oldBehind && info.from !== null && !oldGone && (
        <g>
          <ThreadStroke d={oldPathFront} color={old} width={9} dash={tuck ? undefined : '7 5'} />
        </g>
      )}

      {/* base string in back view sits behind the threads that are at the back of the work */}
      {back && <g opacity="0.75">
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke={basePaint.halo} strokeWidth="20" strokeLinecap="round" />
        <line x1={bx} y1={top} x2={bx} y2={bottom} stroke={base} strokeWidth="12" strokeLinecap="round" strokeDasharray="6 5" />
      </g>}

      {/* new thread and knot formation */}
      {!isBefore && (
        <g opacity={back ? 0.5 : 1}>
          {!isFinished && <ThreadStroke d={newPath} color={next} width={9} />}
          {(isFirst || isSecond || isTuck) && <g>
            {halfHitch(bx, knotY - 4, newSide)}
            {isSecond && <g opacity="0.62"><ThreadStroke d={newSide === 'left'
              ? `M${bx - 58} ${knotY + 4} Q${bx} ${knotY - 46} ${bx + 55} ${knotY + 2}`
              : `M${bx + 58} ${knotY + 4} Q${bx} ${knotY - 46} ${bx - 55} ${knotY + 2}`} color={next} width={8} /></g>}
            <rect x={bx - 102} y={knotY - 68} width="204" height="30" rx="15" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
            <text x={bx} y={knotY - 47} textAnchor="middle" fontSize="17" fontWeight="800" fill={DIAGRAM.ink}>
              {isFirst ? (fa ? 'نیم‌گره اول' : '1st half-hitch') : isTuck ? (fa ? 'نخ قبلی روی گره' : 'old thread laid across') : (fa ? 'نیم‌گره دوم' : '2nd half-hitch')}
            </text>
          </g>}
          {isFinished && <g>
            {!back
              ? <KnotBead cx={bx} cy={knotY} rx={27} ry={20} color={next} state="done" label={newLetter} />
              : <g>
                <ellipse cx={bx} cy={knotY} rx={26} ry={19} fill="none" stroke={DIAGRAM.muted} strokeWidth="2" strokeDasharray="5 4" />
                <text x={bx} y={knotY + 5} textAnchor="middle" fontSize="16" fontWeight="800" fill={DIAGRAM.muted}>{newLetter}</text>
                <text x={bx} y={knotY - 27} textAnchor="middle" fontSize="13" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'گره در نمای رو' : 'knot is on the front'}</text>
              </g>}
            {/* old thread position after the switch */}
            {info.from !== null && <g>
              {tuck
                ? <path d={`M${bx - 42} ${knotY + 22} Q${bx} ${knotY + 42} ${bx + 42} ${knotY + 22}`} fill="none" stroke={old} strokeWidth="6" strokeLinecap="round" strokeDasharray={back ? undefined : '5 4'} />
                : <path d={`M${bx + (oldSide === 'left' ? -18 : 18)} ${knotY + 4} L${bx + (oldSide === 'left' ? -76 : 76)} ${knotY + 30}`} fill="none" stroke={old} strokeWidth="6" strokeLinecap="round" strokeDasharray="5 4" opacity="0.82" />}
            </g>}
          </g>}
        </g>
      )}

      {/* before-state old working thread into base */}
      {isBefore && info.from !== null && (
        <g>
          <ThreadStroke d={oldSide === 'left' ? `M${oldX} ${knotY - 28} Q${oldX + 120} ${knotY - 36} ${bx} ${knotY - 4}` : `M${oldX} ${knotY - 28} Q${oldX - 120} ${knotY - 36} ${bx} ${knotY - 4}`} color={old} width={9} />
          <rect x={bx - 82} y={knotY - 51} width="164" height="30" rx="15" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
          <text x={bx} y={knotY - 30} textAnchor="middle" fontSize="16" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `${oldLetter} نخ فعال` : `${oldLetter} is the active thread`}</text>
        </g>
      )}

      {/* side labels with the real colours */}
      <g>
        <circle cx="34" cy={knotY} r="18" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <circle cx="34" cy={knotY} r="12" fill={oldPaint.color} stroke={oldPaint.halo} strokeWidth="3" />
        <text x="58" y={knotY - 14} fontSize="20" fontWeight="800" fill={DIAGRAM.ink}>{oldLetter}</text>
        <text x="58" y={knotY + 34} fontSize="14.5" fontWeight="700" fill={DIAGRAM.muted}>{isBefore ? (fa ? 'قبلی' : 'old') : oldBehind ? (fa ? 'پشت' : 'back') : (fa ? 'بالا' : 'lifted')}</text>
        <circle cx="606" cy={knotY} r="18" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <circle cx="606" cy={knotY} r="12" fill={newPaint.color} stroke={newPaint.halo} strokeWidth="3" />
        <text x="560" y={knotY - 14} fontSize="20" fontWeight="800" fill={DIAGRAM.ink}>{newLetter}</text>
        <text x="548" y={knotY + 34} fontSize="14.5" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'نخ جدید' : 'new'}</text>
      </g>
      <g>
        <circle cx={bx} cy={bottom + 14} r="16" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x={bx} y={bottom + 20} textAnchor="middle" fontSize="17" fontWeight="800" fill={DIAGRAM.ink}>{info.base}</text>
        <text x={bx + 100} y={bottom + 20} fontSize="16" fontWeight="700" fill={DIAGRAM.muted}>{fa ? 'نخ پایه' : 'base'}</text>
      </g>
      {/* phase tuck path arrow */}
      {isTuck && (
        <path d={oldSide === 'left'
          ? `M${oldX + 58} 150 Q${bx - 20} ${knotY - 8} ${bx + 92} ${knotY + 34}`
          : `M${oldX - 58} 150 Q${bx + 20} ${knotY - 8} ${bx - 92} ${knotY + 34}`}
          fill="none" stroke={DIAGRAM.accent} strokeWidth="3" strokeDasharray="6 4" markerEnd="url(#sw-arrow)" />
      )}
      {/* back-view trapped label sits above the threads so it stays readable */}
      {back && tuck && oldBehind && info.from !== null && !oldGone && (
        <g>
          <rect x={bx - 104} y={knotY + 28} width="208" height="30" rx="15" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
          <text x={bx} y={knotY + 49} textAnchor="middle" fontSize="16" fontWeight="800" fill={DIAGRAM.ink}>{fa ? `${oldLetter} بین دو نیم‌گره` : `${oldLetter} trapped between half-hitches`}</text>
        </g>
      )}
      {compact && <rect x="2" y="2" width="636" height="246" rx="16" fill="none" stroke={DIAGRAM.line} />}
    </svg>
  );
}

function isEdgeSwitch(info: ColorSwitchInfo) {
  return info.location !== 'inside the row';
}

export function switchPhaseText(info: ColorSwitchInfo, key: SwitchPhaseKey, lang: 'en' | 'fa'): { title: string; body: string } {
  const fa = lang === 'fa';
  const oldL = info.from !== null ? threadLetter(info.from) : '—';
  const newL = threadLetter(info.to);
  const base = info.base;
  const tuck = info.tuck && info.location === 'inside the row';
  const edge = info.location !== 'inside the row';
  const side = info.direction === 'R' ? (fa ? 'راست' : 'right') : (fa ? 'چپ' : 'left');
  const map: Record<SwitchPhaseKey, { title: string; body: string }> = {
    before: {
      title: fa ? 'قبل از گره رنگ جدید' : 'Before the switch',
      body: info.from === null
        ? (fa ? `این اولین گره با نخ ${newL} است؛ نخ قبلی وجود ندارد.` : `This is the first knot with thread ${newL}; there is no previous working thread.`)
        : (fa ? `نخ ${oldL} هنوز نخ فعال است. نخ ${newL} ${info.newWasFloating ? 'از پشت کار' : 'در دسته'} آماده است.` : `Thread ${oldL} is still the active working thread. Thread ${newL} is waiting ${info.newWasFloating ? 'at the back' : 'in the bundle'}.`),
    },
    moveOld: {
      title: fa ? 'نخ قبلی را کنار ببر' : 'Move the old thread aside',
      body: edge
        ? (fa ? `نخ ${oldL} را پشت کار و به سمت ${side} ببر؛ آن را داخل گره لبه تاک نکن.` : `Move thread ${oldL} behind the work toward the ${side}; never tuck it inside an edge knot.`)
        : (fa ? `نخ ${oldL} را پشت کار و از مسیر این گره کنار بگذار؛ آن را داخل گره جدید نپیچ. نخ ${newL} هر دو نیم‌گره را می‌زند.` : `Move thread ${oldL} behind the work and out of this knot’s path; do not lay it inside the new knot. Thread ${newL} ties both half-hitches.`),
    },
    liftOld: {
      title: fa ? 'نخ قبلی را موقتاً بالا نگه دار' : 'Lift the old thread toward the top',
      body: fa ? `نخ ${oldL} را فعلاً بالا کنار بگذار؛ هنوز آن را پشت کار نبر. نخ ${newL} را برای نیم‌گره اول آماده کن.` : `Set thread ${oldL} aside toward the top for now; do not send it behind yet. Prepare thread ${newL} for the first half-hitch.`,
    },
    firstHitch: {
      title: fa ? `نیم‌گره اول با نخ ${newL}` : `First half-hitch with thread ${newL}`,
      body: info.technique === 'flat' && tuck
        ? (fa ? `فقط نیم‌گره اول را با ${newL} روی نخ پایه ${base} ببند. نخ ${oldL} هنوز بالاست.` : `Tie only the first half-hitch with ${newL} over base ${base}. Thread ${oldL} is still lifted above.`)
        : edge
          ? (fa ? `نخ ${newL} نیم‌گره اول را روی نخ پایه ${base} می‌زند؛ نخ ${oldL} بیرون از گره و پشت کار است.` : `${newL} ties the first half-hitch over base ${base}; thread ${oldL} stays outside the knot behind the work.`)
          : (fa ? `نخ ${newL} نیم‌گره اول را روی نخ پایه ${base} می‌زند؛ نخ ${oldL} پشت کار و بیرون از این گره است.` : `${newL} ties the first half-hitch over base ${base}; thread ${oldL} stays behind the work and outside this knot.`),
    },
    tuck: {
      title: fa ? `نخ ${oldL} را روی نیم‌گره اول بخوابان` : `Lay thread ${oldL} across the first half-hitch`,
      body: fa ? `نخ ${oldL} را در جهت ${side} روی نیم‌گره اول عبور بده. نخ ${newL} را دوباره بردار؛ نیم‌گره دوم روی نخ قبلی بسته می‌شود.` : `Bring thread ${oldL} across the first half-hitch toward the ${side}. Pick up thread ${newL} again; the second half-hitch will close over the old thread.`,
    },
    secondHitch: {
      title: fa ? 'نیم‌گره دوم را کامل کن' : 'Complete the second half-hitch',
      body: tuck
        ? (fa ? `نیم‌گره دوم را با ${newL} بزن تا نخ ${oldL} بین دو نیم‌گره گیر کند و پشت کار بماند.` : `Tie the second half-hitch with ${newL} so thread ${oldL} is trapped between the two half-hitches at the back.`)
        : (fa ? `نیم‌گره دوم را با ${newL} کامل کن و نخ پایه ${base} را صاف نگه دار.` : `Complete the second half-hitch with ${newL}, keeping base ${base} straight.`),
    },
    finished: {
      title: fa ? 'نتیجه: یک گره کامل' : 'Result: one complete knot',
      body: info.from === null
        ? (fa ? `روی کار یک گره ${newL} دیده می‌شود. دنباله ۶ سانتی‌متری پشت کار پنهان است.` : `The front shows one ${newL} knot. Its 6 cm tail is hidden at the back.`)
        : tuck
          ? (fa ? `روی کار یک گره ${newL} دیده می‌شود. نخ ${oldL} بین دو نیم‌گره گیر کرده و پشت کار است؛ روی کار دیده نمی‌شود.` : `The front shows one ${newL} knot. Thread ${oldL} is trapped between the two half-hitches at the back; it is not visible on the front.`)
          : edge
            ? (fa ? `روی کار یک گره ${newL} دیده می‌شود. نخ ${oldL} پشت کار و بیرون از گره لبه می‌ماند.` : `The front shows one ${newL} knot. Thread ${oldL} stays behind the work, outside the edge knot.`)
            : (fa ? `روی کار یک گره ${newL} دیده می‌شود. نخ ${oldL} پشت کار و بیرون از این گره می‌ماند؛ بین دو نیم‌گره گیر نمی‌کند.` : `The front shows one ${newL} knot. Thread ${oldL} stays behind the work and outside this knot; it is not trapped between the half-hitches.`),
    },
  };
  return map[key];
}

export function frameKeysFor(info: ColorSwitchInfo): SwitchPhaseKey[] {
  // Edge switches never receive a tuck frame, including Flat Alpha edges.
  return switchPhaseKeys({ firstUse: info.firstUse, tuck: info.tuck && info.location === 'inside the row', from: info.from, oldLastUse: info.oldLastUse });
}

/** Interactive front/back phase player. Used by the coach switch card and by
 * SwitchLab/lessons so every project-specific switch is demonstrated with the
 * same rendering, labelling and mechanics. */
export function SwitchPlayer({ plan, info, lang, inactive = [], compact = false, stageTestId, phaseLabels, initialPhase, className = '' }: {
  plan: Plan;
  info: ColorSwitchInfo;
  lang: 'en' | 'fa';
  inactive?: InactiveThreadState[];
  compact?: boolean;
  stageTestId?: string;
  phaseLabels?: { title: string; body: string }[];
  initialPhase?: number;
  className?: string;
}) {
  const fa = lang === 'fa';
  const frames = useMemo(() => frameKeysFor(info), [info]);
  const [idx, setIdx] = useState(initialPhase ?? 0);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const sig = `${info.from}-${info.to}-${info.base}-${info.location}-${info.technique}-${info.firstUse}-${info.tuck}-${info.oldLastUse}`;
  useEffect(() => {
    setIdx(initialPhase ?? 0);
    setPlaying(false);
    setView('front');
  }, [sig, initialPhase]);
  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      setIdx((v) => {
        if (v >= frames.length - 1) { setPlaying(false); return v; }
        return v + 1;
      });
    }, compact ? 800 : 1300);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [playing, frames.length, compact]);
  const safeIdx = Math.min(frames.length - 1, Math.max(0, idx));
  const key = frames[safeIdx];
  const fallback = phaseLabels ? phaseLabels[Math.min(phaseLabels.length - 1, safeIdx)] : switchPhaseText(info, key, lang);
  const text = phaseLabels ? fallback : switchPhaseText(info, key, lang);
  const go = (v: number) => {
    setPlaying(false);
    setIdx(Math.max(0, Math.min(frames.length - 1, v)));
    setReplayKey((r) => r + 1);
  };
  return (
    <div className={`switch-player${compact ? ' compact' : ''} ${className}`} data-testid="switch-player" data-phase={key} data-view={view} data-phase-count={frames.length}>
      <div className="switch-player-stage" data-testid={stageTestId ?? 'switch-phase-stage'}>
        <SwitchDiagram plan={plan} info={info} lang={lang} phaseKey={key} view={view} inactive={inactive} compact={compact} />
      </div>
      <div className="switch-player-head">
        <b data-testid="switch-phase-label">{text.title}</b>
        <small>{fa ? `گام ${idx + 1} از ${frames.length}` : `Step ${idx + 1} of ${frames.length}`}</small>
      </div>
      {!compact && <p className="switch-player-body" data-testid="switch-phase-detail">{text.body}</p>}
      <div className="switch-player-controls" role="group" aria-label={fa ? 'کنترل نمایش تعویض رنگ' : 'Colour-switch demonstration controls'}>
        <button type="button" className="sp-btn" aria-label={fa ? 'گام قبل تعویض' : 'Previous switch step'} data-testid="switch-prev" onClick={() => go(safeIdx - 1)} disabled={safeIdx === 0}>‹</button>
        <button type="button" className="sp-btn play" data-testid="switch-play" aria-pressed={playing} aria-label={playing ? (fa ? 'توقف نمایش' : 'Pause switch demo') : (fa ? 'پخش نمایش' : 'Play switch demo')}
          onClick={() => { if (safeIdx === frames.length - 1) { setIdx(0); setReplayKey((r) => r + 1); } setPlaying((v) => !v); }}>
          {playing ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش' : 'Play')}
        </button>
        <button type="button" className="sp-btn" aria-label={fa ? 'گام بعد تعویض' : 'Next switch step'} data-testid="switch-next" onClick={() => go(safeIdx + 1)} disabled={safeIdx === frames.length - 1}>›</button>
        <button type="button" className="sp-btn ghost" data-testid="switch-replay" onClick={() => { setIdx(0); setPlaying(true); setReplayKey((r) => r + 1); }}>{fa ? 'از اول' : 'Replay'}</button>
        <button type="button" className={'sp-btn view' + (view === 'front' ? ' on' : '')} data-testid="switch-view-front" aria-pressed={view === 'front'} onClick={() => setView('front')}>{fa ? 'رو' : 'Front'}</button>
        <button type="button" className={'sp-btn view' + (view === 'back' ? ' on' : '')} data-testid="switch-view-back" aria-pressed={view === 'back'} onClick={() => setView('back')}>{fa ? 'پشت' : 'Back'}</button>
      </div>
      <div className="switch-player-dots" aria-hidden="true">
        {frames.map((f, i) => <button key={f} type="button" tabIndex={-1} className={'sp-dot' + (i === safeIdx ? ' on' : '')} data-testid={`switch-dot-${i}`} onClick={() => go(i)} aria-label={fa ? `گام ${i + 1}` : `Step ${i + 1}`} />)}
      </div>
      <div className="switch-player-legend">
        <span><i style={{ background: info.from !== null ? plan.palette[info.from] : '#b8ad9d', boxShadow: `0 0 0 2px ${DIAGRAM.paper}, 0 0 0 3px ${DIAGRAM.line}` }} />{fa ? `نخ قبلی ${threadLetter(info.from ?? -1)}` : `Old ${threadLetter(info.from ?? -1)}`}</span>
        <span><i style={{ background: plan.palette[info.to], boxShadow: `0 0 0 2px ${DIAGRAM.paper}, 0 0 0 3px ${DIAGRAM.line}` }} />{fa ? `نخ جدید ${threadLetter(info.to)}` : `New ${threadLetter(info.to)}`}</span>
        <span><i style={{ background: plan.palette[plan.baseColor], boxShadow: `0 0 0 2px ${DIAGRAM.paper}, 0 0 0 3px ${DIAGRAM.line}` }} />{fa ? `نخ پایه ${info.base}` : `Base ${info.base}`}</span>
      </div>
      {replayKey < 0 && <span hidden />}
    </div>
  );
}
