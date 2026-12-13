// Reproducible conversion benchmark runner. Writes results.json, comparison.html
// and every inspected PNG under .test/bench/.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';

await fs.mkdir('.test/bench', { recursive: true });
await build({ entryPoints: ['tests/benchmark.ts'], bundle: true, format: 'esm', outfile: '.test/bench/bench.js', logLevel: 'warning' });
await fs.writeFile('.test/bench/index.html', '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#222}</style><script type="module" src="./bench.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5176'], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
try {
  const url = 'http://127.0.0.1:5176';
  for (let i = 0; i < 60; i++) { try { if ((await fetch(url + '/.test/bench/index.html')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  await page.goto(url + '/.test/bench/index.html');
  await page.waitForFunction(() => window.__bench != null, {}, { timeout: 240000 });
  const bench = await page.evaluate(() => window.__bench);
  if (bench.error) throw new Error(bench.error);
  console.log('SOURCE_DETAILS', JSON.stringify(Object.fromEntries(Object.entries(bench.sources).map(([k,v])=>[k,{holes:v.details?.holes,marks:v.details?.marks,uncertain:v.details?.uncertain,detected:v.details?.detected,features:v.details?.features?.map(f=>[f.kind,Number(f.nx.toFixed(2)),Number(f.ny.toFixed(2)),f.color])}]))));
  const write = async (name, dataUrl) => fs.writeFile(`.test/bench/${name}`, Buffer.from(dataUrl.split(',')[1], 'base64'));
  for (const [name, s] of Object.entries(bench.sources)) await write(`src-${name.replace(/\.[a-z]+$/, '')}.png`, s.thumb);
  const saved = [];
  for (const row of bench.rows) {
    if (!row.candidates || row.error) { saved.push({ ...row, candidates: [], previews: {} }); continue; }
    const keep = ['baseline', 'previous', 'recommended', 'topology'].map((k) => row[k]).filter(Boolean);
    const ids = [...new Set(keep.map((c) => c.id))];
    const previews = {};
    for (const c of row.candidates) {
      if (!ids.includes(c.id)) continue;
      const m = c.preview;
      const dataUrl = await page.evaluate((mo) => {
        const cell = 12, cv = document.createElement('canvas');
        cv.width = mo.w * cell; cv.height = mo.h * cell;
        const x = cv.getContext('2d');
        for (let y = 0; y < mo.h; y++) for (let X = 0; X < mo.w; X++) { x.fillStyle = mo.palette[mo.cells[y * mo.w + X]]; x.fillRect(X * cell, y * cell, cell, cell); }
        return cv.toDataURL();
      }, m);
      const file = `${row.name.replace(/\.[a-z]+$/, '')}-s${row.strings}-${c.id.replace(/[^a-z0-9]+/gi, '_')}.png`;
      await write(file, dataUrl);
      previews[c.id] = file;
    }
    saved.push({ ...row, previews, candidates: row.candidates.map(({ preview, ...c }) => c) });
  }
  await fs.writeFile('.test/bench/results.json', JSON.stringify(saved, null, 2));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sections = saved.map((row) => {
    if (row.error) return `<section><h2>${esc(row.name)} s${row.strings}</h2><p class="bad">${esc(row.error)}</p></section>`;
    const figures = ['baseline', 'previous', 'recommended', 'topology'].map((k) => {
      const c = row[k]; if (!c) return '';
      return `<figure><img src="${row.previews[c.id]}"><figcaption><b>${esc(k)}</b><br>${esc(c.id)}<br>${c.error} error · ${c.details} details · ${c.iou} IoU · probes ${c.probes}</figcaption></figure>`;
    }).join('');
    return `<section><h2>${esc(row.name)} — ${row.strings} base strings (${(row.strings * 0.3).toFixed(1)} cm)</h2><div class="grid"><figure><img src="src-${esc(row.name.replace(/\.[a-z]+$/, ''))}.png"><figcaption>Source</figcaption></figure>${figures}</div><details><summary>All candidates</summary><table><tr><th>id</th><th>error</th><th>edge</th><th>complexity</th><th>details</th><th>IoU</th><th>probes</th><th>feature loss</th><th>silhouette loss</th></tr>${row.candidates.map((c) => `<tr><td>${esc(c.id)}</td><td>${c.error}</td><td>${c.edge}</td><td>${c.complexity}</td><td>${c.details}</td><td>${c.iou}</td><td>${c.probes}</td><td>${c.featureLoss ?? ''}</td><td>${c.silhouetteLoss ?? ''}</td></tr>`).join('')}</table></details></section>`;
  }).join('');
  await fs.writeFile('.test/bench/comparison.html', `<!doctype html><meta charset="utf-8"><title>Mono conversion benchmark</title><style>body{font:15px system-ui;max-width:1200px;margin:auto;padding:20px;background:#f5f0e9;color:#29221b}section{border-bottom:1px solid #ccc;padding:18px 0}.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}figure{margin:0;display:grid;gap:6px}img{width:100%;height:190px;object-fit:contain;background:#fff;image-rendering:pixelated}figcaption{font-size:.78rem;text-align:center;line-height:1.4}table{border-collapse:collapse;margin-top:10px;font-size:.75rem}td,th{border:1px solid #bbb;padding:3px 5px}details{margin-top:10px}.bad{color:#a12}@media(max-width:700px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}img{height:150px}}</style><h1>Conversion benchmark: original vs previous ranking vs detail-safe</h1><p>All candidates use the same source, frame, dimensions and colour budget. The synthetic fixtures are not an independent holdout set. “Details” counts enclosed holes plus small enclosed marks; IoU is a coarse silhouette overlap, not a human recognizability score. Inspect the images; lower error is not automatically a better bracelet.</p>${sections}`);
  console.log('source                strings  baseline details/IoU  previous details/IoU  recommended details/IoU  topology details/IoU');
  for (const row of saved) {
    if (row.error) { console.log(`${row.name} s${row.strings}: ERROR ${row.error}`); continue; }
    const fmt = (c) => c ? `${c.id} ${c.details}/${c.iou} (${c.probes})` : '-';
    console.log(`${row.name.padEnd(20)} ${String(row.strings).padEnd(7)} ${fmt(row.base).padEnd(22)} ${fmt(row.prev).padEnd(22)} ${fmt(row.rec).padEnd(24)} ${fmt(row.topo)}`);
  }
  console.log('Wrote .test/bench/results.json and .test/bench/comparison.html');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
