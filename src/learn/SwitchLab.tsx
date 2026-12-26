import React, { useId, useMemo, useState } from 'react';
import { buildBracelet } from '../core/bracelet-spec';
import { DEFAULT_CALIBRATION, defaultBracelet } from '../core/compose';
import { fromAscii } from '../core/gridops';
import { colorSwitchInfo, type ColorSwitchInfo } from '../core/instructions';
import type { Plan } from '../core/types';
import { knotThreadContext } from '../core/instruction-model';
import { SwitchDiagram, SwitchPlayer } from '../ui/SwitchDiagram';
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

function pickSwitch(plan: Plan, mode: SwitchMode, lang: 'en' | 'fa'): { info: ColorSwitchInfo; knotIndex: number } | null {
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
  return info ? { info, knotIndex: knot.i } : null;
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
  const [labView, setLabView] = useState<'front' | 'back'>('front');
  const [labPlaying, setLabPlaying] = useState(false);
  const labTimer = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!labPlaying) return;
    labTimer.current = window.setInterval(() => setPhase((p) => (p >= 3 ? (setLabPlaying(false), 3) : p + 1)), 1400);
    return () => { if (labTimer.current) window.clearInterval(labTimer.current); };
  }, [labPlaying]);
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
  const inactive = useMemo(() => (sw ? (knotThreadContext(plan, sw.knotIndex)?.inactive ?? []) : []), [plan, sw]);
  const flatPhaseKeys = ['liftOld', 'firstHitch', 'tuck', 'finished'] as const;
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
          ? 'در آلفای معمولی، نخ قبلی پشت کار و بیرون از گره جدید می‌رود؛ نخ جدید هر دو نیم‌گره را می‌زند.'
          : 'In Standard Alpha, the old thread moves behind the work and out of the new knot; the new thread ties both half-hitches.');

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
            {info && <SwitchDiagram plan={plan} info={info} lang={fa ? 'fa' : 'en'} phaseKey={flatPhaseKeys[phase]} view={labView} inactive={inactive} />}
          </div>
          <div className="lab-phase-tools" role="group" aria-label={fa ? 'کنترل نمایش' : 'Demo controls'}>
            <button type="button" className="sp-btn play" data-testid="lab-play" aria-pressed={labPlaying} onClick={() => { if (phase >= 3) setPhase(0); setLabPlaying((v) => !v); }}>{labPlaying ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش' : 'Play')}</button>
            <button type="button" className="sp-btn ghost" data-testid="lab-replay" onClick={() => { setPhase(0); setLabPlaying(true); }}>{fa ? '↻ از اول' : '↻ Replay'}</button>
            <button type="button" className={'sp-btn view' + (labView === 'front' ? ' on' : '')} data-testid="lab-view-front" aria-pressed={labView === 'front'} onClick={() => setLabView('front')}>{fa ? 'روی کار' : 'Front of work'}</button>
            <button type="button" className={'sp-btn view' + (labView === 'back' ? ' on' : '')} data-testid="lab-view-back" aria-pressed={labView === 'back'} onClick={() => setLabView('back')}>{fa ? 'پشت کار' : 'Back of work'}</button>
          </div>
          <div className="lab-phases" role="tablist" aria-label={fa ? 'مراحل تعویض آلفای تخت' : 'Flat Alpha switch steps'}>
            {phaseCopy.map((step, i) => (
              <button key={i} type="button" role="tab" aria-selected={phase === i} aria-pressed={phase === i} className={phase === i ? 'on' : ''} data-testid={`lab-phase-${i}`} onClick={() => { setLabPlaying(false); setPhase(i); }}>
                <i>{i + 1}</i><span>{step.title}</span>
              </button>
            ))}
          </div>
          <p className="switch-lab-caption" data-testid="lab-caption"><b>{p.title}.</b> {p.body}</p>
        </>
      ) : (
        <>
          {info && <div className="switch-lab-stage" data-testid="lab-player-stage"><SwitchPlayer plan={plan} info={info} lang={fa ? 'fa' : 'en'} inactive={inactive} stageTestId="lab-player-svg"/></div>}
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
