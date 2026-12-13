// In-browser test matrix for the image pipeline + engine + renderer consistency.
import * as ip from '../src/core/imageproc';
import { generateCandidates } from '../src/core/candidates';
import {exteriorMask} from '../src/core/subject-background';
import {normalPractice} from '../src/core/normal-practice';
import {resampleEdited, countEnclosedBackground, countEnclosedDetails} from '../src/core/gridops';
import {stringsForWidth} from '../src/core/wrist-fit';
import {profileSource,focusSubject} from '../src/core/source-profile';
import {countFeatureMatches,finishWidthCheck,widthOption} from '../src/core/detail-check';
import {analyzeSourceDetails} from '../src/core/source-details';
import * as draftStore from '../src/core/draft';
import { hexToLab } from '../src/core/color';
import { composeBracelet, defaultBracelet, DEFAULT_CALIBRATION } from '../src/core/compose';
import { buildPlan, validatePlan } from '../src/core/engine';
import { measure } from '../src/core/calc';
import { renderStrip } from '../src/core/render';
import { hexToRgb } from '../src/core/color';
import { stepsForKnot } from '../src/core/instructions';

const out: any = { cases: 0, failures: [] as string[], details: [] as any[] };
(window as any).__results = null;

async function run() {
  const canvas = document.createElement('canvas');
  canvas.width = 120; canvas.height = 60;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000'; ctx.fillRect(0,0,120,60);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(45,10,30,40);
  const base = { ...ip.defaultParams(12,12,1), frame: { ...ip.defaultFrame(), fit: 'cover' as const }, colors: 2, bgMode: 'none' as const, detail: 0 };
  const original = ip.convert(canvas, base).motif;
  if (original.palette[original.bg] !== '#000000') out.failures.push('opaque source background was not preserved');
  const rejected = ip.convert(canvas, { ...base, bgMode: 'auto', bgTolerance: 0 }).motif;
  if (rejected.palette.length > 2) out.failures.push('unexpected palette size');
  const framed = ip.drawFramed(canvas, ip.defaultFrame(), 120,120);
  const pad = framed.getContext('2d')!.getImageData(0,0,1,1).data;
  if (pad[3] !== 255 || pad[0] > 12 || pad[1] > 12 || pad[2] > 12) out.failures.push('opaque contain padding should use the source border colour '+JSON.stringify(Array.from(pad)));
  const alphaCanvas=document.createElement('canvas');alphaCanvas.width=alphaCanvas.height=80;
  const af=ip.drawFramed(alphaCanvas,ip.defaultFrame(),80,80);
  if(af.getContext('2d')!.getImageData(0,0,1,1).data[3]!==0)out.failures.push('transparent contain padding must stay transparent');
  const dark = ip.convert(canvas, { ...base, bgColor: '#ffffff', threshold: 128, sampling: 'smooth', despeckle: 0 }).motif;
  const light = ip.convert(canvas, { ...base, bgColor: '#000000', threshold: 128, invert: true, sampling: 'smooth', despeckle: 0 }).motif;
  if (dark.cells[0] === dark.bg || light.cells[0] !== light.bg) out.failures.push('binary polarity ignored');
  const art=document.createElement('canvas');art.width=160;art.height=120;const ac=art.getContext('2d')!;ac.fillStyle='#000000';ac.fillRect(0,0,160,120);ac.fillStyle='#ffffff';ac.fillRect(62,40,36,40);ac.fillRect(56,31,5,10);ac.fillRect(99,31,5,10);
  const profile=profileSource(art),focused=focusSubject(art);
  if(!profile.twoTone||profile.bgColor!=='#000000'||!focused||focused.width>=art.width||focused.height>=art.height)out.failures.push('opaque two-tone profile or focus crop failed '+JSON.stringify({profile,focus:focused?[focused.width,focused.height]:null}));
  const transparent=document.createElement('canvas');transparent.width=120;transparent.height=120;const tc=transparent.getContext('2d')!;tc.fillStyle='#ffffff';tc.fillRect(40,40,40,40);
  const tp=profileSource(transparent);if(!tp.twoTone||tp.bgColor!=='#111111')out.failures.push('transparent light icon needs contrasting background');
  out.cases += 7;
  const edited={w:4,h:4,palette:['#000000','#ffffff'],bg:0,cells:[0,0,0,0,0,1,1,0,0,1,1,0,0,0,0,0]};const large=resampleEdited(edited,8,8);if(large.cells.filter(v=>v===1).length!==16||resampleEdited(edited,4,4)!==edited||edited.cells.filter(v=>v===1).length!==4)out.failures.push('edited grid resample');out.cases++;
  // Downscaling an edited grid must keep enclosed one-cell eyes.
  const eyeCells=new Array(20*20).fill(1);eyeCells[10*20+4]=0;eyeCells[10*20+15]=0;
  const eyeMotif={w:20,h:20,palette:['#000000','#ffffff'],bg:0,cells:eyeCells};
  if(countEnclosedBackground(eyeMotif)!==2)out.failures.push('enclosed hole count');
  const eyeSmall=resampleEdited(eyeMotif,10,10);
  if(countEnclosedBackground(eyeSmall)!==2)out.failures.push('edited downscale lost enclosed eyes');
  out.cases++;
  if(stringsForWidth(2,.3)!==7||stringsForWidth(.1,.3)!==4||stringsForWidth(100,.3)!==40)out.failures.push('width rounding');out.cases++;
  const a=document.createElement('canvas');a.width=a.height=80;const ax=a.getContext('2d')!;ax.fillStyle='#ffffff';ax.fillRect(0,0,80,80);ax.fillStyle='#171717';ax.fillRect(16,16,48,48);ax.fillStyle='#ffffff';ax.fillRect(28,28,8,8);ax.fillRect(44,28,8,8);
  const ex=exteriorMask(ax.getImageData(0,0,80,80),{mode:'replace',tolerance:10});if(!ex.mask[0]||ex.mask[32*80+32])out.failures.push('exterior mask erased enclosed white detail');
  const cs=generateCandidates(a,{...ip.defaultParams(20,20,1),colors:3,bgColor:'#315c4d',explicitBackground:true},'vertical');
  for(const candidate of cs.all){const m=candidate.motif;if(m.palette[m.bg]!=='#315c4d'||m.cells[0]!==m.bg||m.cells[8*20+8]===m.bg||m.palette[m.cells[8*20+8]].toLowerCase()!=='#ffffff'||m.palette.length>3)out.failures.push('selected background or enclosed white detail lost: '+candidate.id+' '+JSON.stringify({palette:m.palette,background:m.bg,corner:m.cells[0],eye:m.cells[8*20+8]}));}
  out.cases+=2;
  // Holdout: connected thin transparent artwork and separate enclosed marks.
  const thin=document.createElement('canvas');thin.width=80;thin.height=80;const th=thin.getContext('2d')!;th.fillStyle='#ffffff';th.fillRect(20,32,40,32);th.fillRect(30,8,2,24);th.fillRect(48,8,2,24);
  const thinSet=generateCandidates(thin,{...ip.defaultParams(20,20,1),colors:2,bgColor:'#111111',explicitBackground:true},'vertical');
  const fine=thinSet.all.find(c=>c.id==='masked-detail');if(!fine||fine.motif.cells[4*20+7]===fine.motif.bg||fine.motif.cells[4*20+12]===fine.motif.bg)out.failures.push('fine transparent strokes lost');
  out.cases++;
  for(const kind of ['candy-stripe','chevron'] as const){const plan=normalPractice(kind,['#e8673c','#2f7fc1','#f6d13a'],2);const count=kind==='candy-stripe'?12:30;if(plan.steps.length!==count||plan.final.map(s=>s.id).join('')!==plan.strands.map(s=>s.id).join(''))out.failures.push('normal practice sequence '+kind);for(const k of plan.steps)if(k.before[k.leftPosition-1].id!==k.after[k.rightPosition-1].id||k.before[k.rightPosition-1].id!==k.after[k.leftPosition-1].id)out.failures.push('normal practice swap '+kind);}
  out.cases+=2;
  out.comparisons=[];
  out.sources={};
  const shape=document.createElement('canvas');shape.width=48;shape.height=48;
  const sc=shape.getContext('2d')!;sc.fillStyle='#000000';sc.fillRect(0,0,48,48);sc.fillStyle='#ffffff';sc.fillRect(8,16,32,24);
  sc.strokeStyle='#ffffff';sc.lineWidth=2;sc.beginPath();sc.moveTo(9,17);sc.lineTo(3,3);sc.moveTo(39,17);sc.lineTo(45,3);sc.stroke();
  sc.fillStyle='#000000';sc.fillRect(17,25,2,2);sc.fillRect(29,25,2,2);
  const shapeParams={...ip.defaultParams(12,12,1),colors:2,detail:40};
  const shapeSet=generateCandidates(shape,shapeParams,'vertical');
  const protectedShape=shapeSet.all.find(c=>c.id==='shape-detail');
  if(!protectedShape||protectedShape.motif.cells[6*12+4]!==protectedShape.motif.bg||protectedShape.motif.cells[6*12+7]!==protectedShape.motif.bg)out.failures.push('binary shape lost enclosed eye holes');
  out.cases++;
  out.sources['mask-original.png']=shape.toDataURL();
  function record(tag:string,set:ReturnType<typeof generateCandidates>,orientation:'horizontal'|'vertical'){
    const info=(c:typeof set.recommended)=>({id:c.id,error:c.error,edgeError:c.edgeError,complexity:c.complexity,featureLoss:c.featureLoss??0,silhouetteLoss:c.silhouetteLoss??0,motif:c.motif});
    const m=set.recommended.motif, comp=composeBracelet(m,{...defaultBracelet(),orientation,layout:'single',baseColor:m.bg},DEFAULT_CALIBRATION.standard);
    const plan=buildPlan(comp.grid,{straightEdges:true,carry:'inside',introduceWhenNeeded:true,baseColor:m.bg});
    const woven=renderStrip(comp.grid,plan,{px:6,aspect:1,view:'front',shape:'flat',closure:'braids',ends:false,baseColor:plan.palette[m.bg]}).toDataURL();
    const prev=info(set.previous),next=info(set.recommended);
    const score=(c:typeof prev)=>c.error+.65*c.edgeError+.12*c.complexity;
    // The new ranker intentionally trades some visual error for source-supported
    // feature recall. Record the old-objective delta instead of hiding it.
    const oldObjectiveDelta=score(next)-score(prev);
    if(!Number.isFinite(oldObjectiveDelta))out.failures.push(tag+': non-finite ranking score');
    out.comparisons.push({tag,baseline:info(set.baseline),previous:prev,recommended:next,oldObjectiveDelta,candidates:set.all.map(info),woven});
  }
  record('mask-original.png vertical s12 c2',shapeSet,'vertical');
  const cal = DEFAULT_CALIBRATION.standard;
  // Independent character fixture: the narrowest preset that keeps both eye
  // holes must be found from the real conversions, not a hard-coded label.
  const charSrc=await ip.loadImage(await (await fetch('./images/character.png')).blob());
  const charProfile=profileSource(charSrc),charFocused=focusSubject(charSrc)??charSrc;
  const charAspect=cal.rowH/cal.knotW;
  const charParams={...ip.defaultParams(24,16,charAspect),colors:charProfile.suggestedColors,bgColor:charProfile.bgColor??'#111111'};
  const charReport=analyzeSourceDetails(charFocused,charParams,charProfile);
  if(!charReport.detected||charReport.holes!==2||charReport.uncertain)out.failures.push('independent character source detection '+JSON.stringify(charReport));
  const charSource={count:charReport.features.length,detected:charReport.detected,uncertain:charReport.uncertain};
  const charOptions=[5,7,8,10,12,16].map(s=>widthOption(charFocused,charParams,'horizontal',s,charAspect,null));
  for(const o of charOptions)o.holes=countFeatureMatches(o.motif,charReport.features);
  const charCheck=finishWidthCheck(charOptions,charSource,'photo',cal.knotW,4.8);
  const firstAll=charOptions.filter(o=>o.holes>=charReport.features.length&&o.strings>=8).sort((a,b)=>a.strings-b.strings)[0];
  if(!firstAll||charCheck.recommendedStrings!==firstAll.strings)out.failures.push('width recommendation '+JSON.stringify({rec:charCheck.recommendedStrings,firstAll:firstAll?.strings,holes:charOptions.map(o=>[o.strings,o.holes])}));
  if(charOptions[0].holes>=charReport.features.length)out.failures.push('narrow width unexpectedly retained every source detail');
  // The preview motif must be exactly the named candidate at that width.
  const previewOption=charOptions.find(o=>o.strings===charCheck.recommendedStrings)??charOptions[charOptions.length-1];
  const previewSet=generateCandidates(charFocused,{...charParams,w:previewOption.w,h:previewOption.h,cellAspect:charAspect},'horizontal');
  const previewChosen=(previewSet as any)[previewOption.candidateKey];
  const sig=(m:any)=>m.cells.join(',')+'|'+m.palette.join(',');
  if(!previewChosen||sig(previewChosen.motif)!==sig(previewOption.motif))out.failures.push('width preview candidate mismatch');
  out.cases+=2;
  // Opaque sources must not gain fake transparency from contain letterboxing.
  const banner=document.createElement('canvas');banner.width=160;banner.height=80;
  const bc=banner.getContext('2d')!;bc.fillStyle='#101418';bc.fillRect(0,0,160,80);bc.fillStyle='#ece7da';bc.fillRect(50,20,60,40);
  const bm=ip.convert(banner,{...ip.defaultParams(10,10,cal.rowH/cal.knotW),colors:2}).motif;
  if(!bm.palette.some(h=>hexToLab(h)[0]>.65)||hexToLab(bm.palette[bm.bg])[0]>.35)out.failures.push('letterboxed opaque source lost its light subject or dark background '+JSON.stringify(bm.palette));
  out.cases++;
  // Transparent multicolour character must keep more than one foreground colour.
  const transSrc=await ip.loadImage(await (await fetch('./images/char_transparent.png')).blob());
  const transProfile=profileSource(transSrc);
  if(transProfile.twoTone||transProfile.suggestedColors<3)out.failures.push('transparent multicolour profile collapsed '+JSON.stringify(transProfile));
  if(transProfile.bgColor!=='#111111')out.failures.push('transparent pale subject should get a dark default background '+JSON.stringify(transProfile));
  const transSet=generateCandidates(transSrc,{...ip.defaultParams(18,16,cal.rowH/cal.knotW),colors:transProfile.suggestedColors,bgColor:transProfile.bgColor??'#111111',explicitBackground:true},'horizontal');
  if(transSet.recommended.motif.palette.length<3||!transSet.recommended.motif.palette.some(h=>hexToLab(h)[0]>.6))out.failures.push('transparent character palette lost light/dark separation '+JSON.stringify(transSet.recommended.motif.palette));
  const transParams={...ip.defaultParams(18,16,cal.rowH/cal.knotW),colors:transProfile.suggestedColors,bgColor:transProfile.bgColor??'#111111',explicitBackground:true};
  const transReport=analyzeSourceDetails(transSrc,transParams,transProfile);
  if(!transReport.detected||transReport.holes!==2)out.failures.push('transparent source detail detection '+JSON.stringify(transReport));
  const transOptions=[5,7,8,10,12,16].map(s=>widthOption(transSrc,transParams,'horizontal',s,cal.rowH/cal.knotW,null));
  for(const o of transOptions)o.holes=countFeatureMatches(o.motif,transReport.features);
  const transBest=Math.max(...transOptions.map(o=>o.holes));
  if(transBest<2||transOptions[0].holes>=transBest)out.failures.push('transparent width detail comparison failed '+JSON.stringify(transOptions.map(o=>[o.strings,o.holes])));
  out.cases++;
  // Topology candidate must preserve both enclosed eyes at a practical width.
  const darkSrc=await ip.loadImage(await (await fetch('./images/char_dark.png')).blob());
  const darkProfile=profileSource(darkSrc);
  const darkSet=generateCandidates(darkSrc,{...ip.defaultParams(19,16,cal.rowH/cal.knotW),colors:darkProfile.suggestedColors,bgColor:darkProfile.bgColor??'#111111'},'horizontal');
  if(!darkSet.topology||countEnclosedDetails(darkSet.topology.motif)<2)out.failures.push('topology candidate did not preserve both eyes at 16 base strings '+JSON.stringify({topo:darkSet.topology?.id,holes:darkSet.topology&&countEnclosedDetails(darkSet.topology.motif),palette:darkSet.topology?.motif.palette}));
  out.cases++;
  // Draft round-trip and revision ordering: a stale write must not erase edits.
  const draftCanvas=document.createElement('canvas');draftCanvas.width=4;draftCanvas.height=4;
  draftCanvas.getContext('2d')!.fillStyle='#ffffff';draftCanvas.getContext('2d')!.fillRect(0,0,4,4);
  const draftMotif={w:4,h:4,palette:['#000000','#ffffff'],bg:0,cells:new Array(16).fill(1)};
  const draftState={stage:1 as const,imgName:'draft-test',orientation:'horizontal' as const,strings:8,lenAuto:true,len:24,wrist:16,layout:'single' as const,manualLength:null,baseThread:null,focusApplied:false,params:ip.defaultParams(4,4,1),editedMaster:draftMotif};
  await draftStore.saveDraft({state:draftState,src:draftCanvas,sourceOriginal:draftCanvas,subjectMask:null},2);
  await draftStore.saveDraft({state:{...draftState,editedMaster:null},src:draftCanvas,sourceOriginal:draftCanvas,subjectMask:null},1);
  const draftLoaded=await draftStore.loadDraft();
  if(!draftLoaded||!draftLoaded.state.editedMaster||draftLoaded.state.stage!==1||draftLoaded.src?.width!==4)out.failures.push('draft round-trip or revision guard failed');
  await draftStore.clearDraft();
  if(await draftStore.loadDraft()!==null)out.failures.push('draft was not cleared');
  out.cases++;
  const imgs = ['landscape.jpg', 'heart_transparent.png', 'cat.webp', 'text.png', 'busy.png'];
  for (const name of imgs) {
    const blob = await (await fetch('./images/' + name)).blob();
    const src = await ip.loadImage(blob);
    if(name==='heart_transparent.png'){
      const prof=profileSource(src),focused=focusSubject(src)??src;
      const h=16,w=Math.max(4,Math.round((focused.width/focused.height)*h/(cal.rowH/cal.knotW)));
      const set=generateCandidates(focused,{...ip.defaultParams(w,h,cal.rowH/cal.knotW),colors:prof.suggestedColors,bgColor:prof.bgColor??'#f3ead8',explicitBackground:true},'horizontal');
      const m=set.recommended.motif,white=m.palette.findIndex((hex,i)=>i!==m.bg&&hexToRgb(hex).every(v=>v>240));
      if(prof.suggestedColors<3||white<0||!m.cells.includes(white))out.failures.push('default transparent heart lost coherent white highlight '+JSON.stringify({profile:prof,palette:m.palette,selected:set.recommended.id}));
      out.cases++;
    }
    const thumbnail=document.createElement('canvas');const scale=Math.min(1,400/Math.max(src.width,src.height));thumbnail.width=Math.max(1,Math.round(src.width*scale));thumbnail.height=Math.max(1,Math.round(src.height*scale));thumbnail.getContext('2d')!.drawImage(src,0,0,thumbnail.width,thumbnail.height);out.sources[name]=thumbnail.toDataURL();
    for (const orientation of ['horizontal', 'vertical'] as const)
      for (const strings of [8, 12, 16, 24])
        for (const colors of [2, 3, 5, 8]) {
          const cellAspect = orientation === 'horizontal' ? cal.rowH / cal.knotW : cal.knotW / cal.rowH;
          const A = src.width / src.height;
          const w = orientation === 'horizontal' ? Math.max(4, Math.round((A * strings) / cellAspect)) : strings;
          const h = orientation === 'horizontal' ? strings : Math.max(4, Math.round((strings / A) * cellAspect));
          const p = { ...ip.defaultParams(w, h, cellAspect), colors, sampling: (colors % 2 ? 'sharp' : 'smooth') as any, threshold: colors === 2 && name === 'text.png' ? 140 : null };
          const tag = `${name} ${orientation} s${strings} c${colors}`;
          try {
            const r = ip.convert(src, p);
            if((colors===2||colors===5) && orientation==='vertical'){
              const cs=generateCandidates(src,p,orientation);
              for(const c of [cs.recommended,...cs.all,cs.baseline]){
                if(c.motif.w!==w||c.motif.h!==h||c.motif.palette.length>colors||!Number.isFinite(c.error)||!Number.isFinite(c.edgeError))out.failures.push(tag+': invalid candidate '+c.id);
              }
              record(tag,cs,orientation);
            }
            const m = r.motif;
            out.cases++;
            if (m.w !== w || m.h !== h) out.failures.push(`${tag}: size ${m.w}x${m.h}`);
            if (m.palette.length > colors) out.failures.push(`${tag}: palette ${m.palette.length} > ${colors}`);
            if (m.cells.some((v) => v < 0 || v >= m.palette.length)) out.failures.push(`${tag}: bad cell`);
            if (name === 'heart_transparent.png') {
              if (m.cells[0] !== m.bg) out.failures.push(`${tag}: transparent corner not background`);
              if (m.palette[m.bg].toLowerCase() !== p.bgColor.toLowerCase()) out.failures.push(`${tag}: bg colour not applied`);
              if (!m.cells.some((v) => v !== m.bg)) out.failures.push(`${tag}: heart vanished`);
            }
            const s = { ...defaultBracelet(), orientation, layout: (strings % 16 ? 'repeat' : 'single') as any, baseColor: m.bg };
            const comp = composeBracelet(m, s, cal);
            for (const carry of ['inside', 'float'] as const) {
              const plan = buildPlan(comp.grid, { straightEdges: true, carry, introduceWhenNeeded: true, baseColor: m.bg });
              const issues = validatePlan(plan, comp.grid);
              if (issues.length) out.failures.push(`${tag} ${carry}: ${issues.length} issues: ${issues[0].msg}`);
              if (comp.grid.cols !== strings) out.failures.push(`${tag}: cols ${comp.grid.cols}`);
              const meas = measure(plan, s, cal);
              if (!(meas.threads.every((t) => t.lengthCm > 0 && Number.isFinite(t.lengthCm)))) out.failures.push(`${tag}: thread length`);
              // every knot has instructions
              for (const k of [plan.knots[0], plan.knots[plan.knots.length - 1], plan.knots[Math.floor(plan.knots.length / 2)]]) {
                const st = stepsForKnot(plan, k, 'fa');
                if (st.filter((x) => x.kind === 'hitch').length !== 2) out.failures.push(`${tag}: steps`);
              }
              // renderer consistency: simple mode -> pixel at each knot centre equals its colour
              if (carry === 'inside') {
                const px = 6;
                const c = renderStrip(comp.grid, plan, { px, aspect: 1, view: 'front', shape: 'flat', closure: 'braids', ends: false, baseColor: '#000000', simple: true });
                const ctx = c.getContext('2d')!;
                const data = ctx.getImageData(0, 0, c.width, c.height).data;
                let bad = 0;
                for (const k of plan.knots) {
                  const x = Math.floor((k.col - 0.5) * px), y = Math.floor((k.row - 0.5) * px);
                  const i = (y * c.width + x) * 4;
                  const [r, g, b] = hexToRgb(plan.palette[k.color]);
                  if (Math.abs(data[i] - r) > 2 || Math.abs(data[i + 1] - g) > 2 || Math.abs(data[i + 2] - b) > 2) bad++;
                }
                if (bad) out.failures.push(`${tag}: renderer mismatch ${bad}`);
                // back view mirrors columns
                const cb = renderStrip(comp.grid, plan, { px, aspect: 1, view: 'back', shape: 'flat', closure: 'braids', ends: false, baseColor: '#000000', simple: true });
                const db = cb.getContext('2d')!.getImageData(0, 0, cb.width, cb.height).data;
                const k0 = plan.knots[0];
                const xb = Math.floor((plan.cols - k0.col + 0.5) * px), yb = Math.floor((k0.row - 0.5) * px);
                const ib = (yb * cb.width + xb) * 4;
                const [r0, g0, b0] = hexToRgb(plan.palette[k0.color]);
                if (Math.abs(db[ib] - r0) > 2 || Math.abs(db[ib + 1] - g0) > 2 || Math.abs(db[ib + 2] - b0) > 2) out.failures.push(`${tag}: back view not mirrored`);
              }
              if (carry === 'inside' && strings === 12 && colors === 3) out.details.push({ tag, knots: plan.knots.length, rows: plan.rows, changes: plan.colorChanges, palette: m.palette, difficulty: meas.difficulty, totalM: meas.totalThreadM });
            }
          } catch (e: any) {
            out.failures.push(`${tag}: EXCEPTION ${e?.message ?? e}`);
          }
        }
  }
  (window as any).__results = out;
}
run().catch((e) => ((window as any).__results = { error: String(e) }));
