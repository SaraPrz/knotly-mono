import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useStore} from './store';
import {renderBracelet} from '../core/render';
import {wristEllipse,wristFit} from '../core/wrist-fit';
import type {Closure,WeaveGrid,Plan} from '../core/types';
export function WristTryOn({grid,plan,aspect,widthCm,lengthCm,wristCm,closure,onWristChange}:{grid:WeaveGrid;plan:Plan;aspect:number;widthCm:number;lengthCm:number;wristCm:number;closure:Closure;onWristChange?:(v:number)=>void}){
 const {lang,n}=useStore(),fa=lang==='fa';
 const [localWrist,setLocalWrist]=useState(wristCm),[rotation,setRotation]=useState(0),[shape,setShape]=useState(.72);
 const circumference=onWristChange?wristCm:localWrist;
 const fit=wristFit(circumference,lengthCm,closure);
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const texture=useMemo(()=>renderBracelet(grid,plan,{px:12,aspect,view:'front',shape:'flat',closure,ends:false,baseColor:plan.palette[plan.baseColor]}),[grid,plan,aspect,closure]);
 useEffect(()=>{
  const c=canvasRef.current;if(!c)return;
  const ctx=c.getContext('2d')!,W=c.width,H=c.height,cx=W/2,cy=H*.53;
  const body=wristEllipse(circumference,shape),band=wristEllipse(fit.circumference,shape);
  const scale=Math.min(44,(W-100)/Math.max(body.a*2.9,band.a*2),(H-105)/Math.max(13,widthCm+4));
  const arm=body.a*scale,bandHalf=band.a*scale,bh=widthCm*scale;
  ctx.clearRect(0,0,W,H);ctx.fillStyle='#e7e1d7';ctx.fillRect(0,0,W,H);
  const skin=ctx.createLinearGradient(cx-arm*1.35,0,cx+arm*1.35,0);
  skin.addColorStop(0,'#b48469');skin.addColorStop(.33,'#e0b69a');skin.addColorStop(.6,'#edc9ad');skin.addColorStop(1,'#b88870');
  ctx.beginPath();ctx.moveTo(cx-arm*1.28,H+4);ctx.bezierCurveTo(cx-arm*1.05,cy+110,cx-arm,cy+40,cx-arm,cy);
  ctx.bezierCurveTo(cx-arm,cy-45,cx-arm*1.2,cy-75,cx-arm*1.3,cy-120);
  ctx.lineTo(cx-arm*1.28,-4);ctx.lineTo(cx+arm*1.34,-4);
  ctx.bezierCurveTo(cx+arm*1.48,cy-100,cx+arm*1.04,cy-50,cx+arm,cy);
  ctx.bezierCurveTo(cx+arm,cy+65,cx+arm*1.17,cy+130,cx+arm*1.34,H+4);
  ctx.closePath();ctx.fillStyle=skin;ctx.fill();
  ctx.strokeStyle='#9e6d542b';ctx.lineWidth=2;for(let i=0;i<2;i++){ctx.beginPath();ctx.moveTo(cx-arm*.7,cy-bh/2-12-i*7);ctx.quadraticCurveTo(cx,cy-bh/2-7-i*7,cx+arm*.72,cy-bh/2-12-i*7);ctx.stroke();}
  const cover=fit.coverage,fraction=Math.min(1,fit.circumference/Math.max(.001,lengthCm)),slices=Math.max(180,grid.rows*4),start=-cover/2+rotation/360;
  for(let i=0;i<slices;i++){
    const u=i/slices,v=(i+1)/slices,p=band.point(start+u*cover),q=band.point(start+v*cover);
    if(p.z<=0||q.z<=0)continue;
    const x=cx+Math.min(p.x,q.x)*scale,dx=Math.abs(q.x-p.x)*scale+.65;
    ctx.drawImage(texture,u*fraction*texture.width,0,Math.max(.2,(v-u)*fraction*texture.width),texture.height,x,cy-bh/2,dx,bh);
    ctx.fillStyle='rgba(0,0,0,'+(.34*(1-Math.max(0,p.z/band.b)))+')';ctx.fillRect(x,cy-bh/2,dx,bh);
  }
  if(fit.gap>0&&fit.gap<=fit.desiredGap+1){
   ctx.strokeStyle=plan.palette[plan.baseColor];ctx.lineWidth=Math.max(2,scale*.075);ctx.lineCap='round';
   for(const dy of [-3,3]){ctx.beginPath();let drawing=false;
    for(let i=0;i<=100;i++){const p=band.point(start+cover+(1-cover)*i/100);if(p.z<=0){drawing=false;continue;}const x=cx+p.x*scale,y=cy+dy;if(!drawing){ctx.moveTo(x,y);drawing=true;}else ctx.lineTo(x,y);}ctx.stroke();
   }
  }
  const x=Math.min(W-24,cx+bandHalf+25);ctx.strokeStyle='#46504a';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(x,cy-bh/2);ctx.lineTo(x,cy+bh/2);for(const y of [cy-bh/2,cy+bh/2]){ctx.moveTo(x-5,y);ctx.lineTo(x+5,y);}ctx.stroke();
 },[texture,circumference,fit.circumference,fit.coverage,fit.gap,fit.desiredGap,lengthCm,widthCm,rotation,shape,grid.rows,plan]);
 return <section className="wrist-tryon" data-testid="wrist-tryon">
  <div className="wrist-title"><div><h3>{fa?'روی مچ چطور دیده می‌شود؟':'Try it on your wrist'}</h3><small>{fa?'شبیه‌سازی مقیاس‌دار، نه عکس واقعی':'Scaled illustration, not a photograph'}</small></div><b>{n(widthCm,1)} cm</b></div>
  <canvas ref={canvasRef} width={600} height={540} role="img" aria-label={fa?'نمای دستبند روی مچ با ابعاد انتخاب‌شده':'Scaled bracelet on a wrist'} data-testid="wrist-canvas"/>
  <label className="wrist-range"><span>{fa?'دور مچ':'Wrist circumference'} <b>{n(circumference,1)} cm</b></span><input type="range" min={10} max={26} step={.5} value={circumference} data-testid="wrist-circumference" onChange={e=>(onWristChange??setLocalWrist)(Number(e.target.value))}/></label>
  <label className="wrist-range"><span>{fa?'چرخاندن مچ':'Rotate wrist'} <b>{n(rotation)}°</b></span><input type="range" min={-180} max={180} step={5} value={rotation} onChange={e=>setRotation(Number(e.target.value))} data-testid="wrist-rotation"/></label>
  <details><summary>{fa?'شکل مقطع مچ (اختیاری)':'Wrist shape (optional)'}</summary><label className="wrist-range"><span>{fa?'بیضی‌تر ← گردتر':'Flatter ↔ rounder'}</span><input type="range" min={.55} max={1} step={.05} value={shape} onChange={e=>setShape(Number(e.target.value))}/></label></details>
  <div className="wrist-fit" data-testid="wrist-fit" data-gap={fit.gap.toFixed(2)}><b>{Math.abs(fit.difference)<=.6?(fa?'نزدیک به اندازه پیشنهادی':'Near suggested fit'):fit.difference>0?(fa?'بلندتر از اندازه پیشنهادی':'Longer than suggested'): (fa?'کوتاه‌تر از اندازه پیشنهادی':'Shorter than suggested')}</b><span>{fa?'طول بافت':'Woven length'}: {n(lengthCm,1)} cm · {fa?'پوشش دور مچ با لقی تخمینی':'Coverage with estimated ease'}: {n(fit.coverage*100,0)}%</span><small>{fit.gap<0?(fa?'طول اضافه: ':'Excess length: ')+n(-fit.gap,1)+' cm':(fa?'فاصله باقی‌مانده برای اتصال: ':'Remaining closure gap: ')+n(fit.gap,1)+' cm'}</small></div>
  <small className="muted">{fa?'شکل مچ و فاصله بندها تقریبی‌اند. اندازه نهایی به نخ، کشش و نوع بستن بستگی دارد.':'Wrist shape and closure gap are approximate. Actual fit depends on thread, tension and tying.'}</small>
 </section>;
}
