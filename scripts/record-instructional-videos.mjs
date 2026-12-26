// Records short demonstration videos for the instructional redesign:
// setup → first knot, continuous several knots, Standard switch, Flat Alpha
// interior switch + back view, jump to a later step and continue, and the
// project-specific finishing guide.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs/promises';

const outDir = 'docs/instructional';
const tmp = '.test/instructional/videos';
await fs.mkdir(outDir, { recursive: true });
await fs.mkdir(tmp, { recursive: true });
const port = 5196;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
const rowsA = ['000000', '011110', '011110', '001100', '000000', '010010', '000000', '000000'];
const rowsB = ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'];
function projects() {
  const now = Date.now();
  const mk = (id, name, rows, palette, extra) => ({
    schema: 1, id, name, createdAt: now, updatedAt: now, favorite: false, status: 'weaving', stage: 'weave',
    motif: { w: rows[0].length, h: rows.length, palette, bg: 0, cells: rows.join('').split('').map(Number) },
    bracelet: { wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2.4, thread: 'standard', tension: 'normal', layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true, carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0, widthRequestCm: 1.8, fitAllowanceCm: 1, ...extra },
    progress: { knot: 0, action: 0, hitchPhase: 0, done: false, seconds: 10, updatedAt: now },
  });
  return [
    mk('proj-a', 'Project A · Standard two-colour', rowsA, ['#f3ead8', '#d7262c'], {}),
    mk('proj-b', 'Project B · Flat multicolour', rowsB, ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], { carry: 'float', colorSwitch: 'flat', closure: 'loop' }),
  ];
}
const waitIdle = (pg) => pg.waitForFunction(() => document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy') !== 'true');
const waitMode = (pg, mode) => pg.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
const browser = await chromium.launch({ headless: true });
async function record(name, width, height, fn) {
  if (process.env.ONLY && process.env.ONLY !== name) return;
  const ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: tmp, size: { width, height } } });
  const pg = await ctx.newPage();
  try {
    await pg.goto(url + '/#/create');
    await pg.getByTestId('file-input').waitFor({ state: 'attached' });
    await pg.evaluate(async (list) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
      await new Promise((res, rej) => { const tx = db.transaction('projects', 'readwrite'); for (const p of list) tx.objectStore('projects').put(p); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close();
    }, projects());
    await pg.reload();
    // A tiny 1px corner pulse mutates the DOM regularly so headless Chromium
    // keeps emitting video frames during otherwise static reading pauses.
    await pg.evaluate(() => {
      const d = document.createElement('div');
      d.id = 'rec-pulse';
      d.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;z-index:99999;pointer-events:none;background:#000';
      document.body.appendChild(d);
      let c = 0;
      setInterval(() => { c++; d.style.background = c % 2 ? '#000' : '#fff'; }, 100);
    });
    await fn(pg);
    await pg.waitForTimeout(1400);
  } finally {
    await pg.close();
    const vid = await pg.video()?.path().catch(() => null);
    if (vid) await fs.copyFile(vid, `${outDir}/${name}.webm`);
    await ctx.close();
    console.log('recorded', name);
  }
}
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }

  await record('setup-to-first-knot', 430, 950, async (pg) => {
    await pg.goto(url + '/#/project/proj-a');
    await pg.getByTestId('project-hub').waitFor();
    await pg.getByTestId('project-stage-prepare').click();
    await pg.getByTestId('preparation-guide').waitFor();
    await pg.locator('.prep-guide').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1200);
    for (let i = 1; i < 4; i++) { await pg.getByTestId('prep-next').click(); await pg.waitForTimeout(1200); }
    await pg.getByTestId('start-weaving').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(700);
    await pg.getByTestId('start-weaving').click();
    await pg.waitForURL(/#\/weave\//);
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForFunction(() => !document.querySelector('.toast'), {}, { timeout: 6000 }).catch(() => {});
    await pg.evaluate(() => window.scrollTo(0, 0));
    await pg.waitForTimeout(1400);
    for (let i = 0; i < 4; i++) { await pg.getByTestId('next-knot').click(); await waitIdle(pg); await pg.waitForTimeout(1000); }
  });

  await record('continuous-several-knots', 430, 1180, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await pg.waitForTimeout(800);
    for (let i = 0; i < 9; i++) {
      await pg.getByTestId('next-knot').click();
      await pg.waitForTimeout(800);
    }
    await pg.locator('[data-testid=coach-live-view]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1000);
  });

  await record('standard-switch', 430, 1200, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-jump-open').click();
    const evs = await pg.locator('.coach-event').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '' })));
    const target = evs.filter((e) => (e.tags.includes('interior-switch') || e.tags.includes('edge-switch')) && /Standard Alpha/.test(e.text)).pop() || evs.find((e) => e.tags.includes('new-color'));
    await pg.getByTestId(target.id).click();
    await pg.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
    await pg.getByTestId('coach-switch').waitFor();
    await pg.locator('[data-testid=coach-switch]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(900);
    const count = Number(await pg.getByTestId('switch-player').getAttribute('data-phase-count'));
    for (let i = 0; i < count; i++) { await pg.getByTestId('switch-dot-' + i).click(); await pg.waitForTimeout(900); }
    await pg.getByTestId('switch-view-back').click();
    await pg.waitForTimeout(1300);
    await pg.getByTestId('switch-view-front').click();
    await pg.waitForTimeout(900);
  });

  await record('flat-switch', 430, 1200, async (pg) => {
    await pg.goto(url + '/#/weave/proj-b');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-jump-open').click();
    const evs = await pg.locator('.coach-event').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '' })));
    const tuck = evs.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text)).pop();
    await pg.getByTestId(tuck.id).click();
    await pg.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
    await pg.getByTestId('coach-switch').waitFor();
    await pg.locator('[data-testid=coach-switch]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(900);
    const count = Number(await pg.getByTestId('switch-player').getAttribute('data-phase-count'));
    const phases = [];
    for (let i = 0; i < count; i++) {
      await pg.getByTestId('switch-dot-' + i).click();
      phases.push(await pg.getByTestId('switch-player').getAttribute('data-phase'));
      await pg.waitForTimeout(1100);
    }
    const ti = phases.indexOf('tuck');
    await pg.getByTestId('switch-view-back').click();
    await pg.waitForTimeout(1500);
    await pg.getByTestId('switch-view-front').click();
    await pg.waitForTimeout(700);
    await pg.getByTestId('switch-dot-' + Math.max(0, ti - 1)).click();
    await pg.waitForTimeout(1100);
  });

  await record('jump-later-and-continue', 430, 1160, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await pg.waitForTimeout(700);
    await pg.getByTestId('coach-jump-open').click();
    await pg.getByTestId('coach-jump-panel').waitFor();
    await pg.waitForTimeout(900);
    await pg.getByTestId('coach-cell-20').click();
    await pg.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
    await pg.waitForTimeout(1000);
    for (let i = 0; i < 8; i++) { await pg.getByTestId('next-knot').click(); await pg.waitForTimeout(850); }
    await pg.locator('[data-testid=coach-live-view]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1100);
  });

  await record('finishing-guide', 430, 1040, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-jump-open').click();
    await pg.getByTestId('coach-filter-finish').click();
    await pg.getByTestId('coach-event-finish').click();
    await pg.getByTestId('coach-finish-preview').waitFor();
    await pg.locator('[data-testid=finishing-guide]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(1000);
    for (let i = 0; i < 5; i++) {
      await pg.getByTestId('finish-next').click();
      await pg.locator('[data-testid=finishing-guide]').scrollIntoViewIfNeeded();
      await pg.waitForTimeout(1200);
    }
  });
  console.log('Videos recorded');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
