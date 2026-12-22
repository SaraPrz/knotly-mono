import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, derive, go } from './store';
import { Btn, IconBtn, Seg, CanvasView, ColorDot } from './components';
import { Icon } from './icons';
import { KnotAnim } from './KnotAnim';
import { stepsForKnot, colorLabel, colorSwitchInfo, letter, knotName, type Step } from '../core/instructions';
import { SwitchDiagram } from './SwitchDiagram';
import { renderBracelet } from '../core/render';
import { colorName } from '../core/color';
import type { Project } from '../core/types';

export function Weave({ id }: { id: string }) {
  const { projects, t } = useStore();
  const p = projects.find((x) => x.id === id);
  if (!p) return <div className="page"><p>{t('notFound')}</p></div>;
  return <WeaveInner key={id} proj={p} />;
}

function WeaveInner({ proj }: { proj: Project }) {
  const { t, n, lang, settings, setSettings, saveProject } = useStore();
  const d = useMemo(() => derive(proj, settings.calibration), [proj.motif, proj.bracelet, settings.calibration]);
  const { plan } = d;
  const total = plan.knots.length;
  const [ki, setKi] = useState(Math.min(proj.progress.knot, total - 1));
  const [si, setSi] = useState(Math.max(0,proj.progress.action??0));
  const [savedAction,setSavedAction]=useState(proj.progress.action??0);
  const [saving,setSaving]=useState(false);
  const writeQueue=useRef<Promise<unknown>>(Promise.resolve());
  const inFlight=useRef(0);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [hitchPhase,setHitchPhase]=useState(Math.max(0,Math.min(2,proj.progress.hitchPhase??0)));
  const [phase,setPhase]=useState<number|undefined>([.35,.719,1][Math.max(0,Math.min(2,proj.progress.hitchPhase??0))]);
  const [help,setHelp]=useState(false);
  const [fast, setFast] = useState(false);
  const [view, setView] = useState<'front' | 'back'>('front');
  const [replay, setReplay] = useState(0);
  const [done, setDone] = useState(proj.progress.done);
  const speed = settings.animSpeed;
  const k = plan.knots[ki];
  const steps = useMemo(() => stepsForKnot(plan, k, lang), [plan, k, lang]);
  const step = steps[Math.min(si, steps.length - 1)];
  const hitchSteps = steps.filter((s) => s.kind === 'hitch');
  const completedHitches=steps.slice(0,si).filter(s=>s.kind==='hitch').length;
  const activeHitch = step.kind==='hitch'?step.hitch!.n-1:completedHitches===0?-1:completedHitches;
  const elapsed = useRef(proj.progress.seconds);
  const projRef = useRef(proj);
  projRef.current = proj;

  // Capture an explicit progress snapshot. A single write queue prevents older
  // saves (including visibility changes) from overtaking a newer confirmation.
  const cursor=useRef({knot:ki,action:si,done,hitchPhase});
  const persist=(knot:number=cursor.current.knot,isDone=cursor.current.done,action=cursor.current.action,subphase=cursor.current.hitchPhase)=>{
    const progress={knot:isDone?total:knot,action:isDone?0:action,hitchPhase:isDone?0:subphase,done:isDone,seconds:Math.round(elapsed.current),updatedAt:Date.now()};
    cursor.current={knot:progress.knot,action:progress.action,done:isDone,hitchPhase:progress.hitchPhase};
    inFlight.current++;setSaving(true);
    const task=writeQueue.current.catch(()=>{}).then(()=>saveProject({...projRef.current,status:isDone?'done':'weaving',stage:isDone?'complete':'weave',progress},{thumb:false}));
    writeQueue.current=task;
    void task.then(()=>setSavedAction(progress.action)).finally(()=>{inFlight.current--;if(!inFlight.current)setSaving(false);});
    return task;
  };
  useEffect(()=>{
    const iv=setInterval(()=>{if(document.visibilityState==='visible')elapsed.current+=1;},1000);
    const vis=()=>{if(document.visibilityState==='hidden')void persist();};
    document.addEventListener('visibilitychange',vis);
    return()=>{clearInterval(iv);document.removeEventListener('visibilitychange',vis);};
  },[]);

  // screen wake lock
  useEffect(() => {
    let lock: any = null;
    const req = async () => {
      try { if (settings.wakeLock && 'wakeLock' in navigator) lock = await (navigator as any).wakeLock.request('screen'); } catch { /* not allowed */ }
    };
    req();
    const vis = () => { if (document.visibilityState === 'visible') req(); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); lock?.release?.(); };
  }, [settings.wakeLock]);

  // voice
  useEffect(() => {
    if (!settings.voice || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(step.text);
    u.lang = lang === 'fa' ? 'fa-IR' : 'en-US';
    u.rate = Math.min(1.4, 0.85 + speed * 0.15);
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith(lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }, [step.text, settings.voice]);
  useEffect(() => () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); }, []);

  // Physical actions never advance automatically. Only the animation plays.
  useEffect(() => {setPlaying(false);setPhase([.35,.719,1][hitchPhase]);setHelp(false);}, [ki,si,step.kind,hitchPhase]);

  const goKnot = (i: number) => {
    const c = Math.max(0, Math.min(total - 1, i));
    setKi(c);
    setSi(0);setHitchPhase(0);
    void persist(c,false,0,0);
    setReplay((r) => r + 1);
  };
  const nextKnot = () => {
    if (ki >= total - 1) {
      setDone(true);
      void persist(total, true,0,0);
      return;
    }
    goKnot(ki + 1);
  };
  const prevKnot = () => goKnot(ki - 1);
  const goAction=(a:number,subphase=0)=>{const v=Math.max(0,Math.min(steps.length-1,a));setSi(v);setHitchPhase(subphase);void persist(ki,false,v,subphase);};
  const nextAction=()=>{if(inFlight.current)return;if(!fast&&step.kind==='hitch'&&hitchPhase<2){goAction(si,hitchPhase+1);return;}if(fast||si>=steps.length-1)nextKnot();else goAction(si+1);};
  const prevAction=()=>{if(inFlight.current)return;if(!fast&&step.kind==='hitch'&&hitchPhase>0){goAction(si,hitchPhase-1);return;}if(fast||si===0)prevKnot();else goAction(si-1,steps[si-1]?.kind==='hitch'?2:0);};
  const nextRow = () => goKnot(plan.rowStart[Math.min(plan.rows - 1, k.row)] ?? total - 1);
  const prevRow = () => goKnot(plan.rowStart[Math.max(0, k.row - 2)]);
  const pct = Math.round(((done ? total : ki) / total) * 100);
  const nextStep = steps[si + 1];
  const nextText = nextStep ? stepSummary(nextStep, lang, n) : ki < total - 1 ? (lang==='fa'?'گره بعدی':'the next knot') : (lang==='fa'?'پایان دستبند':'the end of the bracelet');
  const cl = (c: number) => colorLabel(plan, c, lang);
  const cn = (c: number) => colorName(plan.palette[c], lang);
  const color = plan.palette[k.color];
  const sw = colorSwitchInfo(plan, k, lang);
  const holdText = sw
    ? sw.holdText
    : step.kind==='hitch'
    ? (lang==='fa'?`نخ پایه ${n(k.col)} را با شست و اشاره سفت و صاف نگه دار.`:`Keep base thread ${n(k.col)} straight and taut with thumb and finger.`)
    : step.kind==='tuck'
      ? (lang==='fa'?'گره‌های رج را با انگشت نگه دار تا نخ قبلی از پشت جا بیفتد.':'Keep the finished row steady while the old thread goes behind.')
      : (lang==='fa'?'نخ‌های پایه را یک‌جا صاف و کشیده نگه دار.':'Keep the base threads straight and under light tension.');
  const moveText = sw
    ? sw.moveText
    : step.kind==='hitch'
    ? lang==='fa'
      ? `نخ ${cn(k.color)} — ${['از روی نخ پایه به سمت '+(k.dir==='R'?'راست':'چپ')+' رد کن','از زیر پایه و داخل حلقه بالا بیاور','به سمت '+(k.dir==='R'?'راست':'چپ')+' بکش تا نیم‌گره بنشیند'][hitchPhase]}.`
      : `${cn(k.color)} — ${['cross it OVER the base toward the '+(k.dir==='R'?'right':'left'),'pass it UNDER and up through the loop','pull it up and to the '+(k.dir==='R'?'right':'left')+' until snug'][hitchPhase]}.`
    : step.kind==='float'
      ? (lang==='fa'?`نخ ${cn(k.color)} را کامل از پشت رج رد کن؛ در نمای رویم نباید دیده شود.`:`Carry ${cn(k.color)} behind the row; it must not show on the front.`)
      : step.kind==='switch'
        ? (lang==='fa'?`نخ قبلی را کنار بگذار و نخ ${cn(k.color)} را از پشت پایه‌ها بالا بیاور.`:`Move the old thread aside and bring ${cn(k.color)} up from behind the base threads.`)
        : step.kind==='introduce' || step.kind==='retire'
          ? (lang==='fa'?`نخ ${cn(k.color)} را از پشت رج، هم‌جهت با پایه‌ها بخوابان.`:`Lay ${cn(k.color)} behind the row, parallel to the base threads.`)
          : (lang==='fa'?`نخ ${cn(k.color)} را از لبه ${k.dir==='R'?'چپ':'راست'} شروع کن و روی پایه‌ها حرکت بده.`:`Start ${cn(k.color)} at the ${k.dir==='R'?'left':'right'} edge and move across the base.`);

  // keyboard (for tablets with keyboards / pedals)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (done || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); nextAction(); }
      if (e.key === 'ArrowLeft') prevAction();
      if (e.key === 'ArrowDown' && fast) nextRow();
      if (e.key === 'ArrowUp' && fast) prevRow();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  });

  const live = useMemo(
    () => renderBracelet(d.comp.grid, plan, { px: 7, aspect: d.aspect, view: 'front', shape: 'flat', closure: proj.bracelet.closure, ends: false, baseColor: plan.palette[plan.baseColor], progress: ki, highlight: ki }),
    [d, ki],
  );

  if (done) {
    return (
      <div className="page weave done-screen">
        <div className="celebrate" aria-live="polite">
          <Icon name="sparkle" size={48} />
          <h1>{t('finished')}</h1>
          <p>{t('finishedHint')}</p>
          <CanvasView canvas={renderBracelet(d.comp.grid, plan, { px: 9, aspect: d.aspect, view: 'front', shape: 'flat', closure: proj.bracelet.closure, ends: true, baseColor: plan.palette[plan.baseColor] })} alt={t('previewAlt')} className="done-img" />
          <div className="row-gap">
            <Btn kind="primary" icon="learn" onClick={() => go('learn/finishing')}>{t('howToFinish')}</Btn>
            <Btn icon="undo" onClick={() => { setDone(false); goKnot(total - 1); }}>{t('backToWeaving')}</Btn>
          </div>
          <Btn kind="ghost" onClick={() => go(`project/${proj.id}`)}>{t('close')}</Btn>
        </div>
      </div>
    );
  }

  return (
    <div className="page weave">
      <div className="weave-top">
        <button className="iconbtn flipx" onClick={async () => { await persist(); go(`project/${proj.id}`); }} aria-label={t('close')}><Icon name="back" /></button>
        <div className="weave-progress">
          <div className="bar"><i style={{ width: pct + '%' }} /></div>
          <span className="small">{t('progressLine', { p: pct, r: k.row, rt: plan.rows, k: ki + 1, kt: total })}</span>
        </div>
        <IconBtn icon={settings.voice ? 'volume' : 'mute'} label={t('voice')} active={settings.voice} onClick={() => setSettings({ voice: !settings.voice })} />
      </div>

      <section className="coach-location" data-testid="coach-location"><div><b>{lang==='fa'?'رج':'Row'} {n(k.row)} / {n(plan.rows)}</b><small>{k.dir==='R'?'→':'←'} {lang==='fa'?(k.dir==='R'?'چپ به راست':'راست به چپ'):(k.dir==='R'?'Left to right':'Right to left')}</small></div><div><b>{lang==='fa'?'گره':'Knot'} {n(k.pos)} / {n(plan.cols)}</b><small>{lang==='fa'?'نخ پایه شماره':'Base string'} {n(k.col)}</small></div><div className="coach-row-preview" dir="ltr">{Array.from({length:plan.cols},(_,i)=>{const index=(k.row-1)*plan.cols+i;const target=d.comp.grid.cells[index];const found=plan.knots[plan.rowStart[k.row-1]+(k.dir==='R'?i:plan.cols-1-i)];return <div key={i} className={i+1===k.col?'active':found.i<ki?'tied':''}><i style={{background:plan.palette[target]}}/><small>{n(i+1)}</small></div>})}</div></section>
      {expanded && <RowStrip plan={plan} ki={ki} />}

      <div className="current card" style={{ ['--thread' as any]: color }}>
        <div className="current-head">
          <ColorDot hex={color} letter={letter(k.color)} />
          <div>
            <div className="muted small">{t('tieWith')}</div>
            <b className="big">{cn(k.color)}</b>
          </div>
          <div className="knot-badge" dir="ltr">
            <b>{k.type}</b>
            <small>{k.dir === 'R' ? '→' : '←'}</small>
          </div>
        </div>
        <div className="current-meta">
          <span>{t('onBaseString', { n: k.col })}</span>
          <span>{knotName(k.type, lang)}</span>
          {k.edge && <span className="tag">{t('edgeKnot')}</span>}
          {k.colorChange && <span className="tag warn">{t('colorChange')}</span>}
          {k.firstUse && <span className="tag warn">{t('newThread')}</span>}
        </div>
      </div>

      {sw && <section className="switch-card" data-testid="coach-switch" data-technique={sw.technique} data-location={sw.location} data-from={sw.from ?? ''} data-tuck={sw.tuck ? '1' : '0'} data-first-use={sw.firstUse ? '1' : '0'} data-reuse={sw.reuse ? '1' : '0'} data-old-last={sw.oldLastUse ? '1' : '0'}>
        <div className="switch-card-head"><h3>{sw.firstUse ? (lang==='fa'?'معرفی نخ جدید':'Introduce the new thread') : sw.technique==='flat' ? (lang==='fa'?'تعویض رنگ آلفای تخت':'Flat Alpha colour switch') : (lang==='fa'?'تعویض رنگ':'Colour switch')}</h3><div className="switch-badges">
          <span>{sw.technique==='flat'?(lang==='fa'?'آلفای تخت':'Flat Alpha'):(lang==='fa'?'آلفای معمولی':'Standard Alpha')}</span>
          <span>{lang==='fa'?{ 'left edge':'لبه چپ','right edge':'لبه راست','inside the row':'داخل رج' }[sw.location]:sw.location}</span>
          {sw.firstUse && <span>{lang==='fa'?'اولین استفاده':'first use'}</span>}
          {sw.reuse && !sw.firstUse && <span>{lang==='fa'?'استفاده دوباره':'reuse'}</span>}
          {sw.oldLastUse && <span>{lang==='fa'?'آخرین گره نخ قبلی':'last use of old thread'}</span>}
        </div></div>
        <div className="switch-threads">
          <div className="switch-thread"><i style={{background: sw.from!==null?plan.palette[sw.from]:'#b9b1a4'}}/><div><b data-testid="switch-old">{sw.from!==null?cl(sw.from):(lang==='fa'?'اولین نخ':'first thread')}</b><small>{sw.from!==null?(lang==='fa'?`قبلی · جایگاه ${n(sw.oldPosition)}`:`previous · position ${n(sw.oldPosition)}`):(lang==='fa'?'نخ قبلی وجود ندارد':'no previous thread')}</small></div></div>
          <span className="switch-arrow" aria-hidden="true">→</span>
          <div className="switch-thread"><i style={{background:plan.palette[sw.to]}}/><div><b data-testid="switch-new">{cl(sw.to)}</b><small>{lang==='fa'?`جدید · جایگاه ${n(sw.newPosition)}`:`new · position ${n(sw.newPosition)}`}</small></div></div>
        </div>
        <SwitchDiagram plan={plan} info={sw} lang={lang} />
        <div className="switch-holdmove"><span><b>{lang==='fa'?'نگه دار':'Hold'}:</b> {sw.holdText}</span><span><b>{lang==='fa'?'حرکت بده':'Move'}:</b> {sw.moveText}</span>{sw.from!==null&&<span><b>{lang==='fa'?'نخ قبلی':'Old thread'}:</b> {sw.oldPlacement}</span>}<span><b>{lang==='fa'?'نخ جدید':'New thread'}:</b> {sw.newPlacement}</span></div>
        <details className="switch-details"><summary>{lang==='fa'?`حرکت‌های این تعویض (${n(sw.sequence.length)})`:`Movements in this switch (${n(sw.sequence.length)})`}</summary><ol className="switch-sequence">{sw.sequence.map((m)=><li key={m.key}>{m.text}</li>)}</ol></details>
        <p className="switch-note" data-testid="switch-expected">{sw.expected}</p>
      </section>}

      <section className="card mono-coach-step coach-instruction coach-now" aria-live="polite"><div className="coach-step-head"><span className="studio-eyebrow">{lang==='fa'?'الان انجام بده':'DO THIS NOW'}</span><small>{n(si+1)} / {n(steps.length)} {lang==='fa'?'حرکت':'actions'}</small></div>
        <h2>{({row:lang==='fa'?'شروع رج':'Start the row',edge:lang==='fa'?'گره لبه':'Edge knot',float:lang==='fa'?'نخ را از پشت بیاور':'Bring the thread across the back',introduce:lang==='fa'?'نخ جدید بردار':'Pick up a new thread',switch:lang==='fa'?'رنگ را عوض کن':'Change colour',hold:lang==='fa'?'نخ پایه را نگه دار':'Hold the base thread',hitch:lang==='fa'?'نیم‌گره '+n(step.hitch?.n??1):'Half-hitch '+(step.hitch?.n??1),tuck:lang==='fa'?'نخ قبلی را جا بده':'Tuck the previous thread',retire:lang==='fa'?'نخ تمام‌شده را کنار بگذار':'Secure the finished thread'})[step.kind]}</h2>
        <p data-testid="coach-action" data-saved-action={savedAction} data-hitch-phase={hitchPhase} aria-busy={saving}>{step.kind==='hitch'&&!fast?(lang==='fa'?[
          'نخ گره‌زن را از روی نخ پایه به سمت '+(step.hitch?.dir==='f'?'راست':'چپ')+' رد کن تا شکل '+(step.hitch?.dir==='f'?'۴':'۴ معکوس')+' بسازد.',
          'سر نخ گره‌زن را از زیر نخ پایه و از داخل حلقه بالا بیاور. هنوز محکم نکش.',
          'نخ پایه را ثابت نگه دار و نخ گره‌زن را آرام به بالا و '+(step.hitch?.dir==='f'?'راست':'چپ')+' بکش تا نیم‌گره بسته شود.'
        ]:[
          'Cross the working thread OVER the base toward the '+(step.hitch?.dir==='f'?'right':'left')+', making a '+(step.hitch?.dir==='f'?'4':'mirrored 4')+'.',
          'Pass the working end UNDER the base and up through the loop. Do not tighten yet.',
          'Keep the base taut. Gently pull the working end up and '+(step.hitch?.dir==='f'?'right':'left')+' to tighten this half-hitch.'
        ])[hitchPhase]:step.text}</p>
        {step.kind==='hitch'&&!fast&&<small className="muted">{lang==='fa'?'حرکت '+n(hitchPhase+1)+' از ۳ در این نیم‌گره':'Motion '+(hitchPhase+1)+' of 3 in this half-hitch'}</small>}
        <div className="coach-holdmove"><div><span>{lang==='fa'?'نگه دار':'HOLD'} <i className="coach-dot" style={{background:plan.palette[plan.baseColor]}} aria-hidden="true"/></span><b data-testid="coach-hold">{holdText}</b></div><div><span>{lang==='fa'?'حرکت بده':'MOVE'} <i className="coach-dot" style={{background:color}} aria-hidden="true"/></span><b data-testid="coach-move">{moveText}</b></div></div>
      </section>
      <section className="card coach-follow" aria-live="polite">
        <div className="coach-hitches" aria-label={lang==='fa'?'دو نیم‌گره':'Two half-hitches'}>{(k.type==='F'?['f','f']:k.type==='B'?['b','b']:k.type==='FB'?['f','b']:['b','f']).map((h,i)=><div key={i} className={completedHitches>i?'done':step.kind==='hitch'&&activeHitch===i?'active':''}><b>{completedHitches>i?'✓':n(i+1)}</b><span>{h==='f'?(lang==='fa'?'۴ معمولی':'Forward 4'):(lang==='fa'?'۴ برعکس':'Mirrored 4')}</span></div>)}</div>
        <div className="coach-result"><span className="coach-knot-bead" style={{background:color}}/><div><b>{lang==='fa'?'بعد از گره کامل':'After the full knot'}</b><span>{lang==='fa'?'یک گره به رنگ '+cl(k.color)+' روی نخ پایه '+n(k.col)+'؛ نخ گره‌زن در سمت '+(k.gapAfter===k.col?'راست':'چپ')+' آن می‌ماند.':'One '+cl(k.color)+' knot on base '+k.col+'; working thread ends on its '+(k.gapAfter===k.col?'right':'left')+'.'}</span></div></div>
        <small className="coach-next" data-testid="coach-next">{lang==='fa'?'بعدی: ':'Next: '}{nextText}</small>
      </section>
      <details className="coach-trouble" data-testid="coach-trouble"><summary>{lang==='fa'?'چیزی درست نشد؟ عیب‌یابی':'Something looks wrong? Troubleshoot'}</summary>
        <dl>
          <dt>{lang==='fa'?'گره به رنگ نخ پایه است':'The knot shows the base colour'}</dt><dd>{lang==='fa'?'نیم‌گره دوم کامل نشده یا نخ گره‌زن از حلقه رد نشده. همان گره را با سنجاق باز کن و از حرکت ۲ تکرار کن.':'The second half-hitch did not close or the working end missed the loop. Loosen that knot with a pin and repeat from motion 2.'}</dd>
          <dt>{lang==='fa'?'جهت گره برعکس شد':'The knot came out in the opposite direction'}</dt><dd>{lang==='fa'?'حرکت اول از زیر انجام شده، نه از رو. شکل ۴ باید '+(k.dir==='R'?'معمولی':'برعکس')+' دیده شود؛ گره را باز کن و جهت رد کردن را عوض کن.':'The first crossing went under instead of over. The 4 must read '+(k.dir==='R'?'normally':'mirrored')+'; undo it and cross from the other side.'}</dd>
          <dt>{lang==='fa'?'گره شل است یا فاصله دارد':'Loose knot or gaps between knots'}</dt><dd>{lang==='fa'?'هر نیم‌گره را قبل از نیم‌گره بعد محکم کن. نخ پایه را ثابت نگه دار؛ کشیدن کل دستبند گره‌های قبلی را شل می‌کند.':'Tighten each half-hitch before starting the next. Keep the base anchored; pulling the whole bracelet loosens earlier knots.'}</dd>
          <dt>{lang==='fa'?'لبه‌ها کج یا پله‌ای شده‌اند':'The edges are wavy or stepped'}</dt><dd>{lang==='fa'?'شمارش نخ پایه را بررسی کن؛ گره لبه باید دور نخ پایه بپیچد، نه دور نخ گره‌زن. فشار یکنواخت و کشیدن نخ به سمت بالا-کنار کمک می‌کند.':'Check the base-string count; the edge knot must wrap around a base string, not the working thread. Even tension and pulling up-and-sideways keeps the edge straight.'}</dd>
          <dt>{lang==='fa'?'رنگ عوض نشد یا رنگ قبلی ظاهر شد':'The colour did not switch'}</dt><dd>{lang==='fa'?'نخ جدید باید با یک گره کامل شروع شود و دنباله‌اش پشت رج بماند. اگر رنگ قبلی دیده می‌شود، آن گره هنوز با نخ قدیمی زده شده است.':'The new colour must start with a full knot and its tail must lie behind the row. If the old colour appears, that knot was still tied with the old working thread.'}</dd>
        </dl>
      </details>
      <div className="anim-wrap coach-animation">
        <KnotAnim
          hitches={k.type === 'F' ? ['f', 'f'] : k.type === 'B' ? ['b', 'b'] : k.type === 'FB' ? ['f', 'b'] : ['b', 'f']}
          active={Math.max(0, activeHitch)}
          color={color}
          baseColor={plan.palette[plan.baseColor]}
          carried={k.carried.map((c) => plan.palette[c])}
          tuckColor={k.tuckPrevious!==undefined&&completedHitches>=1?plan.palette[k.tuckPrevious]:undefined}
          tuckLabel={lang==='fa'?'نخ رنگ قبلی':'Previous working thread'}
          manualProgress={step.kind==='tuck'?0:playing?undefined:(phase??0.35)}
          playing={playing}
          speed={speed}
          view={view}
          replayKey={replay + si * 100}
          labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }}
          baseLabel={t('onBaseString', { n: k.col })}
          contrastNote={lang==='fa'?'رنگ نخ پایه فقط در شکل تغییر کرده':'Base colour changed in diagram only'}
          onDone={() => {setPlaying(false);setPhase(1);}}
        />
        <div className="anim-legend muted small"><span><i />{lang==='fa'?'روی نخ':'in front'}</span><span><i className="lg-back" />{lang==='fa'?'پشت نخ':'behind base'}</span><span>→ {t('pull')}</span></div>
        <div className="anim-ctl">
          {step.kind==='hitch'&&!fast&&<div className="coach-phase-buttons" role="group" aria-label={lang==='fa'?'حرکت نیم‌گره':'Half-hitch phases'}>{[.35,.719,1].map((p,i)=><button key={p} className={'chip '+(phase===p&&!playing?'on':'')} aria-pressed={phase===p&&!playing} data-testid={'coach-phase-'+i} onClick={()=>{setPlaying(false);setPhase(p);}}>{[lang==='fa'?'۱. از رو':'1. Over',lang==='fa'?'۲. زیر و حلقه':'2. Through loop',lang==='fa'?'۳. بکش':'3. Tighten'][i]}</button>)}</div>}
          {expanded&&<Seg value={view} onChange={setView} options={[{ v: 'front', l: t('front') }, { v: 'back', l: t('back_') }]} label={t('view')} />}
          <IconBtn icon="replay" label={t('replay')} onClick={() => { setPhase(undefined);setReplay((r) => r + 1); setPlaying(true); }} />
          <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? t('pause') : t('play')} active={playing} onClick={() => {setPhase(undefined);setPlaying(!playing);}} />
          <button className="chip" onClick={() => setSettings({ animSpeed: speed >= 2 ? 0.5 : speed + 0.5 })} aria-label={t('speed')}>{n(speed, 1)}×</button>
        </div>
      </div>
      <button className="link" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>{lang==='fa'?'این حرکت را متوجه نشدم':'I need help with this action'}</button>
      {help&&<div className="studio-tip"><p>{lang==='fa'?'اگر خود گره را بلد نیستی، درس آن را ببین. پیشرفت پروژه حفظ می‌شود.':'If you do not know this knot, open its lesson. Your project progress is retained.'}</p><Btn small onClick={async()=>{await persist();go('learn/'+({F:'forward',B:'backward',FB:'fb',BF:'bf'}[k.type]));}}>{lang==='fa'?'آموزش همین نوع گره':'Learn this knot type'}</Btn></div>}
      <p className="muted small center">{lang==='fa'?'پس از انجام حرکت با نخ واقعی، دکمه پایین را بزن.':'Tap the bottom button after completing this action with real thread.'}</p>
      <Btn block onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>{lang==='fa'?'نقشه و گزینه‌های بیشتر':'Pattern & more options'}</Btn>
      {expanded && <>
      <Seg value={fast?'fast':'guided'} onChange={(v:'fast'|'guided')=>setFast(v==='fast')} options={[{v:'guided',l:lang==='fa'?'مرحله‌به‌مرحله':'Guided actions'},{v:'fast',l:lang==='fa'?'گره‌به‌گره':'Fast knots'}]} label={lang==='fa'?'روش راهنمایی':'Coach mode'}/>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={i} className={`${i === si ? 'on' : ''} ${i < si ? 'past' : ''} k-${s.kind}`}>
            <button onClick={() => { goAction(i); setReplay((r) => r + 1); }}>
              <span className="step-n">{n(i + 1)}</span>
              <span>{s.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="step-nav">
        <Btn small kind="ghost" icon="back" className="flipx-icon" onClick={() => goAction(si - 1)} disabled={si === 0}>{t('prevStep')}</Btn>
        <Btn small kind="ghost" icon="fwd" className="flipx-icon" onClick={() => goAction(si + 1)} disabled={si >= steps.length - 1}>{t('nextStep')}</Btn>
      </div>

      <div className="live card">
        <div className="muted small">{t('liveProgress')}</div>
        <div className="live-img" dir="ltr"><CanvasView canvas={live} alt={t('previewAlt')} /></div>
      </div>

      </>}
      <div className="weave-bottom" dir="ltr">
        {fast && <button className="wbtn" onClick={prevRow} aria-label={t('prevRow')}><Icon name="up" /><small>{t('row')}</small></button>}
        <button className="wbtn" onClick={prevAction} aria-label={t('back')} disabled={ki===0&&(fast||si===0)}><Icon name="back" /><small>{t('back')}</small></button>
        <button className="wbtn primary" onClick={nextAction} disabled={saving} data-testid="next-knot"><Icon name="check" /><span>{!fast&&step.kind==='hitch'&&hitchPhase<2?(lang==='fa'?'انجام دادم، حرکت بعد':'Done, next motion'):fast||si>=steps.length-1?t('nextKnot'):lang==='fa'?'انجام دادم، بعدی':'Done, next step'}</span></button>
        {fast && <button className="wbtn" onClick={nextRow} aria-label={t('nextRow')}><Icon name="down" /><small>{t('row')}</small></button>}
      </div>
    </div>
  );
}

function stepSummary(s: Step, lang: 'en'|'fa', n: (v:number)=>string): string {
  const fa = lang==='fa';
  switch(s.kind){
    case 'row': return fa?'شروع ردیف':'start the row';
    case 'edge': return fa?'گره دوم لبه':'second edge knot';
    case 'float': return fa?'آوردن نخ از پشت':'bring the thread across the back';
    case 'introduce': return fa?'برداشتن نخ جدید':'pick up the new thread';
    case 'switch': return fa?'تعویض رنگ':'change colour';
    case 'hold': return fa?'نگه داشتن نخ پایه':'hold the base thread';
    case 'hitch': return fa?`نیم‌گره ${n(s.hitch?.n??1)} (${s.hitch?.dir==='f'?'جلو':'عقب'})`:`half-hitch ${s.hitch?.n??1} (${s.hitch?.dir==='f'?'forward':'backward'})`;
    case 'tuck': return fa?'جا دادن نخ قبلی':'tuck the previous thread';
    case 'retire': return fa?'کنار گذاشتن نخ تمام‌شده':'secure the finished thread';
    default: return s.text;
  }
}

function RowStrip({ plan, ki }: { plan: ReturnType<typeof derive>['plan']; ki: number }) {
  const { t, n } = useStore();
  const k = plan.knots[ki];
  const rows = [k.row - 2, k.row - 1, k.row, k.row + 1].filter((r) => r >= 1 && r <= plan.rows);
  return (
    <div className="rowstrip" dir="ltr" aria-label={t('rowView')}>
      <div className="rs-cols">
        <span />
        {Array.from({ length: plan.cols }, (_, c) => <span key={c} className={c + 1 === k.col ? 'on' : ''}>{n(c + 1)}</span>)}
      </div>
      {rows.map((r) => {
        const start = plan.rowStart[r - 1];
        const cells = plan.knots.slice(start, start + plan.cols).sort((a, b) => a.col - b.col);
        return (
          <div key={r} className={`rs-row ${r === k.row ? 'cur' : ''}`}>
            <span className="rs-lab">{n(r)}{r % 2 ? '→' : '←'}</span>
            {cells.map((c) => (
              <span
                key={c.i}
                className={`rs-cell ${c.i === ki ? 'on' : ''} ${c.i < ki ? 'done' : ''}`}
                style={{ background: plan.palette[c.color] }}
                title={`${c.type}`}
              >
                {c.i === ki ? c.type : ''}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
