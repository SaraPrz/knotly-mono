import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, derive, go } from './store';
import { Btn, IconBtn, Seg, CanvasView, ColorDot, Sheet } from './components';
import { Icon } from './icons';
import { KnotAnim } from './KnotAnim';
import { stepsForKnot, colorLabel, colorSwitchInfo, letter, knotName, type Step } from '../core/instructions';
import { SwitchPlayer } from './SwitchDiagram';
import { BraceletOverview, LocalBraceletView, KnotResultPreview, ViewBadge, threadPaint } from './Instructional';
import { RowTransitionDemo } from './RowTransitionDemo';
import { FinishingGuide } from './FinishingGuide';
import { knotThreadContext } from '../core/instruction-model';
import { renderBracelet } from '../core/render';
import { colorName } from '../core/color';
import {
  adjacentInList, buildCoachNavigation, firstSwitchStepIndex, knotIndexAt, knotIndexAtCell,
  type CoachEvent, type CoachEventKind,
} from '../core/coach-nav';
import type { Project } from '../core/types';

export function Weave({ id }: { id: string }) {
  const { projects, t } = useStore();
  const p = projects.find((x) => x.id === id);
  if (!p) return <div className="page"><p>{t('notFound')}</p></div>;
  return <WeaveInner key={id} proj={p} />;
}

function WeaveInner({ proj }: { proj: Project }) {
  const { t, n, lang, settings, setSettings, saveProject } = useStore();
  const d = useMemo(() => derive(proj, settings.calibration), [proj.motif, proj.bracelet, settings.calibration]);
  const { plan } = d;
  const total = plan.knots.length;
  const nav = useMemo(() => buildCoachNavigation(plan), [plan]);
  const initialAction = Math.max(0, proj.progress.action ?? 0);
  const initialHitchPhase = Math.max(0, Math.min(2, proj.progress.hitchPhase ?? 0));
  const [mode, setMode] = useState<'weave' | 'preview'>('weave');
  const modeRef = useRef<'weave' | 'preview'>('weave');
  modeRef.current = mode;
  const [ki, setKi] = useState(Math.min(proj.progress.knot, total - 1));
  const [si, setSi] = useState(initialAction);
  const [savedAction, setSavedAction] = useState(proj.progress.action ?? 0);
  const [saving, setSaving] = useState(false);
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());
  const inFlight = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hitchPhase, setHitchPhase] = useState(initialHitchPhase);
  const [phase, setPhase] = useState<number | undefined>([.35, .719, 1][initialHitchPhase]);
  const [help, setHelp] = useState(false);
  const [level, setLevel] = useState<'beginner' | 'compact'>('beginner');
  const fast = level === 'compact';
  const [view, setView] = useState<'front' | 'back'>('front');
  const [replay, setReplay] = useState(0);
  const [done, setDone] = useState(proj.progress.done);
  const [previewFinish, setPreviewFinish] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpRow, setJumpRow] = useState(1);
  const [jumpPos, setJumpPos] = useState(1);
  const [eventFilter, setEventFilter] = useState<CoachEventKind | 'all'>('all');
  const [showSwitchSteps, setShowSwitchSteps] = useState(false);
  const speed = settings.animSpeed;
  const k = plan.knots[ki];
  const threadCtx = useMemo(() => knotThreadContext(plan, ki), [plan, ki]);
  const steps = useMemo(() => stepsForKnot(plan, k, lang), [plan, k, lang]);
  const step = steps[Math.min(si, steps.length - 1)];
  const hitchSteps = steps.filter((s) => s.kind === 'hitch');
  const completedHitches=steps.slice(0,si).filter(s=>s.kind==='hitch').length;
  const activeHitch = step.kind==='hitch'?step.hitch!.n-1:completedHitches===0?-1:completedHitches;
  const elapsed = useRef(proj.progress.seconds);
  const projRef = useRef(proj);
  projRef.current = proj;
  const realRef = useRef({
    knot: proj.progress.knot,
    action: proj.progress.action ?? 0,
    hitchPhase: proj.progress.hitchPhase ?? 0,
    done: proj.progress.done,
  });

  // Capture an explicit progress snapshot. A single write queue prevents older
  // saves (including visibility changes) from overtaking a newer confirmation.
  const cursor = useRef({ knot: ki, action: si, done, hitchPhase });
  const persist = (knot?: number, isDone?: boolean, action?: number, subphase?: number) => {
    const src = knot === undefined
      ? (modeRef.current === 'weave' ? cursor.current : realRef.current)
      : { knot, done: isDone ?? false, action: action ?? 0, hitchPhase: subphase ?? 0 };
    const isComplete = !!src.done;
    const progress = {
      knot: isComplete ? total : Math.max(0, Math.min(total, src.knot)),
      action: isComplete ? 0 : src.action,
      hitchPhase: isComplete ? 0 : src.hitchPhase,
      done: isComplete,
      seconds: Math.round(elapsed.current),
      updatedAt: Date.now(),
    };
    realRef.current = { knot: progress.knot, action: progress.action, hitchPhase: progress.hitchPhase, done: progress.done };
    if (modeRef.current === 'weave') cursor.current = { ...realRef.current };
    inFlight.current++; setSaving(true);
    const task = writeQueue.current.catch(() => {}).then(() => saveProject({ ...projRef.current, status: isComplete ? 'done' : 'weaving', stage: isComplete ? 'complete' : 'weave', progress }, { thumb: false }));
    writeQueue.current = task;
    void task.then(() => setSavedAction(progress.action)).finally(() => { inFlight.current--; if (!inFlight.current) setSaving(false); });
    return task;
  };
  useEffect(() => {
    const iv = setInterval(() => { if (document.visibilityState === 'visible') elapsed.current += 1; }, 1000);
    const vis = () => { if (document.visibilityState === 'hidden') void persist(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // screen wake lock
  useEffect(() => {
    let lock: any = null;
    const req = async () => {
      try { if (settings.wakeLock && 'wakeLock' in navigator) lock = await (navigator as any).wakeLock.request('screen'); } catch { /* not allowed */ }
    };
    req();
    const vis = () => { if (document.visibilityState === 'visible') req(); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); lock?.release?.(); };
  }, [settings.wakeLock]);

  // Physical actions never advance automatically. Only the animation plays.
  useEffect(() => { setPlaying(false); setPhase([.35, .719, 1][hitchPhase]); setHelp(false); }, [ki, si, step.kind, hitchPhase]);

  // Real weaving progress actions (only used while mode === 'weave').
  const goKnot = (i: number) => {
    const c = Math.max(0, Math.min(total - 1, i));
    setKi(c);
    setSi(0); setHitchPhase(0);
    cursor.current = { knot: c, action: 0, done: false, hitchPhase: 0 };
    void persist(c, false, 0, 0);
    setReplay((r) => r + 1);
  };
  const finishWeaving = () => {
    setDone(true);
    void persist(total, true, 0, 0);
  };
  const nextKnot = () => {
    if (ki >= total - 1) {
      finishWeaving();
      return;
    }
    goKnot(ki + 1);
  };

  // Preview / practice navigation. It never writes to project progress.
  const jumpToKnot = (target: number, opts?: { switchJump?: boolean; finish?: boolean; action?: number; hitchPhase?: number }) => {
    const idx = Math.max(0, Math.min(total - 1, target));
    modeRef.current = 'preview';
    setPlaying(false);
    if (opts?.finish) {
      setPreviewFinish(true);
      setMode('preview');
      setKi(idx);
      setSi(0); setHitchPhase(0);
      setPhase(.35);
      setShowSwitchSteps(false);
      setReplay((r) => r + 1);
      return;
    }
    const knot = plan.knots[idx];
    const targetSteps = stepsForKnot(plan, knot, lang);
    const focusStep = opts?.action === undefined
      ? (opts?.switchJump ? firstSwitchStepIndex(targetSteps) : 0)
      : Math.max(0, Math.min(targetSteps.length - 1, opts.action));
    const subphase = Math.max(0, Math.min(2, opts?.hitchPhase ?? (targetSteps[focusStep]?.kind === 'hitch' ? 2 : 0)));
    setPreviewFinish(false);
    setMode('preview');
    setKi(idx);
    setSi(focusStep);
    setHitchPhase(subphase);
    setPhase([.35, .719, 1][subphase]);
    setShowSwitchSteps(!!opts?.switchJump);
    setReplay((r) => r + 1);
  };
  const returnToWeave = () => {
    const r = realRef.current;
    modeRef.current = 'weave';
    setPlaying(false);
    setMode('weave');
    setPreviewFinish(false);
    setShowSwitchSteps(false);
    if (r.done) {
      setDone(true);
      return;
    }
    const active = Math.max(0, Math.min(total - 1, r.knot));
    const action = Math.max(0, r.action);
    const sub = Math.max(0, Math.min(2, r.hitchPhase));
    setDone(false);
    setKi(active);
    setSi(action);
    setHitchPhase(sub);
    setPhase([.35, .719, 1][sub]);
    cursor.current = { knot: active, action, done: false, hitchPhase: sub };
    setReplay((r) => r + 1);
  };
  const setProgressHere = () => {
    if (previewFinish) return;
    const target = ki;
    const r = realRef.current;
    const savedActive = Math.min(total - 1, r.knot);
    if (target === savedActive && r.action === 0 && r.hitchPhase === 0 && !r.done) return;
    const ahead = target > r.knot;
    const msg = lang === 'fa'
      ? `پیشرفت بافت به رج ${n(k.row)}، گره ${n(k.pos)} (گره کلی ${n(target + 1)}) منتقل شود؟ ${ahead ? 'گره‌های قبل از این نقطه کامل علامت می‌خورند؛ گره‌هایی که در برنامه رد کرده‌ای تأیید نمی‌شوند.' : 'گره‌های بعدی تا زمانی که واقعاً ببافی کامل حساب نمی‌شوند.'}`
      : `Set your weaving progress to Row ${n(k.row)}, knot ${n(k.pos)} (overall knot ${n(target + 1)})? ${ahead ? 'Knots before this point will be marked complete; skipped knots are not verified.' : 'Later knots will not count as complete until you weave them again.'}`;
    if (!window.confirm(msg)) return;
    modeRef.current = 'weave';
    setPlaying(false);
    setMode('weave');
    setPreviewFinish(false);
    setShowSwitchSteps(false);
    setDone(false);
    setKi(target);
    setSi(0); setHitchPhase(0);
    setPhase(.35);
    cursor.current = { knot: target, action: 0, done: false, hitchPhase: 0 };
    void persist(target, false, 0, 0);
    setReplay((r) => r + 1);
  };
  const openJump = () => {
    setJumpRow(previewFinish ? plan.rows : k.row);
    setJumpPos(previewFinish ? plan.cols : k.pos);
    setJumpOpen(true);
  };
  const currentRow = k.row;
  const prevRowIndex = currentRow > 1 ? plan.rowStart[currentRow - 2] : null;
  const nextRowIndex = currentRow < plan.rows ? plan.rowStart[currentRow] : null;
  const prevSwitchIndex = previewFinish ? null : adjacentInList(nav.switches, ki, -1);
  const nextSwitchIndex = previewFinish ? null : adjacentInList(nav.switches, ki, 1);
  const navPrevRow = () => { if (prevRowIndex != null) jumpToKnot(prevRowIndex); };
  const navNextRow = () => { if (nextRowIndex != null) jumpToKnot(nextRowIndex); };
  const navPrevKnot = () => { if (previewFinish) { jumpToKnot(total - 1); return; } if (ki > 0) jumpToKnot(ki - 1); };
  const navNextKnot = () => { if (!previewFinish && ki < total - 1) jumpToKnot(ki + 1); };
  const navPrevSwitch = () => { if (prevSwitchIndex != null) jumpToKnot(prevSwitchIndex, { switchJump: true }); };
  const navNextSwitch = () => { if (nextSwitchIndex != null) jumpToKnot(nextSwitchIndex, { switchJump: true }); };
  const jumpEvent = (e: CoachEvent) => {
    setJumpOpen(false);
    if (e.tags.includes('finish')) {
      jumpToKnot(total - 1, { finish: true });
      return;
    }
    jumpToKnot(e.knotIndex, { switchJump: e.tags.includes('interior-switch') || e.tags.includes('edge-switch') });
  };
  const jumpToRowKnot = () => {
    const idx = knotIndexAt(plan, jumpRow, jumpPos);
    if (idx == null) return;
    setJumpOpen(false);
    jumpToKnot(idx);
  };

  const goAction = (a: number, subphase = 0) => {
    const v = Math.max(0, Math.min(steps.length - 1, a));
    setPlaying(false);
    setSi(v); setHitchPhase(subphase);
    if (modeRef.current === 'weave') {
      cursor.current = { knot: ki, action: v, done: false, hitchPhase: subphase };
      void persist(ki, false, v, subphase);
    }
    setReplay((r) => r + 1);
  };
  const nextAction = () => {
    if (modeRef.current === 'preview') {
      if (fast) {
        if (ki < total - 1) jumpToKnot(ki + 1);
        else jumpToKnot(total - 1, { finish: true });
        return;
      }
      if (step.kind === 'hitch' && hitchPhase < 2) { setPlaying(false); setHitchPhase(hitchPhase + 1); setReplay((r) => r + 1); return; }
      if (si < steps.length - 1) { setPlaying(false); setSi(si + 1); setHitchPhase(0); setReplay((r) => r + 1); return; }
      if (ki < total - 1) { jumpToKnot(ki + 1); return; }
      jumpToKnot(total - 1, { finish: true });
      return;
    }
    if (inFlight.current) return;
    if (!fast && step.kind === 'hitch' && hitchPhase < 2) { goAction(si, hitchPhase + 1); return; }
    if (fast || si >= steps.length - 1) nextKnot(); else goAction(si + 1);
  };
  const prevAction = () => {
    if (modeRef.current === 'preview') {
      if (fast) {
        if (ki > 0) jumpToKnot(ki - 1);
        return;
      }
      if (step.kind === 'hitch' && hitchPhase > 0) { setPlaying(false); setHitchPhase(hitchPhase - 1); setReplay((r) => r + 1); return; }
      if (si > 0) {
        const p = si - 1;
        setPlaying(false);
        setSi(p);
        setHitchPhase(steps[p]?.kind === 'hitch' ? 2 : 0);
        setReplay((r) => r + 1);
        return;
      }
      if (ki > 0) {
        const prevSteps = stepsForKnot(plan, plan.knots[ki - 1], lang);
        const last = prevSteps.length - 1;
        jumpToKnot(ki - 1, { action: last, hitchPhase: prevSteps[last]?.kind === 'hitch' ? 2 : 0 });
      }
      return;
    }
    if (inFlight.current) return;
    if (!fast && step.kind === 'hitch' && hitchPhase > 0) { goAction(si, hitchPhase - 1); return; }
    if (fast || si === 0) { if (ki > 0) goKnot(ki - 1); } else goAction(si - 1, steps[si - 1]?.kind === 'hitch' ? 2 : 0);
  };
  const nextRow = () => navNextRow();
  const prevRow = () => navPrevRow();
  const pct = Math.round(((done ? total : ki) / total) * 100);
  const nextStep = steps[si + 1];
  const nextText = nextStep ? stepSummary(nextStep, lang, n) : ki < total - 1 ? (lang==='fa'?'گره بعدی':'the next knot') : (lang==='fa'?'پایان دستبند':'the end of the bracelet');
  const cl = (c: number) => colorLabel(plan, c, lang);
  const cn = (c: number) => colorName(plan.palette[c], lang);
  const color = plan.palette[k.color];
  const baseColor = plan.palette[plan.baseColor];
  const sw = colorSwitchInfo(plan, k, lang);
  const compactText = lang === 'fa'
    ? `گره ${k.type} با نخ ${cn(k.color)} روی نخ پایه ${n(k.col)} · ${k.dir === 'R' ? 'چپ به راست →' : 'راست به چپ ←'}${step.kind === 'hitch' ? ` · نیم‌گره ${n(step.hitch?.n ?? 1)}` : ''}`
    : `Knot ${k.type} · thread ${cn(k.color)} · base ${n(k.col)} · ${k.dir === 'R' ? 'left → right' : 'right ← left'}${step.kind === 'hitch' ? ` · half-hitch ${step.hitch?.n ?? 1}` : ''}`;
  const inactiveForDiagram = (threadCtx?.inactive ?? []).filter((t) => t.status !== 'carried' && t.status !== 'finished').map((t) => ({ color: t.hex, label: t.letter }));
  const holdText = sw
    ? sw.holdText
    : step.kind==='hitch'
    ? (lang==='fa'?`نخ پایه ${n(k.col)} را با شست و اشاره سفت و صاف نگه دار.`:`Keep base thread ${n(k.col)} straight and taut with thumb and finger.`)
    : step.kind==='tuck'
      ? (lang==='fa'?'گره‌های رج را با انگشت نگه دار تا نخ قبلی از پشت جا بیفتد.':'Keep the finished row steady while the old thread goes behind.')
      : (lang==='fa'?'نخ‌های پایه را یک‌جا صاف و کشیده نگه دار.':'Keep the base threads straight and under light tension.');
  const moveText = sw
    ? sw.moveText
    : step.kind==='hitch'
    ? lang==='fa'
      ? `نخ ${cn(k.color)} — ${['از روی نخ پایه به سمت '+(k.dir==='R'?'راست':'چپ')+' رد کن','از زیر پایه و داخل حلقه بالا بیاور','به سمت '+(k.dir==='R'?'راست':'چپ')+' بکش تا نیم‌گره بنشیند'][hitchPhase]}.`
      : `${cn(k.color)} — ${['cross it OVER the base toward the '+(k.dir==='R'?'right':'left'),'pass it UNDER and up through the loop','pull it up and to the '+(k.dir==='R'?'right':'left')+' until snug'][hitchPhase]}.`
    : step.kind==='float'
      ? (lang==='fa'?`نخ ${cn(k.color)} را کامل از پشت رج رد کن؛ در نمای رویم نباید دیده شود.`:`Carry ${cn(k.color)} behind the row; it must not show on the front.`)
      : step.kind==='switch'
        ? (lang==='fa'?`نخ قبلی را کنار بگذار و نخ ${cn(k.color)} را از پشت پایه‌ها بالا بیاور.`:`Move the old thread aside and bring ${cn(k.color)} up from behind the base threads.`)
        : step.kind==='introduce' || step.kind==='retire'
          ? (lang==='fa'?`نخ ${cn(k.color)} را از پشت رج، هم‌جهت با پایه‌ها بخوابان.`:`Lay ${cn(k.color)} behind the row, parallel to the base threads.`)
          : (lang==='fa'?`نخ ${cn(k.color)} را از لبه ${k.dir==='R'?'چپ':'راست'} شروع کن و روی پایه‌ها حرکت بده.`:`Start ${cn(k.color)} at the ${k.dir==='R'?'left':'right'} edge and move across the base.`);

  // keyboard (for tablets with keyboards / pedals)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (done || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); nextAction(); }
      if (e.key === 'ArrowLeft') prevAction();
      if (e.key === 'ArrowDown' && fast) nextRow();
      if (e.key === 'ArrowUp' && fast) prevRow();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  });

  const live = useMemo(
    () => renderBracelet(d.comp.grid, plan, { px: 7, aspect: d.aspect, view: 'front', shape: 'flat', closure: proj.bracelet.closure, ends: false, baseColor: plan.palette[plan.baseColor], progress: ki, highlight: ki }),
    [d, ki],
  );
  const realDoneLimit = realRef.current.done ? total : Math.min(total, realRef.current.knot);
  const savedKnot = plan.knots[Math.max(0, Math.min(total - 1, realRef.current.done ? total - 1 : realRef.current.knot))];
  const canSetProgress = mode === 'preview' && !previewFinish && (
    ki !== Math.min(total - 1, realRef.current.knot) ||
    realRef.current.action !== 0 || realRef.current.hitchPhase !== 0 || realRef.current.done
  );
  const eventLabels: Record<CoachEventKind, string> = {
    'first': lang === 'fa' ? 'اولین گره' : 'First knot',
    'row': lang === 'fa' ? 'تغییر جهت رج' : 'Row turn',
    'new-color': lang === 'fa' ? 'رنگ جدید' : 'New color',
    'reuse-color': lang === 'fa' ? 'استفاده دوباره از رنگ' : 'Reused color',
    'interior-switch': lang === 'fa' ? 'تعویض داخل رج' : 'Interior switch',
    'edge-switch': lang === 'fa' ? 'تعویض لبه' : 'Edge switch',
    'finish': lang === 'fa' ? 'پایان و بستن' : 'Finishing',
  };
  const filterKinds: (CoachEventKind | 'all')[] = ['all', 'first', 'row', 'new-color', 'reuse-color', 'interior-switch', 'edge-switch', 'finish'];
  const filteredEvents = eventFilter === 'all'
    ? nav.events
    : nav.events.filter((e) => e.tags.includes(eventFilter as CoachEventKind));
  const modeBar = (
    <div className={`coach-mode-bar ${mode}`} data-testid="coach-mode" data-mode={mode}>
      {mode === 'weave' ? (
        <>
          <span className="coach-mode-label">
            <i className="coach-mode-dot" aria-hidden="true" />
            <b>{lang === 'fa' ? 'حالت بافت' : 'Weaving mode'}</b>
            <small>{lang === 'fa'
              ? `پیشرفت ذخیره‌شده: رج ${n(savedKnot.row)} · گره ${n(savedKnot.pos)}`
              : `Saved progress: Row ${n(savedKnot.row)} · knot ${n(savedKnot.pos)}`}</small>
          </span>
          <button type="button" className="chip" data-testid="coach-enter-preview" onClick={() => jumpToKnot(ki)}>
            {lang === 'fa' ? 'پیش‌نمایش / تمرین' : 'Preview / Practice'}
          </button>
        </>
      ) : (
        <>
          <div className="coach-preview-banner" data-testid="coach-preview-banner">
            <b><i className="coach-mode-dot preview" aria-hidden="true" /> {lang === 'fa' ? 'حالت پیش‌نمایش / تمرین' : 'Preview / Practice mode'}</b>
            <small>{lang === 'fa'
              ? `تمرین و تماشا؛ بافت واقعی تو در رج ${n(savedKnot.row)} · گره ${n(savedKnot.pos)} محفوظ است.`
              : `Practice & playback only — your real weaving stays at Row ${n(savedKnot.row)} · knot ${n(savedKnot.pos)}.`}</small>
          </div>
          <div className="coach-preview-actions">
            <Btn small kind="primary" data-testid="coach-return-weave" onClick={returnToWeave}>
              {lang === 'fa' ? 'بازگشت به بافت من' : 'Return to my weaving'}
            </Btn>
            {canSetProgress && <Btn small kind="soft" data-testid="coach-set-progress" onClick={setProgressHere}>
              {lang === 'fa' ? 'پیشرفتم را اینجا تنظیم کن' : 'Set my progress here'}
            </Btn>}
          </div>
        </>
      )}
    </div>
  );
  const topBar = (
    <div className="weave-top">
      <button className="iconbtn flipx" onClick={async () => { if (modeRef.current === 'weave') await persist(); go(`project/${proj.id}`); }} aria-label={t('close')}><Icon name="back" /></button>
      <div className="weave-progress">
        <div className="bar"><i style={{ width: pct + '%' }} /></div>
        <span className="small">{t('progressLine', { p: pct, r: k.row, rt: plan.rows, k: ki + 1, kt: total })}</span>
      </div>
    </div>
  );
  const jumpSheet = (
    <Sheet open={jumpOpen} onClose={() => setJumpOpen(false)} title={lang === 'fa' ? 'پرش به گره، رج یا تعویض رنگ' : 'Jump to a knot, row or color switch'}>
      <div className="coach-jump-sheet" data-testid="coach-jump-panel">
        <p className="muted small">{lang === 'fa'
          ? 'پرش‌ها حالت پیش‌نمایش/تمرین را باز می‌کنند و هرگز پیشرفت واقعی بافت را تغییر نمی‌دهند.'
          : 'Jumping opens Preview / Practice mode and never changes your real weaving progress.'}</p>
        <section className="coach-jump-form" aria-label={lang === 'fa' ? 'پرش به رج و گره' : 'Jump to row and knot'}>
          <label>
            <span>{lang === 'fa' ? 'رج' : 'Row'}</span>
            <input type="number" inputMode="numeric" min={1} max={plan.rows} value={jumpRow} data-testid="coach-jump-row-input"
              onChange={(e) => setJumpRow(Math.max(1, Math.min(plan.rows, Math.round(Number(e.target.value) || 1))))} />
          </label>
          <label>
            <span>{lang === 'fa' ? 'گره در رج' : 'Knot in row'}</span>
            <input type="number" inputMode="numeric" min={1} max={plan.cols} value={jumpPos} data-testid="coach-jump-pos-input"
              onChange={(e) => setJumpPos(Math.max(1, Math.min(plan.cols, Math.round(Number(e.target.value) || 1))))} />
          </label>
          <Btn small kind="primary" onClick={jumpToRowKnot} disabled={knotIndexAt(plan, jumpRow, jumpPos) == null} data-testid="coach-jump-go">
            {lang === 'fa' ? 'برو' : 'Go'}
          </Btn>
        </section>
        <section className="coach-map-wrap">
          <div className="coach-map-head">
            <b>{lang === 'fa' ? 'پیش‌نمایش الگو' : 'Pattern preview'}</b>
            <small>{lang === 'fa' ? 'روی هر خانه بزن تا همان گره باز شود' : 'Tap any knot to open it'}</small>
          </div>
          <div className="coach-map-scroll" dir="ltr">
            <div className="coach-pattern-map" data-testid="coach-pattern-map" role="grid" aria-label={lang === 'fa' ? 'نقشه گره‌ها' : 'Pattern knot map'}
              style={{ gridTemplateColumns: `repeat(${plan.cols}, minmax(16px, 1fr))` }}>
              {Array.from({ length: plan.rows }, (_, r) => Array.from({ length: plan.cols }, (_, c) => {
                const row = r + 1, col = c + 1;
                const idx = knotIndexAtCell(plan, row, col);
                if (idx == null) return <span key={`${row}-${col}`} className="coach-map-cell empty" aria-hidden="true" />;
                const knot = plan.knots[idx];
                const colorIdx = d.comp.grid.cells[r * plan.cols + c];
                const isSwitch = knot.firstUse || knot.colorChange || knot.tuckPrevious !== undefined;
                const isCurrent = !previewFinish && idx === ki;
                return (
                  <button
                    key={idx}
                    type="button"
                    role="gridcell"
                    className={`coach-map-cell${isCurrent ? ' current' : ''}${idx < realDoneLimit ? ' real-done' : ''}${isSwitch ? ' switch' : ''}${knot.i === 0 ? ' first' : ''}`}
                    style={{ background: plan.palette[colorIdx] }}
                    data-testid={'coach-cell-' + knot.i}
                    data-row={row}
                    data-col={col}
                    data-knot={knot.i}
                    aria-label={lang === 'fa'
                      ? `رج ${n(row)}، گره ${n(col)}، گره کلی ${n(knot.i + 1)}${isSwitch ? '، تعویض رنگ' : ''}`
                      : `Row ${n(row)}, knot ${n(col)}, overall knot ${n(knot.i + 1)}${isSwitch ? ', color switch' : ''}`}
                    aria-pressed={isCurrent}
                    onClick={() => { setJumpOpen(false); jumpToKnot(knot.i); }}
                  />
                );
              }))}
            </div>
          </div>
          <div className="coach-map-legend muted small">
            <span><i className="src-current" />{lang === 'fa' ? 'گره فعلی' : 'Current'}</span>
            <span><i className="src-done" />{lang === 'fa' ? 'بافته‌شده' : 'Real progress'}</span>
            <span><i className="src-switch" />{lang === 'fa' ? 'تعویض رنگ' : 'Color switch'}</span>
          </div>
        </section>
        <section className="coach-events" data-testid="coach-events">
          <div className="coach-map-head">
            <b>{lang === 'fa' ? 'رویدادهای مهم' : 'Important events'}</b>
            <small>{lang === 'fa' ? `${n(filteredEvents.length)} مورد` : `${n(filteredEvents.length)} events`}</small>
          </div>
          <div className="coach-event-filters" role="group" aria-label={lang === 'fa' ? 'فیلتر رویدادها' : 'Filter events'}>
            {filterKinds.map((kind) => (
              <button key={kind} type="button" className={'chip ' + (eventFilter === kind ? 'on' : '')} aria-pressed={eventFilter === kind} data-testid={'coach-filter-' + kind} onClick={() => setEventFilter(kind)}>
                {kind === 'all' ? (lang === 'fa' ? 'همه' : 'All') : eventLabels[kind]}
              </button>
            ))}
          </div>
          <div className="coach-event-list">
            {filteredEvents.map((e) => (
              <button key={e.id} type="button" className={'coach-event ' + e.kind} data-testid={'coach-event-' + e.id} data-kind={e.kind} data-tags={e.tags.join(' ')} data-knot={e.knotIndex} onClick={() => jumpEvent(e)}>
                <b>{e.tags.includes('finish') ? (lang === 'fa' ? 'پایان دستبند' : 'Finishing the bracelet') : (lang === 'fa' ? `رج ${n(e.row)} · گره ${n(e.position)} (کلی ${n(e.knotIndex + 1)})` : `Row ${n(e.row)} · Knot ${n(e.position)} · overall ${n(e.knotIndex + 1)}`)}</b>
                <span>{e.tags.map((tag) => <em key={tag} data-tag={tag}>{eventLabels[tag]}</em>)}</span>
                {(e.tags.includes('edge-switch') || e.tags.includes('interior-switch')) && (
                  <small>{e.technique === 'flat'
                    ? (e.tuck ? (lang === 'fa' ? 'آلفای تخت · ورود نخ قبلی بین دو نیم‌گره' : 'Flat Alpha · interior tuck (old thread between half-hitches)') : (lang === 'fa' ? 'آلفای تخت · تعویض معمولی لبه' : 'Flat Alpha · ordinary edge switch'))
                    : (lang === 'fa' ? 'آلفای معمولی' : 'Standard Alpha')}</small>
                )}
              </button>
            ))}
          </div>
        </section>
      </div>
    </Sheet>
  );
  const jumpBar = (
    <section className="coach-jumpbar" data-testid="coach-jumpbar" aria-label={lang === 'fa' ? 'پیمایش گره‌ها' : 'Knot navigation'}>
      <div className="jump-group">
        <span>{lang === 'fa' ? 'رج' : 'Row'}</span>
        <button type="button" aria-label={lang === 'fa' ? 'رج قبل' : 'Previous row'} data-testid="coach-prev-row" disabled={previewFinish || prevRowIndex == null} onClick={navPrevRow}>‹</button>
        <button type="button" aria-label={lang === 'fa' ? 'رج بعد' : 'Next row'} data-testid="coach-next-row" disabled={previewFinish || nextRowIndex == null} onClick={navNextRow}>›</button>
      </div>
      <div className="jump-group">
        <span>{lang === 'fa' ? 'گره' : 'Knot'}</span>
        <button type="button" aria-label={lang === 'fa' ? 'گره قبل' : 'Previous knot'} data-testid="coach-prev-knot" disabled={!previewFinish && ki === 0} onClick={navPrevKnot}>‹</button>
        <button type="button" aria-label={lang === 'fa' ? 'گره بعد' : 'Next knot'} data-testid="coach-next-knot" disabled={previewFinish || ki >= total - 1} onClick={navNextKnot}>›</button>
      </div>
      <div className="jump-group jump-switch-group">
        <button type="button" aria-label={lang === 'fa' ? 'تعویض رنگ قبل' : 'Previous color switch'} title={lang === 'fa' ? 'تعویض رنگ قبل' : 'Previous color switch'} data-testid="coach-prev-switch" disabled={prevSwitchIndex == null} onClick={navPrevSwitch}>‹</button>
        <button type="button" className="jump-next-colour" aria-label={lang === 'fa' ? 'تعویض رنگ بعد' : 'Next color switch'} data-testid="coach-next-switch" disabled={nextSwitchIndex == null} onClick={navNextSwitch}>
          <span>{lang === 'fa' ? 'رنگ بعدی' : 'Next colour'}</span><b aria-hidden="true">›</b>
        </button>
      </div>
      <button type="button" className="chip coach-level-chip" data-testid="coach-level-toggle" aria-pressed={fast} onClick={() => setLevel(fast ? 'beginner' : 'compact')}>
        {fast ? (lang === 'fa' ? 'فشرده' : 'Compact') : (lang === 'fa' ? 'مبتدی' : 'Beginner')}
      </button>
      <button type="button" className="chip jump-open" data-testid="coach-jump-open" onClick={openJump}>{lang === 'fa' ? 'پرش…' : 'Jump…'}</button>
    </section>
  );

  if (done) {
    return (
      <div className="page weave done-screen">
        <div className="celebrate" aria-live="polite">
          <Icon name="sparkle" size={48} />
          <h1>{t('finished')}</h1>
          <p>{t('finishedHint')}</p>
          <CanvasView canvas={renderBracelet(d.comp.grid, plan, { px: 9, aspect: d.aspect, view: 'front', shape: 'flat', closure: proj.bracelet.closure, ends: true, baseColor: plan.palette[plan.baseColor] })} alt={t('previewAlt')} className="done-img" />
          <FinishingGuide plan={plan} grid={d.comp.grid} bracelet={proj.bracelet} spec={d.spec} lang={lang}/>
          <div className="row-gap">
            <Btn kind="primary" icon="learn" onClick={() => go('learn/finishing')}>{t('howToFinish')}</Btn>
            <Btn icon="undo" onClick={() => { setDone(false); goKnot(total - 1); }}>{t('backToWeaving')}</Btn>
          </div>
          <Btn kind="ghost" onClick={() => go(`project/${proj.id}`)}>{t('close')}</Btn>
        </div>
      </div>
    );
  }

  if (previewFinish && mode === 'preview') {
    return (
      <div className="page weave coach-finish-preview" data-testid="coach-finish-preview">
        {topBar}
        {modeBar}
        <section className="card coach-finish-card">
          <span className="studio-eyebrow">{lang === 'fa' ? 'پیش‌نمایش پایان' : 'FINISHING PREVIEW'}</span>
          <h2>{lang === 'fa' ? 'آخرین گره را بزن، بعد دنباله‌ها را تمام کن' : 'Weave the last knot, then finish the tails'}</h2>
          <p className="muted">{lang === 'fa'
            ? 'این فقط پیش‌نمایش است. پس از آخرین گره، دنباله‌ها را پشت کار پنهان و با احتیاط کوتاه کن؛ پیشرفت واقعی تو دست‌نخورده مانده است.'
            : 'This is a preview. After the last knot, secure the working tails at the back and trim carefully. Your real weaving progress has not changed.'}</p>
          <div className="live-img" dir="ltr"><CanvasView canvas={renderBracelet(d.comp.grid, plan, { px: 9, aspect: d.aspect, view: 'front', shape: 'flat', closure: proj.bracelet.closure, ends: true, baseColor: plan.palette[plan.baseColor], progress: total })} alt={t('previewAlt')} /></div>
          <FinishingGuide plan={plan} grid={d.comp.grid} bracelet={proj.bracelet} spec={d.spec} lang={lang} compact/>
          <div className="row-gap">
            <Btn small kind="ghost" onClick={() => jumpToKnot(total - 1)}>{lang === 'fa' ? 'گره آخر' : 'Last knot'}</Btn>
            <Btn small kind="soft" onClick={() => go('learn/finishing')}>{t('howToFinish')}</Btn>
            <Btn small kind="primary" onClick={returnToWeave} data-testid="coach-return-weave-finish">{lang === 'fa' ? 'بازگشت به بافت من' : 'Return to my weaving'}</Btn>
          </div>
        </section>
        {jumpSheet}
      </div>
    );
  }

  return (
    <div className={`page weave level-${level}`} data-level={level}>
      {topBar}
      {modeBar}
      <section className="coach-location" data-testid="coach-location" data-knot-index={ki} data-row={k.row} data-pos={k.pos} data-col={k.col} data-mode={mode}><div><b>{lang==='fa'?'رج':'Row'} <span dir="ltr">{n(k.row)} / {n(plan.rows)}</span></b><small>{k.dir==='R'?'→':'←'} {lang==='fa'?(k.dir==='R'?'چپ به راست':'راست به چپ'):(k.dir==='R'?'Left to right':'Right to left')}</small></div><div><b>{lang==='fa'?'گره':'Knot'} <span dir="ltr">{n(k.pos)} / {n(plan.cols)}</span></b><small>{lang==='fa'?'نخ پایه شماره':'Base string'} <span dir="ltr">{n(k.col)}</span></small></div><div className="coach-row-preview" dir="ltr">{Array.from({length:plan.cols},(_,i)=>{const index=(k.row-1)*plan.cols+i;const target=d.comp.grid.cells[index];const found=plan.knots[plan.rowStart[k.row-1]+(k.dir==='R'?i:plan.cols-1-i)];return <div key={i} className={i+1===k.col?'active':found.i<ki?'tied':''}><i style={{background:plan.palette[target]}}/><small>{n(i+1)}</small></div>})}</div></section>
      {jumpBar}
      <section className="coach-overview-card" data-testid="coach-overview" aria-label={lang==='fa'?'نمای کلی نقش دستبند':'Full bracelet overview'}>
        <BraceletOverview plan={plan} grid={d.comp.grid} ki={ki} done={false} onJump={(i) => { setJumpOpen(false); jumpToKnot(i); }} testIdPrefix="coach-mini-" fa={lang==='fa'} label={lang==='fa'?'دستبند تو — کل نقش':'Your bracelet — full pattern'} />
      </section>
      {expanded && <RowStrip plan={plan} ki={ki} onJump={(i) => jumpToKnot(i)} />}

      <div className="current card" style={{ ['--thread' as any]: color }}>
        <div className="current-head">
          <ColorDot hex={color} letter={letter(k.color)} />
          <div>
            <div className="muted small">{t('tieWith')}</div>
            <b className="big">{cn(k.color)}</b>
          </div>
          <div className="knot-badge" dir="ltr">
            <b>{k.type}</b>
            <small>{k.dir === 'R' ? '→' : '←'}</small>
          </div>
        </div>
        <div className="current-meta">
          <span>{t('onBaseString', { n: k.col })}</span>
          <span>{knotName(k.type, lang)}</span>
          {k.edge && <span className="tag">{t('edgeKnot')}</span>}
          {k.colorChange && <span className="tag warn">{t('colorChange')}</span>}
          {k.firstUse && <span className="tag warn">{t('newThread')}</span>}
        </div>
      </div>

      {sw && <section className="switch-card" data-testid="coach-switch" data-mode={mode} data-technique={sw.technique} data-location={sw.location} data-from={sw.from ?? ''} data-tuck={sw.tuck ? '1' : '0'} data-first-use={sw.firstUse ? '1' : '0'} data-reuse={sw.reuse ? '1' : '0'} data-old-last={sw.oldLastUse ? '1' : '0'}>
        <div className="switch-card-head"><h3>{sw.firstUse ? (lang==='fa'?'معرفی نخ جدید':'Introduce the new thread') : sw.technique==='flat' && sw.tuck ? (lang==='fa'?'تعویض رنگ آلفای تخت':'Flat Alpha colour switch') : (lang==='fa'?'تعویض رنگ':'Colour switch')}</h3><div className="switch-badges">
          <span>{sw.technique==='flat'?(lang==='fa'?'آلفای تخت':'Flat Alpha'):(lang==='fa'?'آلفای معمولی':'Standard Alpha')}</span>
          <span>{lang==='fa'?{ 'left edge':'لبه چپ','right edge':'لبه راست','inside the row':'داخل رج' }[sw.location]:sw.location}</span>
          {sw.technique==='flat' && !sw.tuck && sw.location!=='inside the row' && <span>{lang==='fa'?'تعویض معمولی لبه':'ordinary edge switch'}</span>}
          {sw.firstUse && <span>{lang==='fa'?'اولین استفاده':'first use'}</span>}
          {sw.reuse && !sw.firstUse && <span>{lang==='fa'?'استفاده دوباره':'reuse'}</span>}
          {sw.oldLastUse && <span>{lang==='fa'?'آخرین گره نخ قبلی':'last use of old thread'}</span>}
        </div></div>
        <div className="switch-threads">
          <div className="switch-thread"><i style={{background: sw.from!==null?plan.palette[sw.from]:'#b9b1a4'}}/><div><b data-testid="switch-old">{sw.from!==null?cl(sw.from):(lang==='fa'?'اولین نخ':'first thread')}</b><small>{sw.from!==null?(lang==='fa'?`قبلی · جایگاه ${n(sw.oldPosition)}`:`previous · position ${n(sw.oldPosition)}`):(lang==='fa'?'نخ قبلی وجود ندارد':'no previous thread')}</small></div></div>
          <span className="switch-arrow" aria-hidden="true">→</span>
          <div className="switch-thread"><i style={{background:plan.palette[sw.to]}}/><div><b data-testid="switch-new">{cl(sw.to)}</b><small>{lang==='fa'?`جدید · جایگاه ${n(sw.newPosition)}`:`new · position ${n(sw.newPosition)}`}</small></div></div>
        </div>
        <SwitchPlayer plan={plan} info={sw} lang={lang} inactive={threadCtx?.inactive ?? []} compact={fast}/>
        <div className="switch-holdmove"><span><b>{lang==='fa'?'نگه دار':'Hold'}:</b> {sw.holdText}</span><span><b>{lang==='fa'?'حرکت بده':'Move'}:</b> {sw.moveText}</span>{sw.from!==null&&<span><b>{lang==='fa'?'نخ قبلی':'Old thread'}:</b> {sw.oldPlacement}</span>}<span><b>{lang==='fa'?'نخ جدید':'New thread'}:</b> {sw.newPlacement}</span></div>
        <details className="switch-details" open={showSwitchSteps} onToggle={(e) => setShowSwitchSteps((e.currentTarget as HTMLDetailsElement).open)}><summary>{lang==='fa'?`حرکت‌های این تعویض (${n(sw.sequence.length)})`:`Movements in this switch (${n(sw.sequence.length)})`}</summary><ol className="switch-sequence" data-testid="coach-switch-sequence">{sw.sequence.map((m)=><li key={m.key}>{m.text}</li>)}</ol></details>
        <p className="switch-note" data-testid="switch-expected"><b>{lang==='fa'?'نتیجه: ':'Expected: '}</b>{sw.expected}</p>
      </section>}

      <section className="card mono-coach-step coach-instruction coach-now" aria-live="polite"><div className="coach-step-head"><span className="studio-eyebrow">{lang==='fa'?'الان انجام بده':'DO THIS NOW'}</span><small>{n(si+1)} / {n(steps.length)} {lang==='fa'?'حرکت':'actions'}</small></div>
        <h2>{({row:lang==='fa'?'شروع رج':'Start the row',edge:lang==='fa'?'گره لبه':'Edge knot',float:lang==='fa'?'نخ را از پشت بیاور':'Bring the thread across the back',introduce:lang==='fa'?'نخ جدید بردار':'Pick up a new thread',switch:lang==='fa'?'رنگ را عوض کن':'Change colour',hold:lang==='fa'?'نخ پایه را نگه دار':'Hold the base thread',hitch:lang==='fa'?'نیم‌گره '+n(step.hitch?.n??1):'Half-hitch '+(step.hitch?.n??1),tuck:lang==='fa'?'نخ قبلی را جا بده':'Tuck the previous thread',retire:lang==='fa'?'نخ تمام‌شده را کنار بگذار':'Secure the finished thread'})[step.kind]}</h2>
        <p data-testid="coach-action" data-saved-action={savedAction} data-hitch-phase={hitchPhase} aria-busy={saving}>{fast ? compactText : step.kind==='hitch'?(lang==='fa'?[
          'نخ گره‌زن را از روی نخ پایه به سمت '+(step.hitch?.dir==='f'?'راست':'چپ')+' رد کن تا شکل '+(step.hitch?.dir==='f'?'۴':'۴ معکوس')+' بسازد.',
          'سر نخ گره‌زن را از زیر نخ پایه و از داخل حلقه بالا بیاور. هنوز محکم نکش.',
          'نخ پایه را ثابت نگه دار و نخ گره‌زن را آرام به بالا و '+(step.hitch?.dir==='f'?'راست':'چپ')+' بکش تا نیم‌گره بسته شود.'
        ]:[
          'Cross the working thread OVER the base toward the '+(step.hitch?.dir==='f'?'right':'left')+', making a '+(step.hitch?.dir==='f'?'4':'mirrored 4')+'.',
          'Pass the working end UNDER the base and up through the loop. Do not tighten yet.',
          'Keep the base taut. Gently pull the working end up and '+(step.hitch?.dir==='f'?'right':'left')+' to tighten this half-hitch.'
        ])[hitchPhase]:step.text}</p>
        {step.kind==='hitch'&&!fast&&<small className="muted">{lang==='fa'?'حرکت '+n(hitchPhase+1)+' از ۳ در این نیم‌گره':'Motion '+(hitchPhase+1)+' of 3 in this half-hitch'}</small>}
        {fast
          ? <div className="coach-compact-meta" data-testid="coach-compact-summary">
              <span><i className="coach-dot" style={{ background: color }} aria-hidden="true"/>{cn(k.color)}</span>
              <span>{lang==='fa'?`پایه ${n(k.col)}`:`base ${n(k.col)}`}</span>
              <span>{k.type} · {k.dir==='R'?'→':'←'}</span>
              <span>{lang==='fa'?'حالت فشرده':'Compact level'}</span>
            </div>
          : <div className="coach-holdmove"><div><span>{lang==='fa'?'نگه دار':'HOLD'} <i className="coach-dot" style={{background:baseColor}} aria-hidden="true"/></span><b data-testid="coach-hold">{holdText}</b></div><div><span>{lang==='fa'?'حرکت بده':'MOVE'} <i className="coach-dot" style={{background:color}} aria-hidden="true"/></span><b data-testid="coach-move">{moveText}</b></div></div>}
      </section>
      <section className="card coach-follow" aria-live="polite">
        <div className="coach-hitches" aria-label={lang==='fa'?'دو نیم‌گره':'Two half-hitches'}>{(k.type==='F'?['f','f']:k.type==='B'?['b','b']:k.type==='FB'?['f','b']:['b','f']).map((h,i)=><div key={i} className={completedHitches>i?'done':step.kind==='hitch'&&activeHitch===i?'active':''}><b>{completedHitches>i?'✓':n(i+1)}</b><span>{h==='f'?(lang==='fa'?'۴ معمولی':'Forward 4'):(lang==='fa'?'۴ برعکس':'Mirrored 4')}</span></div>)}</div>
        <div className="coach-result">
          <KnotResultPreview context={threadCtx} baseColor={baseColor} view={view} fa={lang==='fa'} workingColor={color}/>
          <div><b>{lang==='fa'?'بعد از گره کامل':'After the full knot'}</b><span>{lang==='fa'?'یک گره به رنگ '+cl(k.color)+' روی نخ پایه '+n(k.col)+'؛ نخ گره‌زن در سمت '+(k.gapAfter===k.col?'راست':'چپ')+' آن می‌ماند.':'One '+cl(k.color)+' knot on base '+k.col+'; working thread ends on its '+(k.gapAfter===k.col?'right':'left')+'.'}</span></div>
        </div>
        <small className="coach-next" data-testid="coach-next">{lang==='fa'?'بعدی: ':'Next: '}{nextText}</small>
      </section>
      <details className="coach-trouble" data-testid="coach-trouble"><summary>{lang==='fa'?'چیزی درست نشد؟ عیب‌یابی':'Something looks wrong? Troubleshoot'}</summary>
        <dl>
          <dt>{lang==='fa'?'گره به رنگ نخ پایه است':'The knot shows the base colour'}</dt><dd>{lang==='fa'?'نیم‌گره دوم کامل نشده یا نخ گره‌زن از حلقه رد نشده. همان گره را با سنجاق باز کن و از حرکت ۲ تکرار کن.':'The second half-hitch did not close or the working end missed the loop. Loosen that knot with a pin and repeat from motion 2.'}</dd>
          <dt>{lang==='fa'?'جهت گره برعکس شد':'The knot came out in the opposite direction'}</dt><dd>{lang==='fa'?'حرکت اول از زیر انجام شده، نه از رو. شکل ۴ باید '+(k.dir==='R'?'معمولی':'برعکس')+' دیده شود؛ گره را باز کن و جهت رد کردن را عوض کن.':'The first crossing went under instead of over. The 4 must read '+(k.dir==='R'?'normally':'mirrored')+'; undo it and cross from the other side.'}</dd>
          <dt>{lang==='fa'?'گره شل است یا فاصله دارد':'Loose knot or gaps between knots'}</dt><dd>{lang==='fa'?'هر نیم‌گره را قبل از نیم‌گره بعد محکم کن. نخ پایه را ثابت نگه دار؛ کشیدن کل دستبند گره‌های قبلی را شل می‌کند.':'Tighten each half-hitch before starting the next. Keep the base anchored; pulling the whole bracelet loosens earlier knots.'}</dd>
          <dt>{lang==='fa'?'لبه‌ها کج یا پله‌ای شده‌اند':'The edges are wavy or stepped'}</dt><dd>{lang==='fa'?'شمارش نخ پایه را بررسی کن؛ گره لبه باید دور نخ پایه بپیچد، نه دور نخ گره‌زن. فشار یکنواخت و کشیدن نخ به سمت بالا-کنار کمک می‌کند.':'Check the base-string count; the edge knot must wrap around a base string, not the working thread. Even tension and pulling up-and-sideways keeps the edge straight.'}</dd>
          <dt>{lang==='fa'?'رنگ عوض نشد یا رنگ قبلی ظاهر شد':'The colour did not switch'}</dt><dd>{lang==='fa'?'نخ جدید باید با یک گره کامل شروع شود و دنباله‌اش پشت رج بماند. اگر رنگ قبلی دیده می‌شود، آن گره هنوز با نخ قدیمی زده شده است.':'The new colour must start with a full knot and its tail must lie behind the row. If the old colour appears, that knot was still tied with the old working thread.'}</dd>
        </dl>
      </details>
      <div className="anim-wrap coach-animation">
        {step.kind === 'row' && <RowTransitionDemo plan={plan} ki={ki} lang={lang} compact={fast}/>}
        <KnotAnim
          hitches={k.type === 'F' ? ['f', 'f'] : k.type === 'B' ? ['b', 'b'] : k.type === 'FB' ? ['f', 'b'] : ['b', 'f']}
          active={Math.max(0, activeHitch)}
          color={color}
          baseColor={baseColor}
          carried={k.carried.map((c) => plan.palette[c])}
          inactive={inactiveForDiagram}
          tuckColor={k.tuckPrevious!==undefined&&completedHitches>=1?plan.palette[k.tuckPrevious]:undefined}
          tuckLabel={lang==='fa'?'نخ رنگ قبلی':'Previous working thread'}
          manualProgress={step.kind==='tuck'?0:playing?undefined:(phase??0.35)}
          playing={playing}
          speed={speed}
          view={view}
          replayKey={replay + si * 100}
          labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }}
          baseLabel={t('onBaseString', { n: k.col })}
          baseNumber={k.col}
          fa={lang==='fa'}
          compact={fast}
          contrastNote={lang==='fa'?'رنگ نخ پایه فقط در شکل تغییر کرده':'Base colour changed in diagram only'}
          onDone={() => {setPlaying(false);setPhase(1);}}
        />
        <div className="anim-legend muted small"><span><i />{lang==='fa'?'روی نخ':'in front'}</span><span><i className="lg-back" />{lang==='fa'?'پشت نخ':'behind base'}</span><span>→ {t('pull')}</span></div>
        <div className="anim-ctl">
          {step.kind==='hitch'&&!fast&&<div className="coach-phase-buttons" role="group" aria-label={lang==='fa'?'حرکت نیم‌گره':'Half-hitch phases'}>{[.35,.719,1].map((p,i)=><button key={p} className={'chip '+(phase===p&&!playing?'on':'')} aria-pressed={phase===p&&!playing} data-testid={'coach-phase-'+i} onClick={()=>{setPlaying(false);setPhase(p);}}>{[lang==='fa'?'۱. از رو':'1. Over',lang==='fa'?'۲. زیر و حلقه':'2. Through loop',lang==='fa'?'۳. بکش':'3. Tighten'][i]}</button>)}</div>}
          <IconBtn icon="replay" label={t('replay')} onClick={() => { setPhase(undefined);setReplay((r) => r + 1); setPlaying(true); }} />
          <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? t('pause') : t('play')} active={playing} onClick={() => {setPhase(undefined);setPlaying(!playing);}} />
          <button type="button" className={'chip coach-view-toggle' + (view === 'back' ? ' on' : '')} data-testid="coach-view-toggle" data-view={view} onClick={() => setView(view === 'front' ? 'back' : 'front')}>
            {view === 'front' ? (lang==='fa'?'نمای رو':'Front view') : (lang==='fa'?'نمای پشت':'Back view')}
          </button>
          <button className="chip" onClick={() => setSettings({ animSpeed: speed >= 2 ? 0.5 : speed + 0.5 })} aria-label={t('speed')}>{n(speed, 1)}×</button>
        </div>
      </div>
      <section className="card coach-live-view" data-testid="coach-live-view" data-knot-index={ki} data-mode={mode}>
        <div className="coach-live-head">
          <span className="studio-eyebrow">{lang==='fa'?'دستبند واقعی تو':'YOUR REAL BRACELET'}</span>
          <ViewBadge view={view} fa={lang==='fa'} />
        </div>
        <LocalBraceletView plan={plan} grid={d.comp.grid} ki={ki} done={false} compact={fast} fa={lang==='fa'} />
        <div className="coach-inactive-strip" data-testid="coach-inactive-threads">
          {inactiveForDiagram.length > 0
            ? inactiveForDiagram.slice(0, 5).map((t) => <span key={t.color} className="coach-inactive-thread"><i style={{ background: t.color, boxShadow: `0 0 0 2px ${threadPaint(t.color).halo}, 0 0 0 3px #d2c3b0` }} />{t.label}</span>)
            : <span className="muted small">{lang==='fa'?'همه نخ‌های معرفی‌شده فعال‌اند.':'All introduced threads are currently active.'}</span>}
        </div>
      </section>
      <button className="link" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>{lang==='fa'?'این حرکت را متوجه نشدم':'I need help with this action'}</button>
      {help&&<div className="studio-tip"><p>{lang==='fa'?'اگر خود گره را بلد نیستی، درس آن را ببین. پیشرفت پروژه حفظ می‌شود.':'If you do not know this knot, open its lesson. Your project progress is retained.'}</p><Btn small onClick={async()=>{await persist();go('learn/'+({F:'forward',B:'backward',FB:'fb',BF:'bf'}[k.type]));}}>{lang==='fa'?'آموزش همین نوع گره':'Learn this knot type'}</Btn></div>}
      <Btn block onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{lang==='fa'?'نقشه و گزینه‌های بیشتر':'Pattern & more options'}</Btn>
      {expanded && <>
      <Seg value={level} onChange={(v:'beginner'|'compact')=>setLevel(v)} options={lang==='fa'?[{v:'beginner',l:'مبتدی — حرکت‌های راهنما'},{v:'compact',l:'فشرده — گره‌های تند'}]:[{v:'beginner',l:'Beginner — Guided actions'},{v:'compact',l:'Compact — Fast knots'}]} label={lang==='fa'?'سطح راهنمایی':'Coach detail level'}/>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={`${i === si ? 'on' : ''} ${i < si ? 'past' : ''} k-${s.kind}`}>
            <button onClick={() => { goAction(i); setReplay((r) => r + 1); }}>
              <span className="step-n">{n(i + 1)}</span>
              <span>{s.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="step-nav">
        <Btn small kind="ghost" icon="back" className="flipx-icon" onClick={() => goAction(si - 1)} disabled={si === 0}>{t('prevStep')}</Btn>
        <Btn small kind="ghost" icon="fwd" className="flipx-icon" onClick={() => goAction(si + 1)} disabled={si >= steps.length - 1}>{t('nextStep')}</Btn>
      </div>

      <div className="live card">
        <div className="muted small">{t('liveProgress')}</div>
        <div className="live-img" dir="ltr"><CanvasView canvas={live} alt={t('previewAlt')} /></div>
      </div>

      </>}
      <div className="weave-bottom" dir="ltr">
        {fast && <button className="wbtn" onClick={prevRow} aria-label={t('prevRow')}><Icon name="up" /><small>{t('row')}</small></button>}
        <button className="wbtn" onClick={prevAction} data-testid="coach-back" aria-label={t('back')} disabled={mode === 'preview' ? (fast ? ki === 0 : (ki === 0 && si === 0 && !(step.kind === 'hitch' && hitchPhase > 0))) : (ki === 0 && (fast || si === 0))}><Icon name="back" /><small>{t('back')}</small></button>
        <button className="wbtn primary" onClick={nextAction} disabled={saving && mode === 'weave'} data-testid="next-knot"><Icon name="check" /><span>{mode === 'preview'
          ? (fast
            ? (ki >= total - 1 ? (lang === 'fa' ? 'پایان پیش‌نمایش' : 'Finish preview') : (lang === 'fa' ? 'گره بعدی' : 'Next knot'))
            : (lang === 'fa' ? 'حرکت بعدی نمایش' : 'Next demo step'))
          : (!fast && step.kind === 'hitch' && hitchPhase < 2
            ? (lang === 'fa' ? 'انجام دادم، حرکت بعد' : 'Done, next motion')
            : fast || si >= steps.length - 1
              ? t('nextKnot')
              : (lang === 'fa' ? 'انجام دادم، بعدی' : 'Done, next step'))}</span></button>
        {fast && <button className="wbtn" onClick={nextRow} aria-label={t('nextRow')}><Icon name="down" /><small>{t('row')}</small></button>}
      </div>
      {jumpSheet}
    </div>
  );
}

function stepSummary(s: Step, lang: 'en'|'fa', n: (v:number)=>string): string {
  const fa = lang==='fa';
  switch(s.kind){
    case 'row': return fa?'شروع ردیف':'start the row';
    case 'edge': return fa?'گره دوم لبه':'second edge knot';
    case 'float': return fa?'آوردن نخ از پشت':'bring the thread across the back';
    case 'introduce': return fa?'برداشتن نخ جدید':'pick up the new thread';
    case 'switch': return fa?'تعویض رنگ':'change colour';
    case 'hold': return fa?'نگه داشتن نخ پایه':'hold the base thread';
    case 'hitch': return fa?`نیم‌گره ${n(s.hitch?.n??1)} (${s.hitch?.dir==='f'?'جلو':'عقب'})`:`half-hitch ${s.hitch?.n??1} (${s.hitch?.dir==='f'?'forward':'backward'})`;
    case 'tuck': return fa?'جا دادن نخ قبلی':'tuck the previous thread';
    case 'retire': return fa?'کنار گذاشتن نخ تمام‌شده':'secure the finished thread';
    default: return s.text;
  }
}

function RowStrip({ plan, ki, onJump }: { plan: ReturnType<typeof derive>['plan']; ki: number; onJump?: (i: number) => void }) {
  const { t, n, lang } = useStore();
  const k = plan.knots[ki];
  const rows = [k.row - 2, k.row - 1, k.row, k.row + 1].filter((r) => r >= 1 && r <= plan.rows);
  return (
    <div className="rowstrip" dir="ltr" aria-label={t('rowView')}>
      <div className="rs-cols">
        <span />
        {Array.from({ length: plan.cols }, (_, c) => <span key={c} className={c + 1 === k.col ? 'on' : ''}>{n(c + 1)}</span>)}
      </div>
      {rows.map((r) => {
        const start = plan.rowStart[r - 1];
        const cells = plan.knots.slice(start, start + plan.cols).sort((a, b) => a.col - b.col);
        return (
          <div key={r} className={`rs-row ${r === k.row ? 'cur' : ''}`}>
            <span className="rs-lab">{n(r)}{r % 2 ? '→' : '←'}</span>
            {cells.map((c) => (
              <span
                key={c.i}
                role={onJump ? 'button' : undefined}
                tabIndex={onJump ? 0 : undefined}
                className={`rs-cell ${c.i === ki ? 'on' : ''} ${c.i < ki ? 'done' : ''}`}
                style={{ background: plan.palette[c.color] }}
                title={`${c.type}`}
                aria-label={onJump ? (lang === 'fa' ? `رج ${n(c.row)}، گره ${n(c.pos)}` : `Row ${n(c.row)}, knot ${n(c.pos)}`) : undefined}
                onClick={onJump ? () => onJump(c.i) : undefined}
                onKeyDown={onJump ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJump(c.i); } } : undefined}
              >
                {c.i === ki ? c.type : ''}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
