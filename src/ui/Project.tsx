import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {getKV,setKV,getImage} from '../core/storage';
import * as ip from '../core/imageproc';
import {profileSource} from '../core/source-profile';
import {dimsForStrings,widthOption} from '../core/detail-check';
import {resampleEdited} from '../core/gridops';
import { useStore, derive, go, newProject } from './store';
import { Btn, Header, IconBtn, Seg, Slider, Stepper, Toggle, Sheet, Stat, Badge, BraceletPreview, CanvasView, ColorDot } from './components';
import { Icon } from './icons';
import type { BraceletSettings, Project } from '../core/types';
import { fmtMinutes, calibrateFromSample } from '../core/calc';
import { drawPatternGrid, patternPNG, buildPDF, exportProjectsJSON } from '../core/exports';
import { rowSummary, letter } from '../core/instructions';
import { downloadBlob, canvasToBlob } from '../core/render';
import { colorName } from '../core/color';
import { wovenLength } from '../core/compose';
import { WristFit } from './WristFit';
import { ActualSize } from './ActualSize';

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
    if (!proj.imageId) return;
    getImage(proj.imageId).then(async (img) => {
      if (!alive || !img) return;
      try {
        const canvas = await ip.loadImage(img.blob);
        if (alive) setSource(canvas);
      } catch { /* width preview falls back to resampling */ }
    });
    return () => { alive = false; };
  }, [proj.imageId]);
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
    if (source && !proj.manualEdited) {
      try {
        const frame = ip.defaultFrame();
        const prof = profileSource(source);
        const target = dimsForStrings(source, { frame }, b.orientation, strings, d.aspect);
        const saved = proj.sourceConversion;
        const savedParams = saved && saved.params && typeof saved.params === 'object' ? saved.params as Record<string, unknown> : null;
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
    const A = proj.motif.w / Math.max(1, proj.motif.h);
    const w = b.orientation === 'vertical' ? strings : Math.max(4, Math.round((A * strings) / d.aspect));
    const h = b.orientation === 'vertical' ? Math.max(4, Math.round((strings / A) * d.aspect)) : strings;
    return { strings, widthCm, motif: resampleEdited(proj.motif, w, h), resampled: true };
  }, [source, proj.manualEdited, proj.motif, proj.sourceConversion, b.orientation, d.cal.knotW, d.aspect]);
  const applyWidth = async (choice: { strings: number; widthCm: number; motif: Project['motif']; resampled?: boolean }) => {
    const progress = proj.progress.knot > 0 || (proj.progress.action ?? 0) > 0 || proj.progress.done;
    if (progress && !window.confirm(lang === 'fa' ? 'تغییر عرض، الگو را عوض می‌کند و پیشرفت بافت را از ابتدا شروع می‌کند. ادامه می‌دهید؟' : 'Changing width replaces the pattern and restarts weaving progress. Continue?')) return;
    await saveProject({
      ...proj,
      motif: choice.motif,
      manualEdited: proj.manualEdited || !!choice.resampled,
      status: progress ? 'design' : proj.status,
      bracelet: { ...b, widthRequestCm: choice.widthCm, baseColor: Math.min(b.baseColor, choice.motif.palette.length - 1) },
      progress: progress ? { knot: 0, action: 0, done: false, seconds: 0, updatedAt: Date.now() } : proj.progress,
    });
    setFitOpen(false);
  };
  const setB = (patch: Partial<BraceletSettings>) => {
    if(proj.progress.knot>0||(proj.progress.action??0)>0||proj.progress.done){
      if(!window.confirm(lang==='fa'?'تغییر تنظیمات بافت را از ابتدا شروع می‌کند. مطمئن هستید؟':'Changing the pattern settings resets weaving progress. Continue?'))return;
      return saveProject({...proj,bracelet:{...b,...patch},status:'design',progress:{knot:0,action:0,done:false,seconds:0,updatedAt:Date.now()}});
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
      [lang==='fa'?'دور قابل پوشیدن':'Wearable', `${n(d.spec.wearableCircumferenceCm, 1)} ${t('cm')}`],
      [lang==='fa'?'فاصله بسته شدن':'Closure gap', `${n(Math.abs(d.spec.closureGapCm), 1)} ${t('cm')}`],
      [lang==='fa'?'طول کل خوابیده':'Total laid-flat', `${n(d.spec.totalFlatLengthCm, 1)} ${t('cm')}`],
      [t('rowsLabel'), n(meas.rows)],
      [t('knotsLabel'), n(meas.knots)],
      [t('baseStrings'), n(meas.baseStrings)],
      [t('difficulty'), t(meas.difficulty)],
      [t('timeLabel'), `${fmtMinutes(meas.minutesLow, lang)} – ${fmtMinutes(meas.minutesHigh, lang)}`],
      [t('technique'), `${b.straightEdges ? t('straightEdges') : t('normalEdges')} · ${b.carry === 'inside' ? t('carryInside') : t('carryFloat')}${plan.colorSwitch==='flat'?' · Flat Alpha':''}`],
    ] as [string, string][],
    threadsTitle: t('materials'),
    threads: meas.threads.map((th) => [plan.palette[th.color], threadLabel(th), `${n(th.count)} × ${n(th.lengthCm)} ${t('cm')}${th.role === 'leading' && th.pieces > 1 ? ` (${th.pieces} × ${th.practicalStartCm} cm starts)` : ''}`] as [string, string, string]),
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

      <BraceletPreview grid={comp.grid} plan={plan} aspect={d.aspect} closure={b.closure} baseColor={plan.palette[plan.baseColor]} name={proj.name} />

      <section className="project-hub card" data-testid="project-hub">
        <div className="project-hub-copy">
          <span className="studio-eyebrow">{proj.progress.done ? 'COMPLETED' : started ? 'IN PROGRESS' : 'READY TO WEAVE'}</span>
          <h2>{proj.progress.done ? t('finished') : started ? (lang==='fa'?'ادامه بافت':'Continue weaving') : (lang==='fa'?'شروع بافت':'Start weaving')}</h2>
          {started || proj.progress.done ? <><div className="bar"><i style={{width:pct+'%'}}/></div><small className="muted">{n(pct)}% · {n(proj.progress.knot)} / {n(plan.knots.length)} {lang==='fa'?'گره':'knots'}</small></> : <p>{lang==='fa'?'نخ‌ها را آماده کن و اولین گره را با مربی بزن.':'Prepare your threads and tie the first knot with the coach.'}</p>}
        </div>
        <Btn kind="primary" icon="spool" block onClick={async () => { if (proj.status === 'design') await saveProject({ ...proj, status: 'weaving' }, { thumb: false }); go(`weave/${proj.id}`); }} data-testid="start-weaving">
          {proj.progress.done ? t('reviewWeaving') : started ? t('continueWeaving', { p: pct }) : t('startWeaving')}
        </Btn>
        <div className="project-hub-tools">
          <Btn small icon="ruler" onClick={() => setFitOpen(true)} data-testid="project-fit">{lang==='fa'?'روی مچ ببین':'Preview on wrist'}</Btn>
          <Btn small icon="print" onClick={() => setActualOpen(true)} data-testid="project-actual-size">{lang==='fa'?'اندازه واقعی':'Actual size'}</Btn>
        </div>
      </section>
      <section className="card studio-prepare">
        <span className="studio-eyebrow">{lang==='fa'?'پیش از اولین گره':'BEFORE THE FIRST KNOT'}</span>
        <h2>{lang==='fa'?'۱. نخ‌ها را آماده کن':'1. Prepare your threads'}</h2><p>{lang==='fa'?'نخ پایه ثابت است؛ نخ رنگی جداگانه دور آن گره می‌زند.':'Base strings stay fixed; separate working threads tie around them.'}</p>
        <p className="muted small">{lang==='fa'?'طول‌ها تخمینی‌اند. نخ‌ها را با توجه به کشش و ضخامت واقعی کمی بلندتر ببرید.':'Lengths are estimates. Allow extra for your actual tension and thread thickness.'}</p>
        <div className="mono-estimate"><span><b>{n(meas.widthCm,1)}</b> {t('cm')}</span><span><b>{n(meas.baseStrings)}</b> {t('baseStrings')}</span><span><b>{fmtMinutes(meas.minutesLow,lang)}–{fmtMinutes(meas.minutesHigh,lang)}</b></span></div>
        <div className="studio-check-progress"><small>{n(prepared.length)} / {n(meas.threads.length+2)} {lang==='fa'?'آماده':'ready'}</small><div className="bar"><i style={{width:100*prepared.length/(meas.threads.length+2)+'%'}}/></div></div>
        <div className="studio-checklist">{meas.threads.map((th,i)=><label key={i}><input type="checkbox" checked={prepared.includes('t'+i)} onChange={()=>tick('t'+i)} data-testid={'material-'+i}/><ColorDot hex={plan.palette[th.color]} letter={th.role==='base'?'|':letter(th.color)}/><span><b>{threadLabel(th)}</b><small>{th.role === 'base' ? <span dir="ltr">{n(th.count)} × {n(th.lengthCm)} {t('cm')}</span> : <><span dir="ltr">{lang === 'fa' ? `نیاز تخمینی ${n(th.lengthCm)} cm` : `est. ${n(th.lengthCm)} cm`}</span> · <span dir="ltr">{lang === 'fa' ? `شروع ${n(th.pieces)} × ${n(th.practicalStartCm)} cm` : `start ${n(th.pieces)} × ${n(th.practicalStartCm)} cm`}</span></>}</small></span></label>)}
          <label><input type="checkbox" checked={prepared.includes('tools')} onChange={()=>tick('tools')}/><Icon name="ruler"/><span>{lang==='fa'?'قیچی، متر و چسب یا تخته‌شاسی':'Scissors, ruler and tape or clipboard'}</span></label>
          <label><input type="checkbox" checked={prepared.includes('setup')} onChange={()=>tick('setup')}/><Icon name="spool"/><span>{lang==='fa'?'نخ‌های پایه را به ترتیب ثابت کرده‌ام':'Base strings secured and arranged'}</span></label>
        </div>
        <div className="prepare-summary"><span><b>{n(meas.baseStrings)}</b> {lang==='fa'?'نخ پایه':'base strings'}</span><span><b>{n(meas.leadingStrings)}</b> {lang==='fa'?'نخ گره‌زن':'working threads'}</span><span><b>{n(meas.colors)}</b> {lang==='fa'?'رنگ':'colours'}</span></div>
        <p className="muted small">{lang==='fa'?'هر رنگ گره‌زن یک نخ بلند است. اگر کلاف کوتاه‌تر بود، یک تکه جدید را پشت کار وصل کن.':'Each working colour is one long thread. If your skein is shorter, join a new piece at the back.'}</p>
        <p className="muted small">{lang==='fa'?'چک‌لیست اختیاری است؛ اگر آماده‌ای، از کارت بالا بافت را شروع یا ادامه بده.':'The checklist is optional; start or continue weaving from the card above.'}</p>
        <div className="project-design-note">
          <span>{lang==='fa'?'تغییر طرح از بافت جدا است. ویرایش الگو معمولاً پیشرفت بافت را نگه می‌دارد؛ تغییر عرض یا تنظیمات پایه فقط با تأیید تو پیشرفت را بازنشانی می‌کند.':'Design editing is separate from weaving. Editing the pattern keeps your progress; width or base-setting changes reset it only after you confirm.'}</span>
          <Btn small icon="pencil" onClick={() => go(`edit/${proj.id}`)} data-testid="project-edit-pattern">{lang==='fa'?'ویرایش طرح':'Edit design'}</Btn>
        </div>
        <div className="journey-tools"><Btn small onClick={()=>go('learn/first-knot')}>{lang==='fa'?'هیچ گره‌ای بلد نیستم':'I have never tied a knot'}</Btn><Btn small onClick={()=>go('learn/alpha-course')}>{lang==='fa'?'آشنایی با آلفا':'Learn Alpha'}</Btn><Btn small kind="ghost" onClick={()=>go('learn/prep')}>{lang==='fa'?'آماده کردن نخ‌ها':'Thread prep guide'}</Btn></div>
      </section>

      {d.issues.length === 0 ? (
        <div className="ok-line"><Icon name="check" size={18} /> {t('validated', { k: meas.knots, r: meas.rows })}</div>
      ) : (
        <div className="notice warn">{t('engineIssue')} ({d.issues[0].msg})</div>
      )}
      {comp.extended && <div className="notice"><Icon name="alert" /><p>{t('extendedNote', { r: comp.motifRows })}</p></div>}
      {d.detail.level !== 'ok' && (
        <div className={`notice ${d.detail.level === 'too-detailed' ? 'warn' : ''}`}><Icon name="alert" /><div><b>{d.detail.level === 'too-detailed' ? t('tooDetailed') : t('busyDesign')}</b><p>{t('detailSuggest', { a: plan.cols + 4, b: plan.cols + 8 })}</p></div></div>
      )}

      <Btn block data-testid="project-details" aria-expanded={showDetails} onClick={()=>setShowDetails(v=>!v)}>{lang==='fa'?'تنظیمات، نقشه و خروجی‌ها':'Settings, pattern & exports'}</Btn>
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
        <div className="studio-measures spec-measures">{[{l:lang==='fa'?'دور مچ':'Wrist circumference',v:n(d.spec.wristCm,1)+' cm'},{l:lang==='fa'?'دور قابل پوشیدن':'Wearable circumference',v:n(d.spec.wearableCircumferenceCm,1)+' cm'},{l:lang==='fa'?'عرض درخواستی':'Requested width',v:n(d.spec.requestedWidthCm,1)+' cm'},{l:lang==='fa'?'عرض قابل ساخت':'Achievable width',v:n(d.spec.achievableWidthCm,1)+' cm'},{l:t('baseStrings'),v:n(d.spec.baseStrings)},{l:lang==='fa'?'طول درخواستی':'Requested woven length',v:n(d.spec.requestedLengthCm,1)+' cm'},{l:lang==='fa'?'حداقل طول نقش':'Minimum motif length',v:n(d.spec.minimumMotifLengthCm,1)+' cm'},{l:lang==='fa'?'طول واقعی بافت':'Actual woven length',v:n(d.spec.wovenLengthCm,1)+' cm'},{l:lang==='fa'?'عرض نقش':'Motif width',v:n(d.spec.motifWidthCm,1)+' cm'},{l:lang==='fa'?'طول نقش':'Motif length',v:n(d.spec.motifLengthCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه قبل':'Background before',v:n(d.spec.backgroundBeforeCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه بعد':'Background after',v:n(d.spec.backgroundAfterCm,1)+' cm'},{l:lang==='fa'?'تکرار نقش':'Motif repeats',v:n(d.spec.repeatCount)},{l:lang==='fa'?'فاصله بسته شدن':'Closure gap',v:n(Math.abs(d.spec.closureGapCm),1)+' cm'+(d.spec.closureGapCm<0?' '+(lang==='fa'?'همپوشانی':'overlap'):'')},{l:lang==='fa'?'دنباله بند (تخمینی)':'Loose ties (estimated)',v:n(d.spec.closureTieCm,1)+' cm'},{l:lang==='fa'?'طول کل خوابیده':'Total laid-flat length',v:n(d.spec.totalFlatLengthCm,1)+' cm'},{l:lang==='fa'?'رج و گره':'Rows & knots',v:n(d.spec.rows)+' / '+n(d.spec.knots)},{l:lang==='fa'?'طول نخ کل':'Total thread to cut',v:n(d.meas.totalThreadM,1)+' m'}].map(v=><span key={v.l}>{v.l}<b>{v.v}</b></span>)}</div>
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
              <span className="grow">{threadLabel(th)}<small className="d-block muted">{th.role === 'leading' && th.pieces > 1 ? (lang === 'fa' ? `مصرف تخمینی ${n(th.lengthCm)} cm · شروع عملی ${n(th.pieces)} × ${n(th.practicalStartCm)} cm` : `estimated ${n(th.lengthCm)} cm · start ${n(th.pieces)} × ${n(th.practicalStartCm)} cm`) : (lang === 'fa' ? `مصرف تخمینی ${n(th.lengthCm)} cm` : `estimated ${n(th.lengthCm)} cm`)}</small></span>
              <b dir="ltr">{n(th.count)} × {th.role === 'leading' && th.pieces > 1 ? `${n(th.pieces)} × ${n(th.practicalStartCm)}` : n(th.lengthCm)} {t('cm')}</b>
            </li>
          ))}
        </ul>
        <p className="muted small">{t('materialsNote')}</p>
        <div className="thread-join-tip"><b>{lang === 'fa' ? 'نخ گره‌زن بلندتر از ۲ متر' : 'Working thread longer than 2 m'}</b><p>{lang === 'fa' ? 'تکه‌های حدود ۲ متری ببر. وقتی ۱۵ سانتی‌متر ماند، تکه جدید را با ۶ سانتی‌متر هم‌پوشانی پشت کار وصل کن و دنباله‌ها را زیر گره‌های بعدی پنهان کن.' : 'Cut pieces of about 2 m. When about 15 cm remains, join the next piece at the back with a 6 cm overlap and hide the tails under the next knots.'}</p></div>
      </section>

      <section className="card">
        <h3>{t('customize')}</h3>
        <Stepper label={t('wrist')} value={b.wristCm} min={10} max={26} step={0.5} unit={t('cm')} onChange={(v) => setB({ wristCm: v })} />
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
          <Btn block icon="copy" onClick={async () => { const c = newProject(proj.name + ' ' + t('copySuffix'), structuredClone(proj.motif), {}, proj.bracelet); const s = await saveProject(c); setMenu(false); go(`project/${s.id}`); }}>{t('duplicate')}</Btn>
          <Btn block icon="replay" onClick={() => { saveProject({ ...proj, status: 'design', progress: { knot: 0, done: false, seconds: 0, updatedAt: Date.now() } }, { thumb: false }); setMenu(false); }}>{t('resetProgress')}</Btn>
          <label className="field-label">{t('rename')}</label>
          <input className="name-input" defaultValue={proj.name} onBlur={(e) => e.target.value.trim() && saveProject({ ...proj, name: e.target.value.trim() }, { thumb: false })} />
          <Btn block kind="danger" icon="trash" onClick={async () => { if (confirmDelete()) { await removeProject(proj.id); go('projects'); } }}>{t('delete')}</Btn>
        </div>
      </Sheet>

      <CalibrationSheet open={calOpen} onClose={() => setCalOpen(false)} thread={b.thread} />
      {fitOpen && <WristFit motif={proj.motif} bracelet={b} calibration={settings.calibration} makeWidthChoice={makeProjectWidth} currentStrings={plan.cols} onClose={() => setFitOpen(false)} onApplyWrist={(v) => { setB({ wristCm: v }); setFitOpen(false); }} onApplyWidth={applyWidth} />}
      {actualOpen && <ActualSize motif={proj.motif} bracelet={b} calibration={settings.calibration} onClose={() => setActualOpen(false)} />}
    </div>
  );

  function confirmDelete() {
    return window.confirm(t('confirmDelete'));
  }
}

export function CalibrationSheet({ open, onClose, thread }: { open: boolean; onClose: () => void; thread: 'fine' | 'standard' | 'thick' }) {
  const { t, n, settings, setSettings, toast, lang } = useStore();
  const fa = lang === 'fa';
  const cal = settings.calibration[thread];
  const [s, setS] = useState({ rows: 10, lengthCm: +(10 * cal.rowH).toFixed(1), knotsWide: 10, widthCm: +(10 * cal.knotW).toFixed(1), knotsTied: 0, threadUsedCm: 0 });
  useEffect(() => {
    if (open) setS({ rows: 10, lengthCm: +(10 * cal.rowH).toFixed(1), knotsWide: 10, widthCm: +(10 * cal.knotW).toFixed(1), knotsTied: 0, threadUsedCm: 0 });
  }, [open, thread]);
  return (
    <Sheet open={open} onClose={onClose} title={t('calibrateTitle')}>
      <p className="muted small">{t('calibrateIntro')}</p>
      <ol className="cal-steps">
        <li>{fa ? 'با همان نخی که برای دستبند استفاده می‌کنی، ۶ نخ پایه ببند و ۱۰ ردیف بباف.' : 'With the thread you will use, set up 6 base strings and weave 10 rows.'}</li>
        <li>{fa ? 'عرض ۱۰ گره کنار هم و طول ۱۰ ردیف را بدون دنباله‌ها اندازه بگیر.' : 'Measure the width of 10 knots across and the length of 10 rows, excluding tails.'}</li>
        <li>{fa ? 'اگر می‌توانی، ۲۰ گره با یک نخ بزن و مقدار نخی که مصرف شد را اندازه بگیر.' : 'If you can, tie 20 knots with one working thread and measure how much thread it used.'}</li>
        <li>{fa ? 'اعداد را وارد کن؛ اندازه گره و نخ مصرفی به‌روز می‌شود.' : 'Enter the numbers; knot size and thread use update below.'}</li>
      </ol>
      <div className="cal-now">
        <span>{t('knotSize')}: <b dir="ltr">{n(cal.knotW * 10, 2)} × {n(cal.rowH * 10, 2)} mm</b></span>
        <span>{t('threadPerKnot')}: <b dir="ltr">{n(cal.tiePerKnot, 2)} {t('cm')}</b></span>
      </div>
      <div className="cal-live">{fa ? 'پس از ذخیره' : 'After saving'}: <b dir="ltr">{n((s.knotsWide ? s.widthCm / s.knotsWide : cal.knotW) * 10, 2)} × {n((s.rows ? s.lengthCm / s.rows : cal.rowH) * 10, 2)} mm</b></div>
      <Stepper label={t('sampleRows')} value={s.rows} min={4} max={200} onChange={(v) => setS({ ...s, rows: v })} />
      <Stepper label={t('sampleLength')} value={s.lengthCm} min={0.5} max={60} step={0.1} unit={t('cm')} onChange={(v) => setS({ ...s, lengthCm: v })} />
      <Stepper label={t('sampleKnotsWide')} value={s.knotsWide} min={2} max={60} onChange={(v) => setS({ ...s, knotsWide: v })} />
      <Stepper label={t('sampleWidth')} value={s.widthCm} min={0.3} max={20} step={0.1} unit={t('cm')} onChange={(v) => setS({ ...s, widthCm: v })} />
      <Stepper label={t('sampleKnotsTied')} value={s.knotsTied} min={0} max={2000} step={10} onChange={(v) => setS({ ...s, knotsTied: v })} />
      <Stepper label={t('sampleThreadUsed')} value={s.threadUsedCm} min={0} max={2000} step={5} unit={t('cm')} onChange={(v) => setS({ ...s, threadUsedCm: v })} />
      <div className="row-gap">
        <Btn kind="primary" onClick={() => { setSettings({ calibration: { ...settings.calibration, [thread]: calibrateFromSample(cal, s) } }); toast(t('calibrated')); onClose(); }}>{t('saveCalibration')}</Btn>
        <Btn kind="ghost" onClick={async () => { const { DEFAULT_CALIBRATION } = await import('../core/compose'); setSettings({ calibration: { ...settings.calibration, [thread]: DEFAULT_CALIBRATION[thread] } }); onClose(); }}>{t('resetDefaults')}</Btn>
      </div>
    </Sheet>
  );
}

export const _u = [Slider];
