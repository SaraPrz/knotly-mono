import {rgbToOklab,labDist,type Lab} from './color';
import {kmeans} from './imageproc';
// Small, bounded source inspection. Only apply confident defaults.
// Never erase background or crop opaque content automatically.
function colorClusters(points:Lab[],maxK=5):{color:Lab;share:number}[]{
 if(!points.length)return[];
 if(points.length<12)return [{color:points[0],share:1}];
 const centers=kmeans(points,points.map(()=>1),Math.min(maxK,points.length),11,10);
 const counts=new Array(centers.length).fill(0);
 for(const p of points){let bi=0,bd=Infinity;for(let i=0;i<centers.length;i++){const dd=labDist(p,centers[i]);if(dd<bd){bd=dd;bi=i;}}counts[bi]++;}
 const merged:{color:Lab;share:number}[]=[];
 for(const c of centers.map((color,i)=>({color,share:counts[i]/points.length})).sort((a,b)=>b.share-a.share)){
  if(c.share<0.05)continue;
  const near=merged.find(m=>labDist(m.color,c.color)<0.08);
  if(near)near.share+=c.share;else merged.push({...c});
 }
 return merged;
}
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
 // Transparent artwork has no opaque background border. Treating opaque
 // border samples as a background collapsed multi-colour characters into one
 // grey cluster; only trust a border for opaque sources.
 const uniform=!!bg&&transparent<100&&border.filter(a=>labDist(a,bg)<.085).length/border.length>.9;
 const subjectMean=points.length?mean(points):null;
 const forePoints=uniform&&bg?points.filter(a=>labDist(a,bg)>.14):points;
 const clusters=colorClusters(forePoints);
 const transparentArt=transparent>100;
 // Anti-aliased edges can appear as a second cluster. If nearly all foreground
 // samples sit around one mean, treat the art as flat; genuine pale+dark or
 // multi-colour regions fail this test.
 const fgMean=forePoints.length?mean(forePoints):null;
 const flatForeground=!!fgMean&&forePoints.filter(a=>labDist(a,fgMean)<0.12).length/Math.max(1,forePoints.length)>.88;
 const fgColors=flatForeground?1:clusters.length;
 const twoTone=fgColors<=1&&(uniform||transparentArt);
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
 const dominant=clusters[0]?.color??subjectMean;
 if(transparentArt&&dominant){
   // Contrast against the dominant subject colour, not the average of the
   // whole subject (a pale mask plus a dark cloak averages to mud).
   bgColor=dominant[0]>.56?'#111111':'#f3ead8';
 }
 // A small but coherent contrasting mark (an eye, highlight, lettering) is
 // not noise just because a single foreground colour covers most of the art.
 // Require neighbouring support so single-pixel compression specks don't
 // increase the palette budget. Use a separate allowance for the background.
 let supportedMarks=0;
 if(transparentArt&&dominant){
   const minor=new Uint8Array(64*64);
   for(let i=0;i<minor.length;i++){
     if(d[i*4+3]<230)continue;
     const a=rgbToOklab([d[i*4],d[i*4+1],d[i*4+2]]);
     if(labDist(a,dominant)>.25)minor[i]=1;
   }
   for(let y=1;y<63;y++)for(let x=1;x<63;x++){
     const i=y*64+x;if(minor[i]&&[i-1,i+1,i-64,i+64].filter(j=>minor[j]).length>=2)supportedMarks++;
   }
 }
 const baseColors=clusters.length?(uniform||transparentArt?1+fgColors:Math.min(4,1+fgColors)):4;
 const suggestedColors=Math.max(2,Math.min(5,transparentArt&&supportedMarks>=Math.max(3,points.length*.002)?Math.max(3,baseColors):baseColors));
 return {twoTone,bgColor,transparent:transparentArt,uniformBackground:uniform||transparentArt,suggestedColors};
}

// Explicit, reversible crop of uniform background margins. Do not recolour
// the image or delete small disconnected features; all foreground counts.
export function focusSubject(src:HTMLCanvasElement):HTMLCanvasElement|null{
 const p=profileSource(src);
 // Crop outer margins for transparent artwork and for any source with a
 // confidently uniform opaque border (not only two-tone art). The original
 // image stays untouched; this is a reversible prepared-source crop.
 if(!p.transparent&&!(p.uniformBackground&&p.bgColor))return null;
 const scale=Math.min(1,256/Math.max(src.width,src.height));
 const thumb=document.createElement('canvas');thumb.width=Math.max(1,Math.round(src.width*scale));thumb.height=Math.max(1,Math.round(src.height*scale));
 const ctx=thumb.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(src,0,0,thumb.width,thumb.height);
 const {width:w,height:h}=thumb,d=ctx.getImageData(0,0,w,h).data;
 const bg=p.bgColor?rgbToOklab([parseInt(p.bgColor.slice(1,3),16),parseInt(p.bgColor.slice(3,5),16),parseInt(p.bgColor.slice(5,7),16)]):null;
 let x0=w,y0=h,x1=-1,y1=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;if(d[i+3]<128)continue;
  if(!p.transparent&&bg&&labDist(rgbToOklab([d[i],d[i+1],d[i+2]]),bg)<.17)continue;
  x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
 }
 if(x1<x0||y1<y0)return null;
 const pad=Math.max(1,Math.ceil(Math.max(x1-x0+1,y1-y0+1)*.04));
 x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(w-1,x1+pad);y1=Math.min(h-1,y1+pad);
 const cw=x1-x0+1,ch=y1-y0+1;
 if(cw*ch>w*h*.95)return null;
 const sx=Math.max(0,Math.floor(x0*src.width/w)),sy=Math.max(0,Math.floor(y0*src.height/h)),ex=Math.min(src.width,Math.ceil((x1+1)*src.width/w)),ey=Math.min(src.height,Math.ceil((y1+1)*src.height/h));
 const c=document.createElement('canvas');c.width=ex-sx;c.height=ey-sy;c.getContext('2d')!.drawImage(src,sx,sy,c.width,c.height,0,0,c.width,c.height);
 return c;
}
