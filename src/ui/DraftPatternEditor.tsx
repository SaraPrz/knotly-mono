import React,{useEffect,useRef,useState} from 'react';
import {useStore} from './store';
import {Btn,CanvasView} from './components';
import {line,setCell,floodFill} from '../core/gridops';
import type {Motif} from '../core/types';
export function DraftPatternEditor({motif,source,onApply,onClose}:{motif:Motif;source:HTMLCanvasElement;onApply:(m:Motif)=>void;onClose:()=>void}){
 const {lang,n}=useStore(),fa=lang==='fa';
 const [m,setM]=useState(motif),[history,setHistory]=useState<Motif[]>([]),[future,setFuture]=useState<Motif[]>([]);
 const [color,setColor]=useState(Math.min(1,m.palette.length-1)),[tool,setTool]=useState<'draw'|'erase'|'fill'|'pick'|'pan'>('draw'),[zoom,setZoom]=useState(24),[custom,setCustom]=useState('#ffffff');
 const ref=useRef<HTMLCanvasElement>(null),current=useRef(m),stroke=useRef<{id:number;last:[number,number];before:Motif}|null>(null);
 const update=(v:Motif)=>{current.current=v;setM(v);};
 const remember=(before:Motif)=>{setHistory(h=>[...h.slice(-49),before]);setFuture([]);};
 const change=(v:Motif)=>{if(v===current.current)return;remember(current.current);update(v);};
 useEffect(()=>{const c=ref.current;if(!c)return;c.width=m.w*zoom;c.height=m.h*zoom;const ctx=c.getContext('2d')!;
  for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++){ctx.fillStyle=m.palette[m.cells[y*m.w+x]];ctx.fillRect(x*zoom,y*zoom,zoom,zoom);}
  ctx.strokeStyle='#8888';ctx.lineWidth=1;ctx.beginPath();for(let x=0;x<=m.w;x++){ctx.moveTo(x*zoom+.5,0);ctx.lineTo(x*zoom+.5,c.height);}for(let y=0;y<=m.h;y++){ctx.moveTo(0,y*zoom+.5);ctx.lineTo(c.width,y*zoom+.5);}ctx.stroke();
 },[m,zoom]);
 const at=(e:React.PointerEvent<HTMLCanvasElement>):[number,number]=>{const r=e.currentTarget.getBoundingClientRect();return [Math.max(0,Math.min(m.w-1,Math.floor((e.clientX-r.left)*m.w/r.width))),Math.max(0,Math.min(m.h-1,Math.floor((e.clientY-r.top)*m.h/r.height)))];};
 const finish=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(stroke.current?.id!==e.pointerId)return;if(current.current!==stroke.current.before)remember(stroke.current.before);stroke.current=null;};
 const close=()=>{if(m===motif||window.confirm(fa?'اصلاحات ذخیره نشده کنار گذاشته شوند؟':'Discard unapplied edits?'))onClose();};
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old;};},[]);
 return <div className="draft-editor-overlay" role="dialog" aria-modal="true" aria-label={fa?'اصلاح دستی الگو':'Edit pattern'}><div className="draft-editor">
  <header><div><h2>{fa?'اصلاح دستی الگو':'Edit your pattern'}</h2><small>{fa?'هر خانه، یک گره واقعی':'Every square is a real knot'} · {n(m.w)} × {n(m.h)}</small></div><Btn small kind="ghost" onClick={close}>{fa?'لغو':'Cancel'}</Btn></header>
  <div className="draft-reference"><CanvasView canvas={source} alt={fa?'عکس مرجع':'Reference photo'}/><p>{fa?'رنگ را انتخاب کن و روی خانه موردنظر بزن. برای چشم‌ها یا خطوط ریز، بزرگ‌نمایی کن.':'Choose a colour and tap a square. Zoom in to fix eyes or thin lines.'}</p></div>
  <div className="draft-palette"><span>{fa?'رنگ گره':'Knot colour'}</span><div className="studio-bg-swatches">{m.palette.map((hex,i)=><button type="button" key={i} style={{background:hex}} aria-label={hex} data-testid={'draft-color-'+i} aria-pressed={i===color&&tool==='draw'} onClick={()=>{setColor(i);setTool('draw');}}/>)}</div><div className="draft-add"><input type="color" aria-label={fa?'رنگ جدید':'New colour'} value={custom} onChange={e=>setCustom(e.target.value)}/><Btn small disabled={m.palette.length>=8&&!m.palette.includes(custom)} onClick={()=>{const i=m.palette.indexOf(custom);if(i>=0)setColor(i);else{change({...m,palette:[...m.palette,custom]});setColor(m.palette.length);}setTool('draw');}}>{fa?'افزودن رنگ':'Add colour'}</Btn><small>{n(m.palette.length)}/8</small></div></div>
  <div className="draft-tools">{(['draw','erase','fill','pick','pan'] as const).map(v=><button key={v} className={'chip '+(tool===v?'on':'')} aria-pressed={tool===v} onClick={()=>setTool(v)}>{(fa?{draw:'قلم',erase:'پاک‌کن',fill:'پر کردن',pick:'برداشتن رنگ',pan:'جابجایی'}:{draw:'Draw',erase:'Erase',fill:'Fill',pick:'Pick colour',pan:'Pan'})[v]}</button>)}<Btn small data-testid="draft-undo" disabled={!history.length} onClick={()=>{const v=history[history.length-1];setFuture(a=>[m,...a]);setHistory(a=>a.slice(0,-1));update(v);setColor(c=>Math.min(c,v.palette.length-1));}}>{fa?'برگشت':'Undo'}</Btn><Btn small disabled={!future.length} onClick={()=>{const v=future[0];setHistory(a=>[...a,m]);setFuture(a=>a.slice(1));update(v);}}>{fa?'تکرار':'Redo'}</Btn></div>
  <label className="draft-zoom">{fa?'بزرگ‌نمایی':'Zoom'} <input type="range" min={10} max={44} step={2} value={zoom} onChange={e=>setZoom(Number(e.target.value))}/></label>
  <div className="draft-grid-scroll" dir="ltr"><canvas ref={ref} data-testid="draft-grid" style={{touchAction:tool==='pan'?'pan-x pan-y':'none'}} aria-label={fa?'شبکه قابل ویرایش':'Editable knot grid'} onPointerDown={e=>{if(stroke.current||tool==='pan')return;const [x,y]=at(e),old=current.current;if(tool==='pick'){setColor(old.cells[y*old.w+x]);setTool('draw');return;}const v=tool==='erase'?old.bg:Math.min(color,old.palette.length-1);if(tool==='fill'){change(floodFill(old,x,y,v));return;}e.currentTarget.setPointerCapture(e.pointerId);stroke.current={id:e.pointerId,last:[x,y],before:old};update(setCell(old,x,y,v));}} onPointerMove={e=>{if(stroke.current?.id!==e.pointerId)return;const [x,y]=at(e),[a,b]=stroke.current.last;if(x===a&&y===b)return;const old=current.current;update(line(old,a,b,x,y,tool==='erase'?old.bg:Math.min(color,old.palette.length-1)));stroke.current.last=[x,y];}} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}/></div>
  <footer><small>{fa?'پاک‌کن، خانه را به رنگ زمینه برمی‌گرداند.':'Erase restores the background colour.'}</small><Btn block kind="primary" data-testid="draft-apply" onClick={()=>onApply(current.current)}>{fa?'اعمال اصلاحات':'Apply edits'}</Btn></footer>
 </div></div>;
}
