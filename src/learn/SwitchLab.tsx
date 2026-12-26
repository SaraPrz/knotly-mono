import React, { useEffect, useMemo, useRef, useState } from 'react';
import { colorSwitchInfo, type ColorSwitchInfo } from '../core/instructions';
import { buildKnotFilm } from '../core/weaving-sim';
import type { Plan } from '../core/types';
import { WeavingSimulator } from '../ui/WeavingSimulator';
import { useStore } from '../ui/store';
import { switchLabPlan } from './simPlans';

export type SwitchTechnique = 'standard' | 'flat';
export type SwitchMode = 'edge' | 'interior';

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
 * interior, and scrub/play the same continuous Canvas workbench used by the
 * project coach. Flat Alpha interior switches add four physical checkpoints
 * (lift old, first half-hitch, tuck, finished) mapped into the actual film. */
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
  const [labView, setLabView] = useState<'front' | 'back'>('front');
  const [labPlaying, setLabPlaying] = useState(false);
  const [labT, setLabT] = useState(0);
  const labTRef = useRef(0);
  labTRef.current = labT;
  const [playKey, setPlayKey] = useState(0);
  const tech = technique ?? tState;
  const currentMode = mode ?? mState;
  const setTechnique = (v: SwitchTechnique) => {
    if (!technique) setT(v);
    onTechniqueChange?.(v);
  };
  const setMode = (v: SwitchMode) => {
    if (!mode) setM(v);
    onModeChange?.(v);
  };
  const plans = useMemo(() => ({ standard: switchLabPlan(false), flat: switchLabPlan(true) }), []);
  const plan = plans[tech];
  const sw = useMemo(() => pickSwitch(plan, currentMode, fa ? 'fa' : 'en'), [plan, currentMode, fa]);
  const info = sw?.info ?? null;
  const ki = sw?.knotIndex ?? 0;
  const film = useMemo(() => buildKnotFilm(plan, ki, fa ? 'fa' : 'en'), [plan, ki, fa]);
  const oldSeg = film.segments.find((s) => s.key === 'lift-old' || s.key === 'move-old');
  const tuckSeg = film.segments.find((s) => s.key === 'tuck');
  const flatInterior = tech === 'flat' && currentMode === 'interior' && showPhasePlayer;

  const phaseFilmT = (i: number): number => {
    if (i <= 0) return oldSeg ? (oldSeg.start + oldSeg.end) / 2 : Math.max(0, film.hitches[0].start - 0.04);
    if (i === 1) return Math.max(film.hitches[0].start + 0.01, film.hitches[0].tighten.end - 0.006);
    if (i === 2) return tuckSeg ? tuckSeg.start + (tuckSeg.end - tuckSeg.start) * 0.55 : Math.max(0, film.hitches[1].start - 0.02);
    return Math.min(0.995, film.hitches[1].tighten.end - 0.003);
  };
  const phaseAt = (t: number): number => {
    if (t <= film.hitches[0].start) return 0;
    if (!tuckSeg) return 1;
    if (t < tuckSeg.start) return 1;
    if (t < film.hitches[1].start) return 2;
    return 3;
  };
  const defaultT = flatInterior ? phaseFilmT(0) : oldSeg ? (oldSeg.start + oldSeg.end) / 2 : Math.max(0, film.hitches[0].start - 0.02);
  const jumpT = (v: number) => {
    const next = Math.max(0, Math.min(1, v));
    labTRef.current = next;
    setLabT(next);
  };

  useEffect(() => {
    // Reset the physical position when the selected switch changes.
    setLabPlaying(false);
    jumpT(defaultT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, ki, tech, currentMode, flatInterior]);

  useEffect(() => {
    if (!labPlaying) return;
    let raf = 0;
    let last = 0;
    let cur = labTRef.current;
    if (cur >= 0.999) cur = 0;
    const rate = 1000 / Math.max(1500, film.totalMs);
    const tick = (ts: number) => {
      const dt = Math.min(0.06, last ? (ts - last) / 1000 : 0.016);
      last = ts;
      cur = Math.min(1, cur + dt * rate);
      labTRef.current = cur;
      setLabT(cur);
      if (cur < 1 - 0.0005) raf = requestAnimationFrame(tick);
      else setLabPlaying(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [labPlaying, playKey, film]);

  const base = plan.palette[plan.baseColor];
  const oldColor = info?.from !== null && info?.from !== undefined ? plan.palette[info.from] : '#9b9183';
  const newColor = info ? plan.palette[info.to] : plan.palette[1];
  const oldLetter = info?.from !== null && info?.from !== undefined ? String.fromCharCode(65 + (info.from % 26)) : '—';
  const newLetter = info ? String.fromCharCode(65 + (info.to % 26)) : 'B';
  const phaseNow = flatInterior ? phaseAt(labT) : 0;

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
  const p = phaseCopy[phaseNow];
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

  const stage = (
    <WeavingSimulator
      plan={plan}
      ki={ki}
      filmT={labT}
      lang={fa ? 'fa' : 'en'}
      view={labView}
      onViewChange={setLabView}
      compact
    />
  );

  return (
    <section className={`switch-lab ${className}`} data-testid="switch-lab" data-technique={tech} data-mode={currentMode} data-phase={flatInterior ? phaseNow : ''}>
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

      <div className="switch-lab-stage" data-testid={flatInterior ? 'lab-phase-stage' : 'lab-player-stage'}>
        {stage}
      </div>
      <div className="lab-phase-tools" role="group" aria-label={fa ? 'کنترل نمایش' : 'Demo controls'}>
        <button type="button" className="sp-btn play" data-testid="lab-play" aria-pressed={labPlaying} onClick={() => { if (!labPlaying && labTRef.current >= 0.999) jumpT(0); setLabPlaying((v) => !v); }}>{labPlaying ? (fa ? 'توقف' : 'Pause') : (fa ? 'پخش' : 'Play')}</button>
        <button type="button" className="sp-btn ghost" data-testid="lab-replay" onClick={() => { jumpT(0); setPlayKey((k) => k + 1); setLabPlaying(true); }}>{fa ? '↻ از اول' : '↻ Replay'}</button>
        <button type="button" className={'sp-btn view' + (labView === 'front' ? ' on' : '')} data-testid="lab-view-front" aria-pressed={labView === 'front'} onClick={() => setLabView('front')}>{fa ? 'روی کار' : 'Front of work'}</button>
        <button type="button" className={'sp-btn view' + (labView === 'back' ? ' on' : '')} data-testid="lab-view-back" aria-pressed={labView === 'back'} onClick={() => setLabView('back')}>{fa ? 'پشت کار' : 'Back of work'}</button>
      </div>
      <input
        type="range"
        className="lab-scrub"
        data-testid="lab-scrub"
        min={0}
        max={1}
        step={0.002}
        value={labT}
        aria-label={fa ? 'لغزیدن در حرکت تعویض رنگ' : 'Scrub the colour-switch motion'}
        onChange={(e) => { setLabPlaying(false); jumpT(Number(e.target.value)); }}
      />

      {flatInterior ? (
        <>
          <div className="lab-phases" role="tablist" aria-label={fa ? 'مراحل تعویض آلفای تخت' : 'Flat Alpha switch steps'}>
            {phaseCopy.map((step, i) => (
              <button key={i} type="button" role="tab" aria-selected={phaseNow === i} aria-pressed={phaseNow === i} className={phaseNow === i ? 'on' : ''} data-testid={`lab-phase-${i}`} onClick={() => { setLabPlaying(false); jumpT(phaseFilmT(i)); }}>
                <i>{i + 1}</i><span>{step.title}</span>
              </button>
            ))}
          </div>
          <p className="switch-lab-caption" data-testid="lab-caption"><b>{p.title}.</b> {p.body}</p>
        </>
      ) : (
        <p className="switch-lab-caption" data-testid="lab-caption">{summary}</p>
      )}
      <div className="switch-lab-legend">
        <span><i style={{ background: oldColor }} />{fa ? `نخ قبلی ${oldLetter}` : `Old thread ${oldLetter}`}</span>
        <span><i style={{ background: newColor }} />{fa ? `نخ جدید ${newLetter}` : `New thread ${newLetter}`}</span>
        <span><i style={{ background: base }} />{fa ? `پایه ${info?.base ?? 1}` : `Base ${info?.base ?? 1}`}</span>
      </div>
    </section>
  );
}
