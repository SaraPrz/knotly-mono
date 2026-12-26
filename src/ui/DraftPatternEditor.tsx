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
  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [showEdits, setShowEdits] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [referenceOpacity, setReferenceOpacity] = useState(0.35);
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
    // Optional aligned reference overlay: the prepared source is stretched to
    // the same motif grid so the weaver can see where a feature should land.
    if (showReference) {
      ctx.save();
      ctx.globalAlpha = referenceOpacity;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(source, 0, 0, c.width, c.height);
      ctx.restore();
    }
    ctx.strokeStyle = '#8888';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= m.w; x++) { ctx.moveTo(x * zoom + .5, 0); ctx.lineTo(x * zoom + .5, c.height); }
    for (let y = 0; y <= m.h; y++) { ctx.moveTo(0, y * zoom + .5); ctx.lineTo(c.width, y * zoom + .5); }
    ctx.stroke();
    // Show cells changed from the generated pattern.
    if (showEdits) {
      ctx.strokeStyle = '#ffb300';
      ctx.lineWidth = 2;
      for (let i = 0; i < m.cells.length; i++) {
        if (m.cells[i] === motif.cells[i]) continue;
        const x = i % m.w, y = Math.floor(i / m.w);
        ctx.strokeRect(x * zoom + 2, y * zoom + 2, zoom - 4, zoom - 4);
      }
    }
    // Symmetry guides.
    if (mirrorX || mirrorY) {
      ctx.save();
      ctx.strokeStyle = '#1c7c7355';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      if (mirrorX) { ctx.beginPath(); ctx.moveTo(c.width / 2, 0); ctx.lineTo(c.width / 2, c.height); ctx.stroke(); }
      if (mirrorY) { ctx.beginPath(); ctx.moveTo(0, c.height / 2); ctx.lineTo(c.width, c.height / 2); ctx.stroke(); }
      ctx.restore();
    }
  }, [m, zoom, loaded, mirrorX, mirrorY, showEdits, showReference, referenceOpacity, source, motif]);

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
  const mirrorPoints = (base: Motif, x: number, y: number): [number, number][] => {
    const pts: [number, number][] = [[x, y]];
    if (mirrorX) pts.push([base.w - 1 - x, y]);
    if (mirrorY) pts.push([x, base.h - 1 - y]);
    if (mirrorX && mirrorY) pts.push([base.w - 1 - x, base.h - 1 - y]);
    return pts.filter((p, i) => pts.findIndex((q) => q[0] === p[0] && q[1] === p[1]) === i);
  };
  const paintPoint = (base: Motif, x: number, y: number, value: number): Motif => {
    let out = base;
    for (const [px, py] of mirrorPoints(base, x, y)) out = setCell(out, px, py, value);
    return out;
  };
  const paintLine = (base: Motif, from: [number, number], to: [number, number], value: number): Motif => {
    let out = base;
    const a = mirrorPoints(base, from[0], from[1]);
    const b = mirrorPoints(base, to[0], to[1]);
    for (let i = 0; i < a.length; i++) out = line(out, a[i][0], a[i][1], b[i][0], b[i][1], value);
    return out;
  };
  const cleanStrays = () => {
    const source = current.current;
    const out: Motif = { ...source, cells: source.cells.slice() };
    for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) {
      const i = y * source.w + x;
      if (out.cells[i] === source.bg) continue;
      const ns = [x ? i - 1 : -1, x + 1 < source.w ? i + 1 : -1, y ? i - source.w : -1, y + 1 < source.h ? i + source.w : -1];
      if (ns.every((j) => j < 0 || out.cells[j] === source.bg)) out.cells[i] = source.bg;
    }
    change(out);
  };
  const fillGaps = () => {
    const source = current.current;
    const out: Motif = { ...source, cells: source.cells.slice() };
    for (let y = 0; y < source.h; y++) for (let x = 0; x < source.w; x++) {
      const i = y * source.w + x;
      if (source.cells[i] !== source.bg || x === 0 || y === 0 || x === source.w - 1 || y === source.h - 1) continue;
      const ns = [i - 1, i + 1, i - source.w, i + source.w];
      if (ns.every((j) => source.cells[j] !== source.bg)) {
        const tally = new Map<number, number>();
        for (const j of ns) tally.set(source.cells[j], (tally.get(source.cells[j]) ?? 0) + 1);
        out.cells[i] = [...tally].sort((a, b) => b[1] - a[1])[0][0];
      }
    }
    change(out);
  };
  const copyLeftToRight = () => {
    const source = current.current;
    const out: Motif = { ...source, cells: source.cells.slice() };
    for (let y = 0; y < source.h; y++) for (let x = 0; x < Math.floor(source.w / 2); x++) {
      out.cells[y * source.w + (source.w - 1 - x)] = source.cells[y * source.w + x];
    }
    change(out);
  };
  const changedCells = m.cells.reduce((count, v, i) => count + (v !== motif.cells[i] ? 1 : 0), 0);
  let strayCount = 0, gapCount = 0;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const i = y * m.w + x;
    const ns = [x ? i - 1 : -1, x + 1 < m.w ? i + 1 : -1, y ? i - m.w : -1, y + 1 < m.h ? i + m.w : -1];
    const fgN = ns.filter((j) => j >= 0 && m.cells[j] !== m.bg).length;
    if (m.cells[i] !== m.bg && fgN === 0) strayCount++;
    if (m.cells[i] === m.bg && x > 0 && y > 0 && x < m.w - 1 && y < m.h - 1 && fgN === 4) gapCount++;
  }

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
      <div className="draft-reference"><CanvasView canvas={source} alt={fa ? 'عکس مرجع' : 'Reference photo'} /><p>{fa ? 'یک رنگ انتخاب کن و روی خانه بزن. برای جای دقیق چشم‌ها و خطوط، لایه مرجع را روی شبکه روشن کن.':'Choose a colour and tap a square. Turn on the reference overlay to line up eyes and thin details on the grid.'}</p></div>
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
      <div className="draft-repair" role="group" aria-label={fa ? 'ابزارهای تعمیر و تقارن' : 'Repair & symmetry tools'}>
        <span className="draft-repair-label">{fa ? 'تعمیر سریع' : 'Quick repair'}</span>
        <button type="button" className={'chip ' + (mirrorX ? 'on' : '')} aria-pressed={mirrorX} data-testid="draft-mirror-x" onClick={() => setMirrorX((v) => !v)}>{fa ? 'قرینه ↔' : 'Mirror ↔'}</button>
        <button type="button" className={'chip ' + (mirrorY ? 'on' : '')} aria-pressed={mirrorY} data-testid="draft-mirror-y" onClick={() => setMirrorY((v) => !v)}>{fa ? 'قرینه ↕' : 'Mirror ↕'}</button>
        <Btn small kind="ghost" data-testid="draft-clean-strays" disabled={!strayCount} onClick={cleanStrays}>{fa ? `حذف گره‌های تنها${strayCount ? ` (${n(strayCount)})` : ''}` : `Remove stray knots${strayCount ? ` (${n(strayCount)})` : ''}`}</Btn>
        <Btn small kind="ghost" data-testid="draft-fill-gaps" disabled={!gapCount} onClick={fillGaps}>{fa ? `پر کردن شکاف‌های تک‌گرهی${gapCount ? ` (${n(gapCount)})` : ''}` : `Fill single-knot gaps${gapCount ? ` (${n(gapCount)})` : ''}`}</Btn>
        <Btn small kind="ghost" data-testid="draft-symmetrize" onClick={copyLeftToRight}>{fa ? 'کپی نیمه چپ ← راست' : 'Copy left half → right'}</Btn>
        <button type="button" className={'chip ' + (showEdits ? 'on' : '')} aria-pressed={showEdits} data-testid="draft-show-edits" onClick={() => setShowEdits((v) => !v)}>{fa ? 'نمایش تغییرات' : 'Show edits'}</button>
        <button type="button" className={'chip ' + (showReference ? 'on' : '')} aria-pressed={showReference} data-testid="draft-reference-overlay" onClick={() => setShowReference((v) => !v)}>{fa ? 'لایه عکس مرجع' : 'Reference overlay'}</button>
      </div>
      {showReference && <div className="draft-overlay-opacity">
        <span>{fa ? 'شفافیت لایه مرجع' : 'Reference overlay opacity'}</span>
        <input type="range" min={0.1} max={0.8} step={0.05} value={referenceOpacity} data-testid="draft-reference-opacity" aria-label={fa ? 'شفافیت لایه مرجع' : 'Reference overlay opacity'} onChange={(e) => setReferenceOpacity(Number(e.target.value))} />
        <small dir="ltr">{Math.round(referenceOpacity * 100)}%</small>
      </div>}
      <div className="draft-zoom">
        <span>{fa ? 'بزرگ‌نمایی' : 'Zoom'}</span>
        <button type="button" data-testid="draft-zoom-out" aria-label={fa ? 'کوچک‌تر' : 'Zoom out'} onClick={() => setZoom((z) => Math.max(8, z - 2))}>−</button>
        <input type="range" min={8} max={44} step={2} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        <button type="button" data-testid="draft-zoom-in" aria-label={fa ? 'بزرگ‌تر' : 'Zoom in'} onClick={() => setZoom((z) => Math.min(44, z + 2))}>+</button>
        <button type="button" data-testid="draft-fit" onClick={fit}>{fa ? 'جا دادن' : 'Fit'}</button>
      </div>
      <div className="draft-status">
        <span data-testid="draft-coords">{coords ? (fa ? `سطر ${n(coords[1] + 1)} · ستون ${n(coords[0] + 1)}` : `Row ${n(coords[1] + 1)} · Col ${n(coords[0] + 1)}`) : (fa ? 'برای دیدن مختصات، روی شبکه بکش' : 'Touch the grid to see its coordinates')}</span>
        <span data-testid="draft-changed">{changedCells ? (fa ? `${n(changedCells)} گره تغییر کرد` : `${n(changedCells)} ${changedCells === 1 ? 'knot' : 'knots'} edited`) : (fa ? 'بدون تغییر' : 'No edits yet')}</span>
      </div>
      <div className="draft-grid-scroll" ref={scrollRef} dir="ltr">
        <canvas
          ref={ref}
          data-testid="draft-grid"
          data-cols={m.w}
          data-rows={m.h}
          data-zoom={zoom}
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
              if (tool === 'fill') {
                let next = old;
                for (const [px, py] of mirrorPoints(old, x, y)) next = floodFill(next, px, py, v);
                change(next);
                return;
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              stroke.current = { id: e.pointerId, last: [x, y], before: old };
              update(paintPoint(old, x, y, v));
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
            update(paintLine(old, [a, b], [x, y], tool === 'erase' ? old.bg : Math.min(color, old.palette.length - 1)));
            stroke.current.last = [x, y];
          }}
          onPointerLeave={() => { if (!stroke.current && !pan.current) setCoords(null); }}
          onPointerUp={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
          onPointerCancel={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
          onLostPointerCapture={(e) => { if (pan.current?.id === e.pointerId) pan.current = null; finishStroke(e); }}
        />
      </div>
      <footer><small>{fa ? 'پاک‌کن، خانه را به رنگ زمینه برمی‌گرداند. ابزارهای قرینه و تعمیر سریع هم قابل برگشت هستند. تغییرات تا اعمال شدن روی همین دستگاه محفوظ می‌مانند.':'Erase restores the background colour. Symmetry drawing and quick repairs are undoable. Unsaved changes stay on this device until you apply or discard them.'}</small><Btn block kind="primary" data-testid="draft-apply" onClick={apply}>{fa ? 'اعمال اصلاحات' : 'Apply edits'}</Btn></footer>
    </div>
  </div>;
}

function valid(m: Motif): boolean {
  return !!m && Number.isFinite(m.w) && Number.isFinite(m.h) && m.w > 0 && m.h > 0 &&
    Array.isArray(m.cells) && m.cells.length === m.w * m.h && Array.isArray(m.palette) &&
    m.palette.length > 0 && m.bg >= 0 && m.bg < m.palette.length &&
    m.cells.every((v) => v >= 0 && v < m.palette.length);
}
