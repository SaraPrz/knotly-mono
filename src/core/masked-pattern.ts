// Keep foreground and background identities separate even when thread colours
// coincide. Palette budget includes the background. All operations are local.
import {makeCanvas} from './canvas';
import {exteriorMask} from './subject-background';
import {adjust,drawFramed,kmeans,type ConvertParams} from './imageproc';
import {rgbToOklab,hexToLab,labDist,oklabToRgb,rgbToHex,nearestThread,type Lab} from './color';
import type {Motif} from './types';
export function maskedPatterns(src:HTMLCanvasElement,p:ConvertParams){
 const prepared=makeCanvas();prepared.width=src.width;prepared.height=src.height;
 const ctx=prepared.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(src,0,0);
 const im=ctx.getImageData(0,0,src.width,src.height);
 let transparent=0;for(let i=3;i<im.data.length;i+=4)if(im.data[i]<128)transparent++;
 const mask=exteriorMask(im,{mode:transparent>im.width*im.height*.02?'transparent':'replace',tolerance:Math.max(4,p.bgTolerance*.65)});
 let removed=0;for(let i=0;i<mask.mask.length;i++)if(mask.mask[i]&&im.data[i*4+3]>=128){im.data[i*4+3]=0;removed++;}
 ctx.putImageData(im,0,0);
 const S=8,c=drawFramed(prepared,p.frame,p.w*S,p.h*S,p.cellAspect),d=c.getContext('2d')!.getImageData(0,0,c.width,c.height);
 adjust(d,p.brightness,p.contrast,p.saturation);
 const rgb:Lab[]=[],alpha=new Uint8Array(c.width*c.height),pts:Lab[]=[];
 const step=Math.max(1,Math.floor(alpha.length/8000));
 for(let i=0;i<alpha.length;i++){
  const j=i*4;alpha[i]=d.data[j+3];const lab=rgbToOklab([d.data[j],d.data[j+1],d.data[j+2]]);rgb.push(lab);
  if(alpha[i]>=128&&i%step===0)pts.push(lab);
 }
 if(!pts.length)for(let i=0;i<alpha.length;i++)if(alpha[i]>=128){pts.push(rgb[i]);if(pts.length>=8000)break;}
 const bg=hexToLab(p.bgColor);
 const variants=[{id:'masked-balanced',cut:.5,detail:0},{id:'masked-detail',cut:.74,detail:.16},{id:'masked-clean',cut:.39,detail:0}];
 const centers=pts.length?kmeans(pts,pts.map(()=>1),Math.max(1,p.colors-1),p.seed):[bg];
 // For an actual flat-colour illustration, prefer a dominant observed RGB
 // within each cluster over a centroid shifted by antialiased boundary pixels.
 // Photos with no dominant colour retain their centroid.
 const votes=centers.map(()=>new Map<string,number>()),sizes=centers.map(()=>0);
 for(const a of pts){let k=0;for(let i=1;i<centers.length;i++)if(labDist(a,centers[i])<labDist(a,centers[k]))k=i;
  const h=rgbToHex(oklabToRgb(a));votes[k].set(h,(votes[k].get(h)??0)+1);sizes[k]++;
 }
 const foreground=centers.map((a,k)=>{let h=rgbToHex(oklabToRgb(a));const best=[...votes[k]].sort((a,b)=>b[1]-a[1])[0];if(best&&best[1]/Math.max(1,sizes[k])>.55)h=best[0];return p.snapThreads?nearestThread(h).hex:h;});
 const palette=[p.bgColor,...foreground],labs=foreground.map(hexToLab);
 const nearest=(a:Lab)=>{let b=0;for(let k=1;k<labs.length;k++)if(labDist(a,labs[k])<labDist(a,labs[b]))b=k;return b;};
 const coverage=new Float32Array(p.w*p.h),countsByCell:Float64Array[]=[];
 for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
  const counts=new Float64Array(labs.length);let opaque=0;
  for(let yy=0;yy<S;yy++)for(let xx=0;xx<S;xx++){const i=(y*S+yy)*c.width+x*S+xx;if(alpha[i]<128)continue;opaque++;counts[nearest(rgb[i])]++;}
  coverage[y*p.w+x]=opaque/(S*S);countsByCell.push(counts);
 }
 const patterns=variants.map(v=>{
  const arr:number[]=[];
  for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){
   const idx=y*p.w+x,counts=countsByCell[idx],opaque=counts.reduce((a,b)=>a+b,0),cov=coverage[idx];
   const neighbor=(dx:number,dy:number)=>x+dx>=0&&x+dx<p.w&&y+dy>=0&&y+dy<p.h?coverage[(y+dy)*p.w+x+dx]:0;
   const supported=[[1,0],[0,1],[1,1],[1,-1]].some(([dx,dy])=>neighbor(dx,dy)>=.24&&neighbor(-dx,-dy)>=.24);
   const preserve=v.id==='masked-detail'&&cov>=.16&&supported;
   if(!opaque||(!preserve&&1-cov>=v.cut)){arr.push(0);continue;}
   let best=0,score=-1;
   for(let k=0;k<labs.length;k++){
    const share=counts[k]/opaque;const contrast=labDist(labs[k],bg);
    const neighbors=[[-1,0],[1,0],[0,-1],[0,1]].filter(([dx,dy])=>x+dx>=0&&x+dx<p.w&&y+dy>=0&&y+dy<p.h).map(([dx,dy])=>countsByCell[(y+dy)*p.w+x+dx]);
    const enclosed=neighbors.length>=3&&neighbors.every(n=>n[k]/Math.max(1,n.reduce((a,b)=>a+b,0))<.2);
    const mark=v.id==='masked-detail'&&share>=.24&&enclosed&&contrast>.25;
    const value=share+((share>=.22&&contrast>.3)?v.detail*contrast:0)+(mark?.42:0);
    if(value>score){best=k;score=value;}
   }
   arr.push(best+1);
  }
  const used=[0,...foreground.map((_,i)=>i+1).filter(i=>arr.includes(i))];
  const motif:Motif={w:p.w,h:p.h,bg:0,palette:used.map(i=>palette[i]),cells:arr.map(i=>used.indexOf(i))};
  return {id:v.id,motif,bgRemovedPx:removed};
 });
 return {prepared,patterns,warning:mask.warning};
}
