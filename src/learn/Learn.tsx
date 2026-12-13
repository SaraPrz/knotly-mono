import React, { useEffect, useState } from 'react';
import {getKV,setKV} from '../core/storage';
import {FirstKnot} from './FirstKnot';
import {NormalPractice} from './NormalPractice';
import {KnotSchool} from './KnotSchool';
import {FirstAlphaRow} from './FirstAlphaRow';
import {TwoColorSwitch} from './TwoColorSwitch';
import { useStore, go } from '../ui/store';
import { Header, Btn } from '../ui/components';
import { Icon } from '../ui/icons';
import { LESSONS, GROUPS } from './lessons';
import { DIAGRAMS } from './diagrams';
import { LibCard } from '../ui/Pages';
import { LIBRARY } from '../core/library';

export function Learn({ lessonId }: { lessonId?: string }) {
  const { t, lang, n } = useStore();
  const [progress,setProgress]=useState<Record<string,number>>({});
  useEffect(()=>{let active=true;getKV<Record<string,number>>('learning-progress').then(p=>{if(active)setProgress(p??{});});return()=>{active=false;};},[lessonId]);
  if(lessonId==='first-knot')return <FirstKnot/>;
  if(lessonId==='knot-school')return <KnotSchool/>;
  if(lessonId==='first-alpha-row')return <FirstAlphaRow/>;
  if(lessonId==='two-color-switch')return <TwoColorSwitch/>;
  if(lessonId==='normal-candy'||lessonId==='normal-chevron')return <NormalPractice key={lessonId} kind={lessonId==='normal-candy'?'candy-stripe':'chevron'}/>;
  if (lessonId) {
    const i = LESSONS.findIndex((l) => l.id === lessonId);
    const L = LESSONS[i];
    if (!L) return <div className="page"><Header title={t('notFound')} back="learn" /></div>;
    const next = LESSONS[i + 1];
    return (
      <div className="page lesson">
        <Header title={L.title[lang]} back="learn" sub={GROUPS[L.group][lang]} />
        <GuidedLesson key={L.id} lesson={L} next={next} />
      </div>
    );
  }
  const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];
  return (
    <div className="page">
      <Header title={t('learn')} />
      <section className="card mono-lesson-action"><h2>{lang==='fa'?'اولین گره را با هم ببافیم':'Make your first knot'}</h2><p>{lang==='fa'?'فقط دو نخ و چسب لازم داری. مرحله به مرحله با نخ واقعی تمرین کن.':'You only need two threads and tape. Practise each motion with real thread.'}</p><Btn block kind="primary" onClick={()=>go('learn/first-knot')}>{lang==='fa'?'شروع تمرین':'Start hands-on practice'}</Btn><div className="row-gap"><Btn kind="ghost" onClick={()=>go('learn/knot-school')}>{lang==='fa'?'مدرسه چهار گره':'Knot school (F, B, FB, BF)'}</Btn><Btn kind="ghost" onClick={()=>go('learn/first-alpha-row')}>{lang==='fa'?'اولین ردیف آلفا':'First Alpha row'}</Btn><Btn kind="ghost" onClick={()=>go('learn/two-color-switch')}>{lang==='fa'?'تمرین تعویض رنگ':'Two-colour switch practice'}</Btn></div></section>
      <p className="muted">{t('learnIntro')}</p>
      <div className="studio-tip">{lang==='fa'?'Normal: نخ‌ها جابه‌جا می‌شوند. Alpha: نخ‌های پایه ثابت‌اند و تصویر با نخ‌های گره‌زن ساخته می‌شود. ابتدا نوع بافت خودت را انتخاب کن.':'Normal: strands change positions. Alpha: base strings stay fixed, and separate working threads form the image. Choose your technique first.'}</div>
      {groups.map((g) => (
        <section key={g}>
          <h3 className="section-title">{GROUPS[g][lang]}</h3>
          {g==='styles'&&<div className="academy-normal">{[{id:'normal-candy',name:'Candy Stripe',fa:'راه‌راه مورب',en:'Diagonal stripes'},{id:'normal-chevron',name:'Chevron',fa:'هفتی',en:'V-shaped stripes'}].map(v=><button key={v.id} className="lesson-item" data-testid={v.id} onClick={()=>go('learn/'+v.id)}><span className="lesson-num">↗</span><span className="grow"><b>{v.name}</b><small>{lang==='fa'?v.fa:v.en} · {lang==='fa'?'تمرین تعاملی با نخ واقعی':'Interactive physical practice'}</small></span><Icon name="fwd"/></button>)}</div>}
          <div className="lesson-list">
            {LESSONS.filter((l) => l.group === g).map((l) => (
              <button key={l.id} className="lesson-item" onClick={() => go(`learn/${l.id}`)}>
                <span className="lesson-num">{progress[l.id]>=l.steps.length?'✓':n(LESSONS.indexOf(l) + 1)}</span>
                <span className="grow">
                  <b>{l.title[lang]}</b>
                  <small className="muted">{l.intro[lang].slice(0, 80)}…</small>
                </span>
                <Icon name="fwd" className="flipx" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function GuidedLesson({lesson:L,next}:{lesson:typeof LESSONS[number];next?:typeof LESSONS[number]}) {
  const {t,lang,n}=useStore();
  const [step,setStep]=useState(0);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{let active=true;getKV<Record<string,number>>('learning-progress').then(p=>{if(active){setStep(Math.max(0,Math.min(L.steps.length,p?.[L.id]??0)));setLoaded(true);}});return()=>{active=false;};},[L.id]);
  const move=(v:number)=>{setStep(v);void getKV<Record<string,number>>('learning-progress').then(p=>setKV('learning-progress',{...p,[L.id]:v}));};
  const done=step>=L.steps.length;
  const s=L.steps[Math.min(step,L.steps.length-1)];
  const D=s.diagram?DIAGRAMS[s.diagram]:null;
  if(!loaded)return <p role="status">{lang==='fa'?'در حال باز کردن درس…':'Opening lesson…'}</p>;
  return <>
    <p className="lead">{step===0?L.intro[lang]:lang==='fa'?'نخ‌ها را آماده نگه دارید؛ با سرعت خودتان پیش بروید.':'Keep your threads in place and go at your own pace.'}</p>
    <div className="bar" role="progressbar" aria-valuenow={Math.min(step,L.steps.length)} aria-valuemin={0} aria-valuemax={L.steps.length}><i style={{width:100*Math.min(step,L.steps.length)/L.steps.length+'%'}}/></div>
    {!done?<section className="card mono-lesson-action">
      <small className="muted">{n(step+1)} / {n(L.steps.length)}</small>
      {D&&<div className="diagram-wrap"><D/></div>}
      <p className="lead">{s.text[lang]}</p>
      {L.id==='knot-school'&&<Btn block kind="primary" onClick={()=>go('learn/knot-school')}>{lang==='fa'?'باز کردن مدرسه گره':'Open Knot school'}</Btn>}
      {L.id==='firstalpha'&&<Btn block kind="primary" onClick={()=>go('learn/first-alpha-row')}>{lang==='fa'?'شروع ردیف اول با راهنما':'Start the guided first row'}</Btn>}
      <div className="mono-lesson-nav"><Btn disabled={step===0} onClick={()=>move(step-1)}>{t('back')}</Btn><Btn kind="primary" data-testid="lesson-next" onClick={()=>move(step+1)}>{lang==='fa'?'آماده‌ام، مرحله بعد':'Ready, next step'}</Btn></div>
    </section>:<section className="card mono-lesson-action">
      <h2>{lang==='fa'?'این درس تمام شد':'Lesson complete'}</h2>
      <p>{lang==='fa'?'اگر حرکت را با نخ واقعی انجام نداده‌اید، قبل از درس بعد تمرین کنید.':'If you have not tried this with real threads, practise before the next lesson.'}</p>
      {(L.id==='candy'||L.id==='chevron')&&<Btn block kind="primary" onClick={()=>go(L.id==='candy'?'learn/normal-candy':'learn/normal-chevron')}>{lang==='fa'?'شروع تمرین تعاملی با نخ واقعی':'Start interactive physical practice'}</Btn>}
      {L.practice&&L.id!=='candy'&&L.id!=='chevron'&&<div className="hscroll">{L.practice.map(id=>{const item=LIBRARY.find(x=>x.id===id);return item?<LibCard key={id} item={item}/>:null;})}</div>}
      <Btn onClick={()=>move(0)}>{lang==='fa'?'مرور درس':'Repeat lesson'}</Btn>
      <Btn kind="primary" block onClick={()=>go(next?'learn/'+next.id:'learn')}>{next?t('nextLesson')+': '+next.title[lang]:t('learn')}</Btn>
    </section>}
  </>;
}
