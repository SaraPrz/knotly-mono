// Captures the human-review evidence set for the instructional redesign:
// setup steps, coach states, row reversal, Standard/Flat/edge switches,
// front/back guidance, Beginner/Compact, lessons, finishing, Persian RTL dark
// mode, responsive sizes and five short demonstration videos.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs/promises';

const outDir = 'docs/instructional';
const videoTmp = '.test/instructional/evidence-video';
await fs.mkdir(outDir, { recursive: true });
await fs.mkdir(videoTmp, { recursive: true });
const port = 5195;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
const rowsA = ['000000', '011110', '011110', '001100', '000000', '010010', '000000', '000000'];
const rowsB = ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'];
const rowsD = ['1212', '2121', '1212', '2121'];
const seedProjects = () => {
  const now = Date.now();
  const mk = (id, name, rows, palette, extra, progress, extraProject = {}) => ({
    schema: 1, id, name, createdAt: now, updatedAt: now, favorite: false, status: 'weaving', stage: 'weave',
    motif: { w: rows[0].length, h: rows.length, palette, bg: 0, cells: rows.join('').split('').map(Number) },
    bracelet: { wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2.4, thread: 'standard', tension: 'normal', layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true, carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0, widthRequestCm: 1.8, fitAllowanceCm: 1, ...extra },
    progress: progress ?? { knot: 0, action: 0, hitchPhase: 0, done: false, seconds: 10, updatedAt: now },
    ...extraProject,
  });
  return [
    mk('proj-a', 'Project A · Standard two-colour', rowsA, ['#f3ead8', '#d7262c'], {}),
    mk('proj-b', 'Project B · Flat multicolour', rowsB, ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], { carry: 'float', colorSwitch: 'flat', closure: 'loop' }),
    mk('proj-d', 'Contrast · Black, white, base-like cream', rowsD, ['#111111', '#f8f8f8', '#e8d3b0'], { carry: 'float', colorSwitch: 'flat' }, { knot: 2, action: 0, hitchPhase: 0, done: false, seconds: 10, updatedAt: now }),
  ];
};
async function openSeeded(context) {
  const page = await context.newPage();
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  await page.evaluate(async (list) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    await new Promise((res, rej) => { const tx = db.transaction('projects', 'readwrite'); for (const p of list) tx.objectStore('projects').put(p); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
  }, seedProjects());
  await page.reload();
  return page;
}
const waitClean = async (page, ms = 300) => {
  await page.waitForFunction(() => !document.querySelector('.toast'), {}, { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(ms);
};
const waitIdle = (page) => page.waitForFunction(() => document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy') !== 'true');
const jumpRow = async (page, r, p) => {
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-jump-row-input').fill(String(r));
  await page.getByTestId('coach-jump-pos-input').fill(String(p));
  await page.getByTestId('coach-jump-go').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
  await page.waitForTimeout(250);
};

// -------------------------- screenshots --------------------------
let browser;
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await openSeeded(context);
  const shot = async (name, opts = {}) => { await page.waitForTimeout(350); await page.screenshot({ path: `${outDir}/${name}.png`, ...opts }); };
  const scrollTo = async (sel) => page.locator(sel).first().scrollIntoViewIfNeeded();

  // Preparation / materials / arrangement / securing / ready
  await page.goto(url + '/#/project/proj-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  await scrollTo('.prep-guide');
  await shot('after-setup');
  for (const [i, name] of [[0, 'materials'], [1, 'arrange'], [2, 'secure'], [3, 'ready']]) {
    await page.getByTestId('prep-step-' + i).click();
    await page.locator('[data-testid=preparation-guide]').screenshot({ path: `${outDir}/after-setup-${name}.png` });
  }

  // Coach first knot + half-hitch phase
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await waitClean(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-coach-first-knot');
  for (let i = 0; i < 8 && !(await page.getByTestId('coach-phase-0').count()); i++) { await page.getByTestId('next-knot').click(); await waitIdle(page); }
  await page.getByTestId('coach-phase-0').waitFor();
  await page.getByTestId('next-knot').click();
  await waitIdle(page);
  await scrollTo('.coach-instruction');
  await shot('after-first-knot');
  await scrollTo('[data-testid=coach-switch]');
  await shot('after-coach-switch-card');
  // front/back guidance
  await scrollTo('.coach-animation');
  await page.getByTestId('coach-view-toggle').click();
  await shot('after-front-back-guidance');
  await page.getByTestId('coach-view-toggle').click();

  // Beginner / Compact
  await page.reload();
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await waitClean(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-coach-beginner');
  await page.getByTestId('coach-level-toggle').click();
  await shot('after-coach-compact');

  // Row reversal and completed first row
  await page.reload();
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await jumpRow(page, 2, 1);
  await page.getByTestId('row-transition-demo').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-row-reversal');
  await scrollTo('[data-testid=row-transition-demo]');
  await page.locator('[data-testid=row-transition-demo]').screenshot({ path: `${outDir}/after-row-transition-detail.png` });
  await scrollTo('[data-testid=coach-live-view]');
  await shot('after-completed-first-row');

  // Standard switch (front + back)
  await page.goto(url + '/#/projects');
  await page.waitForTimeout(200);
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await page.getByTestId('coach-next-switch').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
  await page.getByTestId('coach-switch').waitFor();
  await scrollTo('[data-testid=coach-switch]');
  await page.getByTestId('switch-dot-2').click();
  await shot('after-switch-standard');
  await page.locator('[data-testid=coach-switch]').screenshot({ path: `${outDir}/after-switch-standard-card.png` });
  await page.getByTestId('switch-view-back').click();
  await shot('after-switch-standard-back');

  // Finishing preview braids
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  await scrollTo('[data-testid=finishing-guide]');
  await shot('after-finishing');
  await page.getByTestId('finish-step-3').click();
  await page.locator('[data-testid=finishing-guide]').screenshot({ path: `${outDir}/after-finishing-braids.png` });

  // Project B: Flat interior, ordinary edge, loop finishing
  await page.goto(url + '/#/projects');
  await page.waitForTimeout(200);
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await page.getByTestId('coach-jump-open').click();
  const evs = await page.locator('.coach-event').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid'), tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '' })));
  const tuck = evs.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text)).pop();
  await page.getByTestId(tuck.id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await page.getByTestId('coach-switch').waitFor();
  const phases = Number(await page.getByTestId('switch-player').getAttribute('data-phase-count'));
  const phaseNames = [];
  for (let i = 0; i < phases; i++) { await page.getByTestId('switch-dot-' + i).click(); phaseNames.push(await page.getByTestId('switch-player').getAttribute('data-phase')); }
  const tuckIdx = phaseNames.indexOf('tuck');
  await page.getByTestId('switch-dot-' + tuckIdx).click();
  await scrollTo('[data-testid=coach-switch]');
  await shot('after-switch-flat-interior');
  await page.locator('[data-testid=coach-switch]').screenshot({ path: `${outDir}/after-switch-flat-interior-card.png` });
  await page.getByTestId('switch-view-back').click();
  await shot('after-switch-flat-back');
  await page.goto(url + '/#/projects');
  await page.waitForTimeout(200);
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-filter-edge-switch').click();
  await page.locator('.coach-event').first().click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await page.getByTestId('coach-switch').waitFor();
  await page.getByTestId('switch-dot-2').click();
  await scrollTo('[data-testid=coach-switch]');
  await shot('after-switch-flat-edge');
  // finish preview
  await page.goto(url + '/#/projects');
  await page.waitForTimeout(200);
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  await page.getByTestId('finish-step-3').click();
  await scrollTo('[data-testid=finishing-guide]');
  await shot('after-finishing-loop');

  // Contrast project
  await page.goto(url + '/#/projects');
  await page.waitForTimeout(200);
  await page.goto(url + '/#/weave/proj-d');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await waitClean(page);
  await scrollTo('.coach-animation');
  await shot('after-contrast-threads');

  // Lessons (light)
  await page.goto(url + '/#/learn/flatalpha');
  await page.getByTestId('switch-lab').waitFor();
  await page.getByTestId('lab-phase-2').click();
  await page.waitForTimeout(250);
  await shot('after-lesson-flat-lab');
  await page.goto(url + '/#/learn/knot-school');
  await page.getByTestId('knot-school-next').waitFor();
  await page.getByTestId('knot-school-next').click();
  await page.locator('.knot-school .knot-anim').waitFor();
  await shot('after-lesson-knot-school');
  await page.goto(url + '/#/learn/finishing');
  await page.getByTestId('finishing-lesson-practice').waitFor();
  await scrollTo('.finishing-practice');
  await shot('after-lesson-finishing');

  // Persian RTL dark
  await page.goto(url + '/#/settings');
  await page.getByRole('heading', { name: 'Weaving assistant' }).waitFor();
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await page.getByRole('radio', { name: 'تیره' }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.dataset.theme === 'dark');
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle(page);
  await waitClean(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-fa-dark-coach');
  await page.goto(url + '/#/project/proj-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  await page.getByTestId('prep-step-3').click();
  await scrollTo('.prep-guide');
  await shot('after-fa-dark-setup');
  await page.goto(url + '/#/learn/finishing');
  await page.getByTestId('finishing-lesson-practice').waitFor();
  await scrollTo('.finishing-practice');
  await shot('after-fa-dark-finishing');

  // Responsive
  await page.goto(url + '/#/settings');
  await page.getByRole('radio', { name: /English/i }).click();
  await page.getByRole('radio', { name: /Light|روشن/i }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'ltr');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await waitClean(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-coach-320');
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-coach-430');
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('after-coach-desktop');
  await context.close();
  console.log('Screenshot evidence captured');

  // -------------------------- videos --------------------------
  const recordClip = async (name, width, height, fn) => {
    const ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: videoTmp, size: { width, height } } });
    const pg = await openSeeded(ctx);
    pg.on('pageerror', () => {});
    try {
      await fn(pg);
      await pg.waitForTimeout(700);
    } finally {
      await pg.close();
      const vid = await pg.video()?.path().catch(() => null);
      if (vid) await fs.copyFile(vid, `${outDir}/${name}.webm`);
      await ctx.close();
    }
  };

  // 1. Setup walkthrough -> start weaving -> first knot
  await recordClip('setup-to-first-knot', 430, 950, async (pg) => {
    await pg.goto(url + '/#/project/proj-a');
    await pg.getByTestId('project-hub').waitFor();
    await pg.getByTestId('project-stage-prepare').click();
    await pg.getByTestId('preparation-guide').waitFor();
    await pg.locator('.prep-guide').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(900);
    for (let i = 1; i < 4; i++) { await pg.getByTestId('prep-next').click(); await pg.waitForTimeout(1100); }
    await pg.locator('[data-ui=start], [data-testid=start-weaving]').first().scrollIntoViewIfNeeded().catch(() => {});
    await pg.waitForTimeout(600);
    await pg.getByTestId('start-weaving').click();
    await pg.waitForURL(/#\/weave\//);
    await pg.getByTestId('coach-action').waitFor();
    await waitClean(pg, 300);
    await pg.evaluate(() => window.scrollTo(0, 0));
    await pg.waitForTimeout(1200);
    for (let i = 0; i < 4; i++) { await pg.getByTestId('next-knot').click(); await waitIdle(pg); await pg.waitForTimeout(900); }
  });

  // 2. Continuous several knots (preview from first knot; local view updates)
  await recordClip('continuous-several-knots', 430, 1100, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-enter-preview').click();
    await pg.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
    await pg.waitForTimeout(800);
    let n = 0;
    while (n < 14) {
      const loc = await pg.locator('[data-testid=coach-location]').getAttribute('data-knot-index');
      if (Number(loc) >= 1 && n > 6) break;
      await pg.getByTestId('next-knot').click();
      await pg.waitForTimeout(700);
      n++;
    }
  });

  // 3. Standard switch phases + back view
  await recordClip('standard-switch', 430, 1150, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-next-switch').click();
    await pg.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
    await pg.getByTestId('coach-switch').waitFor();
    await pg.locator('[data-testid=coach-switch]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(700);
    const count = Number(await pg.getByTestId('switch-player').getAttribute('data-phase-count'));
    for (let i = 0; i < count; i++) { await pg.getByTestId('switch-dot-' + i).click(); await pg.waitForTimeout(1000); }
    await pg.getByTestId('switch-view-back').click();
    await pg.waitForTimeout(1300);
    await pg.getByTestId('switch-view-front').click();
    await pg.waitForTimeout(800);
  });

  // 4. Flat Alpha interior switch + edge comparison
  await recordClip('flat-switch', 430, 1200, async (pg) => {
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
    await pg.waitForTimeout(700);
    const count = Number(await pg.getByTestId('switch-player').getAttribute('data-phase-count'));
    const phases = [];
    for (let i = 0; i < count; i++) { await pg.getByTestId('switch-dot-' + i).click(); phases.push(await pg.getByTestId('switch-player').getAttribute('data-phase')); await pg.waitForTimeout(900); }
    const ti = phases.indexOf('tuck');
    await pg.getByTestId('switch-view-back').click();
    await pg.waitForTimeout(1200);
    await pg.getByTestId('switch-view-front').click();
    await pg.waitForTimeout(500);
    await pg.getByTestId('switch-dot-' + Math.max(0, ti - 1)).click();
    await pg.waitForTimeout(800);
  });

  // 5. Jump to a later step and continue; verify preview stays interactive
  await recordClip('jump-later-and-continue', 430, 1150, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-enter-preview').click();
    await pg.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
    await pg.waitForTimeout(500);
    await jumpRow(pg, 3, 3);
    await pg.waitForTimeout(800);
    for (let i = 0; i < 6; i++) { await pg.getByTestId('next-knot').click(); await pg.waitForTimeout(800); }
  });

  // 6. Braids finishing preview steps
  await recordClip('finishing-guide', 430, 1050, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await waitIdle(pg);
    await pg.getByTestId('coach-jump-open').click();
    await pg.getByTestId('coach-filter-finish').click();
    await pg.getByTestId('coach-event-finish').click();
    await pg.getByTestId('coach-finish-preview').waitFor();
    await pg.locator('[data-testid=finishing-guide]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(900);
    for (let i = 0; i < 5; i++) {
      await pg.getByTestId('finish-next').click();
      await pg.locator('[data-testid=finishing-guide]').scrollIntoViewIfNeeded();
      await pg.waitForTimeout(1100);
    }
  });

  console.log('Video evidence captured');
} finally {
  await browser?.close().catch(() => {});
  server.kill('SIGTERM');
}
const files = await fs.readdir(outDir);
console.log('Evidence files', files.filter((f) => /^(after|before)/.test(f)).length);
