// Static instructional SVGs. All drawn in a fixed physical frame (dir=ltr) so that
// left/right never flips with the interface language.
import React, { useMemo, useState } from 'react';
import { buildKnotFilm } from '../core/weaving-sim';
import { TechniqueDemo } from './TechniqueDemo';
import { knotPracticePlan } from './simPlans';
import { DIAGRAM, threadPaint } from '../ui/Instructional';
import { useStore } from '../ui/store';
import { IconBtn, Seg } from '../ui/components';

const C = { a: '#e8673c', b: '#2f7fc1', c: '#f6d13a', d: '#3f8f45', base: '#e8d3b0', dark: '#5a3a28', cream: '#f3ead8' };

const Svg = ({ children, h = 220, label }: { children: React.ReactNode; h?: number; label: string }) => (
  <svg viewBox={`0 0 320 ${h}`} className="diagram" role="img" aria-label={label} style={{ direction: 'ltr', background: DIAGRAM.bg, color: DIAGRAM.ink }}>
    <rect x="1" y="1" width="318" height={h - 2} rx="12" fill={DIAGRAM.bg} />
    {children}
  </svg>
);

const Thread = ({ d, c, w = 8, back = false }: { d: string; c: string; w?: number; back?: boolean }) => {
  const p = threadPaint(c);
  return <g opacity={back ? 0.62 : 1}>
    <path d={d} stroke={p.halo} strokeWidth={w + 5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} stroke={back ? p.dark : c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} stroke={p.sheen} strokeWidth={Math.max(1.2, w * 0.22)} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 5" opacity={back ? 0.35 : 0.7} />
  </g>;
};
const Knot = ({ x, y, c, tilt = 0, s = 1 }: { x: number; y: number; c: string; tilt?: number; s?: number }) => {
  const p = threadPaint(c);
  return <g transform={`rotate(${tilt} ${x} ${y})`}>
    <ellipse cx={x} cy={y + 1} rx={10 * s} ry={8.5 * s} fill={p.halo} />
    <ellipse cx={x} cy={y} rx={9 * s} ry={7.5 * s} fill={c} stroke={p.dark} strokeWidth="1.1" />
    <path d={`M${x - 5 * s} ${y - 1.5 * s} Q${x} ${y - 6 * s} ${x + 5 * s} ${y - 1.5 * s}`} fill="none" stroke={p.sheen} strokeWidth={Math.max(1.2, 1.6 * s)} strokeLinecap="round" />
  </g>;
};
const Label = ({ x, y, children, anchor = 'middle', size = 12, muted = false }: { x: number; y: number; children: React.ReactNode; anchor?: 'start' | 'middle' | 'end'; size?: number; muted?: boolean }) => (
  <text x={x} y={y} textAnchor={anchor} fontSize={size} fill={muted ? DIAGRAM.muted : DIAGRAM.ink} fontWeight={700}>{children}</text>
);
const Arrow = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = 8;
  return (
    <g stroke={DIAGRAM.accent} strokeWidth={2.4} fill="none" strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <path d={`M${x2},${y2} L${x2 - h * Math.cos(a - 0.45)},${y2 - h * Math.sin(a - 0.45)} M${x2},${y2} L${x2 - h * Math.cos(a + 0.45)},${y2 - h * Math.sin(a + 0.45)}`} />
    </g>
  );
};

export function KnotDemo({ type }: { type: 'F' | 'B' | 'FB' | 'BF' }) {
  const { t, n, settings, lang } = useStore();
  const [playing, setPlaying] = useState(false);
  const [phase,setPhase]=useState<number|undefined>(0.34);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [active, setActive] = useState(0);
  const [key, setKey] = useState(0);
  const [speed, setSpeed] = useState(settings.animSpeed);
  const hitches: ('f' | 'b')[] = type === 'F' ? ['f', 'f'] : type === 'B' ? ['b', 'b'] : type === 'FB' ? ['f', 'b'] : ['b', 'f'];
  const practice = useMemo(() => knotPracticePlan(type), [type]);
  const film = useMemo(() => buildKnotFilm(practice.plan, practice.ki, lang), [practice, lang]);
  const h = film.hitches[active];
  const startT = active === 0 ? film.hitches[0].start : film.hitches[1].start;
  const endT = active === 0 ? film.hitches[0].end : 1;
  const halfT = phase === undefined ? startT
    : phase >= 0.99 ? Math.max(h.loop.start + 0.01, h.tighten.end - 0.01)
      : phase >= 0.66 ? (h.through.start + h.through.end) / 2
        : (h.loop.start + h.loop.end) / 2;
  return (
    <div className="knot-demo">
      <TechniqueDemo plan={practice.plan} ki={practice.ki} lang={lang} filmT={halfT} toT={endT} playing={playing} speed={speed} restartKey={key} view={view} onViewChange={setView} onDone={() => setPlaying(false)} compact />
      <div className="anim-legend muted small"><span><i />{lang==='fa'?'روی نخ':'in front'}</span><span><i className="lg-back" />{lang==='fa'?'پشت نخ':'behind base'}</span><span>→ {t('pull')}</span></div>
      <div className="mono-motion-steps">
        <Seg value={String(active)} onChange={(v:string)=>{setActive(Number(v));setPhase(0.34);setPlaying(false);}} options={[{v:'0',l:lang==='fa'?'نیم‌گره اول':'First half'},{v:'1',l:lang==='fa'?'نیم‌گره دوم':'Second half'}]}/>
        <div className="mono-phase-buttons">
          {[{v:0.34,l:t('over')},{v:0.71,l:t('throughLoop')},{v:1,l:t('pull')}].map(x=><button key={x.v} className={'chip '+(phase===x.v?'on':'')} aria-pressed={phase===x.v} onClick={()=>{setPlaying(false);setPhase(x.v);}}>{x.l}</button>)}
        </div>
      </div>
      <div className="anim-ctl">
        <Seg value={view} onChange={setView} options={[{ v: 'front', l: t('front') }, { v: 'back', l: t('back_') }]} />
        <IconBtn icon="replay" label={t('replay')} onClick={() => { setPhase(undefined); setKey((k) => k + 1); setPlaying(true); }} />
        <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? t('pause') : t('play')} onClick={() => { if(phase!==undefined){setPhase(undefined);setKey(k=>k+1);setPlaying(true);}else{setPlaying(!playing);} }} />
        <button className="chip" onClick={() => setSpeed(speed >= 2 ? 0.5 : speed + 0.5)}>{n(speed, 1)}×</button>
      </div>
      <div className="muted small center">{t('halfHitchN', { n: active + 1, t: hitches.length })} — {hitches[active] === 'f' ? t('forwardHalf') : t('backwardHalf')}</div>
    </div>
  );
}

export function ThreadTypes() {
  const { t } = useStore();
  return (
    <Svg label={t('d_threads')} h={190}>
      {/* six-strand floss */}
      {[0, 1, 2, 3, 4, 5].map((i) => <line key={i} x1={30 + i * 4} y1={20} x2={30 + i * 4} y2={150} stroke={C.a} strokeWidth={3.2} />)}
      <Label x={40} y={172}>{t('d_floss')}</Label>
      {/* perle cotton (twisted) */}
      <path d="M150 20 q8 10 0 20 t0 20 t0 20 t0 20 t0 20 t0 20" stroke={C.b} strokeWidth={9} fill="none" />
      <path d="M150 20 q8 10 0 20 t0 20 t0 20 t0 20 t0 20 t0 20" stroke="rgba(255,255,255,.4)" strokeWidth={2} fill="none" strokeDasharray="3 6" />
      <Label x={150} y={172}>{t('d_perle')}</Label>
      {/* skein */}
      <ellipse cx={262} cy={85} rx={34} ry={56} fill="none" stroke={C.d} strokeWidth={16} />
      <rect x={232} y={70} width={60} height={30} rx={6} fill="var(--card)" stroke="currentColor" />
      <Label x={262} y={90} size={11}>{t('d_skein')}</Label>
      <Label x={262} y={172}>{t('d_skeinLab')}</Label>
    </Svg>
  );
}

export function Prep() {
  const { t } = useStore();
  const xs = [72, 92, 112, 132, 152, 172, 192, 212];
  const bp = threadPaint(C.base);
  return (
    <Svg label={t('d_prep')} h={240}>
      {/* board / table edge, with one wide tape strip physically covering every base string */}
      <rect x="34" y="62" width="252" height="150" rx="10" fill="#e7d3b6" stroke="#b79c78" />
      <rect x="46" y="40" width="228" height="34" rx="7" fill="rgba(245,220,160,.85)" stroke="#a8874c" />
      <Label x={160} y={62} size={11}>{t('d_tape')}</Label>
      {xs.map((x, i) => <g key={i}>
        <line x1={x} y1="64" x2={x} y2="194" stroke={bp.halo} strokeWidth="9" strokeLinecap="round" />
        <line x1={x} y1="64" x2={x} y2="194" stroke={C.base} strokeWidth="4.5" strokeLinecap="round" />
        <circle cx={x} cy={208} r="8" fill={DIAGRAM.paper} stroke={DIAGRAM.line} />
        <text x={x} y={211.5} textAnchor="middle" fontSize="9" fontWeight="800" fill={DIAGRAM.ink}>{i + 1}</text>
      </g>)}
      <Thread d="M250 188 Q270 160 282 116" c={C.a} w={5} />
      <Arrow x1={286} y1={62} x2={286} y2={140} />
      <Label x={298} y={102} size={10} muted>≈4×</Label>
      <Label x={160} y={232} size={11}>{t('d_prepLab')}</Label>
    </Svg>
  );
}

export function CandyStripe() {
  const { t } = useStore();
  const cols = [C.a, C.c, C.b, C.d];
  const knots: React.ReactNode[] = [];
  // each row: the leftmost string ties forward knots across; stripes go diagonally down-right
  for (let r = 0; r < 8; r++)
    for (let k = 0; k < 3; k++) knots.push(<Knot key={`${r}${k}`} x={110 + k * 34 + (r % 2) * 0} y={40 + r * 20 + k * 10} c={cols[r % 4]} tilt={-25} />);
  return (
    <Svg label={t('d_candy')} h={230}>
      {knots}
      <Arrow x1={70} y1={40} x2={210} y2={80} />
      <Label x={250} y={60} size={11}>{t('d_fRow')}</Label>
      <Label x={160} y={222} size={11}>{t('d_candyLab')}</Label>
    </Svg>
  );
}

export function Chevron() {
  const { t } = useStore();
  const cols = [C.a, C.c, C.b, C.d];
  const out: React.ReactNode[] = [];
  for (let r = 0; r < 6; r++)
    for (let k = 0; k < 3; k++) {
      out.push(<Knot key={`l${r}${k}`} x={90 + k * 24} y={40 + r * 26 + k * 12} c={cols[r % 4]} tilt={-28} />);
      out.push(<Knot key={`r${r}${k}`} x={230 - k * 24} y={40 + r * 26 + k * 12} c={cols[r % 4]} tilt={28} />);
    }
  return (
    <Svg label={t('d_chevron')} h={230}>
      {out}
      <Arrow x1={60} y1={30} x2={150} y2={72} />
      <Arrow x1={260} y1={30} x2={170} y2={72} />
      <Label x={160} y={222} size={11}>{t('d_chevronLab')}</Label>
    </Svg>
  );
}

export function AlphaStructure({ highlightEdges = false }: { highlightEdges?: boolean }) {
  const { t } = useStore();
  const cols = 6;
  const xs = Array.from({ length: cols }, (_, i) => 80 + i * 32);
  const pattern = ['000000', '001100', '011110', '001100'];
  return (
    <Svg label={t('d_alpha')} h={250}>
      {xs.map((x, i) => <line key={i} x1={x} y1={10} x2={x} y2={210} stroke={C.base} strokeWidth={5} />)}
      {xs.map((x, i) => <Label key={'n' + i} x={x} y={232} size={11}>{i + 1}</Label>)}
      {pattern.map((row, r) =>
        row.split('').map((v, c) => {
          const y = 40 + r * 40;
          const edge = c === 0 || c === cols - 1;
          const tilt = edge && highlightEdges ? 0 : r % 2 ? 22 : -22;
          return (
            <g key={`${r}${c}`}>
              <Knot x={xs[c]} y={y} c={v === '1' ? C.a : C.cream} tilt={tilt} />
              {highlightEdges && edge && <rect x={xs[c] - 13} y={y - 12} width={26} height={24} rx={6} fill="none" stroke="currentColor" strokeDasharray="3 3" />}
            </g>
          );
        }),
      )}
      {pattern.map((_, r) => (
        <g key={'a' + r}>
          {r % 2 ? <Arrow x1={272} y1={40 + r * 40} x2={262} y2={40 + r * 40} /> : <Arrow x1={50} y1={40 + r * 40} x2={60} y2={40 + r * 40} />}
          <Label x={r % 2 ? 292 : 30} y={44 + r * 40} size={11}>{r % 2 ? (highlightEdges ? 'FB…B…BF' : 'B') : highlightEdges ? 'BF…F…FB' : 'F'}</Label>
        </g>
      ))}
    </Svg>
  );
}

export function StraightEdge() {
  const { t } = useStore();
  const x = 200;
  return (
    <Svg label={t('d_edge')} h={230}>
      <line x1={x - 50} y1={10} x2={x - 50} y2={200} stroke={C.base} strokeWidth={6} />
      <line x1={x} y1={10} x2={x} y2={200} stroke={C.base} strokeWidth={6} />
      <Thread d={`M40 70 L${x - 60} 70`} c={C.a} />
      <Knot x={x - 50} y={70} c={C.a} tilt={-20} />
      <Knot x={x} y={70} c={C.a} />
      <Knot x={x} y={100} c={C.a} />
      <Thread d={`M${x - 10} 104 C ${x - 25} 112, ${x - 40} 110, ${x - 50} 104`} c={C.a} w={6} />
      <Knot x={x - 50} y={100} c={C.a} tilt={20} />
      <Thread d={`M${x - 60} 100 L40 100`} c={C.a} />
      <Label x={x + 50} y={74} anchor="start">FB (1)</Label>
      <Label x={x + 50} y={104} anchor="start">FB (2)</Label>
      <Arrow x1={x + 44} y1={70} x2={x + 14} y2={70} />
      <Arrow x1={x + 44} y1={100} x2={x + 14} y2={100} />
      <Label x={160} y={150} size={11}>{t('d_edgeLab1')}</Label>
      <Label x={160} y={170} size={11}>{t('d_edgeLab2')}</Label>
      <Label x={160} y={218} size={11}>{t('d_edgeLab3')}</Label>
    </Svg>
  );
}

export function NewThread() {
  const { t } = useStore();
  return (
    <Svg label={t('d_new')} h={220}>
      {[110, 150, 190].map((x) => <line key={x} x1={x} y1={10} x2={x} y2={200} stroke={C.base} strokeWidth={6} />)}
      <Knot x={110} y={50} c={C.cream} /><Knot x={150} y={50} c={C.cream} /><Knot x={190} y={50} c={C.cream} />
      <Thread d="M130 40 L130 150" c={C.b} w={5} back />
      <Label x={86} y={148} size={11} anchor="end">{t('d_tail')}</Label>
      <Knot x={150} y={90} c={C.b} />
      <Thread d="M160 92 Q 240 80 280 40" c={C.b} w={5} />
      <Label x={250} y={110} size={11}>{t('d_newLab')}</Label>
      <Arrow x1={240} y1={120} x2={170} y2={96} />
    </Svg>
  );
}

export function Switching() {
  const { t } = useStore();
  return (
    <Svg label={t('d_switch')} h={220}>
      {[80, 120, 160, 200, 240].map((x) => <line key={x} x1={x} y1={10} x2={x} y2={200} stroke={C.base} strokeWidth={6} />)}
      <Knot x={80} y={70} c={C.cream} tilt={-20} /><Knot x={120} y={70} c={C.cream} tilt={-20} />
      <Knot x={160} y={70} c={C.a} tilt={-20} />
      <Thread d="M132 70 C 140 110, 152 120, 160 150" c={C.cream} w={4} back />
      <Thread d="M140 120 C 145 95, 150 80, 152 72" c={C.a} w={5} />
      <Label x={160} y={176} size={11}>{t('d_switchLab1')}</Label>
      <Label x={160} y={194} size={11}>{t('d_switchLab2')}</Label>
    </Svg>
  );
}

export function Carrying() {
  const { t } = useStore();
  return (
    <Svg label={t('d_carry')} h={230}>
      <Label x={80} y={20}>{t('carryInside')}</Label>
      {/* cross-section: base + carried enclosed */}
      <ellipse cx={80} cy={90} rx={46} ry={34} fill="none" stroke={C.a} strokeWidth={12} />
      <circle cx={70} cy={90} r={10} fill={C.base} stroke="#0003" />
      <circle cx={92} cy={86} r={6} fill={C.b} stroke="#0003" />
      <circle cx={88} cy={102} r={6} fill={C.c} stroke="#0003" />
      <Label x={80} y={150} size={11}>{t('d_carryIn1')}</Label>
      <Label x={80} y={166} size={11}>{t('d_carryIn2')}</Label>
      <Label x={240} y={20}>{t('carryFloat')}</Label>
      {[200, 225, 250, 275].map((x) => <line key={x} x1={x} y1={40} x2={x} y2={180} stroke={C.base} strokeWidth={5} />)}
      {[60, 90, 120, 150].map((y) => [200, 225, 250, 275].map((x) => <rect key={`${x}${y}`} x={x - 10} y={y - 6} width={20} height={12} rx={5} fill={C.cream} stroke="#0003" />))}
      <Thread d="M198 66 L278 128" c={C.b} w={5} />
      <Label x={240} y={200} size={11}>{t('d_carryFl1')}</Label>
      <Label x={240} y={216} size={11}>{t('d_carryFl2')}</Label>
    </Svg>
  );
}

export function TensionDia() {
  const { t } = useStore();
  const col = (x: number, gap: number, squeeze: number, lab: string) => (
    <g>
      <line x1={x} y1={20} x2={x} y2={170} stroke={C.base} strokeWidth={5} />
      {[0, 1, 2, 3, 4].map((i) => <ellipse key={i} cx={x} cy={40 + i * (22 + gap)} rx={14 * squeeze} ry={9} fill={C.a} stroke="#0004" />)}
      <Label x={x} y={200} size={11}>{lab}</Label>
    </g>
  );
  return (
    <Svg label={t('d_tension')} h={220}>
      {col(60, 10, 1.05, t('d_loose'))}
      {col(160, 0, 1, t('d_good'))}
      {col(260, -6, 0.7, t('d_tight'))}
    </Svg>
  );
}

export function Closures() {
  const { t } = useStore();
  const braid = (x: number, y: number, n: number, c: string, rot = 0) => (
    <g transform={`rotate(${rot} ${x} ${y})`}>
      {Array.from({ length: n }, (_, i) => <ellipse key={i} cx={x + (i % 2 ? 4 : -4)} cy={y + i * 9} rx={6} ry={7} fill={c} stroke="#0003" transform={`rotate(${i % 2 ? 30 : -30} ${x + (i % 2 ? 4 : -4)} ${y + i * 9})`} />)}
    </g>
  );
  return (
    <Svg label={t('d_closures')} h={230}>
      {/* braids & tie */}
      <rect x={20} y={20} width={60} height={22} rx={6} fill={C.a} />
      {braid(36, 48, 10, C.base)}{braid(64, 48, 10, C.base)}
      <Label x={50} y={215} size={11}>{t('closureBraids')}</Label>
      {/* loop */}
      <ellipse cx={160} cy={40} rx={18} ry={22} fill="none" stroke={C.base} strokeWidth={8} />
      <rect x={130} y={62} width={60} height={22} rx={6} fill={C.a} />
      {braid(160, 90, 10, C.base)}
      <Label x={160} y={215} size={11}>{t('closureLoop')}</Label>
      {/* sliding knot */}
      <path d="M230 60 C 250 120, 290 120, 300 60" stroke={C.base} strokeWidth={6} fill="none" />
      <path d="M240 60 C 260 130, 280 130, 290 60" stroke={C.base} strokeWidth={6} fill="none" opacity={0.7} />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={248} y={112 + i * 9} width={34} height={7} rx={3} fill={C.dark} />)}
      <Label x={265} y={215} size={11}>{t('closureSliding')}</Label>
    </Svg>
  );
}

export function Mistakes() {
  const { t } = useStore();
  return (
    <Svg label={t('d_mistakes')} h={210}>
      <line x1={160} y1={10} x2={160} y2={190} stroke={C.base} strokeWidth={8} />
      <ellipse cx={160} cy={80} rx={20} ry={14} fill={C.a} stroke="#0004" />
      <line x1={110} y1={150} x2={152} y2={86} stroke="#888" strokeWidth={3} />
      <circle cx={110} cy={150} r={4} fill="#888" />
      <Arrow x1={130} y1={70} x2={100} y2={40} />
      <Label x={160} y={200} size={11}>{t('d_undoLab')}</Label>
    </Svg>
  );
}

export const DIAGRAMS: Record<string, React.FC<any>> = {
  threads: ThreadTypes,
  prep: Prep,
  candy: CandyStripe,
  chevron: Chevron,
  alpha: () => <AlphaStructure />,
  flat: () => <AlphaStructure highlightEdges />,
  edge: StraightEdge,
  newthread: NewThread,
  switch: Switching,
  carry: Carrying,
  tension: TensionDia,
  closures: Closures,
  mistakes: Mistakes,
  F: () => <KnotDemo type="F" />,
  B: () => <KnotDemo type="B" />,
  FB: () => <KnotDemo type="FB" />,
  BF: () => <KnotDemo type="BF" />,
};
