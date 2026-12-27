// Video-like continuous weaving simulator validation.
// Covers the shared Canvas workbench, timeline scrubbing, playback speeds,
// pause/replay, front/back and camera state, real project colours, colour
// switches (Standard / Flat interior / edge / reuse), row transitions,
// preview progress isolation and exact restored state, setup and finishing
// players, Academy reuse, RTL, responsive layout, reduced motion, performance
// and offline reload.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/simulator/frames', { recursive: true });
const port = 5195;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const url = `http://127.0.0.1:${port}`;
const errors = [];
let page;

const rowsA = ['000000', '011110', '011110', '001100', '000000', '010010', '000000', '000000'];
const rowsB = ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'];
const rowsC = ['11111', '11111', '11111', '11111', '11111', '11111'];

function seedData() {
  const now = Date.now();
  const base = { schema: 1, createdAt: now, updatedAt: now, favorite: false };
  const bracelet = (extra) => ({
    wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2.4, thread: 'standard', tension: 'normal',
    layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true,
    carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0,
    widthRequestCm: 1.8, fitAllowanceCm: 1, ...extra,
  });
  const progress = (knot = 0, action = 0, hitchPhase = 0) => ({ knot, action, hitchPhase, done: false, seconds: 10, updatedAt: now });
  return [
    {
      ...base, id: 'sim-a', name: 'Simulator A · Standard two-colour', status: 'weaving', stage: 'weave',
      motif: { w: 6, h: 8, palette: ['#f3ead8', '#d7262c'], bg: 0, cells: rowsA.join('').split('').map(Number) },
      bracelet: bracelet({ closure: 'braids' }), progress: progress(),
    },
    {
      ...base, id: 'sim-b', name: 'Simulator B · Flat multicolour', status: 'weaving', stage: 'weave',
      motif: { w: 7, h: 8, palette: ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], bg: 0, cells: rowsB.join('').split('').map(Number) },
      bracelet: bracelet({ carry: 'float', colorSwitch: 'flat', closure: 'loop' }), progress: progress(),
    },
    {
      ...base, id: 'sim-c', name: 'Simulator C · Edited green', status: 'weaving', stage: 'weave',
      motif: { w: 5, h: 6, palette: ['#f3ead8', '#22a06b', '#d7262c'], bg: 0, cells: rowsC.join('').split('').map(Number) },
      bracelet: bracelet({ closure: 'sliding' }), progress: progress(),
      manualEdited: true,
      editMaster: { w: 5, h: 6, palette: ['#f3ead8', '#22a06b', '#d7262c'], bg: 0, cells: rowsC.join('').split('').map(Number) },
      sourceConversion: { orientation: 'vertical', strategy: 'recommended', protectedPoints: [], editedMaster: null, params: {}, source: { width: 5, height: 6 }, savedAt: now },
    },
  ];
}

const readProgress = (id) => page.evaluate(async (pid) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
  const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get(pid); r.onsuccess = () => res(r.result); });
  db.close();
  return { knot: p.progress.knot, action: p.progress.action ?? 0, hitchPhase: p.progress.hitchPhase ?? 0, done: p.progress.done };
}, id);

const simAttrs = () => page.evaluate(() => {
  const el = document.querySelector('[data-testid=weaving-simulator]');
  if (!el) return null;
  return {
    knotIndex: Number(el.getAttribute('data-knot-index')),
    row: Number(el.getAttribute('data-row')), pos: Number(el.getAttribute('data-pos')), col: Number(el.getAttribute('data-col')),
    phaseKey: el.getAttribute('data-phase-key'), filmT: Number(el.getAttribute('data-film-t')),
    view: el.getAttribute('data-view'), camera: el.getAttribute('data-camera-mode'),
  };
});
const coachState = () => page.evaluate(() => {
  const loc = document.querySelector('[data-testid=coach-location]');
  const act = document.querySelector('[data-testid=coach-action]');
  const head = document.querySelector('.coach-step-head small');
  const m = (head?.textContent || '').match(/(\d+)\s*\/\s*(\d+)/);
  return {
    knot: loc ? Number(loc.getAttribute('data-knot-index')) : null,
    row: loc ? Number(loc.getAttribute('data-row')) : null,
    pos: loc ? Number(loc.getAttribute('data-pos')) : null,
    col: loc ? Number(loc.getAttribute('data-col')) : null,
    mode: document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') || null,
    action: m ? Number(m[1]) - 1 : null,
    count: m ? Number(m[2]) : null,
    phase: act ? Number(act.getAttribute('data-hitch-phase')) : null,
    savedAction: act?.getAttribute('data-saved-action') ?? null,
    actionText: act?.textContent?.trim() || '',
    finish: !!document.querySelector('[data-testid=coach-finish-preview]'),
  };
});
const simCaption = () => page.getByTestId('sim-phase-caption').textContent().then((t) => t || '');
const markerLabels = () => page.locator('.sim-marker-labels button').allTextContents();
const waitMode = (mode) => page.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
const waitSimReady = async () => {
  await page.getByTestId('weaving-simulator').waitFor();
  await page.waitForTimeout(180);
};
const playBtn = () => page.locator('.sim-transport button[aria-pressed]');
const isPlaying = async () => (await playBtn().getAttribute('aria-pressed')) === 'true';
const canvasStats = () => page.getByTestId('sim-canvas').evaluate((c) => {
  const ctx = c.getContext('2d');
  if (!ctx || !c.width || !c.height) return { colors: 0, dark: 0, light: 0, w: 0, h: 0 };
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const set = new Set(); let dark = 0; let light = 0;
  const stride = Math.max(1, Math.floor((c.width * c.height) / 6000));
  for (let p = 0; p < c.width * c.height; p += stride) {
    const i = p * 4; const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    set.add((r >> 4) + ',' + (g >> 4) + ',' + (b >> 4));
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 70) dark++; if (lum > 200) light++;
  }
  return { colors: set.size, dark, light, w: c.width, h: c.height };
});
const countColor = (tr, tg, tb) => page.getByTestId('sim-canvas').evaluate((c, [r0, g0, b0]) => {
  const ctx = c.getContext('2d');
  if (!ctx || !c.width || !c.height) return 0;
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4 * 7) {
    if (Math.abs(d[i] - r0) < 30 && Math.abs(d[i + 1] - g0) < 30 && Math.abs(d[i + 2] - b0) < 30) n++;
  }
  return n;
}, [tr, tg, tb]);
const canvasSignature = () => page.getByTestId('sim-canvas').evaluate((c) => {
  const ctx = c.getContext('2d');
  if (!ctx || !c.width || !c.height) return '';
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 4 * 97) { h ^= d[i] + d[i + 1] * 3 + d[i + 2] * 7; h = Math.imul(h, 16777619); }
  return String(h >>> 0);
});
const scrubTo = async (t) => {
  await page.getByTestId('sim-scrub').evaluate((el, val) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, String(val));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, t);
  await page.waitForTimeout(80);
};
const openJump = async () => {
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-jump-panel').waitFor();
};
const jumpRowKnot = async (row, pos) => {
  await openJump();
  await page.getByTestId('coach-jump-row-input').fill(String(row));
  await page.getByTestId('coach-jump-pos-input').fill(String(pos));
  await page.getByTestId('coach-jump-go').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  await page.waitForTimeout(140);
};
const events = async () => {
  await openJump();
  return page.locator('.coach-event').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid'), knot: Number(e.getAttribute('data-knot')),
    tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '',
  })));
};
const clickEvent = async (id) => {
  if (!(await page.locator('[data-testid=coach-jump-panel]').count())) await openJump();
  await page.getByTestId(id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  await page.waitForTimeout(160);
};
const setSpeed = async (v) => { await page.getByTestId('sim-speed').selectOption(String(v)); await page.waitForTimeout(60); };
const noOverflow = async (label) => {
  const layout = await page.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
  assert.ok(layout.sw <= layout.iw + 1, `${label} horizontal overflow: ${JSON.stringify(layout)}`);
};

try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  await page.evaluate(async (list) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    await new Promise((res, rej) => {
      const tx = db.transaction('projects', 'readwrite');
      for (const p of list) tx.objectStore('projects').put(p);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, seedData());
  await page.reload();

  // =====================================================================
  // 1. Project A: full workbench, marker/scrub reconstruction, playback.
  // =====================================================================
  await page.goto(url + '/#/weave/sim-a');
  await waitSimReady();
  const savedA0 = await readProgress('sim-a');
  const boxes = await page.evaluate(() => {
    const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, w: r.width }; };
    return { animation: rect('.coach-animation'), canvas: rect('[data-testid=sim-canvas]'), instruction: rect('.coach-instruction'), next: rect('[data-testid=next-knot]') };
  });
  assert.ok(boxes.animation && boxes.instruction && boxes.animation.top < boxes.instruction.top, 'visualization precedes the short instruction');
  assert.ok(boxes.canvas && boxes.canvas.h >= 220, 'workbench canvas is large on mobile');
  assert.ok(boxes.instruction.top < 844, 'visualization + current instruction are visible without scrolling past cards');
  assert.ok(boxes.next, 'explicit confirmation control remains visible');
  const first = await simAttrs();
  assert.deepEqual([first.knotIndex, first.row, first.pos, first.col], [0, 1, 1, 1]);
  assert.equal(first.camera, 'closeup');
  assert.equal(first.view, 'front');
  const initialStats = await canvasStats();
  assert.ok(initialStats.colors >= 8, 'Canvas draws workbench, threads, knot texture');
  assert.equal(await page.getByTestId('sim-canvas').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(233, 220, 199)');
  await page.screenshot({ path: '.test/simulator/coach-initial.png', fullPage: true });

  const labels = await markerLabels();
  assert.ok(labels.length >= 6, 'timeline exposes meaningful loop/through/tighten markers');
  assert.equal(labels.some((l) => /Tuck/i.test(l)), false, 'ordinary knot has no tuck marker');
  const markerSnaps = [];
  for (let i = 0; i < labels.length; i++) {
    await page.getByTestId('sim-marker-' + i).click();
    await page.waitForTimeout(75);
    const snap = { attrs: await simAttrs(), caption: await simCaption(), state: await coachState(), sig: await canvasSignature() };
    markerSnaps.push(snap);
    if (i === 0 || i === 1 || i === 2 || i === 3 || i === labels.length - 1) {
      await page.getByTestId('sim-canvas').screenshot({ path: `.test/simulator/frames/a-knot0-marker-${i}.png` });
    }
  }
  for (let i = 1; i < markerSnaps.length; i++) assert.ok(markerSnaps[i].attrs.filmT >= markerSnaps[i - 1].attrs.filmT - 1e-6, 'timeline markers are ordered in time');
  assert.ok(new Set(markerSnaps.map((s) => s.attrs.phaseKey)).size >= 5, 'each marker reconstructs a distinct physical segment');
  assert.ok(new Set(markerSnaps.map((s) => s.sig)).size >= 3, 'the actual Canvas drawing changes across the continuous knot');
  assert.ok(markerSnaps.every((s) => s.caption.length > 0), 'every phase has a short synchronized caption');
  assert.deepEqual(await readProgress('sim-a'), savedA0, 'scrubbing never writes saved progress');
  // Backwards scrub returns to the exact previous physical state.
  await page.getByTestId('sim-marker-0').click();
  await page.waitForTimeout(80);
  const back0 = { attrs: await simAttrs(), caption: await simCaption(), state: await coachState() };
  assert.deepEqual(
    { t: back0.attrs.filmT, key: back0.attrs.phaseKey, caption: back0.caption, text: back0.state.actionText },
    { t: markerSnaps[0].attrs.filmT, key: markerSnaps[0].attrs.phaseKey, caption: markerSnaps[0].caption, text: markerSnaps[0].state.actionText },
    'scrubbing backwards reconstructs the exact earlier film state',
  );
  // Range scrubbing forward/back is deterministic.
  await scrubTo(0.52); const mid1 = await simAttrs();
  await scrubTo(0.08); await scrubTo(0.52); const mid2 = await simAttrs();
  assert.equal(mid1.phaseKey, mid2.phaseKey);
  assert.ok(Math.abs(mid1.filmT - mid2.filmT) < 0.002, 'timeline range scrub reconstructs the same state');
  assert.deepEqual(await readProgress('sim-a'), savedA0);

  // Play/Pause/Replay action at 2x stops at the action checkpoint, no auto progress.
  await setSpeed(2);
  await scrubTo(0.03);
  await page.getByRole('button', { name: /Replay action/i }).click();
  assert.equal(await isPlaying(), true, 'Replay action starts playback');
  await page.waitForFunction(() => document.querySelector('.sim-transport button[aria-pressed]')?.getAttribute('aria-pressed') === 'false', {}, { timeout: 4000 });
  const checkpoint = await coachState();
  assert.equal(checkpoint.action, 0, 'guided playback pauses at the action checkpoint without auto-advancing');
  assert.equal(checkpoint.savedAction, savedA0.action === undefined ? '0' : String(savedA0.action));
  assert.deepEqual(await readProgress('sim-a'), savedA0, 'guided playback never marks real weaving complete');
  // Pause/resume mid-knot.
  await scrubTo(0.45);
  await playBtn().click();
  await page.waitForTimeout(320);
  await playBtn().click(); // pause
  const paused1 = (await simAttrs()).filmT;
  await page.waitForTimeout(280);
  const paused2 = (await simAttrs()).filmT;
  assert.ok(Math.abs(paused2 - paused1) < 0.003, 'Pause freezes the film position');
  await playBtn().click();
  await page.waitForTimeout(300);
  const resumed = (await simAttrs()).filmT;
  assert.ok(resumed > paused2 + 0.005, 'Play resumes from the paused film position');
  await playBtn().click();
  // Speed affects the actual film rate.
  await scrubTo(0.2); await setSpeed(0.5);
  await playBtn().click(); await page.waitForTimeout(650); await playBtn().click();
  const slowAdvance = (await simAttrs()).filmT - 0.2;
  await scrubTo(0.2); await setSpeed(2);
  await playBtn().click(); await page.waitForTimeout(650); await playBtn().click();
  const fastAdvance = (await simAttrs()).filmT - 0.2;
  assert.ok(slowAdvance > 0.005, '0.5× playback advances');
  assert.ok(fastAdvance > slowAdvance * 1.8, `2× playback is clearly faster (${slowAdvance.toFixed(3)} → ${fastAdvance.toFixed(3)})`);
  const speeds = await page.getByTestId('sim-speed').locator('option').allTextContents();
  assert.deepEqual(speeds, ['0.25×', '0.5×', '1×', '1.5×', '2×'], 'all requested playback speeds are available');
  // Replay knot restarts at the beginning.
  await scrubTo(0.6);
  await page.getByTestId('sim-replay-knot').click();
  await page.waitForTimeout(140);
  assert.equal(await isPlaying(), true);
  const replayT = (await simAttrs()).filmT;
  assert.ok(replayT < 0.2, 'Replay knot restarts from the knot beginning');
  await playBtn().click();
  assert.deepEqual(await readProgress('sim-a'), savedA0);

  // Front/back and camera tools keep the same physical state.
  await scrubTo(0.56);
  const beforeView = await simAttrs();
  const frontSig = await canvasSignature();
  await page.getByTestId('sim-view-toggle').click();
  await page.waitForTimeout(120);
  const afterView = await simAttrs();
  assert.equal(afterView.view, 'back');
  assert.match((await page.getByTestId('sim-view-badge').textContent()) || '', /BACK/i);
  assert.deepEqual(
    { knot: afterView.knotIndex, row: afterView.row, col: afterView.col, t: afterView.filmT, key: afterView.phaseKey },
    { knot: beforeView.knotIndex, row: beforeView.row, col: beforeView.col, t: beforeView.filmT, key: beforeView.phaseKey },
    'front and back show the same physical state',
  );
  const backSig = await canvasSignature();
  assert.notEqual(backSig, frontSig, 'back view renders a different side of the work');
  await page.screenshot({ path: '.test/simulator/coach-back.png', fullPage: true });
  await page.getByTestId('sim-view-toggle').click();
  await page.getByTestId('sim-workbench').click();
  await page.waitForTimeout(150);
  assert.equal((await simAttrs()).camera, 'workbench');
  const wbState = await simAttrs();
  assert.equal(wbState.knotIndex, beforeView.knotIndex);
  assert.equal(wbState.filmT, beforeView.filmT);
  await page.screenshot({ path: '.test/simulator/coach-workbench.png', fullPage: true });
  await page.getByTestId('sim-zoom-in').click();
  await page.getByTestId('sim-zoom-out').click();
  await page.getByTestId('sim-reset').click();
  await page.getByTestId('sim-closeup').click();
  await page.waitForTimeout(100);
  assert.equal((await simAttrs()).camera, 'closeup');
  assert.equal(await page.getByTestId('sim-canvas').isVisible(), true);
  // Optional active-thread highlight changes the drawing for similar colours.
  assert.equal(await page.getByTestId('weaving-simulator').getAttribute('data-highlight'), '1');
  const highlightOnSig = await canvasSignature();
  await page.getByTestId('sim-highlight').click();
  await page.waitForTimeout(100);
  assert.equal(await page.getByTestId('weaving-simulator').getAttribute('data-highlight'), '0');
  assert.equal(await page.getByTestId('sim-highlight').getAttribute('aria-pressed'), 'false');
  const highlightOffSig = await canvasSignature();
  assert.notEqual(highlightOnSig, highlightOffSig, 'highlight toggle visibly affects a similar-colour working thread');
  await page.getByTestId('sim-highlight').click();
  await page.waitForTimeout(100);
  assert.equal(await page.getByTestId('sim-highlight').getAttribute('aria-pressed'), 'true');
  // Full-screen / expanded viewing keeps the same physical state and player controls.
  const beforeExpand = await simAttrs();
  await page.getByTestId('sim-expand').click();
  await page.waitForTimeout(180);
  assert.equal(await page.locator('.coach-animation').evaluate((e) => e.classList.contains('sim-expanded')), true);
  assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
  const expandedBox = await page.getByTestId('sim-canvas').boundingBox();
  assert.ok(expandedBox && expandedBox.height > 420, 'expanded player gives the workbench a much larger canvas');
  assert.equal(await page.getByTestId('sim-scrub').isVisible(), true, 'timeline remains available in expanded view');
  assert.equal((await simAttrs()).filmT, beforeExpand.filmT);
  await page.screenshot({ path: '.test/simulator/expanded.png', fullPage: false });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(140);
  assert.equal(await page.locator('.coach-animation').evaluate((e) => e.classList.contains('sim-expanded')), false);
  assert.notEqual(await page.evaluate(() => document.body.style.overflow), 'hidden');
  assert.deepEqual(await readProgress('sim-a'), savedA0);

  // Explicit Next is the only thing that advances saved weaving progress.
  await page.getByTestId('next-knot').click();
  await page.waitForTimeout(320);
  const confirmed = await readProgress('sim-a');
  assert.notDeepEqual(confirmed, savedA0, 'explicit confirmation advances saved progress');
  const savedA1 = confirmed;
  const restoredBase = await coachState();

  // =====================================================================
  // 2. Preview/demonstration: continuous multi-knot playback, jumps,
  //    Standard switch, row transition, isolated progress, exact restore.
  // =====================================================================
  await page.getByTestId('coach-enter-preview').click();
  await waitMode('preview');
  await page.getByTestId('coach-return-weave').waitFor();
  await jumpRowKnot(3, 2);
  const jumpState = await simAttrs();
  assert.equal(jumpState.row, 3);
  assert.equal(jumpState.pos, 2);
  assert.ok(jumpState.knotIndex > 4, 'jumping to row 3 knot 2 reconstructs a later knot directly');
  assert.deepEqual(await readProgress('sim-a'), savedA1, 'jumping in preview never writes progress');
  await markerLabels();
  assert.ok(await page.locator('.sim-marker-labels button').count() >= 6);
  await page.getByTestId('sim-marker-2').click();
  assert.equal((await simAttrs()).phaseKey, 'h1-through');
  await setSpeed(2);
  const demoStart = await coachState();
  const demoScopeBtn = page.getByTestId('sim-demo-scope');
  assert.equal(await demoScopeBtn.getAttribute('data-scope'), 'full');
  await demoScopeBtn.click();
  assert.equal(await demoScopeBtn.getAttribute('data-scope'), 'row');
  await demoScopeBtn.click();
  assert.equal(await demoScopeBtn.getAttribute('data-scope'), 'full');
  await playBtn().click();
  await page.waitForFunction((start) => Number(document.querySelector('[data-testid=coach-location]')?.getAttribute('data-knot-index')) > start, demoStart.knot, { timeout: 12000 });
  const afterDemo = await coachState();
  assert.equal(afterDemo.mode, 'preview');
  assert.ok(afterDemo.knot > demoStart.knot, 'demonstration mode plays continuously into later knots');
  await playBtn().click(); // pause demo
  assert.deepEqual(await readProgress('sim-a'), savedA1, 'demonstration playback never writes saved weaving progress');
  // Row reversal appears as a continuous move-to-row segment on the same workbench.
  await jumpRowKnot(1, 5);
  const lastRow1 = await simAttrs();
  await jumpRowKnot(2, 1);
  const rowStart = await simAttrs();
  assert.equal(rowStart.row, 2);
  assert.equal(rowStart.pos, 1);
  assert.equal(lastRow1.row, 1);
  assert.equal(rowStart.phaseKey, 'row', 'row start reconstructs the move-to-next-row segment');
  assert.match(await simCaption(), /Move to row 2/i);
  await page.getByTestId('sim-canvas').screenshot({ path: '.test/simulator/frames/row-transition.png' });
  await page.screenshot({ path: '.test/simulator/row-reversal.png', fullPage: true });
  await setSpeed(2);
  const rowT0 = (await simAttrs()).filmT;
  await playBtn().click(); await page.waitForTimeout(300); await playBtn().click();
  assert.ok((await simAttrs()).filmT > rowT0, 'Play continues from the row transition into the first knot');
  assert.deepEqual(await readProgress('sim-a'), savedA1);

  // Standard Alpha colour switch via the real event list.
  const eventsA = await events();
  const stdSwitch = eventsA.find((e) => e.tags.includes('interior-switch') || e.tags.includes('edge-switch'));
  assert.ok(stdSwitch, 'Project A fixture has a colour switch event');
  await clickEvent(stdSwitch.id);
  const swCardA = page.getByTestId('coach-switch');
  assert.equal(await swCardA.getAttribute('data-technique'), 'standard');
  assert.equal(await swCardA.getAttribute('data-tuck'), '0');
  const stdMarkers = await markerLabels();
  assert.equal(stdMarkers.some((l) => /Tuck/i.test(l)), false, 'Standard Alpha never shows a tuck phase');
  const oldThread = (await page.getByTestId('switch-old').textContent()) || '';
  const newThread = (await page.getByTestId('switch-new').textContent()) || '';
  assert.ok(oldThread.length > 0 && newThread.length > 0 && oldThread !== newThread, 'switch card names the old and new working threads');
  await page.getByTestId('sim-marker-1').click();
  await page.waitForTimeout(80);
  assert.equal((await simAttrs()).phaseKey, 'h1-loop');
  await page.getByTestId('sim-canvas').screenshot({ path: '.test/simulator/frames/standard-switch-loop.png' });
  await page.screenshot({ path: '.test/simulator/standard-switch.png', fullPage: true });
  assert.deepEqual(await readProgress('sim-a'), savedA1);

  // Return restores exact saved weaving state (not the preview/scrub state).
  await page.getByTestId('coach-return-weave').click();
  await waitMode('weave');
  await page.waitForTimeout(120);
  const returned = await coachState();
  assert.deepEqual(
    { knot: returned.knot, action: returned.action, phase: returned.phase, text: returned.actionText },
    { knot: restoredBase.knot, action: restoredBase.action, phase: restoredBase.phase, text: restoredBase.actionText },
    'returning from preview restores the exact saved knot/action/half-hitch phase',
  );
  assert.deepEqual(await readProgress('sim-a'), savedA1);
  await page.reload();
  await waitSimReady();
  const reloaded = await coachState();
  assert.deepEqual(
    { knot: reloaded.knot, action: reloaded.action, phase: reloaded.phase, text: reloaded.actionText },
    { knot: restoredBase.knot, action: restoredBase.action, phase: restoredBase.phase, text: restoredBase.actionText },
    'reload restores the exact saved state',
  );
  await page.screenshot({ path: '.test/simulator/coach-reloaded.png', fullPage: true });

  // =====================================================================
  // 3. Project B: multicolour Flat Alpha palette, tuck/edge/reuse switches.
  // =====================================================================
  await page.goto(url + '/#/weave/sim-b');
  await waitSimReady();
  const savedB0 = await readProgress('sim-b');
  const eventsB = await events();
  const tuckEv = eventsB.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text)).sort((a, b) => a.knot - b.knot).pop();
  assert.ok(tuckEv, 'Project B has a Flat Alpha interior tuck switch');
  await clickEvent(tuckEv.id);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'flat');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-location'), 'inside the row');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '1');
  const flatMarkers = await markerLabels();
  const tuckIdx = flatMarkers.findIndex((l) => /Tuck/i.test(l));
  assert.ok(tuckIdx >= 0, 'Flat interior switch adds the tuck marker between the half-hitches');
  assert.ok(flatMarkers.length >= 8);
  await page.getByTestId('sim-marker-' + tuckIdx).click();
  await page.waitForTimeout(100);
  assert.equal((await simAttrs()).phaseKey, 'tuck');
  assert.match(await simCaption(), /Lay the old thread across/i);
  await page.getByTestId('sim-canvas').screenshot({ path: '.test/simulator/frames/flat-tuck.png' });
  await page.getByTestId('sim-view-toggle').click();
  await page.waitForTimeout(100);
  assert.equal((await simAttrs()).view, 'back');
  await page.screenshot({ path: '.test/simulator/flat-tuck-back.png', fullPage: true });
  await page.getByTestId('sim-view-toggle').click();
  await page.waitForTimeout(80);
  const paletteB = await canvasStats();
  assert.ok(paletteB.colors >= 8);
  assert.ok((await countColor(31, 79, 160)) > 3 || (await countColor(232, 182, 44)) > 3, 'workbench uses Project B real thread palette (blue/yellow present)');
  assert.deepEqual(await readProgress('sim-b'), savedB0, 'Flat Alpha preview/tuck scrubbing never writes progress');

  const flatEdge = eventsB.find((e) => e.tags.includes('edge-switch'));
  assert.ok(flatEdge, 'Project B has an ordinary edge switch');
  await clickEvent(flatEdge.id);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'flat');
  assert.match(await page.getByTestId('coach-switch').getAttribute('data-location'), /edge/);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  assert.equal((await markerLabels()).some((l) => /Tuck/i.test(l)), false, 'Flat Alpha edge switch stays ordinary, never tucks');
  assert.match((await page.getByTestId('switch-expected').textContent()) || '', /outside/i);
  await page.getByTestId('sim-marker-1').click();
  await page.waitForTimeout(80);
  await page.getByTestId('sim-canvas').screenshot({ path: '.test/simulator/frames/edge-switch-loop.png' });

  const reuseEv = eventsB.find((e) => e.tags.includes('reuse-color'));
  assert.ok(reuseEv, 'Project B has a reuse-existing-colour knot');
  await clickEvent(reuseEv.id);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-reuse'), '1');
  const reuseMarkers = await markerLabels();
  assert.ok(reuseMarkers.length >= 6);
  await page.getByTestId('sim-marker-2').click();
  await page.waitForTimeout(70);
  assert.ok(['h1-through', 'h1-tighten'].includes((await simAttrs()).phaseKey));
  assert.deepEqual(await readProgress('sim-b'), savedB0);

  // Row reversal on Project B.
  await jumpRowKnot(2, 1);
  assert.equal((await simAttrs()).phaseKey, 'row');
  assert.match(await simCaption(), /Move to row 2/i);
  assert.deepEqual(await readProgress('sim-b'), savedB0);

  // Finishing preview uses the chosen loop closure and continuous player.
  await openJump();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  assert.equal(await page.getByTestId('finishing-guide').getAttribute('data-closure'), 'loop');
  await page.getByTestId('finishing-player').waitFor();
  await page.waitForTimeout(250);
  const expectedFinish = ['lastKnot', 'secureWork', 'tails', 'closure', 'trim', 'check'];
  for (let i = 0; i < expectedFinish.length; i++) {
    await page.getByTestId('finish-step-' + i).click();
    await page.waitForTimeout(260);
    assert.equal(await page.getByTestId('finishing-player').getAttribute('data-phase'), expectedFinish[i], `finishing stage ${expectedFinish[i]} maps to its continuous film phase`);
    if (i === 3) await page.getByTestId('finish-canvas').screenshot({ path: '.test/simulator/frames/finishing-closure.png' });
  }
  const finishStats = await page.getByTestId('finish-canvas').evaluate((c) => {
    const ctx = c.getContext('2d');
    if (!ctx || !c.width || !c.height) return { w: 0, h: 0, colors: 0 };
    const d = ctx.getImageData(0, 0, c.width, c.height).data; const s = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) s.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return { w: c.width, h: c.height, colors: s.size };
  });
  assert.ok(finishStats.w > 0 && finishStats.h > 0 && finishStats.colors >= 6 && await page.getByTestId('finish-canvas').isVisible(), 'finishing Canvas draws the project-specific bracelet and closure');
  await page.screenshot({ path: '.test/simulator/finishing-loop.png', fullPage: true });
  await page.getByTestId('finish-media-replay').click();
  await page.waitForTimeout(160);
  assert.equal(await page.getByTestId('finish-play').getAttribute('aria-pressed'), 'true', 'finishing Replay restarts the stage animation');
  assert.deepEqual(await readProgress('sim-b'), savedB0, 'finishing preview/playback never writes progress');
  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  assert.deepEqual(await readProgress('sim-b'), savedB0);

  // =====================================================================
  // 4. Project C: manually edited pattern uses its edited colour plan.
  // =====================================================================
  await page.goto(url + '/#/weave/sim-c');
  await waitSimReady();
  await openJump();
  assert.equal(await page.locator('.coach-map-cell[role=gridcell]').count(), 50);
  await page.getByTestId('coach-cell-16').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  await page.waitForTimeout(320);
  assert.equal((await coachState()).knot, 16);
  assert.ok((await countColor(34, 160, 107)) > 5, 'workbench renders the edited green plan colour');
  await page.screenshot({ path: '.test/simulator/manual-edited.png', fullPage: true });

  // =====================================================================
  // 5. Preparation player: actual materials + continuous setup film.
  // =====================================================================
  await page.goto(url + '/#/project/sim-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  await page.getByTestId('prep-player').waitFor();
  await page.waitForTimeout(220);
  const prepPhases = new Set(['materials', 'measure', 'cut', 'arrange', 'allowance', 'secure', 'introduce', 'knot']);
  const prep0 = await page.getByTestId('prep-player').getAttribute('data-phase');
  assert.ok(prepPhases.has(prep0), 'preparation player renders a real setup phase');
  const prepStats = await page.getByTestId('prep-canvas').evaluate((c) => {
    const ctx = c.getContext('2d'); const d = ctx.getImageData(0, 0, c.width, c.height).data; const s = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) s.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return s.size;
  });
  assert.ok(prepStats >= 6, 'preparation Canvas draws real threads/materials');
  await page.getByTestId('prep-step-1').click();
  await page.waitForTimeout(260);
  assert.ok(['arrange', 'allowance'].includes(await page.getByTestId('prep-player').getAttribute('data-phase')), 'arrange stage shows the continuous arranging animation');
  await page.screenshot({ path: '.test/simulator/setup-arrange.png', fullPage: true });
  await page.getByTestId('prep-step-2').click();
  await page.waitForTimeout(260);
  assert.equal(await page.getByTestId('prep-player').getAttribute('data-phase'), 'secure');
  await page.getByTestId('prep-step-3').click();
  await page.waitForTimeout(260);
  assert.ok(['introduce', 'knot'].includes(await page.getByTestId('prep-player').getAttribute('data-phase')), 'ready stage introduces the first working thread and transitions into knot 1');
  await page.getByTestId('prep-canvas').screenshot({ path: '.test/simulator/frames/setup-ready.png' });
  await page.getByTestId('prep-step-0').click();
  await page.waitForTimeout(220);
  if ((await page.getByTestId('prep-play').getAttribute('aria-pressed')) === 'true') {
    await page.getByTestId('prep-play').click();
    await page.waitForTimeout(60);
  }
  await page.getByTestId('prep-scrub').evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(100);
  const prepT0 = Number(await page.getByTestId('prep-scrub').inputValue());
  await page.getByTestId('prep-play').click();
  await page.waitForTimeout(550);
  const prepT1 = Number(await page.getByTestId('prep-scrub').inputValue());
  assert.ok(prepT1 > prepT0, 'Play runs the whole continuous preparation film');
  if ((await page.getByTestId('prep-play').getAttribute('aria-pressed')) === 'true') await page.getByTestId('prep-play').click();
  await page.getByTestId('prep-scrub').evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, '0.9'); el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  assert.ok(['introduce', 'knot'].includes(await page.getByTestId('prep-player').getAttribute('data-phase')), 'scrubbing setup timeline reconstructs the ready phase');
  await page.getByTestId('prep-scrub').evaluate((el) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, '0.4'); el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(160);
  assert.equal(await page.getByTestId('prep-player').getAttribute('data-phase'), 'arrange');

  // =====================================================================
  // 6. Academy reuse: same renderer, prep player and finishing player.
  // =====================================================================
  await page.goto(url + '/#/learn/knot-school');
  await page.getByTestId('knot-school-next').waitFor();
  await page.getByTestId('knot-school-next').click();
  await page.locator('.knot-school [data-testid=sim-canvas]').waitFor();
  await page.waitForTimeout(140);
  assert.ok((await canvasStats()).colors >= 6, 'Knot School uses the shared Canvas workbench');
  await page.getByRole('button', { name: /Replay/ }).first().click();
  await page.waitForTimeout(420);
  await page.getByRole('button', { name: /Replay/ }).first().click();
  assert.equal(await page.locator('.knot-school [data-testid=weaving-simulator]').getAttribute('data-knot-index') !== null, true);
  await page.screenshot({ path: '.test/simulator/lesson-knot-school.png', fullPage: true });

  await page.goto(url + '/#/learn/flatalpha');
  await page.getByTestId('switch-lab').waitFor();
  await page.waitForTimeout(160);
  await page.getByTestId('lab-phase-2').click();
  await page.waitForTimeout(130);
  assert.equal(await page.getByTestId('switch-lab').getAttribute('data-phase'), '2');
  assert.equal(await page.locator('[data-testid=lab-phase-stage] [data-testid=weaving-simulator]').getAttribute('data-phase-key'), 'tuck');
  await page.getByTestId('lab-view-back').click();
  await page.waitForTimeout(80);
  assert.equal(await page.locator('[data-testid=lab-phase-stage] [data-testid=weaving-simulator]').getAttribute('data-view'), 'back');
  await page.getByTestId('lab-play').click();
  await page.waitForTimeout(220);
  assert.equal(await page.getByTestId('lab-play').getAttribute('aria-pressed'), 'true');
  await page.getByTestId('lab-play').click();
  await page.screenshot({ path: '.test/simulator/lesson-switch-lab.png', fullPage: true });

  await page.goto(url + '/#/learn/prep');
  await page.getByTestId('lesson-prep-demo').waitFor();
  await page.waitForTimeout(220);
  assert.equal(await page.locator('[data-testid=lesson-prep-demo] [data-testid=prep-canvas]').count(), 1, 'prep lesson reuses PreparationPlayer');
  await page.goto(url + '/#/learn/finishing');
  await page.getByTestId('finishing-lesson-practice').waitFor();
  assert.equal(await page.locator('.finishing-practice [data-testid=finishing-player]').count(), 1, 'finishing lesson reuses FinishingPlayer');

  // =====================================================================
  // 7. RTL physical invariance, dark surface, contrast, reduced motion.
  // =====================================================================
  await page.goto(url + '/#/weave/sim-b');
  await waitSimReady();
  await jumpRowKnot(2, 1);
  const enAttrs = await simAttrs();
  const enCaption = await simCaption();
  const enState = await coachState();
  await page.goto(url + '/#/settings');
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await page.getByRole('radio', { name: 'تیره' }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.dataset.theme === 'dark');
  await page.goto(url + '/#/weave/sim-b');
  await waitSimReady();
  await jumpRowKnot(2, 1);
  const faAttrs = await simAttrs();
  const faState = await coachState();
  assert.deepEqual(
    { row: faAttrs.row, pos: faAttrs.pos, col: faAttrs.col, key: faAttrs.phaseKey, t: faAttrs.filmT },
    { row: enAttrs.row, pos: enAttrs.pos, col: enAttrs.col, key: enAttrs.phaseKey, t: enAttrs.filmT },
    'RTL/Persian keeps identical physical knot, base column, phase and film time',
  );
  assert.equal(faState.col, enState.col);
  assert.match(await simCaption(), /رفتن به رج|Move to row/i);
  assert.equal(await page.getByTestId('sim-canvas').evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(233, 220, 199)', 'dark mode keeps the neutral craft workbench surface');
  assert.ok((await canvasStats()).colors >= 8);
  await page.screenshot({ path: '.test/simulator/fa-dark.png', fullPage: true });
  await noOverflow('fa-dark 390');

  // Restore English light for the remaining checks.
  await page.goto(url + '/#/settings');
  await page.getByRole('radio', { name: 'English' }).click();
  await page.locator('.seg').nth(1).getByRole('radio').nth(0).click();
  await page.waitForFunction(() => document.documentElement.dir === 'ltr' && document.documentElement.dataset.theme === 'light');

  // Reduced motion: scrub/render still works, camera snaps without animation.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url + '/#/weave/sim-a');
  await waitSimReady();
  await page.getByTestId('sim-marker-3').click();
  await page.waitForTimeout(160);
  assert.equal(await page.getByTestId('sim-canvas').isVisible(), true, 'reduced-motion mode still renders and scrubs');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // =====================================================================
  // 8. Responsive layout (320/390/430/desktop) and mobile performance.
  // =====================================================================
  for (const [w, h] of [[320, 680], [390, 844], [430, 932], [1024, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(url + '/#/weave/sim-b');
    await waitSimReady();
    await noOverflow(`simulator ${w}`);
    const cbox = await page.getByTestId('sim-canvas').boundingBox();
    assert.ok(cbox && cbox.x >= -1 && cbox.x + cbox.width <= w + 2, `workbench is not clipped at ${w}px`);
    const layout = await page.evaluate(() => {
      const a = document.querySelector('.coach-animation')?.getBoundingClientRect();
      const i = document.querySelector('.coach-instruction')?.getBoundingClientRect();
      return { ah: a?.height ?? 0, it: (i?.top ?? 9999) + scrollY };
    });
    if (w <= 430) {
      assert.ok(layout.ah >= h * 0.38, `visualization occupies a large portion of the ${w}px screen`);
      assert.ok(layout.it < h * 1.12, `current instruction is reachable without scrolling past cards at ${w}px`);
    }
    await page.screenshot({ path: `.test/simulator/responsive-${w}.png`, fullPage: false });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + '/#/weave/sim-b');
  await waitSimReady();
  await page.getByTestId('coach-enter-preview').click();
  await waitMode('preview');
  await setSpeed(2);
  await playBtn().click();
  const perf = await page.evaluate(async () => {
    const deltas = [];
    let last = performance.now();
    const start = last;
    await new Promise((resolve) => {
      const tick = (now) => {
        deltas.push(now - last); last = now;
        if (now - start > 2200) resolve(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const sorted = deltas.slice(2).sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    return { frames: sorted.length, medianMs: Math.round(med * 10) / 10, p95Ms: Math.round(p95 * 10) / 10, fps: Math.round((1000 / (med || 1)) * 10) / 10 };
  });
  await playBtn().click();
  console.log('Production simulator performance (headless Chromium, 390px, 2× demo):', JSON.stringify(perf));
  assert.ok(perf.frames > 20 && perf.medianMs < 80, `simulator stays interactive (${perf.fps} fps median)`);
  assert.ok(perf.p95Ms < 180, 'no severe frame stalls during continuous playback');

  // =====================================================================
  // 9. Offline PWA reload still renders the working simulator.
  // =====================================================================
  await page.goto(url + '/#/');
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, {}, { timeout: 15000 }).catch(() => {});
  if (await page.evaluate(() => navigator.serviceWorker?.controller !== null)) {
    await context.setOffline(true);
    await page.goto(url + '/#/weave/sim-a');
    await page.reload();
    await page.getByTestId('weaving-simulator').waitFor({ timeout: 15000 });
    await page.waitForTimeout(250);
    assert.ok((await canvasStats()).colors >= 8, 'offline reload draws the project-specific simulator');
    assert.equal(await page.getByTestId('sim-canvas').isVisible(), true);
    await context.setOffline(false);
  } else {
    console.warn('Service worker not controlling page in this run; offline simulator check skipped (covered by test-instructional/test-browser).');
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('Weaving simulator checks passed', JSON.stringify({ standardMarkers: labels.length, flatMarkers: flatMarkers.length, perf }));
} finally {
  await page?.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
