import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, derive, go } from './store';
import { Btn, IconBtn, Seg, CanvasView, ColorDot, Sheet } from './components';
import { Icon } from './icons';
import { stepsForKnot, colorLabel, colorSwitchInfo, letter, knotName, type Step } from '../core/instructions';
import { BraceletOverview, KnotResultPreview, threadPaint } from './Instructional';
import { FinishingGuide } from './FinishingGuide';
import { WeavingSimulator } from './WeavingSimulator';
import { buildKnotFilm, filmActionRange, filmCaption, filmTimeForStep, phaseMarkersForStep, sampleSim, segmentAt } from '../core/weaving-sim';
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
  const [playT, setPlayT] = useState<number | null>(null);
  const [scrubT, setScrubT] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const [demoScope, setDemoScope] = useState<'full' | 'row'>('full');
  const autoAdvancing = useRef(false);
  const playLoopRef = useRef(0);
  const playStateRef = useRef({ t: 0, target: 1, dwell: 0 });
  const [expanded, setExpanded] = useState(false);
  const [theaterExpanded, setTheaterExpanded] = useState(false);
  const [hitchPhase, setHitchPhase] = useState(initialHitchPhase);
  const [phase, setPhase] = useState<number | undefined>([.35, .719, 1][initialHitchPhase]);
  const [help, setHelp] = useState(false);
  const [level, setLevel] = useState<'beginner' | 'compact'>('beginner');
  const fast = level === 'compact';
  const [view, setView] = useState<'front' | 'back'>('front');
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
  const film = useMemo(() => buildKnotFilm(plan, ki, lang), [plan, ki, lang]);
  const filmRef = useRef(film);
  filmRef.current = film;
  const kiRef = useRef(ki); kiRef.current = ki;
  const stepRef = useRef(step); stepRef.current = step;
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const hitchPhaseRef = useRef(hitchPhase); hitchPhaseRef.current = hitchPhase;
  const langRef = useRef(lang); langRef.current = lang;
  const totalRef = useRef(total); totalRef.current = total;
  const demoScopeRef = useRef(demoScope); demoScopeRef.current = demoScope;
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const planRef = useRef(plan); planRef.current = plan;
  const levelRef = useRef(level); levelRef.current = level;
  const playKindRef = useRef<'action' | 'knot' | 'demo'>('action');
  const liveFilmT = filmTimeForStep(film, step, hitchPhase, phase ?? 0.35);
  const filmT = scrubT ?? playT ?? liveFilmT;
  const filmSeg = segmentAt(film, filmT);
  const filmSample = sampleSim(plan, ki, filmT, lang);
  const stepMarkers = phaseMarkersForStep(film, step);
  const hitchSteps = steps.filter((s) => s.kind === 'hitch');
  const completedHitches = steps.slice(0, si).filter((s) => s.kind === 'hitch').length;
  const activeHitch = step.kind === 'hitch' ? step.hitch!.n - 1 : completedHitches === 0 ? -1 : completedHitches;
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

  // Physical progress never advances automatically. Navigation clears any
  // playback/scrub position and returns the film to the saved action/phase.
  useEffect(() => {
    if (autoAdvancing.current) {
      autoAdvancing.current = false;
      setPhase([.35, .719, 1][hitchPhase]);
      setHelp(false);
      return;
    }
    setPlaying(false);
    setPlayT(null);
    setScrubT(null);
    setPhase([.35, .719, 1][hitchPhase]);
    setHelp(false);
  }, [ki, si, step.kind, hitchPhase]);

  // Continuous film playback. In Weaving mode Play demonstrates only the
  // current action and pauses at its checkpoint; in Preview/Practice it plays
  // continuously through knots (full pattern or the current row) like a video.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = 0;
    const tick = (ts: number) => {
      const dt = Math.min(0.06, last ? (ts - last) / 1000 : 0.016);
      last = ts;
      const st = playStateRef.current;
      const speedNow = Math.max(0.25, Math.min(2, settingsRef.current.animSpeed || 1));
      const filmNow = filmRef.current;
      const rate = (1 / ((filmNow.totalMs / 1000) / Math.max(0.35, speedNow))) * (levelRef.current === 'compact' ? 1.28 : 1);
      st.t = Math.min(st.target, st.t + dt * rate);
      setPlayT(st.t);
      if (st.t >= st.target - 0.0001) {
        if (playKindRef.current === 'demo' && modeRef.current === 'preview') {
          st.dwell += dt;
          if (st.dwell < 0.34) { raf = requestAnimationFrame(tick); return; }
          const planNow = planRef.current;
          const totalNow = planNow.knots.length;
          const curKi = Math.min(totalNow - 1, kiRef.current);
          const kNow = planNow.knots[curKi];
          if (curKi >= totalNow - 1) {
            modeRef.current = 'preview';
            setPlaying(false);
            setPlayT(null);
            setScrubT(null);
            setMode('preview');
            setPreviewFinish(true);
            setKi(curKi); setSi(0); setHitchPhase(0); setPhase(.35); setShowSwitchSteps(false);
            setReplay((r) => r + 1);
            return;
          }
          const next = curKi + 1;
          const nextKnot = planNow.knots[next];
          if (demoScopeRef.current === 'row' && kNow.row !== nextKnot.row) {
            setPlaying(false);
            setPlayT(1);
            return;
          }
          autoAdvancing.current = true;
          modeRef.current = 'preview';
          setPreviewFinish(false);
          setMode('preview');
          setKi(next);
          setSi(0); setHitchPhase(0); setPhase(.35); setShowSwitchSteps(false);
          setReplay((r) => r + 1);
          st.t = 0; st.target = 1; st.dwell = 0;
          setScrubT(null); setPlayT(0);
          raf = requestAnimationFrame(tick);
          return;
        }
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const stopPlayback = (clear = false) => {
    setPlaying(false);
    if (clear) { setPlayT(null); setScrubT(null); }
  };
  const beginPlay = (kind: 'action' | 'knot' | 'demo', from?: number) => {
    const f = filmRef.current;
    const s = stepRef.current;
    let start = from;
    let target: number;
    if (kind === 'action') {
      const [aStart, aEnd] = filmActionRange(f, s);
      if (start === undefined) {
        const cur = scrubT ?? playT ?? liveFilmT;
        start = (cur >= aEnd - 0.002 || cur < aStart - 0.01) ? aStart : Math.max(aStart, cur);
      }
      target = aEnd;
    } else {
      if (start === undefined) {
        const cur = scrubT ?? playT ?? liveFilmT;
        start = cur >= 0.996 ? 0 : cur;
      }
      target = 1;
    }
    playKindRef.current = kind;
    playStateRef.current = { t: start, target, dwell: 0 };
    setScrubT(null);
    setPlayT(start);
    setPlaying(true);
  };
  const togglePlay = () => {
    if (playing) { stopPlayback(false); return; }
    if (playT !== null && playT < playStateRef.current.target - 0.002) {
      // Resume a paused playback from its exact film position/target.
      playStateRef.current = { ...playStateRef.current, t: playT, dwell: 0 };
      setScrubT(null);
      setPlaying(true);
      return;
    }
    if (modeRef.current === 'preview') beginPlay('demo');
    else if (scrubT !== null) beginPlay('knot', scrubT);
    else beginPlay('action');
  };
  const replayAction = () => {
    const [aStart, aEnd] = filmActionRange(filmRef.current, stepRef.current);
    beginPlay('action', aStart);
    void aEnd;
  };
  const replayKnot = () => {
    playKindRef.current = 'knot';
    playStateRef.current = { t: 0, target: 1, dwell: 0 };
    setScrubT(null); setPlayT(0); setPlaying(true);
  };
  const playRow = () => {
    if (modeRef.current !== 'preview') return;
    setDemoScope('row');
    demoScopeRef.current = 'row';
    playKindRef.current = 'demo';
    const cur = scrubT ?? playT ?? liveFilmT;
    const start = cur >= 0.996 ? 0 : cur;
    playStateRef.current = { t: start, target: 1, dwell: 0 };
    setScrubT(null); setPlayT(start); setPlaying(true);
  };
  const scrubTo = (t: number) => {
    const v = Math.max(0, Math.min(1, t));
    setPlaying(false);
    setPlayT(null);
    setScrubT(v);
  };
  const clearScrub = () => {
    setScrubT(null);
  };

  // Real weaving progress actions (only used while mode === 'weave').
  const goKnot = (i: number) => {
    const c = Math.max(0, Math.min(total - 1, i));
    setKi(c);
    setSi(0); setHitchPhase(0);
    setPlayT(null); setScrubT(null); setPlaying(false);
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
    setPlayT(null);
    setScrubT(null);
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
    setPlayT(null);
    setScrubT(null);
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
    setPlayT(null);
    setScrubT(null);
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
    setPlayT(null);
    setScrubT(null);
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

  // Short phase-synchronised instruction (updates during playback and scrub).
  const phaseCaption = filmCaption(film, filmT, lang);
  const sideWord = (d: 'f' | 'b') => d === 'f' ? (lang === 'fa' ? 'راست' : 'right') : (lang === 'fa' ? 'چپ' : 'left');
  const isFa = lang === 'fa';
  let phaseHold: string;
  let phaseMove: string;
  if (filmSeg.kind === 'hitch') {
    const h = film.hitches[(filmSeg.hitch ?? 1) - 1];
    const side = sideWord(h.dir);
    const startSide = h.dir === 'f' ? (isFa ? 'چپ' : 'left') : (isFa ? 'راست' : 'right');
    phaseHold = isFa ? `نخ پایه ${n(k.col)} را صاف و ثابت نگه دار.` : `Hold base string ${n(k.col)} straight and taut.`;
    phaseMove = filmSeg.motion === 'through'
      ? (isFa ? `نخ ${cn(k.color)} را از زیر پایه ${n(k.col)} و داخل حلقه بالا بیاور.` : `Pass ${cn(k.color)} UNDER base ${n(k.col)} and up through the loop.`)
      : filmSeg.motion === 'tighten'
        ? (isFa ? `نخ ${cn(k.color)} را بالا و به سمت ${side} بکش تا نیم‌گره بنشیند.` : `Pull ${cn(k.color)} up and to the ${side} until the half-hitch sits snug.`)
        : (isFa ? `نخ ${cn(k.color)} را از سمت ${startSide} از روی پایه ${n(k.col)} رد کن تا حلقه ${h.dir === 'f' ? '۴' : '۴ معکوس'} شکل بگیرد.` : `Cross ${cn(k.color)} from the ${startSide} OVER base ${n(k.col)} to form the ${h.dir === 'f' ? '4' : 'mirrored 4'} loop.`);
  } else if (filmSeg.kind === 'tuck') {
    const oldName = k.tuckPrevious !== undefined ? cn(k.tuckPrevious) : '';
    phaseHold = isFa ? 'گره اول را ثابت نگه دار.' : 'Keep the first half-hitch steady.';
    phaseMove = isFa ? `نخ ${oldName} را روی نیم‌گره اول بخوابان تا پشت گره گیر کند.` : `Lay ${oldName} across the first half-hitch so the second hitch traps it behind.`;
  } else if (filmSeg.kind === 'switch') {
    const oldName = sw?.from !== null && sw?.from !== undefined ? cn(sw.from) : '';
    phaseHold = isFa ? `نخ پایه ${n(k.col)} را نگه دار.` : `Hold base string ${n(k.col)}.`;
    phaseMove = sw?.tuck && filmSeg.key === 'lift-old'
      ? (isFa ? `نخ ${oldName} را موقتاً بالا نگه دار؛ هنوز آن را پشت کار نبر.` : `Lift ${oldName} toward the top for now; do not put it behind yet.`)
      : (isFa ? `نخ ${oldName} را پشت کار و بیرون از گره جدید ببر.` : `Move ${oldName} behind the work and out of this knot.`);
  } else if (filmSeg.kind === 'new-thread') {
    phaseHold = isFa ? `نخ پایه ${n(k.col)} را نگه دار.` : `Hold base string ${n(k.col)}.`;
    phaseMove = sw?.firstUse
      ? (isFa ? `نخ جدید ${cn(k.color)} را با ۶ سانتی‌متر دنباله پشت کار بیاور.` : `Bring in new thread ${cn(k.color)} with a 6 cm tail behind the work.`)
      : (isFa ? `نخ ${cn(k.color)} را از پشت کار به این پایه بیاور.` : `Bring ${cn(k.color)} across the back to this base.`);
  } else if (filmSeg.kind === 'row') {
    phaseHold = isFa ? 'کار را ثابت نگه دار.' : 'Keep the work steady.';
    phaseMove = isFa ? `نخ ${cn(k.color)} را به ابتدای رج ${n(k.row)} روی پایه ${n(k.col)} ببر.` : `Carry ${cn(k.color)} to the start of row ${n(k.row)} on base ${n(k.col)}.`;
  } else if (filmSeg.kind === 'settle') {
    phaseHold = isFa ? 'گره را رها نکن.' : 'Do not let the knot loosen.';
    phaseMove = isFa ? `گره روی پایه ${n(k.col)} نشست؛ نخ ${cn(k.color)} سمت ${filmSample.endSide === 'left' ? 'چپ' : 'راست'} آن است.` : `Knot settled on base ${n(k.col)}; ${cn(k.color)} leaves on its ${filmSample.endSide}.`;
  } else if (filmSeg.kind === 'retire') {
    phaseHold = isFa ? 'دنباله را پشت کار نگه دار.' : 'Keep the tail at the back.';
    phaseMove = k.retire.length
      ? (isFa ? 'نخ تمام‌شده را کنار بگذار؛ الان قیچی نکن.' : 'Set the finished thread aside; do not cut it yet.')
      : (isFa ? `آماده پایه ${n(k.col + (k.dir === 'R' ? 1 : -1))} یا رج بعد.` : 'Ready for the next base.');
  } else {
    phaseHold = isFa ? `نخ پایه ${n(k.col)} را صاف نگه دار.` : `Hold base string ${n(k.col)} straight.`;
    phaseMove = isFa ? `نخ ${cn(k.color)} را به نخ پایه ${n(k.col)} برسان.` : `Bring ${cn(k.color)} to base string ${n(k.col)}.`;
  }
  const bare = (s: string) => s.replace(/[.!؟]+$/u, '').trim();
  const syncAction = bare(phaseCaption) === bare(phaseMove) ? phaseMove : `${phaseCaption} — ${phaseMove}`;
  const holdText = phaseHold;
  const moveText = phaseMove;
  const stepTitleFor = (s: Step) => ({row:isFa?'شروع رج':'Start the row',edge:isFa?'گره لبه':'Edge knot',float:isFa?'نخ را از پشت بیاور':'Bring the thread across',introduce:isFa?'نخ جدید بردار':'Pick up a new thread',switch:isFa?'رنگ را عوض کن':'Change colour',hold:isFa?'نخ پایه را نگه دار':'Hold the base thread',hitch:isFa?'نیم‌گره '+n(s.hitch?.n??1):'Half-hitch '+(s.hitch?.n??1),tuck:isFa?'نخ قبلی را جا بده':'Tuck the previous thread',retire:isFa?'نخ تمام‌شده را کنار بگذار':'Secure the finished thread',row2:''} as Record<string,string>)[s.kind];

  useEffect(() => {
    if (!theaterExpanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setTheaterExpanded(false); };
    addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prevOverflow; removeEventListener('keydown', onKey); };
  }, [theaterExpanded]);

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
          </span>
          <button type="button" className="chip" data-testid="coach-enter-preview" onClick={() => jumpToKnot(ki)}>
            {lang === 'fa' ? 'پیش‌نمایش / تمرین' : 'Preview / Practice'}
          </button>
        </>
      ) : (
        <>
          <div className="coach-preview-banner" data-testid="coach-preview-banner">
            <b><i className="coach-mode-dot preview" aria-hidden="true" /> {lang === 'fa' ? 'پیش‌نمایش / تمرین' : 'Preview / Practice'}</b>
            <small>{lang === 'fa'
              ? `پیشرفت واقعی: رج ${n(savedKnot.row)} · گره ${n(savedKnot.pos)} محفوظ است`
              : `Real weaving saved at Row ${n(savedKnot.row)} · knot ${n(savedKnot.pos)}`}</small>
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

  const timelineLabels = [
    { t: 0.01, label: isFa ? 'نزدیک' : 'Approach' },
    { t: film.hitches[0].loop.start + (film.hitches[0].loop.end - film.hitches[0].loop.start) * 0.5, label: isFa ? 'حلقه' : 'Loop' },
    { t: film.hitches[0].through.start + (film.hitches[0].through.end - film.hitches[0].through.start) * 0.5, label: isFa ? 'عبور' : 'Through' },
    { t: film.hitches[0].tighten.start + (film.hitches[0].tighten.end - film.hitches[0].tighten.start) * 0.5, label: isFa ? 'محکم' : 'Tighten' },
    ...(film.tuck ? [{ t: (film.segments.find((s) => s.key === 'tuck')!.start + film.segments.find((s) => s.key === 'tuck')!.end) / 2, label: isFa ? 'جا دادن' : 'Tuck' }] : []),
    { t: film.hitches[1].loop.start + (film.hitches[1].loop.end - film.hitches[1].loop.start) * 0.5, label: isFa ? 'حلقه ۲' : 'Loop 2' },
    { t: film.hitches[1].tighten.start + (film.hitches[1].tighten.end - film.hitches[1].tighten.start) * 0.5, label: isFa ? 'محکم ۲' : 'Tighten 2' },
    { t: 0.97, label: isFa ? 'نشستن' : 'Settle' },
  ];
  const speedOptions = [0.25, 0.5, 1, 1.5, 2];
  const speedValue = speedOptions.includes(speed) ? speed : 1;
  const simulatorStage = (
    <section className={`coach-animation sim-theater${theaterExpanded ? ' sim-expanded' : ''}`} data-testid="coach-animation" aria-label={isFa ? 'پخش‌کننده نمایش بافت' : 'Weaving tutorial player'}>
      <WeavingSimulator
        plan={plan}
        ki={ki}
        filmT={filmT}
        lang={lang}
        view={view}
        onViewChange={setView}
        compact={fast}
        className="coach-sim"
        expanded={theaterExpanded}
        onToggleExpand={() => setTheaterExpanded((v) => !v)}
      />
      <div className="sim-under" style={{ '--sim-progress': `${Math.round(filmT * 1000) / 10}%` } as React.CSSProperties}>
        <div className="sim-caption" data-testid="sim-phase-caption" aria-live="off">
          <span className="sim-caption-eyebrow">{isFa ? 'در حال نمایش' : 'NOW PLAYING'}</span>
          <b>{phaseCaption}</b>
          {scrubT !== null && <em>{isFa ? 'اسکراب — پیشرفت واقعی تغییر نکرد' : 'Scrubbed preview — real progress unchanged'}</em>}
        </div>
        <div className="sim-scrub-wrap" dir="ltr">
          <input
            type="range"
            className="sim-scrub"
            data-testid="sim-scrub"
            min="0"
            max="1"
            step="0.001"
            value={filmT}
            aria-label={isFa ? 'خط زمانی گره فعلی' : 'Current knot timeline'}
            aria-valuetext={phaseCaption}
            onPointerDown={() => { setPlaying(false); }}
            onChange={(e) => scrubTo(Number(e.target.value))}
          />
          <div className="sim-marker-ticks" aria-hidden="true">
            {film.markers.map((m, i) => <i key={i} style={{ left: `${Math.max(0, Math.min(1, m.t)) * 100}%` }} className={filmT >= m.t ? 'past' : ''} />)}
          </div>
        </div>
        <div className="sim-marker-labels" role="group" aria-label={isFa ? 'نشانه‌های فاز' : 'Phase markers'}>
          {timelineLabels.map((m, i) => (
            <button
              key={i}
              type="button"
              className={'sim-marker-label' + (Math.abs(filmT - m.t) < 0.07 ? ' on' : '')}
              data-testid={'sim-marker-' + i}
              onClick={() => scrubTo(m.t)}
              title={isFa ? `رفتن به ${m.label}` : `Jump to ${m.label}`}
            >{m.label}</button>
          ))}
        </div>
        <div className="anim-ctl sim-transport" dir="ltr">
          <IconBtn icon="replay" label={isFa ? 'پخش دوباره این حرکت' : 'Replay action'} onClick={replayAction} />
          <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? t('pause') : t('play')} active={playing} onClick={togglePlay} />
          <button type="button" className="chip sim-chip" data-testid="sim-replay-knot" onClick={replayKnot}>{isFa ? 'از اول گره' : 'Replay knot'}</button>
          <label className="sim-speed">
            <span className="sr-only">{isFa ? 'سرعت پخش' : 'Playback speed'}</span>
            <select data-testid="sim-speed" aria-label={isFa ? 'سرعت پخش' : 'Playback speed'} value={speedValue} onChange={(e) => setSettings({ animSpeed: Number(e.target.value) })}>
              {speedOptions.map((v) => <option key={v} value={v}>{v}×</option>)}
            </select>
          </label>
          {mode === 'preview' && (
            <button type="button" className={'chip sim-chip' + (demoScope === 'row' ? ' on' : '')} data-testid="sim-demo-scope" data-scope={demoScope} onClick={() => { const next = demoScope === 'row' ? 'full' : 'row'; setDemoScope(next); demoScopeRef.current = next; }}>
              {demoScope === 'row' ? (isFa ? 'نمایش: این رج' : 'Demo: this row') : (isFa ? 'نمایش: تا پایان' : 'Demo: to end')}
            </button>
          )}
        </div>
        {step.kind === 'hitch' && !fast && (
          <div className="coach-phase-buttons" role="group" aria-label={isFa ? 'حرکت نیم‌گره' : 'Half-hitch phases'}>
            {stepMarkers.map((m, i) => {
              const p = [.35, .719, 1][i];
              return (
                <button
                  key={m.testId}
                  type="button"
                  className={'chip ' + (phase === p && !playing && scrubT === null ? 'on' : '')}
                  aria-pressed={phase === p && !playing && scrubT === null}
                  data-testid={m.testId}
                  onClick={() => { setPlaying(false); setPlayT(null); setScrubT(null); setPhase(p); }}
                >{isFa ? m.labelFa : m.label}</button>
              );
            })}
          </div>
        )}
      </div>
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
      <div className="coach-topline">
        <div className="coach-location" data-testid="coach-location" data-knot-index={ki} data-row={k.row} data-pos={k.pos} data-col={k.col} data-mode={mode}>
          <b>{isFa ? `رج ${n(k.row)} · گره ${n(k.pos)} از ${n(plan.cols)}` : `Row ${n(k.row)} · Knot ${n(k.pos)} of ${n(plan.cols)}`}</b>
          <small>{k.dir === 'R' ? (isFa ? 'چپ به راست →' : 'left to right →') : (isFa ? 'راست به چپ ←' : 'right to left ←')} · {isFa ? `نخ پایه ${n(k.col)}` : `base ${n(k.col)}`} · {cn(k.color)}</small>
        </div>
        <span className="coach-type-pill" dir="ltr" title={knotName(k.type, lang)}>{k.type} {k.dir === 'R' ? '→' : '←'}</span>
      </div>
      {simulatorStage}
      <section className="coach-instruction coach-now" aria-live="polite">
        <div className="coach-step-head">
          <span className="studio-eyebrow">{stepTitleFor(step)}</span>
          <small>{n(si + 1)} / {n(steps.length)} {isFa ? 'حرکت' : 'actions'}</small>
        </div>
        <p data-testid="coach-action" data-saved-action={savedAction} data-hitch-phase={hitchPhase} aria-busy={saving}>{syncAction}</p>
        {fast
          ? <div className="coach-compact-meta" data-testid="coach-compact-summary">
              <span><i className="coach-dot" style={{ background: color }} aria-hidden="true" />{cn(k.color)}</span>
              <span>{isFa ? `پایه ${n(k.col)}` : `base ${n(k.col)}`}</span>
              <span>{k.type} · {k.dir === 'R' ? '→' : '←'}</span>
              <span>{isFa ? 'حالت فشرده' : 'Compact level'}</span>
            </div>
          : <div className="coach-holdmove">
              <div><span>{isFa ? 'نگه دار' : 'HOLD'} <i className="coach-dot" style={{ background: baseColor }} aria-hidden="true" /></span><b data-testid="coach-hold">{holdText}</b></div>
              <div><span>{isFa ? 'حرکت بده' : 'MOVE'} <i className="coach-dot" style={{ background: color }} aria-hidden="true" /></span><b data-testid="coach-move">{moveText}</b></div>
            </div>}
      </section>
      <section className="coach-follow" aria-live="polite">
        <div className="coach-result">
          <KnotResultPreview context={threadCtx} baseColor={baseColor} view={view} fa={isFa} workingColor={color} />
          <div>
            <b>{isFa ? 'بعد از گره کامل' : 'After the full knot'}</b>
            <span>{isFa
              ? `یک گره ${cl(k.color)} روی نخ پایه ${n(k.col)}؛ نخ ${cn(k.color)} سمت ${k.gapAfter === k.col ? 'راست' : 'چپ'} آن می‌ماند.`
              : `One ${cl(k.color)} knot on base ${n(k.col)}; ${cn(k.color)} ends on its ${k.gapAfter === k.col ? 'right' : 'left'}.`}</span>
          </div>
        </div>
        <small className="coach-next" data-testid="coach-next">{isFa ? 'بعدی: ' : 'Next: '}{nextText}</small>
      </section>
      <div className="coach-nav-row">
        {jumpBar}
        <button type="button" className="chip coach-more-btn" data-testid="coach-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
          {isFa ? 'نقشه و گزینه‌های بیشتر' : 'Pattern & more options'}
        </button>
      </div>
      {sw && (
        <section className="switch-card coach-switch-compact" data-testid="coach-switch" data-mode={mode} data-technique={sw.technique} data-location={sw.location} data-from={sw.from ?? ''} data-tuck={sw.tuck ? '1' : '0'} data-first-use={sw.firstUse ? '1' : '0'} data-reuse={sw.reuse ? '1' : '0'} data-old-last={sw.oldLastUse ? '1' : '0'}>
          <div className="switch-card-head">
            <h3>{sw.firstUse ? (isFa ? 'معرفی نخ جدید' : 'Introduce the new thread') : sw.technique === 'flat' && sw.tuck ? (isFa ? 'تعویض رنگ آلفای تخت' : 'Flat Alpha colour switch') : (isFa ? 'تعویض رنگ' : 'Colour switch')}</h3>
            <div className="switch-badges">
              <span>{sw.technique === 'flat' ? (isFa ? 'آلفای تخت' : 'Flat Alpha') : (isFa ? 'آلفای معمولی' : 'Standard Alpha')}</span>
              <span>{isFa ? { 'left edge': 'لبه چپ', 'right edge': 'لبه راست', 'inside the row': 'داخل رج' }[sw.location] : sw.location}</span>
              {sw.technique === 'flat' && !sw.tuck && sw.location !== 'inside the row' && <span>{isFa ? 'تعویض معمولی لبه' : 'ordinary edge switch'}</span>}
              {sw.firstUse && <span>{isFa ? 'اولین استفاده' : 'first use'}</span>}
              {sw.reuse && !sw.firstUse && <span>{isFa ? 'استفاده دوباره' : 'reuse'}</span>}
              {sw.oldLastUse && <span>{isFa ? 'آخرین گره نخ قبلی' : 'last use of old thread'}</span>}
            </div>
          </div>
          <div className="switch-threads">
            <div className="switch-thread"><i style={{ background: sw.from !== null ? plan.palette[sw.from] : '#b9b1a4' }} /><div><b data-testid="switch-old">{sw.from !== null ? cl(sw.from) : (isFa ? 'اولین نخ' : 'first thread')}</b></div></div>
            <span className="switch-arrow" aria-hidden="true">→</span>
            <div className="switch-thread"><i style={{ background: plan.palette[sw.to] }} /><div><b data-testid="switch-new">{cl(sw.to)}</b></div></div>
          </div>
          <details className="switch-details" open={showSwitchSteps} onToggle={(e) => setShowSwitchSteps((e.currentTarget as HTMLDetailsElement).open)}>
            <summary>{isFa ? `جزئیات حرکت‌های تعویض (${n(sw.sequence.length)})` : `Switch movements in detail (${n(sw.sequence.length)})`}</summary>
            <ol className="switch-sequence" data-testid="coach-switch-sequence">{sw.sequence.map((m) => <li key={m.key}>{m.text}</li>)}</ol>
          </details>
          <p className="switch-note" data-testid="switch-expected"><b>{isFa ? 'نتیجه: ' : 'Expected: '}</b>{sw.expected}</p>
        </section>
      )}
      <details className="coach-trouble" data-testid="coach-trouble"><summary>{lang==='fa'?'چیزی درست نشد؟ عیب‌یابی':'Something looks wrong? Troubleshoot'}</summary>
        <dl>
          <dt>{lang==='fa'?'گره به رنگ نخ پایه است':'The knot shows the base colour'}</dt><dd>{lang==='fa'?'نیم‌گره دوم کامل نشده یا نخ گره‌زن از حلقه رد نشده. همان گره را با سنجاق باز کن و از حرکت ۲ تکرار کن.':'The second half-hitch did not close or the working end missed the loop. Loosen that knot with a pin and repeat from motion 2.'}</dd>
          <dt>{lang==='fa'?'جهت گره برعکس شد':'The knot came out in the opposite direction'}</dt><dd>{lang==='fa'?'حرکت اول از زیر انجام شده، نه از رو. شکل ۴ باید '+(k.dir==='R'?'معمولی':'برعکس')+' دیده شود؛ گره را باز کن و جهت رد کردن را عوض کن.':'The first crossing went under instead of over. The 4 must read '+(k.dir==='R'?'normally':'mirrored')+'; undo it and cross from the other side.'}</dd>
          <dt>{lang==='fa'?'گره شل است یا فاصله دارد':'Loose knot or gaps between knots'}</dt><dd>{lang==='fa'?'هر نیم‌گره را قبل از نیم‌گره بعد محکم کن. نخ پایه را ثابت نگه دار؛ کشیدن کل دستبند گره‌های قبلی را شل می‌کند.':'Tighten each half-hitch before starting the next. Keep the base anchored; pulling the whole bracelet loosens earlier knots.'}</dd>
          <dt>{lang==='fa'?'لبه‌ها کج یا پله‌ای شده‌اند':'The edges are wavy or stepped'}</dt><dd>{lang==='fa'?'شمارش نخ پایه را بررسی کن؛ گره لبه باید دور نخ پایه بپیچد، نه دور نخ گره‌زن. فشار یکنواخت و کشیدن نخ به سمت بالا-کنار کمک می‌کند.':'Check the base-string count; the edge knot must wrap around a base string, not the working thread. Even tension and pulling up-and-sideways keeps the edge straight.'}</dd>
          <dt>{lang==='fa'?'رنگ عوض نشد یا رنگ قبلی ظاهر شد':'The colour did not switch'}</dt><dd>{lang==='fa'?'نخ جدید باید با یک گره کامل شروع شود و دنباله‌اش پشت رج بماند. اگر رنگ قبلی دیده می‌شود، آن گره هنوز با نخ قدیمی زده شده است.':'The new colour must start with a full knot and its tail must lie behind the row. If the old colour appears, that knot was still tied with the old working thread.'}</dd>
        </dl>
      </details>
      <button className="link" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>{lang==='fa'?'این حرکت را متوجه نشدم':'I need help with this action'}</button>
      {help&&<div className="studio-tip"><p>{lang==='fa'?'اگر خود گره را بلد نیستی، درس آن را ببین. پیشرفت پروژه حفظ می‌شود.':'If you do not know this knot, open its lesson. Your project progress is retained.'}</p><Btn small onClick={async()=>{await persist();go('learn/'+({F:'forward',B:'backward',FB:'fb',BF:'bf'}[k.type]));}}>{lang==='fa'?'آموزش همین نوع گره':'Learn this knot type'}</Btn></div>}
      {expanded && (
        <section className="coach-more-panel" data-testid="coach-more-panel">
          <div className="coach-overview-card" data-testid="coach-overview" aria-label={isFa ? 'نمای کلی نقش دستبند' : 'Full bracelet overview'}>
            <BraceletOverview plan={plan} grid={d.comp.grid} ki={ki} done={false} onJump={(i) => { setJumpOpen(false); jumpToKnot(i); }} testIdPrefix="coach-mini-" fa={isFa} label={isFa ? 'دستبند تو — کل نقش' : 'Your bracelet — full pattern'} />
          </div>
          <Seg value={level} onChange={(v: 'beginner' | 'compact') => setLevel(v)} options={isFa ? [{ v: 'beginner', l: 'مبتدی — حرکت‌های راهنما' }, { v: 'compact', l: 'فشرده — گره‌های تند' }] : [{ v: 'beginner', l: 'Beginner — Guided actions' }, { v: 'compact', l: 'Compact — Fast knots' }]} label={isFa ? 'سطح راهنمایی' : 'Coach detail level'} />
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i} className={`${i === si ? 'on' : ''} ${i < si ? 'past' : ''} k-${s.kind}`}>
                <button onClick={() => goAction(i)}>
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
        </section>
      )}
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
