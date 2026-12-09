// Conservative high-contrast shape conversion. No classifier, network or
// invented semantic labels: use colour separation, coverage and connectivity.
import { kmeans, type ConvertParams } from './imageproc';
import { hexToLab, labDist, oklabToRgb, rgbToHex, type Lab } from './color';
import { compactPalette } from './gridops';
import type { Motif } from './types';

export type ShapeReference={pixels:Lab[];w:number;h:number;stride:number;hasTransparency:boolean};
export function binaryShapes(r:ShapeReference,p:ConvertParams):{id:string;motif:Motif}[] {
  if(p.colors<2||p.threshold!==null||p.outline||p.snapThreads)return [];
  const n=r.pixels.length, step=Math.max(1,Math.floor(n/4096));
  const points=r.pixels.filter((_,i)=>i%step===0);
  const centers=kmeans(points,points.map(()=>1),2,p.seed,10);
  if(centers.length!==2||labDist(centers[0],centers[1])<0.27)return [];
  const distances=points.map(a=>Math.min(labDist(a,centers[0]),labDist(a,centers[1])));
  // Do not impose a two-colour silhouette on a photograph or a multicolour image.
  if(distances.reduce((a,b)=>a+b,0)/distances.length>0.08||distances.filter(d=>d<=0.13).length<distances.length*0.85)return [];
  const nearest=(a:Lab)=>labDist(a,centers[0])<=labDist(a,centers[1])?0:1;
  let bg=0;
  if(r.hasTransparency)bg=nearest(hexToLab(p.bgColor));
  else {
    let count=0,total=0;
    for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++)if(x===0||y===0||x===r.w-1||y===r.h-1){count+=nearest(r.pixels[y*r.w+x]);total++;}
    bg=count>total/2?1:0;
  }
  const palette=[r.hasTransparency?p.bgColor:rgbToHex(oklabToRgb(centers[bg])),rgbToHex(oklabToRgb(centers[1-bg]))];
  if(labDist(hexToLab(palette[0]),hexToLab(palette[1]))<0.2)return [];
  const mask=Uint8Array.from(r.pixels,a=>nearest(a)===bg?0:1);
  const amount=mask.reduce((a,b)=>a+b,0);
  if(amount<3||amount>n-3)return [];
  const s=r.stride,area=s*s,w=p.w,h=p.h;
  const coverage=new Float32Array(w*h);
  const cellOf=(i:number)=>Math.floor(Math.floor(i/r.w)/s)*w+Math.floor((i%r.w)/s);
  for(let i=0;i<n;i++)coverage[cellOf(i)]+=mask[i]/area;

  // Detect genuinely enclosed small features on the supersampled mask. The
  // foreground uses 8-connectivity (diagonal strokes), background 4-connectivity
  // (enclosed holes), avoiding the diagonal-connectivity ambiguity.
  const seen=new Uint8Array(n), queue=new Int32Array(n);
  const locks=new Int8Array(w*h).fill(-1), evidence=new Uint16Array(w*h);
  for(let i=0;i<n;i++){
    if(seen[i])continue;
    const label=mask[i], maxArea=area*4;
    let head=0,tail=1,border=false,minX=r.w,maxX=0,minY=r.h,maxY=0;
    queue[0]=i;seen[i]=1;
    while(head<tail){
      const j=queue[head++],x=j%r.w,y=Math.floor(j/r.w);
      if(x===0||y===0||x===r.w-1||y===r.h-1)border=true;
      minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        if((!dx&&!dy)||(!label&&Math.abs(dx)+Math.abs(dy)!==1)||x+dx<0||y+dy<0||x+dx>=r.w||y+dy>=r.h)continue;
        const k=(y+dy)*r.w+x+dx;
        if(!seen[k]&&mask[k]===label){seen[k]=1;queue[tail++]=k;}
      }
    }
    if(border||tail<Math.max(3,area*0.16)||tail>maxArea||maxX-minX+1>s*2.5||maxY-minY+1>s*2.5)continue;
    const hist=new Map<number,number>();
    for(let j=0;j<tail;j++){const c=cellOf(queue[j]);hist.set(c,(hist.get(c)??0)+1);}
    const best=[...hist].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0];
    if(best&&best[1]>=2&&best[1]>evidence[best[0]]){locks[best[0]]=label;evidence[best[0]]=best[1];}
  }
  function make(detail:boolean):Motif {
    const cells=Array.from(coverage,(c,i)=>{
      if(locks[i]!==-1&&(detail||evidence[i]>=area*0.33))return locks[i];
      if(!detail)return c>=0.5?1:0;
      const x=i%w,y=Math.floor(i/w);
      // Preserve source-supported strokes spanning neighbouring cells, without
      // automatically turning every tiny minority pixel into a full knot.
      const cov=(dx:number,dy:number)=>x+dx>=0&&y+dy>=0&&x+dx<w&&y+dy<h?coverage[(y+dy)*w+x+dx]:undefined;
      const axes=[[1,0],[0,1],[1,1],[1,-1]];
      const continuous=(fg:boolean)=>axes.some(([dx,dy])=>{const a=cov(dx,dy),b=cov(-dx,-dy);return a!==undefined&&b!==undefined&&(fg?a>=0.4&&b>=0.4:a<=0.6&&b<=0.6);});
      if(c>=0.27&&c<0.5&&continuous(true)&&!continuous(false))return 1;
      if(c>0.5&&c<=0.73&&continuous(false)&&!continuous(true))return 0;
      return c>=0.5?1:0;
    });
    return compactPalette({w,h,cells,palette:[...palette],bg:0});
  }
  return [{id:'shape-detail',motif:make(true)},{id:'shape-clean',motif:make(false)}];
}
