// Records the nine visual-acceptance demonstrations after the polish pass,
// matching the viewports/interactions of docs/simulator-polish/before/.
// Every recording uses the production build and a real saved project pattern.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs/promises';

const outDir = 'docs/simulator-polish/after';
const tmp = '.test/simulator-polish/after-tmp';
await fs.mkdir(outDir, { recursive: true });
await fs.mkdir(tmp, { recursive: true });
const port = 5218;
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
const waitMode = (pg, mode) => pg.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
const playBtn = (pg) => pg.locator('.sim-transport button[aria-pressed]');
const setSpeed = async (pg, v) => { await pg.getByTestId('sim-speed').selectOption(String(v)); await pg.waitForTimeout(80); };
const openJump = async (pg) => { await pg.getByTestId('coach-jump-open').click(); await pg.getByTestId('coach-jump-panel').waitFor(); };
const jumpRowKnot = async (pg, row, pos) => {
  await openJump(pg);
  await pg.getByTestId('coach-jump-row-input').fill(String(row));
  await pg.getByTestId('coach-jump-pos-input').fill(String(pos));
  await pg.getByTestId('coach-jump-go').click();
  await pg.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode(pg, 'preview');
  await pg.waitForTimeout(180);
};
const eventList = async (pg) => {
  await openJump(pg);
  return pg.locator('.coach-event').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid'), knot: Number(e.getAttribute('data-knot')),
    tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '',
  })));
};
const clickEvent = async (pg, id) => {
  if (!(await pg.locator('[data-testid=coach-jump-panel]').count())) await openJump(pg);
  await pg.getByTestId(id).click();
  await pg.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode(pg, 'preview');
  await pg.waitForTimeout(220);
};
const setInput = async (pg, testId, value) => {
  await pg.getByTestId(testId).evaluate((el, val) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, String(val)); el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
};
const browser = await chromium.launch({ headless: true });
async function record(name, width, height, fn) {
  if (process.env.ONLY && process.env.ONLY !== name) return;
  const ctx = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: tmp, size: { width, height } } });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  try {
    await pg.goto(url + '/#/create');
    await pg.getByTestId('file-input').waitFor({ state: 'attached' });
    await pg.evaluate(async (list) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
      await new Promise((res, rej) => { const tx = db.transaction('projects', 'readwrite'); for (const p of list) tx.objectStore('projects').put(p); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close();
    }, projects());
    await pg.reload();
    await pg.evaluate(() => {
      const d = document.createElement('div'); d.id = 'rec-pulse';
      d.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;z-index:99999;pointer-events:none;background:#000';
      document.body.appendChild(d);
      let c = 0; setInterval(() => { c++; d.style.background = c % 2 ? '#000' : '#fff'; }, 100);
    });
    await fn(pg);
    await pg.waitForTimeout(1100);
    if (errs.length) throw new Error(`page errors in ${name}: ${errs.join('; ')}`);
  } finally {
    const video = pg.video();
    await pg.close().catch(() => {});
    await ctx.close().catch(() => {});
    const vid = video ? await video.path().catch(() => null) : null;
    if (vid) { const info = await fs.stat(vid).catch(() => null); if (info?.size) await fs.copyFile(vid, `${outDir}/${name}.webm`); }
    console.log('recorded', name);
  }
}
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }

  await record('first-knot', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(800);
    await pg.evaluate(() => window.scrollTo(0, 0));
    await pg.getByTestId('sim-replay-knot').click();
    await pg.waitForTimeout(7200);
    await pg.waitForTimeout(500);
  });

  await record('several-consecutive-knots', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(500);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await pg.waitForTimeout(600);
    await setSpeed(pg, 2);
    const startKnot = Number(await pg.getByTestId('coach-location').getAttribute('data-knot-index'));
    await playBtn(pg).click();
    await pg.waitForFunction((s) => Number(document.querySelector('[data-testid=coach-location]')?.getAttribute('data-knot-index')) >= s + 2, startKnot, { timeout: 15000 });
    await pg.waitForTimeout(900);
    await playBtn(pg).click();
    await pg.waitForTimeout(700);
  });

  await record('completed-rows', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(400);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await jumpRowKnot(pg, 1, 1);
    await setSpeed(pg, 2);
    await playBtn(pg).click();
    await pg.waitForFunction(() => document.querySelector('.sim-transport button[aria-pressed]')?.getAttribute('aria-pressed') === 'true', {}, { timeout: 3000 });
    await pg.waitForFunction(() => document.querySelector('[data-testid=coach-location]')?.getAttribute('data-row') === '2' && document.querySelector('[data-testid=coach-location]')?.getAttribute('data-pos') === '1', {}, { timeout: 36000 });
    await pg.waitForTimeout(500);
    if ((await playBtn(pg).getAttribute('aria-pressed')) === 'true') await playBtn(pg).click();
    await pg.waitForTimeout(500);
    await pg.getByTestId('sim-workbench').click();
    await pg.waitForTimeout(1100);
  });

  await record('standard-alpha-colour-change', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(400);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    const evs = await eventList(pg);
    const target = evs.filter((e) => (e.tags.includes('interior-switch') || e.tags.includes('edge-switch')) && /standard/i.test(e.text)).pop()
      || evs.filter((e) => e.tags.includes('interior-switch') || e.tags.includes('edge-switch')).pop();
    await clickEvent(pg, target.id);
    await pg.waitForTimeout(500);
    await setSpeed(pg, 1);
    await pg.getByTestId('sim-replay-knot').click();
    await pg.waitForTimeout(7200);
    await pg.waitForTimeout(400);
  });

  await record('flat-alpha-colour-change', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-b');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(400);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    const evs = await eventList(pg);
    const target = evs.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text)).sort((a, b) => a.knot - b.knot).pop();
    await clickEvent(pg, target.id);
    await pg.waitForTimeout(500);
    await setSpeed(pg, 1);
    await pg.getByTestId('sim-replay-knot').click();
    await pg.waitForTimeout(7000);
    await pg.getByTestId('sim-view-toggle').click();
    await pg.waitForTimeout(250);
    const labels = await pg.locator('.sim-marker-labels button').allTextContents();
    const tuckIdx = labels.findIndex((l) => /Tuck/i.test(l));
    if (tuckIdx >= 0) await pg.getByTestId('sim-marker-' + tuckIdx).click();
    await pg.waitForTimeout(1400);
  });

  await record('preparation', 430, 932, async (pg) => {
    await pg.goto(url + '/#/project/proj-a');
    await pg.getByTestId('project-hub').waitFor();
    await pg.getByTestId('project-stage-prepare').click();
    await pg.getByTestId('preparation-guide').waitFor();
    await pg.getByTestId('prep-player').waitFor();
    await pg.getByTestId('prep-player').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(500);
    if ((await pg.getByTestId('prep-play').getAttribute('aria-pressed')) === 'true') await pg.getByTestId('prep-play').click();
    await setInput(pg, 'prep-scrub', 0);
    await pg.waitForTimeout(120);
    await pg.getByTestId('prep-play').click();
    await pg.waitForTimeout(8500);
    await pg.waitForTimeout(500);
    await pg.getByTestId('start-weaving').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(350);
    await pg.getByTestId('start-weaving').click();
    await pg.waitForURL(/#\/weave\//);
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(2300);
  });

  await record('finishing', 430, 932, async (pg) => {
    await pg.goto(url + '/#/weave/proj-b');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(400);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await openJump(pg);
    await pg.getByTestId('coach-filter-finish').click();
    await pg.getByTestId('coach-event-finish').click();
    await pg.getByTestId('coach-finish-preview').waitFor();
    await pg.getByTestId('finishing-player').waitFor();
    await pg.locator('[data-testid=finishing-guide]').scrollIntoViewIfNeeded();
    await pg.waitForTimeout(500);
    if ((await pg.getByTestId('finish-play').getAttribute('aria-pressed')) === 'true') await pg.getByTestId('finish-play').click();
    await setInput(pg, 'finish-scrub', 0);
    await pg.waitForTimeout(120);
    await pg.getByTestId('finish-play').click();
    await pg.waitForTimeout(9000);
    await pg.waitForTimeout(700);
  });

  await record('fa-dark-mode', 430, 932, async (pg) => {
    await pg.goto(url + '/#/settings');
    await pg.getByRole('radio', { name: 'فارسی' }).click();
    await pg.getByRole('radio', { name: 'تیره' }).click();
    await pg.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.dataset.theme === 'dark');
    await pg.goto(url + '/#/weave/proj-b');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(600);
    await pg.getByTestId('coach-enter-preview').click();
    await waitMode(pg, 'preview');
    await pg.waitForTimeout(500);
    await pg.getByTestId('sim-replay-knot').click();
    await pg.waitForTimeout(7000);
    await pg.waitForTimeout(500);
  });

  await record('mobile-closeup', 390, 844, async (pg) => {
    await pg.goto(url + '/#/weave/proj-a');
    await pg.getByTestId('coach-action').waitFor();
    await pg.waitForTimeout(500);
    await pg.getByTestId('sim-replay-knot').click();
    await pg.waitForTimeout(7000);
    await pg.waitForTimeout(500);
  });

  console.log('All polish recordings captured in', outDir);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
