import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {getKV,setKV,getImage,deleteKV} from '../core/storage';
import * as ip from '../core/imageproc';
import {profileSource} from '../core/source-profile';
import {dimsForStrings,widthOption} from '../core/detail-check';
import {stringsForWidth} from '../core/wrist-fit';
import {projectManualMaster,resampleProjectMaster,projectWithEditedMaster} from '../core/project-master';
import { useStore, derive, go, newProject } from './store';
import { Btn, Header, IconBtn, Seg, Slider, Stepper, Toggle, Sheet, Stat, Badge, BraceletPreview, CanvasView, ColorDot } from './components';
import { Icon } from './icons';
import type { BraceletSettings, Project, ProjectStage, ThreadSize } from '../core/types';
import { fmtMinutes, calibrateFromSample } from '../core/calc';
import { drawPatternGrid, patternPNG, buildPDF, exportProjectsJSON } from '../core/exports';
import { rowSummary, letter, colorSwitchInfo } from '../core/instructions';
import { downloadBlob, canvasToBlob } from '../core/render';
import { colorName } from '../core/color';
import { wovenLength } from '../core/compose';
import { WristFit, type WidthChoice } from './WristFit';
import { SetupDiagram } from './SetupDiagram';
import { ActualSize } from './ActualSize';
import { deriveProjectStage, projectStageLabel } from '../core/project-stage';

export function ProjectPage({ id }: { id: string }) {
  const { projects, t } = useStore();
  const p = projects.find((x) => x.id === id);
  if (!p) return <div className="page"><Header title={t('notFound')} back="projects" /></div>;
  return <ProjectInner key={id} proj={p} />;
}

function ProjectInner({ proj }: { proj: Project }) {
  const { t, n, lang, settings, setSettings, saveProject, removeProject, toast } = useStore();
  const d = useMemo(() => derive(proj, settings.calibration), [proj.motif, proj.bracelet, settings.calibration]);
  const { plan, meas, comp } = d;
  const [menu, setMenu] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [fitOpen, setFitOpen] = useState(false);
  const [actualOpen, setActualOpen] = useState(false);
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let alive = true;
    setSource(null);
    (async () => {
      try {
        // Preferred: the exact prepared conversion canvas saved with the
        // project (includes reversible crop/subject edits). Fallback: the
        // untouched imported image stored in the image library. Older saved
        // projects without either fall back to resampling their current motif.
        let blob: Blob | undefined;
        try { blob = await getKV<Blob>('project-source:' + proj.id); } catch { /* older project */ }
        if (!blob && proj.imageId) {
          const img = await getImage(proj.imageId);
          blob = img?.blob;
        }
        if (!blob) return;
        const canvas = await ip.loadImage(blob);
        if (alive) setSource(canvas);
      } catch { /* width preview falls back to resampling */ }
    })();
    return () => { alive = false; };
  }, [proj.id, proj.imageId]);
  const [fitWidthChoices, setFitWidthChoices] = useState<WidthChoice[] | null>(null);
  const [rowsOpen, setRowsOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [showDetails,setShowDetails]=useState(false);
  const [prepared,setPrepared]=useState<string[]>([]);
  const materialKey='prepare:'+proj.id+':'+JSON.stringify(meas.threads.map(th=>[plan.palette[th.color],th.role,th.count,th.lengthCm]));
  useEffect(()=>{let active=true;setPrepared([]);getKV<string[]>(materialKey).then(v=>{if(active)setPrepared(v??[]);});return()=>{active=false;};},[materialKey]);
  const tick=(id:string)=>{const next=prepared.includes(id)?prepared.filter(v=>v!==id):[...prepared,id];setPrepared(next);void setKV(materialKey,next);};
  const b = proj.bracelet;
  const makeProjectWidth = useCallback((strings: number) => {
    const widthCm = strings * d.cal.knotW;
    // Manual edits are never regenerated from the photo and never resampled
    // from the previously resized pattern: always derive from the immutable
    // edited master so narrow→wide→original round trips are exact.
    const manualMaster = projectManualMaster(proj) ?? (proj.manualEdited ? proj.motif : null);
    if (manualMaster) {
      return { strings, widthCm, motif: resampleProjectMaster(manualMaster, b.orientation, strings), resampled: true };
    }
    if (source && !proj.manualEdited) {
      try {
        const prof = profileSource(source);
        const saved = proj.sourceConversion;
        const savedParams = saved && saved.params && typeof saved.params === 'object' ? saved.params as Record<string, unknown> : null;
        const frame = (savedParams && savedParams.frame && typeof savedParams.frame === 'object' ? savedParams.frame as ip.Frame : ip.defaultFrame());
        const target = dimsForStrings(source, { frame }, b.orientation, strings, d.aspect);
        const params = {
          ...ip.defaultParams(target.w, target.h, d.aspect),
          frame,
          colors: Math.max(2, Math.min(5, proj.motif.palette.length)),
          bgColor: prof.bgColor ?? '#f3ead8',
          explicitBackground: prof.transparent,
          ...(savedParams ?? {}),
          w: target.w, h: target.h, cellAspect: d.aspect,
        };
        const option = widthOption(source, params, b.orientation, strings, d.aspect, null, saved?.strategy ?? 'recommended', saved?.protectedPoints ?? []);
        return { strings, widthCm, motif: option.motif };
      } catch { /* fall through to resampling */ }
    }
    return { strings, widthCm, motif: resampleProjectMaster(proj.motif, b.orientation, strings), resampled: true };
  }, [source, proj.manualEdited, proj.motif, proj.sourceConversion, proj.editMaster, b.orientation, d.cal.knotW, d.aspect]);
  // Precompute interactive wrist-simulator width cards once per open/source so
  // selecting a width is instant and preview/apply always use the same motif.
  useEffect(() => {
    if (!fitOpen) { setFitWidthChoices(null); return; }
    let alive = true;
    setFitWidthChoices(null);
    const list = [5, 6, 8, 10, 12, 16];
    (async () => {
      const out: WidthChoice[] = [];
      for (const s of list) {
        await new Promise((r) => setTimeout(r, 0));
        if (!alive) return;
        const made = makeProjectWidth(s);
        if (made) out.push({ ...made, recommended: s === plan.cols, keepsDetails: undefined, sourceDetails: null });
      }
      if (alive) setFitWidthChoices(out);
    })();
    return () => { alive = false; };
  }, [fitOpen, makeProjectWidth, plan.cols]);
  const applyWidth = async (choice: { strings: number; widthCm: number; motif: Project['motif']; resampled?: boolean }) => {
    const progress = proj.progress.knot > 0 || (proj.progress.action ?? 0) > 0 || proj.progress.done;
    if (progress && !window.confirm(lang === 'fa' ? 'تغییر عرض، الگو را عوض می‌کند و پیشرفت بافت را از ابتدا شروع می‌کند. ادامه می‌دهید؟' : 'Changing width replaces the pattern and restarts weaving progress. Continue?')) return;
    const manual = proj.manualEdited || !!choice.resampled;
    let next: Project = {
      ...proj,
      motif: choice.motif,
      manualEdited: manual,
      status: progress ? 'design' : proj.status,
      stage: progress ? 'prepare' : deriveProjectStage(proj),
      bracelet: { ...b, widthRequestCm: choice.widthCm, baseColor: Math.min(b.baseColor, choice.motif.palette.length - 1) },
      progress: progress ? { knot: 0, action: 0, done: false, seconds: 0, updatedAt: Date.now() } : proj.progress,
    };
    // Legacy manually-edited projects may not have an immutable master yet.
    // Snapshot the pre-resize pattern once when the first width is applied.
    if (manual && !projectManualMaster(proj)) next = projectWithEditedMaster(next, proj.motif);
    await saveProject(next);
    setFitOpen(false);
  };
  const setB = (patch: Partial<BraceletSettings>) => {
    if(proj.progress.knot>0||(proj.progress.action??0)>0||proj.progress.done){
      if(!window.confirm(lang==='fa'?'تغییر تنظیمات بافت را از ابتدا شروع می‌کند. مطمئن هستید؟':'Changing the pattern settings resets weaving progress. Continue?'))return;
      return saveProject({...proj,bracelet:{...b,...patch},status:'design',stage:'prepare',progress:{knot:0,action:0,done:false,seconds:0,updatedAt:Date.now()}});
    }
    return saveProject({...proj,bracelet:{...b,...patch}});
  };
  const fname = (proj.name || 'knotly').replace(/[^\w؀-ۿ -]+/g, '').trim() || 'knotly';

  const gridCanvas = useMemo(() => {
    const cell = 18;
    const c = document.createElement('canvas');
    c.width = plan.cols * cell + 70;
    c.height = Math.ceil(plan.rows * cell * d.aspect + 30);
    const ctx = c.getContext('2d')!;
    drawPatternGrid(ctx, comp.grid, plan, 56, 24, cell, d.aspect, 1, plan.rows, lang);
    return c;
  }, [plan, comp, d.aspect, lang]);

  const pdfText = () => ({
    title: proj.name,
    subtitle: t('pdfSubtitle', { w: plan.cols, r: plan.rows }),
    specs: [
      [t('widthLabel'), `${n(d.spec.achievableWidthCm, 1)} ${t('cm')}`],
      [t('lengthLabel'), `${n(d.spec.wovenLengthCm, 1)} ${t('cm')}`],
      [lang==='fa'?'دور مچ':'Wrist', `${n(d.spec.wristCm, 1)} ${t('cm')}`],
      [lang==='fa'?'لقی انتخابی':'Fit allowance', `${n(d.spec.easeCm, 1)} ${t('cm')}`],
      [lang==='fa'?'دور قابل پوشیدن':'Wearable', `${n(d.spec.wearableCircumferenceCm, 1)} ${t('cm')}`],
      [lang==='fa'?'فاصله بسته شدن':'Closure gap', `${n(Math.abs(d.spec.closureGapCm), 1)} ${t('cm')}`],
      [lang==='fa'?'طول کل خوابیده':'Total laid-flat', `${n(d.spec.totalFlatLengthCm, 1)} ${t('cm')}`],
      [lang==='fa'?'مصرف تخمینی نخ':'Estimated thread', `${n(meas.totalThreadM, 1)} ${t('m')} (${lang==='fa'?'تخمینی':'estimate'})`],
      [lang==='fa'?'برش عملی نخ':'Practical cutting', `${n(meas.practicalTotalCm / 100, 1)} ${t('m')} (${lang==='fa'?'شامل اتصال':'incl. joining'})`],
      [lang==='fa'?'اضافه اتصال':'Join allowance', `${n(meas.joinAllowanceCm, 0)} ${t('cm')}`],
      [t('rowsLabel'), n(meas.rows)],
      [t('knotsLabel'), n(meas.knots)],
      [t('baseStrings'), n(meas.baseStrings)],
      [t('difficulty'), t(meas.difficulty)],
      [t('timeLabel'), `${fmtMinutes(meas.minutesLow, lang)} – ${fmtMinutes(meas.minutesHigh, lang)}`],
      [t('technique'), `${b.straightEdges ? t('straightEdges') : t('normalEdges')} · ${b.carry === 'inside' ? t('carryInside') : t('carryFloat')}${plan.colorSwitch==='flat'?' · Flat Alpha':''}`],
    ] as [string, string][],
    threadsTitle: t('materials'),
    threads: meas.threads.map((th) => {
      const cut = th.role === 'leading'
        ? `${n(th.lengthCm)} ${t('cm')} est. · cut ${th.pieces > 1 ? `${th.pieces} × ${n(th.practicalStartCm)} ${t('cm')} (join +${n(th.joinAllowanceCm)} cm)` : `${n(th.practicalStartCm)} ${t('cm')}`}`
        : `${n(th.practicalStartCm)} ${t('cm')} est./cut per string`;
      return [plan.palette[th.color], threadLabel(th), `${n(th.count)} × ${cut}`] as [string, string, string];
    }),
    gridTitle: t('patternGrid'),
    rowsTitle: t('writtenRows'),
    notes: [t('noteEstimates'), t('noteGrid'), t('noteEdges'), t('noteCarry'), ...(plan.colorSwitch==='flat'?[lang==='fa'?'آلفای تخت: در تعویض رنگ داخل رج، نخ قبلی بین دو نیم‌گره رنگ جدید قرار می‌گیرد؛ در لبه‌ها تعویض عادی است. راهنمای مرحله‌ای را ببینید.':'Flat Alpha: at interior colour switches sandwich the old thread between the new thread’s two half-hitches; use regular switches on edges. See the guided coach.']:[])],
    page: t('page'),
  });
  function threadLabel(th: (typeof meas.threads)[number]) {
    const nm = colorName(plan.palette[th.color], lang);
    if (th.role === 'base') return th.count === 1 ? t('slidingThread', { c: nm }) : t('baseThreads', { c: nm });
    return t('leadingThread', { l: letter(th.color), c: nm, k: th.knots });
  }

  const exportPdf = async () => {
    setBusy('pdf');
    try {
      const blob = await buildPDF(comp.grid, plan, d.aspect, lang, pdfText());
      downloadBlob(blob, `${fname}.pdf`);
    } catch (e) {
      console.error(e);
      toast(t('exportFailed'));
    }
    setBusy('');
  };
  const exportPatternPng = async () => downloadBlob(await canvasToBlob(patternPNG(comp.grid, plan, d.aspect, lang, proj.name)), `${fname}-pattern.png`);
  const exportJson = () => downloadBlob(exportProjectsJSON([proj]), `${fname}.knotly.json`);

  const started = proj.progress.knot > 0 || proj.status === 'weaving';
  const pct = Math.round((proj.progress.done ? 1 : proj.progress.knot / plan.knots.length) * 100);
  const target = wovenLength(b);
  const derivedStage = deriveProjectStage(proj);
  const [stageView, setStageView] = useState<ProjectStage | null>(null);
  const stage = stageView ?? derivedStage;
  const firstKnot = plan.knots[0];
  const firstKnotInfo = firstKnot ? colorSwitchInfo(plan, firstKnot, lang) : null;
  const stageOrder: ProjectStage[] = ['design', 'prepare', 'weave', 'complete'];
  const stageIndex = stageOrder.indexOf(stage);
  const confirmDesign = async () => {
    await saveProject({ ...proj, status: 'design', stage: 'prepare' }, { thumb: false });
    setStageView('prepare');
  };
  const startWeaving = async () => {
    await saveProject({ ...proj, status: 'weaving', stage: 'weave' }, { thumb: false });
    go(`weave/${proj.id}`);
  };
  const stagePct = Math.min(100, Math.round(100 * prepared.length / Math.max(1, meas.threads.length + 2)));

  return (
    <div className="page project">
      <Header
        title={proj.name}
        sub={t(meas.difficulty) + ' · ' + t('nStrings', { n: plan.cols })}
        back="projects"
        right={
          <>
            <IconBtn icon="star" fill={proj.favorite} label={t('favorite')} active={proj.favorite} onClick={() => saveProject({ ...proj, favorite: !proj.favorite }, { thumb: false })} />
            <IconBtn icon="more" label={t('more')} onClick={() => setMenu(true)} />
          </>
        }
      />

      <nav className="project-stages" aria-label={lang==='fa'?'مراحل پروژه':'Project stages'} data-testid="project-stage-rail">
        {stageOrder.map((s, i) => {
          const done = !!proj.progress.done || i < stageIndex;
          const active = s === stage;
          const label = s === 'design' ? (lang==='fa'?'طرح':'Design') : s === 'prepare' ? (lang==='fa'?'آماده‌سازی':'Prepare') : s === 'weave' ? (lang==='fa'?'بافت':'Weave') : (lang==='fa'?'تمام':'Complete');
          const sub = s === 'design' ? (lang==='fa'?'طرح و اندازه':'Pattern & size') : s === 'prepare' ? (lang==='fa'?'نخ‌ها و آماده‌سازی':'Threads & setup') : s === 'weave' ? (lang==='fa'?'گره‌های راهنما':'Guided knots') : (lang==='fa'?'پایان کار':'Finish');
          return <button key={s} type="button" className={(active ? 'on ' : '') + (done && !active ? 'done ' : '')} onClick={() => setStageView(s)} disabled={s === 'complete' && !proj.progress.done} aria-current={active ? 'step' : undefined} data-testid={'project-stage-' + s}>
            <span className="project-stage-num">{done && !active ? <Icon name="check" size={14}/> : n(i + 1)}</span>
            <span className="project-stage-copy"><b>{label}</b><small>{sub}</small></span>
          </button>;
        })}
      </nav>

      <div className="project-essentials" data-testid="project-essentials">
        <span><small>{lang==='fa'?'اندازه':'Size'}</small><b dir="ltr">{n(d.spec.achievableWidthCm,1)} × {n(d.spec.wovenLengthCm,1)} cm</b></span>
        <span><small>{lang==='fa'?'نخ پایه':'Base strings'}</small><b>{n(plan.cols)}</b></span>
        <span><small>{lang==='fa'?'دور مچ':'Wrist'}</small><b dir="ltr">{n(b.wristCm,1)} cm</b></span>
        <span><small>{t('timeLabel')}</small><b dir="ltr">{fmtMinutes(meas.minutesLow,lang)}–{fmtMinutes(meas.minutesHigh,lang)}</b></span>
      </div>

      <div className="project-guided-grid">
        <div className="project-preview-col">
          <BraceletPreview grid={comp.grid} plan={plan} aspect={d.aspect} closure={b.closure} baseColor={plan.palette[plan.baseColor]} name={proj.name} />
          <div className="project-preview-tools">
            <Btn small icon="ruler" onClick={() => setFitOpen(true)} data-testid="project-fit">{lang==='fa'?'روی مچ ببین':'Preview on wrist'}</Btn>
            <Btn small icon="print" onClick={() => setActualOpen(true)} data-testid="project-actual-size">{lang==='fa'?'اندازه واقعی':'Actual size'}</Btn>
            <Btn small icon="pencil" onClick={() => go(`edit/${proj.id}`)} data-testid="project-edit-pattern">{lang==='fa'?'ویرایش کامل طرح':'Open full editor'}</Btn>
          </div>
        </div>

        <section className="project-stage-panel" data-testid="project-hub">
          {stage === 'design' && <div className="stage-card stage-design">
            <span className="studio-eyebrow">{lang==='fa'?'مرحله ۱ · طرح':'STAGE 1 · DESIGN'}</span>
            <h2>{lang==='fa'?'خوب است؟ آماده‌اش کنیم.':'Look good? Let’s get it ready.'}</h2>
            <p>{lang==='fa'?'طرح و اندازه ذخیره شده‌اند. با تأیید طرح، فهرست نخ‌ها و مراحل آماده‌سازی برای همین اندازه‌ها باز می‌شود.':'Your design and measurements are saved. Confirming opens the thread checklist and setup for these exact measurements.'}</p>
            <div className="project-summary-rows">
              <div><span>{lang==='fa'?'اندازه':'Size'}</span><b dir="ltr">{n(d.spec.achievableWidthCm,1)} × {n(d.spec.wovenLengthCm,1)} cm</b></div>
              <div><span>{lang==='fa'?'چیدمان':'Layout'}</span><b>{b.layout==='repeat'?(lang==='fa'?'تکرار نقش':'Repeated motif'):(lang==='fa'?'یک نقش':'One motif')}</b></div>
              <div><span>{lang==='fa'?'رنگ‌های گره‌زن':'Working colours'}</span><b>{n(meas.leadingStrings)}</b></div>
              <div><span>{lang==='fa'?'سختی':'Difficulty'}</span><b>{t(meas.difficulty)}</b></div>
            </div>
            <div className="stage-actions">
              <Btn kind="primary" block onClick={confirmDesign} data-testid="project-confirm-design">{lang==='fa'?'تأیید طرح ← آماده‌سازی':'Confirm design → Prepare'}</Btn>
              <Btn kind="ghost" block onClick={() => go(`edit/${proj.id}`)} data-testid="project-edit-design">{lang==='fa'?'تنظیم دقیق طرح در ویرایشگر':'Fine-tune design in the full editor'}</Btn>
              <button className="link" onClick={startWeaving} data-testid="start-weaving">{lang==='fa'?'شروع بافت بدون آماده‌سازی':'Start weaving now'}</button>
            </div>
            <p className="guided-safe-note"><Icon name="check" size={15}/> {lang==='fa'?'ویرایش طرح پیشرفت بافت را نگه می‌دارد؛ تغییر عرض یا تنظیمات پایه فقط با تأیید تو پیشرفت را بازنشانی می‌کند.':'Editing the pattern keeps weaving progress; width or base-setting changes reset it only after you confirm.'}</p>
          </div>}

          {stage === 'prepare' && <div className="stage-card stage-prepare studio-prepare">
            <span className="studio-eyebrow">{lang==='fa'?'مرحله ۲ · آماده‌سازی':'STAGE 2 · PREPARE'}</span>
            <h2>{lang==='fa'?'نخ‌ها را ببر و ثابت کن.':'Cut, tick and set up.'}</h2>
            <p>{lang==='fa'?'هر تکه را که بریدی تیک بزن؛ چک‌لیست خودکار ذخیره می‌شود.':'Tick each piece as you cut it; the checklist saves automatically.'}</p>
            <div className="guided-checklist-head">
              <b>{lang==='fa'?'چک‌لیست نخ‌ها':'Materials checklist'}</b>
              <small>{n(prepared.length)} / {n(meas.threads.length+2)} {lang==='fa'?'آماده':'ready'}</small>
            </div>
            <div className="bar guided-check-bar"><i style={{width:stagePct+'%'}}/></div>
            <div className="studio-checklist">{meas.threads.map((th,i)=><label key={i} className={prepared.includes('t'+i)?'done':''}><input type="checkbox" checked={prepared.includes('t'+i)} onChange={()=>tick('t'+i)} data-testid={'material-'+i}/><ColorDot hex={plan.palette[th.color]} letter={th.role==='base'?'|':letter(th.color)}/><span><b>{threadLabel(th)}</b><small>{th.role === 'base' ? <span dir="ltr">{n(th.count)} × {n(th.lengthCm)} {t('cm')}</span> : <><span dir="ltr">{lang === 'fa' ? `نیاز تخمینی ${n(th.lengthCm)} cm` : `est. ${n(th.lengthCm)} cm`}</span> · <span dir="ltr">{lang === 'fa' ? `شروع ${n(th.pieces)} × ${n(th.practicalStartCm)} cm` : `start ${n(th.pieces)} × ${n(th.practicalStartCm)} cm`}</span></>}</small></span></label>)}
              <label className={prepared.includes('tools')?'done':''}><input type="checkbox" checked={prepared.includes('tools')} onChange={()=>tick('tools')} data-testid="material-tools"/><Icon name="ruler"/><span>{lang==='fa'?'قیچی، متر و چسب یا تخته‌شاسی':'Scissors, ruler and tape or clipboard'}</span></label>
              <label className={prepared.includes('setup')?'done':''}><input type="checkbox" checked={prepared.includes('setup')} onChange={()=>tick('setup')} data-testid="material-setup"/><Icon name="spool"/><span>{lang==='fa'?'نخ‌های پایه را به ترتیب ثابت کرده‌ام':'Base strings secured and arranged'}</span></label>
            </div>
            <SetupDiagram baseCount={plan.cols} baseColor={plan.palette[plan.baseColor]} workingColor={plan.palette[firstKnot?.color ?? 1] ?? plan.palette[1] ?? plan.palette[0]} fa={lang==='fa'}/>
            <details className="guided-disclosure" open>
              <summary>{lang==='fa'?'چیدمان و اولین گره':'Setup & first knot'}</summary>
              <ol className="project-setup-mini">
                <li><b>{lang==='fa'?'ثابت کن':'Anchor'}</b><span>{lang==='fa'?`هر ${n(plan.cols)} نخ پایه را با چسب یا سنجاق کنار هم ثابت کن؛ نخ پایه ۱ سمت چپ است.`:`Tape or pin all ${n(plan.cols)} base threads together; base thread 1 is on your left.`}</span></li>
                <li><b>{lang==='fa'?'نگه دار':'Hold'}</b><span>{firstKnotInfo ? firstKnotInfo.holdText : (lang==='fa'?'نخ پایه ۱ را صاف و کشیده نگه دار.':'Hold base thread 1 straight and taut.')}</span></li>
                <li><b>{lang==='fa'?'حرکت بده':'Move'}</b><span>{firstKnotInfo ? firstKnotInfo.moveText : (lang==='fa'?'نخ گره‌زن را از روی پایه رد کن، از زیر و داخل حلقه بیاور و محکم بکش.':'Move the working colour over the base, under and through the loop, then pull snug.')}</span></li>
              </ol>
            </details>
            <details className="guided-disclosure">
              <summary>{lang==='fa'?'نکته‌های طول نخ و راهنماها':'Thread lengths & extra help'}</summary>
              <p className="muted small">{lang==='fa'?'هر رنگ گره‌زن یک نخ بلند است. اگر کلاف کوتاه‌تر بود، یک تکه جدید را با ۶ سانتی‌متر هم‌پوشانی پشت کار وصل کن.':'Each working colour is one long thread. If your skein is shorter, join a new piece at the back with a 6 cm overlap.'}</p>
              <p className="muted small">{t('materialsNote')}</p>
              <div className="journey-tools"><Btn small onClick={()=>go('learn/first-knot')}>{lang==='fa'?'هیچ گره‌ای بلد نیستم':'I have never tied a knot'}</Btn><Btn small onClick={()=>go('learn/alpha-course')}>{lang==='fa'?'آشنایی با آلفا':'Learn Alpha'}</Btn><Btn small kind="ghost" onClick={()=>go('learn/prep')}>{lang==='fa'?'آماده کردن نخ‌ها':'Thread prep guide'}</Btn></div>
            </details>
            <div className="stage-actions">
              <Btn kind="primary" block icon="spool" onClick={startWeaving} data-testid="start-weaving">{lang==='fa'?'شروع بافت':'Start weaving'}</Btn>
              <Btn kind="ghost" block onClick={() => setCalOpen(true)}>{t('calibrate')}</Btn>
            </div>
            <p className="guided-safe-note"><Icon name="check" size={15}/> {lang==='fa'?'چک‌لیست اختیاری است. تغییر نام و تیک نخ‌ها هرگز پیشرفت بافت را از نو نمی‌کند.':'The checklist is optional. Renaming or ticking materials never resets weaving progress.'}</p>
          </div>}

          {stage === 'weave' && <div className="stage-card stage-weave">
            <span className="studio-eyebrow">{lang==='fa'?'مرحله ۳ · بافت':'STAGE 3 · WEAVE'}</span>
            <h2>{proj.progress.done ? t('finished') : proj.progress.knot > 0 ? (lang==='fa'?`از گره ${n(proj.progress.knot+1)} ادامه بده.`:`Pick up at knot ${n(proj.progress.knot+1)}.`) : (lang==='fa'?'آماده اولین گره‌ای.':'Ready for your first knot.')}</h2>
            <p>{lang==='fa'?`${n(proj.progress.knot)} از ${n(plan.knots.length)} گره تمام شده است. پیشرفت بعد از هر گره ذخیره می‌شود؛ هر وقت خواستی توقف کن.`:`${n(proj.progress.knot)} of ${n(plan.knots.length)} knots done. Progress saves after every knot, so you can leave any time.`}</p>
            <div className="weave-progress-card"><div className="bar"><i style={{width:pct+'%'}}/></div><b dir="ltr">{n(pct)}% · {n(proj.progress.knot)} / {n(plan.knots.length)}</b></div>
            <div className="stage-actions">
              <Btn kind="primary" block icon="spool" onClick={startWeaving} data-testid="start-weaving">{proj.progress.done ? t('reviewWeaving') : proj.progress.knot > 0 ? t('continueWeaving', { p: pct }) : t('startWeaving')}</Btn>
              <div className="row-gap stage-inline-actions">
                <Btn small kind="ghost" onClick={() => setStageView('prepare')}>{lang==='fa'?'نخ‌ها و آماده‌سازی':'Materials & setup'}</Btn>
                <Btn small kind="ghost" onClick={() => setCalOpen(true)}>{t('calibrate')}</Btn>
              </div>
            </div>
            <p className="guided-safe-note"><Icon name="check" size={15}/> {lang==='fa'?'ویرایش طرح پیشرفت را نگه می‌دارد؛ تغییر عرض یا تنظیمات پایه اول اجازه می‌گیرد.':'Editing the pattern keeps progress; width or base-setting changes ask before resetting.'}</p>
          </div>}

          {stage === 'complete' && <div className="stage-card stage-complete">
            <span className="studio-eyebrow">{lang==='fa'?'مرحله ۴ · تمام':'STAGE 4 · COMPLETE'}</span>
            <h2>{lang==='fa'?'بافتی‌اش!':'You wove it!'}</h2>
            <p>{lang==='fa'?'همه گره‌ها در این پروژه ذخیره شده‌اند. هر وقت خواستی مرور کن یا دستبند بعدی را شروع کن.':'All knots are saved in this project. Review it any time or start your next bracelet.'}</p>
            <div className="project-summary-rows">
              <div><span>{lang==='fa'?'گره‌های زده‌شده':'Knots tied'}</span><b dir="ltr">{n(plan.knots.length)} / {n(plan.knots.length)}</b></div>
              <div><span>{lang==='fa'?'اندازه':'Size'}</span><b dir="ltr">{n(d.spec.achievableWidthCm,1)} × {n(d.spec.wovenLengthCm,1)} cm</b></div>
            </div>
            <div className="stage-actions">
              <Btn kind="primary" block icon="spool" onClick={startWeaving} data-testid="start-weaving">{t('reviewWeaving')}</Btn>
              <Btn kind="ghost" block icon="plus" onClick={() => go('create')}>{lang==='fa'?'دستبند جدید':'Start a new bracelet'}</Btn>
            </div>
          </div>}
        </section>
      </div>

      {d.issues.length === 0 ? (
        <div className="ok-line"><Icon name="check" size={18} /> {t('validated', { k: meas.knots, r: meas.rows })}</div>
      ) : (
        <div className="notice warn">{t('engineIssue')} ({d.issues[0].msg})</div>
      )}
      {comp.extended && <div className="notice"><Icon name="alert" /><p>{t('extendedNote', { r: comp.motifRows })}</p></div>}
      {d.detail.level !== 'ok' && (
        <div className={`notice ${d.detail.level === 'too-detailed' ? 'warn' : ''}`}><Icon name="alert" /><div><b>{d.detail.level === 'too-detailed' ? t('tooDetailed') : t('busyDesign')}</b><p>{t('detailSuggest', { a: plan.cols + 4, b: plan.cols + 8 })}</p></div></div>
      )}

      <Btn block data-testid="project-details" aria-expanded={showDetails} onClick={()=>setShowDetails(v=>!v)}>{lang==='fa'?'تنظیمات، نقشه و خروجی‌ها (پیشرفته)':'Advanced settings, pattern & exports'}</Btn>
      <div hidden={!showDetails}>
      <section className="stats">
        <Stat label={t('widthLabel')} value={`${n(d.spec.achievableWidthCm, 1)} ${t('cm')}`} hint={lang==='fa'?`درخواستی ${n(d.spec.requestedWidthCm,1)} cm`:`requested ${n(d.spec.requestedWidthCm,1)} cm`} />
        <Stat label={t('lengthLabel')} value={`${n(d.spec.wovenLengthCm, 1)} ${t('cm')}`} hint={t('targetX', { x: n(d.spec.requestedLengthCm, 1) })} />
        <Stat label={t('rowsLabel')} value={n(meas.rows)} />
        <Stat label={t('knotsLabel')} value={n(meas.knots)} />
        <Stat label={t('colorChanges')} value={n(meas.colorChanges)} />
        <Stat label={t('timeLabel')} value={`${fmtMinutes(meas.minutesLow, lang)}–${fmtMinutes(meas.minutesHigh, lang)}`} hint={t('estimate')} />
        <Stat label={t('difficulty')} value={<Badge level={meas.difficulty} />} />
        <Stat label={t('totalThread')} value={`${n(meas.totalThreadM, 1)} ${t('m')}`} hint={t('estimate')} />
      </section>

      <details className="card spec-details" data-testid="project-spec">
        <summary>{lang==='fa'?'مشخصات فیزیکی کامل':'Full physical specifications'}</summary>
        <div className="spec-source">{d.spec.estimated?(lang==='fa'?'تخمینی؛ با نمونه کالیبره نشده است.':'Estimated; not calibrated with a sample.'):(lang==='fa'?'بر اساس نمونه بافته‌شده شما.':'Using your woven-sample calibration.')} <Btn small kind="ghost" icon="ruler" onClick={() => setCalOpen(true)}>{t('calibrate')}</Btn></div>
        <div className="studio-measures spec-measures">{[{l:lang==='fa'?'دور مچ':'Wrist circumference',v:n(d.spec.wristCm,1)+' cm'},{l:lang==='fa'?'لقی انتخابی':'Fit allowance',v:n(d.spec.easeCm,1)+' cm'},{l:lang==='fa'?'دور قابل پوشیدن':'Wearable circumference',v:n(d.spec.wearableCircumferenceCm,1)+' cm'},{l:lang==='fa'?'عرض درخواستی':'Requested width',v:n(d.spec.requestedWidthCm,1)+' cm'},{l:lang==='fa'?'عرض قابل ساخت':'Achievable width',v:n(d.spec.achievableWidthCm,1)+' cm'},{l:t('baseStrings'),v:n(d.spec.baseStrings)},{l:lang==='fa'?'طول درخواستی':'Requested woven length',v:n(d.spec.requestedLengthCm,1)+' cm'},{l:lang==='fa'?'حداقل طول نقش':'Minimum motif length',v:n(d.spec.minimumMotifLengthCm,1)+' cm'},{l:lang==='fa'?'طول واقعی بافت':'Actual woven length',v:n(d.spec.wovenLengthCm,1)+' cm'},{l:lang==='fa'?'عرض نقش':'Motif width',v:n(d.spec.motifWidthCm,1)+' cm'},{l:lang==='fa'?'طول نقش':'Motif length',v:n(d.spec.motifLengthCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه قبل':'Background before',v:n(d.spec.backgroundBeforeCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه بعد':'Background after',v:n(d.spec.backgroundAfterCm,1)+' cm'},{l:lang==='fa'?'تکرار نقش':'Motif repeats',v:n(d.spec.repeatCount)},{l:lang==='fa'?'فاصله بسته شدن':'Closure gap',v:n(Math.abs(d.spec.closureGapCm),1)+' cm'+(d.spec.closureGapCm<0?' '+(lang==='fa'?'همپوشانی':'overlap'):'')},{l:lang==='fa'?'دنباله بند (تخمینی)':'Loose ties (estimated)',v:n(d.spec.closureTieCm,1)+' cm'},{l:lang==='fa'?'طول کل خوابیده':'Total laid-flat length',v:n(d.spec.totalFlatLengthCm,1)+' cm'},{l:lang==='fa'?'رج و گره':'Rows & knots',v:n(d.spec.rows)+' / '+n(d.spec.knots)},{l:lang==='fa'?'مصرف تخمینی':'Estimated consumption',v:n(meas.totalThreadM,2)+' m'},{l:lang==='fa'?'برش عملی':'Practical cutting total',v:n(meas.practicalTotalCm/100,2)+' m'},{l:lang==='fa'?'اضافه اتصال':'Join allowance',v:n(meas.joinAllowanceCm)+' cm'}].map(v=><span key={v.l}>{v.l}<b>{v.v}</b></span>)}</div>
        <p className="muted small">{lang==='fa'?'طول کل خوابیده شامل دنباله بندها است؛ طول برش نخ جداگانه در فهرست مواد آمده است.':'Total laid-flat length includes the tie tails; thread-cutting lengths are listed separately under materials.'}</p>
      </details>

      <section className="card">
        <div className="card-head">
          <h3>{t('materials')}</h3>
          <Btn small kind="ghost" icon="ruler" onClick={() => setCalOpen(true)}>{t('calibrate')}</Btn>
        </div>
        <ul className="thread-list">
          {meas.threads.map((th, i) => (
            <li key={i}>
              <ColorDot hex={plan.palette[th.color]} letter={th.role === 'base' ? '|' : letter(th.color)} />
              <span className="grow">{threadLabel(th)}<small className="d-block muted">{th.role === 'leading'
                ? (th.pieces > 1
                  ? (lang === 'fa' ? `مصرف تخمینی ${n(th.lengthCm)} cm · برش عملی ${n(th.pieces)} × ${n(th.practicalStartCm)} cm (شامل ${n(th.joinAllowanceCm)} cm اضافه اتصال)` : `estimated ${n(th.lengthCm)} cm · practical start ${n(th.pieces)} × ${n(th.practicalStartCm)} cm (includes ${n(th.joinAllowanceCm)} cm join allowance)`)
                  : (lang === 'fa' ? `مصرف تخمینی ${n(th.lengthCm)} cm · برش عملی یک تکه ${n(th.practicalStartCm)} cm` : `estimated ${n(th.lengthCm)} cm · practical cut one piece ${n(th.practicalStartCm)} cm`))
                : (lang === 'fa' ? `برش عملی برای هر نخ ${n(th.practicalStartCm)} cm (مصرف تخمینی ${n(th.lengthCm)} cm)` : `practical cut ${n(th.practicalStartCm)} cm per string (estimated need ${n(th.lengthCm)} cm)`)}</small></span>
              <b dir="ltr">{n(th.count)} × {th.role === 'leading' && th.pieces > 1 ? `${n(th.pieces)} × ${n(th.practicalStartCm)}` : n(th.practicalStartCm)} {t('cm')}</b>
            </li>
          ))}
        </ul>
        <p className="muted small">{t('materialsNote')}</p>
        <div className="thread-join-tip"><b>{lang === 'fa' ? 'نخ گره‌زن بلندتر از ۲ متر' : 'Working thread longer than 2 m'}</b><p>{lang === 'fa' ? 'تکه‌های حدود ۲ متری ببر. وقتی ۱۵ سانتی‌متر ماند، تکه جدید را با ۶ سانتی‌متر هم‌پوشانی پشت کار وصل کن و دنباله‌ها را زیر گره‌های بعدی پنهان کن.' : 'Cut pieces of about 2 m. When about 15 cm remains, join the next piece at the back with a 6 cm overlap and hide the tails under the next knots.'}</p></div>
      </section>

      <section className="card">
        <h3>{t('customize')}</h3>
        <Stepper label={t('wrist')} value={b.wristCm} min={10} max={26} step={0.5} unit={t('cm')} onChange={(v) => setB({ wristCm: v })} />
        <Stepper label={lang==='fa'?'لقی اضافه':'Fit allowance'} value={b.fitAllowanceCm ?? 1} min={0} max={4} step={0.5} unit={t('cm')} onChange={(v) => setB({ fitAllowanceCm: v })} />
        <Seg value={b.lengthMode} onChange={(v) => setB({ lengthMode: v, wovenLengthCm: Math.round(target * 2) / 2 })} options={[{ v: 'auto', l: t('lengthAuto') }, { v: 'manual', l: t('lengthManual') }]} label={t('lengthLabel')} />
        {b.lengthMode === 'manual' && <Stepper label={t('wovenLength')} value={b.wovenLengthCm} min={3} max={40} step={0.5} unit={t('cm')} onChange={(v) => setB({ wovenLengthCm: v })} />}
        <label className="field-label">{t('threadThickness')}</label>
        <Seg value={b.thread} onChange={(v) => setB({ thread: v })} options={[{ v: 'fine', l: t('fine') }, { v: 'standard', l: t('standard') }, { v: 'thick', l: t('thick') }]} />
        <label className="field-label">{t('tension')}</label>
        <Seg value={b.tension} onChange={(v) => setB({ tension: v })} options={[{ v: 'loose', l: t('loose') }, { v: 'normal', l: t('normal') }, { v: 'tight', l: t('tight') }]} />
        <label className="field-label">{t('layout')}</label>
        <Seg value={b.layout} onChange={(v) => setB({ layout: v })} options={[{ v: 'repeat', l: t('repeating') }, { v: 'single', l: t('singleMotif') }]} />
        {b.layout === 'repeat' && <Stepper label={t('repeatGap')} value={b.repeatGap} min={0} max={12} onChange={(v) => setB({ repeatGap: v })} />}
        <label className="field-label">{t('orientation')}</label>
        <Seg value={b.orientation} onChange={(v) => setB({ orientation: v })} options={[{ v: 'horizontal', l: t('horizontal') }, { v: 'vertical', l: t('vertical') }]} />
        <p className="muted small">{t('orientationNote', { n: b.orientation === 'horizontal' ? proj.motif.h : proj.motif.w })}</p>
        <label className="field-label">{t('closure')}</label>
        <Seg value={b.closure} onChange={(v) => setB({ closure: v })} options={[{ v: 'braids', l: t('closureBraids') }, { v: 'loop', l: t('closureLoop') }, { v: 'sliding', l: t('closureSliding') }]} />
        <Toggle label={t('straightEdges')} hint={t('straightEdgesHint')} value={b.straightEdges} onChange={(v) => setB({ straightEdges: v })} />
        <label className="field-label">{t('carryMode')}</label>
        <Seg value={b.carry} onChange={(v) => setB({ carry: v })} options={[{ v: 'inside', l: t('carryInside') }, { v: 'float', l: t('carryFloat') }]} />
        <p className="muted small">{b.carry === 'inside' ? t('carryInsideHint') : t('carryFloatHint')}</p>
        {b.carry==='float' && <>
          <Toggle label={lang==='fa'?'تعویض رنگ آلفای تخت (آزمایشی)':'Flat Alpha colour switches (experimental)'} value={b.colorSwitch==='flat'} onChange={v=>setB({colorSwitch:v?'flat':'regular'})} />
          <p className="muted small">{lang==='fa'?'نخ رنگ قبلی بین دو نیم‌گره قرار می‌گیرد. در لبه‌ها تعویض معمولی انجام می‌شود. هنوز با بافت فیزیکی تأیید نشده است.':'The old thread is trapped between the two half-hitches; edge switches stay regular. Not yet physically validated.'}</p>
          <Btn small kind="ghost" onClick={()=>go('learn/flatalpha')}>{lang==='fa'?'آموزش تکنیک':'Learn the technique'}</Btn>
        </>}
        {meas.maxFloat > 6 && b.carry === 'float' && <div className="notice warn small">{t('longFloats', { n: meas.maxFloat })}</div>}
        <Toggle label={t('introduceWhenNeeded')} hint={t('introduceHint')} value={b.introduceWhenNeeded} onChange={(v) => setB({ introduceWhenNeeded: v })} />
        <label className="field-label">{t('baseColor')}</label>
        <div className="palette-bar">
          {proj.motif.palette.map((h, i) => (
            <button key={i} className={`pal-chip ${b.baseColor === i ? 'on' : ''}`} style={{ background: h }} aria-label={h} onClick={() => setB({ baseColor: i })} />
          ))}
        </div>
        <p className="muted small">{t('baseColorHint')}</p>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>{t('patternGrid')}</h3>
          <Btn small kind="ghost" icon="rows" onClick={() => setRowsOpen(!rowsOpen)}>{rowsOpen ? t('hideRows') : t('writtenRows')}</Btn>
        </div>
        <p className="muted small">{t('gridLegend')}</p>
        <div className="pattern-scroll" dir="ltr"><CanvasView canvas={gridCanvas} alt={t('patternGrid')} /></div>
        {rowsOpen && (
          <ol className="row-list" dir="ltr">
            {Array.from({ length: plan.rows }, (_, i) => (
              <li key={i}><b>{n(i + 1)}</b> <code>{rowSummary(plan, i + 1, lang)}</code></li>
            ))}
          </ol>
        )}
      </section>

      <section className="card">
        <h3>{t('export')}</h3>
        <div className="actions-grid">
          <Btn icon="print" onClick={exportPdf} disabled={busy === 'pdf'} data-testid="export-pdf">{busy === 'pdf' ? t('working') : t('exportPdf')}</Btn>
          <Btn icon="image" onClick={exportPatternPng}>{t('exportPatternPng')}</Btn>
          <Btn icon="file" onClick={exportJson}>{t('exportJson')}</Btn>
        </div>
      </section>

      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title={proj.name}>
        <div className="menu-list">
          <Btn block icon="copy" onClick={async () => { const c = newProject(proj.name + ' ' + t('copySuffix'), structuredClone(proj.motif), { builtinId: proj.builtinId, imageId: proj.imageId, manualEdited: proj.manualEdited, sourceConversion: proj.sourceConversion ? structuredClone(proj.sourceConversion) : undefined, editMaster: proj.editMaster ? structuredClone(proj.editMaster) : undefined, stage: proj.sourceConversion ? 'prepare' : 'design' }, proj.bracelet); const s = await saveProject(c); try { const srcBlob = await getKV<Blob>('project-source:' + proj.id); if (srcBlob) await setKV('project-source:' + s.id, srcBlob); } catch { /* older project */ } setMenu(false); go(`project/${s.id}`); }}>{t('duplicate')}</Btn>
          <Btn block icon="replay" onClick={() => { void saveProject({ ...proj, status: 'design', stage: 'prepare', progress: { knot: 0, action: 0, hitchPhase: 0, done: false, seconds: 0, updatedAt: Date.now() } }, { thumb: false }); setStageView('prepare'); setMenu(false); }}>{t('resetProgress')}</Btn>
          <label className="field-label">{t('rename')}</label>
          <input className="name-input" defaultValue={proj.name} onBlur={(e) => e.target.value.trim() && saveProject({ ...proj, name: e.target.value.trim() }, { thumb: false })} />
          <Btn block kind="danger" icon="trash" onClick={async () => { if (confirmDelete()) { void deleteKV('project-source:' + proj.id).catch(() => {}); await removeProject(proj.id); go('projects'); } }}>{t('delete')}</Btn>
        </div>
      </Sheet>

      <CalibrationSheet open={calOpen} onClose={() => setCalOpen(false)} thread={b.thread} widthCm={d.spec.requestedWidthCm} />
      {fitOpen && <WristFit motif={proj.motif} bracelet={b} calibration={settings.calibration} widthChoices={fitWidthChoices ?? []} makeWidthChoice={fitWidthChoices ? makeProjectWidth : undefined} currentStrings={plan.cols} onClose={() => setFitOpen(false)} onApplyWrist={(v) => { setB({ wristCm: v }); setFitOpen(false); }} onApplyWidth={applyWidth} />}
      {actualOpen && <ActualSize motif={proj.motif} bracelet={b} calibration={settings.calibration} onClose={() => setActualOpen(false)} />}
    </div>
  );

  function confirmDelete() {
    return window.confirm(t('confirmDelete'));
  }
}

export function CalibrationSheet({ open, onClose, thread, widthCm }: { open: boolean; onClose: () => void; thread: ThreadSize; widthCm?: number }) {
  const { t, n, settings, setSettings, toast, lang } = useStore();
  const fa = lang === 'fa';
  const [targetThread, setTargetThread] = useState<ThreadSize>(thread);
  const cal = settings.calibration[targetThread];
  const initialSample = (c: typeof cal) => ({ rows: 10, lengthCm: +(10 * c.rowH).toFixed(1), knotsWide: 10, widthCm: +(10 * c.knotW).toFixed(1), knotsTied: 0, threadUsedCm: 0 });
  const [s, setS] = useState(initialSample(cal));
  useEffect(() => {
    if (open) {
      setTargetThread(thread);
      setS(initialSample(settings.calibration[thread]));
    }
  }, [open, thread]);
  const switchThread = (v: ThreadSize) => {
    setTargetThread(v);
    setS(initialSample(settings.calibration[v]));
  };
  const sampleKnot = s.knotsWide > 0 && s.widthCm > 0 ? s.widthCm / s.knotsWide : cal.knotW;
  const sampleRow = s.rows > 0 && s.lengthCm > 0 ? s.lengthCm / s.rows : cal.rowH;
  const targetWidth = widthCm && widthCm > 0 ? widthCm : 2.4;
  const currentStrings = stringsForWidth(targetWidth, cal.knotW);
  const sampleStrings = stringsForWidth(targetWidth, sampleKnot);
  const densityText = sampleStrings > currentStrings
    ? (fa
      ? `با این نمونه، در عرض ${n(targetWidth, 1)} سانتی‌متر ${n(sampleStrings)} نخ پایه جا می‌شود (به‌جای ${n(currentStrings)} نخ). گره‌های کوچک‌تر می‌توانند ستون‌های بیشتری از طرح را در همان عرض فیزیکی نگه دارند.`
      : `With this sample, ${n(targetWidth, 1)} cm fits ${n(sampleStrings)} base strings instead of ${n(currentStrings)}. Smaller knots can carry more pattern columns in the same physical width.`)
    : sampleStrings < currentStrings
      ? (fa
        ? `با این نمونه، در عرض ${n(targetWidth, 1)} سانتی‌متر ${n(sampleStrings)} نخ پایه جا می‌شود (به‌جای ${n(currentStrings)} نخ). ستون‌های کمتری برای جزئیات طرح در همان عرض داری.`
        : `With this sample, ${n(targetWidth, 1)} cm fits ${n(sampleStrings)} base strings instead of ${n(currentStrings)}. That gives fewer pattern columns of detail at the same width.`)
      : (fa
        ? `در عرض ${n(targetWidth, 1)} سانتی‌متر هنوز ${n(sampleStrings)} نخ پایه جا می‌شود؛ تعداد ستون‌های طرح عوض نمی‌شود، ولی اندازه‌های فیزیکی و طول نخ دقیق‌تر می‌شوند.`
        : `At ${n(targetWidth, 1)} cm this still fits ${n(sampleStrings)} base strings; the pattern column count is unchanged, but physical size and thread estimates become more accurate.`);
  return (
    <Sheet open={open} onClose={onClose} title={t('calibrateTitle')}>
      <p className="muted small">{t('calibrateIntro')}</p>
      <div className="cal-thread-pick">
        <span className="field-label">{fa ? 'کدام ضخامت نخ را کالیبره می‌کنی؟' : 'Which thread thickness are you calibrating?'}</span>
        <Seg value={targetThread} onChange={switchThread} options={[{ v: 'fine', l: fa ? 'نازک' : 'Fine' }, { v: 'standard', l: fa ? 'متوسط' : 'Standard' }, { v: 'thick', l: fa ? 'ضخیم' : 'Thick' }]} label={fa ? 'ضخامت نخ' : 'Thread thickness'} />
      </div>
      <svg className="cal-sample" data-testid="calibration-sample" viewBox="0 0 360 178" role="img" aria-label={fa ? 'نمونه کوچک بافته‌شده برای اندازه‌گیری عرض گره و طول رج' : 'Small woven sample for measuring knot width and row height'}>
        <defs>
          <marker id="cal-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="var(--ink-3,#6b5a4c)" />
          </marker>
        </defs>
        <rect x="76" y="34" width="176" height="108" rx="7" fill="var(--surface-2,#f3ead8)" stroke="var(--line,#d8c8b8)" />
        {Array.from({ length: 6 }, (_, y) => Array.from({ length: 10 }, (_, x) => (
          <g key={`${x}-${y}`}>
            <rect x={82 + x * 16.6} y={40 + y * 16.6} width="13" height="13" rx="3"
              fill={(x + y) % 2 ? 'var(--accent,#9b5332)' : 'var(--accent-soft,#ead8c8)'}
              stroke="var(--accent,#9b5332)" strokeWidth=".8" />
          </g>
        )))}
        <path d="M76 24 H252" stroke="var(--ink-3,#6b5a4c)" strokeWidth="1.2" markerStart="url(#cal-arrow)" markerEnd="url(#cal-arrow)" />
        <text x="164" y="17" textAnchor="middle" className="planner-diagram-text">{n(s.knotsWide)} {fa ? 'گره' : 'knots'} = {n(s.widthCm, 1)} cm</text>
        <path d="M268 34 V142" stroke="var(--ink-3,#6b5a4c)" strokeWidth="1.2" markerStart="url(#cal-arrow)" markerEnd="url(#cal-arrow)" />
        <text x="318" y="76" textAnchor="middle" className="planner-diagram-text">{n(s.rows)} {fa ? 'رج' : 'rows'}</text>
        <text x="318" y="94" textAnchor="middle" className="planner-diagram-sub">{n(s.lengthCm, 1)} cm</text>
        <text x="164" y="166" textAnchor="middle" className="planner-diagram-sub">
          {fa ? `اندازه هر گره: ${n(sampleKnot * 10, 2)} × ${n(sampleRow * 10, 2)} mm` : `One knot: ${n(sampleKnot * 10, 2)} × ${n(sampleRow * 10, 2)} mm`}
        </text>
      </svg>
      <div className="cal-density" data-testid="calibration-density-note">
        <p>{densityText}</p>
        <p className="muted small" data-testid="calibration-density-caveat">{fa
          ? 'نخ نازک‌تر به‌خودی‌خود گره کوچک‌تر یا طرح خواناتر نمی‌سازد؛ کشش، جنس نخ و روش بافت هم مهم‌اند. با نمونه واقعی خودت کالیبره کن.'
          : 'Thinner thread does not automatically guarantee a smaller knot or a more recognizable pattern: tension, thread material and technique also matter. Calibrate with your own real sample.'}</p>
      </div>
      <ol className="cal-steps">
        <li>{fa ? 'با همان نخ دستبند، یک نمونه کوچک بباف (مثلاً حدود ۱۱ نخ پایه و ۱۰ ردیف) و انتهای آن را محکم کن.' : 'With the thread you will use, weave a small sample (for example about 11 base strings and 10 rows) and secure the ends.'}</li>
        <li>{fa ? 'عرض چند گره کامل کنار هم و طول چند ردیف را بدون دنباله‌ها اندازه بگیر.' : 'Measure the width across a whole number of knots and the length of a whole number of rows, excluding tails.'}</li>
        <li>{fa ? 'اگر می‌توانی، ۲۰ گره با یک نخ بزن و مقدار نخی که مصرف شد را اندازه بگیر.' : 'If you can, tie 20 knots with one working thread and measure how much thread it used.'}</li>
        <li>{fa ? 'اعداد را وارد کن؛ اندازه گره، طول رج و مصرف نخ به‌روز می‌شود.' : 'Enter the numbers; knot width, row height and thread use update below.'}</li>
      </ol>
      <div className="cal-now">
        <span>{t('knotSize')}: <b dir="ltr">{n(cal.knotW * 10, 2)} × {n(cal.rowH * 10, 2)} mm</b></span>
        <span>{t('threadPerKnot')}: <b dir="ltr">{n(cal.tiePerKnot, 2)} {t('cm')}</b></span>
      </div>
      <div className="cal-live">{fa ? 'پس از ذخیره' : 'After saving'}: <b dir="ltr">{n(sampleKnot * 10, 2)} × {n(sampleRow * 10, 2)} mm</b></div>
      <Stepper label={t('sampleRows')} value={s.rows} min={4} max={200} onChange={(v) => setS({ ...s, rows: v })} />
      <Stepper label={t('sampleLength')} value={s.lengthCm} min={0.5} max={60} step={0.1} unit={t('cm')} onChange={(v) => setS({ ...s, lengthCm: v })} />
      <Stepper label={t('sampleKnotsWide')} value={s.knotsWide} min={2} max={60} onChange={(v) => setS({ ...s, knotsWide: v })} />
      <Stepper label={t('sampleWidth')} value={s.widthCm} min={0.3} max={20} step={0.1} unit={t('cm')} onChange={(v) => setS({ ...s, widthCm: v })} />
      <Stepper label={t('sampleKnotsTied')} value={s.knotsTied} min={0} max={2000} step={10} onChange={(v) => setS({ ...s, knotsTied: v })} />
      <Stepper label={t('sampleThreadUsed')} value={s.threadUsedCm} min={0} max={2000} step={5} unit={t('cm')} onChange={(v) => setS({ ...s, threadUsedCm: v })} />
      <div className="row-gap">
        <Btn kind="primary" onClick={() => { setSettings({ calibration: { ...settings.calibration, [targetThread]: calibrateFromSample(cal, s) } }); toast(t('calibrated')); onClose(); }}>{t('saveCalibration')}</Btn>
        <Btn kind="ghost" onClick={async () => { const { DEFAULT_CALIBRATION } = await import('../core/compose'); setSettings({ calibration: { ...settings.calibration, [targetThread]: DEFAULT_CALIBRATION[targetThread] } }); onClose(); }}>{t('resetDefaults')}</Btn>
      </div>
    </Sheet>
  );
}

export const _u = [Slider];
