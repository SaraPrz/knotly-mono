import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

await fs.mkdir('.test/browser', { recursive: true });
await build({ entryPoints: ['tests/browser.ts'], bundle: true, format: 'esm', outfile: '.test/browser/test.js' });
await fs.cp('tests/images', '.test/browser/images', { recursive: true });
await fs.writeFile('.test/browser/index.html', '<!doctype html><meta charset="utf-8"><script type="module" src="./test.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5173'], { stdio: 'inherit' });
let browser;
try {
  const url = 'http://127.0.0.1:5173';
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url + '/.test/browser/index.html')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + '/.test/browser/index.html');
  await page.waitForFunction(() => window.__results !== null && window.__results !== undefined, { }, { timeout: 180000 });
  const result = await page.evaluate(() => window.__results);
  console.log(JSON.stringify({cases:result.cases,failures:result.failures,comparisons:result.comparisons?.map(({tag,baseline,recommended,candidates})=>({tag,baseline:{...baseline,motif:undefined},recommended:{...recommended,motif:undefined},candidates:candidates.map(c=>({...c,motif:undefined}))}))}, null, 2));
  assert.ok(!result.error, result.error);
  assert.deepEqual(result.failures, []);
  assert.ok(result.cases >= 165);
  assert.deepEqual(errors, []);
  await page.evaluate(()=>caches.open('knotly-sentinel'));
  await page.goto(url + '/dist/');
  await page.getByTestId('cta-create').waitFor();
  await page.getByTestId('cta-create').click();
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.getByTestId('generate').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-testid=generate]')?.disabled);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.getByTestId('candidate-recommended').waitFor();
  assert.equal(await page.locator('.mono-result').getAttribute('data-processing'),'worker');
  await page.getByTestId('adjust-pattern').click();
  await page.getByTestId('candidate-baseline').click();
  await page.getByTestId('candidate-recommended').click();
  await page.getByTestId('adjust-pattern').click();
  await page.getByTestId('generate').click();
  await page.waitForURL(/#\/project\//);
  const projectId=page.url().split('/').pop();
  await page.goto(url+'/dist/#/weave/'+projectId);
  await page.getByTestId('coach-action').waitFor();
  const firstAction=await page.getByTestId('coach-action').textContent();
  await page.getByTestId('next-knot').click();
  assert.notEqual(await page.getByTestId('coach-action').textContent(),firstAction);
  await page.goto(url + '/dist/#/learn/materials');
  await page.getByTestId('lesson-next').waitFor();
  await page.getByTestId('lesson-next').click();
  assert.ok(await page.getByTestId('lesson-next').isVisible());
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
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.getByTestId('candidate-recommended').waitFor();
  assert.equal(await page.locator('.mono-result').getAttribute('data-processing'),'worker');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.context().setOffline(false);
  await fs.writeFile('.test/browser/comparison.json',JSON.stringify(result.comparisons.map(({woven,...c})=>c),null,2));
  const svg=m=>'<svg viewBox="0 0 '+m.w+' '+m.h+'" shape-rendering="crispEdges">'+m.cells.map((c,i)=>'<rect x="'+(i%m.w)+'" y="'+Math.floor(i/m.w)+'" width="1" height="1" fill="'+m.palette[c]+'"/>').join('')+'</svg>';
  const cases=result.comparisons.map(c=>{
    const name=c.tag.split(' ')[0];
    return '<section><h2>'+c.tag+'</h2><div class="grid"><figure><img src="'+result.sources[name]+'"><figcaption>Source</figcaption></figure><figure>'+svg(c.baseline.motif)+'<figcaption>Original engine</figcaption></figure><figure>'+svg(c.recommended.motif)+'<figcaption>Recommended: '+c.recommended.id+'</figcaption></figure><figure><img src="'+c.woven+'"><figcaption>Woven simulation</figcaption></figure></div><details><summary>All candidate grids</summary><div class="grid">'+c.candidates.map(v=>'<figure>'+svg(v.motif)+'<figcaption>'+v.id+'</figcaption></figure>').join('')+'</div></details></section>';
  });
  await fs.writeFile('.test/browser/comparison.html','<!doctype html><meta charset="utf-8"><title>Mono pattern comparisons</title><style>body{font:16px system-ui;max-width:1100px;margin:auto;padding:20px;background:#f5f0e9;color:#29221b}section{border-bottom:1px solid #ccc;padding:16px 0}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}figure{margin:0;display:grid;gap:8px}img,svg{width:100%;height:200px;object-fit:contain;background:#fff}figcaption{text-align:center}@media(max-width:600px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}img,svg{height:150px}}</style><h1>Same-image comparison</h1><p>Existing fixtures and a synthetic mask; not an independent holdout benchmark. Grid previews use square cells. Woven previews are simulations.</p>'+cases.join(''));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
