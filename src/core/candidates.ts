import { convert, drawFramed, adjust, removeBackground, type ConvertParams } from './imageproc';
import { convert as legacyConvert, type ConvertParams as LegacyParams } from './legacy-imageproc';
import { hexToLab, rgbToOklab, labDist, type Lab } from './color';
import { analyzeDetail } from './gridops';
import { binaryShapes, type ShapeReference } from './binary-shape';
import {optimizeRows} from './row-optimize';
import {maskedPatterns} from './masked-pattern';
import type { Motif, Orientation } from './types';

export type Candidate = { id: string; motif: Motif; error: number; complexity: number; edgeError: number; bgRemovedPx: number };
export type CandidateSet = { recommended: Candidate; easy?: Candidate; detail?: Candidate; baseline: Candidate; manual: Candidate; protected?: Candidate; previous: Candidate; all: Candidate[]; backgroundWarning?: string };
type Reference = ShapeReference & {bgRemovedPx:number};
function reference(src: HTMLCanvasElement,p: ConvertParams): Reference {
  const c=drawFramed(src,p.frame,p.w*4,p.h*4,p.cellAspect);
  const ctx=c.getContext('2d')!, im=ctx.getImageData(0,0,c.width,c.height);
  adjust(im,p.brightness,p.contrast,p.saturation);
  const bgRemovedPx=p.bgMode==='auto'?removeBackground(im,p.bgTolerance):0;
  const bg=hexToLab(p.bgColor), pixels:Lab[]=[];
  let hasTransparency=false;
  for(let i=0;i<im.data.length;i+=4){if(im.data[i+3]<128)hasTransparency=true;pixels.push(im.data[i+3]<128?bg:rgbToOklab([im.data[i],im.data[i+1],im.data[i+2]]));}
  return {pixels,w:c.width,h:c.height,stride:4,hasTransparency,bgRemovedPx};
}
// All candidates use one unsharpened reference, not a reference altered by their own filters.
function evaluate(m:Motif,r:Reference,orientation:Orientation):Pick<Candidate,'error'|'edgeError'|'complexity'> {
  const palette=m.palette.map(hexToLab), s=r.stride;
  let err=0, edgeErr=0, edges=0, total=0;
  const col=(x:number,y:number)=>palette[m.cells[Math.floor(y/s)*m.w+Math.floor(x/s)]];
  for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
    const i=y*r.w+x,a=r.pixels[i],b=col(x,y);
    let local=0;
    if(x+1<r.w) local=Math.max(local,labDist(a,r.pixels[i+1]));
    if(y+1<r.h) local=Math.max(local,labDist(a,r.pixels[i+r.w]));
    const weight=1+Math.min(3,local*8);
    err+=weight*labDist(a,b);total+=weight;
    for(const [dx,dy] of [[s,0],[0,s]]) {
      if(x+dx>=r.w||y+dy>=r.h)continue;
      const actual=labDist(a,r.pixels[(y+dy)*r.w+x+dx]);
      const reproduced=labDist(b,col(x+dx,y+dy));
      edgeErr+=Math.abs(actual-reproduced);edges++;
    }
  }
  const d=analyzeDetail(m,orientation), across=orientation==='horizontal'?m.h:m.w;
  return {error:err/Math.max(1,total),edgeError:edgeErr/Math.max(1,edges),complexity:d.changesPerRow/Math.max(1,across-1)+d.isolated/Math.max(1,m.cells.length)*0.4};
}
const visual=(c:Candidate)=>c.error+0.65*c.edgeError;
const signature=(m:Motif)=>m.cells.map(i=>m.palette[i]).join(',');
export function generateCandidates(src:HTMLCanvasElement,p:ConvertParams,orientation:Orientation):CandidateSet {
  if(p.explicitBackground){
    const masked=maskedPatterns(src,p),r=reference(masked.prepared,{...p,bgMode:'none'});
    const all=masked.patterns.map(c=>({...c,...evaluate(c.motif,r,orientation)}));
    // In a small illustration, a preserved foreground colour can be a tiny
    // but essential feature. Prefer a faithful candidate when the clean
    // version eliminates a visible foreground colour entirely.
    const visible=(c:Candidate)=>new Set(c.motif.cells.filter(i=>i!==c.motif.bg)).size;
    const maxVisible=Math.max(...all.map(visible));
    const ranked=all.slice().sort((a,b)=>visual(a)+.12*a.complexity+.035*(maxVisible-visible(a))-visual(b)-.12*b.complexity-.035*(maxVisible-visible(b)));
    const recommended=ranked[0],distinct=ranked.filter(c=>signature(c.motif)!==signature(recommended.motif));
    const easy=distinct.find(c=>c.complexity<recommended.complexity),detail=distinct.find(c=>c!==easy&&visual(c)<visual(recommended));
    const protectedShape=all.find(c=>c.id==='masked-detail');
    const protectedCandidate=protectedShape&&![recommended,easy,detail].some(c=>c&&signature(c.motif)===signature(protectedShape.motif))?protectedShape:undefined;
    return {recommended,easy,detail,protected:protectedCandidate,baseline:all[0],manual:all[0],previous:all[0],all,backgroundWarning:masked.warning};
  }
  const r=reference(src,p);
  const variants:[string,ConvertParams][]=[
    ['manual',{...p}],
    ['balanced',{...p,sampling:'sharp'}],
    ['structure',{...p,sampling:'structure'}],
    ['smooth',{...p,sampling:'smooth',detail:Math.min(p.detail,20)}],
    ['fine',{...p,sampling:'structure',detail:Math.max(p.detail,85),despeckle:0}],
    ['simple',{...p,sampling:'smooth',detail:0,colors:p.threshold===null?Math.max(2,p.colors-1):2,despeckle:Math.max(1,p.despeckle)}],
  ];
  const all=variants.map(([id,params])=>{const c=convert(src,params);return {id,motif:c.motif,bgRemovedPx:c.bgRemovedPx,...evaluate(c.motif,r,orientation)}});
  for(const candidate of binaryShapes(r,p))all.push({...candidate,bgRemovedPx:r.bgRemovedPx,...evaluate(candidate.motif,r,orientation)});
  // Legacy conversion uses cover framing. Reframe the same input first so it
  // receives the same composition, including the selected contain padding.
  const legacyFrame=drawFramed(src,p.frame,p.w*8,p.h*8,p.cellAspect);
  const legacyParams:LegacyParams={...p,cellAspect:1,frame:{rotate:0,zoom:1,panX:0,panY:0,flipH:false},sampling:p.sampling==='smooth'?'smooth':'sharp'};
  const l=legacyConvert(legacyFrame,legacyParams);
  const baseline:Candidate={id:'legacy',motif:l.motif,bgRemovedPx:l.bgRemovedPx,...evaluate(l.motif,r,orientation)};
  const unique=[...new Map([baseline,...all].map(c=>[signature(c.motif),c])).values()];
  const ranked=unique.slice().sort((a,b)=>visual(a)+0.12*a.complexity-visual(b)-0.12*b.complexity);
  const previous=ranked[0];
  // Retain every previous candidate. New optimization must earn its place under
  // the same fixed scoring rule, rather than redefining success after the fact.
  if(p.threshold===null&&!p.outline){
    const seeds=[previous,...all.filter(c=>c.id==='shape-detail'||c.id==='structure')];
    const seen=new Set<string>();
    for(const seed of seeds){
      const sig=signature(seed.motif);if(seen.has(sig))continue;seen.add(sig);
      for(const strength of [.035,.075,.14]){
        const motif=optimizeRows(seed.motif,r,orientation,strength);
        const candidate={id:'row-'+seed.id+'-'+strength,motif,bgRemovedPx:seed.bgRemovedPx,...evaluate(motif,r,orientation)};
        if(!all.some(c=>signature(c.motif)===signature(motif)))all.push(candidate);
      }
    }
  }
  const finalRanked=[...new Map([baseline,...all].map(c=>[signature(c.motif),c])).values()].sort((a,b)=>visual(a)+0.12*a.complexity-visual(b)-0.12*b.complexity);
  const recommended=finalRanked[0];
  const distinct=finalRanked.filter(c=>signature(c.motif)!==signature(recommended.motif));
  const easy=distinct.filter(c=>c.complexity<recommended.complexity && visual(c)<=visual(recommended)+0.10).sort((a,b)=>a.complexity-b.complexity||visual(a)-visual(b))[0];
  const detail=distinct.filter(c=>c!==easy && visual(c)<visual(recommended)).sort((a,b)=>visual(a)-visual(b))[0];
  const protectedShape=all.find(c=>c.id==='shape-detail');
  const protectedCandidate=protectedShape&&![recommended,easy,detail].some(c=>c&&signature(c.motif)===signature(protectedShape.motif))?protectedShape:undefined;
  return {recommended,easy,detail,baseline,manual:all[0],protected:protectedCandidate,previous,all};
}
