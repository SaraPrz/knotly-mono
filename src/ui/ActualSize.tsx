import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store';
import { Btn } from './components';
import { buildBracelet } from '../core/bracelet-spec';
import { buildActualSizePDF } from '../core/exports';
import { getKV, setKV } from '../core/storage';
import { downloadBlob } from '../core/render';
import type { BraceletSettings, Calibration, Motif, ThreadSize } from '../core/types';

const KEY = 'screen-px-per-cm';

export function ActualSize({ motif, bracelet, calibration, onClose }: {
  motif: Motif;
  bracelet: BraceletSettings;
  calibration: Record<ThreadSize, Calibration>;
  onClose: () => void;
}) {
  const { lang, n, toast } = useStore();
  const fa = lang === 'fa';
  const built = useMemo(() => buildBracelet(motif, bracelet, calibration), [motif, bracelet, calibration]);
  const [pxPerCm, setPxPerCm] = useState(37.8);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    getKV<number>(KEY).then((v) => { if (typeof v === 'number' && v > 10 && v < 120) setPxPerCm(v); setReady(true); });
  }, []);
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = old; };
  }, []);
  useEffect(() => { if (ready) void setKV(KEY, pxPerCm); }, [pxPerCm, ready]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const W = built.grid.cols, H = built.grid.rows;
    c.width = Math.max(1, Math.round(built.spec.achievableWidthCm * pxPerCm));
    c.height = Math.max(1, Math.round(built.spec.wovenLengthCm * pxPerCm));
    const ctx = c.getContext('2d')!;
    const cw = c.width / W, ch = c.height / H;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      ctx.fillStyle = built.grid.palette[built.grid.cells[y * W + x]];
      ctx.fillRect(x * cw, y * ch, cw + 0.3, ch + 0.3);
    }
    ctx.strokeStyle = 'rgba(60,40,30,.18)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= W; x++) { ctx.beginPath(); ctx.moveTo(x * cw, 0); ctx.lineTo(x * cw, c.height); ctx.stroke(); }
    for (let y = 0; y <= H; y++) { ctx.beginPath(); ctx.moveTo(0, y * ch); ctx.lineTo(c.width, y * ch); ctx.stroke(); }
  }, [built, pxPerCm]);

  const print = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await buildActualSizePDF(built.grid, built.plan, built.spec, lang, {
        title: fa ? 'الگوی اندازه واقعی' : 'Actual-size template',
        printNote: fa ? 'در مقیاس ۱۰۰٪ چاپ کن؛ «Fit to page» را خاموش کن.' : 'Print at 100% scale. Turn off “Fit to page”.',
        verify: fa ? 'خط‌کش ۱۰ سانتی‌متری را با خط‌کش واقعی بررسی کن.' : 'Check the 10 cm ruler against a real ruler.',
        width: fa ? 'عرض' : 'Width',
        length: fa ? 'طول بافته' : 'Woven length',
        motif: fa ? 'نقش' : 'motif',
        page: fa ? 'صفحه' : 'Page',
      });
      downloadBlob(blob, 'knotly-actual-size.pdf');
    } catch {
      toast(fa ? 'ساخت فایل چاپ ناموفق بود.' : 'Could not create the print file.');
    } finally { setBusy(false); }
  };

  const rulerPx = 5 * pxPerCm;
  const widthPx = built.spec.achievableWidthCm * pxPerCm;
  const heightPx = built.spec.wovenLengthCm * pxPerCm;

  return <div className="wrist-overlay" role="dialog" aria-modal="true" aria-label={fa ? 'اندازه واقعی' : 'Actual size'}>
    <div className="wrist-sheet actual-size">
      <header><div><h2>{fa ? 'اندازه واقعی روی صفحه و کاغذ' : 'Actual size on screen and paper'}</h2><small>{fa ? 'پیش از بریدن نخ، اندازه را با خط‌کش بررسی کن.' : 'Check the size with a ruler before cutting threads.'}</small></div><Btn small kind="ghost" onClick={onClose}>{fa ? 'بستن' : 'Close'}</Btn></header>
      <section className="size-calibration">
        <h3>{fa ? '۱. صفحه را کالیبره کن' : '1. Calibrate the screen'}</h3>
        <p>{fa ? 'یک خط‌کش واقعی کنار خط زیر بگذار و اندازه را تا وقتی که خط دقیقاً ۵ سانتی‌متر شود تغییر بده. این مقدار فقط روی همین دستگاه ذخیره می‌شود.' : 'Hold a real ruler next to the line and adjust it until the line is exactly 5 cm. This is stored on this device only.'}</p>
        <div className="screen-ruler" style={{ width: rulerPx }} aria-label={fa ? 'خط ۵ سانتی‌متری' : '5 cm line'}><span>0</span><span>5 cm</span></div>
        <input type="range" min={20} max={70} step={0.1} value={pxPerCm} data-testid="screen-calibration" onChange={(e) => setPxPerCm(Number(e.target.value))} aria-label={fa ? 'کالیبراسیون صفحه' : 'Screen calibration'} />
        <small>{n(pxPerCm, 1)} px/cm · {fa ? 'بزرگ‌نمایی مرورگر باید ۱۰۰٪ باشد.' : 'Browser zoom must stay at 100%.'}</small>
      </section>
      <section className="actual-stage-wrap">
        <h3>{fa ? '۲. اندازه واقعی بافت' : '2. The bracelet at actual size'}</h3>
        <p className="muted small">{fa ? 'این کادر در اندازه فیزیکی واقعی است. اگر از صفحه بیرون می‌زند، اسکرول کن؛ صفحه را زوم نکن.' : 'This box is at physical size. Scroll if it does not fit; do not zoom the page.'}</p>
        <div className="actual-stage" dir="ltr">
          <canvas ref={ref} data-testid="actual-size-canvas" style={{ width: widthPx, height: heightPx }} />
          <div className="actual-dims"><span style={{ height: heightPx }}><b>{n(built.spec.wovenLengthCm, 1)} cm</b></span><span style={{ width: widthPx }}><b>{n(built.spec.achievableWidthCm, 1)} cm</b></span></div>
        </div>
      </section>
      <section className="actual-print">
        <h3>{fa ? '۳. چاپ در اندازه واقعی' : '3. Print at actual size'}</h3>
        <p>{fa ? 'فایل PDF شامل طرح کامل، اندازه‌ها و یک خط‌کش ۱۰ سانتی‌متری برای بررسی چاپ است. در پنجره چاپ «۱۰۰٪» یا «Actual size» را انتخاب کن.' : 'The PDF contains the complete pattern, dimensions and a 10 cm verification ruler. Choose “100%” or “Actual size” in the print dialog.'}</p>
        <Btn kind="primary" data-testid="actual-print" disabled={busy} onClick={print}>{busy ? (fa ? 'در حال ساخت…' : 'Building…') : (fa ? 'دریافت قالب چاپ' : 'Download print template')}</Btn>
        <p className="wrist-note">{fa ? 'اندازه‌ها از همان نقشه گره‌ها می‌آیند. کشش و ضخامت نخ می‌تواند اندازه نهایی را کمی تغییر دهد؛ برای دقت بیشتر نمونه بباف.' : 'Measurements come from the same knot plan. Tension and thread thickness can still change the final size; weave a sample for accuracy.'}</p>
      </section>
    </div>
  </div>;
}
