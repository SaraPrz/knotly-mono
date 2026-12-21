import React, { useEffect, useMemo, useState } from 'react';
import { Header, Btn, Seg } from '../ui/components';
import { KnotAnim } from '../ui/KnotAnim';
import { KnotDemo } from './diagrams';
import { SwitchDiagram } from '../ui/SwitchDiagram';
import { useStore, go, newProject } from '../ui/store';
import { getKV, setKV } from '../core/storage';
import { fromAscii } from '../core/gridops';
import { buildBracelet } from '../core/bracelet-spec';
import { DEFAULT_CALIBRATION } from '../core/compose';
import { colorSwitchInfo } from '../core/instructions';
import type { BraceletSettings, Motif } from '../core/types';

const KEY = 'alpha-course-v1';
const MODULES = 7;

interface CourseProgress {
  module: number;
  step: number;
  completed: number[];
  checks: Record<string, boolean>;
  design: 'heart' | 'stripe';
  projectId?: string;
}

const fresh = (): CourseProgress => ({ module: 0, step: 0, completed: [], checks: {}, design: 'heart' });

const DESIGNS: Record<'heart' | 'stripe', { en: string; fa: string; noteEn: string; noteFa: string; motif: Motif }> = {
  heart: {
    en: 'Tiny heart · 8 base strings',
    fa: 'قلب کوچک · ۸ نخ پایه',
    noteEn: 'A small two-colour heart. Enough rows to learn turns and a motif without a huge commitment.',
    noteFa: 'یک قلب کوچک دو رنگ. ردیف‌های کافی برای یادگیری برگشت و نقش، بدون کار خیلی طولانی.',
    motif: fromAscii([
      '........',
      '..1..1..',
      '.111111.',
      '.111111.',
      '..1111..',
      '...11...',
      '........',
      '........',
    ], { '1': 1 }, ['#f3ead8', '#d7262e'], 0),
  },
  stripe: {
    en: 'Beginner stripes · 6 base strings',
    fa: 'راه‌راه مبتدی · ۶ نخ پایه',
    noteEn: 'Six base strings and two colours in whole rows. The simplest complete bracelet in the course.',
    noteFa: 'شش نخ پایه و دو رنگ در ردیف‌های کامل. ساده‌ترین دستبند کامل دوره.',
    motif: fromAscii([
      '......',
      '111111',
      '222222',
      '111111',
      '222222',
      '......',
      '......',
      '......',
    ], { '1': 1, '2': 2 }, ['#f3ead8', '#2f7fc1', '#e8673c'], 0),
  },
};

const courseSettings = (): Partial<BraceletSettings> => ({
  orientation: 'horizontal',
  wristCm: 16,
  lengthMode: 'manual',
  wovenLengthCm: 4.8,
  layout: 'single',
  closure: 'braids',
  straightEdges: true,
  carry: 'inside',
  colorSwitch: 'regular',
  introduceWhenNeeded: true,
  baseColor: 0,
});

const L = {
  courseTitle: { en: 'Alpha beginner course', fa: 'دوره مقدماتی آلفا' },
  overview: { en: 'Seven modules · hands-on project', fa: 'هفت ماژول · پروژه عملی' },
};

function PatternGrid({ motif, cell = 18 }: { motif: Motif; cell?: number }) {
  return <svg className="course-pattern" viewBox={`0 0 ${motif.w * cell} ${motif.h * cell}`} role="img" aria-label="Course bracelet pattern" style={{ direction: 'ltr', maxWidth: motif.w * cell, width: '100%' }}>
    {motif.cells.map((v, i) => <rect key={i} x={(i % motif.w) * cell} y={Math.floor(i / motif.w) * cell} width={cell} height={cell} fill={motif.palette[v]} stroke="rgba(0,0,0,.08)" />)}
  </svg>;
}

function AlphaVsNormalDiagram({ fa, mode }: { fa: boolean; mode: 'normal' | 'alpha' }) {
  return <svg viewBox="0 0 340 190" role="img" aria-label={fa ? 'مقایسه بافت معمولی و آلفا' : 'Normal versus Alpha strand behaviour'} style={{ direction: 'ltr', width: '100%' }} className="course-diagram">
    <rect x="12" y="10" width="316" height="24" rx="6" fill="var(--bg2)" stroke="var(--line)" />
    <text x="170" y="27" textAnchor="middle" fontSize="12" fill="currentColor">{fa ? 'بالای کار، ثابت روی میز' : 'Top edge, taped to the table'}</text>
    {Array.from({ length: 6 }, (_, i) => {
      const x = 42 + i * 50;
      const col = ['#e8673c', '#2f7fc1', '#f6d13a', '#3f805d', '#d7262e', '#7a5ea8'][i];
      if (mode === 'alpha') return <g key={i}>
        <line x1={x} y1="34" x2={x} y2="162" stroke={col} strokeWidth="7" strokeLinecap="round" />
        {[0, 1, 2, 3].map((r) => <rect key={r} x={x - 13} y={62 + r * 24} width="26" height="22" rx="7" fill={['#f3ead8', '#2f7fc1', '#e8673c', '#3f805d'][(i + r) % 4]} stroke="rgba(0,0,0,.25)" />)}
        <text x={x} y="182" textAnchor="middle" fontSize="11" fill="currentColor">{fa ? 'پایه' : 'base'} {i + 1}</text>
      </g>;
      return <g key={i}>
        <path d={`M${x} 34 C${x + 42} 66 ${x + 42} 128 ${x - 38 + 12} 162`} stroke={col} strokeWidth="6" fill="none" strokeLinecap="round" />
        <circle cx={x} cy="34" r="5" fill={col} />
      </g>;
    })}
    {mode === 'alpha' && <g>
      <path d="M30 52 C70 44 110 44 150 44" stroke="#e8673c" strokeWidth="5" fill="none" strokeDasharray="6 4" />
      <path d="M326 162 C270 168 210 168 150 168" stroke="#2f7fc1" strokeWidth="5" fill="none" strokeDasharray="6 4" />
      <text x="170" y="52" textAnchor="middle" fontSize="11" fill="currentColor">{fa ? 'نخ‌های گره‌زن هر ردیف از عرض رد می‌شوند' : 'working threads travel across each row'}</text>
      <text x="170" y="184" textAnchor="middle" fontSize="11" fill="currentColor">{fa ? 'پایه‌ها ثابت می‌مانند و نمی‌چرخند' : 'base strings stay fixed in place'}</text>
    </g>}
    {mode === 'normal' && <text x="170" y="184" textAnchor="middle" fontSize="11" fill="currentColor">{fa ? 'نخ‌ها جای هم را می‌گیرند و مورب می‌چرخند' : 'strands swap places and travel diagonally'}</text>}
  </svg>;
}

function RowSetupDiagram({ cols, active, fa }: { cols: number; active: number; fa: boolean }) {
  return <svg viewBox="0 0 340 175" role="img" aria-label={fa ? 'چیدمان ردیف اول' : 'First-row physical arrangement'} style={{ direction: 'ltr', width: '100%' }} className="course-diagram">
    <rect x="14" y="8" width="312" height="26" rx="6" fill="#d9c4a0" opacity=".75" />
    <text x="170" y="25" textAnchor="middle" fontSize="11" fill="#4e3a29">{fa ? 'چسب روی میز' : 'tape on table'}</text>
    {Array.from({ length: cols }, (_, i) => {
      const x = 36 + (i * 268) / Math.max(1, cols - 1);
      const on = i === active || active < 0;
      return <g key={i}>
        <line x1={x} y1="34" x2={x} y2="146" stroke="#d8b28f" strokeWidth={on ? 8 : 6} strokeLinecap="round" />
        <circle cx={x} cy="155" r="10" fill={on ? 'var(--accent)' : 'var(--card)'} stroke="var(--line)" />
        <text x={x} y="159" textAnchor="middle" fontSize="11" fontWeight="700" fill={on ? '#fff' : 'currentColor'}>{i + 1}</text>
        {i === active && <path d={`M${x} 58 v48`} stroke="var(--accent)" strokeWidth="3" markerEnd="url(#row-arrow)" />}
      </g>;
    })}
    <defs><marker id="row-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="var(--accent)" /></marker></defs>
    <path d="M30 92 H310" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 5" opacity=".45" />
    <text x="28" y="120" fontSize="10" fill="currentColor">{fa ? 'پایه ۱' : 'base 1'}</text>
    <text x="312" y="120" fontSize="10" textAnchor="end" fill="currentColor">{fa ? `پایه ${cols}` : `base ${cols}`}</text>
  </svg>;
}

function DirectionDiagram({ fa, dir }: { fa: boolean; dir: 'ltr' | 'rtl' }) {
  return <svg viewBox="0 0 340 105" role="img" aria-label={fa ? 'جهت ردیف' : 'Row direction'} style={{ direction: 'ltr', width: '100%' }} className="course-diagram">
    {[0, 1].map((row) => {
      const y = 26 + row * 40;
      const right = row === 0 ? dir === 'ltr' : dir === 'rtl';
      return <g key={row}>
        <text x="15" y={y + 4} fontSize="11" fill="currentColor">{fa ? `ردیف ${row + 1}` : `row ${row + 1}`}</text>
        <line x1="66" y1={y} x2="316" y2={y} stroke="var(--line)" strokeWidth="3" />
        {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={76 + i * 44} cy={y} r="5" fill="var(--card)" stroke="var(--line)" />)}
        <path d={right ? `M76 ${y - 12} H292` : `M292 ${y - 12} H76`} stroke="var(--accent)" strokeWidth="3" markerEnd="url(#dir-arrow)" />
        <text x="308" y={y + 4} textAnchor="end" fontSize="10" fill="currentColor">{row === 0 ? (right ? 'L → R · F F' : 'R → L · B B') : (right ? 'L → R · F F' : 'R → L · B B')}</text>
      </g>;
    })}
    <defs><marker id="dir-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="var(--accent)" /></marker></defs>
  </svg>;
}

const switchMotif = () => fromAscii(
  ['111111', '111111', '222222', '222222', '112211', '112211', '111111', '111111'],
  { '1': 1, '2': 2 }, ['#f3ead8', '#e8673c', '#2f7fc1'], 0,
);

const switchSettings = (flat: boolean): Partial<BraceletSettings> => ({
  orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2.2, layout: 'single', straightEdges: true,
  carry: flat ? 'float' : 'inside', colorSwitch: flat ? 'flat' : 'regular', introduceWhenNeeded: true, baseColor: 0,
});

export function AlphaCourse({ initialModule }: { initialModule?: number } = {}) {
  const { lang, t, n, settings, saveProject, projects } = useStore();
  const fa = lang === 'fa';
  const [ready, setReady] = useState(false);
  const [p, setP] = useState<CourseProgress>(fresh());
  const [creating, setCreating] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [replay, setReplay] = useState(0);
  const [colorTab, setColorTab] = useState<'intro' | 'reuse' | 'edge' | 'interior'>('edge');
  const [technique, setTechnique] = useState<'standard' | 'flat'>('standard');
  const [slow, setSlow] = useState(0.6);
  const [rowStep, setRowStep] = useState(0);
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');

  useEffect(() => {
    let alive = true;
    getKV<CourseProgress>(KEY).then((saved) => {
      if (!alive) return;
      const merged = { ...fresh(), ...(saved ?? {}) };
      merged.module = Math.max(0, Math.min(MODULES - 1, merged.module ?? 0));
      merged.step = Math.max(0, Math.min(4, merged.step ?? 0));
      if (!Array.isArray(merged.completed)) merged.completed = [];
      if (!merged.checks || typeof merged.checks !== 'object') merged.checks = {};
      if (merged.design !== 'stripe') merged.design = 'heart';
      if (Number.isFinite(initialModule)) {
        merged.module = Math.max(0, Math.min(MODULES - 1, (initialModule as number) - 1));
        merged.step = 0;
      }
      setP(merged);
      setReady(true);
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!ready || !Number.isFinite(initialModule)) return;
    const target = Math.max(0, Math.min(MODULES - 1, (initialModule as number) - 1));
    setP((prev) => prev.module === target ? prev : { ...prev, module: target, step: 0 });
  }, [initialModule, ready]);

  const persist = async (next: CourseProgress) => {
    setP(next);
    await setKV(KEY, next);
    try {
      const old = await getKV<Record<string, number>>('learning-progress') ?? {};
      await setKV('learning-progress', { ...old, 'alpha-course': next.completed.length });
    } catch { /* course progress itself is still saved */ }
  };
  const update = (patch: Partial<CourseProgress>) => void persist({ ...p, ...patch });
  const check = (key: string, value: boolean) => update({ checks: { ...p.checks, [key]: value } });
  const goModule = (m: number) => { setRowStep(0); setReplay((r) => r + 1); setPlaying(false); void persist({ ...p, module: Math.max(0, Math.min(MODULES - 1, m)), step: 0 }); };
  const next = () => {
    setReplay((r) => r + 1);
    setPlaying(false);
    const maxStep = STEP_COUNT[p.module] - 1;
    if (p.step < maxStep) { void persist({ ...p, step: p.step + 1 }); return; }
    const completed = p.completed.includes(p.module) ? p.completed : [...p.completed, p.module];
    const nextModule = Math.min(MODULES - 1, p.module + 1);
    void persist({ ...p, completed, module: nextModule, step: 0 });
  };
  const back = () => {
    setPlaying(false);
    if (p.step > 0) { void persist({ ...p, step: p.step - 1 }); return; }
    if (p.module > 0) { void persist({ ...p, module: p.module - 1, step: STEP_COUNT[p.module - 1] - 1 }); }
  };

  const design = DESIGNS[p.design];
  const braceletSettings = courseSettings();
  const built = useMemo(() => buildBracelet(design.motif, { ...defaultForCourse(), ...braceletSettings }, DEFAULT_CALIBRATION), [design.motif]);
  const row1 = useMemo(() => built.plan.knots.filter((k) => k.row === 1), [built]);
  const courseProject = p.projectId ? projects.find((x) => x.id === p.projectId) : null;
  const courseProgress = courseProject?.progress.knot ?? 0;
  const courseTotal = built.plan.knots.length;

  const switchPlan = useMemo(() => {
    const motif = switchMotif();
    const b = buildBracelet(motif, { ...defaultForCourse(), ...switchSettings(technique === 'flat') }, DEFAULT_CALIBRATION);
    return b.plan;
  }, [technique]);
  const switchDemos = useMemo(() => {
    const map: Record<string, { knot: any; info: any } | null> = { intro: null, reuse: null, edge: null, interior: null };
    for (const knot of switchPlan.knots) {
      const info = colorSwitchInfo(switchPlan, knot, lang);
      if (!info) continue;
      if (!map.intro && info.firstUse) map.intro = { knot, info };
      if (!map.reuse && info.reuse && !info.firstUse) map.reuse = { knot, info };
      if (!map.edge && info.location === 'left edge' && info.from !== null && info.from !== info.to) map.edge = { knot, info };
      if (!map.interior && info.location === 'inside the row' && info.from !== null && info.from !== info.to) map.interior = { knot, info };
    }
    return map;
  }, [switchPlan, lang]);
  const activeSwitch = switchDemos[colorTab];

  const openCourseProject = async () => {
    if (creating) return;
    if (courseProject) { go('project/' + courseProject.id); return; }
    setCreating(true);
    try {
      const proj = newProject(
        fa ? 'دستبند دوره آلفا' : 'Alpha course bracelet',
        design.motif,
        {},
        { ...defaultForCourse(), ...braceletSettings },
      );
      const saved = await saveProject(proj);
      await persist({ ...p, projectId: saved.id });
      go('project/' + saved.id);
    } finally { setCreating(false); }
  };

  if (!ready) return <div className="page lesson"><Header title={fa ? L.courseTitle.fa : L.courseTitle.en} back="learn" /><p role="status">{fa ? 'در حال باز کردن دوره…' : 'Opening the course…'}</p></div>;

  const moduleTitles = [
    fa ? 'آلفا را بفهم' : 'Understand Alpha',
    fa ? 'پروژه اولت را آماده کن' : 'Prepare your first project',
    fa ? 'ردیف اول: چیدمان کامل' : 'First row: full setup',
    fa ? 'تغییر جهت ردیف' : 'Changing direction',
    fa ? 'تغییر رنگ' : 'Changing colours',
    fa ? 'آلفای تخت' : 'Flat Alpha',
    fa ? 'دستبند کامل' : 'Finish your bracelet',
  ];
  const stepTitles = [
    [fa ? 'آلفا در برابر معمولی' : 'Alpha vs Normal', fa ? 'سه قانون اصلی' : 'Three core rules'],
    [fa ? 'طرح و مواد لازم' : 'Design & materials', fa ? 'ترتیب چیدمان' : 'Thread setup'],
    [fa ? 'آماده‌سازی و گره اول' : 'Setup & first knot', fa ? 'همه گره‌های ردیف ۱' : 'Every knot in row 1'],
    [fa ? 'جهت‌ها را عوض کن' : 'Turn the row', fa ? 'لبه صاف و بررسی' : 'Edge turn & check'],
    [fa ? 'چهار موقعیت تعویض رنگ' : 'Four switch situations', fa ? 'نمایش حرکت واقعی' : 'Inspect the thread path'],
    [fa ? 'تفاوت با آلفای معمولی' : 'Standard vs Flat', fa ? 'مقایسه روی همان طرح' : 'Compare on one pattern'],
    [fa ? 'بافت با مربی' : 'Weave with the coach', fa ? 'پیشرفت ذخیره‌شده' : 'Saved progress'],
  ];
  const STEP_COUNT = [2, 2, 2, 2, 2, 2, 2];
  const st = Math.min(p.step, STEP_COUNT[p.module] - 1);
  const completedAll = p.completed.length >= MODULES;

  return <div className="page lesson alpha-course" data-testid="alpha-course">
    <Header title={fa ? L.courseTitle.fa : L.courseTitle.en} back="learn" sub={`${fa ? 'ماژول' : 'Module'} ${n(p.module + 1)} / ${n(MODULES)} · ${fa ? 'مستقل از دوره Normal' : 'No Normal course needed'}`} />
    <div className="course-top">
      <div className="bar" role="progressbar" aria-valuenow={p.completed.length} aria-valuemin={0} aria-valuemax={MODULES}><i style={{ width: (p.completed.length / MODULES) * 100 + '%' }} /></div>
      <div className="course-modules" role="tablist" aria-label={fa ? 'ماژول‌های دوره' : 'Course modules'}>
        {moduleTitles.map((title, i) => <button key={i} type="button" role="tab" aria-selected={p.module === i} aria-pressed={p.module === i} className={(p.module === i ? 'on ' : '') + (p.completed.includes(i) ? 'done' : '')} data-testid={'alpha-module-' + (i + 1)} onClick={() => goModule(i)}>
          <b>{p.completed.includes(i) ? '✓' : n(i + 1)}</b><span>{title}</span>
        </button>)}
      </div>
    </div>
    {completedAll && <div className="studio-tip" data-testid="alpha-course-complete"><b>{fa ? 'دوره را کامل کردی!' : 'Course complete!'}</b> {fa ? 'می‌توانی ماژول‌ها را مرور کنی یا پروژه‌ات را دوباره باز کنی.' : 'You can revisit any module or reopen your saved project.'}</div>}

    <section className="card mono-lesson-action course-card">
      <div className="course-card-head">
        <small className="muted">{fa ? 'ماژول' : 'Module'} {n(p.module + 1)} · {fa ? 'مرحله' : 'Step'} {n(st + 1)} / {n(STEP_COUNT[p.module])}</small>
        <h2>{moduleTitles[p.module]}</h2>
        <p className="muted small">{stepTitles[p.module][st]}</p>
      </div>

      {p.module === 0 && <>
        {st === 0 && <>
          <Seg value={direction === 'ltr' ? 'alpha' : 'normal'} onChange={(v) => setDirection(v === 'alpha' ? 'ltr' : 'rtl')} options={[{ v: 'alpha', l: fa ? 'آلفا' : 'Alpha' }, { v: 'normal', l: fa ? 'معمولی' : 'Normal' }]} label={fa ? 'نوع بافت' : 'Technique'} />
          <AlphaVsNormalDiagram fa={fa} mode={direction === 'ltr' ? 'alpha' : 'normal'} />
          <p className="lead">{fa ? 'در آلفا نخ‌های پایه ثابت‌اند و هر خانه یک گره کامل است. در بافت معمولی نخ‌ها جای هم را می‌گیرند و مورب می‌چرخند. برای ساختن تصویر، آلفا لازم است؛ برای این دوره به دوره Normal نیازی نداری.' : 'In Alpha, base strings stay fixed and every square is one full knot. In Normal, strands swap places and travel diagonally. Alpha is what builds a picture; you do not need the Normal course before this one.'}</p>
          <div className="course-facts"><span>{fa ? 'نخ پایه' : 'Base strings'}<b>{fa ? 'ثابت، پشت گره‌ها' : 'fixed, under knots'}</b></span><span>{fa ? 'نخ گره‌زن' : 'Working threads'}<b>{fa ? 'رنگ هر خانه' : 'colour of each cell'}</b></span><span>{fa ? 'هر خانه' : 'Each cell'}<b>{fa ? 'یک گره کامل' : 'one full knot'}</b></span></div>
        </>}
        {st === 1 && <>
          <div className="course-rules">
            <div><b>1</b><span>{fa ? 'ردیف‌های فرد از چپ به راست با گره F؛ ردیف‌های زوج از راست به چپ با گره B.' : 'Odd rows go left → right with F knots; even rows go right → left with B knots.'}</span></div>
            <div><b>2</b><span>{fa ? 'رنگ گره همان رنگ نخ گره‌زن است. نخ پایه زیر گره پنهان می‌شود، پس رنگ زمینه را انتخاب کن.' : 'The knot shows the working-thread colour. Base strings hide under knots, so choose the background colour.'}</span></div>
            <div><b>3</b><span>{fa ? 'لبه صاف یک تکنیک جداست: در برگشت ردیف، گره لبه دو بار زده می‌شود. تعویض رنگ را با آن اشتباه نگیر.' : 'Straight edges are a separate technique: the edge knot is tied twice at a turn. Do not confuse it with a colour switch.'}</span></div>
          </div>
          <div className="studio-tip">{fa ? 'این دوره از مدرک فیزیکی صحبت نمی‌کند؛ مراحل را با نخ واقعی تمرین کن و نتیجه را خودت بررسی کن. هر زمان لازم شد به ماژول‌ها برگرد.' : 'This course makes no claim of physical validation; practise with real thread and check the result yourself. Revisit any module whenever you need.'}</div>
        </>}
      </>}

      {p.module === 1 && <>
        <div className="course-designs" role="group" aria-label={fa ? 'طرح دوره' : 'Course design'}>
          {(['heart', 'stripe'] as const).map((d) => <button key={d} type="button" aria-pressed={p.design === d} className={p.design === d ? 'on' : ''} data-testid={'course-design-' + d} onClick={() => update({ design: d })}>
            <b>{fa ? DESIGNS[d].fa : DESIGNS[d].en}</b><small>{fa ? DESIGNS[d].noteFa : DESIGNS[d].noteEn}</small>
          </button>)}
        </div>
        <div className="course-plan">
          <PatternGrid motif={design.motif} />
          <div className="course-facts">
            <span>{fa ? 'نخ پایه' : 'Base strings'}<b>{n(built.plan.cols)}</b></span>
            <span>{fa ? 'رج' : 'Rows'}<b>{n(built.plan.rows)}</b></span>
            <span>{fa ? 'گره' : 'Knots'}<b>{n(built.plan.knots.length)}</b></span>
            <span>{fa ? 'رنگ‌ها' : 'Colours'}<b>{n(design.motif.palette.length)}</b></span>
            <span>{fa ? 'عرض' : 'Width'}<b>{n(built.meas.widthCm, 1)} cm</b></span>
            <span>{fa ? 'طول' : 'Length'}<b>{n(built.meas.lengthCm, 1)} cm</b></span>
          </div>
        </div>
        {st === 0 && <>
          <h3>{fa ? 'نخ‌هایی که می‌بری' : 'Threads to cut'}</h3>
          <div className="course-threads">{built.meas.threads.map((th, i) => <div key={i} className="size-thread-card">
            <span className="thread-swatch" style={{ background: built.plan.palette[th.color] }} />
            <div><b>{th.role === 'base' ? (fa ? 'نخ پایه' : 'Base strings') : (fa ? 'نخ گره‌زن' : 'Working thread')}</b><small>{built.plan.palette[th.color]}</small></div>
            <b dir="ltr">{n(th.count)} × {n(th.lengthCm)} cm</b>
          </div>)}</div>
          <p className="muted small">{fa ? 'طول‌ها تخمینی‌اند و بر اساس کالیبراسیون پیش‌فرض‌اند؛ اگر نمونه بافتی، از بخش کالیبره استفاده کن. حدود ۵ تا ۶ سانتی‌متر دنباله برای پنهان کردن سر نخ اضافه بگذار.' : 'Lengths are estimates using the default calibration; if you have a woven sample, calibrate first. Leave a 5–6 cm tail to hide when introducing a working thread.'}</p>
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseCut} onChange={(e) => check('courseCut', e.target.checked)} /> {fa ? 'نخ‌های پایه و گره‌زن را به همین طول‌ها بریدم.' : 'I cut the base and working threads to these lengths.'}</label>
        </>}
        {st === 1 && <>
          <div className="studio-tip"><b>{fa ? 'چیدمان پایه‌ها' : 'Base-string layout'}</b><p>{fa ? `سر ${n(built.plan.cols)} نخ پایه را یک‌جا با چسب به میز بچسبان. نخ پایه ۱ چپ‌ترین است و نخ‌ها با فاصله یکنواخت کنار هم قرار می‌گیرند. رنگ نخ‌های پایه را نزدیک رنگ زمینه طرح انتخاب کن.` : `Tape the tops of all ${n(built.plan.cols)} base strings to the table together. Base string 1 is leftmost; spread them evenly. Pick base-string colours close to the pattern background.`}</p></div>
          <RowSetupDiagram cols={built.plan.cols} active={-1} fa={fa} />
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseArranged} onChange={(e) => check('courseArranged', e.target.checked)} /> {fa ? 'نخ‌های پایه را ثابت کردم و شماره ۱ سمت چپ است.' : 'I taped the base strings and base 1 is on my left.'}</label>
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseWorkingReady} onChange={(e) => check('courseWorkingReady', e.target.checked)} /> {fa ? 'نخ‌های گره‌زن را مرتب کنار کار گذاشتم.' : 'I placed the working threads tidy beside the work.'}</label>
        </>}
      </>}

      {p.module === 2 && <>
        {st === 0 && <>
          <p className="lead">{fa ? `روی میز ${n(built.plan.cols)} نخ پایه داری. نخ‌های گره‌زن را نزدیک لبه‌ای که ردیف اول از آن شروع می‌شود نگه دار. برای ردیف اول، رنگ زمینه (همان رنگ بیشتر خانه‌ها) معمولاً کافی است؛ هر خانه با نخ همان رنگ بسته می‌شود.` : `You have ${n(built.plan.cols)} base strings taped down. Keep the working threads near the edge where row 1 starts. For row 1, the background working thread is usually all you need; each cell is tied with its cell colour.`}</p>
          <RowSetupDiagram cols={built.plan.cols} active={rowStep} fa={fa} />
          <div className="course-row-controls">
            <Btn small disabled={rowStep <= 0} onClick={() => setRowStep((s) => Math.max(0, s - 1))}>{fa ? 'قبلی' : 'Previous'}</Btn>
            <span>{fa ? 'پایه' : 'Base'} <b>{n(Math.min(built.plan.cols, rowStep + 1))}</b></span>
            <Btn small kind="primary" onClick={() => setRowStep((s) => Math.min(built.plan.cols - 1, s + 1))}>{fa ? 'بعدی' : 'Next'}</Btn>
          </div>
          {row1[rowStep] && <div className="studio-tip">
            <b dir="ltr">{row1[rowStep].type} · {fa ? 'پایه' : 'base'} {row1[rowStep].col} · {fa ? 'جهت' : 'direction'} {row1[rowStep].dir === 'R' ? 'L → R' : 'R → L'}</b>
            <p>{fa ? 'نخ پایه را با دست آزاد کشیده نگه دار. نخ گره‌زن را از روی پایه رد کن، از زیر و داخل حلقه بیاور و به سمت جهت ردیف بکش. دو نیم‌گره یک گره کامل می‌سازد.' : 'Hold the base string taut with your free hand. Cross the working thread over the base, bring it under and through the loop, and pull toward the row direction. Two half-hitches make one full knot.'}</p>
          </div>}
          <KnotAnim hitches={row1[rowStep]?.type === 'B' || row1[rowStep]?.type === 'BF' ? (row1[rowStep]?.type === 'BF' ? ['b', 'f'] : ['b', 'b']) : row1[rowStep]?.type === 'FB' ? ['f', 'b'] : ['f', 'f']} active={0} color={built.plan.palette[row1[rowStep]?.color ?? 1] ?? '#e8673c'} baseColor={built.plan.palette[built.plan.baseColor] ?? '#f3ead8'} playing={playing} manualProgress={playing ? undefined : .71} speed={slow} view="front" replayKey={replay} labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }} onDone={() => setPlaying(false)} />
          <div className="course-anim-btns"><Btn small onClick={() => { setReplay((r) => r + 1); setPlaying(true); }}>{fa ? 'نمایش نیم‌گره' : 'Watch half-hitch'}</Btn><Btn small onClick={() => setSlow((s) => (s >= 1.2 ? 0.6 : s + 0.3))}>{fa ? 'سرعت' : 'Speed'} {n(slow, 1)}×</Btn></div>
        </>}
        {st === 1 && <>
          <p className="lead">{fa ? `در این طرح ${n(built.plan.cols)} نخ پایه و ${n(row1.length)} گره در ردیف اول داریم. ترتیب واقعی گره‌های ردیف اول (از جمله گره‌های لبه صاف) این است: ` : `This design has ${n(built.plan.cols)} base strings and ${n(row1.length)} knots in row 1. The actual row-1 sequence, including straight-edge knots, is:`}</p>
          <div className="course-row-seq" dir="ltr">{row1.map((k, i) => <span key={i} className={k.type.length === 2 ? 'edge' : ''} title={`base ${k.col}`}>{i + 1}<b>{k.type}</b><small>{k.col}</small></span>)}</div>
          <div className="studio-tip">{fa ? 'اگر گره‌های لبه (BF/FB) را جا بیندازی، ردیف‌ها کج می‌شوند. مربی بافت در پروژه هر بار نوع گره و شماره پایه را نشان می‌دهد.' : 'If you skip the edge knots (BF/FB), rows curve. The project coach shows the knot type and base-string number every time.'}</div>
          <RowSetupDiagram cols={built.plan.cols} active={built.plan.cols - 1} fa={fa} />
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseRow1} onChange={(e) => check('courseRow1', e.target.checked)} /> {fa ? 'ردیف اول را با نخ واقعی تمرین کردم (یا آماده‌ام با مربی ببافم).' : 'I practised row 1 with real thread (or I am ready to follow the coach).'}</label>
        </>}
      </>}

      {p.module === 3 && <>
        {st === 0 && <>
          <Seg value={direction} onChange={setDirection} options={[{ v: 'ltr', l: fa ? 'ردیف فرد · چپ به راست' : 'Odd row · L → R' }, { v: 'rtl', l: fa ? 'ردیف زوج · راست به چپ' : 'Even row · R → L' }]} label={fa ? 'جهت ردیف' : 'Row direction'} />
          <DirectionDiagram fa={fa} dir={direction} />
          <p className="lead">{direction === 'ltr'
            ? (fa ? 'ردیف اول از نخ پایه ۱ (چپ) شروع می‌شود و با گره F به سمت راست می‌رود. نخ گره‌زن پس از هر گره به سمت راست حرکت می‌کند.' : 'Row 1 starts on base string 1 (left) and moves right with F knots. The working thread travels right after each knot.')
            : (fa ? 'ردیف دوم از آخرین پایه (راست) برمی‌گردد و با گره B به سمت چپ می‌رود. نخ گره‌زن هر بار به سمت چپ می‌رود.' : 'Row 2 returns from the last base string (right) and moves left with B knots. The working thread travels left after each knot.')}</p>
          <KnotDemo type={direction === 'ltr' ? 'F' : 'B'} />
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseTurn} onChange={(e) => check('courseTurn', e.target.checked)} /> {fa ? 'حرکت برگشت را با نخ واقعی تمرین کردم.' : 'I practised the return motion with real thread.'}</label>
        </>}
        {st === 1 && <>
          <div className="studio-tip"><b>{fa ? 'گره لبه صاف' : 'Straight edge turn'}</b><p>{fa ? 'در انتهای ردیف، گره لبه (FB در راست، BF در چپ) دو بار زده می‌شود تا نخ گره‌زن برای ردیف بعد برگردد. این کار بخشی از لبه صاف است، نه تعویض رنگ.' : 'At a row end the edge knot (FB on the right, BF on the left) is tied twice so the working thread turns back for the next row. This is part of the straight-edge technique, not a colour switch.'}</p></div>
          <ul className="course-check-list">
            <li>{fa ? 'ردیف‌ها صاف و موازی‌اند، نه قوسی.' : 'Rows look straight and parallel, not bowed.'}</li>
            <li>{fa ? 'نخ گره‌زن در شروع هر ردیف در لبه درست است.' : 'The working thread is at the correct edge when each row starts.'}</li>
            <li>{fa ? 'گره‌های لبه دو بار روی همان نخ پایه زده شده‌اند.' : 'Edge knots are tied twice on the same edge base string.'}</li>
          </ul>
          <div className="course-anim-btns"><Btn small onClick={() => go('learn/knot-school')}>{fa ? 'تمرین گره در مدرسه گره' : 'Practise knots in Knot school'}</Btn><Btn small kind="ghost" onClick={() => go('learn/straightedge')}>{fa ? 'درس کامل لبه صاف' : 'Full straight-edge lesson'}</Btn></div>
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseEdge} onChange={(e) => check('courseEdge', e.target.checked)} /> {fa ? 'برگشت لبه را روی دو ردیف تمرین کردم.' : 'I practised the edge turn for two rows.'}</label>
        </>}
      </>}

      {p.module === 4 && <>
        <div className="course-colour-tabs" role="tablist" aria-label={fa ? 'موقعیت تعویض رنگ' : 'Colour switch situations'}>
          {([['intro', fa ? 'اولین استفاده' : 'First use'], ['reuse', fa ? 'استفاده مجدد' : 'Reuse'], ['edge', fa ? 'لبه' : 'At edge'], ['interior', fa ? 'داخل رج' : 'Inside row']] as const).map(([id, label]) =>
            <button key={id} type="button" role="tab" aria-selected={colorTab === id} aria-pressed={colorTab === id} className={colorTab === id ? 'on' : ''} data-testid={'course-colour-' + id} onClick={() => setColorTab(id)}>{label}</button>)}
        </div>
        {st === 0 && <>
          <p className="lead">{colorTab === 'intro' && (fa ? 'اولین بار که یک رنگ استفاده می‌شود، نخ گره‌زن را با ۵ تا ۶ سانتی‌متر دنباله پشت کار، در شکاف محل شروع گره قرار بده. گره اول دنباله را مهار می‌کند؛ قیچی نکن تا مطمئن شوی دیگر لازم نیست.' : 'The first time a colour is used, place the working thread with a 5–6 cm tail behind the work in the gap where the knot starts. The first knot anchors the tail; do not trim until you know the colour is finished.')}
            {colorTab === 'reuse' && (fa ? 'اگر رنگ قبلاً معرفی شده، لازم نیست دنباله جدید بگذاری. نخ را از دسته نخ‌ها بیرون بکش و همان گره را با آن بزن. داخل رج، نخ رنگ قبلی را کنار پایه بگذار تا پنهان شود؛ در لبه، آن را پشت کار و به کنار ببر و از مسیر گره خارج کن.' : 'If the colour is already active, you do not need a new tail. Pull it from the bundle and tie the knot with it. Inside the row, lay the previous thread beside the base so it hides; at an edge, move it behind the work and to the side, out of the knot path.')}
            {colorTab === 'edge' && (fa ? 'تعویض در لبه ساده است: نخ قبلی را پشت کار و به سمت جهت حرکت کنار بگذار تا از مسیر گره خارج شود؛ نخ جدید هر دو نیم‌گره را روی نخ پایه می‌زند. در آلفای تخت هم در لبه‌ها «تاک» نمی‌زنیم؛ تاک فقط برای تعویض داخلی است.' : 'An edge switch is simple: move the old thread behind the work and to the side, out of the knot path, then the new thread ties both half-hitches over the base. Even in Flat Alpha we do not tuck at the edges; a tuck belongs only to interior switches.')}
            {colorTab === 'interior' && (fa ? 'تعویض داخل رج: نخ قبلی را کنار پایه بگیر تا زیر گره جدید پنهان شود. در آلفای تخت، نخ قبلی بین نیم‌گره اول و دوم جدید گیر می‌کند. اگر رنگ قبلی روی نمای رو دیده شد، آن گره با نخ اشتباه زده شده و باید باز شود.' : 'Interior switch: hold the old thread alongside the base so the new knot hides it. In Flat Alpha the old thread is trapped between the new thread’s first and second half-hitches. If the old colour shows on the front, that knot was tied with the wrong thread and should be undone.')}</p>
          <label className="check-line"><input type="checkbox" checked={!!p.checks['courseColour' + colorTab]} onChange={(e) => check('courseColour' + colorTab, e.target.checked)} /> {fa ? 'این موقعیت را با نخ واقعی تمرین کردم.' : 'I practised this situation with real thread.'}</label>
        </>}
        {st === 1 && <>
          {activeSwitch ? <>
            <div className="course-switch-compare" data-testid="course-switch-diagram"><SwitchDiagram plan={switchPlan} info={activeSwitch.info} lang={lang} /></div>
            <div className="studio-tip"><b dir="ltr">{activeSwitch.knot.row}:{activeSwitch.knot.col} · {activeSwitch.info.sequence.map((s: { text: string }) => s.text).join(' · ')}</b><p>{fa ? 'این نمودار از وضعیت واقعی نخ‌ها در همان گره ساخته شده است؛ دکمه تعویض رنگ را در مربی ببین تا جهت حرکت و جای نخ را دقیق‌تر ببینی.' : 'This diagram is generated from the actual thread state at that knot; watch the coach’s colour-switch card for the exact direction and thread position.'}</p></div>
          </> : <p className="muted">{fa ? 'در این روش برای این موقعیت تعویضی وجود ندارد؛ روش را در ماژول ۶ عوض کن.' : 'This method has no switch at this position; change the technique in module 6.'}</p>}
          <Seg value={technique} onChange={setTechnique} options={[{ v: 'standard', l: fa ? 'آلفای معمولی' : 'Standard Alpha' }, { v: 'flat', l: fa ? 'آلفای تخت' : 'Flat Alpha' }]} label={fa ? 'نسخه نمایش' : 'Preview technique'} />
          <div className="course-anim-btns"><Btn small onClick={() => go('learn/two-color-switch')}>{fa ? 'تمرین تعویض رنگ' : 'Two-colour switch practice'}</Btn></div>
          <label className="check-line"><input type="checkbox" checked={!!p.checks.courseSwitch} onChange={(e) => check('courseSwitch', e.target.checked)} /> {fa ? 'تفاوت چهار موقعیت را دیدم و یک نمونه کوچک تمرین کردم.' : 'I reviewed the four situations and practised a small swatch.'}</label>
        </>}
      </>}

      {p.module === 5 && <>
        <p className="lead">{fa ? 'آلفای تخت یک ترفند برای هموارتر شدن تعویض رنگ داخل رج است، نه سبک جدا. اول باید تعویض رنگ آلفای معمولی را تمرین کرده باشی. در آلفای تخت، تعویض‌های لبه ساده می‌مانند و فقط تعویض داخلی نخ قبلی را بین دو نیم‌گره جدید گیر می‌کند.این روش برگرفته از آموزش عمومی Flat Alpha است و Knotly آن را روی نمونه فیزیکی تأیید نکرده.' : 'Flat Alpha is a trick for smoother interior colour switches, not a separate bracelet style. Learn standard Alpha switches first. In Flat Alpha, edge switches stay ordinary and only an interior switch traps the old thread between the two new half-hitches. Knotly has not physically validated this method on a woven sample.'}</p>
        <Seg value={technique} onChange={setTechnique} options={[{ v: 'standard', l: fa ? 'آلفای معمولی' : 'Standard Alpha' }, { v: 'flat', l: fa ? 'آلفای تخت' : 'Flat Alpha' }]} label={fa ? 'مقایسه' : 'Compare'} />
        <div className="course-facts"><span>{fa ? 'روش' : 'Method'}<b>{technique === 'flat' ? 'Flat Alpha' : 'Standard Alpha'}</b></span><span>{fa ? 'حمل نخ' : 'Carry'}<b>{technique === 'flat' ? (fa ? 'شناور پشت' : 'Float behind') : (fa ? 'داخل گره' : 'Inside knot')}</b></span><span>{fa ? 'تعویض داخلی' : 'Interior switch'}<b>{technique === 'flat' ? (fa ? 'گیر انداختن نخ قبلی' : 'Traps old thread') : (fa ? 'پنهان کردن کنار پایه' : 'Hides beside base')}</b></span></div>
        {(() => {
          const info = switchDemos.interior?.info ?? switchDemos.edge?.info;
          return info ? <div className="course-switch-compare">{<SwitchDiagram plan={switchPlan} info={info} lang={lang} />}</div> : null;
        })()}
        <ul className="course-check-list">
          <li>{fa ? 'روی همان طرح، دو نمونه با روش معمولی و تخت بباف و از پشت مقایسه کن.' : 'Weave the same pattern once with each method and compare the backs.'}</li>
          <li>{fa ? 'در لبه‌ها از تعویض معمولی استفاده کن؛ تاک در لبه نمی‌زنیم.' : 'Use an ordinary switch at the edges; never tuck at an edge.'}</li>
          <li>{fa ? 'اگر نخ قبلی از رو دیده شد یا گره ضخیم و نامرتب شد، همان گره را باز کن.' : 'If the old thread shows on the front or the knot is bulky and uneven, undo that knot.'}</li>
        </ul>
        <div className="course-anim-btns"><Btn small kind="primary" onClick={() => go('learn/two-color-switch')}>{fa ? 'ساخت پروژه تمرینی دو رنگ' : 'Make the two-colour practice project'}</Btn><Btn small kind="ghost" onClick={() => go('learn/flatalpha')}>{fa ? 'درس کامل آلفای تخت' : 'Full Flat Alpha lesson'}</Btn></div>
        <label className="check-line"><input type="checkbox" checked={!!p.checks.courseFlat} onChange={(e) => check('courseFlat', e.target.checked)} /> {fa ? 'تفاوت آلفای معمولی و تخت را روی نمونه دیدم.' : 'I compared Standard and Flat Alpha on a sample.'}</label>
      </>}

      {p.module === 6 && <>
        <p className="lead">{fa ? 'حالا همه چیز آماده است: یک دستبند واقعی برای مچ ۱۶ سانتی‌متری، با مربی گره‌به‌گره. Knotly پیشرفت بافت را در همین دستگاه ذخیره می‌کند؛ هر وقت برگردی از همان گره ادامه می‌دهی.' : 'Now put it together: a real bracelet for a 16 cm wrist, with the coach knot by knot. Knotly saves your weaving progress on this device; come back anytime and continue from the same knot.'}</p>
        <div className="course-plan">
          <PatternGrid motif={design.motif} />
          <div className="course-facts">
            <span>{fa ? 'طرح' : 'Design'}<b>{fa ? design.fa : design.en}</b></span>
            <span>{fa ? 'عرض' : 'Width'}<b>{n(built.meas.widthCm, 1)} cm</b></span>
            <span>{fa ? 'طول' : 'Length'}<b>{n(built.meas.lengthCm, 1)} cm</b></span>
            <span>{fa ? 'گره‌ها' : 'Knots'}<b>{n(courseTotal)}</b></span>
            <span>{fa ? 'بافت‌شده' : 'Saved progress'}<b data-testid="course-saved-knots">{courseProject ? `${n(courseProgress)} / ${n(courseTotal)}` : '—'}</b></span>
            <span>{fa ? 'وضعیت' : 'Status'}<b>{courseProject ? (courseProject.progress.done ? (fa ? 'تمام' : 'Done') : (fa ? 'در جریان' : 'In progress')) : (fa ? 'ساخته نشده' : 'Not created')}</b></span>
          </div>
        </div>
        <div className="course-anim-btns">
          <Btn kind="primary" data-testid="course-open-project" disabled={creating} onClick={openCourseProject}>{courseProject ? (fa ? 'باز کردن دستبند دوره (ادامه)' : 'Open course bracelet (continue)') : (fa ? 'ساخت دستبند دوره' : 'Create my course bracelet')}</Btn>
          {courseProject && <Btn small kind="ghost" data-testid="course-open-coach" onClick={() => go('weave/' + courseProject.id)}>{fa ? 'رفتن مستقیم به مربی بافت' : 'Open weaving coach'}</Btn>}
          <Btn small kind="ghost" onClick={() => update({ design: p.design === 'heart' ? 'stripe' : 'heart' })}>{fa ? 'عوض کردن طرح' : 'Switch starter design'}</Btn>
        </div>
        <div className="studio-tip">{fa ? 'اگر قبلاً پروژه دیگری برای این دوره ساخته‌ای، همین دکمه آن را باز می‌کند تا پیشرفتت گم نشود. برای تغییر طرح بعد از ساخت پروژه، پروژه جدید بساز و پروژه قبلی محفوظ می‌ماند.' : 'If you already made a project for this course, the button reopens it so no progress is lost. Changing design later creates a new project; your earlier project remains saved.'}</div>
        <label className="check-line"><input type="checkbox" checked={!!p.checks.courseDone} onChange={(e) => check('courseDone', e.target.checked)} /> {fa ? 'دستبند دوره را با نخ واقعی بافتم و نتیجه را خودم بررسی کردم.' : 'I wove the course bracelet with real thread and checked it myself.'}</label>
      </>}

      <div className="mono-lesson-nav">
        <Btn disabled={p.module === 0 && p.step === 0} onClick={back}>{t('back')}</Btn>
        <Btn kind="primary" data-testid="alpha-course-next" onClick={next}>{p.module === MODULES - 1 && st === STEP_COUNT[p.module] - 1 ? (fa ? 'پایان دوره' : 'Finish course') : (fa ? 'ادامه' : 'Continue')}</Btn>
      </div>
    </section>
    <div className="course-foot">
      <Btn small kind="ghost" onClick={() => go('learn')}>{fa ? 'همه دوره‌ها' : 'All courses'}</Btn>
      <Btn small kind="ghost" onClick={() => { void persist({ ...fresh(), design: p.design }); setRowStep(0); }}>{fa ? 'شروع دوباره دوره' : 'Restart course'}</Btn>
      <span className="muted small">{fa ? 'بدون نیاز به دوره Normal · ذخیره خودکار پیشرفت' : 'No Normal course required · progress saves automatically'}</span>
    </div>
  </div>;
}

function defaultForCourse(): BraceletSettings {
  return {
    wristCm: 16, lengthMode: 'manual', wovenLengthCm: 4.8, thread: 'standard', tension: 'normal',
    layout: 'single', repeatGap: 0, orientation: 'horizontal', closure: 'braids',
    straightEdges: true, carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0,
  };
}
