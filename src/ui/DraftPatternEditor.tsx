import React, { useEffect, useRef, useState } from 'react';
import { useStore } from './store';
import { Btn, CanvasView } from './components';
import { line, setCell, floodFill } from '../core/gridops';
import { getKV, setKV, deleteKV } from '../core/storage';
import type { Motif } from '../core/types';

const STORE_PREFIX = 'pattern-editor:';

export function DraftPatternEditor({ motif, source, sessionKey, onApply, onClose }: {
  motif: Motif;
  source: HTMLCanvasElement;
  sessionKey: string;
  onApply: (m: Motif) => void;
  onClose: () => void;
}) {
  const { lang, n } = useStore();
  const fa = lang === 'fa';
  const fitZoom = (width = 320) => Math.max(9, Math.min(36, Math.floor((width - 12) / motif.w)));
  const [m, setM] = useState(motif);
  const [history, setHistory] = useState<Motif[]>([]);
  const [future, setFuture] = useState<Motif[]>([]);
  const [color, setColor] = useState(Math.min(1, m.palette.length - 1));
  const [tool, setTool] = useState<'draw' | 'erase' | 'fill' | 'pick' | 'pan'>('draw');
  const [zoom, setZoom] = useState(() => fitZoom());
  const [custom, setCustom] = useState('#ffffff');
  const [coords, setCoords] = useState<[number, number] | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [restored, setRestored] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const current = useRef(m);
  const stroke = useRef<{ id: number; last: [number, number]; before: Motif } | null>(null);
  const pan = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const key = STORE_PREFIX + sessionKey;

  const update = (v: Motif) => { current.current = v; setM(v); };
  const remember = (before: Motif) => { setHistory((h) => [...h.slice(-59), before]); setFuture([]); };
  const change = (v: Motif) => { if (v === current.current) return; remember(current.current); update(v); };

  // Recover an unsaved editor session after a reload.
  useEffect(() => {
    let alive = true;
    setLoaded(false);
    getKV<{ motif: Motif }>(key).then((v) => {
      if (!alive) return;
      const saved = v?.motif;
      if (saved && saved.w === motif.w && saved.h === motif.h && valid(saved)) {
        current.current = saved;
        setM(saved);
        setRestored(saved.cells.join(',') !== motif.cells.join(','));
      }
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [key, motif]);

  // Persist unsaved work. Applied/cancelled sessions delete this key.
  useEffect(() => {
    if (!loaded || m === motif) return;
    const t = setTimeout(() => { void setKV(key, { motif: m, updatedAt: Date.now() }); }, 180);
    return () => clearTimeout(t);
  }, [m, motif, loaded, key]);

  useEffect(() => {
    if (!loaded) return;
    const c = ref.current;
    if (!c) return;
    c.width = m.w * zoom;
    c.height = m.h * zoom;
    const ctx = c.getContext('2d')!;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      ctx.fillStyle = m.palette[m.cells[y * m.w + x]];
      ctx.fillRect(x * zoom, y * zoom, zoom, zoom);
    }
    ctx.strokeStyle = '#8888';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= m.w; x++) { ctx.moveTo(x * zoom + .5, 0); ctx.lineTo(x * zoom + .5, c.height); }
    for (let y = 0; y <= m.h; y++) { ctx.moveTo(0, y * zoom + .5); ctx.lineTo(c.width, y * zoom + .5); }
    ctx.stroke();
  }, [m, zoom, loaded]);

  useEffect(() => { const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = old; }; }, []);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(m.w - 1, Math.floor((e.clientX - r.left) * m.w / r.width))),
      Math.max(0, Math.min(m.h - 1, Math.floor((e.clientY - r.top) * m.h / r.height))),
    ];
  };
  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.id !== e.pointerId) return;
    if (current.current !== stroke.current.before) remember(stroke.current.before);
    stroke.current = null;
  };
  const close = () => {
    if (m === motif) { void deleteKV(key); onClose(); return; }
    if (window.confirm(fa ? 'اصلاحات ذخیره نشده کنار گذاشته شوند؟' : 'Discard unapplied edits?')) {
      void deleteKV(key);
      onClose();
    }
  };
  const apply = () => { void deleteKV(key); onApply(current.current); };
  const resetRestored = () => {
    current.current = motif;
    setM(motif);
    setHistory([]);
    setFuture([]);
    setRestored(false);
    setCoords(null);
    void deleteKV(key);
  };
  const fit = () => {
    const width = scrollRef.current?.clientWidth ?? 320;
    setZoom(fitZoom(width));
  };

  if (!loaded) {
    return <div className="draft-editor-overlay" role="dialog" aria-modal="true" aria-label={fa ? 'اصلاح دستی الگو' : 'Edit pattern'}>
      <div className="draft-editor"><p role="status">{fa ? 'در حال باز کردن ویرایشگر…' : 'Opening editor…'}</p></div>
    </div>;
  }

  return <div className="draft-editor-overlay" role="dialog" aria-modal="true" aria-label={fa ? 'اصلاح دستی الگو' : 'Edit pattern'}>
    <div className="draft-editor">
      <header>
        <div><h2>{fa ? 'اصلاح دستی الگو' : 'Edit your pattern'}</h2><small>{fa ? 'هر خانه، یک گره واقعی' : 'Every square is a real knot'} · {n(m.w)} × {n(m.h)}</small></div>
        <Btn small kind="ghost" onClick={close}>{fa ? 'لغو' : 'Cancel'}</Btn>
      </header>
      {restored && <div className="studio-tip draft-restored" data-testid="draft-editor-restored">
        <b>{fa ? 'تغییرات ذخیره‌نشده بازیابی شد' : 'Unsaved editor changes restored'}</b>
        <div className="row-gap"><Btn small onClick={() => setRestored(false)}>{fa ? 'ادامه' : 'Keep them'}</Btn><Btn small kind="ghost" onClick={resetRestored}>{fa ? 'کنار گذاشتن' : 'Discard them'}</Btn></div>
      </div>}
      <div className="draft-reference"><CanvasView canvas={source} alt={fa ? 'عکس مرجع' : 'Reference photo'} /><p>{fa ? 'یک رنگ انتخاب کن و روی خانه بزن. برای چشم‌ها و خطوط ریز، بزرگ‌نمایی کن. ابزار جابه‌جایی برای حرکت روی شبکه است.':'Choose a colour and tap a square. Zoom for eyes and thin lines. Use Pan to move around the grid.'}</p></div>
      <div className="draft-palette">
        <span>{fa ? 'رنگ گره' : 'Knot colour'} · <b dir="ltr">{m.palette[Math.min(color, m.palette.length - 1)]}</b></span>
        <div className="studio-bg-swatches">{m.palette.map((hex, i) => <button type="button" key={i} style={{ background: hex }} aria-label={hex} data-testid={'draft-color-' + i} aria-pressed={i === color && tool === 'draw'} onClick={() => { setColor(i); setTool('draw'); }} />)}</div>
        <div className="draft-add"><input type="color" aria-label={fa ? 'رنگ جدید' : 'New colour'} value={custom} onChange={(e) => setCustom(e.target.value)} /><Btn small disabled={m.palette.length >= 8 && !m.palette.includes(custom)} onClick={() => {
          const i = m.palette.indexOf(custom);
          if (i >= 0) setColor(i);
          else { change({ ...m, palette: [...m.palette, custom] }); setColor(m.palette.length); }
          setTool('draw');
        }}>{fa ? 'افزودن رنگ' : 'Add colour'}</Btn><small>{n(m.palette.length)}/8</small></div>
      </div>
      <div className="draft-tools">
        {(['draw', 'erase', 'fill', 'pick', 'pan'] as const).map((v) => <button key={v} className={'chip ' + (tool === v ? 'on' : '')} aria-pressed={tool === v} onClick={() => setTool(v)}>{(fa ? { draw: 'قلم', erase: 'پاک‌کن', fill: 'پر کردن', pick: 'برداشتن رنگ', pan: 'جابه‌جایی' } : { draw: 'Draw', erase: 'Erase', fill: 'Fill', pick: 'Pick colour', pan: 'Pan' })[v]}</button>)}
        <Btn small data-testid="draft-undo" disabled={!history.length} onClick={() => { const v = history[history.length - 1]; setFuture((a) => [m, ...a]); setHistory((a) => a.slice(0, -1)); update(v); setColor((c) => Math.min(c, v.palette.length - 1)); }}>{fa ? 'برگشت' : 'Undo'}</Btn>
        <Btn small data-testid="draft-redo" disabled={!future.length} onClick={() => { const v = future[0]; setHistory((a) => [...a, m]); setFuture((a) => a.slice(1)); update(v); }}>{fa ? 'تکرار' : 'Redo'}</Btn>
      </div>
      <div className="draft-zoom">
        <span>{fa ? 'بزرگ‌نمایی' : 'Zoom'}</span>
        <button type="button" data-testid="draft-zoom-out" aria-label={fa ? 'کوچک‌تر' : 'Zoom out'} onClick={() => setZoom((z) => Math.max(8, z - 2))}>−</button>
        <input type="range" min={8} max={44} step={2} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        <button type="button" data-testid="draft-zoom-in" aria-label={fa ? 'بزرگ‌تر' : 'Zoom in'} onClick={() => setZoom((z) => Math.min(44, z + 2))}>+</button>
        <button type="button" data-testid="draft-fit" onClick={fit}>{fa ? 'جا دادن' : 'Fit'}</button>
      </div>
      <div className="draft-status">
        <span data-testid="draft-coords">{coords ? (fa ? `سطر ${n(coords[1] + 1)} · ستون ${n(coords[0] + 1)}` : `Row ${n(coords[1] + 1)} · Col ${n(coords[0] + 1)}`) : (fa ? 'برای دیدن مختصات، روی شبکه بکش' : 'Touch the grid to see its coordinates')}</span>
        <span>{fa ? 'خط‌کش‌ها هر یک گره‌اند' : 'Grid lines are knots'}</span>
      </div>
      <div className="draft-grid-scroll" ref={scrollRef} dir="ltr">
        <canvas
          ref={ref}
          data-testid="draft-grid"
          style={{ touchAction: 'none' }}
          aria-label={fa ? 'شبکه قابل ویرایش' : 'Editable knot grid'}
          onPointerDown={(e) => {
            if (tool === 'pan') {
              e.currentTarget.setPointerCapture(e.pointerId);
              const el = scrollRef.current;
              pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: el?.scrollLeft ?? 0, top: el?.scrollTop ?? 0 };
            } else {
              if (stroke.current) return;
              const [x, y] = at(e);
              setCoords([x, y]);
              const old = current.current;
              if (tool === 'pick') { setColor(old.cells[y * old.w + x]); setTool('draw'); return; }
              const v = tool === 'erase' ? old.bg : Math.min(color, old.palette.length - 1);
              if (tool === 'fill') { change(floodFill(old, x, y, v)); return; }
              e.currentTarget.setPointerCapture(e.pointerId);
              stroke.current = { id: e.pointerId, last: [x, y], before: old };
              update(setCell(old, x, y, v));
            }
          }}
          onPointerMove={(e) => {
            const [x, y] = at(e);
            setCoords([x, y]);
            if (pan.current?.id === e.pointerId) {
              const el = scrollRef.current;
              if (el) {
                el.scrollLeft = pan.current.left - (e.clientX - pan.current.x);
                el.scrollTop = pan.current.top - (e.clientY - pan.current.y);
              }
              return;
            }
            if (stroke.current?.id !== e.pointerId) return;
            const [a, b] = stroke.current.last;
            if (x === a && y === b) return;
            const old = current.current;
            update(line(old, a, b, x, y, tool === 'erase' ? old.bg : Math.min(color, old.palette.length - 1)));
            stroke.current.last = [x, y];
          }}
          onPointerUp={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
          onPointerCancel={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
          onLostPointerCapture={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
        />
      </div>
      <footer><small>{fa ? 'پاک‌کن، خانه را به رنگ زمینه برمی‌گرداند. تغییرات تا اعمال شدن روی همین دستگاه محفوظ می‌مانند.':'Erase restores the background colour. Unsaved changes stay on this device until you apply or discard them.'}</small><Btn block kind="primary" data-testid="draft-apply" onClick={apply}>{fa ? 'اعمال اصلاحات' : 'Apply edits'}</Btn></footer>
    </div>
  </div>;
}

function valid(m: Motif): boolean {
  return !!m && Number.isFinite(m.w) && Number.isFinite(m.h) && m.w > 0 && m.h > 0 &&
    Array.isArray(m.cells) && m.cells.length === m.w * m.h && Array.isArray(m.palette) &&
    m.palette.length > 0 && m.bg >= 0 && m.bg < m.palette.length &&
    m.cells.every((v) => v >= 0 && v < m.palette.length);
}
