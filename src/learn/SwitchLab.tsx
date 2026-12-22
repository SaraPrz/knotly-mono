import React, { useId, useMemo, useState } from 'react';
import { buildBracelet } from '../core/bracelet-spec';
import { DEFAULT_CALIBRATION, defaultBracelet } from '../core/compose';
import { fromAscii } from '../core/gridops';
import { colorSwitchInfo, type ColorSwitchInfo } from '../core/instructions';
import type { Plan } from '../core/types';
import { SwitchDiagram } from '../ui/SwitchDiagram';
import { useStore } from '../ui/store';

export type SwitchTechnique = 'standard' | 'flat';
export type SwitchMode = 'edge' | 'interior';

const LAB_MOTIF = fromAscii(
  ['111111', '111111', '222222', '222222', '112211', '112211', '111111', '111111'],
  { '1': 1, '2': 2 },
  ['#f3ead8', '#e8673c', '#2f7fc1'],
  0,
);

function labPlan(flat: boolean): Plan {
  return buildBracelet(
    LAB_MOTIF,
    {
      ...defaultBracelet(),
      orientation: 'vertical',
      lengthMode: 'manual',
      wovenLengthCm: 2.2,
      layout: 'single',
      straightEdges: true,
      carry: flat ? 'float' : 'inside',
      colorSwitch: flat ? 'flat' : 'regular',
      introduceWhenNeeded: true,
      baseColor: 0,
    },
    DEFAULT_CALIBRATION,
  ).plan;
}

function pickSwitch(plan: Plan, mode: SwitchMode, lang: 'en' | 'fa'): { info: ColorSwitchInfo } | null {
  const changes = plan.knots.filter((k) => k.colorChange && k.prevColor !== null);
  const edge = changes.filter((k) => k.edge);
  const interior = changes.filter((k) => !k.edge);
  const interiorTuck = interior.filter((k) => k.tuckPrevious !== undefined);
  const knot =
    mode === 'edge'
      ? edge[0] ?? changes[0]
      : interiorTuck[0] ?? interior[0] ?? changes[0];
  if (!knot) return null;
  const info = colorSwitchInfo(plan, knot, lang);
  return info ? { info } : null;
}

/** A real-plan colour-switch lab: compare Standard vs Flat Alpha, edge vs
 * interior, and step through the Flat Alpha interior tuck one physical action
 * at a time. Every diagram comes from the actual engine plan. */
export function SwitchLab({
  initialTechnique = 'flat',
  initialMode = 'interior',
  technique,
  onTechniqueChange,
  mode,
  onModeChange,
  showTechnique = true,
  showMode = true,
  showPhasePlayer = true,
  className = '',
}: {
  initialTechnique?: SwitchTechnique;
  initialMode?: SwitchMode;
  technique?: SwitchTechnique;
  onTechniqueChange?: (v: SwitchTechnique) => void;
  mode?: SwitchMode;
  onModeChange?: (v: SwitchMode) => void;
  showTechnique?: boolean;
  showMode?: boolean;
  showPhasePlayer?: boolean;
  className?: string;
}) {
  const fa = useStore().lang === 'fa';
  const [tState, setT] = useState<SwitchTechnique>(initialTechnique);
  const [mState, setM] = useState<SwitchMode>(initialMode);
  const [phase, setPhase] = useState(0);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const tech = technique ?? tState;
  const currentMode = mode ?? mState;
  const setTechnique = (v: SwitchTechnique) => {
    if (!technique) setT(v);
    onTechniqueChange?.(v);
    setPhase(0);
  };
  const setMode = (v: SwitchMode) => {
    if (!mode) setM(v);
    onModeChange?.(v);
    setPhase(0);
  };
  const plans = useMemo(() => ({ standard: labPlan(false), flat: labPlan(true) }), []);
  const plan = plans[tech];
  const sw = useMemo(() => pickSwitch(plan, currentMode, fa ? 'fa' : 'en'), [plan, currentMode, fa]);
  const info = sw?.info ?? null;
  const base = plan.palette[plan.baseColor];
  const oldColor = info?.from !== null && info?.from !== undefined ? plan.palette[info.from] : '#9b9183';
  const newColor = info ? plan.palette[info.to] : plan.palette[1];
  const oldLetter = info?.from !== null && info?.from !== undefined ? String.fromCharCode(65 + (info.from % 26)) : '—';
  const newLetter = info ? String.fromCharCode(65 + (info.to % 26)) : 'B';
  const flatInterior = tech === 'flat' && currentMode === 'interior' && showPhasePlayer;

  const phaseCopy = fa
    ? [
        { title: 'نخ قبلی را کنار بگذار', body: 'نخ قبلی را موقتاً رو به بالا نگه دار؛ هنوز به آن نیاز داری.' },
        { title: 'نیم‌گره اول با نخ جدید', body: 'فقط نیم‌گره اول را با نخ جدید روی نخ پایه بزن.' },
        { title: 'نخ قبلی را روی نیم‌گره بگذار', body: 'نخ قبلی را در جهت رج روی نیم‌گره اول عبور بده.' },
        { title: 'گره را کامل کن', body: 'نیم‌گره دوم را با نخ جدید بزن؛ نخ قبلی بین دو نیم‌گره پشت کار گیر می‌کند.' },
      ]
    : [
        { title: 'Lift the old thread aside', body: 'Keep the previous working thread toward the top — you still need it.' },
        { title: 'First half-hitch with the new thread', body: 'Tie only the first half-hitch over the base with the new thread.' },
        { title: 'Lay the old thread across', body: 'Bring the old thread across the first half-knot in the row direction.' },
        { title: 'Complete the knot', body: 'Tie the second half-hitch with the new thread; the old thread is trapped behind.' },
      ];
  const p = phaseCopy[phase];
  const summary = currentMode === 'edge'
    ? (fa
        ? 'در لبه، نخ قبلی پشت کار و به کنار می‌رود؛ هرگز داخل گره لبه تاک نکن.'
        : 'At an edge, the old thread moves behind the work and to the side. Never tuck it inside an edge knot.')
    : tech === 'flat'
      ? (fa
          ? 'در آلفای تخت، فقط تعویض داخلی نخ قبلی را بین دو نیم‌گره گیر می‌اندازد.'
          : 'In Flat Alpha, only an interior switch traps the old thread between the two half-hitches.')
      : (fa
          ? 'در آلفای معمولی، نخ قبلی کنار نخ پایه پنهان می‌شود و نخ جدید هر دو نیم‌گره را می‌زند.'
          : 'In Standard Alpha, the old thread is hidden beside the base; the new thread ties both half-hitches.');

  return (
    <section className={`switch-lab ${className}`} data-testid="switch-lab" data-technique={tech} data-mode={currentMode} data-phase={flatInterior ? phase : ''}>
      <div className="switch-lab-controls">
        {showTechnique && (
          <div className="lab-toggle" role="group" aria-label={fa ? 'روش تعویض رنگ' : 'Colour-switch method'}>
            <button type="button" className={tech === 'standard' ? 'on' : ''} aria-pressed={tech === 'standard'} data-testid="lab-technique-standard" onClick={() => setTechnique('standard')}>{fa ? 'آلفای معمولی' : 'Standard Alpha'}</button>
            <button type="button" className={tech === 'flat' ? 'on' : ''} aria-pressed={tech === 'flat'} data-testid="lab-technique-flat" onClick={() => setTechnique('flat')}>{fa ? 'آلفای تخت' : 'Flat Alpha'}</button>
          </div>
        )}
        {showMode && (
          <div className="lab-toggle" role="group" aria-label={fa ? 'محل تعویض رنگ' : 'Switch position'}>
            <button type="button" className={currentMode === 'edge' ? 'on' : ''} aria-pressed={currentMode === 'edge'} data-testid="lab-mode-edge" onClick={() => setMode('edge')}>{fa ? 'لبه' : 'Edge'}</button>
            <button type="button" className={currentMode === 'interior' ? 'on' : ''} aria-pressed={currentMode === 'interior'} data-testid="lab-mode-interior" onClick={() => setMode('interior')}>{fa ? 'داخل رج' : 'Inside row'}</button>
          </div>
        )}
      </div>

      {flatInterior ? (
        <>
          <div className="switch-lab-stage" data-testid="lab-phase-stage">
            <svg viewBox="0 0 360 230" className="lab-phase-svg" role="img" aria-label={p.title} style={{ direction: 'ltr' }}>
              <defs>
                <marker id={`lpa-${uid}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="currentColor" /></marker>
                <filter id={`lps-${uid}`} x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="1.5" floodOpacity=".28" /></filter>
              </defs>
              <line x1="180" y1="26" x2="180" y2="206" stroke={base} strokeWidth="11" strokeLinecap="round" opacity=".9" />
              <line x1="180" y1="26" x2="180" y2="206" stroke="rgba(0,0,0,.14)" strokeWidth="1" />
              <text x="180" y="222" textAnchor="middle" className="lab-label">{fa ? `پایه ${info?.base ?? 1}` : `base ${info?.base ?? 1}`}</text>
              {phase === 0 && <>
                <path d="M42 112 C88 108 118 88 146 62" fill="none" stroke={oldColor} strokeWidth="10" strokeLinecap="round" />
                <path d="M318 118 C274 116 236 110 204 104" fill="none" stroke={newColor} strokeWidth="9" strokeLinecap="round" strokeDasharray="7 5" />
                <text x="34" y="92" className="lab-label" fill={oldColor}>{oldLetter}</text>
                <text x="324" y="102" className="lab-label" fill={newColor}>{newLetter}</text>
                <path d="M96 72 C106 54 120 48 136 46" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 4" markerEnd={`url(#lpa-${uid})`} opacity=".65" />
              </>}
              {phase === 1 && <>
                <path d="M42 78 C90 80 118 72 146 62" fill="none" stroke={oldColor} strokeWidth="9" strokeLinecap="round" opacity=".75" strokeDasharray="6 4" />
                <path d="M320 128 C266 122 218 114 184 108 C150 102 130 114 132 140 C134 164 158 174 194 164 C224 156 248 142 270 132" fill="none" stroke={newColor} strokeWidth="10" strokeLinecap="round" />
                <text x="34" y="68" className="lab-label" fill={oldColor}>{oldLetter}</text>
                <text x="326" y="144" className="lab-label" fill={newColor}>{newLetter}</text>
                <text x="180" y="52" textAnchor="middle" className="lab-tag">{fa ? 'نیم‌گره اول' : '1st half-hitch'}</text>
              </>}
              {phase === 2 && <>
                <path d="M320 128 C264 122 220 118 192 112 C160 104 136 114 134 136 C132 160 154 172 190 164" fill="none" stroke={newColor} strokeWidth="9" strokeLinecap="round" opacity=".88" strokeDasharray="7 4" />
                <path d="M34 104 C88 106 130 106 180 118 C236 130 282 146 328 162" fill="none" stroke={oldColor} strokeWidth="11" strokeLinecap="round" />
                <text x="26" y="86" className="lab-label" fill={oldColor}>{oldLetter}</text>
                <text x="330" y="176" className="lab-label" fill={newColor}>{newLetter}</text>
                <path d="M180 92 v34" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 4" markerEnd={`url(#lpa-${uid})`} opacity=".7" />
              </>}
              {phase === 3 && <>
                <path d="M34 110 C88 108 132 108 180 116 C232 124 278 138 326 154" fill="none" stroke={oldColor} strokeWidth="8" strokeLinecap="round" strokeDasharray="7 5" opacity=".6" />
                <ellipse cx="180" cy="116" rx="30" ry="22" fill={newColor} filter={`url(#lps-${uid})`} />
                <path d="M160 116 C168 102 192 102 200 116" fill="none" stroke="#fff8" strokeWidth="3.5" />
                <text x="180" y="121" textAnchor="middle" className="lab-knot-letter">{newLetter}</text>
                <text x="34" y="96" className="lab-label" fill={oldColor}>{oldLetter}</text>
                <text x="330" y="170" className="lab-label" fill={newColor}>{newLetter}</text>
                <text x="180" y="64" textAnchor="middle" className="lab-tag">{fa ? 'نخ قبلی پشت کار گیر کرده' : 'old thread trapped behind'}</text>
              </>}
            </svg>
          </div>
          <div className="lab-phases" role="tablist" aria-label={fa ? 'مراحل تعویض آلفای تخت' : 'Flat Alpha switch steps'}>
            {phaseCopy.map((step, i) => (
              <button key={i} type="button" role="tab" aria-selected={phase === i} aria-pressed={phase === i} className={phase === i ? 'on' : ''} data-testid={`lab-phase-${i}`} onClick={() => setPhase(i)}>
                <i>{i + 1}</i><span>{step.title}</span>
              </button>
            ))}
          </div>
          <p className="switch-lab-caption" data-testid="lab-caption"><b>{p.title}.</b> {p.body}</p>
        </>
      ) : (
        <>
          {info && <div className="switch-lab-stage"><SwitchDiagram plan={plan} info={info} lang={fa ? 'fa' : 'en'} /></div>}
          <p className="switch-lab-caption" data-testid="lab-caption">{summary}</p>
        </>
      )}
      <div className="switch-lab-legend">
        <span><i style={{ background: oldColor }} />{fa ? `نخ قبلی ${oldLetter}` : `Old thread ${oldLetter}`}</span>
        <span><i style={{ background: newColor }} />{fa ? `نخ جدید ${newLetter}` : `New thread ${newLetter}`}</span>
        <span><i style={{ background: base }} />{fa ? `پایه ${info?.base ?? 1}` : `Base ${info?.base ?? 1}`}</span>
      </div>
    </section>
  );
}
