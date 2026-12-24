import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, go, newProject, derive } from './store';
import { Btn, Header, Seg, Slider, Stepper, Toggle, CanvasView, Swatch, IconBtn, Sheet } from './components';
import { Icon } from './icons';
import * as ip from '../core/imageproc';
import * as db from '../core/storage';
import { SubjectEditor } from './SubjectEditor';
import {profileSource,focusSubject} from '../core/source-profile';
import { fmtMinutes } from '../core/calc';
import {CalibrationSheet} from './Project';
import {stringsForWidth} from '../core/wrist-fit';
import {DraftPatternEditor} from './DraftPatternEditor';
import {WristFit} from './WristFit';
import {ActualSize} from './ActualSize';
import {resampleEdited} from '../core/gridops';
import { generateCandidates, type CandidateSet } from '../core/candidates';
import * as draftStore from '../core/draft';
import { countFeatureMatches, finishWidthCheck, widthOption, PRACTICAL_MAX_CM, type CandidateKey, type WidthCheck } from '../core/detail-check';
import { analyzeSourceDetails } from '../core/source-details';
import { assessProtection, type PatternStrategy, type ProtectedPoint } from '../core/narrow-strategies';
import { FeatureProtection, type DetectedFeature } from './FeatureProtection';
import { SwitchDiagram } from './SwitchDiagram';
import { colorLabel, colorSwitchInfo } from '../core/instructions';
import { analyzeDetail } from '../core/gridops';
import { DEFAULT_CALIBRATION, defaultBracelet, effectiveCal, wovenLength } from '../core/compose';
import { buildBracelet } from '../core/bracelet-spec';
import { renderBracelet, canvasToBlob } from '../core/render';
import type { Closure, Motif, Orientation, SavedImage, ThreadSize } from '../core/types';
import { THREAD_COLORS, colorName } from '../core/color';
import { SizePlanner } from './SizePlanner';
import { sizeBracelet } from '../core/sizing';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif';
type PickedKey = Exclude<CandidateKey, 'edited'>;
type StrategyChoice = PatternStrategy | 'recommended';
function strategyKeyFor(s: StrategyChoice): PickedKey {
  return s === 'closest' ? 'closest' : s === 'simplified' ? 'simplified' : s === 'easy' ? 'easyWeave' : 'recommended';
}
function motifHash(m: Motif): string {
  let h = 2166136261;
  const s = `${m.w}x${m.h}|${m.palette.join(',')}|${m.cells.join(',')}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function Create() {
  const { t, n, settings, saveProject, toast, draft, lang } = useStore();
  const [src, setSrc] = useState<HTMLCanvasElement | null>(draft.current.src ?? null);
  const [imgName, setImgName] = useState<string>(draft.current.imgName ?? '');
  const [imageId, setImageId] = useState<string | undefined>(draft.current.imageId);
  const [saved, setSaved] = useState<SavedImage[]>([]);
  const [orientation, setOrientation] = useState<Orientation>(draft.current.orientation ?? 'horizontal');
  const [strings, setStrings] = useState<number>(draft.current.strings ?? 14);
  const [widthRequestCm, setWidthRequestCm] = useState<number | null>(draft.current.widthRequestCm ?? null);
  const [lenAuto, setLenAuto] = useState<boolean>(draft.current.lenAuto ?? true);
  const [len, setLen] = useState<number>(draft.current.len ?? 24);
  const [wrist, setWrist] = useState<number>(draft.current.wrist ?? 16);
  const [layout, setLayout] = useState<'single' | 'repeat'>(draft.current.layout ?? 'single');
  const [thread, setThread] = useState<ThreadSize>(draft.current.thread === 'fine' || draft.current.thread === 'thick' ? draft.current.thread : 'standard');
  const [closure, setClosure] = useState<Closure>(draft.current.closure === 'loop' || draft.current.closure === 'sliding' ? draft.current.closure : 'braids');
  const [fitAllowanceCm, setFitAllowanceCm] = useState<number>(Number.isFinite(draft.current.fitAllowanceCm) ? Math.max(0, Math.min(4, draft.current.fitAllowanceCm)) : 1);
  const [plannerWidthCm, setPlannerWidthCm] = useState<number>(2.4);
  const widthPinnedRef = useRef(false);
  const cal = useMemo(()=>effectiveCal(settings.calibration[thread] ?? DEFAULT_CALIBRATION[thread] ?? DEFAULT_CALIBRATION.standard, 'normal'),[settings.calibration, thread]);
  const cellAspect = orientation === 'horizontal' ? cal.rowH / cal.knotW : cal.knotW / cal.rowH;
  const [p, setP] = useState<ip.ConvertParams>(draft.current.params ?? ip.defaultParams(24, 14, cellAspect));
  const [choices, setChoices] = useState<CandidateSet | null>(null);
  const [picked, setPicked] = useState<PickedKey>('recommended');
  const pickedRef = useRef<PickedKey>('recommended');
  pickedRef.current = picked;
  const [editedMaster,setEditedMaster]=useState<Motif|null>(draft.current.editedMaster??null);
  const [strategy,setStrategy]=useState<StrategyChoice>(draft.current.strategy ?? 'recommended');
  const [protectedPoints,setProtectedPoints]=useState<ProtectedPoint[]>(draft.current.protectedPoints ?? []);
  const [editingPattern,setEditingPattern]=useState(false);
  const [fitOpen,setFitOpen]=useState(false);
  const [actualOpen,setActualOpen]=useState(false);
  const [showAdjust, setShowAdjust] = useState(false);
  const [stage,setStage]=useState<0|1|2|3|4>(0);
  const [widthText,setWidthText]=useState<string|null>(null);
  const [prepChecks,setPrepChecks]=useState<string[]>(draft.current.prepChecks??[]);
  const [manualLength,setManualLength]=useState<number|null>(draft.current.manualLength??null);
  const changeStage=(s:0|1|2|3|4)=>{setStage(s);setShowAdjust(false);setShowAll(false);if(s===2)setPreviewMode('woven');window.scrollTo(0,0);};
  const togglePrep=(key:string)=>setPrepChecks((old)=>old.includes(key)?old.filter((x)=>x!==key):[...old,key]);
  const [previewMode,setPreviewMode]=useState<'woven'|'grid'|'source'>('woven');
  const [profile,setProfile]=useState<ReturnType<typeof profileSource>|null>(null);
  const [creating,setCreating]=useState(false);
  const [showAll,setShowAll]=useState(false);
  const [reviewOptionalOpen,setReviewOptionalOpen]=useState(false);
  const [protectOpen,setProtectOpen]=useState(false);
  const [reviewAdvancedOpen,setReviewAdvancedOpen]=useState(false);
  const [calOpen,setCalOpen]=useState(false);
  const [baseThread,setBaseThread]=useState<string|null>(draft.current.baseThreadColor??null);
  const [focusApplied,setFocusApplied]=useState(false);
  const focusPreview=useMemo(()=>src?focusSubject(src):null,[src]);
  const detectedFeatures=useMemo<DetectedFeature[]>(()=>{
    if(!src||!profile)return [];
    try{const r=analyzeSourceDetails(src,p,profile);return r.detected?r.features.map(f=>({kind:f.kind,nx:f.nx,ny:f.ny,color:f.color})):[];}catch{return [];}
  },[src,p,profile]);
  const [sourceOriginal,setSourceOriginal]=useState<HTMLCanvasElement|null>(draft.current.sourceOriginal??null);
  const [editSubject,setEditSubject]=useState(false);
  const [subjectMask,setSubjectMask]=useState<HTMLCanvasElement|null>(draft.current.subjectMask??null);
  const [conversionError, setConversionError] = useState(false);
  const [processingMode,setProcessingMode]=useState<'worker'|'fallback'|null>(null);
  const [busy, setBusy] = useState(false);
  const [suggest, setSuggest] = useState<{ h: number; err: number }[] | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [restoring, setRestoring] = useState(() => !draft.current.src);
  const hydrated = useRef(false);
  const [widthCheck, setWidthCheck] = useState<WidthCheck | null>(null);
  const [widthCheckBusy, setWidthCheckBusy] = useState(false);
  const [autoWidthPending, setAutoWidthPending] = useState(false);
  const stringsRef = useRef(strings);
  stringsRef.current = strings;
  // New uploads get one automatic recommended-width choice; restored drafts
  // and any manual width edit are never overridden.
  const widthAutoRef = useRef(false);
  const [draftSaveError, setDraftSaveError] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const customRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    db.listImages().then((l) => setSaved(l.sort((a, b) => b.createdAt - a.createdAt)));
  }, []);

  // Restore an interrupted draft after a full browser reload. In-app
  // navigation keeps draft.current and skips IndexedDB.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (draft.current.src) { hydrated.current = true; setRestoring(false); return; }
      let d: draftStore.LoadedDraft | null = null;
      try { d = await draftStore.loadDraft(); } catch { d = null; }
      if (!alive) return;
      if (d) {
        draft.current = { ...draft.current, ...d.state, src: d.src, sourceOriginal: d.sourceOriginal, subjectMask: d.subjectMask };
        setSrc(d.src);
        setSourceOriginal(d.sourceOriginal);
        setSubjectMask(d.subjectMask);
        setImgName(d.state.imgName);
        setImageId(d.state.imageId);
        setOrientation(d.state.orientation);
        setStrings(d.state.strings);
        setWidthRequestCm(d.state.widthRequestCm ?? null);
        setLenAuto(d.state.lenAuto);
        setLen(d.state.len);
        setWrist(d.state.wrist);
        setLayout(d.state.layout);
        setManualLength(d.state.manualLength);
        setBaseThread(d.state.baseThread);
        setFocusApplied(d.state.focusApplied);
        setEditedMaster(d.state.editedMaster);
        setStrategy(d.state.strategy ?? 'recommended');
        setProtectedPoints(d.state.protectedPoints ?? []);
        setPrepChecks(d.state.prepChecks ?? []);
        if (d.state.thread) setThread(d.state.thread);
        if (d.state.closure) setClosure(d.state.closure);
        if (Number.isFinite(d.state.fitAllowanceCm)) setFitAllowanceCm(Math.max(0, Math.min(4, d.state.fitAllowanceCm as number)));
        if (d.state.widthRequestCm != null) {
          widthPinnedRef.current = true;
          setPlannerWidthCm(d.state.widthRequestCm);
        }
        widthAutoRef.current = false;
        setP(d.state.params);
        if (d.sourceOriginal ?? d.src) setProfile(profileSource((d.sourceOriginal ?? d.src)!));
        setStage(d.state.stage);
      }
      hydrated.current = true;
      setRestoring(false);
    })();
    return () => { alive = false; };
  }, []);

  // Keep the draft on this device (debounced; canvas data is cached by identity).
  useEffect(() => {
    if (!hydrated.current || !src) return;
    const t = setTimeout(() => {
      const revision = draftStore.nextSaveRevision();
      void draftStore.saveDraft({
        state: { stage, prepChecks, imgName, imageId, orientation, strings, widthRequestCm, lenAuto, len, wrist, layout, manualLength, baseThread, focusApplied, params: p, editedMaster, strategy, protectedPoints, thread, closure, fitAllowanceCm },
        src, sourceOriginal, subjectMask,
      }, revision).then(ok => setDraftSaveError(!ok)).catch(() => setDraftSaveError(true));
    }, 250);
    return () => clearTimeout(t);
  }, [src, sourceOriginal, subjectMask, stage, prepChecks, imgName, imageId, orientation, strings, widthRequestCm, lenAuto, len, wrist, layout, manualLength, baseThread, focusApplied, p, editedMaster, strategy, protectedPoints, thread, closure, fitAllowanceCm]);

  // Keep draft between navigations.
  useEffect(() => {
    draft.current = { ...draft.current, src, sourceOriginal, subjectMask, imgName, imageId, orientation, strings, widthRequestCm, lenAuto, len, wrist, layout, manualLength, baseThreadColor:baseThread, editedMaster, params: p, strategy, protectedPoints, prepChecks, thread, closure, fitAllowanceCm };
  });

  const rotatedRatio = (image: HTMLCanvasElement, degrees: number) => {
    const rad = degrees * Math.PI / 180;
    const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
    return (image.width * c + image.height * s) / (image.width * s + image.height * c);
  };

  // art dimensions
  const artH = orientation === 'horizontal' ? strings : 0;
  const artW = orientation === 'vertical' ? strings : 0;
  const dims = useMemo(() => {
    if (!src) return { w: 24, h: strings };
    const A = rotatedRatio(src, p.frame.rotate);
    if (orientation === 'horizontal') {
      const auto = Math.round((A * artH) / cellAspect);
      return { w: Math.max(4, Math.min(160, lenAuto ? auto : len)), h: artH };
    }
    const auto = Math.round((artW / A) * cellAspect);
    return { w: artW, h: Math.max(4, Math.min(160, lenAuto ? auto : len)) };
  }, [src, orientation, strings, lenAuto, len, cellAspect, p.frame.rotate, artH, artW]);

  const editedMotif=useMemo(()=>editedMaster?resampleEdited(editedMaster,dims.w,dims.h):null,[editedMaster,dims.w,dims.h]);
  // A candidate chosen at one grid size must not silently carry into another.
  // Width changes should use the new width's own recommendation.
  useEffect(()=>{setPicked(strategyKeyFor(strategy));},[dims.w,dims.h,orientation]);
  useEffect(()=>{setPicked(strategyKeyFor(strategy));},[strategy]);
  const result=useMemo(()=>editedMotif?{id:'edited',motif:editedMotif,error:0,edgeError:0,complexity:0,bgRemovedPx:0}:choices?.[picked]??choices?.recommended??null,[editedMotif,choices,picked]);
  // Debounced worker, terminated on every parameter change (no stale results).
  useEffect(() => {
    if (!src) return;
    if(editedMaster){setBusy(false);setConversionError(false);return;}
    let cancelled=false, worker:Worker|undefined;
    setBusy(true);setChoices(null);setConversionError(false);setProcessingMode(null);
    const params={...p,w:dims.w,h:dims.h,cellAspect};
    const accept=(r:CandidateSet,mode:'worker'|'fallback')=>{
      if(cancelled)return;
      setChoices(r);setProcessingMode(mode);setBusy(false);
      // Keep the user's chosen candidate across width changes. If that key is
      // unavailable at the new width, fall back to the new recommendation.
      if(!(r as any)[pickedRef.current])setPicked(strategyKeyFor(strategy));
    };
    const fail=()=>{if(!cancelled){setConversionError(true);setBusy(false);}};
    const fallback=()=>{try{accept(generateCandidates(src,params,orientation,protectedPoints),'fallback');}catch{fail();}};
    const tm=setTimeout(()=>{
      if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'){fallback();return;}
      try{
        const image=src.getContext('2d')!.getImageData(0,0,src.width,src.height);
        worker=new Worker(new URL('./pattern-worker.js',document.baseURI),{type:'module'});
        worker.onmessage=(e)=>{worker?.terminate();if(e.data.error)fallback();else accept(e.data.result,'worker');};
        worker.onerror=()=>{worker?.terminate();if(!cancelled)fallback();};
        worker.postMessage({image,params,orientation,protectedPoints},[image.data.buffer]);
      }catch{worker?.terminate();fallback();}
    },120);
    return ()=>{cancelled=true;clearTimeout(tm);worker?.terminate();};
  }, [src,p,dims.w,dims.h,cellAspect,orientation,editedMaster,protectedPoints,strategy]);

  const prepareSource=(c:HTMLCanvasElement)=>{
    const profile=profileSource(c);
    const pinned = widthPinnedRef.current && widthRequestCm != null && widthRequestCm > 0;
    widthAutoRef.current=!pinned;setAutoWidthPending(!pinned);setEditedMaster(null);setProtectedPoints([]);setStrategy('recommended');setPrepChecks([]);setEditingPattern(false);setProfile(profile);setStage(0);setWidthText(null);setBaseThread(null);setFocusApplied(false);setPreviewMode('woven');setShowAdjust(false);setShowAll(false);setReviewOptionalOpen(false);setProtectOpen(false);setReviewAdvancedOpen(false);setLenAuto(true);
    if (pinned && widthRequestCm != null) {
      setStrings(stringsForWidth(widthRequestCm, cal.knotW));
      setPlannerWidthCm(widthRequestCm);
    } else {
      setStrings(profile.twoTone?16:18);
      widthPinnedRef.current = false;
    }
    // Reversible crop for confidently detected simple artwork; never alter the source.
    const focused=focusSubject(c);if(focused){setSrc(focused);setFocusApplied(true);}
    setP({...ip.defaultParams(24,16,cellAspect),colors:profile.suggestedColors,bgColor:profile.bgColor??'#f3ead8',explicitBackground:profile.transparent});
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if(editedMaster&&!window.confirm(lang==='fa'?'تصویر جدید جای طرح دستی فعلی را می‌گیرد. ادامه می‌دهی؟':'A new image replaces your edited pattern. Continue?'))return;
    try {
      const c = await ip.loadImage(f);
      void draftStore.clearDraft();
      setSrc(c);setSourceOriginal(c);setSubjectMask(null);setEditSubject(false);
      setImgName(f.name.replace(/\.[^.]+$/, ''));
      setSuggest(null);
      prepareSource(c);
      // save to library of imported images
      const thumbC = document.createElement('canvas');
      const s = 96 / Math.max(c.width, c.height);
      thumbC.width = Math.round(c.width * s);
      thumbC.height = Math.round(c.height * s);
      thumbC.getContext('2d')!.drawImage(c, 0, 0, thumbC.width, thumbC.height);
      const img: SavedImage = { id: db.uid(), name: f.name, createdAt: Date.now(), blob: f, thumb: thumbC.toDataURL('image/png') };
      await db.saveImage(img);
      setImageId(img.id);
      setSaved((l) => [img, ...l]);
    } catch {
      toast(t('imageError'));
    }
  };

  const openSaved = async (img: SavedImage) => {
    const c = await ip.loadImage(img.blob);
    void draftStore.clearDraft();
    setSrc(c);setSourceOriginal(c);setSubjectMask(null);setEditSubject(false);
    setImgName(img.name.replace(/\.[^.]+$/, ''));
    setImageId(img.id);
    prepareSource(c);
  };

  // composed preview from the same pipeline used by Generate
  const bracelet = useMemo(() => ({ ...defaultBracelet(), orientation, wristCm: wrist, lengthMode:manualLength===null?'auto' as const:'manual' as const,wovenLengthCm:manualLength??15, layout, repeatGap:layout==='repeat'?2:0, closure, thread, fitAllowanceCm, widthRequestCm:widthRequestCm??undefined, baseColor:baseThread!==null&&result?.motif.palette.includes(baseThread)?result.motif.palette.indexOf(baseThread):result?.motif.bg??0 }), [orientation,wrist,layout,result?.motif,baseThread,manualLength,widthRequestCm,closure,thread,fitAllowanceCm]);
  const built=useMemo(()=>{if(!result)return null;try{return buildBracelet(result.motif,bracelet,settings.calibration);}catch{return null;}},[result,bracelet,settings.calibration]);
  const estimate=useMemo(()=>{if(!built)return null;return {...built.meas,motifLength:built.spec.motifLengthCm,extended:built.spec.extended,repeats:built.spec.repeatCount,grid:built.grid,plan:built.plan,spec:built.spec};},[built]);
  const woven = useMemo(() => {
    if (!built) return null;
    try {
      return renderBracelet(built.grid, built.plan, { px: 10, aspect: built.aspect, view: 'front', shape: 'flat', closure: 'braids', ends: false, baseColor: built.grid.palette[bracelet.baseColor] });
    } catch {
      return null;
    }
  }, [built, bracelet.baseColor]);
  const wovenWithEnds = useMemo(() => {
    if (!built) return null;
    try {
      return renderBracelet(built.grid, built.plan, { px: 10, aspect: built.aspect, view: 'front', shape: 'flat', closure: bracelet.closure, ends: true, baseColor: built.grid.palette[bracelet.baseColor] });
    } catch { return null; }
  }, [built, bracelet.closure, bracelet.baseColor]);
  const flatFigure = useMemo(() => {
    if (!wovenWithEnds) return null;
    const c = document.createElement('canvas');
    c.width = wovenWithEnds.height;
    c.height = wovenWithEnds.width;
    const ctx = c.getContext('2d')!;
    ctx.translate(c.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(wovenWithEnds, 0, 0);
    return c;
  }, [wovenWithEnds]);

  const pixelCanvas = useMemo(() => {
    if (!result) return null;
    const m = result.motif;
    const cw = 14 * (orientation === 'horizontal' ? cellAspect : 1);
    const chh = 14 * (orientation === 'horizontal' ? 1 : 1 / cellAspect);
    const c = document.createElement('canvas');
    c.width = Math.round(m.w * cw);
    c.height = Math.round(m.h * chh);
    const ctx = c.getContext('2d')!;
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        ctx.fillStyle = m.palette[m.cells[y * m.w + x]];
        ctx.fillRect(Math.floor(x * cw), Math.floor(y * chh), Math.ceil(cw), Math.ceil(chh));
      }
    ctx.strokeStyle = 'rgba(0,0,0,.12)';
    for (let x = 0; x <= m.w; x++) { ctx.beginPath(); ctx.moveTo(x * cw, 0); ctx.lineTo(x * cw, c.height); ctx.stroke(); }
    for (let y = 0; y <= m.h; y++) { ctx.beginPath(); ctx.moveTo(0, y * chh); ctx.lineTo(c.width, y * chh); ctx.stroke(); }
    return c;
  }, [result, orientation, cellAspect]);

  const detail = result ? analyzeDetail(result.motif, orientation) : null;
  const protection = useMemo(() => result ? assessProtection(result.motif, protectedPoints) : null, [result, protectedPoints]);
  const strategyOptions = useMemo(() => {
    if (!choices) return [];
    const report = (c: any) => c ? analyzeDetail(c.motif, orientation) : null;
    return ([
      ['recommended', 'recommended', lang==='fa'?'قابل تشخیص‌ترین':'Most recognizable', lang==='fa'?'شکل و جزئیات مهم را در همین عرض نگه می‌دارد.':'Keeps silhouette, key features and negative space at this exact width.'],
      ['simplified', 'simplified', lang==='fa'?'کمینه‌گرا':'Minimalist', lang==='fa'?'نسخه ساده‌تر با رنگ‌ها و شکل‌های جمع‌وجورتر.':'A simpler, bolder interpretation with fewer colours and cleaner regions.'],
      ['closest', 'closest', lang==='fa'?'نزدیک‌ترین به اصل':'Closest to original', lang==='fa'?'مستقیم‌ترین تبدیل؛ کمترین تفسیر و بیشترین شباهت رنگ‌ها.':'The most literal conversion of the source pixels and colours.'],
      ['easy', 'easyWeave', lang==='fa'?'آسان‌ترین برای بافت':'Easiest to weave', lang==='fa'?'رنگ‌های کمتر و تغییر رنگ‌های روان‌تر؛ سریع‌تر بافته می‌شود.':'Fewest colour switches and simplest runs; fastest to weave.'],
    ] as const).map(([value, key, title, hint]) => {
      const c = (choices as any)[key];
      const d = report(c);
      return { value, key, title, hint, motif: c?.motif as Motif | undefined, changes: d?.changesPerRow ?? 0, colors: c?.motif.palette.length ?? 0 };
    });
  }, [choices, orientation, lang]);
  const selectStrategy = (value: StrategyChoice) => { setStrategy(value); setPicked(strategyKeyFor(value)); };
  const recommendedStrings = widthCheck?.recommendedStrings ?? null;
  const recommendedWidthCm = recommendedStrings ? recommendedStrings * cal.knotW : null;
  const firstKnot = estimate?.plan.knots[0] ?? null;
  const firstSwitch = useMemo(() => {
    if (!estimate) return null;
    for (const k of estimate.plan.knots) {
      const info = colorSwitchInfo(estimate.plan, k, lang);
      if (info && (info.firstUse || info.tuck)) return { knot: k, info };
    }
    return null;
  }, [estimate, lang]);
  const firstKnotInfo = estimate && firstKnot ? colorSwitchInfo(estimate.plan, firstKnot, lang) : null;

  const wristWidthChoices = useMemo(() => widthCheck?.options.map((o) => ({
    strings: o.strings,
    widthCm: o.strings * cal.knotW,
    motif: o.motif,
    details: o.holes,
    sourceDetails: widthCheck.sourceHoles,
    keepsDetails: o.keepsHoles,
    uncertain: widthCheck.uncertain,
    recommended: o.recommended,
  })), [widthCheck, cal.knotW]);
  const makeWidthChoice = useCallback((s: number) => {
    if (!src) return null;
    try {
      const o = widthOption(src, p, orientation, s, cellAspect, editedMaster, strategy, protectedPoints);
      return { strings: s, widthCm: s * cal.knotW, motif: o.motif, resampled: !!editedMaster };
    } catch { return null; }
  }, [src, p, orientation, cellAspect, editedMaster, cal.knotW, strategy, protectedPoints]);

  // Compare several real widths. Feature counts come from the source only;
  // the preview uses the same candidate key that selecting the width activates.
  const widthCheckToken = useRef(0);
  const runWidthCheck = useCallback(() => {
    if (!src) return;
    const token = ++widthCheckToken.current;
    setWidthCheckBusy(true);
    setWidthCheck(null);
    const prof = profile ?? profileSource(src);
    // Calibrated physical presets, not an arbitrary fixed string list.
    const cmPresets = [1.5, 1.8, 2.1, 2.4, 3.0, 3.6, 4.8, 5.4, 7.2];
    const presets = [...new Set(cmPresets.map((cm) => Math.max(4, Math.min(40, Math.round(cm / cal.knotW)))))].sort((a, b) => a - b);
    const currentStrings = stringsRef.current;
    const list = currentStrings >= 4 && currentStrings <= 40 && !presets.includes(currentStrings) ? [...presets, currentStrings].sort((a, b) => a - b) : presets;
    const report = analyzeSourceDetails(src, p, prof);
    const opts: ReturnType<typeof widthOption>[] = [];
    const tick = () => new Promise<void>((r) => setTimeout(r, 16));
    void (async () => {
      try {
        for (const s of list) {
          await tick();
          if (token !== widthCheckToken.current) return;
          opts.push(widthOption(src, p, orientation, s, cellAspect, editedMaster, strategy, protectedPoints));
        }
        if (token !== widthCheckToken.current) return;
        for (const o of opts) o.holes = report.detected ? countFeatureMatches(o.motif, report.features) : 0;
        const source = { count: report.features.length, detected: report.detected, uncertain: report.uncertain };
        setWidthCheck(finishWidthCheck(opts, source, editedMaster ? 'edited' : 'photo', cal.knotW, PRACTICAL_MAX_CM));
      } catch {
        if (token === widthCheckToken.current) {
          setWidthCheck(null);
          widthAutoRef.current = false;
          setAutoWidthPending(false);
        }
      } finally {
        if (token === widthCheckToken.current) setWidthCheckBusy(false);
      }
    })();
  }, [src, p, orientation, cellAspect, editedMaster, profile, cal.knotW, strategy, protectedPoints]);

  useEffect(() => {
    if (!src || conversionError) {
      setWidthCheck(null);
      setWidthCheckBusy(false);
      widthAutoRef.current = false;
      setAutoWidthPending(false);
      return;
    }
    // Keep the completed width comparison available in Size, Review and the
    // wrist simulator so previews/applied choices always match the current
    // strategy, protected details and edited master.
    if (stage !== 1 && stage !== 2) return;
    runWidthCheck();
    return () => { widthCheckToken.current++; };
  }, [stage, src, conversionError, runWidthCheck]);

  // Automatically choose the recommended width once for a newly imported image.
  // A manually chosen physical width is a hard constraint and is never replaced.
  useEffect(() => {
    if (!widthAutoRef.current || widthPinnedRef.current || widthCheckBusy || !widthCheck) return;
    widthAutoRef.current = false;
    setAutoWidthPending(false);
    const rec = widthCheck.recommendedStrings;
    if (rec && !widthCheck.uncertain && rec !== stringsRef.current) {
      setWidthText(null);
      // Mark busy in the same update so the Next button never re-enables for
      // a frame between choosing the recommended width and starting conversion.
      setBusy(true);
      setStrings(rec);
      setWidthRequestCm(rec * cal.knotW);
      setPicked(strategyKeyFor(strategy));
    }
  }, [widthCheck, widthCheckBusy, cal.knotW, strategy]);

  // Keep the requested physical width fixed when thread/calibration changes:
  // recompute how many whole knots fit instead of changing the width.
  useEffect(() => {
    if (widthRequestCm == null || !(widthRequestCm > 0)) return;
    const nextStrings = stringsForWidth(widthRequestCm, cal.knotW);
    if (nextStrings !== stringsRef.current) {
      setAutoWidthPending(false);
      setStrings(nextStrings);
      setWidthText(null);
    }
  }, [cal.knotW, widthRequestCm]);

  const widthBaseNote = useMemo(() => {
    if (!widthCheck) return '';
    const fa = lang === 'fa';
    const total = widthCheck.sourceHoles;
    const chosenCm = n(strings * cal.knotW, 1);
    const fixed = fa
      ? ` عرض ${chosenCm} سانتی‌متری تو ثابت می‌ماند؛ عرض‌های پهن‌تر فقط انتخاب اختیاری‌اند.`
      : ` Your ${chosenCm} cm width stays fixed; wider widths are optional alternatives.`;
    if (total === null) return fa
      ? `این پیش‌نمایش‌ها با همان تبدیل‌کننده ساخته شده‌اند.${fixed}`
      : `These are the real patterns at each width.${fixed}`;
    const current = widthCheck.options.find((o) => o.strings === strings);
    if (widthCheck.uncertain) return fa
      ? 'تشخیص جزئیات مطمئن نیست؛ به همین دلیل شمارش جزئیات و پیشنهاد عرض نمایش داده نمی‌شود. پیش‌نمایش‌ها را با هم مقایسه کن.'
      : 'Detail detection is uncertain, so no detail count or width recommendation is shown. Compare the previews yourself.';
    if (total === 0) return fa
      ? `این تصویر جزئیات ریز (مثل چشم) ندارد که از دست برود؛ عرض را بر اساس شکل کلی انتخاب کن.${fixed}`
      : `This picture has no small details (such as eyes) to lose. Choose the width by the overall shape.${fixed}`;
    const rec = widthCheck.recommendedStrings;
    const all = widthCheck.allDetailsStrings;
    const recCm = rec ? n(rec * cal.knotW, 1) : '';
    const allCm = all ? n(all * cal.knotW, 1) : '';
    const recOption = widthCheck.options.find((o) => o.strings === rec);
    if (current && current.keepsHoles) {
      const curCm = n(current.strings * cal.knotW, 1);
      const narrower = widthCheck.options.filter((o) => o.strings < current.strings).sort((a, b) => a.strings - b.strings)[0];
      const narrowText = all && all !== current.strings
        ? fa ? ` باریک‌ترین عرضی که همه را نگه می‌دارد ${allCm} سانتی‌متر است.` : ` The narrowest width that keeps all is ${allCm} cm.`
        : '';
      const extra = narrower && narrower.holes < total
        ? fa ? ` در ${n(narrower.strings * cal.knotW, 1)} سانتی‌متر فقط ${n(narrower.holes)} از ${n(total)} باقی می‌ماند.` : ` At ${n(narrower.strings * cal.knotW, 1)} cm only ${n(narrower.holes)} of ${n(total)} remain.`
        : '';
      const practical = rec && rec !== current.strings
        ? fa ? ` برای جزئیات بیشتر ${recCm} سانتی‌متر فقط یک گزینه اختیاری است.` : ` A wider ${recCm} cm is only an optional alternative if you want more detail.`
        : '';
      return fa
        ? `${curCm} سانتی‌متر هر ${n(total)} جزئیات ریز را نگه می‌دارد.${narrowText}${extra}${practical}${fixed}`
        : `Your ${curCm} cm width keeps all ${n(total)} ${total === 1 ? 'detail' : 'details'}.${narrowText}${extra}${practical}${fixed}`;
    }
    if (current) {
      const curCm = n(current.strings * cal.knotW, 1);
      const practical = rec && rec !== current.strings && recOption && rec !== all
        ? fa ? ` اگر جزئیات بیشتری می‌خواهی، ${recCm} سانتی‌متر (${n(recOption.holes)} از ${n(total)}) فقط یک گزینه اختیاری پهن‌تر است.` : ` If you want more detail, ${recCm} cm (${n(recOption.holes)} of ${n(total)}) is an optional wider alternative.`
        : '';
      const allText = all
        ? rec === all
          ? fa ? ` ${allCm} سانتی‌متر همه را نگه می‌دارد.` : ` ${allCm} cm keeps ${total === 1 ? 'it' : 'them'}.`
          : fa ? ` همه جزئیات ${allCm} سانتی‌متر لازم دارند.` : ` All details need ${allCm} cm.`
        : fa ? ' هیچ عرض آزمایش‌شده‌ای همه را نگه نمی‌دارد.' : ' No tested width keeps every detail.';
      return fa
        ? `در ${curCm} سانتی‌متر، ${n(current.holes)} از ${n(total)} جزئیات ریز باقی می‌ماند.${practical}${allText}${fixed}`
        : `At ${curCm} cm the pattern keeps ${n(current.holes)} of ${n(total)} small details.${practical}${allText}${fixed}`;
    }
    return fa ? `پیشنهاد: ${recCm} سانتی‌متر.${fixed}` : `Recommended: ${recCm} cm.${fixed}`;
  }, [widthCheck, strings, lang, n, cal.knotW]);
  const coarseWidthNote = useMemo(() => {
    if (!widthCheck || !result) return '';
    const w = dims.w, h = dims.h;
    if (Math.min(w, h) > 6) return '';
    return lang === 'fa'
      ? ` این عرض فقط شبکه ${n(w)}×${n(h)} گره دارد؛ جزئیات ریز مثل چشم یا خط نازک ممکن است جا نشود و الگو تفسیری ساده از شکل کلی است. اگر لازم بود در ویرایشگر اصلاحش کن.`
      : ` This width has only a ${n(w)}×${n(h)} knot grid; fine features such as eyes or thin lines may not fit, so the pattern is a simplified interpretation of the overall shape. Use the pattern editor to repair it if needed.`;
  }, [widthCheck, result, dims.w, dims.h, lang, n]);
  const widthDetailNote = widthBaseNote + coarseWidthNote;

  const chooseWidthStrings = (s: number, candidateKey?: string) => {
    widthAutoRef.current = false;
    widthPinnedRef.current = true;
    setAutoWidthPending(false);
    setWidthText(null);
    setStrings(s);
    setWidthRequestCm(s * cal.knotW);
    if (candidateKey && candidateKey !== 'edited') setPicked(candidateKey as PickedKey);
  };
  const setPlannedWidthCm = (v: number) => {
    const cm = Math.max(0.5, Math.min(12, v));
    widthAutoRef.current = false;
    widthPinnedRef.current = true;
    setAutoWidthPending(false);
    setWidthText(null);
    setPlannerWidthCm(cm);
    setWidthRequestCm(cm);
    setStrings(stringsForWidth(cm, cal.knotW));
  };
  const handlePlannerStart = (v: 'known' | 'wrist') => {
    if (v === 'known') {
      setManualLength((prev) => prev ?? Math.max(4, Math.round(wovenLength({ ...defaultBracelet(), wristCm: wrist, closure, fitAllowanceCm }) * 2) / 2));
    } else {
      setManualLength(null);
    }
  };
  const sizingPlan = useMemo(() => {
    const requestedWidth = widthRequestCm ?? (src ? strings * cal.knotW : plannerWidthCm);
    return sizeBracelet({
      start: manualLength !== null ? 'known' : 'wrist',
      wristCm: wrist,
      widthCm: requestedWidth,
      wovenLengthCm: manualLength ?? undefined,
      thread,
      closure,
      fitAllowanceCm,
      calibration: settings.calibration,
      orientation,
      layout,
      repeatGap: layout === 'repeat' ? 2 : 0,
      motif: src && result ? result.motif : null,
    });
  }, [manualLength, wrist, widthRequestCm, plannerWidthCm, src, strings, cal.knotW, thread, closure, fitAllowanceCm, settings.calibration, orientation, layout, result]);
  const selectedStyleLabel = picked === 'closest' ? (lang === 'fa' ? 'نزدیک‌ترین به اصل' : 'Closest to original')
    : picked === 'simplified' ? (lang === 'fa' ? 'کمینه‌گرا' : 'Minimalist')
    : picked === 'easyWeave' ? (lang === 'fa' ? 'آسان‌ترین برای بافت' : 'Easiest to weave')
    : (lang === 'fa' ? 'قابل تشخیص‌ترین' : 'Most recognizable');
  const plannerPatternHint = result
    ? `${selectedStyleLabel} · ${n(sizingPlan.baseStrings)} ${lang === 'fa' ? 'نخ پایه' : 'base strings'} (${n(sizingPlan.achievableWidthCm, 1)} cm). ${widthDetailNote}`
    : undefined;
  const featuredWidthOptions = useMemo(() => {
    if (!widthCheck) return [];
    const opts = widthCheck.options;
    const rec = widthCheck.recommendedStrings ? opts.find((o) => o.strings === widthCheck.recommendedStrings) : null;
    const current = opts.find((o) => o.strings === stringsRef.current) ?? null;
    const fallback = opts.slice().sort((a, b) => Math.abs(a.strings * cal.knotW - 3.6) - Math.abs(b.strings * cal.knotW - 3.6))[0];
    const anchor = rec ?? current ?? fallback;
    if (!anchor) return [];
    const narrower = opts.filter((o) => o.strings < anchor.strings).sort((a, b) => b.strings - a.strings)[0];
    const wider = opts.filter((o) => o.strings > anchor.strings).sort((a, b) => a.strings - b.strings)[0];
    const picks = [narrower, anchor, wider].filter(Boolean) as typeof opts;
    // Guarantee three real choices when the suggested width sits at a boundary.
    for (const o of opts.slice().sort((a, b) => Math.abs(a.strings - anchor.strings) - Math.abs(b.strings - anchor.strings))) {
      if (picks.length >= 3) break;
      if (!picks.some((p) => p.strings === o.strings) && o.strings * cal.knotW >= 2.4 - 1e-6 && o.strings * cal.knotW <= 6.0 + 1e-6) picks.push(o);
    }
    return picks.sort((a, b) => a.strings - b.strings).slice(0, 3).map((o) => ({
      ...o,
      isRecommended: !!rec && o.strings === rec.strings,
      widthRole: rec ? (o.strings === rec.strings ? 'recommended' : o.strings < rec.strings ? 'narrower' : 'wider') : (o.strings < anchor.strings ? 'narrower' : o.strings > anchor.strings ? 'wider' : 'suggested'),
    }));
  }, [widthCheck, cal.knotW, strings]);
  const customWidthActive = !!widthCheck && !featuredWidthOptions.some((o) => o.strings === strings);

  const runSuggest = () => {
    if (!src) return;
    const cands = [8, 10, 12, 14, 16, 18, 20, 24];
    const out: { h: number; err: number }[] = [];
    for (const s of cands) {
      const A = rotatedRatio(src, p.frame.rotate);
      const w = orientation === 'horizontal' ? Math.max(4, Math.min(160, Math.round((A * s) / cellAspect))) : s;
      const h = orientation === 'horizontal' ? s : Math.max(4, Math.min(160, Math.round((s / A) * cellAspect)));
      out.push({ h: s, err: ip.reconstructionError(src, { ...p, w, h, cellAspect }) });
    }
    setSuggest(out);
  };
  const bestSuggest = useMemo(() => {
    if (!suggest) return null;
    const min = Math.min(...suggest.map((s) => s.err));
    const max = Math.max(...suggest.map((s) => s.err));
    // smallest width within 25% of the achievable quality range from the best
    const ok = suggest.filter((s) => s.err <= min + (max - min) * 0.25);
    return ok.length ? ok[0].h : null;
  }, [suggest]);

  const generate = async (toWeave = true) => {
    if (!result || busy || creating) return;
    setCreating(true);
    try {
    const name = imgName || t('untitled');
    const savedStrategy: 'recommended' | PatternStrategy = picked === 'closest' ? 'closest' : picked === 'simplified' ? 'simplified' : picked === 'easyWeave' ? 'easy' : strategy;
    const proj = newProject(name, result.motif, {
      imageId,
      status: toWeave ? 'weaving' : 'design',
      stage: toWeave ? 'weave' : 'prepare',
      ...(editedMaster ? { manualEdited: true } : {}),
      sourceConversion: {
        orientation, strategy: savedStrategy, selectedCandidate: picked, protectedPoints,
        editedMaster: editedMaster ?? null, params: p,
        source: { width: src?.width ?? 0, height: src?.height ?? 0 }, savedAt: Date.now(),
      },
    }, bracelet);
    const savedP = await saveProject(proj);
    // Keep a copy of the actual conversion source canvas alongside the
    // project so width changes regenerate from the original prepared image
    // (including any reversible crop/subject edits) rather than from a
    // previously resampled pattern. The imported image library entry stays untouched.
    if (src) {
      try { const blob = await canvasToBlob(src); await db.setKV('project-source:' + savedP.id, blob); } catch { /* fallback to imageId */ }
    }
    if (estimate) {
      const materialKey = 'prepare:' + savedP.id + ':' + JSON.stringify(estimate.threads.map((th) => [estimate.plan.palette[th.color], th.role, th.count, th.lengthCm]));
      try { await db.setKV(materialKey, prepChecks); } catch { /* checklist is optional */ }
    }
    try { await draftStore.clearDraft(); } catch { /* the saved project is what matters */ }
    draft.current = {};
    toast(t('generated'));
    go(toWeave ? `weave/${savedP.id}` : `project/${savedP.id}`);
    } catch {toast(lang==='fa'?'ذخیره پروژه ناموفق بود.':'Could not save your project.');} finally {setCreating(false);}
  };

  const set = (patch: Partial<ip.ConvertParams>) => setP((q) => ({ ...q, ...patch }));
  const setFrame = (patch: Partial<ip.Frame>) => setP((q) => ({ ...q, frame: { ...q.frame, ...patch } }));

  if (restoring) {
    return (
      <div className="page">
        <Header title={t('createTitle')} back="" />
        <div className="splash" role="status" data-testid="draft-restoring"><div className="spinner" /><p className="muted">{lang === 'fa' ? 'بازیابی طرح ذخیره‌شده…' : 'Restoring your saved draft…'}</p></div>
      </div>
    );
  }

  if (!src) {
    return (
      <div className="page create create-start">
        <Header title={lang === 'fa' ? 'ساخت دستبند' : 'Create a bracelet'} back="" />
        <div className="create-start-head">
          <span className="studio-eyebrow">{lang === 'fa' ? '۱ از ۵ · انتخاب طرح' : '01 / 05 · CHOOSE A DESIGN'}</span>
          <h2>{lang === 'fa' ? 'از کجا شروع می‌کنی؟' : 'How would you like to start?'}</h2>
          <p>{lang === 'fa' ? 'یک تصویر اضافه کن تا به الگوی بافت تبدیل شود، یا یکی از طرح‌های آماده را بردار.':'Add a picture to turn into a knot pattern, or pick one of the ready-made designs.'}</p>
        </div>
        <section className="card create-upload-card" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}>
          <div className="create-choice-icon" aria-hidden="true"><Icon name="image" size={30} /></div>
          <h3>{lang === 'fa' ? 'تصویر خودت را اضافه کن' : 'Use your own picture'}</h3>
          <p className="muted">{lang === 'fa' ? 'عکس، نقاشی یا لوگو — PNG، JPG یا WebP. تصویر روی همین دستگاه پردازش می‌شود.':'A photo, drawing or logo — PNG, JPG or WebP. Your picture is processed on this device.'}</p>
          <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => onFile(e.target.files?.[0])} data-testid="file-input" />
          <Btn kind="primary" icon="upload" block onClick={() => fileRef.current?.click()}>{t('chooseImage')}</Btn>
        </section>
        <section className="card create-pattern-card">
          <div className="create-choice-icon warm" aria-hidden="true"><Icon name="library" size={30} /></div>
          <div className="grow">
            <h3>{lang === 'fa' ? 'یا یک طرح آماده را انتخاب کن' : 'Or start from a ready-made pattern'}</h3>
            <p className="muted">{lang === 'fa' ? 'قلب‌ها، ستاره‌ها، نوشته‌ها و تمرین‌های کوچک — همه قابل ویرایش.':'Hearts, stars, lettering and small practice patterns — all editable.'}</p>
          </div>
          <Btn icon="library" onClick={() => go('library')} data-testid="fromLibrary">{lang === 'fa' ? 'دیدن طرح‌ها' : 'Browse patterns'}</Btn>
        </section>
        <SizePlanner
          plan={sizingPlan}
          lang={lang}
          n={n}
          start={manualLength !== null ? 'known' : 'wrist'}
          onStart={handlePlannerStart}
          wrist={wrist}
          onWrist={setWrist}
          widthValueCm={plannerWidthCm}
          onWidth={setPlannedWidthCm}
          desiredLengthCm={manualLength}
          onDesiredLength={(v) => setManualLength(v)}
          closure={closure}
          onClosure={setClosure}
          fitAllowanceCm={fitAllowanceCm}
          onFitAllowance={setFitAllowanceCm}
          thread={thread}
          onThread={setThread}
          onCalibrate={() => setCalOpen(true)}
          showPrimaryInputs
          hasImage={false}
        />
        {saved.length > 0 && (
          <section className="create-recent">
            <h3 className="section-title">{lang === 'fa' ? 'تصاویر اخیر' : 'Recent pictures'}</h3>
            <div className="thumbs">
              {saved.slice(0, 8).map((s) => (
                <div key={s.id} className="thumb-item">
                  <button className="thumb" onClick={() => openSaved(s)} aria-label={s.name}><img src={s.thumb} alt={s.name} /></button>
                  <button className="thumb-x" aria-label={t('delete')} onClick={async () => { await db.deleteImage(s.id); setSaved((l) => l.filter((x) => x.id !== s.id)); }}><Icon name="close" size={14} /></button>
                </div>
              ))}
            </div>
          </section>
        )}
        <button className="link create-blank-link" onClick={async () => {
          const { blank } = await import('../core/gridops');
          const pr = await saveProject(newProject(t('untitled'), blank(28, 12, ['#f3ead8', '#c4452f'])));
          go(`edit/${pr.id}`);
        }}>{lang === 'fa' ? 'ترجیح می‌دهم از یک شبکه خالی شروع کنم' : 'Prefer to draw from scratch on a blank grid?'}</button>
        <CalibrationSheet open={calOpen} onClose={() => setCalOpen(false)} thread={thread} widthCm={plannerWidthCm} />
      </div>
    );
  }

  const m = result?.motif;
  return (
    <div className="page create">
      <Header
        title={t('createTitle')}
        back={() => { if(stage>0){changeStage((stage-1) as 0|1|2|3|4);return;} if(editedMaster&&!window.confirm(lang==='fa'?'طرح دستی فعلی کنار گذاشته شود؟':'Discard the edited pattern?'))return;void draftStore.clearDraft();draft.current={};setEditedMaster(null);setSrc(null); setSourceOriginal(null); setSubjectMask(null); setEditSubject(false); setChoices(null); }}
        right={<IconBtn icon="image" label={t('changeImage')} onClick={() => fileRef.current?.click()} />}
      />
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => onFile(e.target.files?.[0])} data-testid="file-input" />

      <nav className="journey-nav" aria-label={lang==='fa'?'مراحل ساخت':'Creation steps'}>{(lang==='fa'?['طرح','اندازه','بررسی','نخ‌ها','بافت']:['Design','Size','Review','Materials','Weave']).map((v,i)=><button type="button" key={i} data-testid={'stage-'+i} aria-current={stage===i?'step':undefined} disabled={i>stage&&(!result||busy)} onClick={()=>changeStage(i as 0|1|2|3|4)}><i>{i<stage?'✓':n(i+1)}</i><b>{v}</b></button>)}</nav>
      {result&&<span hidden data-testid="current-pattern-signature" data-signature={motifHash(result.motif)} />}
      {draftSaveError&&<p className="studio-tip warn draft-save-error" role="alert" data-testid="draft-save-error">{lang==='fa'?'پیش‌نویس روی این دستگاه ذخیره نشد. فضای مرورگر یا حالت خصوصی را بررسی کن؛ تا ساخت پروژه، این زبانه را باز نگه دار.':'Your draft could not be saved on this device. Check browser storage or private mode; keep this tab open until you create the project.'}</p>}
      <section className="card mono-result journey-panel" data-processing={processingMode??undefined} aria-busy={busy}>
      {stage===0&&<>
        <div className="journey-heading"><span className="studio-eyebrow">{lang==='fa'?'۱ از ۵ · طرح':'01 / 05 · DESIGN'}</span><h2>{lang==='fa'?'طرح را انتخاب کن':'Choose a design'}</h2><p>{lang==='fa'?'یک تصویر اضافه کن یا از طرح آماده شروع کن. تبدیل خودکار تنظیمات ساده را پیشنهاد می‌دهد.':'Add a picture or pick a ready pattern. Automatic conversion picks sensible settings for you.'}</p></div>
        <div className="journey-compare"><figure><figcaption>{lang==='fa'?'عکس اصلی':'Your picture'}</figcaption><div className={'journey-image'+(profile?.transparent?' checker':'')}><CanvasView canvas={sourceOriginal??src} alt={t('original')}/></div></figure><figure><figcaption>{lang==='fa'?'الگوی قابل بافت':'Knot pattern'}</figcaption><div className="journey-image pixel" dir="ltr">{busy?<div className="spinner" role="status"/>:<CanvasView canvas={pixelCanvas} alt={t('pixelPattern')}/>}</div></figure></div>
        <div className="design-quick-row">
          <Btn small kind="soft" icon="image" onClick={() => fileRef.current?.click()}>{lang==='fa'?'تغییر تصویر':'Change picture'}</Btn>
          <Btn small kind="ghost" icon="library" onClick={() => go('library')}>{lang==='fa'?'طرح‌های آماده':'Ready patterns'}</Btn>
          {result&&!busy&&<Btn small kind="ghost" icon="pencil" data-testid="edit-draft-pattern" onClick={()=>setEditingPattern(true)}>{lang==='fa'?'اصلاح خانه‌ها':'Fix individual knots'}</Btn>}
        </div>
        {conversionError&&<p role="alert">{lang==='fa'?'تبدیل تصویر ناموفق بود. تصویر یا تنظیمات را عوض کن.':'Conversion failed. Try another image or adjust settings.'}</p>}
        {editedMaster?<div className="studio-tip" data-testid="manual-pattern-active"><b>{lang==='fa'?'طرح دستی تو فعال است':'Your edited pattern is active'}</b><p>{lang==='fa'?'تبدیل خودکار دیگر اصلاحاتت را بازنویسی نمی‌کند.':'Automatic conversion will not overwrite your edits.'}</p><Btn small kind="ghost" data-testid="reset-edited-pattern" onClick={()=>{if(window.confirm(lang==='fa'?'اصلاحات دستی حذف و تصویر دوباره تبدیل شود؟':'Discard edits and regenerate from the photo?')){setEditedMaster(null);setBusy(true);setChoices(null);}}}>{lang==='fa'?'بازگشت به تبدیل خودکار':'Regenerate from photo'}</Btn></div>:<details className="design-adjust" data-testid="design-adjust">
          <summary>{lang==='fa'?'تنظیم تصویر و سبک':'Adjust image & style'}</summary>
          <p className="muted small">{lang==='fa'?'زمینه، پاک‌سازی، تعداد رنگ و سبک الگو. بیشتر وقت‌ها لازم نیست این‌ها را تغییر دهی.':'Background, cleanup, colour count and pattern style. Most of the time you can leave these as they are.'}</p>
        <section className="studio-background" data-testid="background-controls"><h3>{lang==='fa'?'رنگ زمینه دستبند':'Bracelet background'}</h3>
            <Seg value={p.explicitBackground?'replace':'keep'} onChange={(v:'keep'|'replace')=>{setBaseThread(null);set({explicitBackground:v==='replace',bgMode:'none',threshold:null});}} options={[{v:'keep',l:lang==='fa'?'حفظ عکس':'Keep photo'},{v:'replace',l:lang==='fa'?'رنگ دلخواه':'Choose thread color'}]}/>
            <div className="studio-bg-swatches">{['#111111','#ffffff','#f3ead8','#1f3f7a','#2e604c','#a32f48'].map(h=><button type="button" key={h} title={h} aria-label={h} aria-pressed={p.explicitBackground===true&&p.bgColor===h} data-testid={'background-'+h.slice(1)} style={{background:h}} onClick={()=>{setBaseThread(null);set({bgColor:h,explicitBackground:true,bgMode:'none',threshold:null,colors:!p.explicitBackground&&profile?.twoTone&&!profile.transparent?Math.max(3,p.colors):p.colors});}}/>)}<label className="studio-custom-color">{lang==='fa'?'دلخواه':'Custom'}<input type="color" aria-label={lang==='fa'?'رنگ دلخواه زمینه':'Custom background'} value={p.bgColor} onChange={e=>{setBaseThread(null);set({bgColor:e.target.value,explicitBackground:true,bgMode:'none',threshold:null});}}/></label></div>
            <p className="muted small">{lang==='fa'?'فقط زمینه متصل به حاشیه و قسمت‌های شفاف جایگزین می‌شوند؛ برای عکس پیچیده از قلم اصلاح سوژه کمک بگیر.':'Only the connected outside background and transparent areas are replaced. For complex photos, use the subject brush.'}</p>
            {choices?.backgroundWarning&&<p role="status" className="studio-tip">{lang==='fa'?'زمینه یکدست تشخیص داده نشد؛ تصویر پاک نشده است. می‌توانی سوژه را دستی اصلاح کنی.':'No reliable uniform background was found. The photo has not been erased; clean up the subject manually.'}</p>}
          </section>

        <div className="journey-group"><h3>{lang==='fa'?'اگر طرح واضح نیست':'Make the pattern clearer'}</h3>
        <div className="journey-tools">        {focusPreview&&<Btn block data-testid="focus-subject" onClick={()=>{setSrc(focusPreview);setFrame(ip.defaultFrame());setFocusApplied(true);}}>{lang==='fa'?'تمرکز روی سوژه و حذف حاشیه':'Focus on subject'}</Btn>}
        {focusApplied&&<p className="muted small">{lang==='fa'?'حاشیه تصویر کمتر شده است؛ عکس اصلی محفوظ است.':'Margins trimmed; original image is preserved.'}</p>}
        <Btn block data-testid="edit-subject" onClick={()=>setEditSubject(v=>!v)}>{lang==='fa'?'حذف پس‌زمینه یا اصلاح سوژه':'Clean up the subject'}</Btn>
        {sourceOriginal&&src!==sourceOriginal&&<Btn small kind="ghost" onClick={()=>{setSrc(sourceOriginal);setSubjectMask(null);setFocusApplied(false);setFrame(ip.defaultFrame());}}>{lang==='fa'?'بازگشت به تصویر اصلی':'Restore original image'}</Btn>}
        <Btn block data-testid="adjust-pattern" onClick={()=>setShowAdjust(v=>!v)} aria-expanded={showAdjust}>{lang==='fa'?'تنظیمات تخصصی تصویر':'Advanced image controls'}</Btn>
</div>
        <Stepper label={lang==='fa'?'تعداد رنگ نخ':'Thread colours'} value={p.colors} min={2} max={8} onChange={v=>set({colors:v,threshold:null})}/>
        {result&&<div className="studio-palette">{m?.palette.map((hex,i)=><span key={i} title={hex} style={{background:hex}}/>)}</div>}
        {result&&<><button className="link" data-testid="compare-options" onClick={()=>setShowAll(v=>!v)} aria-expanded={showAll}>{lang==='fa'?'دیدن طرح‌های دیگر':'See other pattern versions'}</button><div hidden={!showAll} className="journey-alternatives">          <div className="studio-subheading"><h3>{lang==='fa'?'یک سبک انتخاب کن':'Choose your pattern'}</h3><span>{lang==='fa'?'هر طرح واقعاً قابل تولید است':'Each is a real generated grid'}</span></div>
          <div className="mono-candidates" role="group" aria-label={lang==='fa'?'انتخاب الگو':'Choose a pattern'}>
            {(() => {
              const seen = new Set<string>();
              return (['recommended','topology','easy','detail','protected','baseline','manual'] as const)
                .filter(k => choices?.[k] && ((p.explicitBackground ? k !== 'baseline' && k !== 'manual' : true) && (showAdjust || !['baseline','manual'].includes(k))))
                .map(k => {
                  const c = choices![k]!;
                  const sig = c.motif.cells.join(',');
                  if (seen.has(sig)) return null;
                  seen.add(sig);
                  const labels = { recommended: lang==='fa'?'پیشنهادی':'Recommended', topology: lang==='fa'?'حفظ جزئیات ریز':'Preserve details', easy: lang==='fa'?'بافت آسان‌تر':'Easier', detail: lang==='fa'?'شباهت بیشتر':'More faithful', baseline: lang==='fa'?'موتور اولیه':'Original engine', manual: lang==='fa'?'تنظیمات دستی':'Manual settings', protected: lang==='fa'?'حفظ جزئیات ریز':'Preserve tiny details' };
                  return <button key={k} type="button" className={'mono-option '+(picked===k?'on':'')} aria-pressed={picked===k} onClick={()=>setPicked(k)} data-testid={'candidate-'+k}>
                    <MiniPattern motif={c.motif} aspect={cellAspect}/>
                    <b>{labels[k]}</b><small>{n(c.motif.palette.length)} {lang==='fa'?'رنگ':'colors'} · {n(analyzeDetail(c.motif,orientation).changesPerRow,1)} {lang==='fa'?'تغییر رنگ در رج':'changes / row'}</small>
                    {k==='topology'&&<small>{lang==='fa'?'چشم‌ها، حفره‌ها و خطوط نازک را نگه می‌دارد.':'Locks eyes, holes and thin outlines.'}</small>}
                    {k==='recommended'&&c.id.startsWith('topo-')&&<small>{lang==='fa'?'حالت پیشنهادی از موتور حفظ شکل استفاده می‌کند.':'Recommended uses the detail-safe engine.'}</small>}
                  </button>;
                });
            })()}
          </div>
</div></>}
        <p className="muted small">{lang==='fa'?'در مرحله بعد با تغییر عرض، جزئیات طرح را دوباره ببین.':'Compare the pattern at different widths in the next step.'}</p></div></details>}
      </>}
      {stage===1&&<>
        <div className="journey-heading"><span className="studio-eyebrow">{lang==='fa'?'۲ از ۵ · اندازه':'02 / 05 · SIZE'}</span><h2>{lang==='fa'?'اندازه را انتخاب کن':'Choose the size'}</h2><p>{lang==='fa'?'دور مچ را وارد کن؛ طول و عرض مناسب خودکار پیشنهاد می‌شود.':'Enter the wrist size. We suggest the woven length and a width that suits your picture.'}</p></div>
        {estimate&&<div className="size-summary-bar guided-size-summary" data-testid="size-summary">
          <b dir="ltr">{n(estimate.widthCm,1)} cm {lang==='fa'?'عرض':'wide'} × {n(estimate.lengthCm,1)} cm {lang==='fa'?'طول بافت':'woven length'}</b>
          <span>{n(estimate.baseStrings)} {lang==='fa'?'نخ پایه':'base threads'} · {n(estimate.leadingStrings)} {lang==='fa'?'رنگ گره‌زن':'working colours'} · {fmtMinutes(estimate.minutesLow,lang)}–{fmtMinutes(estimate.minutesHigh,lang)}</span>
        </div>}
        <div className="size-order">
        <section className="size-step size-step-wrist" data-testid="size-step-a">
          <div className="size-step-head"><span className="size-step-num">2</span><h3>{lang==='fa'?'دور مچ':'Wrist circumference'}</h3></div>
          <div className="size-wrist-row"><label>{lang==='fa'?'دور مچ (سانتی‌متر)':'Wrist circumference (cm)'}<input type="number" inputMode="decimal" min={10} max={26} step={.5} value={wrist} data-testid="size-wrist-number" onChange={e=>{const v=Number(e.target.value);if(v>=10&&v<=26)setWrist(v);}}/></label><b>{n(wrist,1)} cm</b></div>
          <input type="range" className="size-wrist-range" aria-label={lang==='fa'?'دور مچ':'Wrist circumference'} min={10} max={26} step={.5} value={wrist} data-testid="size-wrist" onChange={e=>setWrist(Number(e.target.value))}/>
          <p className="muted small">{lang==='fa'?'دور مچ را دور استخوان مچ اندازه بگیر؛ این عدد با طول بافته‌شده فرق دارد.':'Measure around the wrist bone. This is not the woven length.'}</p>
          <FitDiagram wrist={wrist} woven={estimate?.lengthCm??0} gap={estimate?.spec?.closureGapCm??0} fa={lang==='fa'}/>
        </section>
        <section className="size-step" data-testid="size-step-b">
          <div className="size-step-head"><span className="size-step-num">1</span><h3>{lang==='fa'?'عرض را انتخاب کن':'Choose a width'}</h3></div>
          <section className="width-check size-widths-featured" data-testid="width-detail-check" aria-live="polite">
            {busy||widthCheckBusy?<div className="width-check-loading"><div className="spinner" role="status"/><p>{lang==='fa'?'در حال ساخت پیش‌نمایش‌ها…':'Preparing width previews…'}</p></div>:widthCheck?<>
              <div className="size-width-choices" role="group" aria-label={lang==='fa'?'عرض‌های پیشنهادی':'Suggested widths'}>
                {featuredWidthOptions.map((o)=>{
                  const roleLabel = o.widthRole==='recommended' ? (lang==='fa'?'پیشنهادی':'Recommended') : o.widthRole==='narrower' ? (lang==='fa'?'باریک‌تر':'Narrower') : o.widthRole==='wider' ? (lang==='fa'?'پهن‌تر':'Wider') : (lang==='fa'?'پیشنهادی':'Suggested');
                  return <button type="button" key={o.strings} className={'size-width-option '+(strings===o.strings?'on':'')} data-testid={'size-width-'+o.strings} data-width-role={o.widthRole} data-signature={motifHash(o.motif)} aria-pressed={strings===o.strings} onClick={()=>chooseWidthStrings(o.strings,o.candidateKey)}>
                    <span className="size-width-art" dir="ltr"><MiniPattern motif={o.motif} aspect={cellAspect}/></span>
                    <b dir="ltr">{n(o.strings*cal.knotW,1)} cm</b>
                    <small>{n(o.strings)} {lang==='fa'?'نخ پایه':'base strings'}</small>
                    <em className={o.isRecommended?'rec':'role'}>{roleLabel}</em>
                    {widthCheck.sourceHoles!==null&&widthCheck.sourceHoles>0&&!widthCheck.uncertain&&<span className="size-width-details" data-testid={'width-holes-'+o.strings}>{n(Math.min(o.holes,widthCheck.sourceHoles??o.holes))} / {n(widthCheck.sourceHoles)} {lang==='fa'?'جزئیات':'details'}</span>}
                  </button>;
                })}
              </div>
              <div className="size-width-custom-row">
                <button type="button" className={'size-width-custom-card '+(customWidthActive?'on':'')} data-testid="size-width-custom" aria-pressed={customWidthActive} onClick={()=>{const el=customRef.current;if(!el)return;el.open=true;el.scrollIntoView({block:'center',behavior:'smooth'});setTimeout(()=>{const inp=el.querySelector('[data-testid=width-cm]') as HTMLInputElement|null;inp?.focus();inp?.select?.();},80);}}>
                  <span className="size-width-custom-icon" aria-hidden="true"><Icon name="ruler" size={19}/></span>
                  <span className="size-width-custom-copy"><b>{lang==='fa'?'عرض دلخواه':'Custom width'}</b><small>{lang==='fa'?`فعلی: ${n(strings*cal.knotW,1)} cm · ${n(strings)} نخ پایه`:`Current: ${n(strings*cal.knotW,1)} cm · ${n(strings)} base strings`}</small></span>
                  <span className="size-width-custom-cta">{customWidthActive ? (lang==='fa'?'فعال':'Active') : (lang==='fa'?'تنظیم':'Set')}</span>
                </button>
              </div>
              <p className="width-choice-hint">{lang==='fa'?'هر پیش‌نمایش همان طرح واقعی در آن عرض است. عرض را مستقیم انتخاب کن؛ پیشنهادی را خودکار انتخاب کرده‌ایم.':'Each preview is the real pattern at that width. Pick a width directly; the recommended one is pre-selected for you.'}</p>
            </>:<div className="journey-image pixel" dir="ltr">{busy?<div className="spinner" role="status"/>:<CanvasView canvas={pixelCanvas} alt={t('pixelPattern')}/>}</div>}
          </section>
          {estimate?.spec && estimate.spec.closureGapCm<0&&<p className="studio-tip">{lang==='fa'?'بافت از دور مچ بلندتر است؛ انتهای اضافه روی هم می‌افتد.':'The woven part is longer than the wrist; the end overlaps.'}</p>}
          {estimate?.extended&&<p className="studio-tip">{lang==='fa'?'نقش از طول هدف بلندتر است؛ طول واقعی بیشتر می‌شود.':'The motif is longer than the target; the actual length grows.'}</p>}
          <details className="size-custom" data-testid="size-custom" ref={customRef}>
            <summary>{lang==='fa'?'عرض دلخواه، مقایسه کامل و اندازه‌های فنی':'Custom width, full comparison & technical fit'}</summary>
            <div className="width-sync">
              <label>{lang==='fa'?'عرض (سانتی‌متر)':'Width (cm)'}<div className="width-number"><button type="button" aria-label={lang==='fa'?'عرض کمتر':'Decrease width'} disabled={strings<=4} onClick={()=>chooseWidthStrings(Math.max(4,strings-1))}>−</button><input id="bracelet-width-cm" data-testid="width-cm" type="number" inputMode="decimal" min={4*cal.knotW} max={40*cal.knotW} step="any" value={widthText??Number((strings*cal.knotW).toFixed(2))} onChange={e=>setWidthText(e.target.value)} onBlur={()=>{const v=Number(widthText);if(widthText!==null&&widthText.trim()&&Number.isFinite(v)&&v>0){widthAutoRef.current=false;widthPinnedRef.current=true;setAutoWidthPending(false);setWidthRequestCm(v);setPlannerWidthCm(v);setStrings(stringsForWidth(v,cal.knotW));}setWidthText(null);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/><button type="button" aria-label={lang==='fa'?'عرض بیشتر':'Increase width'} disabled={strings>=40} onClick={()=>chooseWidthStrings(Math.min(40,strings+1))}>+</button></div></label>
              <label>{lang==='fa'?'تعداد نخ پایه':'Base strings'}<input data-testid="width-strings" type="number" inputMode="numeric" min={4} max={40} value={strings} onChange={e=>{const v=Math.max(4,Math.min(40,Math.round(Number(e.target.value)||4)));chooseWidthStrings(v);}}/></label>
            </div>
            <div className="journey-widths">{[{n:8,l:lang==='fa'?'باریک':'Slim'},{n:12,l:lang==='fa'?'متوسط':'Medium'},{n:16,l:lang==='fa'?'پهن':'Wide'},{n:24,l:lang==='fa'?'خیلی پهن':'Cuff width'}].map(v=><button type="button" key={v.n} aria-pressed={strings===v.n} data-testid={'width-'+v.n} onClick={()=>chooseWidthStrings(v.n)}><b>{n(v.n*cal.knotW,1)} {t('cm')}</b><span>{v.l}</span><small>{n(v.n)} {t('baseStrings')}</small><i style={{width:v.n/24*100+'%'}}/></button>)}</div>
            <input type="range" aria-label={lang==='fa'?'عرض دستبند':'Bracelet width'} data-testid="width-slider" min={4} max={40} value={strings} onChange={e=>chooseWidthStrings(Number(e.target.value))}/>
            <div className="journey-width-current"><b>{lang==='fa'?'عرض انتخاب‌شده':'Selected width'}: {n(strings*cal.knotW,1)} {t('cm')}</b><span>{n(strings)} {t('baseStrings')}</span></div>
            {estimate?.spec&&<div className="spec-strip" data-testid="size-spec"><span>{lang==='fa'?'درخواستی':'Requested'}: <b>{n(estimate.spec.requestedWidthCm,1)} cm</b> → {lang==='fa'?'قابل ساخت':'achievable'} <b>{n(estimate.spec.achievableWidthCm,1)} cm</b></span></div>}
            <p className="width-check-note" data-testid="width-detail-note">{widthDetailNote}</p>
            {widthCheck&&<div className="width-options" role="group" aria-label={lang==='fa'?'مقایسه عرض‌ها':'Compare widths'}>
              {widthCheck.options.map(o=><button type="button" key={o.strings} className="width-option" data-testid={'width-check-'+o.strings} data-signature={motifHash(o.motif)} aria-pressed={strings===o.strings} onClick={()=>chooseWidthStrings(o.strings,o.candidateKey)}>
                <span className="width-option-art" dir="ltr"><MiniPattern motif={o.motif} aspect={cellAspect}/></span>
                <b>{n(o.strings*cal.knotW,1)} cm</b>
                <span>{n(o.strings)} {lang==='fa'?'نخ':'str.'}</span>
                {o.recommended&&<em>{lang==='fa'?'پیشنهادی':'Recommended'}</em>}
                {widthCheck.sourceHoles!==null&&widthCheck.sourceHoles>0&&!widthCheck.uncertain&&<small>{n(Math.min(o.holes,widthCheck.sourceHoles??o.holes))}/{n(widthCheck.sourceHoles)}</small>}
              </button>)}
            </div>}
            {editedMaster&&<p className="studio-tip">{lang==='fa'?'با تغییر عرض، نسخه اصلاح‌شده از روی شبکه اصلی دستی تغییر اندازه می‌دهد؛ جزئیات ریز تا حد امکان حفظ می‌شوند.':'Changing width resamples your original edited grid; small source details are preserved where the new width allows.'}</p>}
          </details>
        </section>
        </div>
        <SizePlanner
          plan={sizingPlan}
          lang={lang}
          n={n}
          start={manualLength !== null ? 'known' : 'wrist'}
          onStart={handlePlannerStart}
          wrist={wrist}
          onWrist={setWrist}
          widthValueCm={widthRequestCm ?? (src ? strings * cal.knotW : plannerWidthCm)}
          onWidth={setPlannedWidthCm}
          desiredLengthCm={manualLength}
          onDesiredLength={(v) => setManualLength(v)}
          closure={closure}
          onClosure={setClosure}
          fitAllowanceCm={fitAllowanceCm}
          onFitAllowance={setFitAllowanceCm}
          thread={thread}
          onThread={setThread}
          onCalibrate={() => setCalOpen(true)}
          hasImage
          patternHint={plannerPatternHint}
        />
        {result&&!busy&&<div className="size-pattern-edit"><Btn small kind="ghost" block data-testid="size-edit-pattern" onClick={()=>setEditingPattern(true)}>{lang==='fa'?'اصلاح دستی خانه‌های الگو':'Fine-tune individual knots (optional)'}</Btn></div>}
        <details className="size-advanced" data-testid="size-advanced"><summary>{lang==='fa'?'طول و تنظیمات پیشرفته':'Length & advanced fit'}</summary>
          <div className="size-length-mode"><Seg value={manualLength===null?'wrist':'custom'} onChange={(v:'wrist'|'custom')=>setManualLength(v==='wrist'?null:Math.min(40,estimate?.lengthCm??15))} options={[{v:'wrist',l:lang==='fa'?'اندازه مچ':'Automatic fit'},{v:'custom',l:lang==='fa'?'طول دلخواه':'Custom length'}]}/></div>
          {manualLength!==null&&<Stepper label={lang==='fa'?'طول بافته‌شده':'Woven length'} value={manualLength} min={3} max={40} step={.5} unit={t('cm')} onChange={setManualLength}/>}
          <div className="length-explainer"><p>{manualLength===null?(lang==='fa'?`طول خودکار = دور مچ + ${n(fitAllowanceCm,1)} سانتی‌متر لقی − فاصله بستن.`:`Auto length = wrist + ${n(fitAllowanceCm,1)} cm allowance − closure gap.`):(lang==='fa'?'در طول دلخواه، دور مچ فقط تناسب را بررسی می‌کند.':'In custom length mode, wrist size checks fit only.')}</p><div><span>{lang==='fa'?'طول هدف':'Target length'}</span><b data-testid="target-length" data-cm={wovenLength(bracelet)}>{n(wovenLength(bracelet),1)} cm</b></div>{estimate&&<><div><span>{lang==='fa'?'حداقل طول برای نقش':'Minimum motif length'}</span><b data-testid="minimum-length" data-cm={estimate.motifLength}>{n(estimate.motifLength,1)} cm</b></div><div><span>{lang==='fa'?'طول واقعی بافت':'Actual woven length'}</span><b data-testid="actual-length" data-cm={estimate.lengthCm}>{n(estimate.lengthCm,1)} cm</b></div></>}</div>
          <Seg value={orientation} onChange={setOrientation} options={[{v:'horizontal',l:lang==='fa'?'نقش در امتداد دستبند':'Along bracelet'},{v:'vertical',l:lang==='fa'?'نقش عمودی':'Upright motif'}]} label={t('orientation')}/><Seg value={layout} onChange={setLayout} options={[{v:'single',l:lang==='fa'?'یک نقش':'Single motif'},{v:'repeat',l:lang==='fa'?'تکرار نقش':'Repeated motif'}]}/>
        </details>
      </>}
      {stage===2&&<>
        <div className="journey-heading"><span className="studio-eyebrow">{lang==='fa'?'۳ از ۵ · بررسی و شخصی‌سازی':'03 / 05 · REVIEW & CUSTOMIZE'}</span><h2>{lang==='fa'?'دستبند تو این شکلی می‌شود':'Review your bracelet'}</h2><p>{lang==='fa'?'نمای بافت را ببین، روی مچ امتحان کن و اگر لازم بود الگو را ساده‌تر یا دستی اصلاح کن.':'See the woven preview, try it on the wrist, and simplify or fine-tune the pattern only if you need to.'}</p></div>
                {busy && <div className="studio-working" role="status"><div className="studio-weaving">{Array.from({length:12},(_,i)=><i key={i} style={{animationDelay:i*65+'ms'}}/>)}</div><b>{lang==='fa'?'در حال طراحی گره‌ها…':'Finding a pattern worth weaving…'}</b><small>{lang==='fa'?'پردازش تصویر روی دستگاه شما انجام می‌شود.':'Your picture stays on this device.'}</small></div>}
        {conversionError && <p role="alert">{lang==='fa'?'تبدیل تصویر ناموفق بود. تصویر یا تنظیمات را تغییر دهید.':'Could not convert this image. Try another image or adjust the settings.'}</p>}

        {result&&<div className="review-body"><div className="review-preview">          <div className="studio-preview-switch" role="group" aria-label={lang==='fa'?'نوع پیش‌نمایش':'Preview type'}>{(['woven','grid','source'] as const).map(v=><button key={v} data-testid={'preview-'+v} aria-pressed={previewMode===v} onClick={()=>setPreviewMode(v)}>{v==='woven'?lang==='fa'?'بافت':'Woven':v==='grid'?lang==='fa'?'الگو':'Grid':lang==='fa'?'عکس':'Photo'}</button>)}</div>
          {previewMode==='woven'&&<p className="studio-preview-note">{lang==='fa'?'فقط نمای رویی بافت؛ نمای پشت شبیه‌سازی معتبری ندارد.':'Front woven view only. A mirrored image is not a physically accurate back view.'}</p>}
          <div className={'studio-preview pix-stage '+previewMode+(previewMode==='source'&&profile?.transparent?' checker':'')} dir="ltr"><CanvasView canvas={previewMode==='woven'?woven:previewMode==='grid'?pixelCanvas:src} alt={previewMode==='woven'?t('wovenPreview'):previewMode==='grid'?t('pixelPattern'):(lang==='fa'?'تصویر آماده‌شده':'Prepared image')}/></div>
          <div className="studio-preview-caption"><span>{previewMode==='woven'?(lang==='fa'?'شبیه‌سازی بافت، نه عکس واقعی':'Woven simulation, not a photograph'):previewMode==='grid'?n(dims.w)+' × '+n(dims.h):imgName}</span><span>{profile?.twoTone?(lang==='fa'?'طرح دورنگ':'Two-tone artwork'):''}</span></div>
          <div className="row-gap"><Btn small data-testid="review-fit" onClick={()=>setFitOpen(true)}>{lang==='fa'?'دیدن روی مچ (اختیاری)':'See it on a wrist (optional)'}</Btn><Btn small data-testid="review-actual-size" onClick={()=>setActualOpen(true)}>{lang==='fa'?'اندازه واقعی':'Actual size'}</Btn></div></div>

        {estimate&&<section className="review-hero" data-testid="review-summary">
          <span className="studio-eyebrow">{lang==='fa'?'دستبند تمام‌شده':'FINISHED BRACELET'}</span>
          <b>{n(estimate.widthCm,1)} × {n(estimate.lengthCm,1)} cm</b>
          <div className="review-essentials">
            <span><small>{lang==='fa'?'نخ پایه':'Base strings'}</small><b>{n(estimate.baseStrings)}</b></span>
            <span><small>{lang==='fa'?'رنگ گره‌زن':'Working colours'}</small><b>{n(estimate.leadingStrings)}</b></span>
            <span><small>{lang==='fa'?'تناسب':'Estimated fit'}</small><b>{n(Math.abs(estimate.spec?.closureGapCm??0),1)} cm {(estimate.spec?.closureGapCm??0)<0?(lang==='fa'?'همپوشانی':'overlap'):(lang==='fa'?'فاصله':'gap')}</b></span>
            <span><small>{lang==='fa'?'سختی':'Difficulty'}</small><b>{t(estimate.difficulty)}</b></span>
          </div>
          <div className="review-colors">{[...new Set(estimate.threads.map((th)=>th.color))].map((c)=><span key={c} className="review-color"><i style={{background:estimate.plan.palette[c]}}/><small>{colorName(estimate.plan.palette[c],lang)}</small></span>)}</div>
          <details className="size-advanced"><summary>{lang==='fa'?'همه اندازه‌ها':'All measurements'}</summary>
            <div className="spec-source">{estimate.spec?.estimated?(lang==='fa'?'تخمینی؛ با نمونه کالیبره نشده است.':'Estimated; not calibrated with a sample.'):(lang==='fa'?'بر اساس نمونه بافته‌شده شما.':'Using your woven-sample calibration.')} <Btn small kind="ghost" onClick={()=>setCalOpen(true)}>{lang==='fa'?'کالیبره با نمونه':'Calibrate with a sample'}</Btn></div>
            <div className="studio-measures spec-measures">{[{l:lang==='fa'?'دور مچ':'Wrist circumference',v:n(estimate.spec!.wristCm,1)+' cm'},{l:lang==='fa'?'لقی انتخابی':'Fit allowance',v:n(estimate.spec!.easeCm,1)+' cm'},{l:lang==='fa'?'دور قابل پوشیدن':'Wearable circumference',v:n(estimate.spec!.wearableCircumferenceCm,1)+' cm'},{l:lang==='fa'?'عرض درخواستی':'Requested width',v:n(estimate.spec!.requestedWidthCm,1)+' cm'},{l:lang==='fa'?'عرض قابل ساخت':'Achievable width',v:n(estimate.spec!.achievableWidthCm,1)+' cm'},{l:t('baseStrings'),v:n(estimate.spec!.baseStrings)},{l:lang==='fa'?'طول درخواستی':'Requested woven length',v:n(estimate.spec!.requestedLengthCm,1)+' cm'},{l:lang==='fa'?'حداقل طول نقش':'Minimum motif length',v:n(estimate.spec!.minimumMotifLengthCm,1)+' cm'},{l:lang==='fa'?'طول واقعی بافت':'Actual woven length',v:n(estimate.spec!.wovenLengthCm,1)+' cm'},{l:lang==='fa'?'عرض نقش':'Motif width',v:n(estimate.spec!.motifWidthCm,1)+' cm'},{l:lang==='fa'?'طول نقش':'Motif length',v:n(estimate.spec!.motifLengthCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه قبل':'Background before',v:n(estimate.spec!.backgroundBeforeCm,1)+' cm'},{l:lang==='fa'?'پس‌زمینه بعد':'Background after',v:n(estimate.spec!.backgroundAfterCm,1)+' cm'},{l:lang==='fa'?'تکرار نقش':'Motif repeats',v:n(estimate.spec!.repeatCount)},{l:lang==='fa'?'فاصله بسته شدن':'Closure gap',v:n(Math.abs(estimate.spec!.closureGapCm),1)+' cm'+(estimate.spec!.closureGapCm<0?' '+(lang==='fa'?'همپوشانی':'overlap'):'')},{l:lang==='fa'?'دنباله بند (تخمینی)':'Loose ties (estimated)',v:n(estimate.spec!.closureTieCm,1)+' cm'},{l:lang==='fa'?'طول کل خوابیده':'Total laid-flat length',v:n(estimate.spec!.totalFlatLengthCm,1)+' cm'},{l:lang==='fa'?'رج و گره':'Rows & knots',v:n(estimate.spec!.rows)+' / '+n(estimate.spec!.knots)},{l:lang==='fa'?'مصرف تخمینی نخ':'Estimated consumption',v:n(estimate.totalThreadM,2)+' m'},{l:lang==='fa'?'برش عملی نخ':'Practical cutting total',v:n(estimate.practicalTotalCm/100,2)+' m'},{l:lang==='fa'?'اضافه اتصال':'Join allowance',v:n(estimate.joinAllowanceCm)+' cm'},{l:t('timeLabel'),v:fmtMinutes(estimate.minutesLow,lang)+'–'+fmtMinutes(estimate.minutesHigh,lang)},{l:t('colorsCount'),v:n(estimate.colors)}].map(v=><span key={v.l}>{v.l}<b>{v.v}</b></span>)}</div>
            <p className="muted small">{lang==='fa'?'«طول کل خوابیده» شامل دنباله بندها است؛ طول برش نخ جداگانه است.':'Total laid-flat length includes the loose ties; thread-cutting length is separate.'}</p>
          </details>
          {estimate.spec&&estimate.spec.closureGapCm<0&&<p className="studio-tip">{lang==='fa'?'بافت از دور مچ بلندتر است؛ انتهای اضافه روی هم می‌افتد.':'The woven part is longer than the wrist; the end overlaps.'}</p>}
          {estimate.extended&&<p className="studio-tip">{lang==='fa'?'طول واقعی از اندازه درخواستی بیشتر است.':'Actual length exceeds the requested length.'}</p>}
          <Btn small kind="ghost" onClick={()=>changeStage(1)}>{lang==='fa'?'تغییر اندازه':'Edit size'}</Btn>
        </section>}
        {editedMaster&&<div className="studio-tip" data-testid="manual-pattern-active"><b>{lang==='fa'?'طرح دستی تو فعال است':'Your edited pattern is active'}</b><p>{lang==='fa'?'تبدیل خودکار دیگر اصلاحاتت را بازنویسی نمی‌کند.':'Automatic conversion will not overwrite your edits.'}</p><Btn small kind="ghost" data-testid="reset-edited-pattern" onClick={()=>{if(window.confirm(lang==='fa'?'اصلاحات دستی حذف و تصویر دوباره تبدیل شود؟':'Discard edits and regenerate from the photo?')){setEditedMaster(null);setBusy(true);setChoices(null);}}}>{lang==='fa'?'بازگشت به تبدیل خودکار':'Regenerate from photo'}</Btn></div>}
        {result&&!busy&&<details className="review-optional guided-optional" data-testid="review-optional" open={reviewOptionalOpen} onToggle={(e)=>setReviewOptionalOpen(e.currentTarget.open)}>
          <summary><span><b>{lang==='fa'?'تنظیم دقیق طرح (اختیاری)':'Fine-tune the pattern (optional)'}</b><small>{lang==='fa'?'سبک الگو، محافظت از جزئیات، اصلاح دستی خانه‌ها و نسخه‌های دیگر. تا خودت انتخاب نکنی چیزی عوض نمی‌شود.':'Pattern style, protected details, manual knot edits and other versions. Nothing changes unless you choose it.'}</small></span><Icon name="down" size={18}/></summary>
          <div className="review-optional-body">
        {!editedMaster&&<section className="strategy-picker" data-testid="strategy-picker" aria-label={lang==='fa'?'روش ساده‌سازی':'Pattern strategy'}>
          <div className="strategy-head"><h3>{lang==='fa'?'سبک الگو در این عرض':'Pattern style at this width'}</h3><small>{lang==='fa'?'هر چهار سبک واقعاً از تصویر در همین عرض ساخته می‌شوند؛ پیش‌فرض قابل تشخیص‌ترین است.':'All four are generated from your picture at this exact width; the default is Most recognizable.'}</small></div>
          <div className="strategy-options" role="group">
            {strategyOptions.map((o) => <button key={o.value} type="button" role="radio" aria-checked={strategy===o.value} aria-pressed={strategy===o.value} className={'strategy-option '+(strategy===o.value?'on':'')} data-testid={'strategy-'+o.value} onClick={()=>selectStrategy(o.value)}>
              <span className="strategy-art" dir="ltr">{o.motif?<MiniPattern motif={o.motif} aspect={cellAspect}/>:<span className="mini-spin" aria-hidden="true"/>}</span>
              <b>{o.title}</b>
              {o.motif&&<em>{n(o.motif.palette.length)} {lang==='fa'?'رنگ':'colors'} · {n(o.changes,1)} {lang==='fa'?'تغییر/رج':'changes/row'}</em>}
            </button>)}
          </div>
          <p className="strategy-active-hint">{strategyOptions.find((o) => o.value === strategy)?.hint ?? ''}</p>
          {protection&&protection.total>0&&<div className={`protection-status ${protection.kept===protection.total?'ok':'warn'}`} role="status" data-testid="protection-status">
            {protection.kept===protection.total
              ? (lang==='fa'?`همه ${n(protection.total)} جزئیات محافظت‌شده در این عرض نمایش داده می‌شوند.`:`All ${n(protection.total)} protected ${protection.total===1?'detail is':'details are'} visible in this width.`)
              : (lang==='fa'?`در این عرض ${n(protection.kept)} از ${n(protection.total)} جزئیات محافظت‌شده جا می‌شود؛ دو جزئیات روی یک گره افتاده‌اند یا حفره بسته نشده است. عرض بیشتری را امتحان کن یا یکی از محافظت‌ها را بردار.`:`At this width only ${n(protection.kept)} of ${n(protection.total)} protected details fit: two details land on the same knot or an opening cannot stay enclosed. Try a wider bracelet or remove one protection.`)}
            {protection.kept<protection.total&&lang!=='fa'&&protection.conflicts.length>0&&<ul>{protection.conflicts.map((c)=><li key={c}>{c}</li>)}</ul>}
          </div>}
          {src&&profile&&<details className="protect-details" data-testid="protect-details" open={protectOpen} onToggle={(e)=>setProtectOpen(e.currentTarget.open)}><summary>{lang==='fa'?'محافظت از جزئیات مهم (اختیاری)':'Protect important details (optional)'}</summary>
            <p className="muted small">{lang==='fa'?'اگر چشم، نشانه یا حفره‌ای برایت مهم است، همان را علامت بزن تا در عرض‌های باریک‌تر یک گره برایش رزرو شود.':'If an eye, symbol or opening matters to you, mark it so a knot is reserved for it at narrower widths.'}</p>
            <FeatureProtection src={src} params={{...p,w:dims.w,h:dims.h}} orientation={orientation} cellAspect={cellAspect} points={protectedPoints} detected={detectedFeatures} onChange={setProtectedPoints} fa={lang==='fa'} />
          </details>}
        </section>}
        {!editedMaster&&<div className="draft-edit-cta review-edit"><Btn block kind="soft" data-testid="edit-draft-pattern" onClick={()=>setEditingPattern(true)}>{lang==='fa'?'اصلاح دستی خانه‌های الگو':'Fine-tune individual knots'}</Btn><small>{lang==='fa'?'اگر چشم یا خطی درست نیفتاد، همان خانه‌ها را اصلاح کن.':'If an eye or line is off, fix just those squares.'}</small></div>}
        <details className="review-advanced" open={reviewAdvancedOpen} onToggle={(e)=>setReviewAdvancedOpen(e.currentTarget.open)}><summary>{lang==='fa'?'گزینه‌های پیشرفته و رنگ نخ پایه':'Advanced pattern options'}</summary>
          <section className="journey-group"><h3>{lang==='fa'?'روش بافت':'Weaving technique'}</h3><b>Alpha · {lang==='fa'?'بافت تصویری':'Image bracelet'}</b><p>{lang==='fa'?'نخ‌های پایه ثابت می‌مانند. هر خانه الگو یک گره کامل با دو نیم‌گره است. مربی رنگ نخ، شماره نخ پایه و حرکت بعدی را نشان می‌دهد.':'Base strings stay in place. Each cell is one full knot with two half-hitches. The coach shows the thread, base string and next action.'}</p><small className="muted">{lang==='fa'?'روش پیش‌فرض: حمل نخ داخل گره و لبه صاف.':'Default: inside carry and straight edges.'}</small><details><summary>{lang==='fa'?'رنگ نخ پایه (اختیاری)':'Base string colour (optional)'}</summary><div className="studio-bg-swatches">{m?.palette.map((hex,i)=><button key={i} type="button" aria-label={'Base '+i} aria-pressed={bracelet.baseColor===i} style={{background:hex}} onClick={()=>setBaseThread(hex)}/>)}</div></details></section>
          {result&&<div className="journey-alternatives"><div className="studio-subheading"><h3>{lang==='fa'?'نسخه‌های دیگر الگو':'Other pattern versions'}</h3><span>{lang==='fa'?'هر کدام یک شبکه واقعی قابل بافت است':'Each is a real weavable grid'}</span></div>
          <div className="mono-candidates" role="group" aria-label={lang==='fa'?'انتخاب الگو':'Choose a pattern'}>
            {(() => {
              const seen = new Set<string>();
              return (['recommended','topology','easy','detail','protected','baseline','manual'] as const)
                .filter(k => choices?.[k])
                .map(k => {
                  const c = choices![k]!;
                  const sig = c.motif.cells.join(',');
                  if (seen.has(sig)) return null;
                  seen.add(sig);
                  return <button key={k} type="button" className={'mono-option '+(picked===k?'on':'')} aria-pressed={picked===k} onClick={()=>setPicked(k)} data-testid={'candidate-'+k}>
                    <MiniPattern motif={c.motif} aspect={cellAspect}/><b>{k}</b>
                  </button>;
                });
            })()}
          </div></div>}
        </details>
          </div>
        </details>}
        </div>}
      </>}
      {stage===3&&estimate&&<>
        <div className="journey-heading"><span className="studio-eyebrow">{lang==='fa'?'۴ از ۵ · آماده‌سازی':'04 / 05 · MATERIALS'}</span><h2>{lang==='fa'?'نخ‌ها را آماده کن':'Prepare your materials'}</h2><p>{lang==='fa'?'نخ‌ها را ببر و کنار کارت تیک بزن.':'Cut your threads and tick each one off as you go.'}</p></div>
        <div className="measure-strip">
          <div className="measure-card measured"><small>{lang==='fa'?'دور مچ':'WRIST'}</small><span>{n(estimate.spec!.wristCm,1)} cm</span><b>{lang==='fa'?'اندازه‌گیری تو':'measured by you'}</b></div>
          <div className="measure-card estimate"><small>{lang==='fa'?'دستبند':'BRACELET'}</small><span>{n(estimate.spec!.achievableWidthCm,1)} × {n(estimate.spec!.wovenLengthCm,1)} cm</span><b>{lang==='fa'?'عرض × طول بافت':'width × woven length'}</b><em>{estimate.spec!.estimated ? (lang==='fa'?'تخمینی — با نمونه دقیق‌ترش کن':'estimated — calibrate with a sample') : (lang==='fa'?'از نمونه بافته‌شده تو':'from your woven sample')}</em></div>
          <div className="measure-card estimate"><small>{lang==='fa'?'بستن':'CLOSURE'}</small><span>{estimate.spec!.closureGapCm>=0 ? (lang==='fa'?`${n(estimate.spec!.closureGapCm,1)} cm فاصله`:`${n(estimate.spec!.closureGapCm,1)} cm gap`) : (lang==='fa'?`${n(Math.abs(estimate.spec!.closureGapCm),1)} cm همپوشانی`:`${n(Math.abs(estimate.spec!.closureGapCm),1)} cm overlap`)}</span><b>{bracelet.closure==='braids'?(lang==='fa'?'بند بافته':'braided ties'):bracelet.closure==='loop'?(lang==='fa'?'حلقه':'loop'):(lang==='fa'?'گره کشویی':'sliding knot')}</b><em>{lang==='fa'?`دنباله ≈${n(estimate.spec!.closureTieCm,1)} cm`:`ties ≈${n(estimate.spec!.closureTieCm,1)} cm`}</em></div>
        </div>
        <section className="size-step size-step-materials" data-testid="size-step-d">
          <div className="size-step-head"><span className="size-step-num">1</span><h3>{lang==='fa'?'نخ‌ها را ببر و تیک بزن':'Cut and tick your threads'}</h3></div>
          <div className="materials-figure"><FlatFigure canvas={flatFigure} width={estimate.widthCm} length={estimate.lengthCm} tie={estimate.spec?.closureTieCm??0} fa={lang==='fa'}/></div>
          <p className="materials-count">{n(estimate.baseStrings)} {lang==='fa'?'نخ پایه':'base threads'} + {n(estimate.leadingStrings)} {lang==='fa'?'نخ گره‌زن':'working threads'} · {n(estimate.colors)} {lang==='fa'?'رنگ':'colours'}</p>
          <div className="size-thread-cards">{estimate.threads.map((th,i)=>{
            const isBase=th.role==='base';
            const checked=prepChecks.includes('t'+i);
            return <label key={i} className={'size-thread-card '+(checked?'done':'')} data-testid={'size-thread-'+i} data-role={th.role} data-count={th.count} data-length={th.lengthCm} data-pieces={th.pieces} data-start={th.practicalStartCm}>
              <input type="checkbox" checked={checked} onChange={()=>togglePrep('t'+i)} data-testid={'material-'+i}/>
              <span className="thread-swatch" style={{background:estimate.plan.palette[th.color]}}/>
              <div className="thread-card-copy">
                <b>{isBase?(lang==='fa'?'نخ پایه':'Base threads'):(lang==='fa'?`نخ گره‌زن ${String.fromCharCode(65+th.color)}`:`Working thread ${String.fromCharCode(65+th.color)}`)}</b>
                <small>{colorName(estimate.plan.palette[th.color],lang)} · {lang==='fa'?'مصرف تخمینی':'estimated need'} <span dir="ltr">{n(th.lengthCm)} cm</span>{isBase?(lang==='fa'?' برای هر نخ':' per string'):''}</small>
                <em className="thread-start">{isBase ? <span dir="ltr">{lang==='fa'?`برش عملی: ${n(th.count)} × ${n(th.practicalStartCm)} cm`:`Practical cut: ${n(th.count)} × ${n(th.practicalStartCm)} cm`}</span> : th.pieces>1 ? <span dir="ltr">{lang==='fa'?`شروع عملی: ${n(th.pieces)} × ${n(th.practicalStartCm)} cm`:`Practical start: ${n(th.pieces)} × ${n(th.practicalStartCm)} cm`}</span> : <span dir="ltr">{lang==='fa'?`یک تکه ${n(th.practicalStartCm)} cm`:`One piece, ${n(th.practicalStartCm)} cm`}</span>}</em>
                {!isBase&&th.pieces>1&&<small className="thread-join-hint">{lang==='fa'?`شامل ${n(th.joinAllowanceCm)} cm اضافه اتصال (۶ cm هم‌پوشانی در هر اتصال). وقتی حدود ۱۵ سانتی‌متر ماند، تکه بعدی را پشت کار وصل کن.`:`Includes ${n(th.joinAllowanceCm)} cm join allowance (6 cm overlap per join). Join the next piece at the back when about 15 cm remains.`}</small>}
              </div>
            </label>;
          })}</div>
          <p className="muted small">{lang==='fa'?`جمع تخمینی مصرف ${n(estimate.totalThreadM,1)} متر (با ۱۵٪ حاشیه اطمینان)؛ برش عملی ${n(estimate.practicalTotalCm/100,1)} متر شامل گرد کردن و ${n(estimate.joinAllowanceCm)} cm اضافه اتصال. «مصرف تخمینی» تخمین نخ مصرفی است؛ «برش عملی» طول تکه‌هایی است که واقعاً می‌بری. این اعداد تا کالیبره با نمونه واقعی تخمینی‌اند.`:`Estimated consumption ${n(estimate.totalThreadM,1)} m (includes 15% safety margin); practical cutting ${n(estimate.practicalTotalCm/100,1)} m includes rounding and ${n(estimate.joinAllowanceCm)} cm join allowance. “Estimated need” is consumption; “practical cut/start” is what you actually cut. These numbers remain estimates until checked with a real sample.`}</p>
          <details className="guided-disclosure thread-help">
            <summary>{lang==='fa'?'نخ گره‌زن خیلی بلند را چطور مدیریت کنم؟':'Working with a long thread'}</summary>
            <p>{lang==='fa'?'نخ‌های بلندتر از ۲ متر را به تکه‌های حدود ۲ متری تقسیم کن. وقتی ۱۵ سانتی‌متر باقی ماند، تکه جدید را با ۶ سانتی‌متر هم‌پوشانی در پشت کار روی نخ قبلی بگذار، یک گره کوچک پشت کار بزن و دنباله‌ها را داخل گره‌های بعدی پنهان کن. دنباله قدیمی را تا وقتی گره بعدی محکم نشده قیچی نکن.':'Split working threads longer than 2 m into pieces of about 2 m. When about 15 cm remains, lay the new piece against the old one at the back with a 6 cm overlap, tie a small knot at the back, and hide the tails inside the next knots. Do not cut the old tail until the next knot has secured it.'}</p>
          </details>
          <div className="material-extra-checks">
            <label><input type="checkbox" checked={prepChecks.includes('tools')} onChange={()=>togglePrep('tools')} data-testid="material-tools"/><Icon name="ruler" size={18}/><span>{lang==='fa'?'قیچی، متر و چسب یا تخته‌شاسی':'Scissors, ruler and tape or clipboard'}</span></label>
            <label><input type="checkbox" checked={prepChecks.includes('setup')} onChange={()=>togglePrep('setup')} data-testid="material-setup"/><Icon name="spool" size={18}/><span>{lang==='fa'?'نخ‌های پایه را به ترتیب ثابت کرده‌ام':'Base strings secured and arranged'}</span></label>
          </div>
          <p className="muted small">{n(prepChecks.filter((k)=>k==='tools'||k==='setup'||k.startsWith('t')).length)} / {n(estimate.threads.length+2)} {lang==='fa'?'آماده':'ready'} · {lang==='fa'?'چک‌لیست اختیاری است و خودکار ذخیره می‌شود.':'The checklist is optional and saves automatically.'}</p>
          <Btn small kind="ghost" data-testid="create-calibrate" onClick={()=>setCalOpen(true)}>{lang==='fa'?'اندازه دقیق‌تر با نمونه واقعی':'Calibrate using a real sample'}</Btn>
        </section>
      </>}
      {stage===4&&estimate&&<>
        <div className="journey-heading"><span className="studio-eyebrow">{lang==='fa'?'۵ از ۵ · شروع بافت':'05 / 05 · START WEAVING'}</span><h2>{lang==='fa'?'آماده اولین گره‌ای':'Ready for your first knot'}</h2><p>{lang==='fa'?'نخ‌ها را ثابت کن؛ بقیه مسیر را مربی قدم‌به‌قدم نشان می‌دهد.':'Set up your threads, then let the coach guide every knot.'}</p></div>
        <section className="setup-card">
          <div className="setup-step"><b>1</b><div><strong>{lang==='fa'?'ثابت کردن':'Anchor'}</strong><span>{lang==='fa'?`${n(estimate.plan.cols)} نخ پایه را کنار هم ثابت کن؛ نخ ۱ سمت چپ است.`:`Tape or pin all ${n(estimate.plan.cols)} base strings; base 1 is on your left.`}</span></div></div>
          <div className="setup-step"><b>2</b><div><strong>{lang==='fa'?'نگه داشتن':'Hold'}</strong><span data-testid="setup-hold">{firstKnotInfo?.holdText ?? (lang==='fa'?'نخ پایه ۱ را با دست آزاد صاف و کشیده نگه دار.':'Hold base string 1 straight and taut with your free hand.')}</span></div></div>
          <div className="setup-step"><b>3</b><div><strong>{lang==='fa'?'حرکت دادن':'Move'}</strong><span data-testid="setup-move">{firstKnotInfo?.moveText ?? (lang==='fa'?`نخ ${colorLabel(estimate.plan, firstKnot?.color ?? 1, lang)} را از روی پایه رد کن، از زیر و داخل حلقه بیاور و محکم بکش؛ دو نیم‌گره یک گره کامل است.`:`Move ${colorLabel(estimate.plan, firstKnot?.color ?? 1, lang)} over the base, under and through the loop, then pull snug; two half-hitches make one knot.`)}</span></div></div>
        </section>
        {firstSwitch&&<details className="setup-switch" data-testid="setup-switch"><summary>{lang==='fa'?'پیش‌نمایش تعویض رنگ در این دستبند':'Preview a colour switch in this bracelet'}</summary><SwitchDiagram plan={estimate.plan} info={firstSwitch.info} lang={lang}/><p className="muted small">{lang==='fa'?'این نمودار از وضعیت واقعی همین الگو ساخته شده است.':'Generated from the actual thread state of this pattern.'}</p></details>}
        <div className="final-summary">
          <div><small>{lang==='fa'?'دستبند':'BRACELET'}</small><b>{n(estimate.widthCm,1)} × {n(estimate.lengthCm,1)} cm</b></div>
          <div><small>{lang==='fa'?'نخ‌ها':'THREADS'}</small><b>{n(estimate.baseStrings)} {lang==='fa'?'پایه':'base'} · {n(estimate.leadingStrings)} {lang==='fa'?'گره‌زن':'working'}</b></div>
          <div><small>{lang==='fa'?'گره‌ها':'KNOTS'}</small><b>{n(estimate.knots)} {lang==='fa'?'گره':'knots'}</b></div>
        </div>
        <label className="check-line setup-check"><input type="checkbox" checked={prepChecks.includes('setup')} onChange={()=>togglePrep('setup')}/> {lang==='fa'?'نخ‌های پایه را ثابت کردم و آماده شروع هستم.':'My base strings are secured and I am ready to begin.'}</label>
      </>}
      </section>
      {editingPattern&&result&&<DraftPatternEditor motif={result.motif} source={sourceOriginal??src} sessionKey={`${imageId??imgName??'draft'}:${result.motif.w}x${result.motif.h}`} onClose={()=>setEditingPattern(false)} onApply={m=>{setEditedMaster(m);setShowAdjust(false);setEditingPattern(false);}}/>}
      {fitOpen&&result&&<WristFit motif={result.motif} bracelet={bracelet} calibration={settings.calibration} widthChoices={wristWidthChoices} makeWidthChoice={makeWidthChoice} currentStrings={strings} onClose={()=>setFitOpen(false)} onApplyWrist={v=>{setWrist(v);setFitOpen(false);}} onApplyWidth={c=>{widthAutoRef.current=false;widthPinnedRef.current=true;setStrings(c.strings);setWidthRequestCm(c.widthCm);setPlannerWidthCm(c.widthCm);setPicked(strategyKeyFor(strategy));setFitOpen(false);}}/>}
      {actualOpen&&result&&<ActualSize motif={result.motif} bracelet={bracelet} calibration={settings.calibration} onClose={()=>setActualOpen(false)}/>}
      {editSubject&&<SubjectEditor source={sourceOriginal??src} edited={subjectMask} onClose={()=>setEditSubject(false)} onApply={(c,mask)=>{setSubjectMask(mask);setSrc(c);setP(q=>({...q,bgMode:'none',frame:ip.defaultFrame()}));setEditSubject(false);}}/>}
      <div hidden={stage!==0||!showAdjust||!!editedMaster}>
      <section className="compare" aria-busy={busy}>
        <figure>
          <figcaption>{t('original')}</figcaption>
          <FrameEditor src={src} frame={p.frame} onFrame={setFrame} dims={dims} cellAspect={cellAspect} />
        </figure>
        <figure>
          <figcaption>{t('pixelPattern')} · {n(dims.w)}×{n(dims.h)}</figcaption>
          <div className="pix-stage" dir="ltr"><CanvasView canvas={pixelCanvas} alt={t('pixelPattern')} /></div>
        </figure>
        <figure>
          <figcaption>{t('wovenPreview')}</figcaption>
          <div className="pix-stage woven" dir="ltr"><CanvasView canvas={woven} alt={t('wovenPreview')} /></div>
        </figure>
      </section>

      <div className="frame-tools">
        <IconBtn icon="rotate" label={t('rotate90')} onClick={() => setFrame({ rotate: (p.frame.rotate + 90) % 360 })} />
        <IconBtn icon="flipH" label={t('mirror')} active={p.frame.flipH} onClick={() => setFrame({ flipH: !p.frame.flipH })} />
        <IconBtn icon="zoomOut" label={t('zoomOut')} onClick={() => setFrame({ zoom: Math.max(0.3, p.frame.zoom / 1.15) })} />
        <IconBtn icon="zoomIn" label={t('zoomIn')} onClick={() => setFrame({ zoom: Math.min(6, p.frame.zoom * 1.15) })} />
        <IconBtn icon="center" label={t('resetFrame')} onClick={() => setFrame(ip.defaultFrame())} />
      </div>
      <Seg value={p.frame.fit ?? 'cover'} onChange={(v: 'contain' | 'cover') => setFrame({ fit: v, zoom: 1, panX: 0, panY: 0 })} options={[{ v: 'contain', l: lang === 'fa' ? 'کل تصویر' : 'Fit whole image' }, { v: 'cover', l: lang === 'fa' ? 'پر کردن قاب' : 'Fill frame' }]} label={lang === 'fa' ? 'کادربندی' : 'Framing'} />
      <Slider label={t('fineRotate')} value={p.frame.rotate} min={0} max={359} onChange={(v) => setFrame({ rotate: v })} unit="°" />

      {detail && detail.level !== 'ok' && (
        <div className={`notice ${detail.level === 'too-detailed' ? 'warn' : ''}`} role="status">
          <Icon name="alert" />
          <div>
            <b>{detail.level === 'too-detailed' ? t('tooDetailed') : t('busyDesign')}</b>
            <p>{t('detailExplain', { iso: detail.isolated, ch: Math.round(detail.changesPerRow * 10) / 10 })}</p>
            <Btn small icon="wand" onClick={runSuggest}>{t('suggestSize')}</Btn>
          </div>
        </div>
      )}

      <section className="card">
        <h3>{t('braceletBasics')}</h3>
        <Seg value={orientation} onChange={(v) => { setOrientation(v); }} options={[{ v: 'horizontal', l: t('horizontal') }, { v: 'vertical', l: t('vertical') }]} label={t('orientation')} />
        <p className="muted small">{orientation === 'horizontal' ? t('orientHHint') : t('orientVHint')}</p>
        <Stepper label={t('baseStrings')} value={strings} min={4} max={40} onChange={(v) => { setStrings(v); setSuggest(null); }} />
        <div className="muted small">{t('approxWidth', { w: Math.round(strings * cal.knotW * 10) / 10 })}</div>
        {suggest && (
          <div className="chips" role="list">
            {suggest.map((s) => (
              <button key={s.h} role="listitem" className={`chip ${s.h === strings ? 'on' : ''} ${s.h === bestSuggest ? 'best' : ''}`} onClick={() => setStrings(s.h)}>
                {n(s.h)} {s.h === bestSuggest ? '★' : ''}
                {s.h === bestSuggest && <small>{lang === 'fa' ? 'پیشنهادی' : 'Recommended'}</small>}
              </button>
            ))}
          </div>
        )}
        {!suggest && <Btn small kind="ghost" icon="wand" onClick={runSuggest}>{t('suggestSize')}</Btn>}
        <Toggle label={t('autoLength')} value={lenAuto} onChange={setLenAuto} hint={t('autoLengthHint')} />
        {!lenAuto && <Stepper label={t('motifLength')} value={len} min={4} max={160} onChange={setLen} />}
        <Stepper label={t('colorsCount')} value={p.colors} min={2} max={8} onChange={(v) => set({ colors: v, threshold: v === 2 ? p.threshold : null })} />
        <Stepper label={t('wrist')} value={wrist} min={10} max={26} step={0.5} unit={t('cm')} onChange={setWrist} />
        <Seg value={layout} onChange={setLayout} options={[{ v: 'repeat', l: t('repeating') }, { v: 'single', l: t('singleMotif') }]} label={t('layout')} />
      </section>

      <section className="card">
        <h3>{t('imageAdjust')}</h3>{p.explicitBackground&&<p className="studio-tip">{lang==='fa'?'در حالت زمینه دلخواه، تنظیم آستانه و دورخط اعمال نمی‌شوند. برای آن‌ها حالت حفظ عکس را انتخاب کن.':'Threshold and outline apply in Keep photo mode, not selected background mode.'}</p>}
        <Slider label={t('brightness')} value={p.brightness} min={-100} max={100} onChange={(v) => set({ brightness: v })} />
        <Slider label={t('contrast')} value={p.contrast} min={-100} max={100} onChange={(v) => set({ contrast: v })} />
        <Slider label={t('saturation')} value={p.saturation} min={-100} max={100} onChange={(v) => set({ saturation: v })} />
        <Slider label={t('detail')} value={p.detail} min={0} max={100} onChange={(v) => set({ detail: v })} />
        <div hidden={p.explicitBackground}><Seg value={p.bgMode} onChange={(v) => set({ bgMode: v })} options={[{ v: 'auto', l: t('bgRemove') }, { v: 'none', l: t('bgKeep') }]} label={t('background')} />
        {p.bgMode === 'auto' && <Slider label={t('bgTolerance')} value={p.bgTolerance} min={0} max={100} onChange={(v) => set({ bgTolerance: v })} />}
        {result && p.bgMode === 'auto' && result.bgRemovedPx === 0 && <p className="muted small">{t('bgNotFound')}</p>}
        <div className="color-row">
          <span>{t('bgColor')}</span>
          <div className="mini-pal">
            {['#f3ead8', '#ffffff', '#111111', '#1f3f7a', '#f7c6cf', '#bfe0f2', '#a7b8a0'].map((h) => (
              <button key={h} className={`pal-btn ${p.bgColor === h ? 'on' : ''}`} style={{ background: h }} aria-label={h} onClick={() => set({ bgColor: h })} />
            ))}
            <label className="pal-btn custom" aria-label={t('custom')}><input type="color" value={p.bgColor} onChange={(e) => set({ bgColor: e.target.value })} /></label>
          </div>
        </div>
        </div><button hidden={p.explicitBackground} className="disclosure" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
          <Icon name={advanced ? 'up' : 'down'} size={18} /> {t('advanced')}
        </button>
        {advanced && !p.explicitBackground && (
          <div className="adv">
            <Seg value={p.sampling} onChange={(v) => set({ sampling: v })} options={[{ v: 'sharp', l: t('samplingSharp') }, { v: 'smooth', l: t('samplingSmooth') }, { v: 'structure', l: lang==='fa'?'حفظ فرم':'Shape-aware' }]} label={t('sampling')} />
            <Toggle label={t('thresholdMode')} hint={t('thresholdHint')} value={p.threshold !== null} onChange={(v) => set({ threshold: v ? 128 : null, colors: v ? 2 : Math.max(3, p.colors) })} />
            {p.threshold !== null && <Slider label={t('threshold')} value={p.threshold} min={10} max={245} onChange={(v) => set({ threshold: v })} />}
            {p.threshold !== null && <Toggle label={t('invert')} value={p.invert} onChange={(v) => set({ invert: v })} />}
            <Stepper label={t('cleanup')} value={p.despeckle} min={0} max={3} onChange={(v) => set({ despeckle: v })} />
            <Toggle label={t('outline')} value={!!p.outline} onChange={(v) => set({ outline: v ? '#2b2220' : null })} />
            <Toggle label={t('snapThreads')} hint={t('snapThreadsHint')} value={p.snapThreads} onChange={(v) => set({ snapThreads: v })} />
            <Btn small kind="ghost" icon="sparkle" onClick={() => set({ seed: p.seed + 1 })}>{t('reshuffle')}</Btn>
          </div>
        )}
      </section>

      {m && (
        <section className="card">
          <h3>{t('palette')}</h3>
          <div className="pal-list">
            {m.palette.map((h, i) => (
              <span key={i} className="pal-item"><Swatch hex={h} /> {i === m.bg ? t('background') : String.fromCharCode(65 + i)}</span>
            ))}
          </div>
          <p className="muted small">{t('paletteHint')}</p>
        </section>
      )}

      </div>
      <CalibrationSheet open={calOpen} onClose={()=>setCalOpen(false)} thread={thread} widthCm={widthRequestCm ?? strings*cal.knotW} />
      <div className={'sticky-actions journey-actions'+(stage===4?' journey-actions-final':'')}>
        <Btn kind="ghost" onClick={()=>stage===0?go(''):changeStage((stage-1) as 0|1|2|3|4)}>{t('back')}</Btn>
        {stage<4?<Btn kind="primary" disabled={!result||busy||(stage===1&&(widthCheckBusy||autoWidthPending))} data-testid="journey-next" onClick={()=>changeStage((stage+1) as 1|2|3|4)}>{stage===0?(lang==='fa'?'انتخاب اندازه':'Choose size'):stage===1?(lang==='fa'?'بررسی دستبند':'Review bracelet'):stage===2?(lang==='fa'?'آماده‌سازی نخ‌ها':'Prepare materials'):(lang==='fa'?'ادامه: چیدمان و اولین گره':'Next: setup & first knot')}</Btn>:<><Btn kind="soft" data-testid="generate-save" disabled={!result||busy||creating} onClick={() => generate(false)}>{lang==='fa'?'فقط ذخیره':'Save only'}</Btn><Btn kind="primary" icon="sparkle" data-testid="generate" disabled={!result||busy||creating} onClick={() => generate(true)}>{lang==='fa'?'ذخیره و شروع بافت':'Save & start'}</Btn></>}
      </div>
    </div>
  );
}

/** Interactive crop/pan/zoom of the source image into the knot frame. */
function FitDiagram({ wrist, woven, gap, fa }: { wrist: number; woven: number; gap: number; fa: boolean }) {
  const cx = 112, cy = 74, rx = 62, ry = 38;
  const wearable = wrist + 1;
  const cov = Math.max(0, Math.min(1, woven / Math.max(0.001, wearable)));
  const gapAngle = Math.PI * 2 * (1 - cov);
  const start = Math.PI * 1.5 + gapAngle / 2;
  const end = start + Math.PI * 2 * cov;
  const arc: string[] = [];
  for (let i = 0; i <= 90; i++) {
    const t = start + (i / 90) * (end - start);
    const x = cx + Math.cos(t) * (rx + 5), y = cy - Math.sin(t) * (ry + 5);
    arc.push(`${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return <svg className="fit-diagram" viewBox="0 0 360 150" role="img" aria-label={fa ? 'نمودار مچ و دستبند' : 'Wrist and bracelet diagram'}>
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#e7c3a5" stroke="#b68663" strokeWidth="1.5" />
    <path d={arc.join(' ')} fill="none" stroke="var(--accent)" strokeWidth="9" strokeLinecap="round" />
    <path d={`M${cx - 30} ${cy + ry + 5} L${cx + 30} ${cy + ry + 5}`} stroke="#8b4b2f" strokeWidth="2" strokeDasharray="4 4" />
    <text x={cx} y={cy + 3} textAnchor="middle" className="fit-diagram-wrist">{wrist.toFixed(1)} cm</text>
    <text x="205" y="36" className="fit-diagram-label">{fa ? 'بافت' : 'Woven'} {woven.toFixed(1)} cm</text>
    <text x="205" y="56" className="fit-diagram-label">{fa ? 'فاصله' : 'Gap'} {Math.abs(gap).toFixed(1)} cm</text>
    <text x="205" y="76" className="fit-diagram-label">{fa ? 'بستن' : 'Closure'} {gap < 0 ? (fa ? 'همپوشانی' : 'overlap') : (fa ? 'باز' : 'open')}</text>
  </svg>;
}

function FlatFigure({ canvas, width, length, tie, fa }: { canvas: HTMLCanvasElement | null; width: number; length: number; tie: number; fa: boolean }) {
  return <div className="flat-figure">
    <div className="flat-figure-canvas" dir="ltr">{canvas ? <CanvasView canvas={canvas} alt={fa ? 'دستبند خوابیده' : 'Flat bracelet'} /> : <div className="flat-placeholder" />}</div>
    <span className="flat-dim flat-dim-width">↕ {width.toFixed(1)} cm</span>
    <div className="flat-legend"><span><i className="woven" />{fa ? 'بافته' : 'Woven'} {length.toFixed(1)} cm</span><span><i className="ties" />{fa ? 'دنباله بند' : 'Ties'} ≈{tie.toFixed(1)} cm</span></div>
  </div>;
}

function FrameEditor({ src, frame, onFrame, dims, cellAspect }: { src: HTMLCanvasElement; frame: ip.Frame; onFrame: (f: Partial<ip.Frame>) => void; dims: { w: number; h: number }; cellAspect: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ frame: ip.Frame; dist: number; cx: number; cy: number } | null>(null);
  const physAspect = (dims.w * cellAspect) / dims.h;
  const outW = 360;
  const outH = Math.max(40, Math.round(outW / physAspect));
  const canvas = useMemo(() => ip.drawFramed(src, frame, outW, outH, 1), [src, frame, outH]);

  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    snap();
  };
  const snap = () => {
    const arr = [...pts.current.values()];
    const cx = arr.reduce((a, p) => a + p.x, 0) / arr.length;
    const cy = arr.reduce((a, p) => a + p.y, 0) / arr.length;
    const dist = arr.length > 1 ? Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y) : 0;
    start.current = { frame: { ...frame }, dist, cx, cy };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !start.current || !ref.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const arr = [...pts.current.values()];
    const rect = ref.current.getBoundingClientRect();
    const cx = arr.reduce((a, p) => a + p.x, 0) / arr.length;
    const cy = arr.reduce((a, p) => a + p.y, 0) / arr.length;
    const s = start.current;
    const patch: Partial<ip.Frame> = {
      panX: s.frame.panX + (cx - s.cx) / rect.width,
      panY: s.frame.panY + (cy - s.cy) / rect.height,
    };
    if (arr.length > 1 && s.dist > 0) {
      const d = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      patch.zoom = Math.max(0.3, Math.min(6, s.frame.zoom * (d / s.dist)));
    }
    onFrame(patch);
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size) snap();
    else start.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    onFrame({ zoom: Math.max(0.3, Math.min(6, frame.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))) });
  };
  return (
    <div ref={ref} className="frame-stage checker" dir="ltr" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onWheel={onWheel} style={{ touchAction: 'none' }}>
      <CanvasView canvas={canvas} alt="" />
    </div>
  );
}

export { THREAD_COLORS };
export const _unused = (x: any) => [Sheet, x];

// One tiny canvas per candidate instead of thousands of DOM nodes.
function MiniPattern({motif,aspect}:{motif:Motif;aspect:number}){
  const canvas=useMemo(()=>{
    const c=document.createElement('canvas');c.width=motif.w;c.height=motif.h;
    const ctx=c.getContext('2d')!;
    for(let y=0;y<motif.h;y++)for(let x=0;x<motif.w;x++){ctx.fillStyle=motif.palette[motif.cells[y*motif.w+x]];ctx.fillRect(x,y,1,1);}
    return c;
  },[motif]);
  return <span className="mono-mini" dir="ltr" style={{aspectRatio:String(motif.w*aspect/motif.h)}}><CanvasView canvas={canvas} alt=""/></span>;
}
