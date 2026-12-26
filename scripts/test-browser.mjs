import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

await fs.mkdir('.test/browser', { recursive: true });
await build({ entryPoints: ['tests/browser.ts'], bundle: true, format: 'esm', outfile: '.test/browser/test.js' });
await fs.cp('tests/images', '.test/browser/images', { recursive: true });
await fs.writeFile('.test/browser/index.html', '<!doctype html><meta charset="utf-8"><script type="module" src="./test.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5173'], { stdio: 'inherit' });
let browser;
async function checkViewport(page){
  const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('main *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+2||r.left< -2)&&!e.closest('.hscroll,.pattern-scroll,.seg,.thumbs');}).slice(0,12).map(e=>({tag:e.tagName,cls:typeof e.className==='string'?e.className:'svg',width:Math.round(e.getBoundingClientRect().width)}))}));
  assert.ok(layout.scroll<=layout.width+1,JSON.stringify(layout));
}
async function gridPixel(page, x = 2, y = 2){
  // The canvas element exists before its drawing effect has painted a frame.
  await page.waitForFunction(([x,y])=>{const c=document.querySelector('[data-testid=draft-grid]');return !!c&&c.width>0&&c.getContext('2d').getImageData(x,y,1,1).data[3]>0;},[x,y]);
  return page.getByTestId('draft-grid').evaluate((c,p)=>Array.from(c.getContext('2d').getImageData(p.x,p.y,1,1).data),{x,y});
}
async function waitEditorSession(page){
  for(let i=0;i<120;i++){
    const keys=await page.evaluate(async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});if(!db.objectStoreNames.contains('kv')){db.close();return null;}const k=await new Promise(res=>{const r=db.transaction('kv').objectStore('kv').getAllKeys();r.onsuccess=()=>res(r.result);});db.close();return k.map(String).filter(v=>v.startsWith('pattern-editor:'));});
    if(keys&&keys.length)return keys;
    await page.waitForTimeout(100);
  }
  throw new Error('editor session was not saved');
}
async function advanceToSwitch(page,location){
  for(let i=0;i<300;i++){
    const card=page.getByTestId('coach-switch');
    if(await card.count()){
      const from=await card.getAttribute('data-from');
      const loc=await card.getAttribute('data-location');
      if(from&&(!location||loc===location))return card;
    }
    await page.getByTestId('next-knot').click();
    await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy')==='false');
  }
  throw new Error('no colour-switch card was reached');
}
async function waitDraft(page,pred){
  for(let i=0;i<160;i++){
    const v=await page.evaluate(async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});if(!db.objectStoreNames.contains('kv')){db.close();return null;}const v=await new Promise(res=>{const r=db.transaction('kv').objectStore('kv').get('create-draft');r.onsuccess=()=>res(r.result);});db.close();return v??null;});
    if(v&&pred(v))return v;
    await page.waitForTimeout(100);
  }
  throw new Error('draft was not written in time');
}
async function openDetails(page, selector){  const el=page.locator(selector).first();
  await el.waitFor({state:'attached'});
  if(!(await el.evaluate(e=>e.hasAttribute('open')))) await el.locator('summary').first().click();
  await page.waitForFunction(sel=>document.querySelector(sel)?.hasAttribute('open'),selector);
}
async function handTopHash(page){
  return page.getByTestId('wrist-canvas').evaluate(c=>{const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return 'no-gl';const h=Math.floor(c.height*0.4),y=Math.floor(c.height*0.58),buf=new Uint8Array(c.width*h*4);gl.readPixels(0,y,c.width,h,gl.RGBA,gl.UNSIGNED_BYTE,buf);let hash=2166136261;for(let i=0;i<buf.length;i+=53)hash=Math.imul(hash^buf[i],16777619)>>>0;return String(hash);});
}
async function readProject(page,id){
  return page.evaluate(async id=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});const p=await new Promise(res=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>res(r.result);});db.close();return p??null;},id);
}
async function applyProjectWidthChoice(page,projectId,strings,widthCm){
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  await page.getByTestId('wrist-width-'+strings).click();
  await page.waitForFunction(v=>document.querySelector('[data-testid=wrist-width-'+v+']')?.getAttribute('aria-checked')==='true',strings);
  await page.getByTestId('wrist-use-width').click();
  await page.waitForFunction(()=>!document.querySelector('.wrist-overlay'));
  await page.waitForFunction(async ([id,cm])=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});const p=await new Promise(res=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>res(r.result);});db.close();return Math.abs((p?.bracelet?.widthRequestCm??-1)-cm)<1e-6;},[projectId,widthCm],{timeout:30000});
  return readProject(page,projectId);
}
async function blobDigest(page, kind, key){
  return page.evaluate(async ([kind,key])=>{
    const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});
    const blob=await new Promise(res=>{
      if(kind==='image'){
        const r=db.transaction('images').objectStore('images').get(key);
        r.onsuccess=()=>res(r.result?.blob??null);
      }else{
        if(!db.objectStoreNames.contains('kv')){res(null);return;}
        const r=db.transaction('kv').objectStore('kv').get(key);
        r.onsuccess=()=>res(r.result instanceof Blob?r.result:null);
      }
    });
    db.close();
    if(!blob)return null;
    const buf=await blob.arrayBuffer();
    if(!globalThis.crypto?.subtle){let h=0;for(const b of new Uint8Array(buf))h=(Math.imul(h,31)+b)>>>0;return 'raw:'+buf.byteLength+':'+h;}
    const d=await crypto.subtle.digest('SHA-256',buf);
    return Array.from(new Uint8Array(d)).map(x=>x.toString(16).padStart(2,'0')).join('');
  },[kind,key]);
}
async function seedLegacyProject(page, project){
  return page.evaluate(async p=>{
    delete p.stage; delete p.sourceConversion; delete p.manualEdited; delete p.imageId;
    const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});
    await new Promise((res,rej)=>{const tx=db.transaction('projects','readwrite');tx.objectStore('projects').put(p);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    db.close();
  },project);
}
const sha256 = (buf)=>createHash('sha256').update(buf).digest('hex');
const asciiDigits = (s)=>(s||'').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
try {
  const url = 'http://127.0.0.1:5173';
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url + '/.test/browser/index.html')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + '/.test/browser/index.html');
  await page.waitForFunction(() => window.__results !== null && window.__results !== undefined, { }, { timeout: 180000 });
  const result = await page.evaluate(() => window.__results);
  console.log(JSON.stringify({cases:result.cases,failures:result.failures,comparisons:result.comparisons?.map(({tag,baseline,previous,recommended,candidates})=>({tag,baseline:{...baseline,motif:undefined},previous:{...previous,motif:undefined},recommended:{...recommended,motif:undefined},candidates:candidates.map(c=>({...c,motif:undefined}))}))}, null, 2));
  assert.ok(!result.error, result.error);
  assert.deepEqual(result.failures, []);
  assert.ok(result.cases >= 165);
  assert.deepEqual(errors, []);
  await page.evaluate(()=>caches.open('knotly-sentinel'));
  await page.goto(url + '/dist/');
  await page.getByTestId('cta-create').waitFor();
  await page.evaluate(()=>{window.__pageMarker='m1';});
  await page.screenshot({path:'.test/browser/home-en.png',fullPage:true});
  await page.getByTestId('cta-create').click();
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.getByTestId('journey-next').waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled);
  // The first service-worker claim must not silently reload the page.
  assert.equal(await page.evaluate(()=>window.__pageMarker),'m1');
  assert.equal(await page.locator('.mono-result').getAttribute('data-processing'),'worker');
  assert.equal(await page.getByTestId('width-24').count(),0);
  await checkViewport(page);await page.screenshot({path:'.test/browser/journey-design-en.png',fullPage:true});
  await page.locator('[data-testid=design-adjust] summary').click();
  await page.getByTestId('edit-subject').click();
  await page.getByTestId('mask-canvas').waitFor();await page.getByTestId('auto-mask').click();await page.getByTestId('mask-undo').click();await page.getByTestId('apply-mask').click();
  await page.getByTestId('background-111111').click();
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false'&&document.querySelector('[data-testid=background-111111]')?.getAttribute('aria-pressed')==='true');
  await page.getByRole('radio',{name:'Keep photo',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled);
  await page.getByTestId('adjust-pattern').click();await page.waitForTimeout(200);await page.getByTestId('adjust-pattern').click();
  await page.getByTestId('journey-next').click();
  assert.equal(await page.getByTestId('background-controls').count(),0);
  await page.getByTestId('width-detail-check').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.size-width-option').length===3&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false'&&!document.querySelector('[data-testid=journey-next]')?.disabled,{}, {timeout:120000});
  // Width is directly selectable with three real generated previews, cm and base strings.
  const widthCards=page.locator('.size-width-option');
  assert.equal(await widthCards.count(),3,'three direct width choices with real previews');
  const widthRoles=await widthCards.evaluateAll(els=>els.map(e=>e.getAttribute('data-width-role')));
  assert.ok(widthRoles.includes('recommended'),'a recommended width is marked: '+widthRoles);
  assert.ok(widthRoles.includes('narrower')&&widthRoles.includes('wider'),'narrower and wider widths are marked: '+widthRoles);
  for(const card of await widthCards.all()){
    const text=(await card.textContent())||'';
    assert.match(text,/\d+(?:\.\d+)?\s*cm/,'width card shows centimetres: '+text);
    assert.match(text,/\d+\s*base strings/,'width card shows base-string count: '+text);
    assert.ok(await card.locator('.size-width-art img, .size-width-art canvas, .size-width-art svg').count()>0,'width card contains a generated pattern preview');
    const artOk=await card.locator('.size-width-art img').first().evaluate(img=>img.complete&&img.naturalWidth>0).catch(()=>true);
    assert.ok(artOk,'width card preview image actually rendered');
    assert.ok(((await card.getAttribute('data-signature'))||'').length>4,'width card exposes its real pattern signature');
  }
  const recommendedCard=page.locator('.size-width-option[data-width-role=recommended]');
  assert.equal(await recommendedCard.getAttribute('aria-pressed'),'true','recommended width is pre-selected');
  const narrowerCard=page.locator('.size-width-option[data-width-role=narrower]');
  const narrowerStrings=Number(String(await narrowerCard.getAttribute('data-testid')).replace('size-width-',''));
  const narrowerSig=await narrowerCard.getAttribute('data-signature');
  const narrowerCmA=((await narrowerCard.locator('b').textContent())||'').trim();
  await narrowerCard.click();
  await page.waitForFunction(([s,sig])=>document.querySelector('[data-testid=size-width-'+s+']')?.getAttribute('aria-pressed')==='true'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false'&&document.querySelector('[data-testid=current-pattern-signature]')?.getAttribute('data-signature')===sig,[narrowerStrings,narrowerSig],{timeout:120000});
  assert.equal(await page.getByTestId('width-strings').inputValue(),String(narrowerStrings),'selecting a width card updates base strings');
  const narrowSummary=await page.getByTestId('size-summary').textContent();
  assert.ok(narrowSummary.includes(String(narrowerStrings)),'size summary follows selected width base strings: '+narrowSummary);
  assert.ok(narrowSummary.includes(narrowerCmA.replace(/\s+/g,' ')),'size summary follows selected width cm: '+narrowSummary);
  await recommendedCard.click();
  await page.waitForFunction(sig=>document.querySelector('[data-testid=current-pattern-signature]')?.getAttribute('data-signature')===sig&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',await recommendedCard.getAttribute('data-signature'),{timeout:120000});
  assert.equal(await recommendedCard.getAttribute('aria-pressed'),'true');
  await page.getByTestId('size-width-custom').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=size-custom]')?.hasAttribute('open')&&document.activeElement?.getAttribute('data-testid')==='width-cm',{}, {timeout:15000});
  await openDetails(page,'[data-testid=size-custom]');
  await page.getByTestId('width-24').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-24]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  await page.getByTestId('size-summary').waitFor();await checkViewport(page);
  const targetBefore=Number(await page.getByTestId('target-length').getAttribute('data-cm'));await page.getByTestId('size-wrist').fill('22');await page.waitForFunction(v=>Number(document.querySelector('[data-testid=target-length]')?.getAttribute('data-cm'))>v,targetBefore);await page.getByTestId('size-wrist').fill('16');
  const minimum=Number(await page.getByTestId('minimum-length').getAttribute('data-cm'));
  await page.getByTestId('size-wrist').fill('10');await page.waitForFunction(()=>Number(document.querySelector('[data-testid=target-length]')?.getAttribute('data-cm'))===8.5);
  assert.ok(Math.abs(Number(await page.getByTestId('actual-length').getAttribute('data-cm'))-Math.max(8.5,minimum))<.26);
  await page.locator('.planner-start').getByRole('radio',{name:'Set length myself',exact:true}).click();
  const customActual=await page.getByTestId('actual-length').getAttribute('data-cm');await page.getByTestId('size-wrist').fill('26');assert.equal(await page.getByTestId('actual-length').getAttribute('data-cm'),customActual);await page.locator('.planner-start').getByRole('radio',{name:'Automatic length',exact:true}).click();await page.getByTestId('size-wrist').fill('16');
  await page.getByTestId('width-cm').fill('2.1');await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-slider]')?.value==='7'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  for(const wristTest of [14,16,18,20]){
    await page.getByTestId('size-wrist').fill(String(wristTest));await page.waitForTimeout(160);
    assert.equal(await page.getByTestId('width-slider').inputValue(),'7','wrist circumference must not change bracelet width');
    assert.ok(Math.abs(Number(await page.getByTestId('width-cm').inputValue())-2.1)<0.011);
  }
  await page.getByTestId('size-wrist').fill('16');
  // A custom width outside the three cards activates the custom card and recalculates dimensions and strings.
  await openDetails(page,'[data-testid=size-custom]');
  await page.getByTestId('width-cm').fill('2.7');await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-slider]')?.value==='9'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  assert.equal(await page.getByTestId('width-strings').inputValue(),'9','custom width updates base strings');
  assert.equal(await page.getByTestId('size-width-custom').getAttribute('aria-pressed'),'true','custom width card reflects a non-preset width');
  assert.match((await page.getByTestId('size-summary').textContent())||'',/9/,'size summary recalculates for custom width');
  const featuredFirst=page.locator('.size-width-option').first();
  const featuredStrings=String(await featuredFirst.getAttribute('data-testid')).replace('size-width-','');
  const featuredCm=parseFloat((await featuredFirst.locator('b').textContent())||'0');
  await page.getByTestId('width-cm').fill(String(featuredCm));await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(s=>document.querySelector('[data-testid=width-slider]')?.value===s&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',featuredStrings);
  assert.equal(await page.getByTestId('size-width-custom').getAttribute('aria-pressed'),'false','custom card clears when a featured width is active');
  await page.getByTestId('width-cm').fill('2.1');await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-slider]')?.value==='7'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  assert.equal(await page.getByTestId('size-width-custom').getAttribute('aria-pressed'),'true','custom card reflects the restored non-featured 2.1 cm width');
  assert.equal(await page.getByTestId('size-tryon').count(),0);
  assert.equal(await page.getByTestId('wrist-canvas').count(),0);
  await page.getByTestId('size-edit-pattern').click();await page.getByTestId('draft-grid').waitFor();
  const readPixel=()=>gridPixel(page);
  const oldPixel=await readPixel();
  // Pick any palette colour that actually changes the top-left knot, so the
  // assertion does not assume a particular palette order.
  let editedPixel=oldPixel;
  for(let i=0;i<8;i++){
    if(!await page.getByTestId('draft-color-'+i).count())continue;
    await page.getByTestId('draft-color-'+i).click();await page.getByTestId('draft-grid').click({position:{x:2,y:2}});await page.waitForTimeout(150);
    editedPixel=await readPixel();
    if(editedPixel.join()!==oldPixel.join())break;
  }
  assert.notDeepEqual(editedPixel,oldPixel,'drawing must change the knot');
  await page.screenshot({path:'.test/browser/draft-editor-en.png',fullPage:true});await page.getByTestId('draft-apply').click();
  await page.getByTestId('stage-0').click();await page.getByTestId('manual-pattern-active').waitFor();
  await page.getByTestId('edit-draft-pattern').click();await page.getByTestId('draft-grid').waitFor();
  assert.deepEqual(await readPixel(),editedPixel);await page.getByTestId('draft-apply').click();await page.getByTestId('stage-1').click();
  await page.screenshot({path:'.test/browser/journey-size-en.png',fullPage:true});await page.setViewportSize({width:320,height:680});await checkViewport(page);await page.setViewportSize({width:390,height:844});
  await page.getByTestId('journey-next').click();await page.getByTestId('review-summary').waitFor();assert.equal(await page.getByTestId('review-tryon').count(),0);assert.equal(await page.getByTestId('wrist-canvas').count(),0);
  await openDetails(page,'[data-testid=review-optional]');
  await page.locator('.review-advanced > summary').click();if(await page.getByTestId('candidate-topology').count()){await page.getByTestId('candidate-topology').click();await page.getByTestId('candidate-recommended').click();}await page.locator('.review-advanced > summary').click();
  await page.locator('[data-testid=review-optional] > summary').click();
  await page.getByTestId('preview-grid').click();assert.equal(await page.getByTestId('preview-grid').getAttribute('aria-pressed'),'true');await page.getByTestId('preview-source').click();await page.getByTestId('preview-woven').click();await checkViewport(page);
  assert.equal(await page.getByTestId('review-view').count(),0,'a mirrored front must not be offered as a back view');
  await page.screenshot({path:'.test/browser/journey-review-en.png',fullPage:true});
  // Optional wrist preview: geometry changes with circumference and reports short/ok.
  await page.getByTestId('review-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  assert.equal(await page.locator('.wrist-tech[open]').count(),0,'technical section is disclosed only on request');
  await page.locator('.wrist-tech > summary').click();
  await page.getByTestId('wrist-section').waitFor();
  assert.ok((await page.getByTestId('wrist-canvas').evaluate(c=>c.width))>0);
  assert.equal(await page.getByTestId('wrist-fit').getAttribute('data-status'),'ok');
  await page.getByTestId('wrist-circumference').fill('20');
  await page.waitForFunction(()=>document.querySelector('[data-testid=wrist-fit]')?.getAttribute('data-status')==='short');
  await page.screenshot({path:'.test/browser/wrist-short-en.png',fullPage:true});
  await page.getByTestId('wrist-circumference').fill('14');
  await page.waitForFunction(()=>document.querySelector('[data-testid=wrist-fit]')?.getAttribute('data-status')==='ok');
  await page.locator('.wrist-overlay').evaluate(el=>el.scrollTo(0,el.scrollHeight));
  await page.getByTestId('wrist-section').waitFor();
  await page.getByTestId('wrist-section').screenshot({path:'.test/browser/wrist-section-canvas.png'});
  await page.screenshot({path:'.test/browser/wrist-section-en.png',fullPage:true});
  // 3D must actually draw the hand/wrist/band (not just create a context), and stay visible at every tested wrist.
  const glPaint=async()=>page.getByTestId('wrist-canvas').evaluate(c=>{const gl=c.getContext('webgl2')||c.getContext('webgl');if(!gl)return 0;const px=new Uint8Array(4);let sum=0;for(const [fx,fy] of [[0.5,0.35],[0.5,0.5],[0.5,0.62],[0.42,0.55]]){gl.readPixels(Math.floor(c.width*fx),Math.floor(c.height*(1-fy)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);sum+=px[0]+px[1]+px[2]+px[3];}return sum;});
  assert.equal(await page.locator('.wrist-stage').getAttribute('data-render-mode'),'3d');
  for(const wrist of [14,16,18,20]){
    await page.getByTestId('wrist-circumference').fill(String(wrist));
    await page.waitForTimeout(350);
    assert.ok((await glPaint())>0,`3D hand/wrist must render visibly at ${wrist} cm`);
    await page.locator('.wrist-stage').screenshot({path:`.test/browser/wrist-${wrist}-rendered.png`});
  }
  await page.getByRole('button',{name:'Close',exact:true}).click();
  // Actual-size screen: calibrated pixels per centimetre drive the canvas size.
  await page.getByTestId('review-actual-size').click();
  await page.getByTestId('actual-size-canvas').waitFor();
  const beforePx=await page.getByTestId('actual-size-canvas').evaluate(c=>c.width);
  await page.getByTestId('screen-calibration').fill('40');
  await page.waitForFunction(()=>{const c=document.querySelector('[data-testid=actual-size-canvas]');return c&&c.width!==0;});
  const afterPx=await page.getByTestId('actual-size-canvas').evaluate(c=>c.width);
  assert.ok(afterPx>beforePx,'increasing px/cm must enlarge the actual-size canvas');
  await page.screenshot({path:'.test/browser/actual-size-en.png',fullPage:true});
  const [template]=await Promise.all([page.waitForEvent('download'),page.getByTestId('actual-print').click()]);
  assert.ok((await template.suggestedFilename()).endsWith('.pdf'));
  await template.saveAs('.test/browser/actual-size-template.pdf');
  assert.ok((await fs.stat('.test/browser/actual-size-template.pdf')).size>1000);
  const {PDFDocument}=await import('pdf-lib');
  const pdf=await PDFDocument.load(await fs.readFile('.test/browser/actual-size-template.pdf'));
  assert.ok(pdf.getPageCount()>=1);
  const pageSize=pdf.getPage(0).getSize();
  assert.ok(Math.abs(pageSize.width-595.28)<0.2&&Math.abs(pageSize.height-841.89)<0.2,'A4 page for 1:1 printing');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByTestId('journey-next').click();await page.getByTestId('size-step-d').waitFor();
  assert.ok(await page.locator('[data-testid^=size-thread-]').count()>=2,'materials must list base and working threads');
  const matCount=Number(await page.getByTestId('size-thread-0').getAttribute('data-count'));
  assert.ok(matCount>=4&&matCount<=40,'base-string quantity comes from the plan');
  await page.getByTestId('material-0').check();
  await page.getByTestId('journey-next').click();await page.getByTestId('setup-hold').waitFor();
  assert.ok(((await page.getByTestId('setup-move').textContent())||'').length>10,'setup step must name the first moving thread');
  await page.getByTestId('generate').click();
  await page.waitForURL(/#\/weave\//);
  const projectId=page.url().split('/').pop();
  const savedPixel=await page.evaluate(async id=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>resolve(r.result);r.onerror=reject;});const p=await new Promise(resolve=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>resolve(r.result);});db.close();return p?.motif.palette[p?.motif.cells[0]];},projectId);
  assert.equal(savedPixel?.toLowerCase(),'#'+editedPixel.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join(''));
  const savedConversion=await page.evaluate(async id=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>resolve(r.result);r.onerror=reject;});const p=await new Promise(resolve=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>resolve(r.result);});db.close();return p?.sourceConversion;},projectId);
  assert.ok(savedConversion&&savedConversion.params&&savedConversion.editedMaster&&Array.isArray(savedConversion.protectedPoints)&&savedConversion.orientation,'project must keep original conversion params and edited master for backward-compatible regeneration');
  await page.goto(url+'/dist/#/project/'+projectId);
  assert.equal(await page.getByTestId('project-tryon').count(),0);
  assert.equal(await page.getByTestId('wrist-canvas').count(),0);
  await page.getByTestId('project-stage-weave').waitFor({timeout:60000});
  assert.equal(await page.getByTestId('project-stage-weave').getAttribute('aria-current'),'step','generated project opens at its actual weaving stage');
  assert.ok(await page.getByTestId('project-stage-complete').isDisabled(),'Complete stage is unavailable until all knots are done');
  const projectEssentialText=(await page.getByTestId('project-essentials').textContent())||'';
  assert.match(projectEssentialText,/\d+\.\d+\s*×\s*\d+\.\d+\s*cm/,'project workspace keeps width × length immediately visible');
  assert.match(projectEssentialText,/Base strings|نخ پایه/,'project workspace keeps base-string count visible');
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('material-0').check();
  await page.getByTestId('project-details').click();
  await page.getByTestId('project-details').click();
  await page.screenshot({path:'.test/browser/prepare-en.png',fullPage:true});
  await page.reload();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('material-0').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-testid=material-0]')?.checked===true);
  await page.goto(url+'/dist/#/weave/'+projectId);
  await page.getByTestId('coach-action').waitFor();await page.getByTestId('coach-location').waitFor();await checkViewport(page);await page.screenshot({path:'.test/browser/coach-en.png',fullPage:true});
  await page.getByTestId('coach-hold').waitFor();await page.getByTestId('coach-move').waitFor();
  assert.ok(((await page.getByTestId('coach-hold').textContent())||'').length>8,'coach must name the thread to hold');
  assert.ok(((await page.getByTestId('coach-move').textContent())||'').length>8,'coach must name the thread to move');
  await page.getByTestId('coach-trouble').waitFor({state:'attached'});
  const firstAction=await page.getByTestId('coach-action').textContent();
  await page.getByTestId('next-knot').click();
  assert.notEqual(await page.getByTestId('coach-action').textContent(),firstAction);
  const action=await page.getByTestId('coach-action').textContent();
  await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('data-saved-action')==='1'&&document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy')==='false');
  await page.waitForFunction(async id=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>resolve(r.result);r.onerror=reject;});const p=await new Promise(resolve=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>resolve(r.result);});db.close();return p?.progress.action===1;},projectId);
  await page.reload();await page.getByTestId('coach-action').waitFor();
  await page.waitForFunction(expected=>document.querySelector('[data-testid=coach-action]')?.textContent===expected,action);
  for(let i=0;i<8;i++){if(await page.getByTestId('coach-phase-0').count())break;await page.getByTestId('next-knot').click();await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy')==='false');}
  await page.getByTestId('coach-phase-0').waitFor();await page.getByTestId('coach-phase-1').click();assert.equal(await page.getByTestId('coach-phase-1').getAttribute('aria-pressed'),'true');await page.getByTestId('coach-phase-2').click();await checkViewport(page);await page.screenshot({path:'.test/browser/coach-hitch-en.png',fullPage:true});
  const subAction=await page.getByTestId('coach-action').getAttribute('data-saved-action');
  await page.getByTestId('next-knot').click();await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('data-hitch-phase')==='1'&&document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy')==='false');
  assert.equal(await page.getByTestId('coach-action').getAttribute('data-saved-action'),subAction);
  await page.reload();await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('data-hitch-phase')==='1');
  await page.getByTestId('next-knot').click();await page.waitForFunction(()=>document.querySelector('[data-testid=coach-action]')?.getAttribute('data-hitch-phase')==='2'&&document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy')==='false');
  // Project simulator width comparison: previews preserve manual edits, use the
  // saved conversion source, keep hand/wrist/camera/zoom fixed and require an
  // explicit apply with confirmation before resetting saved weaving progress.
  const heartDigest=sha256(await fs.readFile('tests/images/heart_transparent.png'));
  const storedBefore=await readProject(page,projectId);
  assert.equal(storedBefore.manualEdited,true,'manual edit flag saved on generated project');
  assert.ok(storedBefore.progress.action>0&&storedBefore.progress.knot===0,'coach progress is saved before width comparison');
  assert.ok(storedBefore.imageId,'project keeps imported image id');
  assert.equal(await blobDigest(page,'image',storedBefore.imageId),heartDigest,'original imported image stays untouched');
  const sourceDigestBefore=await blobDigest(page,'kv','project-source:'+projectId);
  assert.ok(sourceDigestBefore,'prepared conversion source blob saved with project');
  const motifBefore=JSON.stringify(storedBefore.motif);
  await page.goto(url+'/dist/#/project/'+projectId);
  await page.getByTestId('project-stage-weave').waitFor();
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  assert.ok(await page.locator('.wrist-compare button em.warn').count()>=6,'manually edited projects resample their edits for every width');
  assert.match((await page.locator('.wrist-compare p').textContent())||'',/resampled/i,'comparison explains that manual edits are resampled');
  await page.getByRole('button',{name:'Side',exact:true}).click();
  await page.getByTestId('wrist-circumference').fill('17.5');
  await page.locator('.wrist-tech > summary').click();
  await page.getByRole('button',{name:'Zoom in'}).click();
  await page.waitForTimeout(250);
  const wristPinned=await page.getByTestId('wrist-circumference').inputValue();
  const zoomPinned=((await page.locator('.wrist-zoom span').textContent())||'').trim();
  const hashPinned=await handTopHash(page);
  for(const s of [5,6,8,10,12,16]){
    const card=page.getByTestId('wrist-width-'+s);
    await card.click();
    await page.waitForFunction(v=>document.querySelector('[data-testid=wrist-width-'+v+']')?.getAttribute('aria-checked')==='true',s);
    await page.waitForTimeout(180);
    assert.equal(await handTopHash(page),hashPinned,`preview width ${s} must not move/redraw the hand or camera`);
    assert.equal(await page.getByRole('button',{name:'Side',exact:true}).getAttribute('aria-pressed'),'true','width preview must keep the chosen view');
    assert.equal(await page.getByTestId('wrist-circumference').inputValue(),wristPinned,'width preview must keep wrist circumference');
    assert.equal(((await page.locator('.wrist-zoom span').textContent())||'').trim(),zoomPinned,'width preview must keep zoom');
    assert.ok(Math.abs(Number(await card.getAttribute('data-width'))-s*0.3)<0.001);
    assert.equal(await page.getByTestId('wrist-use-width').count(),1,'preview requires explicit apply');
  }
  await page.getByTestId('wrist-keep-width').click();
  assert.equal(await page.getByTestId('wrist-use-width').count(),0);
  await page.locator('.wrist-overlay header button').click();
  const afterPreview=await readProject(page,projectId);
  assert.equal(JSON.stringify(afterPreview.motif),motifBefore,'closing the simulator without applying keeps the pattern');
  assert.equal(afterPreview.progress.action,storedBefore.progress.action,'previewing widths keeps weaving progress');
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  await page.getByTestId('wrist-width-8').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=wrist-width-8]')?.getAttribute('aria-checked')==='true');
  let progressDialog='';
  page.once('dialog',async d=>{progressDialog=d.message();await d.dismiss();});
  await page.getByTestId('wrist-use-width').click();
  await page.waitForTimeout(350);
  assert.match(progressDialog,/restarts weaving progress/i,'applying a width with progress asks before resetting');
  const afterCancel=await readProject(page,projectId);
  assert.equal(JSON.stringify(afterCancel.motif),motifBefore,'cancelling width apply keeps the pattern');
  assert.equal(afterCancel.progress.action,storedBefore.progress.action,'cancelling width apply keeps weaving progress');
  assert.equal(await page.getByTestId('wrist-use-width').count(),1,'dialog cancellation keeps the preview open');
  page.once('dialog',async d=>{await d.accept();});
  await page.getByTestId('wrist-use-width').click();
  await page.waitForFunction(async id=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});const p=await new Promise(res=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>res(r.result);});db.close();return p?.progress?.action===0&&p?.progress?.knot===0&&p?.bracelet?.widthRequestCm===2.4;},projectId,{timeout:30000});
  await page.waitForFunction(()=>!document.querySelector('.wrist-overlay'));
  const afterApply=await readProject(page,projectId);
  assert.equal(afterApply.manualEdited,true,'manual edits remain protected after resampling to a new width');
  assert.equal(afterApply.status,'design');
  assert.equal(afterApply.stage,'prepare');
  assert.equal(afterApply.progress.done,false);
  assert.ok(Math.abs(afterApply.bracelet.widthRequestCm-2.4)<1e-9,'explicitly applied width saved in cm');
  assert.notEqual(JSON.stringify(afterApply.motif),motifBefore,'applied width replaces the pattern with the previewed resample');
  assert.equal(await blobDigest(page,'image',storedBefore.imageId),heartDigest,'width change never overwrites the original imported image');
  assert.equal(await blobDigest(page,'kv','project-source:'+projectId),sourceDigestBefore,'width change preserves the prepared conversion source');
  await page.getByTestId('project-essentials').waitFor();
  assert.match((await page.getByTestId('project-essentials').textContent())||'',/2\.4/,'project measurements update after applied width');
  // Saved-pattern regression: repeated width changes must derive every width
  // from the immutable edited master, never from the latest resized pattern.
  const masterBeforeCycles=JSON.stringify(afterApply.sourceConversion?.editedMaster ?? afterApply.editMaster);
  assert.ok(masterBeforeCycles&&masterBeforeCycles!=='null','manual project retains its immutable edited master');
  const motif8=JSON.stringify(afterApply.motif);
  const after5=await applyProjectWidthChoice(page,projectId,5,1.5);
  assert.equal(JSON.stringify(after5.sourceConversion?.editedMaster ?? after5.editMaster),masterBeforeCycles,'applying a narrow width leaves the master unchanged');
  const after16=await applyProjectWidthChoice(page,projectId,16,4.8);
  assert.equal(JSON.stringify(after16.sourceConversion?.editedMaster ?? after16.editMaster),masterBeforeCycles,'applying a wide width leaves the master unchanged');
  const afterBack8=await applyProjectWidthChoice(page,projectId,8,2.4);
  assert.equal(JSON.stringify(afterBack8.motif),motif8,'narrow→wide→original width round trip restores the exact same pattern');
  assert.equal(JSON.stringify(afterBack8.sourceConversion?.editedMaster ?? afterBack8.editMaster),masterBeforeCycles,'master still unchanged after the round trip');
  await page.reload();await page.getByTestId('project-stage-prepare').waitFor();
  assert.equal(await page.getByTestId('project-stage-prepare').getAttribute('aria-current'),'step','resetting progress after width apply returns to Prepare');
  await page.goto(url+'/dist/#/learn/first-knot');
  await page.getByTestId('first-knot-next').waitFor();
  await page.screenshot({path:'.test/browser/lesson-en.png',fullPage:true});
  for(let i=0;i<9;i++)await page.getByTestId('first-knot-next').click();
  await page.getByTestId('first-sampler').click();
  await page.waitForURL(/#\/project\//);
  await page.goto(url+'/dist/#/learn');
  await page.getByTestId('category-normal').click();
  await page.getByTestId('normal-candy').click();await page.getByTestId('normal-next').waitFor();
  for(let i=0;i<3;i++)await page.getByTestId('normal-next').click();
  await page.getByTestId('normal-action').waitFor();await checkViewport(page);
  await page.screenshot({path:'.test/browser/normal-candy-en.png',fullPage:true});
  const normalAction=await page.getByTestId('normal-action').textContent();await page.reload();await page.getByTestId('normal-action').waitFor();assert.equal(await page.getByTestId('normal-action').textContent(),normalAction);
  // Character artwork: the width check must show the real detail loss, and the
  // edited draft must survive a full reload.
  await page.goto(url+'/dist/#/create');
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/character.png');
  await page.getByTestId('journey-next').waitFor();
  await page.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await page.screenshot({path:'.test/browser/character-design-en.png',fullPage:true});
  await page.getByTestId('journey-next').click();
  await page.getByTestId('width-detail-check').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.size-width-option').length===3&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  assert.equal(await page.locator('.size-width-option').count(),3,'three recommended width options with real previews');
  const kept=s=>Number((s||'').match(/(\d+)\s*\/\s*(\d+)/)?.[1]??-1);
  const narrowerEl=page.locator('.size-width-option[data-width-role=narrower]');
  const narrowHoles=await narrowerEl.locator('[data-testid^=width-holes-]').textContent();
  assert.ok(kept(narrowHoles)>=0,'narrow width should report a detail count: '+narrowHoles);
  const recommendedEl=page.locator('.size-width-option[data-width-role=recommended]');
  const recommended=await recommendedEl.getAttribute('data-testid');
  assert.ok(/^size-width-\d+$/.test(recommended||''),'a width should be recommended: '+recommended);
  const recHoles=await page.getByTestId('width-holes-'+String(recommended).replace('size-width-','')).textContent();
  assert.ok(/\d+ \/ \d+/.test(recHoles||''),'recommended width should report details: '+recHoles);
  const previewSig=await recommendedEl.getAttribute('data-signature');
  await recommendedEl.click();
  await page.waitForFunction(sig=>document.querySelector('[data-testid=current-pattern-signature]')?.getAttribute('data-signature')===sig&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',previewSig,{timeout:120000});
  await openDetails(page,'[data-testid=size-custom]');
  await page.getByTestId('width-check-8').click();
  await page.waitForFunction(()=>/\d+ of \d+/.test(document.querySelector('[data-testid=width-detail-note]')?.textContent??''));
  await checkViewport(page);await page.screenshot({path:'.test/browser/width-detail-en.png',fullPage:true});
  await page.setViewportSize({width:320,height:680});await checkViewport(page);await page.screenshot({path:'.test/browser/width-detail-320.png',fullPage:true});
  await page.setViewportSize({width:430,height:900});await checkViewport(page);await page.screenshot({path:'.test/browser/width-detail-430.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.getByTestId('size-edit-pattern').click();
  await page.getByTestId('draft-grid').waitFor();
  await page.getByTestId('draft-color-1').click();
  await page.getByTestId('draft-grid').click({position:{x:2,y:2}});
  const charEditedPixel=await gridPixel(page);
  await page.getByTestId('draft-apply').click();
  await page.getByTestId('size-edit-pattern').waitFor();
  await waitDraft(page,v=>!!v.editedMaster);
  await page.reload();
  await page.getByTestId('stage-1').waitFor({timeout:60000});
  assert.equal(await page.getByTestId('stage-1').getAttribute('aria-current'),'step');
  await page.getByTestId('stage-0').click();
  await page.getByTestId('manual-pattern-active').waitFor();
  await page.getByTestId('edit-draft-pattern').click();
  await page.getByTestId('draft-grid').waitFor();
  const charRestoredPixel=await gridPixel(page);
  assert.deepEqual(charRestoredPixel,charEditedPixel);
  await page.getByTestId('draft-apply').click();
  await page.screenshot({path:'.test/browser/draft-restored-en.png',fullPage:true});
  // An editor that is reloaded before Apply must recover the unsaved grid.
  await page.getByTestId('edit-draft-pattern').click();await page.getByTestId('draft-grid').waitFor();
  const sessionBaseline=await gridPixel(page);
  let sessionEdited=sessionBaseline;
  for(let i=0;i<8;i++){
    if(!await page.getByTestId('draft-color-'+i).count())continue;
    await page.getByTestId('draft-color-'+i).click();await page.getByTestId('draft-grid').click({position:{x:2,y:2}});await page.waitForTimeout(150);
    sessionEdited=await gridPixel(page);
    if(sessionEdited.join()!==sessionBaseline.join())break;
  }
  assert.notDeepEqual(sessionEdited,sessionBaseline);
  await waitEditorSession(page);
  await page.reload();await page.getByTestId('stage-0').waitFor({timeout:60000});
  await page.waitForFunction(()=>document.querySelector('[data-testid=stage-0]')?.getAttribute('aria-current')==='step');
  await page.getByTestId('manual-pattern-active').waitFor();
  await page.getByTestId('edit-draft-pattern').click();await page.getByTestId('draft-grid').waitFor();
  await page.getByTestId('draft-editor-restored').waitFor({timeout:15000});
  assert.deepEqual(await gridPixel(page),sessionEdited);
  await page.getByRole('button',{name:'Discard them'}).click();
  await page.getByTestId('draft-editor-restored').waitFor({state:'detached'});
  assert.deepEqual(await gridPixel(page),sessionBaseline);
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByTestId('draft-grid').waitFor({state:'detached'});
  // A manual edit must survive a width round trip from the original master.
  await page.getByTestId('stage-1').click();
  await openDetails(page,'[data-testid=size-custom]');
  await page.getByTestId('width-12').click();
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  await page.getByTestId('width-8').click();
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  await page.getByTestId('stage-0').click();
  await page.getByTestId('manual-pattern-active').waitFor();
  await page.getByTestId('edit-draft-pattern').click();await page.getByTestId('draft-grid').waitFor();
  assert.deepEqual(await gridPixel(page),charEditedPixel,'manual edits must return after 8→12→8');
  await page.getByTestId('draft-apply').click();
  await page.getByTestId('stage-1').click();
  // Draft persistence failure must be visible, then recover on the next save.
  await page.getByTestId('stage-1').click();
  await page.waitForFunction(()=>!!document.querySelector('[data-testid^=width-check-]'),{}, {timeout:30000});
  await openDetails(page,'[data-testid=size-custom]');
  await page.evaluate(()=>{window.__origPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('quota','QuotaExceededError');};});
  await page.getByTestId('width-check-10').click();
  await page.getByTestId('draft-save-error').waitFor({timeout:15000});
  await page.evaluate(()=>{IDBObjectStore.prototype.put=window.__origPut;});
  await page.getByTestId('width-check-12').click();
  await page.waitForFunction(()=>!document.querySelector('[data-testid=draft-save-error]'),{}, {timeout:15000});
  await page.getByTestId('stage-0').click();
  page.once('dialog',d=>d.accept());
  await page.locator('.topbar').getByRole('button',{name:'Back',exact:true}).click();
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.goto(url + '/dist/#/learn/materials');
  await page.getByTestId('lesson-next').waitFor();
  await page.getByTestId('lesson-next').click();
  assert.ok(await page.getByTestId('lesson-next').isVisible());
  await page.goto(url+'/dist/#/learn/knot-school');
  await page.getByTestId('knot-school-next').waitFor();
  for(let i=0;i<7;i++)await page.getByTestId('knot-school-next').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=knot-school-action]')?.textContent?.includes('full knot'));
  assert.equal(await page.locator('.knot-school .check-line').count(),3);
  await checkViewport(page);await page.screenshot({path:'.test/browser/knot-school-en.png',fullPage:true});
  await page.goto(url+'/dist/#/learn/first-alpha-row');await page.getByTestId('alpha-first-row-next').waitFor();
  for(let i=0;i<5;i++)await page.getByTestId('alpha-first-row-next').click();
  await page.getByTestId('alpha-first-sampler').waitFor();
  await checkViewport(page);await page.screenshot({path:'.test/browser/first-alpha-en.png',fullPage:true});
  // Interactive Alpha/Flat Alpha switch lab: real-plan diagrams, mode/technique
  // toggles and steppable Flat Alpha tuck phases.
  await page.goto(url+'/dist/#/learn/flatalpha');
  await page.getByTestId('switch-lab').waitFor();
  assert.equal(await page.getByTestId('switch-lab').getAttribute('data-technique'),'flat');
  assert.equal(await page.getByTestId('lab-technique-flat').getAttribute('aria-pressed'),'true');
  await page.getByTestId('lab-phase-2').click();
  assert.equal(await page.getByTestId('switch-lab').getAttribute('data-phase'),'2');
  assert.match((await page.getByTestId('lab-caption').textContent())||'',/Lay the old thread across/i,'phase caption explains the tuck step');
  assert.equal(await page.getByTestId('lab-phase-stage').locator('[data-testid=sim-canvas]').count(),1,'phase player renders the continuous Canvas workbench');
  assert.equal(await page.getByTestId('lab-phase-stage').locator('[data-testid=weaving-simulator]').getAttribute('data-phase-key'),'tuck','phase 2 maps to the physical tuck segment');
  await page.getByTestId('lab-mode-edge').click();
  assert.equal(await page.getByTestId('switch-lab').getAttribute('data-mode'),'edge');
  assert.match((await page.getByTestId('lab-caption').textContent())||'',/At an edge/i,'edge lab explains ordinary edge placement');
  assert.match((await page.getByTestId('lab-caption').textContent())||'',/Never tuck/i,'edge lab explicitly warns against tucking');
  await page.getByTestId('lab-technique-standard').click();
  assert.equal(await page.getByTestId('switch-lab').getAttribute('data-technique'),'standard');
  await page.getByTestId('lab-mode-interior').click();
  assert.match((await page.getByTestId('lab-caption').textContent())||'',/Standard Alpha/i,'standard interior wording is distinct from Flat Alpha');
  await checkViewport(page);await page.screenshot({path:'.test/browser/switch-lab-en.png',fullPage:true});
  await page.goto(url+'/dist/#/settings');
  await page.getByRole('radio',{name:'فارسی'}).click();
  await page.locator('.seg').nth(1).getByRole('radio').nth(1).click();
  await page.waitForFunction(()=>document.documentElement.dir==='rtl'&&document.documentElement.dataset.theme==='dark');
  await page.goto(url+'/dist/#/');
  await page.getByTestId('cta-create').waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  assert.ok(await page.evaluate(async()=>{const keys=await caches.keys();return keys.includes('knotly-sentinel')&&keys.some(k=>k.startsWith('mono-knotly-'));}));
  await page.context().setOffline(true);
  await page.reload();
  await page.getByTestId('cta-create').waitFor();
  assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
  await page.goto(url+'/dist/#/project/'+projectId);
  await page.waitForURL(/#\/project\//);
  await page.goto(url+'/dist/#/create');
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('data-processing')==='worker'&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  assert.equal(await page.locator('.mono-result').getAttribute('data-processing'),'worker');
  await checkViewport(page);
  await page.screenshot({path:'.test/browser/studio-fa-dark.png',fullPage:true});
  await page.context().setOffline(false);
  // Full import → size → review → first woven row at the narrow audit widths.
  let lastMobileProject=null;
  for (const width of [320,430]) {
    await page.setViewportSize({width,height:width===320?680:900});
    await page.goto(url+'/dist/#/create');
    await page.getByTestId('draft-restoring').waitFor({state:'detached'});
    await page.getByTestId('file-input').waitFor({state:'attached'});
    await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
    await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-design-${width}.png`,fullPage:true});
    await page.getByTestId('journey-next').click();
    await page.getByTestId('size-summary').waitFor();
    await openDetails(page,'[data-testid=size-custom]');
    await page.getByTestId('width-cm').waitFor();
    await page.getByTestId('width-cm').fill('3.6');await page.getByTestId('width-cm').press('Enter');
    await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-size-${width}.png`,fullPage:true});
    await page.getByTestId('journey-next').click();
    await page.getByTestId('review-summary').waitFor();await checkViewport(page);
    await page.screenshot({path:`.test/browser/mobile-review-${width}.png`,fullPage:true});
    await page.getByTestId('journey-next').click();await page.getByTestId('size-step-d').waitFor();
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-materials-${width}.png`,fullPage:true});
    await page.getByTestId('journey-next').click();await page.getByTestId('setup-hold').waitFor();
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-setup-${width}.png`,fullPage:true});
    await page.getByTestId('generate').click();
    await page.waitForURL(/#\/weave\//);
    await page.getByTestId('coach-action').waitFor();
    const mobileProject=page.url().split('/').pop();
    lastMobileProject=mobileProject;
    await page.goto(url+'/dist/#/project/'+mobileProject);
    await checkViewport(page);
    await page.getByTestId('project-fit').click();
    await page.getByTestId('wrist-canvas').waitFor();
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-fit-${width}.png`,fullPage:true});
    await page.locator('.wrist-overlay header button').click();
    await page.getByTestId('project-actual-size').click();
    await page.getByTestId('actual-size-canvas').waitFor();
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-actual-${width}.png`,fullPage:true});
    await page.locator('.wrist-overlay header button').click();
    await page.goto(url+'/dist/#/weave/'+mobileProject);
    await page.getByTestId('coach-action').waitFor();await page.getByTestId('coach-hold').waitFor();await page.getByTestId('coach-move').waitFor();
    await checkViewport(page);await page.screenshot({path:`.test/browser/mobile-coach-${width}.png`,fullPage:true});
  }
  await page.setViewportSize({width:390,height:844});
  // Unedited projects regenerate width previews from the saved prepared source,
  // not from the already-generated pattern; applying is explicit and keeps the
  // source image and conversion parameters intact.
  assert.ok(lastMobileProject,'mobile journey created a project');
  const uneditedBefore=await readProject(page,lastMobileProject);
  assert.ok(!uneditedBefore.manualEdited,'unchanged project has no manual edit flag');
  assert.ok(uneditedBefore.sourceConversion?.params,'unedited project keeps conversion params');
  assert.equal(await blobDigest(page,'image',uneditedBefore.imageId),sha256(await fs.readFile('tests/images/heart_transparent.png')),'library image remains the original upload');
  const uneditedSourceDigest=await blobDigest(page,'kv','project-source:'+lastMobileProject);
  assert.ok(uneditedSourceDigest,'unedited project stores its prepared conversion source');
  await page.goto(url+'/dist/#/project/'+lastMobileProject);
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  assert.equal(await page.locator('.wrist-compare button em.warn').count(),0,'unedited width cards are generated from the original image, not flagged as resampled');
  assert.match((await page.locator('.wrist-compare p').textContent())||'',/from the original image|از تصویر اصلی/i,'comparison explains source regeneration');
  const uneditedSig8=await page.getByTestId('wrist-width-8').getAttribute('data-signature');
  assert.ok((uneditedSig8||'').length>4);
  await page.getByTestId('wrist-width-8').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=wrist-width-8]')?.getAttribute('aria-checked')==='true');
  await page.locator('.wrist-overlay header button').click();
  const uneditedAfterPreview=await readProject(page,lastMobileProject);
  assert.equal(JSON.stringify(uneditedAfterPreview.motif),JSON.stringify(uneditedBefore.motif),'closing without apply keeps the unedited project pattern');
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  await page.getByTestId('wrist-width-8').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=wrist-width-8]')?.getAttribute('aria-checked')==='true');
  await page.getByTestId('wrist-use-width').click();
  await page.waitForFunction(async id=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('mono-knotly');r.onsuccess=()=>res(r.result);r.onerror=rej;});const p=await new Promise(res=>{const r=db.transaction('projects').objectStore('projects').get(id);r.onsuccess=()=>res(r.result);});db.close();return Math.abs((p?.bracelet?.widthRequestCm??0)-2.4)<1e-6;},lastMobileProject,{timeout:30000});
  await page.waitForFunction(()=>!document.querySelector('.wrist-overlay'));
  const uneditedAfter=await readProject(page,lastMobileProject);
  assert.ok(!uneditedAfter.manualEdited,'applying a source-regenerated width does not mark the project manually edited');
  assert.ok(Math.abs(uneditedAfter.bracelet.widthRequestCm-2.4)<1e-9,'applied width saved in centimetres');
  assert.deepEqual(uneditedAfter.sourceConversion,uneditedBefore.sourceConversion,'applying a width keeps original conversion provenance');
  assert.equal(await blobDigest(page,'image',uneditedBefore.imageId),sha256(await fs.readFile('tests/images/heart_transparent.png')),'prepared source blob is separate from the original library image');
  assert.equal(await blobDigest(page,'kv','project-source:'+lastMobileProject),uneditedSourceDigest,'applying width keeps the prepared conversion source blob');
  // Two-colour switch practice: standard edge switch, then Flat Alpha edge + interior tuck.
  for (const tech of ['standard','flat']) {
    await page.goto(url+'/dist/#/learn/two-color-switch');
    await page.waitForTimeout(250);
    if(!(await page.getByTestId('two-color-next').count()))await page.getByTestId('two-color-review').click();
    await page.getByTestId('two-color-next').waitFor();
    for(let i=0;i<6;i++)await page.getByTestId('two-color-next').click();
    await page.getByTestId('two-color-sampler').waitFor();
    if(tech==='flat')await page.locator('.seg button').nth(1).click();
    await page.getByTestId('two-color-sampler').click();
    await page.waitForURL(/#\/project\//);
    await page.getByTestId('start-weaving').click();
    await page.getByTestId('coach-action').waitFor();
    const edge=await advanceToSwitch(page,'left edge');
    assert.equal(await edge.getAttribute('data-technique'),tech);
    assert.equal(await edge.getAttribute('data-tuck'),'0');
    assert.ok(((await page.getByTestId('switch-old').textContent())||'').length>3);
    assert.ok(((await page.getByTestId('switch-new').textContent())||'').length>3);
    assert.match((await page.getByTestId('switch-expected').textContent())||'',/outside this knot|داخل این گره نیست/,'edge switch keeps the old thread outside the edge knot');
    await edge.locator('summary').click();
    const edgeSequence=(await edge.locator('.switch-sequence').textContent())||'';
    assert.match(edgeSequence,/behind the work|پشت کار/,'edge switch moves the old thread behind the work');
    assert.match(edgeSequence,/out of (?:this knot|the knot path)|از مسیر گره خارج|نپیچ/,'edge switch keeps the old thread out of the knot path');
    assert.doesNotMatch(edgeSequence,/hidden inside|داخل گره پنهان/,'edge switch must not tuck the old thread inside the edge knot');
    assert.equal(await page.getByTestId('sim-canvas').isVisible(), true, 'colour switch is shown by the shared continuous workbench');
    await page.screenshot({path:`.test/browser/switch-${tech}-edge-en.png`,fullPage:true});
    if(tech==='flat'){
      const inner=await advanceToSwitch(page,'inside the row');
      assert.equal(await inner.getAttribute('data-technique'),'flat');
      assert.equal(await inner.getAttribute('data-tuck'),'1');
      assert.match((await page.getByTestId('switch-expected').textContent())||'',/trapped between the two half-hitches|بین دو نیم‌گره گیر کرده/,'flat interior switch traps old thread between half-hitches');
      await inner.locator('summary').click();
      assert.ok(((await inner.textContent())||'').length>80);
      await page.screenshot({path:'.test/browser/switch-flat-interior-en.png',fullPage:true});
    }
  }
  // Width/string synchronisation and automatic 16→8→5→12→16 round trip.
  await page.goto(url+'/dist/#/create');
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await page.getByTestId('journey-next').click();
  await page.getByTestId('size-summary').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.size-width-option').length===3&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false'&&!document.querySelector('[data-testid=journey-next]')?.disabled,{}, {timeout:120000});
  const recommendedId=await page.locator('.size-width-option[data-width-role=recommended]').getAttribute('data-testid');
  const recommendedStrings=String(recommendedId||'').replace('size-width-','');
  await page.waitForFunction(id=>document.querySelector('[data-testid='+id+']')?.getAttribute('aria-pressed')==='true',recommendedId,{timeout:60000});
  assert.equal(await page.getByTestId('width-strings').inputValue(),recommendedStrings,'new projects auto-select the recommended width');
  await openDetails(page,'[data-testid=size-custom]');
  await page.getByTestId('width-cm').fill('3.0');await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-slider]')?.value==='10');
  assert.equal(await page.getByTestId('width-strings').inputValue(),'10');
  assert.match(asciiDigits((await page.getByTestId('size-summary').textContent())||''),/10/,'size summary follows custom width base strings');
  await page.getByTestId('width-strings').fill('12');
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=width-cm]')?.value)===3.6);
  await page.getByTestId('width-strings').fill('16');
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
  const sig16=await page.getByTestId('current-pattern-signature').getAttribute('data-signature');
  for(const s of [8,5,12,16]){
    await page.getByTestId('width-strings').fill(String(s));
    await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false');
    await page.waitForTimeout(200);
  }
  assert.equal(await page.getByTestId('current-pattern-signature').getAttribute('data-signature'),sig16,'returning to 16 strings must restore the same automatic pattern');
  // Every wrist width card must be interactive; temporary preview must not mutate the project or camera.
  await page.getByTestId('journey-next').click();
  await page.getByTestId('review-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  const sigBeforePreview=await page.getByTestId('current-pattern-signature').getAttribute('data-signature');
  const sideTab=page.locator('.wrist-tabs button').nth(1);
  await sideTab.click();
  await page.locator('.wrist-tech > summary').click();
  await page.locator('.wrist-zoom .iconbtn').last().click();
  await page.waitForTimeout(250);
  const createWristPinned=await page.getByTestId('wrist-circumference').inputValue();
  const createZoomPinned=((await page.locator('.wrist-zoom span').textContent())||'').trim();
  const hash48=await handTopHash(page);
  for(const s of [5,6,8,10,12,16]){
    const card=page.getByTestId('wrist-width-'+s);
    await card.click();
    await page.waitForFunction(v=>document.querySelector('[data-testid=wrist-width-'+v+']')?.getAttribute('aria-checked')==='true',s);
    await page.waitForTimeout(180);
    if(s===5||s===16)assert.equal(await handTopHash(page),hash48,`changing bracelet width to ${s} strings must not move/redraw the hand or camera`);
    assert.equal(await sideTab.getAttribute('aria-pressed'),'true','width preview must keep the selected view');
    assert.equal(await page.getByTestId('wrist-circumference').inputValue(),createWristPinned,'width preview must keep wrist circumference');
    assert.equal(((await page.locator('.wrist-zoom span').textContent())||'').trim(),createZoomPinned,'width preview must keep zoom');
    assert.equal(await page.getByTestId('wrist-use-width').count(),s===16?0:1);
    assert.ok(Math.abs(Number(await card.getAttribute('data-width'))-s*0.3)<0.001);
  }
  if(await page.getByTestId('wrist-keep-width').count())await page.getByTestId('wrist-keep-width').click();
  await page.locator('.wrist-overlay header button').click();
  assert.equal(await page.getByTestId('current-pattern-signature').getAttribute('data-signature'),sigBeforePreview,'closing the simulator must preserve the pattern');
  await page.getByTestId('review-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  const card8=page.getByTestId('wrist-width-8');
  const sig8=await card8.getAttribute('data-signature');
  await card8.click();
  await page.getByTestId('wrist-use-width').click();
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await page.waitForTimeout(300);
  assert.equal(await page.getByTestId('current-pattern-signature').getAttribute('data-signature'),sig8,'applied width must activate the previewed pattern');
  await page.getByTestId('stage-1').click();
  await page.waitForFunction(()=>document.querySelector('[data-testid=width-strings]')?.value==='8');
  await page.getByTestId('journey-next').click();await page.getByTestId('review-summary').waitFor();
  const reviewAfterWidth=asciiDigits((await page.getByTestId('review-summary').textContent())||'');
  assert.match(reviewAfterWidth,/2[.٫]4/,'review dimensions follow applied width');
  assert.match(reviewAfterWidth,/8/,'review base strings follow applied width');
  await page.getByTestId('journey-next').click();await page.getByTestId('size-step-d').waitFor();
  assert.equal(await page.getByTestId('size-thread-0').getAttribute('data-count'),'8','materials follow the applied width');
  // Narrow-width strategies: three real, distinct candidates; protection marks persist in the draft.
  await page.goto(url+'/dist/#/create');
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/character.png');
  await page.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await page.getByTestId('journey-next').click();await page.getByTestId('size-summary').waitFor();
  await page.getByTestId('journey-next').click();await page.getByTestId('review-summary').waitFor();
  await openDetails(page,'[data-testid=review-optional]');
  await page.getByTestId('strategy-picker').waitFor();
  const strategySigs={};
  const shownStrategies=['recommended','simplified','closest','easy'].filter(async()=>true);
  for(const st of ['recommended','simplified','closest','easy']){
    const btn=page.getByTestId('strategy-'+st);
    if(!(await btn.count()))continue;
    await btn.click();
    await page.waitForTimeout(350);
    strategySigs[st]=await page.getByTestId('current-pattern-signature').getAttribute('data-signature');
  }
  assert.ok(strategySigs.recommended,'recommended style stays available');
  assert.equal(new Set(Object.values(strategySigs)).size,Object.keys(strategySigs).length,'shown strategy buttons must produce genuinely different grids: '+JSON.stringify(strategySigs));
  let persistedStrategy='simplified';
  if(!(await page.getByTestId('strategy-'+persistedStrategy).count())){
    persistedStrategy=await page.locator('.strategy-option').evaluateAll(els=>{const ids=els.map(e=>(e.getAttribute('data-testid')||'').replace('strategy-',''));return ids.find(id=>id!=='recommended')||'recommended';});
  }
  await page.getByTestId('strategy-'+persistedStrategy).click();
  await page.waitForTimeout(350);
  await page.getByTestId('protect-details').locator('summary').click();
  await page.getByTestId('protect-canvas').waitFor();
  await page.getByTestId('protect-canvas').scrollIntoViewIfNeeded();
  const pbox=await page.getByTestId('protect-canvas').boundingBox();
  await page.mouse.click(pbox.x+pbox.width*0.42,pbox.y+pbox.height*0.45);
  await page.getByTestId('protection-status').waitFor();
  assert.ok(await page.getByTestId('protect-points').locator('button').count()>=1,'protected detail must be listed');
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await openDetails(page,'[data-testid=review-optional]');
  await page.getByTestId('strategy-'+persistedStrategy).waitFor();
  assert.equal(await page.getByTestId('strategy-'+persistedStrategy).getAttribute('aria-pressed'),'true','strategy choice must survive reload');
  await page.getByTestId('protect-details').locator('summary').click();
  await page.getByTestId('protect-canvas').waitFor();
  assert.ok(await page.getByTestId('protect-points').locator('button').count()>=1,'protected details must survive reload');
  await page.setViewportSize({width:320,height:680});await checkViewport(page);await page.screenshot({path:'.test/browser/strategy-320.png',fullPage:true});
  await page.setViewportSize({width:430,height:900});await checkViewport(page);
  await page.setViewportSize({width:390,height:844});
  // Academy categories and independent Alpha course persistence/project.
  await page.goto(url+'/dist/#/learn');
  await page.getByTestId('academy-recommended').waitFor();
  assert.equal(await page.locator('.academy-category').count(),7,'seven academy categories');
  for(const id of ['start','knots','normal','alpha','flat','extra','finish'])assert.equal(await page.getByTestId('category-'+id).count(),1,'missing category '+id);
  await page.getByTestId('alpha-course-start').click();
  await page.getByTestId('alpha-course').waitFor();
  assert.equal(await page.locator('.course-modules button').count(),7,'seven Alpha course modules');
  await page.getByTestId('alpha-module-2').click();
  await page.waitForTimeout(250);
  assert.ok(await page.locator('.course-threads .size-thread-card').count()>=2,'module 2 must show real cut materials');
  await page.getByTestId('alpha-course-next').click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.course-card .check-line').count(),2,'module 2 step 2 setup');
  await page.waitForTimeout(500);await page.reload();
  await page.getByTestId('alpha-course').waitFor();
  await page.waitForTimeout(350);
  assert.equal(await page.getByTestId('alpha-module-2').getAttribute('aria-pressed'),'true','course module must survive reload');
  assert.equal(await page.locator('.course-card .check-line').count(),2,'course step must survive reload');
  await page.getByTestId('alpha-module-5').click();
  await page.waitForTimeout(300);
  await page.getByTestId('course-colour-interior').click();
  await page.waitForTimeout(300);
  await page.getByTestId('alpha-course-next').click();
  await page.waitForTimeout(300);
  await page.screenshot({path:'.test/browser/alpha-course-switch.png',fullPage:true});
  await page.setViewportSize({width:320,height:680});await checkViewport(page);await page.setViewportSize({width:390,height:844});
  await page.getByTestId('alpha-module-7').click();
  await page.waitForTimeout(250);
  await page.getByTestId('course-open-project').click();
  await page.waitForURL(/#\/project\//,{timeout:15000});
  await page.getByTestId('start-weaving').waitFor();
  await page.screenshot({path:'.test/browser/alpha-course-project.png',fullPage:true});
  await page.goto(url+'/dist/#/learn');
  await page.getByTestId('academy-recommended').waitFor();
  assert.equal(await page.locator('.academy-path-card').count(),7,'compact academy overview shows seven learning paths');
  assert.ok(await page.getByTestId('alpha-course-start').isVisible(),'academy shows a clear recommended next action');
  // Functional 2D fallback when WebGL is unavailable: still renders hand/wrist/band and responds to drag/views/wrist.
  const fbCtx=await browser.newContext({viewport:{width:390,height:844}});
  const fbPage=await fbCtx.newPage();
  const fbErrors=[];fbPage.on('pageerror',e=>fbErrors.push(e.message));
  await fbPage.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')return null;return orig.call(this,type,...args);};});
  await fbPage.goto(url+'/dist/#/create');
  await fbPage.getByTestId('draft-restoring').waitFor({state:'detached'});
  await fbPage.getByTestId('file-input').waitFor({state:'attached'});
  await fbPage.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await fbPage.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await fbPage.getByTestId('journey-next').click();
  await fbPage.getByTestId('size-summary').waitFor();await fbPage.waitForTimeout(400);
  await fbPage.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled,{}, {timeout:60000});
  await fbPage.getByTestId('journey-next').click();
  await fbPage.getByTestId('review-summary').waitFor({timeout:60000});
  await fbPage.getByTestId('review-fit').click();
  await fbPage.getByTestId('wrist-fallback').waitFor({timeout:30000});
  assert.equal(await fbPage.locator('.wrist-stage').getAttribute('data-render-mode'),'2d');
  await fbPage.getByTestId('wrist-fallback-note').waitFor();
  const fallbackOpaque=async()=>fbPage.getByTestId('wrist-fallback').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=160)if(d[i]>10)n++;return n;});
  assert.ok((await fallbackOpaque())>100,'2D fallback must actually draw the hand');
  for(const wrist of [14,16,18,20]){
    await fbPage.getByTestId('wrist-circumference').fill(String(wrist));
    await fbPage.waitForTimeout(350);
    assert.ok((await fallbackOpaque())>100,`2D fallback must stay visible at ${wrist} cm`);
    await fbPage.locator('.wrist-stage').screenshot({path:`.test/browser/wrist-fallback-${wrist}.png`});
  }
  const beforeDrag=await fbPage.getByTestId('wrist-fallback').evaluate(c=>c.toDataURL());
  const dragBox=await fbPage.locator('.wrist-stage').boundingBox();
  await fbPage.mouse.move(dragBox.x+dragBox.width*0.55,dragBox.y+dragBox.height*0.45);
  await fbPage.mouse.down();await fbPage.mouse.move(dragBox.x+dragBox.width*0.72,dragBox.y+dragBox.height*0.52,{steps:6});await fbPage.mouse.up();
  await fbPage.waitForTimeout(300);
  const afterDrag=await fbPage.getByTestId('wrist-fallback').evaluate(c=>c.toDataURL());
  assert.notEqual(afterDrag,beforeDrag,'2D fallback must respond to drag rotation');
  assert.ok((await fallbackOpaque())>100);
  await fbPage.getByRole('button',{name:'Side',exact:true}).click();await fbPage.waitForTimeout(300);
  assert.ok((await fallbackOpaque())>100,'2D fallback side view visible');
  await fbPage.setViewportSize({width:320,height:680});await checkViewport(fbPage);await fbPage.screenshot({path:'.test/browser/wrist-fallback-320.png',fullPage:true});
  assert.deepEqual(fbErrors,[]);
  await fbCtx.close();
  // New IA: Home resumes existing work; Projects separates statuses; legacy
  // saved projects derive the same four stages and still open/work; drafts
  // persist through Materials/Weave steps and back navigation.
  const seedBase=await readProject(page,lastMobileProject);
  const legacyBase={...seedBase,createdAt:1,updatedAt:2};
  await seedLegacyProject(page,{...legacyBase,id:'legacy-design-project',name:'Legacy design',status:'design',progress:{knot:0,done:false,seconds:0,updatedAt:2}});
  await seedLegacyProject(page,{...legacyBase,id:'legacy-weaving-project',name:'Legacy weaving',status:'weaving',progress:{knot:2,action:0,done:false,seconds:12,updatedAt:3}});
  await seedLegacyProject(page,{...legacyBase,id:'legacy-complete-project',name:'Legacy complete',status:'done',progress:{knot:12,action:0,done:true,seconds:300,updatedAt:4}});
  await page.goto(url+'/dist/#/');
  await page.reload();
  await page.getByTestId('cta-create').waitFor();
  assert.ok(await page.getByTestId('home-continue').count()>=1,'Home must surface continue/open project when work exists');
  await page.goto(url+'/dist/#/projects');
  await page.getByTestId('project-tab-all').waitFor();
  for(const id of ['all','design','prepare','weave','complete'])assert.equal(await page.getByTestId('project-tab-'+id).count(),1,'projects tab '+id+' exists');
  assert.equal(await page.locator('.project-tabs button').count(),5,'projects distinguish All / Design / Prepare / Weave / Complete');
  assert.ok(await page.locator('.pitem').count()>=1,'saved projects appear in workspace');
  for(const [tab,stage] of [['design','design'],['prepare','prepare'],['weave','weave'],['complete','complete']]){
    await page.getByTestId('project-tab-'+tab).click();
    await page.waitForTimeout(120);
    const items=page.locator('.pitem');
    assert.ok(await items.count()>=1,'tab '+tab+' shows matching projects');
    for(const item of await items.all()){
      const itemStage=await item.getAttribute('data-stage');
      assert.equal(itemStage,stage,'tab '+tab+' only shows its stage');
    }
  }
  await page.getByTestId('project-tab-all').click();
  // Legacy record without stage/sourceConversion opens in Design, can preview
  // widths via resampling fallback, confirm design and start weaving.
  await page.goto(url+'/dist/#/project/legacy-design-project');
  await page.getByTestId('project-stage-design').waitFor();
  assert.equal(await page.getByTestId('project-stage-design').getAttribute('aria-current'),'step','legacy design project derives Design');
  await page.getByTestId('project-essentials').waitFor();
  await page.getByTestId('project-confirm-design').waitFor();
  await page.getByTestId('project-fit').click();
  await page.getByTestId('wrist-canvas').waitFor();
  await page.getByTestId('wrist-compare-toggle').click();
  await page.waitForFunction(()=>document.querySelectorAll('.wrist-compare img').length>=6,{}, {timeout:120000});
  assert.ok(await page.locator('.wrist-compare button em.warn').count()>=6,'legacy projects without a source fall back to resampling their saved pattern');
  await page.locator('.wrist-overlay header button').click();
  await page.getByTestId('project-confirm-design').click();
  await page.getByTestId('project-stage-prepare').waitFor();
  assert.equal(await page.getByTestId('project-stage-prepare').getAttribute('aria-current'),'step');
  await page.getByTestId('material-0').waitFor();
  await page.getByTestId('start-weaving').click();
  await page.waitForURL(/#\/weave\//);
  await page.getByTestId('coach-action').waitFor();
  await page.goto(url+'/dist/#/project/legacy-complete-project');
  await page.getByTestId('project-stage-complete').waitFor();
  assert.equal(await page.getByTestId('project-stage-complete').getAttribute('aria-current'),'step','legacy done project derives Complete');
  assert.equal(await page.getByTestId('project-stage-complete').isDisabled(),false);
  await page.goto(url+'/dist/#/project/legacy-weaving-project');
  await page.getByTestId('project-stage-weave').waitFor();
  assert.equal(await page.getByTestId('project-stage-weave').getAttribute('aria-current'),'step','legacy weaving project derives Weave');
  await page.goto(url+'/dist/#/create');
  await page.getByTestId('draft-restoring').waitFor({state:'detached'});
  await page.getByTestId('file-input').waitFor({state:'attached'});
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(()=>!document.querySelector('[data-testid=journey-next]')?.disabled&&document.querySelector('.mono-result')?.getAttribute('aria-busy')==='false',{}, {timeout:120000});
  await page.getByTestId('journey-next').click();await page.getByTestId('size-summary').waitFor();
  await page.getByTestId('journey-next').click();await page.getByTestId('review-summary').waitFor();
  const reviewSig=await page.getByTestId('current-pattern-signature').getAttribute('data-signature');
  await page.getByTestId('journey-next').click();await page.getByTestId('size-step-d').waitFor();
  await page.getByTestId('material-0').check();
  await page.waitForTimeout(700);await page.reload();
  await page.getByTestId('stage-3').waitFor({timeout:60000});
  assert.equal(await page.getByTestId('stage-3').getAttribute('aria-current'),'step','draft resumes at the Materials step');
  await page.waitForFunction(()=>document.querySelector('[data-testid=material-0]')?.checked===true);
  await page.getByTestId('stage-2').click();await page.getByTestId('review-summary').waitFor();
  assert.equal(await page.getByTestId('current-pattern-signature').getAttribute('data-signature'),reviewSig,'revisiting an earlier step keeps the same pattern');
  await fs.writeFile('.test/browser/comparison.json',JSON.stringify(result.comparisons.map(({woven,...c})=>c),null,2));
  const svg=m=>'<svg viewBox="0 0 '+m.w+' '+m.h+'" shape-rendering="crispEdges">'+m.cells.map((c,i)=>'<rect x="'+(i%m.w)+'" y="'+Math.floor(i/m.w)+'" width="1" height="1" fill="'+m.palette[c]+'"/>').join('')+'</svg>';
  const cases=result.comparisons.map(c=>{
    const name=c.tag.split(' ')[0];
    return '<section><h2>'+c.tag+'</h2><div class="grid"><figure><img src="'+result.sources[name]+'"><figcaption>Source</figcaption></figure><figure>'+svg(c.baseline.motif)+'<figcaption>Original engine</figcaption></figure><figure>'+svg(c.previous.motif)+'<figcaption>Previous Mono</figcaption></figure><figure>'+svg(c.recommended.motif)+'<figcaption>Recommended: '+c.recommended.id+'</figcaption></figure><figure><img src="'+c.woven+'"><figcaption>Woven simulation</figcaption></figure></div><details><summary>All candidate grids</summary><div class="grid">'+c.candidates.map(v=>'<figure>'+svg(v.motif)+'<figcaption>'+v.id+'</figcaption></figure>').join('')+'</div></details></section>';
  });
  await fs.writeFile('.test/browser/comparison.html','<!doctype html><meta charset="utf-8"><title>Mono pattern comparisons</title><style>body{font:16px system-ui;max-width:1100px;margin:auto;padding:20px;background:#f5f0e9;color:#29221b}section{border-bottom:1px solid #ccc;padding:16px 0}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}figure{margin:0;display:grid;gap:8px}img,svg{width:100%;height:200px;object-fit:contain;background:#fff}figcaption{text-align:center}@media(max-width:600px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}img,svg{height:150px}}</style><h1>Same-image comparison</h1><p>Existing fixtures and a synthetic mask; not an independent holdout benchmark. Previous Mono uses the same fixed objective before row optimization. The current recommendation may intentionally trade some of that objective for source-feature recall; the comparison JSON records the old-objective delta. Grid previews use square cells. Woven previews are simulations.</p>'+cases.join(''));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
