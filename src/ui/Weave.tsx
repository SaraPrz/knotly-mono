import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, derive, go } from './store';
import { Btn, IconBtn, Seg, CanvasView, ColorDot } from './components';
import { Icon } from './icons';
import { KnotAnim } from './KnotAnim';
import { stepsForKnot, colorLabel, letter, knotName } from '../core/instructions';
import { renderBracelet } from '../core/render';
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
  const cursor=useRef({knot:ki,action:si,done});
  const persist=(knot:number=cursor.current.knot,isDone=cursor.current.done,action=cursor.current.action)=>{
    const progress={knot:isDone?total:knot,action:isDone?0:action,done:isDone,seconds:Math.round(elapsed.current),updatedAt:Date.now()};
    cursor.current={knot:progress.knot,action:progress.action,done:isDone};
    inFlight.current++;setSaving(true);
    const task=writeQueue.current.catch(()=>{}).then(()=>saveProject({...projRef.current,status:isDone?'done':'weaving',progress},{thumb:false}));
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
  useEffect(() => { setPlaying(step.kind === 'hitch' && !matchMedia('(prefers-reduced-motion: reduce)').matches); }, [ki,si,step.kind]);

  const goKnot = (i: number) => {
    const c = Math.max(0, Math.min(total - 1, i));
    setKi(c);
    setSi(0);
    void persist(c,false,0);
    setReplay((r) => r + 1);
  };
  const nextKnot = () => {
    if (ki >= total - 1) {
      setDone(true);
      void persist(total, true,0);
      return;
    }
    goKnot(ki + 1);
  };
  const prevKnot = () => goKnot(ki - 1);
  const goAction=(a:number)=>{const v=Math.max(0,Math.min(steps.length-1,a));setSi(v);void persist(ki,false,v);};
  const nextAction=()=>{if(inFlight.current)return;if(fast||si>=steps.length-1)nextKnot();else goAction(si+1);};
  const prevAction=()=>{if(inFlight.current)return;if(fast||si===0)prevKnot();else goAction(si-1);};
  const nextRow = () => goKnot(plan.rowStart[Math.min(plan.rows - 1, k.row)] ?? total - 1);
  const prevRow = () => goKnot(plan.rowStart[Math.max(0, k.row - 2)]);
  const pct = Math.round(((done ? total : ki) / total) * 100);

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

  const cl = (c: number) => colorLabel(plan, c, lang);
  const color = plan.palette[k.color];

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

      {expanded && <RowStrip plan={plan} ki={ki} />}

      <div className="current card" style={{ ['--thread' as any]: color }}>
        <div className="current-head">
          <ColorDot hex={color} letter={letter(k.color)} />
          <div>
            <div className="muted small">{t('tieWith')}</div>
            <b className="big">{cl(k.color)}</b>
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

      <div className="anim-wrap">
        <KnotAnim
          hitches={k.type === 'F' ? ['f', 'f'] : k.type === 'B' ? ['b', 'b'] : k.type === 'FB' ? ['f', 'b'] : ['b', 'f']}
          active={activeHitch}
          color={color}
          baseColor={plan.palette[plan.baseColor]}
          carried={k.carried.map((c) => plan.palette[c])}
          tuckColor={k.tuckPrevious!==undefined&&completedHitches>=1?plan.palette[k.tuckPrevious]:undefined}
          tuckLabel={lang==='fa'?'نخ رنگ قبلی':'Previous working thread'}
          manualProgress={step.kind==='tuck'?0:undefined}
          playing={playing}
          speed={speed}
          view={view}
          replayKey={replay + si * 100}
          labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }}
          baseLabel={t('onBaseString', { n: k.col })}
          contrastNote={lang==='fa'?'رنگ نخ پایه فقط در شکل تغییر کرده':'Base colour changed in diagram only'}
          onDone={() => setPlaying(false)}
        />
        <div className="anim-ctl">
          <Seg value={view} onChange={setView} options={[{ v: 'front', l: t('front') }, { v: 'back', l: t('back_') }]} label={t('view')} />
          <IconBtn icon="replay" label={t('replay')} onClick={() => { setReplay((r) => r + 1); setPlaying(true); }} />
          <IconBtn icon={playing ? 'pause' : 'play'} label={playing ? t('pause') : t('play')} active={playing} onClick={() => setPlaying(!playing)} />
          <button className="chip" onClick={() => setSettings({ animSpeed: speed >= 2 ? 0.5 : speed + 0.5 })} aria-label={t('speed')}>{n(speed, 1)}×</button>
        </div>
      </div>

      <section className="card mono-coach-step" aria-live="polite">
        <small className="muted">{n(si+1)} / {n(steps.length)}</small>
        <p data-testid="coach-action" data-saved-action={savedAction} aria-busy={saving}>{step.text}</p>
        <p className="muted small">{lang==='fa'?'فقط وقتی حرکت را با نخ واقعی انجام دادید، مرحله بعد را بزنید.':'Continue only when you have done the action with your real threads.'}</p>
      </section>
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
        <button className="wbtn primary" onClick={nextAction} disabled={saving} data-testid="next-knot"><Icon name="check" /><span>{fast||si>=steps.length-1?t('nextKnot'):lang==='fa'?'انجام دادم، بعدی':'Done, next step'}</span></button>
        {fast && <button className="wbtn" onClick={nextRow} aria-label={t('nextRow')}><Icon name="down" /><small>{t('row')}</small></button>}
      </div>
    </div>
  );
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
