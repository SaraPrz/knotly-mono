import {rgbToOklab,labDist,type Lab} from './color';
// Small, bounded source inspection. Only apply confident two-tone defaults.
// Never erase background or crop opaque content automatically.
export function profileSource(src:HTMLCanvasElement){
 const c=document.createElement('canvas');c.width=64;c.height=64;
 const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(src,0,0,64,64);
 const d=ctx.getImageData(0,0,64,64).data;
 let transparent=0;const points:Lab[]=[],border:Lab[]=[];
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const i=(y*64+x)*4;
  if(d[i+3]<128){transparent++;continue;}
  const a=rgbToOklab([d[i],d[i+1],d[i+2]]);points.push(a);
  if(!x||!y||x===63||y===63)border.push(a);
 }
 const mean=(a:Lab[]):Lab=>[a.reduce((s,p)=>s+p[0],0)/a.length,a.reduce((s,p)=>s+p[1],0)/a.length,a.reduce((s,p)=>s+p[2],0)/a.length];
 const bg=border.length?mean(border):null;
 const uniform=bg&&border.filter(a=>labDist(a,bg)<.085).length/border.length>.9;
 const foreground=bg?points.filter(a=>labDist(a,bg)>.25):[];
 const fg=foreground.length?mean(foreground):null;
 const twoTone=!!(uniform&&fg&&foreground.length>points.length*.015&&points.filter(a=>Math.min(labDist(a,bg!),labDist(a,fg))<.12).length/points.length>.94);
 const hex=(v:number)=>v.toString(16).padStart(2,'0');
 // Use the nearest actual opaque border sample as padding, not the average of
 // foreground and background. This prevents a cream frame around black art.
 let bgColor:string|undefined;
 if(uniform&&transparent<100){
   let best=Infinity;
   for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    if(x&&y&&x!==63&&y!==63)continue;const i=(y*64+x)*4;if(d[i+3]<128)continue;
    const e=labDist(rgbToOklab([d[i],d[i+1],d[i+2]]),bg!);
    if(e<best){best=e;bgColor='#'+hex(d[i])+hex(d[i+1])+hex(d[i+2]);}
   }
 }
 return {twoTone,bgColor,transparent:transparent>100};
}
