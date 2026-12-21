import React, { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { useStore } from './store';
import { Btn, IconBtn, CanvasView } from './components';
import { buildBracelet } from '../core/bracelet-spec';
import { fitBracelet, superellipsePoint, type BraceletFit } from '../core/wrist-geometry';
import { renderBracelet } from '../core/render';
import { WristFallback } from './WristFallback';
import type { BraceletSettings, Calibration, Motif, ThreadSize } from '../core/types';

const WristScene3D = React.lazy(() => import('./WristScene3D').then((m) => ({ default: m.WristScene3D })));

/** If the WebGL scene or its lazy chunk throws, render the Canvas2D fallback
 * instead of crashing the simulator overlay. */
class SceneBoundary extends React.Component<{ fallback: React.ReactNode; onError: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

type View = 'front' | 'side' | 'under';
const VIEWS: Record<View, { yaw: number; pitch: number }> = {
  front: { yaw: -Math.PI / 2, pitch: -0.14 },
  side: { yaw: Math.PI / 2, pitch: -0.1 },
  under: { yaw: Math.PI, pitch: -0.2 },
};
const SKIN_TONES = ['#d9a985', '#c98c68', '#a96f50', '#7b4c37'];

export interface WidthChoice {
  strings: number;
  widthCm: number;
  motif: Motif;
  details?: number;
  sourceDetails?: number | null;
  keepsDetails?: boolean;
  uncertain?: boolean;
  recommended?: boolean;
  resampled?: boolean;
}

export function WristFit({ motif, bracelet, calibration, widthChoices, makeWidthChoice, currentStrings, onClose, onApplyWrist, onApplyWidth }: {
  motif: Motif;
  bracelet: BraceletSettings;
  calibration: Record<ThreadSize, Calibration>;
  widthChoices?: WidthChoice[];
  makeWidthChoice?: (strings: number) => WidthChoice | null;
  currentStrings?: number;
  onClose: () => void;
  onApplyWrist?: (wristCm: number) => void;
  onApplyWidth?: (choice: WidthChoice) => void;
}) {
  const { lang, n, settings } = useStore();
  const fa = lang === 'fa';
  const built = useMemo(() => buildBracelet(motif, bracelet, calibration), [motif, bracelet, calibration]);
  const [preview, setPreview] = useState<WidthChoice | null>(null);
  const [widthBusy, setWidthBusy] = useState<number | null>(null);
  const [lazyChoices, setLazyChoices] = useState<WidthChoice[] | null>(null);
  const activeMotif = preview?.motif ?? motif;
  const activeBracelet = useMemo(() => preview ? { ...bracelet, widthRequestCm: preview.widthCm } : bracelet, [bracelet, preview]);
  const active = useMemo(() => buildBracelet(activeMotif, activeBracelet, calibration), [activeMotif, activeBracelet, calibration]);
  const activeBase = active.grid.palette[Math.min(bracelet.baseColor, active.grid.palette.length - 1)] ?? active.grid.palette[0];
  const [wrist, setWrist] = useState(bracelet.wristCm);
  const [wristWidth, setWristWidth] = useState('');
  const [wristThickness, setWristThickness] = useState('');
  const [shape, setShape] = useState(0.45);
  const [tone, setTone] = useState(0);
  const [view, setView] = useState<View>('front');
  const [yaw, setYaw] = useState(VIEWS.front.yaw);
  const [pitch, setPitch] = useState(VIEWS.front.pitch);
  const [zoom, setZoom] = useState(1);
  const [compare, setCompare] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoScaleCm, setPhotoScaleCm] = useState('5');
  const [photoRotation, setPhotoRotation] = useState(0);
  const [photoOffset, setPhotoOffset] = useState({ x: 0, y: 0 });
  const [photoPoints, setPhotoPoints] = useState<[number, number, number, number]>([0.2, 0.7, 0.8, 0.7]);
  const [webglFailed, setWebglFailed] = useState(false);
  const [sceneStatus, setSceneStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  useEffect(() => {
    if (sceneStatus !== 'loading') return;
    const timer = setTimeout(() => setSceneStatus('failed'), 5000);
    return () => clearTimeout(timer);
  }, [sceneStatus]);
  const use2d = webglFailed || sceneStatus === 'failed';
  const sectionRef = useRef<HTMLCanvasElement>(null);
  const photoRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; pitch: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const photoDrag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const photoPointDrag = useRef<number | null>(null);

  const fit = useMemo(() => fitBracelet({
    wristCm: wrist,
    widthCm: active.meas.widthCm,
    wovenCm: active.meas.lengthCm,
    closure: bracelet.closure,
    wristWidthCm: Number(wristWidth) || undefined,
    wristThicknessCm: Number(wristThickness) || undefined,
    shape,
  }), [wrist, active.meas.widthCm, active.meas.lengthCm, bracelet.closure, wristWidth, wristThickness, shape]);

  const texture = useMemo(() => {
    const flat = renderBracelet(active.grid, active.plan, {
      px: 9,
      aspect: active.aspect,
      view: 'front',
      shape: 'flat',
      closure: bracelet.closure,
      ends: false,
      baseColor: activeBase,
    });
    // renderBracelet returns a horizontal strip (x = woven length, y = band
    // width). The band shader expects x across the width and y around the
    // circumference, so rotate once here instead of stretching UVs.
    const c = document.createElement('canvas');
    c.width = flat.height;
    c.height = flat.width;
    const ctx = c.getContext('2d')!;
    ctx.translate(0, c.height);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(flat, 0, 0);
    return c;
  }, [active, bracelet.closure, bracelet.baseColor]);

  useEffect(() => {
    const c = sectionRef.current;
    if (!c) return;
    drawSection(c, fit, activeBase, fa, SKIN_TONES[tone]);
  }, [fit, active.grid.palette, bracelet.baseColor, fa, tone, settings.theme]);

  useEffect(() => {
    const c = photoRef.current;
    if (!c || !photoUrl) return;
    drawPhoto(c, photoUrl, fit, active.meas.widthCm, active.meas.lengthCm, photoPoints, Number(photoScaleCm) || 5, photoRotation, photoOffset, fa, bracelet.closure);
  }, [photoUrl, fit, active.meas.widthCm, active.meas.lengthCm, photoPoints, photoScaleCm, photoRotation, photoOffset, fa, bracelet.closure]);

  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, []);

  useEffect(() => {
    if (!compare || widthChoices?.length || !makeWidthChoice) return;
    let alive = true;
    const out: WidthChoice[] = [];
    const run = (i: number) => {
      if (!alive) return;
      if (i >= stringsOptions.length) { setLazyChoices(out); return; }
      const made = makeWidthChoice(stringsOptions[i]);
      if (made) out.push(made);
      setTimeout(() => run(i + 1), 20);
    };
    setTimeout(() => run(0), 80);
    return () => { alive = false; };
  }, [compare, widthChoices, makeWidthChoice]);

  const preset = (v: View) => { setView(v); setYaw(VIEWS[v].yaw); setPitch(VIEWS[v].pitch); setZoom(1); };
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom };
      drag.current = null;
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      setZoom(Math.max(0.55, Math.min(2.4, pinch.current.zoom * (d / Math.max(1, pinch.current.d)))));
      return;
    }
    if (!drag.current || drag.current.id !== e.pointerId) return;
    setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.011);
    setPitch(Math.max(-1.05, Math.min(1.05, drag.current.pitch + (e.clientY - drag.current.y) * 0.008)));
  };
  const endPointer = (e: React.PointerEvent<HTMLElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onWheel = (e: React.WheelEvent<HTMLElement>) => {
    e.preventDefault();
    setZoom((z) => Math.max(0.55, Math.min(2.4, z * (e.deltaY < 0 ? 1.08 : 0.92))));
  };

  const loadPhoto = (f: File | null) => {
    if (!f) return;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(URL.createObjectURL(f));
    setPhoto(true);
    setPhotoOffset({ x: 0, y: 0 });
    setPhotoPoints([0.2, 0.7, 0.8, 0.7]);
  };
  const photoPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const near = [0, 1].map((p) => {
      const px = p === 0 ? photoPoints[0] : photoPoints[2];
      const py = p === 0 ? photoPoints[1] : photoPoints[3];
      return { p, d: Math.hypot(px - x, py - y) };
    });
    const hit = near.sort((a, b) => a.d - b.d)[0];
    if (hit && hit.d < 0.05) {
      photoPointDrag.current = hit.p;
    } else {
      photoDrag.current = { x: e.clientX, y: e.clientY, ox: photoOffset.x, oy: photoOffset.y };
    }
    c.setPointerCapture(e.pointerId);
  };
  const photoPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    if (photoPointDrag.current !== null) {
      const p = photoPointDrag.current;
      const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      setPhotoPoints((old) => {
        const q = [...old] as [number, number, number, number];
        q[p * 2] = x;
        q[p * 2 + 1] = y;
        return q;
      });
    } else if (photoDrag.current) {
      setPhotoOffset({ x: photoDrag.current.ox + (e.clientX - photoDrag.current.x), y: photoDrag.current.oy + (e.clientY - photoDrag.current.y) });
    }
  };
  const photoPointerUp = () => { photoPointDrag.current = null; photoDrag.current = null; };

  const stringsOptions = [5, 6, 8, 10, 12, 16];
  const cards = useMemo<Array<WidthChoice & { thumb: string }>>(() => {
    const source = widthChoices?.length ? widthChoices : lazyChoices;
    if (source?.length) return source.map((c) => ({ ...c, thumb: motifThumb(c.motif) }));
    return stringsOptions.map((s) => ({ strings: s, widthCm: s * built.cal.knotW, motif, thumb: '', resampled: false }));
  }, [widthChoices, lazyChoices, built.cal.knotW, motif]);
  const selectedStrings = preview?.strings ?? currentStrings ?? active.plan.cols;
  const chooseWidth = (strings: number) => {
    const current = currentStrings ?? built.plan.cols;
    if (strings === current) { setPreview(null); return; }
    const found = widthChoices?.find((c) => c.strings === strings);
    if (found) { setPreview(found); return; }
    if (!makeWidthChoice) return;
    setWidthBusy(strings);
    // Let the click paint before running the conversion.
    setTimeout(() => {
      const made = makeWidthChoice(strings);
      setWidthBusy(null);
      if (made) setPreview(made);
    }, 30);
  };
  const status = fit.status === 'short'
    ? fa ? 'برای این مچ کوتاه است' : 'Too short for this wrist'
    : fit.status === 'long'
      ? fa ? 'از دور مچ بلندتر است' : 'Longer than the wrist'
      : fa ? 'در محدوده بسته شدن' : 'Within the closure range';

  return <div className="wrist-overlay" role="dialog" aria-modal="true" aria-label={fa ? 'پیش‌نمایش روی مچ' : 'Preview on a wrist'}>
    <div className="wrist-sheet">
      <header>
        <div><h2>{fa ? 'روی مچ چه شکلی است؟' : 'How it sits on a wrist'}</h2><small>{fa ? 'مدل آناتومیک مرجع دست؛ ضخامت مچ با اندازه شما شکل می‌گیرد — نه اسکن یا عکس واقعی' : 'Reference anatomical hand; wrist thickness is shaped to your measurement — not a scan or photograph'}</small></div>
        <Btn small kind="ghost" onClick={onClose}>{fa ? 'بستن' : 'Close'}</Btn>
      </header>
      <div className="wrist-tabs" role="group" aria-label={fa ? 'نما' : 'View'}>
        {(['front', 'side', 'under'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => preset(v)}>{fa ? { front: 'روبرو', side: 'کنار', under: 'زیر' }[v] : { front: 'Front', side: 'Side', under: 'Underside' }[v]}</button>)}
        <button data-testid="wrist-compare-toggle" aria-pressed={compare} onClick={() => setCompare((v) => !v)}>{fa ? 'مقایسه عرض‌ها' : 'Compare widths'}</button>
        <button aria-pressed={photo} onClick={() => setPhoto((v) => !v)}>{fa ? 'عکس مچ' : 'Photo'}</button>
      </div>
      {!photo ? <>
        <div className="wrist-stage" data-render-mode={use2d ? '2d' : '3d'} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endPointer} onPointerCancel={endPointer} onWheel={onWheel} style={{ touchAction: 'none', cursor: 'grab' }}>
          {use2d ? <WristFallback fit={fit} texture={texture} yaw={yaw} pitch={pitch} zoom={zoom} skin={SKIN_TONES[tone]} baseColor={activeBase} /> : <SceneBoundary onError={() => setSceneStatus('failed')} fallback={<WristFallback fit={fit} texture={texture} yaw={yaw} pitch={pitch} zoom={zoom} skin={SKIN_TONES[tone]} baseColor={activeBase} />}><Suspense fallback={<div className="wrist-three-loading"><div className="spinner" role="status" /></div>}><WristScene3D fit={fit} texture={texture} yaw={yaw} pitch={pitch} zoom={zoom} skin={SKIN_TONES[tone]} baseColor={activeBase} onFail={() => setSceneStatus('failed')} onReady={() => setSceneStatus('ready')} /></Suspense></SceneBoundary>}
          <div className="wrist-view-badge" data-testid="wrist-view-badge"><span dir="ltr">{n(active.meas.widthCm, 1)} × {n(active.meas.lengthCm, 1)} cm</span>{preview ? (fa ? ' · پیش‌نمایش' : ' · preview') : ''}</div>
        </div>
        {use2d && <p className="wrist-fallback-note" role="status" data-testid="wrist-fallback-note">{fa ? 'نمایش سه‌بعدی در این دستگاه ممکن نیست؛ پیش‌نمایش دوبعدی هندسی با همان مدل دست و بند فعال است. چرخش، نماها و دور مچ کار می‌کنند.' : '3D is unavailable on this device, so a 2D geometric preview of the same hand and band is shown. Drag, views and wrist size still work.'}</p>}
        {compare && <div className="wrist-compare" aria-label={fa ? 'انتخاب عرض' : 'Choose width'} role="radiogroup">
          {cards.map((c) => <button key={c.strings} type="button" role="radio" aria-checked={selectedStrings === c.strings} data-testid={'wrist-width-'+c.strings} data-signature={motifSignature(c.motif)} data-width={c.widthCm.toFixed(2)} className={selectedStrings === c.strings ? 'on' : ''} disabled={widthBusy !== null} onClick={() => chooseWidth(c.strings)}>
            {c.thumb ? <img src={c.thumb} alt="" /> : <i style={{ ['--band' as any]: Math.max(3, c.widthCm * 9) }} />}
            <b dir="ltr">{n(c.widthCm, 1)} cm</b>
            <small>{n(c.strings)} {fa ? 'نخ پایه' : 'base strings'}</small>
            {c.details !== undefined && c.sourceDetails ? <em className={c.keepsDetails ? 'ok' : 'warn'}>{c.uncertain ? (fa ? 'جزئیات نامطمئن' : 'details uncertain') : c.keepsDetails ? (fa ? 'همه جزئیات' : 'all details') : (fa ? `${n(c.details)} از ${n(c.sourceDetails)}` : `${n(c.details)} of ${n(c.sourceDetails)}`)}</em> : c.resampled ? <em className="warn">{fa ? 'تغییر اندازه‌شده' : 'resampled'}</em> : null}
            {c.recommended && <span className="rec">{fa ? 'پیشنهادی' : 'Recommended'}</span>}
            {widthBusy === c.strings && <span className="mini-spin" aria-label={fa ? 'در حال ساخت' : 'Generating'} />}
          </button>)}
          <p>{cards.some((c) => c.resampled)
            ? (fa ? 'کارت‌های «تغییر اندازه‌شده» اصلاحات دستی شما را حفظ می‌کنند؛ بقیه از تصویر اصلی در همان عرض ساخته می‌شوند. با انتخاب کارت فقط پیش‌نمایش عوض می‌شود؛ پروژه تا زدن «استفاده از این عرض» تغییر نمی‌کند.' : 'Cards marked “resampled” preserve your manual edits; the rest are generated from the original image at that width. Selecting previews it; the project does not change until you use the width.')
            : (fa ? 'هر کارت از تصویر اصلی در همان عرض ساخته می‌شود. با انتخاب کارت، پیش‌نمایش عوض می‌شود؛ تا «استفاده از این عرض» را نزنی، پروژه تغییر نمی‌کند.' : 'Each card is generated from the original image at that width. Selecting previews it; the project does not change until you use the width.')}</p>
        </div>}
        {preview && <div className="wrist-preview-actions">
          <span>{fa ? 'پیش‌نمایش' : 'Preview'}: <b><span dir="ltr">{n(active.meas.widthCm, 1)} cm · {n(active.plan.cols)}</span> {fa ? 'نخ' : 'strings'}</b></span>
          <Btn small kind="primary" data-testid="wrist-use-width" onClick={() => onApplyWidth?.(preview)}>{fa ? `استفاده از عرض ${n(active.meas.widthCm, 1)} سانتی‌متر` : `Use ${n(active.meas.widthCm, 1)} cm width`}</Btn>
          <Btn small kind="ghost" data-testid="wrist-keep-width" onClick={() => setPreview(null)}>{fa ? 'بازگشت به عرض فعلی' : 'Keep current width'}</Btn>
        </div>}
        <details className="wrist-pattern"><summary>{fa ? 'نقش روی بند' : 'Pattern wrapped around the band'}</summary><CanvasView canvas={texture} alt={fa ? 'نقش بافته‌شده' : 'Woven pattern'} /><small>{fa ? 'این همان بافت واقعی است که دور مدل می‌پیچد؛ از یک زاویه فقط بخشی از نقش دیده می‌شود.' : 'This is the actual woven texture wrapped around the model; one viewing angle shows only part of the motif.'}</small></details>
      </> : <PhotoMode {...{ fa, n, photoUrl, loadPhoto, photoRef, photoPoints, setPhotoPoints, photoScaleCm, setPhotoScaleCm, photoRotation, setPhotoRotation, photoPointerDown, photoPointerMove, photoPointerUp, fit, widthCm: active.meas.widthCm, lengthCm: active.meas.lengthCm }} />}
      <div className="wrist-controls">
        <label className="wrist-range"><span>{fa ? 'دور مچ' : 'Wrist circumference'} <b dir="ltr">{n(wrist, 1)} cm</b></span><input type="range" min={12} max={24} step={0.5} value={wrist} data-testid="wrist-circumference" onChange={(e) => setWrist(Number(e.target.value))} /></label>
        <div className="wrist-tone"><span>{fa ? 'رنگ پوست (اختیاری)' : 'Skin tone (optional)'}</span>{SKIN_TONES.map((c, i) => <button key={c} type="button" style={{ background: c }} aria-label={`${fa ? 'رنگ پوست' : 'Skin tone'} ${i + 1}`} aria-pressed={tone === i} onClick={() => setTone(i)} />)}</div>
        <details className="wrist-tech"><summary>{fa ? 'تنظیم دقیق و جزئیات فنی' : 'Fine-tune & technical details'}</summary>
          <div className="wrist-two"><label>{fa ? 'عرض مچ (اختیاری)' : 'Wrist width (optional)'}<input type="number" inputMode="decimal" min={3} max={12} step={0.1} value={wristWidth} placeholder="6.0" onChange={(e) => setWristWidth(e.target.value)} /></label><label>{fa ? 'ضخامت مچ (اختیاری)' : 'Wrist thickness (optional)'}<input type="number" inputMode="decimal" min={2} max={10} step={0.1} value={wristThickness} placeholder="4.5" onChange={(e) => setWristThickness(e.target.value)} /></label></div>
          <label className="wrist-range"><span>{fa ? 'شکل مقطع: بیضی ← گردتر' : 'Section shape: ellipse ↔ fuller'}</span><input type="range" min={0} max={1} step={0.05} value={shape} onChange={(e) => setShape(Number(e.target.value))} /></label>
          <div className="wrist-zoom"><IconBtn icon="zoomOut" label={fa ? 'کوچک‌تر' : 'Zoom out'} onClick={() => setZoom((z) => Math.max(0.55, z - 0.1))} /><span dir="ltr">{n(Math.round(zoom * 100))}%</span><IconBtn icon="zoomIn" label={fa ? 'بزرگ‌تر' : 'Zoom in'} onClick={() => setZoom((z) => Math.min(2.4, z + 0.1))} /></div>
          <div className="wrist-section-wrap"><h3>{fa ? 'برش مقطع مچ' : 'Measured cross-section'}</h3><canvas ref={sectionRef} width={420} height={280} data-testid="wrist-section" /><p>{fa ? 'دور مچ، ضخامت بند و فاصله بسته شدن با یک مقیاس. این برش، تناسب واقعی را نشان می‌دهد؛ شکل پوست و فشار بند شبیه‌سازی نشده است.' : 'Wrist, band thickness and closure gap on one scale. This is a measured section; skin deformation and band pressure are not simulated.'}</p></div>
        </details>
      </div>
      <div className={`wrist-fit ${fit.status}`} data-testid="wrist-fit" data-gap={fit.gapCm.toFixed(2)} data-status={fit.status}>
        <div><b>{status}</b><span>{fa ? 'طول بافت' : 'Woven'}: <bdi dir="ltr">{n(fit.wovenCm, 1)} cm</bdi> · {fa ? 'دور قابل پوشیدن' : 'Wearable'}: <bdi dir="ltr">{n(fit.wearableCircumferenceCm, 1)} cm</bdi></span></div>
        <div><span>{fa ? 'فاصله بسته شدن' : 'Closure gap'}: <b><bdi dir="ltr">{n(Math.abs(fit.gapCm), 1)} cm</bdi> {fit.gapCm < 0 ? (fa ? 'همپوشانی' : 'overlap') : ''}</b></span><span>{fa ? 'پوشش' : 'Coverage'}: <b dir="ltr">{n(fit.coverage * 100, 0)}%</b></span></div>
        {fit.status !== 'ok' && <small>{fit.status === 'short' ? (fa ? 'بستن این فاصله با بندها ممکن نیست؛ طول بافت را بیشتر کن.' : 'The ties cannot bridge this gap; make the woven part longer.') : (fa ? 'بافت از دور مچ بلندتر است؛ انتهای اضافه روی هم می‌افتد.' : 'The woven part is longer than the wrist; the end overlaps.')}</small>}
      </div>
      {onApplyWrist && Math.abs(wrist - bracelet.wristCm) > 0.01 && <Btn block kind="primary" onClick={() => onApplyWrist(wrist)}>{fa ? `استفاده از دور مچ ${n(wrist, 1)} سانتی‌متر` : `Use ${n(wrist, 1)} cm wrist`}</Btn>}
      <p className="wrist-note">{fa ? 'این پیش‌نمایش هندسی است. کشش نخ، ضخامت واقعی و شکل مچ شما می‌تواند نتیجه را تغییر دهد. برای دقت بیشتر، نمونه بباف و کالیبره کن.' : 'This is a geometric preview. Thread tension, real thickness and your wrist shape can change the result. Weave a sample and calibrate for accuracy.'}</p>
    </div>
  </div>;
}

function motifThumb(m: Motif): string {
  try {
    const cell = 4;
    const c = document.createElement('canvas');
    c.width = m.w * cell;
    c.height = m.h * cell;
    const ctx = c.getContext('2d')!;
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      ctx.fillStyle = m.palette[m.cells[y * m.w + x]];
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
    return c.toDataURL();
  } catch { return ''; }
}
function motifSignature(m: Motif): string {
  let h = 2166136261;
  const s = `${m.w}x${m.h}|${m.palette.join(',')}|${m.cells.join(',')}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function drawSection(c: HTMLCanvasElement, fit: BraceletFit, baseColor: string, fa: boolean, skin: string) {
  const ctx = c.getContext('2d')!;
  const W = c.width, H = c.height;
  const cs = getComputedStyle(c);
  const token = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const bg = token('--bg2', '#f7f3ea');
  const ink = token('--ink', '#29221b');
  const ink2 = token('--ink2', '#6b5a4c');
  const accent = token('--accent', '#c4623a');
  const line = token('--line', '#ded8cd');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.direction = fa ? 'rtl' : 'ltr';
  const ltr = (s: string) => `\u2066${s}\u2069`; // isolate measurements in RTL canvas text
  const max = Math.max(fit.outer.a, fit.outer.b) * 2;
  const s = Math.min((W - 70) / max, (H - 70) / max);
  const cx = W / 2, cy = H / 2 + 4;
  const path = (sec: BraceletFit['wrist'], scale = 1) => {
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
      const p = superellipsePoint((i / 160) * Math.PI * 2, sec);
      const x = cx + p.x * s * scale, y = cy - p.z * s * scale;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  };
  // Wrist skin.
  path(fit.wrist);
  ctx.fillStyle = skin; ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,40,.45)'; ctx.lineWidth = 1; ctx.stroke();
  // Band arc; the opening is at the bottom of the section (the underside).
  const gapAngle = Math.PI * 2 * (1 - fit.coverage);
  const start = Math.PI * 1.5 + gapAngle / 2;
  const end = start + Math.PI * 2 * fit.coverage;
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const t = start + (i / 120) * (end - start);
    const p = superellipsePoint(t, fit.outer);
    const x = cx + p.x * s, y = cy - p.z * s;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.strokeStyle = baseColor; ctx.lineWidth = Math.max(3, fit.thicknessCm * s); ctx.lineCap = 'round'; ctx.stroke();
  // Inner edge.
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const t = start + (i / 120) * (end - start);
    const p = superellipsePoint(t, fit.inner);
    const x = cx + p.x * s, y = cy - p.z * s;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.strokeStyle = line; ctx.lineWidth = 1.5; ctx.stroke();
  // Gap line and labels.
  const g0 = superellipsePoint(Math.PI * 1.5 + gapAngle / 2, fit.inner);
  const g1 = superellipsePoint(Math.PI * 1.5 - gapAngle / 2, fit.inner);
  ctx.setLineDash([4, 4]); ctx.strokeStyle = accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx + g0.x * s, cy - g0.z * s); ctx.lineTo(cx + g1.x * s, cy - g1.z * s); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = ink; ctx.font = '600 11px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(fa ? `دور مچ ${ltr(`${fit.wrist.circumferenceCm.toFixed(1)} cm`)}` : `wrist ${fit.wrist.circumferenceCm.toFixed(1)} cm`, cx, H - 30);
  ctx.fillText(fa ? `فاصله ${ltr(`${Math.abs(fit.gapCm).toFixed(1)} cm`)}` : `${Math.abs(fit.gapCm).toFixed(1)} cm gap`, cx, H - 14);
  ctx.textAlign = fa ? 'right' : 'left';
  ctx.fillStyle = ink2;
  ctx.fillText(fa ? `بند ${ltr(`${fit.thicknessCm.toFixed(1)} cm`)}` : `band ${fit.thicknessCm.toFixed(1)} cm`, fa ? W - 12 : 12, 18);
}

function PhotoMode({ fa, n, photoUrl, loadPhoto, photoRef, photoPoints, setPhotoPoints, photoScaleCm, setPhotoScaleCm, photoRotation, setPhotoRotation, photoPointerDown, photoPointerMove, photoPointerUp, fit, widthCm, lengthCm }: any) {
  return <div className="wrist-photo">
    <div className="wrist-photo-actions"><label className="btn btn-ghost btn-sm">{fa ? 'انتخاب عکس مچ' : 'Choose wrist photo'}<input type="file" accept="image/*" hidden onChange={(e) => loadPhoto(e.target.files?.[0] ?? null)} /></label><label>{fa ? 'طول مرجع (cm)' : 'Reference length (cm)'}<input type="number" min={1} max={40} step={0.1} value={photoScaleCm} onChange={(e) => setPhotoScaleCm(e.target.value)} /></label><label>{fa ? 'چرخش بند' : 'Band rotation'}<input type="range" min={-45} max={45} value={photoRotation} onChange={(e) => setPhotoRotation(Number(e.target.value))} /></label></div>
    {photoUrl ? <canvas ref={photoRef} width={900} height={620} data-testid="wrist-photo-canvas" style={{ touchAction: 'none' }} onPointerDown={photoPointerDown} onPointerMove={photoPointerMove} onPointerUp={photoPointerUp} onPointerCancel={photoPointerUp} /> : <p className="muted">{fa ? 'عکسی انتخاب نشده است.' : 'No photo selected yet.'}</p>}
    <p className="wrist-note">{fa ? 'دو نقطه روی یک شیء با طول معلوم را بکش و طول واقعی آن را وارد کن. سپس بند را جابه‌جا کن. یک عکس تنها زاویه و فاصله را نمی‌شناسد؛ این حالت تقریبی است و جای پیش‌نمایش هندسی را نمی‌گیرد.' : 'Drag the two points onto a known object and enter its real length, then move the band. A single photo cannot recover perspective or full wrist geometry; this mode is approximate and does not replace the geometric preview.'}</p>
    <small className="muted">{fa ? 'عکس فقط روی همین دستگاه پردازش می‌شود و آپلود نمی‌شود.' : 'The photo is processed on this device only and is not uploaded.'}</small>
  </div>;
}

function drawPhoto(c: HTMLCanvasElement, url: string, fit: BraceletFit, widthCm: number, lengthCm: number, points: [number, number, number, number], refCm: number, rotation: number, offset: { x: number; y: number }, fa: boolean, closure: string) {
  const ctx = c.getContext('2d')!;
  const img = new Image();
  img.onload = () => {
    const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const scale = Math.min(W / img.width, H / img.height);
    const iw = img.width * scale, ih = img.height * scale;
    const ix = (W - iw) / 2, iy = (H - ih) / 2;
    ctx.drawImage(img, ix, iy, iw, ih);
    const p0 = { x: ix + points[0] * iw, y: iy + points[1] * ih };
    const p1 = { x: ix + points[2] * iw, y: iy + points[3] * ih };
    ctx.strokeStyle = '#f0b73e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    for (const p of [p0, p1]) { ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fillStyle = '#f0b73e'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.stroke(); }
    const pxPerCm = Math.hypot(p1.x - p0.x, p1.y - p0.y) / Math.max(0.1, refCm);
    const bw = widthCm * pxPerCm, bl = lengthCm * pxPerCm;
    const cx = W / 2 + offset.x, cy = H / 2 + offset.y;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate((rotation * Math.PI) / 180);
    ctx.fillStyle = 'rgba(28,120,90,.32)'; ctx.strokeStyle = '#146c43'; ctx.lineWidth = 2;
    ctx.fillRect(-bw / 2, -bl / 2, bw, bl); ctx.strokeRect(-bw / 2, -bl / 2, bw, bl);
    ctx.fillStyle = '#fff'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${widthCm.toFixed(1)} × ${lengthCm.toFixed(1)} cm`, 0, -bl / 2 - 7);
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0008'; ctx.lineWidth = 3; ctx.font = '600 12px system-ui'; ctx.textAlign = 'left';
    const label = fa ? `مرجع ${refCm} cm · ${pxPerCm.toFixed(1)} px/cm` : `reference ${refCm} cm · ${pxPerCm.toFixed(1)} px/cm`;
    ctx.strokeText(label, 14, 22); ctx.fillText(label, 14, 22);
  };
  img.src = url;
}
