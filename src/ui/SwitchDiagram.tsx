import React from 'react';
import type { ColorSwitchInfo } from '../core/instructions';
import type { Plan } from '../core/types';

/** Before/after schematic for one actual colour transition. The paths are
 * diagrams of the plan's thread state, not a generic animation. */
export function SwitchDiagram({ plan, info, lang }: { plan: Plan; info: ColorSwitchInfo; lang: 'en' | 'fa' }) {
  const fa = lang === 'fa';
  const old = info.from !== null ? plan.palette[info.from] : '#9b9183';
  const next = plan.palette[info.to];
  const base = plan.palette[plan.baseColor];
  const oldLetter = info.from !== null ? String.fromCharCode(65 + (info.from % 26)) : '—';
  const newLetter = String.fromCharCode(65 + (info.to % 26));
  const tuck = info.tuck;
  return <svg className="switch-diagram" viewBox="0 0 640 230" role="img" aria-label={`${oldLetter} to ${newLetter} colour switch`}>
    <defs>
      <marker id="sw-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="currentColor" /></marker>
      <filter id="sw-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="1.4" floodOpacity=".25" /></filter>
    </defs>
    {/* Before */}
    <g>
      <text x="150" y="18" textAnchor="middle" className="sw-label">{fa ? 'قبل' : 'Before'}</text>
      <line x1="150" y1="36" x2="150" y2="202" stroke={base} strokeWidth="9" strokeLinecap="round" />
      <text x="150" y="220" textAnchor="middle" className="sw-small">{fa ? 'پایه' : 'base'} {info.base}</text>
      {info.from !== null && <>
        <path d={tuck ? 'M20 108 C80 108 110 88 150 88' : 'M20 96 C78 96 110 84 150 84'} fill="none" stroke={old} strokeWidth="8" strokeLinecap="round" opacity={tuck ? 1 : .9} />
        <text x="20" y="84" className="sw-small" fill={old}>{oldLetter}</text>
      </>}
      <path d="M280 118 C230 118 190 132 150 132" fill="none" stroke={next} strokeWidth="8" strokeLinecap="round" strokeDasharray={info.newWasFloating ? '7 5' : undefined} />
      <text x="282" y="136" className="sw-small" fill={next}>{newLetter}</text>
      <text x="150" y="58" textAnchor="middle" className="sw-tiny">{info.from === null ? (fa ? 'نخ اول' : 'first thread') : tuck ? (fa ? `${oldLetter} بالا` : `${oldLetter} lifted`) : (fa ? `${oldLetter} پشت` : `${oldLetter} at back`)}</text>
    </g>
    <line x1="320" y1="30" x2="320" y2="210" stroke="#00000022" strokeDasharray="3 4" />
    {/* After */}
    <g>
      <text x="480" y="18" textAnchor="middle" className="sw-label">{fa ? 'بعد' : 'After'}</text>
      <line x1="480" y1="36" x2="480" y2="202" stroke={base} strokeWidth="9" strokeLinecap="round" />
      <text x="480" y="220" textAnchor="middle" className="sw-small">{fa ? 'پایه' : 'base'} {info.base}</text>
      <ellipse cx="480" cy="112" rx="27" ry="19" fill={next} filter="url(#sw-shadow)" />
      <path d="M462 112 C470 99 490 99 498 112" fill="none" stroke="#fff8" strokeWidth="3" />
      <text x="480" y="117" textAnchor="middle" className="sw-knot">{newLetter}</text>
      {info.from !== null && <>
        <path d={tuck ? 'M340 104 C390 104 420 104 452 108' : 'M340 86 C390 86 430 78 480 78'} fill="none" stroke={old} strokeWidth="7" strokeLinecap="round" strokeDasharray={tuck ? undefined : '6 5'} opacity=".75" />
        <text x="340" y="76" className="sw-small" fill={old}>{oldLetter}</text>
      </>}
      {tuck && <path d="M452 124 C468 132 492 132 508 124" fill="none" stroke={next} strokeWidth="4" strokeLinecap="round" />}
      <text x="480" y="58" textAnchor="middle" className="sw-tiny">{info.from === null ? (fa ? 'نخ اول' : 'first thread') : tuck ? (fa ? `${oldLetter} گیرکرده` : `${oldLetter} trapped behind`) : (fa ? `${oldLetter} پشت` : `${oldLetter} behind`)}</text>
      {info.oldLastUse && <text x="480" y="190" textAnchor="middle" className="sw-tiny">{fa ? `${oldLetter} دیگر استفاده نمی‌شود` : `${oldLetter} not used again`}</text>}
    </g>
    <path d="M326 112 L338 112" stroke="currentColor" strokeWidth="2" markerEnd="url(#sw-arrow)" />
  </svg>;
}
