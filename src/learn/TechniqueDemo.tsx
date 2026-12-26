// Shared controlled lesson player: wraps the same Canvas workbench renderer
// used by the project coach and can play the current movement automatically.
import React, { useEffect, useRef, useState } from 'react';
import type { Lang } from '../core/instructions';
import type { Plan } from '../core/types';
import { buildKnotFilm, filmCaption } from '../core/weaving-sim';
import { WeavingSimulator } from '../ui/WeavingSimulator';

export interface TechniqueDemoProps {
  plan: Plan;
  ki: number;
  lang: Lang;
  filmT: number;
  toT?: number;
  playing?: boolean;
  speed?: number;
  restartKey?: number;
  view?: 'front' | 'back';
  onViewChange?: (v: 'front' | 'back') => void;
  onDone?: () => void;
  compact?: boolean;
  className?: string;
  hideCaption?: boolean;
}

export function TechniqueDemo({
  plan, ki, lang, filmT, toT = 1, playing = false, speed = 1, restartKey = 0, view, onViewChange, onDone, compact, className = '', hideCaption,
}: TechniqueDemoProps) {
  const [animT, setAnimT] = useState(filmT);
  const animRef = useRef(filmT);
  useEffect(() => {
    animRef.current = filmT;
    setAnimT(filmT);
  }, [filmT, ki, plan, restartKey]);
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let last = 0;
    const film = buildKnotFilm(plan, ki, lang);
    const target = Math.max(filmT + 0.0005, Math.min(1, toT));
    let cur = animRef.current >= target - 0.0005 ? filmT : animRef.current;
    const rate = 1 / ((film.totalMs / 1000) / Math.max(0.25, speed));
    const tick = (ts: number) => {
      const dt = Math.min(0.06, last ? (ts - last) / 1000 : 0.016); last = ts;
      cur = Math.min(target, cur + dt * rate);
      animRef.current = cur;
      setAnimT(cur);
      if (cur < target - 0.0005) rafId = requestAnimationFrame(tick);
      else onDone?.();
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, restartKey, ki, plan, lang, speed, toT]);
  const t = animT;
  const caption = buildKnotFilm(plan, ki, lang).segments.find((s) => t >= s.start && t <= s.end);
  const text = filmCaption(buildKnotFilm(plan, ki, lang), t, lang);
  void caption;
  return (
    <div className={`lesson-sim ${compact ? 'compact' : ''} ${className}`} data-testid="lesson-sim">
      <WeavingSimulator plan={plan} ki={ki} filmT={t} lang={lang} view={view} onViewChange={onViewChange} compact={compact} />
      {!hideCaption && (
        <div className="lesson-sim-bar">
          <span className="studio-eyebrow">{lang === 'fa' ? 'نمایش پیوسته' : 'LIVE DEMO'}</span>
          <b>{text}</b>
        </div>
      )}
    </div>
  );
}
