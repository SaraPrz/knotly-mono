import { convert, drawFramed, adjust, removeBackground, type ConvertParams } from './imageproc';
import { makeCanvas } from './canvas';
import { convert as legacyConvert, type ConvertParams as LegacyParams } from './legacy-imageproc';
import { hexToLab, rgbToOklab, labDist, hexDist, type Lab } from './color';
import { analyzeDetail } from './gridops';
import { binaryShapes, type ShapeReference } from './binary-shape';
import {optimizeRows} from './row-optimize';
import {maskedPatterns} from './masked-pattern';
import {topologyPatterns, holeIsIntact, type TopologyResult} from './topology';
import { withStrategies, type PatternStrategy, type ProtectedPoint } from './narrow-strategies';
import { generateNarrowCandidates } from './shape-reduce';
import type { Motif, Orientation } from './types';

export type Candidate = { id: string; motif: Motif; error: number; complexity: number; edgeError: number; bgRemovedPx: number; featureLoss?: number; silhouetteLoss?: number; strategy?: PatternStrategy; symmetry?: number; symmetryApplied?: boolean; maskUsed?: boolean; featureTotal?: number; featureKept?: number; qualityScore?: number };

/** Compare shape-aware, direct pixel and processed candidates on one scale:
 * reproduce the source visually, retain defining features, preserve silhouette
 * and avoid needless weave complexity. Lower is stronger. */
function candidateQuality(c: Candidate): number {
  const featureLoss = c.featureTotal
    ? 1 - (c.featureKept ?? 0) / Math.max(1, c.featureTotal)
    : (c.featureLoss ?? 0);
  const visual = c.error + 0.65 * c.edgeError;
  const bgHex = c.motif.palette[c.motif.bg] ?? c.motif.palette[0] ?? '#ffffff';
  const bgLab = hexToLab(bgHex);
  let lowContrast = 0;
  // A dark background swallows a near-identical dark foreground (for example
  // shoulders on transparent art). On light backgrounds a subtle pale fill
  // can be a real detail (wall/highlight), so do not punish it blindly.
  for (let i = 0; i < c.motif.palette.length; i++) {
    if (i === c.motif.bg) continue;
    const d = labDist(hexToLab(c.motif.palette[i]), bgLab);
    if (d < 0.12 && bgLab[0] < 0.35) lowContrast = Math.max(lowContrast, (0.12 - d) / 0.12);
  }
  return visual + 0.35 * featureLoss + 0.18 * (c.silhouetteLoss ?? 0) + 0.05 * c.complexity + 0.30 * lowContrast;
}
function strongestCandidate(candidates: Candidate[]): Candidate | null {
  const usable = candidates.filter((c) => c.motif.cells.some((v) => v !== c.motif.bg));
  if (!usable.length) return null;
  return usable.slice().sort((a, b) => candidateQuality(a) - candidateQuality(b) || a.id.localeCompare(b.id))[0];
}
function markQuality(set: CandidateSet): CandidateSet {
  const seen = new Set<Candidate>();
  const all = [set.recommended, set.closest, set.simplified, set.easyWeave, set.easy, set.detail, set.baseline, set.previous, set.topology, set.protected, set.manual, ...set.all];
  for (const c of all) {
    if (!c || seen.has(c)) continue;
    seen.add(c);
    c.qualityScore = Math.round(candidateQuality(c) * 1000) / 1000;
  }
  return set;
}
export type CandidateSet = { recommended: Candidate; easy?: Candidate; detail?: Candidate; baseline: Candidate; manual: Candidate; protected?: Candidate; previous: Candidate; topology?: Candidate; closest?: Candidate; simplified?: Candidate; easyWeave?: Candidate; sourceDetailCount?: number; sourceFeatures?: {kind:'hole'|'mark'|'thin';nx:number;ny:number;color:string}[]; all: Candidate[]; backgroundWarning?: string };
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
const alphaCache=new WeakMap<HTMLCanvasElement,boolean>();
function sourceHasAlpha(src:HTMLCanvasElement):boolean{
  const cached=alphaCache.get(src);if(cached!==undefined)return cached;
  const c=makeCanvas();c.width=24;c.height=24;
  const x=c.getContext('2d',{willReadFrequently:true})!;x.drawImage(src,0,0,24,24);
  const d=x.getImageData(0,0,24,24).data;let alpha=false;
  for(let i=3;i<d.length;i+=4)if(d[i]<250){alpha=true;break;}
  alphaCache.set(src,alpha);return alpha;
}
// Topology candidates only make sense when the source has a separable
// foreground/background. Gradients and busy photographs keep the existing
// candidates instead of being forced into a silhouette.
function uniformReference(r:Reference):boolean{
  const border:Lab[]=[];
  for(let x=0;x<r.w;x++){border.push(r.pixels[x]);border.push(r.pixels[(r.h-1)*r.w+x]);}
  for(let y=1;y<r.h-1;y++){border.push(r.pixels[y*r.w]);border.push(r.pixels[y*r.w+r.w-1]);}
  if(border.length<8)return false;
  const mean:Lab=[border.reduce((a,p)=>a+p[0],0)/border.length,border.reduce((a,p)=>a+p[1],0)/border.length,border.reduce((a,p)=>a+p[2],0)/border.length];
  return border.filter(p=>labDist(p,mean)<0.08).length/border.length>0.82;
}
// Source-supported feature recall and silhouette overlap. These are internal
// ranking aids, not claims of semantic recognition.
function topologyLosses(c:Candidate,topo:TopologyResult,w:number){
  const m=c.motif;
  let inter=0,union=0;
  for(let i=0;i<m.cells.length;i++){const mf=m.cells[i]!==m.bg?1:0,sf=topo.silhouette[i]??0;if(mf||sf)union++;if(mf&&sf)inter++;}
  c.silhouetteLoss=union?1-inter/union:0;
  if(!topo.features.length){c.featureLoss=0;return;}
  let hits=0,total=0;
  for(const f of topo.features){
    const weight=f.kind==='hole'?3:f.kind==='mark'?2:1;
    total+=weight;
    const matches=(ci:number)=>{
      if(ci<0||ci>=m.cells.length)return false;
      return f.kind==='hole'
        ?holeIsIntact(m.cells,m.w,m.h,ci,m.bg)
        :hexDist(m.palette[m.cells[ci]],f.color)<0.16;
    };
    if(f.kind==='thin'){
      const sample=f.cells.slice(0,8);
      let hitCells=0;
      for(const ci of sample){
        const fx=ci%w,fy=Math.floor(ci/w);
        let hit=false;
        for(let dy=-1;dy<=1&&!hit;dy++)for(let dx=-1;dx<=1&&!hit;dx++){
          const x=fx+dx,y=fy+dy;if(x<0||y<0||x>=m.w||y>=m.h)continue;
          if(matches(y*m.w+x))hit=true;
        }
        if(hit)hitCells++;
      }
      hits+=weight*(sample.length?hitCells/sample.length:0);
    }else{
      if(matches(f.cell))hits+=weight;
    }
  }
  c.featureLoss=1-hits/Math.max(1,total);
}
// A feature-priority recommendation must keep at least one source feature in a
// form a person can see: an enclosed hole or a coloured mark. Partial weighted
// credit (including thin-stroke credit) is not enough.
function strictlyKeeps(c:Candidate,topo:TopologyResult):boolean{
  const m=c.motif;
  for(const f of topo.features){
    if(f.kind==='hole'){
      if(holeIsIntact(m.cells,m.w,m.h,f.cell,m.bg))return true;
    }else if(f.kind==='mark'){
      if(f.cell>=0&&f.cell<m.cells.length&&hexDist(m.palette[m.cells[f.cell]],f.color)<0.16)return true;
    }
    // Thin protrusions still influence featureLoss, but they are not counted
    // as "details" by the width screen. Only a visible hole or mark can justify
    // a detail-first recommendation here.
  }
  return false;
}
export function generateCandidates(src:HTMLCanvasElement,p:ConvertParams,orientation:Orientation,protectedPoints:ProtectedPoint[]=[]):CandidateSet {
  if(p.explicitBackground){
    const masked=maskedPatterns(src,p),r=reference(masked.prepared,{...p,bgMode:'none'});
    const all:Candidate[]=masked.patterns.map(c=>({...c,...evaluate(c.motif,r,orientation)}));
    // Topology-aware candidates use the prepared foreground mask, which keeps
    // transparent/enclosed source holes available at supersampled resolution.
    const topoPattern=masked.patterns.reduce((a,b)=>a.motif.palette.length>=b.motif.palette.length?a:b);
    const topoFramed=drawFramed(masked.prepared,p.frame,p.w*8,p.h*8,p.cellAspect);
    const tctx=topoFramed.getContext('2d',{willReadFrequently:true})!;
    const timg=tctx.getImageData(0,0,topoFramed.width,topoFramed.height);
    adjust(timg,p.brightness,p.contrast,p.saturation);tctx.putImageData(timg,0,0);
    const topo=topologyPatterns({framed:topoFramed,palette:topoPattern.motif.palette,bg:topoPattern.motif.bg,w:p.w,h:p.h,base:masked.patterns.find(c=>c.id==='masked-balanced')?.motif});
    for(const candidate of topo.patterns)if(!all.some(c=>signature(c.motif)===signature(candidate.motif)))all.push({...candidate,bgRemovedPx:masked.patterns[0]?.bgRemovedPx??0,...evaluate(candidate.motif,r,orientation)});
    // In a small illustration, a preserved foreground colour can be a tiny
    // but essential feature. Prefer a faithful candidate when the clean
    // version eliminates a visible foreground colour entirely.
    const visible=(c:Candidate)=>new Set(c.motif.cells.filter(i=>i!==c.motif.bg)).size;
    const maxVisible=Math.max(...all.map(visible));
    for(const c of all)topologyLosses(c,topo,p.w);
    // Shape-aware narrow-width candidates derived from the same framed,
    // background-prepared source at the same requested grid. Never widen.
    const closestMasked=masked.patterns.find(c=>c.id==='masked-detail')?.motif??masked.patterns.find(c=>c.id==='masked-balanced')?.motif??masked.patterns[0]?.motif;
    if(closestMasked){
      const narrowRaw=generateNarrowCandidates({
        framed:topoFramed,w:p.w,h:p.h,orientation,
        palette:closestMasked.palette,bg:closestMasked.bg,colors:p.colors,
        topology:topo.detected?topo:null,protectedPoints,closest:closestMasked,
      });
      for(const nc of narrowRaw){
        const candidate:Candidate={id:nc.id,motif:nc.motif,bgRemovedPx:masked.patterns[0]?.bgRemovedPx??0,symmetry:nc.symmetry,symmetryApplied:nc.symmetryApplied,maskUsed:nc.maskUsed,featureTotal:nc.featureTotal,featureKept:nc.featureKept,...evaluate(nc.motif,r,orientation)};
        topologyLosses(candidate,topo,p.w);
        all.push(candidate);
      }
    }
    const oldScore=(c:Candidate)=>visual(c)+.12*c.complexity+.035*(maxVisible-visible(c));
    const featurePriority=p.colors<=4;
    const newScore=(c:Candidate)=>featurePriority?oldScore(c)+.40*(c.featureLoss??0)+.12*(c.silhouetteLoss??0):oldScore(c);
    const previous=all.filter(c=>!c.id.startsWith('topo-')&&!c.id.startsWith('narrow-')).slice().sort((a,b)=>oldScore(a)-oldScore(b))[0]??all[0];
    const ranked=all.slice().sort((a,b)=>newScore(a)-newScore(b));
    // Feature priority may only win when it actually keeps a source feature.
    // If every candidate loses them all, preserve the overall shape instead of
    // recommending a grid that stands in for the artwork with empty space.
    const keepsFeature=(c:Candidate)=>strictlyKeeps(c,topo);
    // Never recommend a grid that keeps a detail by deleting most of the art.
    const area=(c:Candidate)=>c.motif.cells.reduce((n,v)=>n+(v!==c.motif.bg?1:0),0);
    const maxArea=Math.max(1,...all.map(area));
    const solid=(c:Candidate)=>area(c)>=0.5*maxArea;
    const shapeFirst=all.slice().sort((a,b)=>(a.silhouetteLoss??1)-(b.silhouetteLoss??1)||newScore(a)-newScore(b));
    const oldRecommended=featurePriority
      ?(ranked.find(c=>solid(c)&&(c.silhouetteLoss??0)<=0.55&&keepsFeature(c))??shapeFirst.find(c=>(c.silhouetteLoss??0)<=0.55)??shapeFirst[0])
      :ranked[0];
    const narrowPool=all.filter(c=>c.id.startsWith('narrow-'));
    const recommended=strongestCandidate(narrowPool.length?narrowPool:all)??oldRecommended;
    const distinct=ranked.filter(c=>signature(c.motif)!==signature(recommended.motif));
    const easy=distinct.find(c=>c.complexity<recommended.complexity),detail=distinct.find(c=>c!==easy&&visual(c)<visual(recommended));
    const topology=all.filter(c=>c.id.startsWith('topo-')).sort((a,b)=>(a.featureLoss??1)-(b.featureLoss??1)||newScore(a)-newScore(b))[0];
    const protectedShape=all.find(c=>c.id==='masked-detail');
    const protectedCandidate=topology&&signature(topology.motif)!==signature(recommended.motif)&&(topology.featureLoss??0)<(recommended.featureLoss??0)
      ?topology
      :protectedShape&&![recommended,easy,detail].some(c=>c&&signature(c.motif)===signature(protectedShape.motif))?protectedShape:undefined;
    return markQuality(withStrategies({recommended,easy,detail,protected:protectedCandidate,topology,baseline:all[0],manual:all[0],previous,sourceDetailCount:!sourceHasAlpha(src)&&topo.detected?topo.sourceHoles+topo.sourceMarks:undefined,sourceFeatures:topo.detected?topo.features.filter(f=>f.kind!=='thin').map(f=>({kind:f.kind,nx:f.nx,ny:f.ny,color:f.color})):undefined,all,backgroundWarning:masked.warning},orientation,protectedPoints));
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
  const manualConvert=convert(src,{...p});
  const all:Candidate[]=[{id:'manual',motif:manualConvert.motif,bgRemovedPx:manualConvert.bgRemovedPx,...evaluate(manualConvert.motif,r,orientation)}];
  for(const [id,params] of variants.slice(1)){const c=convert(src,params);all.push({id,motif:c.motif,bgRemovedPx:c.bgRemovedPx,...evaluate(c.motif,r,orientation)});}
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
  const finalBase=[...new Map([baseline,...all].map(c=>[signature(c.motif),c])).values()];
  const baseMotif=all.find(c=>c.id==='shape-clean')?.motif??all.find(c=>c.id==='shape-detail')?.motif;
  const topo=uniformReference(r)||p.threshold!==null
    ?topologyPatterns({framed:manualConvert.framed,palette:manualConvert.motif.palette,bg:manualConvert.motif.bg,w:p.w,h:p.h,base:baseMotif})
    :{patterns:[],sourceHoles:0,sourceMarks:0,sourceThin:0,features:[],silhouette:new Uint8Array(p.w*p.h),detected:false};
  for(const candidate of topo.patterns)if(!finalBase.some(c=>signature(c.motif)===signature(candidate.motif)))all.push({...candidate,bgRemovedPx:manualConvert.bgRemovedPx,...evaluate(candidate.motif,r,orientation)});
  // Four shape-aware interpretations at the exact same requested grid.
  const narrowRaw=generateNarrowCandidates({
    framed:manualConvert.framed,w:p.w,h:p.h,orientation,
    palette:manualConvert.motif.palette,bg:manualConvert.motif.bg,colors:p.colors,
    topology:topo.detected?topo:null,protectedPoints,closest:manualConvert.motif,
  });
  const narrowList:Candidate[]=[];
  for(const nc of narrowRaw){
    const candidate:Candidate={id:nc.id,motif:nc.motif,bgRemovedPx:manualConvert.bgRemovedPx,symmetry:nc.symmetry,symmetryApplied:nc.symmetryApplied,maskUsed:nc.maskUsed,featureTotal:nc.featureTotal,featureKept:nc.featureKept,...evaluate(nc.motif,r,orientation)};
    all.push(candidate);narrowList.push(candidate);
  }
  if(topo.detected){for(const c of all)topologyLosses(c,topo,p.w);topologyLosses(baseline,topo,p.w);}
  const featurePriority=p.colors<=2&&topo.detected;
  const score=(c:Candidate)=>visual(c)+.12*c.complexity+(featurePriority?(.40*(c.featureLoss??0)+.12*(c.silhouetteLoss??0)):.20*(c.silhouetteLoss??0));
  const finalRanked=[...new Map([baseline,...all].map(c=>[signature(c.motif),c])).values()].sort((a,b)=>score(a)-score(b));
  const keepsFeature=(c:Candidate)=>strictlyKeeps(c,topo);
  const area=(c:Candidate)=>c.motif.cells.reduce((n,v)=>n+(v!==c.motif.bg?1:0),0);
  const maxArea=Math.max(1,...finalRanked.map(area));
  const solid=(c:Candidate)=>area(c)>=0.5*maxArea;
  const shapeFirst=finalRanked.slice().sort((a,b)=>(a.silhouetteLoss??1)-(b.silhouetteLoss??1)||score(a)-score(b));
  const oldRecommended=featurePriority
    ?(finalRanked.find(c=>solid(c)&&(c.silhouetteLoss??0)<=0.55&&keepsFeature(c))??shapeFirst.find(c=>(c.silhouetteLoss??0)<=0.55)??shapeFirst[0])
    :finalRanked[0];
  const recommended=strongestCandidate(narrowList.length?narrowList:finalRanked)??oldRecommended;
  const distinct=finalRanked.filter(c=>signature(c.motif)!==signature(recommended.motif));
  const easy=distinct.filter(c=>c.complexity<recommended.complexity && visual(c)<=visual(recommended)+0.10).sort((a,b)=>a.complexity-b.complexity||visual(a)-visual(b))[0];
  const detail=distinct.filter(c=>c!==easy && visual(c)<visual(recommended)).sort((a,b)=>visual(a)-visual(b))[0];
  const topology=all.filter(c=>c.id.startsWith('topo-')).sort((a,b)=>(a.featureLoss??1)-(b.featureLoss??1)||score(a)-score(b))[0];
  const protectedShape=all.find(c=>c.id==='shape-detail');
  const protectedCandidate=topology&&signature(topology.motif)!==signature(recommended.motif)&&(topology.featureLoss??0)<(recommended.featureLoss??0)
    ?topology
    :protectedShape&&![recommended,easy,detail].some(c=>c&&signature(c.motif)===signature(protectedShape.motif))?protectedShape:undefined;
  return markQuality(withStrategies({recommended,easy,detail,baseline,manual:all[0],protected:protectedCandidate,previous,topology,sourceDetailCount:topo.detected?topo.sourceHoles+topo.sourceMarks:undefined,sourceFeatures:topo.detected?topo.features.filter(f=>f.kind!=='thin').map(f=>({kind:f.kind,nx:f.nx,ny:f.ny,color:f.color})):undefined,all},orientation,protectedPoints));
}
