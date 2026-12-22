import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';
import { useStore, go } from './store';
import type { Plan, WeaveGrid, Closure } from '../core/types';
import { renderBracelet, canvasToBlob, downloadBlob } from '../core/render';

export function Btn(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string; kind?: 'primary' | 'ghost' | 'soft' | 'danger'; small?: boolean; block?: boolean }) {
  const { icon, kind = 'soft', small, block, className = '', children, ...rest } = props;
  return (
    <button {...rest} className={`btn btn-${kind} ${small ? 'btn-sm' : ''} ${block ? 'btn-block' : ''} ${className}`}>
      {icon && <Icon name={icon} size={small ? 18 : 20} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function IconBtn({ icon, label, onClick, active, disabled, fill }: { icon: string; label: string; onClick?: () => void; active?: boolean; disabled?: boolean; fill?: boolean }) {
  return (
    <button className={`iconbtn ${active ? 'active' : ''}`} onClick={onClick} aria-label={label} title={label} disabled={disabled} aria-pressed={active}>
      <Icon name={icon} fill={fill} />
    </button>
  );
}

export function Header({ title, back, right, sub }: { title: string; back?: string | (() => void); right?: React.ReactNode; sub?: string }) {
  const { t } = useStore();
  return (
    <header className="topbar">
      {back !== undefined && (
        <button className="iconbtn flipx" aria-label={t('back')} onClick={() => (typeof back === 'string' ? go(back) : back())}>
          <Icon name="back" />
        </button>
      )}
      <div className="topbar-title">
        <h1>{title}</h1>
        {sub && <div className="muted small">{sub}</div>}
      </div>
      <div className="topbar-right">{right}</div>
    </header>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: NoInfer<T>; l: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={o.v === value} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; fmt?: (v: number) => string }) {
  const { n } = useStore();
  return (
    <label className="slider">
      <span className="slider-head">
        <span>{label}</span>
        <b>{fmt ? fmt(value) : n(value, step < 1 ? 1 : 0)}{unit ? ' ' + unit : ''}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} dir="ltr" />
    </label>
  );
}

export function Stepper({ label, value, min, max, step = 1, onChange, unit }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  const { n } = useStore();
  const set = (v: number) => {
    const next = Math.min(max, Math.max(min, Math.round(v / step) * step));
    onChange(Number(next.toFixed(6)));
  };
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-ctl" dir="ltr">
        <button aria-label="−" onClick={() => set(value - step)} disabled={value <= min}><Icon name="minus" size={18} /></button>
        <b>{n(value, step < 1 ? 1 : 0)}{unit ? <small> {unit}</small> : null}</b>
        <button aria-label="+" onClick={() => set(value + step)} disabled={value >= max}><Icon name="plus" size={18} /></button>
      </div>
    </div>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="toggle">
      <span>
        {label}
        {hint && <small className="muted d-block">{hint}</small>}
      </span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="close"><Icon name="close" /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Swatch({ hex, size = 22, label, ring }: { hex: string; size?: number; label?: string; ring?: boolean }) {
  return <span className={`swatch ${ring ? 'ring' : ''}`} style={{ background: hex, width: size, height: size }} title={label} aria-label={label} />;
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="stat">
      <span className="muted small">{label}</span>
      <b>{value}</b>
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}

export function Badge({ level }: { level: 'beginner' | 'intermediate' | 'advanced' }) {
  const { t } = useStore();
  return <span className={`badge badge-${level}`}>{t(level)}</span>;
}

/** Canvas host that scales an offscreen canvas to fit. */
export function CanvasView({ canvas, alt, className = '' }: { canvas: HTMLCanvasElement | null; alt: string; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!canvas) return;
    setUrl(canvas.toDataURL('image/png'));
  }, [canvas]);
  return url ? <img src={url} alt={alt} className={className} draggable={false} /> : <div className={className} />;
}

export function BraceletPreview({ grid, plan, aspect, closure, baseColor, name, progress, compact }: { grid: WeaveGrid; plan: Plan; aspect: number; closure: Closure; baseColor: string; name: string; progress?: number; compact?: boolean }) {
  const { t } = useStore();
  const [view, setView] = useState<'front' | 'back'>('front');
  const [shape, setShape] = useState<'flat' | 'wrist'>('flat');
  const [ends, setEnds] = useState(true);
  const canvas = useMemo(() => {
    const px = Math.max(6, Math.min(18, Math.floor(1400 / Math.max(1, grid.rows * aspect + 30))));
    return renderBracelet(grid, plan, { px, aspect, view, shape, closure, ends: shape === 'flat' && ends, baseColor, progress });
  }, [grid, plan, aspect, view, shape, closure, baseColor, progress, ends]);
  const exportPng = async () => {
    const c = renderBracelet(grid, plan, { px: 18, aspect, view, shape, closure, ends: shape === 'flat' && ends, baseColor, background: '#f6efe4', progress });
    downloadBlob(await canvasToBlob(c), `${name.replace(/[^\w؀-ۿ -]+/g, '') || 'bracelet'}-${view}-${shape}.png`);
  };
  return (
    <div className="preview">
      <div className={`preview-stage ${shape}`}>
        <CanvasView canvas={canvas} alt={t('previewAlt')} />
      </div>
      {!compact && (
        <div className="preview-ctl">
          <Seg value={view} onChange={setView} options={[{ v: 'front', l: t('front') }, { v: 'back', l: t('back_') }]} label={t('view')} />
          <Seg value={shape} onChange={setShape} options={[{ v: 'flat', l: t('flat') }, { v: 'wrist', l: t('wrist_') }]} label={t('shape')} />
          {shape === 'flat' && <IconBtn icon="spool" label={t('showEnds')} active={ends} onClick={() => setEnds(!ends)} />}
          <IconBtn icon="download" label={t('exportImage')} onClick={exportPng} />
        </div>
      )}
      {!compact && <p className="muted small">{t('previewNote')}</p>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={34} /></div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function useLongPress(cb: () => void, ms = 500) {
  const tm = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return {
    onPointerDown: () => { tm.current = setTimeout(cb, ms); },
    onPointerUp: () => clearTimeout(tm.current),
    onPointerLeave: () => clearTimeout(tm.current),
  };
}

export function ColorDot({ hex, letter }: { hex: string; letter: string }) {
  return (
    <span className="cdot" style={{ background: hex }}>
      <b style={{ color: contrastInk(hex) }}>{letter}</b>
    </span>
  );
}
import { inkOn as contrastInk } from '../core/color';
