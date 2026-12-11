import React,{useEffect,useMemo,useState} from 'react';
import {normalPractice,type Strand} from '../core/normal-practice';
import {getKV,setKV} from '../core/storage';
import {Header,Btn} from '../ui/components';
import {useStore,go} from '../ui/store';
import {KnotAnim} from '../ui/KnotAnim';
const colors=['#c4623a','#2f7fc1','#e0b548','#3f805d'];
function Threads({strands,active,fa}:{strands:Strand[];active:string[];fa:boolean}){
 return <svg viewBox="0 0 320 130" className="normal-threads" style={{direction:"ltr"}} role="img" aria-label={fa?'ترتیب نخ‌ها از چپ به راست':'Physical left-to-right strand order'}>
  <rect x="14" y="6" width="292" height="22" rx="6" fill="#aa9578" opacity=".35"/>
  {strands.map((s,i)=>{const x=28+i*264/Math.max(1,strands.length-1),on=active.includes(s.id);return <g key={s.id}><line x1={x} y1="23" x2={x} y2="100" stroke={s.color} strokeWidth={on?11:7} strokeLinecap="round" opacity={!active.length||on?1:.55}/><circle cx={x} cy="112" r="11" fill={s.color}/><text x={x} y="116" fill="#171c19" stroke="#fff" strokeWidth=".2" textAnchor="middle" fontSize="12" fontWeight="bold">{s.id}</text>{on&&<circle cx={x} cy="112" r="13" fill="none" stroke="currentColor" strokeWidth="1.5"/>}</g>})}
 </svg>;
}
export function NormalPractice({kind}:{kind:'candy-stripe'|'chevron'}){
 const {lang,t,n}=useStore(),fa=lang==='fa';
 const plan=useMemo(()=>normalPractice(kind,kind==='chevron'?colors.slice(0,3):colors,2),[kind]);
 const key='normal-practice-v1:'+kind,max=2+plan.steps.length*2;
 const [position,setPosition]=useState(0),[ready,setReady]=useState(false),[playing,setPlaying]=useState(false),[phase,setPhase]=useState(.34),[replay,setReplay]=useState(0),[saving,setSaving]=useState(false);
 useEffect(()=>{let active=true;getKV<number>(key).then(v=>{if(active){setPosition(Math.max(0,Math.min(max,v??0)));setReady(true);}});return()=>{active=false;};},[key,max]);
 const move=async(v:number)=>{if(saving)return;setSaving(true);setPlaying(false);setPhase(.34);setReplay(k=>k+1);try{await setKV(key,v);setPosition(v);}finally{setSaving(false);}};
 const title=kind==='chevron'?'Chevron':'Candy Stripe',step=plan.steps[Math.floor(Math.max(0,position-2)/2)],half=(position-2)%2,done=position>=max;
 return <div className="page lesson normal-practice"><Header title={title} back="learn" sub={fa?'بافت معمولی · تمرین واقعی':'Normal bracelet · hands-on practice'}/>
 {!ready?<p role="status">{fa?'در حال باز کردن تمرین…':'Opening practice…'}</p>:<>
 <div className="bar" role="progressbar" aria-valuenow={position} aria-valuemin={0} aria-valuemax={max}><i style={{width:position/max*100+'%'}}/></div>
 <section className="card mono-lesson-action">
 {position<2?<><h2>{position===0?(fa?'نخ‌ها را آماده کن':'Prepare the threads'):(fa?'نخ‌ها را به ترتیب بچین':'Arrange the threads')}</h2><Threads strands={plan.strands} active={[]} fa={fa}/><p className="lead">{position===0?(fa?'برای این نمونه کوتاه '+n(plan.strands.length)+' تکه نخ ۵۰ سانتی‌متری با رنگ‌های مشخص آماده کن. این طول برای تمرین است، نه دستبند کامل.':'For this short sample, cut '+plan.strands.length+' strands, approximately 50 cm each. This is a practice length, not a full bracelet.'):(fa?'نخ‌ها را مطابق تصویر از چپ به راست بچین؛ بالای آن‌ها را گره بزن و روی میز ثابت کن. در این نوع بافت نخ پایه ثابت نداریم.':'Arrange the strands from physical left to right, tie and secure the top. Normal bracelets have no fixed base strings.')}</p></>:done?<><h2>{fa?'تمرین کامل شد':'Sampler complete'}</h2><Threads strands={plan.final} active={[]} fa={fa}/><p>{fa?'رنگ‌ها باید به صورت نوار مورب یا هفتی ظاهر شده باشند. این تمرین فقط بخشی از یک دستبند است.':'Your sample should show diagonal or V-shaped bands. This is a short sampler, not a full bracelet.'}</p><Btn onClick={()=>move(0)}>{fa?'تمرین دوباره':'Repeat practice'}</Btn><Btn kind="primary" onClick={()=>go('learn')}>{t('learn')}</Btn></>:<>
 <span className="studio-eyebrow">{fa?'نوار':'Stripe'} {n(step.segment)} · {fa?'گره':'Knot'} {n(step.index)}/{n(plan.steps.length)} · {step.type}</span>
 <Threads strands={step.before} active={[step.working.id,step.target.id]} fa={fa}/>
 <KnotAnim hitches={step.hitches} active={half} color={step.working.color} baseColor={step.target.color} playing={playing} manualProgress={playing?undefined:phase} speed={.6} view="front" replayKey={replay} labels={{over:t('over'),under:t('under'),through:t('throughLoop'),pull:t('pull'),base:t('baseString'),carried:t('carriedShort')}} onDone={()=>setPlaying(false)}/>
 <div className="mono-phase-buttons">{[.34,.71,1].map((p,i)=><button key={p} className={'chip '+(phase===p?'on':'')} onClick={()=>{setPlaying(false);setPhase(p);}}>{[t('over'),t('throughLoop'),t('pull')][i]}</button>)}<Btn small onClick={()=>{setPlaying(true);setReplay(x=>x+1);}}>{t('play')}</Btn></div>
 <p className="lead" data-testid="normal-action">{fa?'نخ '+step.target.id+' را کشیده نگه دار. با نخ '+step.working.id+' نیم‌گره '+n(half+1)+' را '+(step.hitches[half]==='f'?'رو به جلو (۴)':'رو به عقب (۴ معکوس)')+' بزن.':'Hold '+step.target.id+' taut. With '+step.working.id+', tie half '+(half+1)+' of the '+(step.hitches[half]==='f'?'forward':'backward')+' knot.'}</p>
 {half===1&&<div className="studio-tip"><b>{fa?'پس از کامل شدن گره، جای نخ‌ها:':'After completing the full knot:'}</b><Threads strands={step.after} active={[step.working.id,step.target.id]} fa={fa}/></div>}
 </>}
 {!done&&<div className="mono-lesson-nav"><Btn disabled={!position||saving} onClick={()=>move(position-1)}>{t('back')}</Btn><Btn kind="primary" data-testid="normal-next" disabled={saving} onClick={()=>move(position+1)}>{fa?'انجام دادم':'I did it'}</Btn></div>}
 </section></>}
 </div>;
}
