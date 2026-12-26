// Runs the narrow-width visual audit and writes row PNGs, results.json, and a
// contact-sheet HTML under .test/pattern-audit/.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';

await fs.mkdir('.test/pattern-audit', { recursive: true });
await build({ entryPoints: ['tests/pattern-audit.ts'], bundle: true, format: 'esm', outfile: '.test/pattern-audit/audit.js', logLevel: 'warning' });
await fs.writeFile('.test/pattern-audit/index.html', '<!doctype html><meta charset="utf-8"><script type="module" src="./audit.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5179'], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
try {
  const url = 'http://127.0.0.1:5179';
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url + '/.test/pattern-audit/index.html')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  await page.goto(url + '/.test/pattern-audit/index.html');
  await page.waitForFunction(() => window.__patternAudit != null, {}, { timeout: 480000 });
  const audit = await page.evaluate(() => window.__patternAudit);
  const rows = [];
  for (const row of audit.rows) {
    if (row.error) { rows.push(row); continue; }
    const file = `${row.source}-${row.widthCm}cm.png`;
    const { rowImage, candidates, ...rest } = row;
    await fs.writeFile(`.test/pattern-audit/${file}`, Buffer.from(rowImage.split(',')[1], 'base64'));
    rows.push({ ...rest, file, candidates });
  }
  await fs.writeFile('.test/pattern-audit/results.json', JSON.stringify({ sources: Object.fromEntries(Object.entries(audit.sources).map(([k, v]) => [k, { category: v.category, profile: v.profile }])), rows }, null, 2));
  const sections = rows.filter((r) => !r.error).map((r) => `<section><h2>${r.source} · ${r.widthCm} cm · ${r.strings} base strings · ${r.w}×${r.h} cells <small>${r.category} · source features ${r.sourceDetails} · distinct styles shown ${r.distinct}/4</small></h2><img src="${r.file}"></section>`).join('');
  await fs.writeFile('.test/pattern-audit/comparison.html', `<!doctype html><meta charset="utf-8"><title>Narrow-width pattern audit</title><style>body{font:14px system-ui;max-width:1360px;margin:auto;padding:18px;background:#f5f0e9;color:#29221b}section{margin:18px 0;border-bottom:1px solid #ccc;padding-bottom:12px}h2{font-size:16px}small{font-weight:400;color:#666}img{max-width:100%;display:block;border:1px solid #ddd}</style><h1>Narrow-width pattern audit — standard calibration</h1><p>Widths 1.5, 1.8, 2.4, 3.0, 3.6 cm at 0.30 cm knot width. Every candidate uses the same requested grid. Metrics are geometric aids; visual inspection of the rendered grids is required.</p>${sections}`);
  const ok = rows.filter((r) => !r.error);
  console.log(`Rows: ${ok.length}/${rows.length}`);
  const counts = {};
  for (const r of ok) counts[r.distinct] = (counts[r.distinct] || 0) + 1;
  console.log(`Distinct-style counts (forced distinctness removed): ${JSON.stringify(counts)}`);
  if (ok.length !== rows.length) throw new Error('pattern audit had row errors');
  for (const r of ok) {
    const rec = r.candidates[0];
    if (!rec || rec.error === 'missing') throw new Error(`${r.source} ${r.widthCm}cm has no recommended pattern`);
    if (typeof rec.qualityScore === 'number') {
      for (const other of r.candidates.slice(1)) {
        if (!other || other.error === 'missing' || other.id === rec.id || other.cells === rec.cells) continue;
        if (typeof other.qualityScore === 'number' && rec.qualityScore > other.qualityScore + 1e-6) {
          throw new Error(`${r.source} ${r.widthCm}cm recommended ${rec.id} (${rec.qualityScore}) is weaker than ${other.id} (${other.qualityScore})`);
        }
      }
    }
  }
  for (const r of ok) {
    const limit = audit.sources[r.source].profile.suggestedColors;
    for (const c of r.candidates) {
      if (c.w !== r.w || c.h !== r.h) throw new Error(`${r.source} ${r.widthCm}cm candidate ${c.role} changed grid dimensions`);
      if (c.colors > limit) throw new Error(`${r.source} ${r.widthCm}cm candidate ${c.role} exceeded palette budget ${c.colors}>${limit}`);
    }
  }
  const at = (source, widthCm) => ok.find((r) => r.source === source && r.widthCm === widthCm);
  if (!ok.some((r) => r.distinct < 4)) throw new Error('forced four-way distinctness is still active; inferior styles should not be invented');
  const mushroom36 = at('mushroom_flat', 3.6);
  if (!mushroom36 || mushroom36.w / mushroom36.h < 1.4) throw new Error('uniform background margins were not cropped to subject proportions at 3.6 cm');
  const heart = at('heart_transparent', 2.4);
  if (!heart?.candidates[0].palette.some((h) => h.toLowerCase() === '#fce9ee' || h.toLowerCase() === '#fbe2e9') || heart.candidates[0].details < 1) throw new Error('heart highlight/negative space lost at 2.4 cm');
  if ((at('small_eyes', 2.4)?.candidates[0].details ?? 0) < 2) throw new Error('small_eyes did not preserve both eyes at 2.4 cm');
  if ((at('small_eyes', 1.8)?.candidates[0].details ?? 0) < 2) throw new Error('small_eyes did not preserve a symmetric pair of eyes at 1.8 cm');
  if ((at('character', 3.0)?.candidates[0].details ?? 0) < 2) throw new Error('character did not preserve both eyes at 3.0 cm');
  if ((at('char_transparent', 3.0)?.candidates[0].details ?? 0) < 2) throw new Error('transparent character lost its symmetric pair of eyes at 3.0 cm');
  if ((at('char_transparent', 3.6)?.candidates[0].details ?? 0) < 2) throw new Error('transparent character lost its symmetric pair of eyes at 3.6 cm');
  // A synthetic/replaced background must not swallow a major foreground colour.
  const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  for (const row of ok.filter((r) => r.source === 'char_transparent')) {
    const pal = row.candidates[0].palette;
    for (const fg of pal.slice(1)) {
      const d = Math.hypot(...rgb(fg).map((v, i) => v - rgb(pal[0])[i]));
      if (d < 60) throw new Error(`char_transparent ${row.widthCm}cm foreground ${fg} disappears into synthetic background ${pal[0]} (RGB distance ${d.toFixed(0)})`);
    }
  }
  if ((at('mushroom_flat', 3.6)?.candidates[0].colors ?? 0) < 5 || (at('mushroom_flat', 3.6)?.candidates[0].details ?? 0) < 1) throw new Error('low-contrast flat illustration did not recover pale house/fill colours at 3.6 cm');
  if ((at('logo_ring', 2.4)?.candidates[0].featureRecall ?? 0) < 1) throw new Error('logo star feature lost at 2.4 cm');
  if ((at('holdout_logo', 2.4)?.candidates[0].featureRecall ?? 0) < 0) throw new Error('holdout audit missing');
  const silhouetteSymmetry = (row) => {
    const m = row.candidates[0];
    const cells = m.cells.split(',').map(Number);
    let same = 0, total = 0;
    for (let y = 0; y < row.h; y++) for (let x = 0; x < Math.floor(row.w / 2); x++) {
      const a = cells[y * row.w + x] !== 0, b = cells[y * row.w + (row.w - 1 - x)] !== 0;
      if (!a && !b) continue;
      total++;
      if (a === b) same++;
    }
    return total ? same / total : 1;
  };
  for (const [src, w] of [['small_eyes', 2.4], ['character', 3.0], ['char_transparent', 3.0]]) {
    const row = at(src, w);
    if (!row || silhouetteSymmetry(row) < 0.95) throw new Error(`${src} ${w}cm silhouette became asymmetric (${row ? silhouetteSymmetry(row).toFixed(2) : 'missing'})`);
  }
  // Symmetric synthetic characters must stay symmetric at every tested width.
  for (const src of ['small_eyes', 'character', 'char_transparent', 'heart_transparent']) {
    for (const row of ok.filter((r) => r.source === src)) {
      if (silhouetteSymmetry(row) < 0.95) throw new Error(`${src} ${row.widthCm}cm silhouette became asymmetric (${silhouetteSymmetry(row).toFixed(2)})`);
    }
  }
  console.log('Wrote .test/pattern-audit/results.json and comparison.html');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
