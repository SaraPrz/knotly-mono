import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useStore} from './store';
import {renderBracelet} from '../core/render';
import {wristFit} from '../core/wrist-fit';
import {drawWristScene} from '../core/wrist-scene';
import type {Closure,WeaveGrid,Plan} from '../core/types';
export function WristTryOn({grid,plan,aspect,widthCm,lengthCm,wristCm,closure,onWristChange}:{grid:WeaveGrid;plan:Plan;aspect:number;widthCm:number;lengthCm:number;wristCm:number;closure:Closure;onWristChange?:(v:number)=>void}){
 const {lang,n}=useStore(),fa=lang==='fa';
 const [localWrist,setLocalWrist]=useState(wristCm),[rotation,setRotation]=useState(0),[shape,setShape]=useState(.72),[skin,setSkin]=useState(0);
 const drag=useRef<{x:number;rotation:number}|null>(null);
 const circumference=onWristChange?wristCm:localWrist;
 const fit=wristFit(circumference,lengthCm,closure);
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const texture=useMemo(()=>renderBracelet(grid,plan,{px:12,aspect,view:'front',shape:'flat',closure,ends:false,baseColor:plan.palette[plan.baseColor]}),[grid,plan,aspect,closure]);
 useEffect(()=>{
  const c=canvasRef.current;if(!c)return;
  drawWristScene(c,texture,{wristCm:circumference,widthCm,lengthCm,closure,rotation,shape,skin,cord:plan.palette[plan.baseColor]});
 },[texture,circumference,widthCm,lengthCm,closure,rotation,shape,skin,plan]);
 return <section className="wrist-tryon" data-testid="wrist-tryon">
  <div className="wrist-title"><div><h3>{fa?'روی مچ چطور دیده می‌شود؟':'Try it on your wrist'}</h3><small>{fa?'مدل حجمی مقیاس‌دار؛ نه عکس واقعی':'Scaled 3D illustration, not a photograph'}</small></div><b>{n(widthCm,1)} cm</b></div>
  <canvas ref={canvasRef} width={720} height={680} role="img" aria-label={fa?'نمای دستبند روی مچ با ابعاد انتخاب‌شده':'Scaled bracelet on a wrist'} data-testid="wrist-canvas" style={{touchAction:"pan-y",cursor:"grab"}} onPointerDown={e=>{drag.current={x:e.clientX,rotation};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(drag.current)setRotation(Math.round(Math.max(-180,Math.min(180,drag.current.rotation+(e.clientX-drag.current.x)*1.3))));}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}/>
  <label className="wrist-range"><span>{fa?'دور مچ':'Wrist circumference'} <b>{n(circumference,1)} cm</b></span><input type="range" min={10} max={26} step={.5} value={circumference} data-testid="wrist-circumference" onChange={e=>(onWristChange??setLocalWrist)(Number(e.target.value))}/></label>
  <label className="wrist-range"><span>{fa?'چرخاندن مچ':'Rotate hand'} <b>{n(rotation)}°</b></span><input type="range" min={-180} max={180} step={5} value={rotation} onChange={e=>setRotation(Number(e.target.value))} data-testid="wrist-rotation"/></label>
  <div className="wrist-skin"><span>{fa?'رنگ مدل دست':'Hand model tone'}</span>{['#e9c0a1','#bf8b6a','#875943','#5c392c'].map((h,i)=><button type="button" key={h} style={{background:h}} aria-label={(fa?'رنگ ':'Tone ')+(i+1)} aria-pressed={skin===i} onClick={()=>setSkin(i)}/>)}</div><details><summary>{fa?'شکل مقطع مچ (اختیاری)':'Wrist shape (optional)'}</summary><label className="wrist-range"><span>{fa?'بیضی‌تر ← گردتر':'Flatter ↔ rounder'}</span><input type="range" min={.55} max={1} step={.05} value={shape} onChange={e=>setShape(Number(e.target.value))}/></label></details>
  <div className="wrist-fit" data-testid="wrist-fit" data-gap={fit.gap.toFixed(2)}><b>{Math.abs(fit.difference)<=.6?(fa?'نزدیک به اندازه پیشنهادی':'Near suggested fit'):fit.difference>0?(fa?'بلندتر از اندازه پیشنهادی':'Longer than suggested'): (fa?'کوتاه‌تر از اندازه پیشنهادی':'Shorter than suggested')}</b><span>{fa?'طول بافت':'Woven length'}: {n(lengthCm,1)} cm · {fa?'پوشش دور مچ با لقی تخمینی':'Coverage with estimated ease'}: {n(fit.coverage*100,0)}%</span><small>{fit.gap<0?(fa?'طول اضافه: ':'Excess length: ')+n(-fit.gap,1)+' cm':(fa?'فاصله باقی‌مانده برای اتصال: ':'Remaining closure gap: ')+n(fit.gap,1)+' cm'}</small></div>
  {widthCm>5&&<small className="muted">{fa?'برای دستبندهای خیلی پهن، تغییر شکل پوست و خم شدن پارچه شبیه‌سازی نشده است.':'For very wide cuffs, skin deformation and fabric bending are not simulated.'}</small>}
  <small className="muted">{fa?'شکل مچ و فاصله بندها تقریبی‌اند. اندازه نهایی به نخ، کشش و نوع بستن بستگی دارد.':'Wrist shape and closure gap are approximate. Actual fit depends on thread, tension and tying.'}</small>
 </section>;
}
