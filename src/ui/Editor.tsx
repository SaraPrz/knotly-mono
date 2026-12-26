import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, go, derive } from './store';
import { Btn, Header, IconBtn, Sheet, Stepper, Seg, Swatch } from './components';
import { Icon } from './icons';
import * as ops from '../core/gridops';
import type { Motif, Project } from '../core/types';
import { THREAD_COLORS, inkOn } from '../core/color';
import { effectiveCal } from '../core/compose';
import { projectWithEditedMaster } from '../core/project-master';
import * as ip from '../core/imageproc';
import { getKV, getImage } from '../core/storage';

type Tool = 'pencil' | 'eraser' | 'fill' | 'dropper' | 'pan' | 'select';

export function Editor({ id }: { id: string }) {
  const { projects, t, n, saveProject, settings, toast } = useStore();
  const proj = projects.find((p) => p.id === id);
  if (!proj) return <div className="page"><Header title={t('notFound')} back="projects" /></div>;
  return <EditorInner key={id} proj={proj} t={t} n={n} save={saveProject} settings={settings} toast={toast} />;
}

function EditorInner({ proj, t, n, save, settings, toast }: { proj: Project; t: any; n: any; save: (p: Project, o?: any) => Promise<Project>; settings: any; toast: (s: string) => void }) {
  const [hist, setHist] = useState<{ stack: Motif[]; i: number }>({ stack: [proj.motif], i: 0 });
  const m = hist.stack[hist.i];
  const [tool, setTool] = useState<Tool>('pencil');
  const [color, setColor] = useState(Math.min(1, m.palette.length - 1));
  const [zoom, setZoom] = useState(22);
  const [sel, setSel] = useState<{ axis: 'row' | 'col'; i: number } | null>(null);
  const [showReference, setShowReference] = useState(false);
  const [referenceOpacity, setReferenceOpacity] = useState(0.35);
  const [refCanvas, setRefCanvas] = useState<HTMLCanvasElement | null>(null);
  const [sheet, setSheet] = useState<null | 'color' | 'repeat' | 'replace' | 'resize'>(null);
  const [editColor, setEditColor] = useState<number>(0);
  const [rep, setRep] = useState({ times: 2, gap: 2 });
  const [repl, setRepl] = useState({ from: 0, to: 1 });
  const [size, setSize] = useState({ w: m.w, h: m.h });
  const [name, setName] = useState(proj.name);
  const orient = proj.bracelet.orientation;
  const cal = effectiveCal(settings.calibration[proj.bracelet.thread], proj.bracelet.tension);
  const cellAspect = orient === 'horizontal' ? cal.rowH / cal.knotW : cal.knotW / cal.rowH;
  const cw = zoom * (orient === 'horizontal' ? cellAspect : 1);
  const ch = zoom * (orient === 'horizontal' ? 1 : 1 / cellAspect);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fa = settings.lang === 'fa';
  const mRef = useRef(m);
  mRef.current = m;
  const scrollRef = useRef<HTMLDivElement>(null);
  const drawing = useRef<{ last: [number, number] | null; base: Motif | null }>({ last: null, base: null });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number; sx: number; sy: number; x: number; y: number } | null>(null);

  const commit = useCallback((next: Motif) => {
    setHist((h) => {
      if (next === h.stack[h.i]) return h;
      const stack = h.stack.slice(0, h.i + 1);
      stack.push(next);
      while (stack.length > 120) stack.shift();
      return { stack, i: stack.length - 1 };
    });
  }, []);
  const replaceTop = useCallback((next: Motif) => {
    setHist((h) => {
      const stack = h.stack.slice(0, h.i + 1);
      stack[stack.length - 1] = next;
      return { stack, i: stack.length - 1 };
    });
  }, []);

  // Save an edited pattern and snapshot the new immutable manual master so
  // later width changes derive from this edit instead of compounding resizes.
  const persistEdit = (nextMotif: Motif, nextName: string) => {
    const motifChanged = nextMotif !== proj.motif;
    let next: Project = {
      ...proj, motif: nextMotif, name: nextName,
      manualEdited: proj.manualEdited || motifChanged,
      bracelet: { ...proj.bracelet, baseColor: Math.min(proj.bracelet.baseColor, nextMotif.palette.length - 1) },
    };
    if (motifChanged) next = projectWithEditedMaster(next, nextMotif);
    return save(next);
  };

  // autosave
  useEffect(() => {
    const tm = setTimeout(() => {
      if (m !== proj.motif || name !== proj.name) void persistEdit(m, name);
    }, 500);
    return () => clearTimeout(tm);
  }, [m, name]);

  // Optional aligned reference image for repairing lost details. The prepared
  // project source is framed into the current grid exactly like conversion did.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let blob: Blob | undefined = await getKV<Blob>('project-source:' + proj.id) ?? undefined;
        if (!blob && proj.imageId) { const img = await getImage(proj.imageId); blob = img?.blob ?? undefined; }
        if (!blob) { if (alive) setRefCanvas(null); return; }
        const raw = await ip.loadImage(blob);
        const params = (proj.sourceConversion?.params && typeof proj.sourceConversion.params === 'object' ? proj.sourceConversion.params : null) as any;
        const frame: ip.Frame = params?.frame && typeof params.frame === 'object' ? params.frame as ip.Frame : ip.defaultFrame();
        const aligned = ip.drawFramed(raw, frame, Math.max(1, m.w * 18), Math.max(1, m.h * 18), cellAspect);
        if (alive) setRefCanvas(aligned);
      } catch { if (alive) setRefCanvas(null); }
    })();
    return () => { alive = false; };
  }, [proj.id, proj.imageId, proj.sourceConversion, m.w, m.h, cellAspect]);

  // draw
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.ceil(m.w * cw * dpr);
    c.height = Math.ceil(m.h * ch * dpr);
    c.style.width = m.w * cw + 'px';
    c.style.height = m.h * ch + 'px';
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        ctx.fillStyle = m.palette[m.cells[y * m.w + x]];
        ctx.fillRect(x * cw, y * ch, cw + 0.5, ch + 0.5);
      }
    if (showReference && refCanvas) {
      ctx.save();
      ctx.globalAlpha = referenceOpacity;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(refCanvas, 0, 0, m.w * cw, m.h * ch);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(40,25,15,.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= m.w; x++) { ctx.moveTo(x * cw + 0.5, 0); ctx.lineTo(x * cw + 0.5, m.h * ch); }
    for (let y = 0; y <= m.h; y++) { ctx.moveTo(0, y * ch + 0.5); ctx.lineTo(m.w * cw, y * ch + 0.5); }
    ctx.stroke();
    // centre guides
    ctx.strokeStyle = 'rgba(196,98,58,.55)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo((m.w * cw) / 2, 0); ctx.lineTo((m.w * cw) / 2, m.h * ch);
    ctx.moveTo(0, (m.h * ch) / 2); ctx.lineTo(m.w * cw, (m.h * ch) / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (sel) {
      ctx.strokeStyle = '#c4623a';
      ctx.lineWidth = 3;
      if (sel.axis === 'row') ctx.strokeRect(1, sel.i * ch + 1, m.w * cw - 2, ch - 2);
      else ctx.strokeRect(sel.i * cw + 1, 1, cw - 2, m.h * ch - 2);
    }
  }, [m, cw, ch, sel, showReference, referenceOpacity, refCanvas]);

  const cellAt = (e: React.PointerEvent): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / cw), Math.floor((e.clientY - r.top) / ch)];
  };

  const apply = (x: number, y: number, first: boolean) => {
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return;
    const cur = (!first && drawing.current.base) || mRef.current;
    if (tool === 'pencil' || tool === 'eraser') {
      const v = tool === 'eraser' ? cur.bg : color;
      const last = drawing.current.last;
      const next = last && !first ? ops.line(cur, last[0], last[1], x, y, v) : ops.setCell(cur, x, y, v);
      drawing.current.last = [x, y];
      drawing.current.base = next;
      if (first) commit(next);
      else replaceTop(next);
    } else if (tool === 'fill' && first) commit(ops.floodFill(cur, x, y, color));
    else if (tool === 'dropper' && first) {
      setColor(cur.cells[y * cur.w + x]);
      setTool('pencil');
    } else if (tool === 'select' && first) {
      setSel((s) => (s && s.axis === 'col' && s.i === x ? { axis: 'row', i: y } : s && s.axis === 'row' && s.i === y ? { axis: 'col', i: x } : { axis: 'col', i: x }));
    }
  };

  const onDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const sc = scrollRef.current!;
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom, sx: sc.scrollLeft, sy: sc.scrollTop, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      drawing.current.last = null;
      return;
    }
    if (tool === 'pan') {
      pinch.current = { d: 0, z: zoom, sx: scrollRef.current!.scrollLeft, sy: scrollRef.current!.scrollTop, x: e.clientX, y: e.clientY };
      return;
    }
    const [x, y] = cellAt(e);
    drawing.current.last = null;
    apply(x, y, true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const sc = scrollRef.current!;
    if (pinch.current) {
      const arr = [...pointers.current.values()];
      const cx = arr.reduce((s, p) => s + p.x, 0) / arr.length;
      const cy = arr.reduce((s, p) => s + p.y, 0) / arr.length;
      if (arr.length === 2 && pinch.current.d > 0) {
        const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
        setZoom(Math.max(6, Math.min(64, Math.round(pinch.current.z * (d / pinch.current.d)))));
      }
      sc.scrollLeft = pinch.current.sx - (cx - pinch.current.x);
      sc.scrollTop = pinch.current.sy - (cy - pinch.current.y);
      return;
    }
    if (tool === 'pencil' || tool === 'eraser') {
      const [x, y] = cellAt(e);
      const l = drawing.current.last;
      if (!l || l[0] !== x || l[1] !== y) apply(x, y, false);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2 && tool !== 'pan') pinch.current = null;
    if (pointers.current.size === 0) { pinch.current = null; drawing.current.last = null; }
  };

  const undo = () => setHist((h) => ({ ...h, i: Math.max(0, h.i - 1) }));
  const redo = () => setHist((h) => ({ ...h, i: Math.min(h.stack.length - 1, h.i + 1) }));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  const derived = useMemo(() => {
    try { return derive({ ...proj, motif: m }, settings.calibration); } catch { return null; }
  }, [m, proj.bracelet, settings.calibration]);
  const detail = derived?.detail;
  const strings = orient === 'horizontal' ? m.h : m.w;

  const colorUsage = useMemo(() => {
    const u = new Array(m.palette.length).fill(0);
    m.cells.forEach((v) => u[v]++);
    return u;
  }, [m]);

  return (
    <div className="page editor">
      <Header
        title={t('editorTitle')}
        back={`project/${proj.id}`}
        right={
          <>
            <IconBtn icon="undo" label={t('undo')} onClick={undo} disabled={hist.i === 0} />
            <IconBtn icon="redo" label={t('redo')} onClick={redo} disabled={hist.i >= hist.stack.length - 1} />
          </>
        }
      />
      <input className="name-input" value={name} onChange={(e) => setName(e.target.value)} aria-label={t('name')} />

      <div className="tools" role="toolbar" aria-label={t('tools')}>
        {([['pencil', 'pencil'], ['eraser', 'eraser'], ['fill', 'fill'], ['dropper', 'dropper'], ['pan', 'hand'], ['select', 'rows']] as [Tool, string][]).map(([k, ic]) => (
          <IconBtn key={k} icon={ic} label={t('tool_' + k)} active={tool === k} onClick={() => { setTool(k); if (k !== 'select') setSel(null); }} />
        ))}
        <span className="tools-sep" />
        <IconBtn icon="zoomOut" label={t('zoomOut')} onClick={() => setZoom((z) => Math.max(6, z - 4))} />
        <IconBtn icon="zoomIn" label={t('zoomIn')} onClick={() => setZoom((z) => Math.min(64, z + 4))} />
      </div>

      <div className="axis-legend" dir="ltr">
        <span>{orient === 'horizontal' ? t('axisLength') : t('axisStrings')} →</span>
        <span>↓ {orient === 'horizontal' ? t('axisStrings') : t('axisLength')}</span>
      </div>
      {refCanvas && <div className="editor-reference-bar">
        <button type="button" className={'chip ' + (showReference ? 'on' : '')} aria-pressed={showReference} data-testid="editor-reference-overlay" onClick={() => setShowReference((v) => !v)}>{fa ? 'لایه عکس مرجع' : 'Reference overlay'}</button>
        {showReference && <>
          <input type="range" min={0.1} max={0.8} step={0.05} value={referenceOpacity} aria-label={fa ? 'شفافیت لایه مرجع' : 'Reference overlay opacity'} data-testid="editor-reference-opacity" onChange={(e) => setReferenceOpacity(Number(e.target.value))} />
          <small dir="ltr">{Math.round(referenceOpacity * 100)}%</small>
        </>}
      </div>}
      <div className="grid-scroll" ref={scrollRef} dir="ltr">
        <canvas
          ref={canvasRef}
          className={`grid-canvas tool-${tool}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); setZoom((z) => Math.max(6, Math.min(64, z + (e.deltaY < 0 ? 2 : -2)))); } }}
          style={{ touchAction: 'none' }}
          data-testid="grid-canvas"
          aria-label={t('gridLabel', { w: m.w, h: m.h })}
        />
      </div>
      <div className="muted small center">{t('gridInfo', { w: m.w, h: m.h, s: strings })}</div>

      <div className="palette-bar" role="listbox" aria-label={t('palette')}>
        {m.palette.map((h, i) => (
          <button key={i} role="option" aria-selected={color === i} className={`pal-chip ${color === i ? 'on' : ''}`} onClick={() => setColor(i)} onDoubleClick={() => { setEditColor(i); setSheet('color'); }} style={{ background: h, color: inkOn(h) }}>
            {i === m.bg ? '▢' : String.fromCharCode(65 + i)}
          </button>
        ))}
        <IconBtn icon="pencil" label={t('editColor')} onClick={() => { setEditColor(color); setSheet('color'); }} />
        <IconBtn icon="plus" label={t('addColor')} onClick={() => { const nm = { ...m, palette: [...m.palette, '#e8673c'] }; commit(nm); setColor(nm.palette.length - 1); setEditColor(nm.palette.length - 1); setSheet('color'); }} />
      </div>

      {sel && (
        <div className="selbar card">
          <b>{sel.axis === 'row' ? t('rowN', { n: sel.i + 1 }) : t('colN', { n: sel.i + 1 })}</b>
          <div className="row-gap">
            <Btn small icon="plus" onClick={() => { commit(sel.axis === 'row' ? ops.insertRow(m, sel.i) : ops.insertCol(m, sel.i)); }}>{t('insertBefore')}</Btn>
            <Btn small icon="copy" onClick={() => { commit(sel.axis === 'row' ? ops.insertRow(m, sel.i + 1, sel.i) : ops.insertCol(m, sel.i + 1, sel.i)); }}>{t('duplicate')}</Btn>
            <Btn small icon="trash" kind="danger" onClick={() => { commit(sel.axis === 'row' ? ops.deleteRow(m, sel.i) : ops.deleteCol(m, sel.i)); setSel(null); }}>{t('delete')}</Btn>
            <Btn small kind="ghost" onClick={() => setSel({ axis: sel.axis === 'row' ? 'col' : 'row', i: 0 })}>{sel.axis === 'row' ? t('colN', { n: '' }) : t('rowN', { n: '' })}</Btn>
          </div>
        </div>
      )}

      <div className="actions-grid">
        <Btn icon="flipH" onClick={() => commit(ops.flipH(m))}>{t('mirrorH')}</Btn>
        <Btn icon="flipV" onClick={() => commit(ops.flipV(m))}>{t('mirrorV')}</Btn>
        <Btn icon="rotate" onClick={() => commit(ops.rotateCW(m))}>{t('rotate90')}</Btn>
        <Btn icon="center" onClick={() => commit(ops.centerMotif(m))}>{t('centerMotif')}</Btn>
        <Btn icon="repeat" onClick={() => setSheet('repeat')}>{t('repeatPattern')}</Btn>
        <Btn icon="layers" onClick={() => { setRepl({ from: m.bg, to: color }); setSheet('replace'); }}>{t('replaceColor')}</Btn>
        <Btn icon="ruler" onClick={() => { setSize({ w: m.w, h: m.h }); setSheet('resize'); }}>{t('resize')}</Btn>
        <Btn icon="wand" onClick={() => { commit(ops.despeckle(m, 1)); toast(t('cleaned')); }}>{t('cleanup')}</Btn>
      </div>

      {detail && detail.level !== 'ok' && (
        <div className={`notice ${detail.level === 'too-detailed' ? 'warn' : ''}`} role="status">
          <Icon name="alert" />
          <div>
            <b>{detail.level === 'too-detailed' ? t('tooDetailed') : t('busyDesign')}</b>
            <p>{t('detailExplain', { iso: detail.isolated, ch: Math.round(detail.changesPerRow * 10) / 10 })}</p>
            <p>{t('detailSuggest', { a: strings + 4, b: strings + 8 })}</p>
          </div>
        </div>
      )}
      {derived && derived.issues.length > 0 && <div className="notice warn">{t('engineIssue')}</div>}

      <div className="sticky-actions">
        <Btn kind="primary" icon="check" onClick={async () => { await persistEdit(m, name); go(`project/${proj.id}`); }} data-testid="editor-done">{t('doneEditing')}</Btn>
      </div>

      <Sheet open={sheet === 'color'} onClose={() => setSheet(null)} title={t('editColor')}>
        {m.palette[editColor] !== undefined && (
          <div className="color-edit">
            <div className="row-gap">
              <Swatch hex={m.palette[editColor]} size={44} />
              <label className="btn btn-soft">
                <Icon name="dropper" /> {t('custom')}
                <input type="color" value={m.palette[editColor]} onChange={(e) => { const p = m.palette.slice(); p[editColor] = e.target.value; replaceTopOrCommit(p); }} className="sr-only" />
              </label>
              <span className="muted small">{t('usedKnots', { n: colorUsage[editColor] ?? 0 })}</span>
            </div>
            <h4>{t('threadColors')}</h4>
            <div className="thread-grid">
              {THREAD_COLORS.map((tc) => (
                <button key={tc.hex} className="pal-btn" title={settings.lang === 'fa' ? tc.fa : tc.en} aria-label={settings.lang === 'fa' ? tc.fa : tc.en} style={{ background: tc.hex }} onClick={() => { const p = m.palette.slice(); p[editColor] = tc.hex; commit({ ...m, palette: p }); }} />
              ))}
            </div>
            <div className="row-gap">
              <Btn small icon="layers" disabled={editColor === m.bg} onClick={() => { commit({ ...m, bg: editColor }); }}>{t('setAsBg')}</Btn>
              <Btn small kind="danger" icon="trash" disabled={m.palette.length <= 2} onClick={() => { const into = editColor === m.bg ? (editColor === 0 ? 1 : 0) : m.bg; commit(ops.removePaletteColor(m, editColor, into)); setColor(0); setSheet(null); }}>{t('deleteColor')}</Btn>
            </div>
          </div>
        )}
      </Sheet>
      <Sheet open={sheet === 'repeat'} onClose={() => setSheet(null)} title={t('repeatPattern')}>
        <Stepper label={t('times')} value={rep.times} min={2} max={10} onChange={(v) => setRep({ ...rep, times: v })} />
        <Stepper label={t('gapKnots')} value={rep.gap} min={0} max={10} onChange={(v) => setRep({ ...rep, gap: v })} />
        <Seg value={orient === 'horizontal' ? 'x' : 'y'} onChange={() => {}} options={[{ v: orient === 'horizontal' ? 'x' : 'y', l: t('alongLength') }]} />
        <Btn kind="primary" block onClick={() => { commit(ops.repeatMotif(ops.trimToContent(m, orient === 'horizontal' ? 'x' : 'y', 0), rep.times, rep.gap, orient === 'horizontal' ? 'x' : 'y')); setSheet(null); }}>{t('apply')}</Btn>
        <p className="muted small">{t('repeatHint')}</p>
      </Sheet>
      <Sheet open={sheet === 'replace'} onClose={() => setSheet(null)} title={t('replaceColor')}>
        <h4>{t('from')}</h4>
        <div className="palette-bar">{m.palette.map((h, i) => <button key={i} className={`pal-chip ${repl.from === i ? 'on' : ''}`} style={{ background: h }} onClick={() => setRepl({ ...repl, from: i })} aria-label={h} />)}</div>
        <h4>{t('to')}</h4>
        <div className="palette-bar">{m.palette.map((h, i) => <button key={i} className={`pal-chip ${repl.to === i ? 'on' : ''}`} style={{ background: h }} onClick={() => setRepl({ ...repl, to: i })} aria-label={h} />)}</div>
        <Btn kind="primary" block onClick={() => { commit(ops.compactPalette(ops.replaceColor(m, repl.from, repl.to))); setSheet(null); }}>{t('apply')}</Btn>
      </Sheet>
      <Sheet open={sheet === 'resize'} onClose={() => setSheet(null)} title={t('resize')}>
        <Stepper label={orient === 'horizontal' ? t('lengthKnots') : t('baseStrings')} value={size.w} min={2} max={160} onChange={(v) => setSize({ ...size, w: v })} />
        <Stepper label={orient === 'horizontal' ? t('baseStrings') : t('lengthKnots')} value={size.h} min={2} max={160} onChange={(v) => setSize({ ...size, h: v })} />
        <Btn kind="primary" block onClick={() => { commit(ops.resize(m, size.w, size.h)); setSheet(null); }}>{t('apply')}</Btn>
        <p className="muted small">{t('resizeHint')}</p>
      </Sheet>
    </div>
  );

  function replaceTopOrCommit(p: string[]) {
    commit({ ...m, palette: p });
  }
}
