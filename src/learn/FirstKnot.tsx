import React,{useEffect,useState} from 'react';
import {Header,Btn} from '../ui/components';
import {KnotAnim} from '../ui/KnotAnim';
import {useStore,go,newProject} from '../ui/store';
import {getKV,setKV} from '../core/storage';
import {fromAscii} from '../core/gridops';

const actions=[
  {en:'Cut two pieces of embroidery floss, about 30 cm each, in two contrasting colours. Keep all six strands together.',fa:'دو تکه نخ گلدوزی به طول حدود ۳۰ سانتی‌متر و با دو رنگ متفاوت ببرید. هر شش لا را کنار هم نگه دارید.'},
  {en:'Tie the two threads together near their top ends. Tape the knot to a table. Place the working thread on the left and the base thread on the right.',fa:'دو نخ را نزدیک سرشان به هم گره بزنید و گره را با چسب روی میز ثابت کنید. نخ گره‌زن سمت چپ و نخ پایه سمت راست باشد.'},
  {en:'Hold the blue base thread taut. Lay the orange thread over it, leaving the loop on the left like the number 4.',fa:'نخ پایه آبی را کشیده نگه دارید. نخ نارنجی را از روی آن رد کنید تا حلقه سمت چپ مانند عدد ۴ انگلیسی بماند.'},
  {en:'Pass the orange end under the blue thread and up through the loop. Do not tighten yet.',fa:'سر نخ نارنجی را از زیر نخ آبی رد کنید و از داخل حلقه بیرون بیاورید. هنوز گره را سفت نکنید.'},
  {en:'Keep the blue thread taut and pull the orange end upward until the first half-knot reaches the top.',fa:'نخ آبی را کشیده نگه دارید و سر نارنجی را به بالا بکشید تا نیم‌گره اول به بالای کار برسد.'},
  {en:'Use the same orange thread to make the number 4 again, over the same blue thread.',fa:'با همان نخ نارنجی، دوباره روی همان نخ آبی شکل ۴ را بسازید.'},
  {en:'Pass the orange end under the blue thread and through the loop again.',fa:'دوباره سر نخ نارنجی را از زیر نخ آبی و داخل حلقه رد کنید.'},
  {en:'Pull the second half-knot snug against the first. Two half-knots make one complete forward knot.',fa:'نیم‌گره دوم را کنار اولی محکم کنید. دو نیم‌گره با هم یک گره کامل رو به جلو می‌سازند.'},
  {en:'Check your result: the orange knot should sit snugly on the blue base, without a loose loop. Undo and repeat if needed. This is a self-check, not an automatic inspection.',fa:'نتیجه را بررسی کنید: گره نارنجی باید بدون حلقه شل روی نخ آبی بنشیند. در صورت نیاز بازش کنید و دوباره تمرین کنید. این بررسی را خودتان انجام می‌دهید.'},
];
function Setup({stage,fa}:{stage:number;fa:boolean}){
 return <svg viewBox="0 0 300 210" role="img" aria-label={fa?'دو نخ تمرینی':'Two practice threads'} style={{direction:'ltr',width:'100%',maxHeight:280}}>
   {stage===1&&<><rect x="94" y="12" width="112" height="32" rx="4" fill="#d9c4a0" opacity=".8"/><circle cx="150" cy="38" r="10" fill="#a96b49"/></>}
   <path d={stage===0?'M90 26 C92 82 90 140 90 184':'M150 38 Q112 46 105 85 L105 184'} stroke="#a84424" strokeWidth="12" fill="none" strokeLinecap="round"/>
   <path d={stage===0?'M205 26 C203 82 205 140 205 184':'M150 38 Q191 46 195 85 L195 184'} stroke="#205a95" strokeWidth="12" fill="none" strokeLinecap="round"/>
   <path d={stage===0?'M88 26 L88 184':'M148 38 Q110 46 103 85 L103 184'} stroke="#ed8a60" strokeWidth="4" fill="none" strokeLinecap="round"/>
   <path d={stage===0?'M203 26 L203 184':'M148 38 Q189 46 193 85 L193 184'} stroke="#70b1e6" strokeWidth="4" fill="none" strokeLinecap="round"/>
   <text x="90" y="202" fill="currentColor" textAnchor="middle" fontSize="13">{fa?'گره‌زن':'Working'}</text><text x="205" y="202" fill="currentColor" textAnchor="middle" fontSize="13">{fa?'پایه':'Base'}</text>
 </svg>;
}
export function FirstKnot(){
 const {lang,t,n,saveProject}=useStore(),fa=lang==='fa';
 const [step,setStep]=useState(0),[ready,setReady]=useState(false),[playing,setPlaying]=useState(false),[replay,setReplay]=useState(0),[creating,setCreating]=useState(false);
 useEffect(()=>{let alive=true;getKV<number>('first-knot-step').then(v=>{if(alive){setStep(Math.max(0,Math.min(actions.length,v??0)));setReady(true);}});return()=>{alive=false;};},[]);
 const move=(v:number)=>{setPlaying(false);setStep(v);setReplay(k=>k+1);void setKV('first-knot-step',v);};
 const done=step>=actions.length,phase=step>=8?1:[.34,.71,1][Math.max(0,step-2)%3],active=step>=8?2:step>=5?1:0;
 const practice=async()=>{if(creating)return;setCreating(true);try{
   const motif=fromAscii(['.....','.....','.....','..#..','.#.#.','..#..','.....','.....'],{'#':1},['#2f7fc1','#e8673c'],0);
   const p=newProject(fa?'نمونه کوچک آلفا':'Small alpha sampler',motif,{},{orientation:'vertical',lengthMode:'manual',wovenLengthCm:2,layout:'single',straightEdges:false,carry:'float',colorSwitch:'regular'});
   const saved=await saveProject(p);go('project/'+saved.id);
 }finally{setCreating(false);}};
 return <div className="page lesson"><Header title={fa?'اولین گره من':'My first knot'} back="learn"/>
  {!ready?<p role="status">{fa?'در حال باز کردن تمرین…':'Opening practice…'}</p>:<>
   <div className="bar" role="progressbar" aria-valuenow={step} aria-valuemin={0} aria-valuemax={actions.length}><i style={{width:step/actions.length*100+'%'}}/></div>
   {done?<section className="card mono-lesson-action"><h2>{fa?'حالا یک نمونه کوچک بباف':'Now weave a tiny sampler'}</h2><p>{fa?'برای تمرین رج رفت و برگشت و تغییر رنگ، یک نمونه کوتاه با ۵ نخ پایه بساز. لازم نیست یک دستبند کامل ببافی.':'Practise alternating rows and colour changes on five base strings. You do not need to make a full bracelet yet.'}</p><Btn block kind="primary" data-testid="first-sampler" disabled={creating} onClick={practice}>{fa?'آماده‌سازی نمونه تمرینی':'Prepare practice sampler'}</Btn><Btn onClick={()=>go('learn/backward')}>{fa?'یادگیری گره عقب':'Learn the backward knot'}</Btn><Btn kind="ghost" onClick={()=>move(0)}>{fa?'تکرار تمرین':'Repeat practice'}</Btn></section>:<section className="card mono-lesson-action">
    <small className="muted">{n(step+1)} / {n(actions.length)}</small>
    {step<2?<Setup stage={step} fa={fa}/>:<><KnotAnim hitches={['f','f']} active={active} color="#e8673c" baseColor="#2f7fc1" playing={playing} manualProgress={playing?undefined:phase} speed={.6} view="front" replayKey={replay} labels={{over:t('over'),under:t('under'),through:t('throughLoop'),pull:t('pull'),base:t('baseString'),carried:t('carriedShort')}} onDone={()=>setPlaying(false)}/>{step<8&&<Btn small onClick={()=>{setReplay(v=>v+1);setPlaying(true);}}>{fa?'نمایش حرکت نیم‌گره':'Watch half-knot motion'}</Btn>}</>}
    <p className="lead" data-testid="first-knot-action">{actions[step][lang]}</p><p className="muted small">{fa?'نخ‌های خودت را به جای رنگ‌های نمونه استفاده کن.':'Use your own two colours in place of the demonstration colours.'}</p>
    <div className="mono-lesson-nav"><Btn disabled={step===0} onClick={()=>move(step-1)}>{t('back')}</Btn><Btn kind="primary" data-testid="first-knot-next" onClick={()=>move(step+1)}>{fa?'انجام دادم':'I did it'}</Btn></div>
   </section>}
  </>}
 </div>;
}
