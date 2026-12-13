// Runs the independent holdout conversion report. Nothing in this script
// changes candidate ranking; it only records what the current engine produces.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';

await fs.mkdir('.test/holdout', { recursive: true });
await build({ entryPoints: ['tests/holdout.ts'], bundle: true, format: 'esm', outfile: '.test/holdout/holdout.js', logLevel: 'warning' });
await fs.writeFile('.test/holdout/index.html', '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#222}</style><script type="module" src="./holdout.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5177'], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
try {
  const url = 'http://127.0.0.1:5177';
  for (let i = 0; i < 60; i++) { try { if ((await fetch(url + '/.test/holdout/index.html')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  await page.goto(url + '/.test/holdout/index.html');
  await page.waitForFunction(() => window.__holdout != null, {}, { timeout: 240000 });
  const holdout = await page.evaluate(() => window.__holdout);
  const write = async (name, dataUrl) => fs.writeFile(`.test/holdout/${name}`, Buffer.from(dataUrl.split(',')[1], 'base64'));
  for (const [name, s] of Object.entries(holdout.sources)) {
    await write(`src-${name.replace(/\.[a-z]+$/, '')}.png`, s.thumb);
    const d = s.details;
    console.log(`SOURCE ${name}: features=${d.features.length} holes=${d.holes} marks=${d.marks} detected=${d.detected} uncertain=${d.uncertain} colours=${s.profile.suggestedColors}`);
  }
  const saved = [];
  for (const row of holdout.rows) {
    if (!row.candidates || row.error) { saved.push({ ...row, candidates: [], previews: {} }); continue; }
    const keep = ['recommended', 'topology'].map((k) => row[k]).filter(Boolean);
    const previews = {};
    for (const c of keep) {
      const dataUrl = await page.evaluate((m) => {
        const cell = 12, cv = document.createElement('canvas');
        cv.width = m.w * cell; cv.height = m.h * cell;
        const x = cv.getContext('2d');
        for (let y = 0; y < m.h; y++) for (let X = 0; X < m.w; X++) { x.fillStyle = m.palette[m.cells[y * m.w + X]]; x.fillRect(X * cell, y * cell, cell, cell); }
        return cv.toDataURL();
      }, c.preview);
      const file = `${row.name.replace(/\.[a-z]+$/, '')}-s${row.strings}-${c.id.replace(/[^a-z0-9]+/gi, '_')}.png`;
      await write(file, dataUrl);
      previews[c.id] = file;
    }
    saved.push({ ...row, previews, candidates: row.candidates.map(({ preview, ...c }) => c) });
  }
  await fs.writeFile('.test/holdout/results.json', JSON.stringify(saved, null, 2));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sections = saved.map((row) => {
    if (row.error) return `<section><h2>${esc(row.name)} s${row.strings}</h2><p class="bad">${esc(row.error)}</p></section>`;
    const figures = ['recommended', 'topology'].map((k) => {
      const c = row[k]; if (!c) return '';
      return `<figure><img src="${row.previews[c.id]}"><figcaption><b>${esc(k)}</b><br>${esc(c.id)}<br>${c.error} error · ${c.details} details · ${c.iou} IoU · feature recall ${c.featureRecall === null ? '—' : c.featureRecall}</figcaption></figure>`;
    }).join('');
    return `<section><h2>${esc(row.name)} — ${row.strings} base strings (${(row.strings * 0.3).toFixed(1)} cm)</h2><div class="grid"><figure><img src="src-${esc(row.name.replace(/\.[a-z]+$/, ''))}.png"><figcaption>Source</figcaption></figure>${figures}</div><details><summary>All candidates</summary><table><tr><th>id</th><th>error</th><th>edge</th><th>complexity</th><th>details</th><th>IoU</th><th>feature recall</th><th>feature loss</th><th>silhouette loss</th></tr>${row.candidates.map((c) => `<tr><td>${esc(c.id)}</td><td>${c.error}</td><td>${c.edge}</td><td>${c.complexity}</td><td>${c.details}</td><td>${c.iou}</td><td>${c.featureRecall === null ? '—' : c.featureRecall}</td><td>${c.featureLoss ?? ''}</td><td>${c.silhouetteLoss ?? ''}</td></tr>`).join('')}</table></details></section>`;
  }).join('');
  await fs.writeFile('.test/holdout/comparison.html', `<!doctype html><meta charset="utf-8"><title>Mono independent holdout</title><style>body{font:15px system-ui;max-width:1200px;margin:auto;padding:20px;background:#f5f0e9;color:#29221b}section{border-bottom:1px solid #ccc;padding:18px 0}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}figure{margin:0;display:grid;gap:6px}img{width:100%;height:190px;object-fit:contain;background:#fff;image-rendering:pixelated}figcaption{font-size:.78rem;text-align:center;line-height:1.4}table{border-collapse:collapse;margin-top:10px;font-size:.75rem}td,th{border:1px solid #bbb;padding:3px 5px}details{margin-top:10px}.bad{color:#a12}@media(max-width:700px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}img{height:150px}}</style><h1>Independent holdout: detail-safe conversion</h1><p>These five licensed images were not used to tune the engine. Feature recall compares the converted knot grid with features detected independently on the source. IoU is coarse silhouette overlap. Inspect the images; no numeric score proves subjective recognizability. Woven output is a simulation.</p>${sections}`);
  console.log('name                     strings  recommended (details/IoU/recall)          topology (details/IoU/recall)');
  for (const row of saved) {
    if (row.error) { console.log(`${row.name} s${row.strings}: ERROR ${row.error}`); continue; }
    const fmt = (c) => c ? `${c.id} ${c.details}/${c.iou}/${c.featureRecall === null ? '—' : c.featureRecall}` : '-';
    console.log(`${row.name.padEnd(24)} ${String(row.strings).padEnd(8)} ${fmt(row.recommended).padEnd(40)} ${fmt(row.topology)}`);
  }
  console.log('Wrote .test/holdout/results.json and comparison.html');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
