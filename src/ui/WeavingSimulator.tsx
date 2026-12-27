// React wrapper around the Canvas 2D workbench renderer. The camera smoothly
// follows the current knot, can zoom/pan, switch to the full workbench or flip
// to the back of the work, while the drawing itself is sampled at any filmT by
// parent playback/timeline controls.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '../core/instructions';
import type { Plan } from '../core/types';
import { buildKnotFilm, filmCaption } from '../core/weaving-sim';
import { makeWorkbenchLayout, simCameraTarget, WorkbenchRenderer, type SimCamera } from './sim/renderWorkbench';

export interface WeavingSimulatorProps {
  plan: Plan;
  ki: number;
  filmT: number;
  lang: Lang;
  view?: 'front' | 'back';
  onViewChange?: (v: 'front' | 'back') => void;
  /** Draw every knot completed (lesson examples / finished wearable). */
  allDone?: boolean;
  compact?: boolean;
  quiet?: boolean;
  className?: string;
  testId?: string;
  ariaLabel?: string;
  expanded?: boolean;
  onToggleExpand?: () => void;
}

export function WeavingSimulator({
  plan, ki, filmT, lang, view: controlledView, onViewChange, allDone, compact, quiet, className = '', testId = 'weaving-simulator', ariaLabel, expanded, onToggleExpand,
}: WeavingSimulatorProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WorkbenchRenderer | null>(null);
  if (!rendererRef.current) rendererRef.current = new WorkbenchRenderer();
  const layout = useMemo(() => makeWorkbenchLayout(plan), [plan]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [internalView, setInternalView] = useState<'front' | 'back'>('front');
  const view = controlledView ?? internalView;
  const [mode, setMode] = useState<'closeup' | 'workbench'>('closeup');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [highlight, setHighlight] = useState(true);
  const camCur = useRef<{ scale: number; cx: number; cy: number } | null>(null);
  const camInit = useRef(false);
  const rafRef = useRef(0);
  const lastTs = useRef(0);
  const propsRef = useRef({ plan, ki, filmT, lang, view, allDone, quiet, layout, mode, zoom, pan, size, highlight });
  propsRef.current = { plan, ki, filmT, lang, view, allDone, quiet, layout, mode, zoom, pan, size, highlight };
  const reducedRef = useRef(false);
  useEffect(() => {
    try { reducedRef.current = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; } catch { reducedRef.current = false; }
  }, []);

  const setView = useCallback((v: 'front' | 'back') => {
    if (controlledView === undefined) setInternalView(v);
    onViewChange?.(v);
  }, [controlledView, onViewChange]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      setSize((prev) => prev.w === w && prev.h === h ? prev : { w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    const p = propsRef.current;
    if (!canvas || !renderer || p.size.w < 2 || p.size.h < 2) return;
    const film = buildKnotFilm(p.plan, p.ki, p.lang);
    const k = p.plan.knots[film.knotIndex];
    const focus = { x: p.layout.x(k?.col ?? 1), y: p.layout.y(k?.row ?? 1) + p.layout.rowH * (compact ? 0.04 : 0.10) };
    const target = simCameraTarget(p.layout, focus, { mode: p.mode, zoom: p.zoom, panX: p.pan.x, panY: p.pan.y, back: p.view === 'back' }, p.size.w, p.size.h);
    if (!camInit.current || !camCur.current) { camCur.current = { ...target }; camInit.current = true; }
    const dpr = Math.min(1.6, Math.max(1, (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1));
    const camera: SimCamera = { scale: camCur.current.scale, cx: camCur.current.cx, cy: camCur.current.cy, back: p.view === 'back' };
    renderer.draw(canvas, {
      plan: p.plan, ki: p.ki, filmT: p.filmT, view: p.view, camera,
      width: p.size.w, height: p.size.h, dpr, lang: p.lang, allDone: p.allDone, quiet: p.quiet,
      highlightActiveThread: p.highlight,
    });
  }, [compact]);

  const schedule = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(frame);
  }, []);

  const frame = useCallback((ts: number) => {
    rafRef.current = 0;
    const p = propsRef.current;
    if (p.size.w < 2 || p.size.h < 2) return;
    const film = buildKnotFilm(p.plan, p.ki, p.lang);
    const k = p.plan.knots[film.knotIndex];
    const focus = { x: p.layout.x(k?.col ?? 1), y: p.layout.y(k?.row ?? 1) + p.layout.rowH * (compact ? 0.04 : 0.10) };
    const target = simCameraTarget(p.layout, focus, { mode: p.mode, zoom: p.zoom, panX: p.pan.x, panY: p.pan.y, back: p.view === 'back' }, p.size.w, p.size.h);
    if (!camInit.current || !camCur.current) { camCur.current = { ...target }; camInit.current = true; }
    const cur = camCur.current;
    const dt = Math.min(0.05, lastTs.current ? (ts - lastTs.current) / 1000 : 0.016);
    lastTs.current = ts;
    const snap = reducedRef.current;
    const factor = snap ? 1 : 1 - Math.exp(-dt * 10);
    cur.scale += (target.scale - cur.scale) * factor;
    cur.cx += (target.cx - cur.cx) * factor;
    cur.cy += (target.cy - cur.cy) * factor;
    const diff = Math.abs(target.scale - cur.scale) + Math.abs(target.cx - cur.cx) + Math.abs(target.cy - cur.cy);
    if (diff < 0.002) {
      cur.scale = target.scale; cur.cx = target.cx; cur.cy = target.cy;
      draw();
      lastTs.current = 0;
      return;
    }
    draw();
    rafRef.current = requestAnimationFrame(frame);
  }, [draw, compact]);

  useLayoutEffect(() => {
    schedule();
  }, [plan, ki, filmT, lang, view, size.w, size.h, mode, zoom, pan.x, pan.y, allDone, quiet, highlight, schedule]);

  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);

  // pointer panning
  const drag = useRef<{ id: number; x: number; y: number; panX: number; panY: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (quiet || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    setPan({ x: drag.current.panX - dx, y: drag.current.panY - dy });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const film = useMemo(() => buildKnotFilm(plan, ki, lang), [plan, ki, lang]);
  const caption = filmCaption(film, filmT, lang);
  const fa = lang === 'fa';
  const label = ariaLabel ?? (fa
    ? `کارگاه بافت: رج ${film.row}، نخ پایه ${film.col}، ${caption}`
    : `Weaving workbench: row ${film.row}, base string ${film.col}, ${caption}`);
  const resetView = () => { setMode('closeup'); setZoom(1); setPan({ x: 0, y: 0 }); };
  const toggleMode = () => { setMode((m) => m === 'workbench' ? 'closeup' : 'workbench'); setPan({ x: 0, y: 0 }); };

  return (
    <div
      ref={wrapRef}
      className={`sim-wrap ${compact ? 'compact' : ''} ${quiet ? 'quiet' : ''} ${className}`}
      data-testid={testId}
      data-knot-index={ki}
      data-row={film.row}
      data-pos={film.pos}
      data-col={film.col}
      data-phase-key={film.segments.find((s) => filmT >= s.start && filmT <= s.end)?.key ?? ''}
      data-film-t={filmT.toFixed(4)}
      data-view={view}
      data-camera-mode={mode}
      data-highlight={highlight ? '1' : '0'}
    >
      <canvas
        ref={canvasRef}
        className="weaving-canvas knot-anim"
        data-testid="sim-canvas"
        role="img"
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      {!quiet && (
        <>
          <span className={`sim-view-badge ${view}`} data-testid="sim-view-badge" aria-label={view === 'front' ? (fa ? 'نمای روی کار' : 'Front of work, facing you') : (fa ? 'نمای پشت کار' : 'Back of work, behind the base strings')}>
            {view === 'front' ? (fa ? 'روی کار' : 'FRONT') : (fa ? 'پشت کار' : 'BACK')}
          </span>
          <div className="sim-tools" role="group" aria-label={fa ? 'کنترل دوربین و نما' : 'Camera and view controls'}>
            <button type="button" className={'sim-tool' + (mode === 'workbench' ? ' on' : '')} data-testid="sim-workbench" aria-pressed={mode === 'workbench'} onClick={() => { setMode('workbench'); setPan({ x: 0, y: 0 }); }} title={fa ? 'نمای کل میز کار' : 'Whole workbench'}>
              {fa ? 'میز' : 'Bench'}
            </button>
            <button type="button" className={'sim-tool' + (mode === 'closeup' ? ' on' : '')} data-testid="sim-closeup" aria-pressed={mode === 'closeup'} onClick={() => { setMode('closeup'); setPan({ x: 0, y: 0 }); }} title={fa ? 'نمای نزدیک گره' : 'Close-up of the knot'}>
              {fa ? 'نزدیک' : 'Close-up'}
            </button>
            <button type="button" className="sim-tool icon" data-testid="sim-zoom-out" aria-label={fa ? 'کوچک‌نمایی' : 'Zoom out'} onClick={() => setZoom((z) => Math.max(0.65, Math.round((z - 0.15) * 100) / 100))}>−</button>
            <button type="button" className="sim-tool icon" data-testid="sim-zoom-in" aria-label={fa ? 'بزرگ‌نمایی' : 'Zoom in'} onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}>+</button>
            <button type="button" className="sim-tool icon" data-testid="sim-reset" aria-label={fa ? 'بازگشت به نمای پیش‌فرض' : 'Reset view'} onClick={resetView}>⟲</button>
            <button type="button" className={'sim-tool' + (view === 'back' ? ' on' : '')} data-testid="sim-view-toggle" aria-pressed={view === 'back'} onClick={() => setView(view === 'front' ? 'back' : 'front')} title={fa ? 'دیدن پشت کار' : 'Inspect the back'}>
              {view === 'front' ? (fa ? 'پشت' : 'Back') : (fa ? 'رو' : 'Front')}
            </button>
            <button type="button" className={'sim-tool icon' + (highlight ? ' on' : '')} data-testid="sim-highlight" aria-pressed={highlight} aria-label={fa ? 'هایلایت نخ در حال کار (خودکار برای رنگ‌های مشابه)' : 'Highlight working thread (automatic for similar colours)'} title={fa ? 'هایلایت نخ در حال کار' : 'Highlight working thread'} onClick={() => setHighlight((h) => !h)}>✦</button>
            {onToggleExpand && (
              <button type="button" className={'sim-tool icon' + (expanded ? ' on' : '')} data-testid="sim-expand" aria-pressed={!!expanded} aria-label={expanded ? (fa ? 'خروج از تمام‌صفحه' : 'Exit full-screen view') : (fa ? 'نمای تمام‌صفحه' : 'Full-screen view')} title={expanded ? (fa ? 'خروج از تمام‌صفحه' : 'Exit full-screen') : (fa ? 'تمام‌صفحه' : 'Full screen')} onClick={onToggleExpand}>{expanded ? '⤡' : '⤢'}</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default WeavingSimulator;
