import React,{useEffect,useRef,useState} from 'react';
import {Btn,Slider} from './components';
import {removeBackground} from '../core/imageproc';
import {useStore} from './store';

export function SubjectEditor({source,edited,onApply,onClose}:{source:HTMLCanvasElement;edited?:HTMLCanvasElement|null;onApply:(c:HTMLCanvasElement,mask:HTMLCanvasElement)=>void;onClose:()=>void}){
  const {lang}=useStore(),fa=lang==='fa';
  const ref=useRef<HTMLCanvasElement>(null), original=useRef<ImageData|null>(null);
  const history=useRef<ImageData[]>([]),pointer=useRef<number|null>(null),last=useRef<[number,number]|null>(null);
  const [mode,setMode]=useState<'remove'|'restore'>('remove'),[size,setSize]=useState(7),[tolerance,setTolerance]=useState(30),[count,setCount]=useState(0);
  useEffect(()=>{
    const c=ref.current!;c.width=source.width;c.height=source.height;
    const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(source,0,0);
    original.current=ctx.getImageData(0,0,c.width,c.height);if(edited&&edited.width===c.width&&edited.height===c.height){ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(edited,0,0);}history.current=[];setCount(0);
  },[source,edited]);
  const snapshot=()=>{
    const c=ref.current!,ctx=c.getContext('2d')!;
    history.current.push(ctx.getImageData(0,0,c.width,c.height));
    if(history.current.length>8)history.current.shift();setCount(history.current.length);
  };
  const undo=()=>{const im=history.current.pop();if(im)ref.current!.getContext('2d')!.putImageData(im,0,0);setCount(history.current.length);};
  const paint=(e:React.PointerEvent<HTMLCanvasElement>)=>{
    const c=ref.current!,r=c.getBoundingClientRect(),ctx=c.getContext('2d')!,x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
    const from=last.current??[x,y],radius=Math.max(2,Math.min(c.width,c.height)*size/100/2);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=radius*2;
    if(mode==='remove'){
      ctx.globalCompositeOperation='destination-out';ctx.beginPath();ctx.moveTo(from[0],from[1]);ctx.lineTo(x+.001,y);ctx.stroke();
    }else{
      // Restore pixels from the unmodified source, inside a swept brush mask.
      const left=Math.max(0,Math.floor(Math.min(x,from[0])-radius-1)),top=Math.max(0,Math.floor(Math.min(y,from[1])-radius-1));
      const right=Math.min(c.width,Math.ceil(Math.max(x,from[0])+radius+1)),bottom=Math.min(c.height,Math.ceil(Math.max(y,from[1])+radius+1));
      if(right>left&&bottom>top&&original.current){
        const im=ctx.getImageData(left,top,right-left,bottom-top),orig=original.current,dx=x-from[0],dy=y-from[1],len=dx*dx+dy*dy;
        for(let yy=top;yy<bottom;yy++)for(let xx=left;xx<right;xx++){
          const t=len?Math.max(0,Math.min(1,((xx-from[0])*dx+(yy-from[1])*dy)/len)):0;
          if(Math.hypot(xx-from[0]-t*dx,yy-from[1]-t*dy)>radius)continue;
          const a=((yy-top)*im.width+xx-left)*4,b=(yy*c.width+xx)*4;
          for(let ch=0;ch<4;ch++)im.data[a+ch]=orig.data[b+ch];
        }
        ctx.putImageData(im,left,top);
      }
    }
    ctx.restore();last.current=[x,y];
  };
  const auto=()=>{snapshot();const c=ref.current!,ctx=c.getContext('2d')!,im=ctx.getImageData(0,0,c.width,c.height);removeBackground(im,tolerance);ctx.putImageData(im,0,0);};
  const apply=(crop:boolean)=>{
    const c=ref.current!,d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;
    let x0=c.width,y0=c.height,x1=-1,y1=-1;
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(d[(y*c.width+x)*4+3]>=128){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
    if(x1<0){setEmpty(true);return;}setEmpty(false);
    const out=document.createElement('canvas'),pad=Math.ceil(Math.max(x1-x0,y1-y0)*.05);
    if(crop){x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(c.width-1,x1+pad);y1=Math.min(c.height-1,y1+pad);}else{x0=0;y0=0;x1=c.width-1;y1=c.height-1;}
    out.width=x1-x0+1;out.height=y1-y0+1;out.getContext('2d')!.drawImage(c,x0,y0,out.width,out.height,0,0,out.width,out.height);const mask=document.createElement('canvas');mask.width=c.width;mask.height=c.height;mask.getContext('2d')!.drawImage(c,0,0);onApply(out,mask);
  };
  const [empty,setEmpty]=useState(false);
  return <section className="card mono-subject" data-testid="subject-editor">
    <h3>{fa?'سوژه را جدا کنید':'Clean up the subject'}</h3>
    <p className="muted small">{fa?'پس‌زمینه را حذف کنید یا قسمت‌های مهم را برگردانید. تصویر اصلی تغییر نمی‌کند.':'Remove unwanted areas or restore important details. Your original stays unchanged.'}</p>
    <div className="mono-brush-row"><Btn small onClick={auto} data-testid="auto-mask">{fa?'حذف پس‌زمینه مشابه':'Remove similar background'}</Btn><Btn small disabled={!count} onClick={undo} data-testid="mask-undo">{fa?'برگرداندن':'Undo'}</Btn></div>
    <canvas ref={ref} className="mono-mask-canvas checker" style={{width:`min(100%, ${430*source.width/source.height}px)`}} data-testid="mask-canvas" aria-label={fa?'ویرایش سوژه تصویر':'Image subject brush'} onPointerDown={e=>{if(pointer.current!==null)return;pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);snapshot();last.current=null;paint(e);}} onPointerMove={e=>{if(pointer.current===e.pointerId)paint(e);}} onPointerUp={e=>{if(pointer.current===e.pointerId){paint(e);pointer.current=null;last.current=null;}}} onPointerCancel={()=>{pointer.current=null;last.current=null;}}/>
    <div className="mono-brush-row"><Btn kind={mode==='remove'?'primary':'soft'} onClick={()=>setMode('remove')} aria-pressed={mode==='remove'}>{fa?'پاک کردن':'Erase'}</Btn><Btn kind={mode==='restore'?'primary':'soft'} onClick={()=>setMode('restore')} aria-pressed={mode==='restore'}>{fa?'برگرداندن جزئیات':'Restore'}</Btn></div>
    <Slider label={fa?'اندازه قلم':'Brush size'} value={size} min={2} max={30} onChange={setSize} unit="%"/>
    <Slider label={fa?'حساسیت حذف خودکار':'Automatic removal tolerance'} value={tolerance} min={0} max={100} onChange={setTolerance}/>
    {empty&&<p role="alert">{fa?'سوژه‌ای باقی نمانده است. قسمتی را برگردانید.':'Nothing remains. Restore part of the subject first.'}</p>}
    <Btn kind="primary" block data-testid="apply-mask" onClick={()=>apply(true)}>{fa?'استفاده از سوژه و حذف حاشیه':'Use subject & trim margins'}</Btn>
    <Btn block onClick={()=>apply(false)}>{fa?'حفظ اندازه تصویر':'Keep original framing'}</Btn>
    <Btn kind="ghost" block onClick={onClose}>{fa?'انصراف':'Cancel'}</Btn>
  </section>;
}
