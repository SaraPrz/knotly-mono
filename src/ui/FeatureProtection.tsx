import React, { useEffect, useMemo, useRef } from 'react';
import { drawFramed, type ConvertParams } from '../core/imageproc';
import { hexDist, rgbToHex } from '../core/color';
import type { ProtectedPoint } from '../core/narrow-strategies';
import type { Orientation } from '../core/types';
import { dimsForStrings } from '../core/detail-check';

export interface DetectedFeature {
  kind: 'hole' | 'mark';
  nx: number;
  ny: number;
  color: string;
}

/** Optional feature protection: the user taps the source to lock a detail
 * (an eye, opening or symbol) that matters to them. Points are stored in
 * normalized framed-source coordinates so they survive width changes. */
export function FeatureProtection({ src, params, orientation, cellAspect, points, detected, onChange, fa }: {
  src: HTMLCanvasElement;
  params: ConvertParams;
  orientation: Orientation;
  cellAspect: number;
  points: ProtectedPoint[];
  detected: DetectedFeature[];
  onChange: (points: ProtectedPoint[]) => void;
  fa: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = 360;
  const strings = orientation === 'horizontal' ? params.h : params.w;
  const dims = useMemo(() => dimsForStrings(src, params, orientation, Math.max(4, Math.min(40, strings)), cellAspect), [src, params, orientation, cellAspect, strings]);
  const H = Math.max(180, Math.min(360, Math.round((W * dims.h) / dims.w)));
  const board = useMemo(() => drawFramed(src, params.frame, W, H, cellAspect), [src, params.frame, H, cellAspect]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, W, H);
    // Checkerboard behind transparent art.
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(board, 0, 0);
    for (const p of points) {
      const x = p.nx * W, y = p.ny * H;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1b4a3a';
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.stroke();
      if (p.kind === 'mark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#0008';
        ctx.stroke();
      } else {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#1b4a3a';
        ctx.stroke();
      }
    }
  }, [board, points, H]);

  const click = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / rect.height));
    const hit = points.findIndex((p) => Math.hypot((p.nx - nx) * W, (p.ny - ny) * H) < 13);
    if (hit >= 0) {
      onChange(points.filter((_, i) => i !== hit));
      return;
    }
    const ctx = board.getContext('2d', { willReadFrequently: true })!;
    const px = Math.max(0, Math.min(W - 1, Math.round(nx * W)));
    const py = Math.max(0, Math.min(H - 1, Math.round(ny * H)));
    const d = ctx.getImageData(px, py, 1, 1).data;
    const border = ctx.getImageData(2, 2, 1, 1).data;
    const color = rgbToHex([d[0], d[1], d[2]]);
    const bgColor = params.explicitBackground || params.bgMode === 'auto' ? params.bgColor : rgbToHex([border[0], border[1], border[2]]);
    const hole = d[3] < 128 || hexDist(color, bgColor) < 0.1;
    onChange([...points, {
      id: `mark-${Date.now().toString(36)}-${points.length}`,
      kind: hole ? 'hole' : 'mark',
      nx, ny, color: hole ? bgColor : color,
    }]);
  };

  const toggleDetected = (f: DetectedFeature, i: number) => {
    const existing = points.findIndex((p) => p.kind === f.kind && Math.hypot(p.nx - f.nx, p.ny - f.ny) < 0.025);
    if (existing >= 0) {
      onChange(points.filter((_, k) => k !== existing));
    } else {
      onChange([...points, {
        id: `detected-${f.kind}-${i}`,
        kind: f.kind,
        nx: f.nx,
        ny: f.ny,
        color: f.color,
        label: f.kind === 'hole' ? (fa ? 'حفره' : 'Opening') : (fa ? 'علامت رنگی' : 'Colour mark'),
      }]);
    }
  };

  return <div className="feature-protect-wrap">
    <canvas
      ref={ref}
      width={W}
      height={H}
      className="feature-protect-canvas"
      data-testid="protect-canvas"
      onPointerDown={click}
      role="img"
      aria-label={fa ? 'تصویر برای علامت‌گذاری جزئیات مهم' : 'Source image to mark important details'}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    />
    <p className="muted small">{fa ? 'روی تصویر بزن تا جزئیات مهم (مثل چشم یا نشانه) یک گره را برای خودشان رزرو کنند. برای حذف، دوباره روی همان نقطه بزن.' : 'Tap the picture to reserve a knot for an important detail (for example an eye or symbol). Tap a marker again to remove it.'}</p>
    {detected.length > 0 && <div className="protect-detected" role="group" aria-label={fa ? 'جزئیات تشخیص‌داده‌شده' : 'Detected details'}>
      {detected.map((f, i) => {
        const selected = points.some((p) => p.kind === f.kind && Math.hypot(p.nx - f.nx, p.ny - f.ny) < 0.025);
        return <button key={f.kind + i} type="button" className={selected ? 'on' : ''} aria-pressed={selected} data-testid={'protect-detected-' + i} onClick={() => toggleDetected(f, i)}>
          <i style={{ background: f.kind === 'hole' ? 'transparent' : f.color }} className={f.kind} />
          {fa ? (f.kind === 'hole' ? `حفره ${i + 1}` : `علامت ${i + 1}`) : (f.kind === 'hole' ? `Opening ${i + 1}` : `Mark ${i + 1}`)}
          <small>{Math.round(f.nx * 100)}٪ / {Math.round(f.ny * 100)}٪</small>
        </button>;
      })}
    </div>}
    <div className="protect-points" data-testid="protect-points">
      {points.map((p, i) => <button key={p.id} type="button" onClick={() => onChange(points.filter((_, k) => k !== i))} title={fa ? 'حذف محافظت' : 'Remove protection'}>
        <span className={p.kind} style={p.kind === 'mark' ? { background: p.color } : undefined} />
        {p.label ?? (p.kind === 'hole' ? (fa ? 'حفره محافظت‌شده' : 'Protected opening') : (fa ? 'علامت محافظت‌شده' : 'Protected mark'))}
        <b>×</b>
      </button>)}
    </div>
  </div>;
}
