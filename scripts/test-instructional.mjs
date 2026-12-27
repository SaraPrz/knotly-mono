// Instructional redesign validation: real projects A (2-colour Standard
// Alpha), B (multicolour Flat Alpha), C (manually edited pattern) and a
// black/white/similar-colour contrast project; setup guide, live overview and
// local view, row transitions, Standard/Flat/edge switches, Beginner/Compact
// modes, finishing, Persian RTL dark theme, lessons, responsive and offline.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/instructional', { recursive: true });
const port = 5194;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const url = `http://127.0.0.1:${port}`;
const errors = [];
let page;

const SURFACE = 'rgb(233, 220, 199)';

const rowsA = ['000000', '011110', '011110', '001100', '000000', '010010', '000000', '000000'];
const rowsB = ['0110221', '1220110', '2011220', '1102201', '0221102', '2010112', '1122001', '0201210'];
const rowsC = ['11111', '11111', '11111', '11111', '11111', '11111'];
const rowsD = ['1212', '2121', '1212', '2121'];

function seedData() {
  const now = Date.now();
  const base = {
    schema: 1, createdAt: now, updatedAt: now, favorite: false,
  };
  const bracelet = (extra) => ({
    wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2.4, thread: 'standard', tension: 'normal',
    layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true,
    carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0,
    widthRequestCm: 1.8, fitAllowanceCm: 1, ...extra,
  });
  const progress = (knot = 0, action = 0, hitchPhase = 0) => ({ knot, action, hitchPhase, done: false, seconds: 10, updatedAt: now });
  return [
    {
      ...base, id: 'proj-a', name: 'Project A · Standard two-colour', status: 'weaving', stage: 'weave',
      motif: { w: 6, h: 8, palette: ['#f3ead8', '#d7262c'], bg: 0, cells: rowsA.join('').split('').map(Number) },
      bracelet: bracelet({ closure: 'braids', circumference: undefined }),
      progress: progress(),
    },
    {
      ...base, id: 'proj-b', name: 'Project B · Flat multicolour', status: 'weaving', stage: 'weave',
      motif: { w: 7, h: 8, palette: ['#f3ead8', '#d7262c', '#1f4fa0', '#e8b62c'], bg: 0, cells: rowsB.join('').split('').map(Number) },
      bracelet: bracelet({ carry: 'float', colorSwitch: 'flat', closure: 'loop' }),
      progress: progress(),
    },
    {
      ...base, id: 'proj-c', name: 'Project C · Manually edited all green', status: 'weaving', stage: 'weave',
      motif: { w: 5, h: 6, palette: ['#f3ead8', '#22a06b', '#d7262c'], bg: 0, cells: rowsC.join('').split('').map(Number) },
      bracelet: bracelet({ carry: 'inside', colorSwitch: 'regular', closure: 'sliding' }),
      progress: progress(),
      manualEdited: true,
      editMaster: { w: 5, h: 6, palette: ['#f3ead8', '#22a06b', '#d7262c'], bg: 0, cells: rowsC.join('').split('').map(Number) },
      sourceConversion: {
        orientation: 'vertical', strategy: 'recommended', protectedPoints: [], editedMaster: null,
        params: {}, source: { width: 5, height: 6 }, savedAt: now,
      },
    },
    {
      ...base, id: 'proj-contrast', name: 'Project D · Contrast threads', status: 'weaving', stage: 'weave',
      motif: { w: 4, h: 4, palette: ['#111111', '#f8f8f8', '#e8d3b0'], bg: 0, cells: rowsD.join('').split('').map(Number) },
      bracelet: bracelet({ carry: 'float', colorSwitch: 'flat', closure: 'braids' }),
      progress: progress(2, 0, 0),
    },
  ];
}

async function readProject(id) {
  return page.evaluate(async (pid) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get(pid); r.onsuccess = () => res(r.result); });
    db.close();
    return p;
  }, id);
}
const progressOf = async (id) => {
  const p = await readProject(id);
  return { knot: p.progress.knot, action: p.progress.action ?? 0, hitchPhase: p.progress.hitchPhase ?? 0, done: p.progress.done };
};
const overflow = async (label) => {
  const layout = await page.evaluate(() => ({
    iw: innerWidth, sw: document.documentElement.scrollWidth,
    offenders: [...document.querySelectorAll('main *')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2) && !e.closest('.hscroll,.pattern-scroll,.seg,.thumbs,.local-bracelet-scroll,.bracelet-overview-scroll,.row-transition-scroll,.coach-jump-sheet,.sheet-body');
    }).slice(0, 8).map((e) => ({ tag: e.tagName, cls: typeof e.className === 'string' ? e.className : 'svg' })),
  }));
  assert.ok(layout.sw <= layout.iw + 1, `${label} horizontal overflow: ${JSON.stringify(layout)}`);
};
const waitIdle = async () => {
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-action]')?.getAttribute('aria-busy') !== 'true');
  await page.waitForTimeout(40);
};
const locState = () => page.evaluate(() => {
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
    phase: act ? Number(act.getAttribute('data-hitch-phase')) : null,
    savedAction: act?.getAttribute('data-saved-action') ?? null,
    actionText: act?.textContent?.trim() || '',
    level: document.querySelector('.page.weave')?.getAttribute('data-level') || null,
    finish: !!document.querySelector('[data-testid=coach-finish-preview]'),
  };
});
const waitMode = (mode) => page.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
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
  await page.waitForTimeout(40);
};
const eventList = async () => {
  await openJump();
  const evs = await page.locator('.coach-event').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid'), knot: Number(e.getAttribute('data-knot')),
    tags: (e.getAttribute('data-tags') || '').split(' '), text: e.textContent || '',
    row: Number((e.textContent || '').match(/Row (\d+)/)?.[1] || (e.textContent || '').match(/رج (\d+)/)?.[1] || 0),
  })));
  return evs;
};
const clickEvent = async (id) => {
  await page.getByTestId(id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  await page.waitForTimeout(40);
};
const simAttrs = () => page.evaluate(() => {
  const el = document.querySelector('[data-testid=weaving-simulator]');
  if (!el) return null;
  return {
    knotIndex: Number(el.getAttribute('data-knot-index')),
    row: Number(el.getAttribute('data-row')),
    pos: Number(el.getAttribute('data-pos')),
    col: Number(el.getAttribute('data-col')),
    phaseKey: el.getAttribute('data-phase-key'),
    filmT: Number(el.getAttribute('data-film-t')),
    view: el.getAttribute('data-view'),
    camera: el.getAttribute('data-camera-mode'),
  };
});
const simCaption = () => page.getByTestId('sim-phase-caption').textContent().then((t) => t || '');
const markerLabels = () => page.locator('.sim-marker-labels button').allTextContents();
const canvasStats = () => page.getByTestId('sim-canvas').evaluate((c) => {
  const ctx = c.getContext('2d');
  if (!ctx || !c.width || !c.height) return { colors: 0, dark: 0, light: 0, w: 0, h: 0 };
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const set = new Set();
  let dark = 0; let light = 0;
  const stride = Math.max(1, Math.floor((c.width * c.height) / 6000));
  for (let p = 0; p < c.width * c.height; p += stride) {
    const i = p * 4; const r = d[i]; const g = d[i + 1]; const b = d[i + 2];
    set.add((r >> 4) + ',' + (g >> 4) + ',' + (b >> 4));
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 70) dark++; if (lum > 200) light++;
  }
  return { colors: set.size, dark, light, w: c.width, h: c.height };
});
const hasCanvasColor = (tr, tg, tb) => page.getByTestId('sim-canvas').evaluate((c, [r0, g0, b0]) => {
  const ctx = c.getContext('2d');
  if (!ctx || !c.width || !c.height) return 0;
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4 * 7) {
    if (Math.abs(d[i] - r0) < 30 && Math.abs(d[i + 1] - g0) < 30 && Math.abs(d[i + 2] - b0) < 30) n++;
  }
  return n;
}, [tr, tg, tb]);
const scrubTo = async (t) => {
  await page.getByTestId('sim-scrub').evaluate((el, val) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(el, String(val));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, t);
  await page.waitForTimeout(60);
};

try {
  await fs.mkdir('.test/instructional', { recursive: true });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  const projects = seedData();
  await page.evaluate(async (list) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    await new Promise((res, rej) => {
      const tx = db.transaction('projects', 'readwrite');
      for (const p of list) tx.objectStore('projects').put(p);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, projects);
  await page.reload();

  // ---------------- Project A: setup, first knot, navigation, finishing ----
  await page.goto(url + '/#/project/proj-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  const guide = page.getByTestId('preparation-guide');
  assert.equal(await guide.getAttribute('data-step'), 'materials');
  assert.equal(await page.locator('.setup-diagram').count(), 1, 'guide shows one neutral setup illustration');
  assert.ok(((await page.getByTestId('setup-hold').textContent()) || '').length > 10, 'hold reference names base string 1');
  assert.ok(((await page.getByTestId('setup-move').textContent()) || '').length > 10, 'move reference names the first thread');
  assert.ok(((await page.getByTestId('prep-expected').textContent()) || '').length > 20, 'every setup step explains the expected result');
  for (const step of ['arrange', 'secure', 'ready']) {
    await page.getByTestId('prep-next').click();
    assert.equal(await guide.getAttribute('data-step'), step);
    assert.ok(((await page.getByTestId('prep-action').textContent()) || '').length > 20, `setup action for ${step}`);
    assert.ok(((await page.getByTestId('prep-expected').textContent()) || '').length > 20, `setup expected for ${step}`);
    const visText = (await page.getByTestId('prep-visual').textContent()) || '';
    assert.ok(visText.length > 5, `setup visual for ${step}`);
  }
  await page.getByTestId('prep-step-0').click();
  assert.equal(await guide.getAttribute('data-step'), 'materials');
  await page.getByTestId('prep-replay').click();
  assert.equal(await guide.getAttribute('data-step'), 'materials');
  await page.getByTestId('prep-step-3').click();
  await page.screenshot({ path: '.test/instructional/setup-ready.png', fullPage: true });
  await overflow('setup 390');
  await page.getByTestId('start-weaving').click();
  await page.waitForURL(/#\/weave\/proj-a/);
  await page.getByTestId('coach-action').waitFor();
  await waitIdle();
  assert.equal(await page.getByTestId('weaving-simulator').isVisible(), true, 'project-specific Canvas workbench is visible');
  const canvasBox = await page.getByTestId('sim-canvas').boundingBox();
  assert.ok(canvasBox && canvasBox.height >= 220, 'workbench visualization stays large');
  const draftCanvas = await canvasStats();
  assert.ok(draftCanvas.colors >= 8, 'workbench draws the board, threads and knot texture (not an empty canvas)');
  assert.equal(await page.getByTestId('coach-overview').count(), 0, 'full-pattern overview is secondary, not always shown');
  await page.getByTestId('coach-more').click();
  await page.getByTestId('coach-overview').waitFor();
  assert.equal(await page.getByTestId('coach-overview').isVisible(), true, 'full-pattern overview is reachable from Pattern & more options');
  await page.getByTestId('coach-more').click();
  assert.equal((await locState()).level, 'beginner', 'Beginner is the default level');
  const startSim = await simAttrs();
  assert.deepEqual([startSim.row, startSim.pos, startSim.col, startSim.knotIndex], [1, 1, 1, 0]);
  assert.ok(['approach', 'prepare'].includes(startSim.phaseKey), 'initial action shows the approach/hold part of the continuous film');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'standard');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  const startState = await locState();
  assert.deepEqual([startState.row, startState.pos, startState.col, startState.knot], [1, 1, 1, 0]);

  // Step to a half-hitch and confirm one motion at a time.
  for (let i = 0; i < 8 && !(await page.getByTestId('coach-phase-0').count()); i++) {
    await page.getByTestId('next-knot').click();
    await waitIdle();
  }
  await page.getByTestId('coach-phase-0').waitFor();
  await page.getByTestId('next-knot').click();
  await waitIdle();
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-action]')?.getAttribute('data-hitch-phase') === '1');
  const savedBefore = await progressOf('proj-a');
  const savedState = await locState();
  assert.equal(savedState.phase, 1, 'hitch phase 1 confirmed explicitly');
  const savedText = savedState.actionText;
  assert.equal(savedBefore.knot, 0);
  await page.screenshot({ path: '.test/instructional/coach-beginner.png', fullPage: true });

  // Beginner ↔ Compact never resets the knot/action/half-hitch phase.
  await page.getByTestId('coach-level-toggle').click();
  assert.equal((await locState()).level, 'compact');
  assert.ok(await page.getByTestId('coach-compact-summary').isVisible(), 'Compact shows current knot/colour/base/direction summary');
  assert.equal((await locState()).phase, 1);
  assert.equal(await page.locator('.coach-location').getAttribute('data-knot-index'), '0');
  await page.screenshot({ path: '.test/instructional/coach-compact.png', fullPage: true });
  await page.getByTestId('coach-level-toggle').click();
  assert.equal((await locState()).level, 'beginner');
  assert.equal((await locState()).phase, 1);
  assert.equal((await locState()).actionText, savedText, 'returning to Beginner restores the exact action');

  // Preview and jump to a Standard colour switch; never writes progress.
  await page.getByTestId('coach-enter-preview').click();
  await waitMode('preview');
  await page.getByTestId('coach-next-switch').click();
  await waitMode('preview');
  await page.getByTestId('coach-switch').waitFor();
  const swA = page.getByTestId('coach-switch');
  assert.equal(await swA.getAttribute('data-technique'), 'standard');
  assert.equal(await swA.getAttribute('data-tuck'), '0');
  const markersA = await markerLabels();
  assert.equal(markersA.some((l) => /Tuck|جا دادن/i.test(l)), false, 'Standard Alpha never shows a tuck marker/phase');
  assert.ok(markersA.length >= 6, 'timeline exposes meaningful loop/through/tighten markers');
  assert.equal((await simAttrs()).view, 'front');
  await page.getByTestId('sim-view-toggle').click();
  await page.waitForTimeout(50);
  assert.equal((await simAttrs()).view, 'back', 'workbench can inspect the back of the work');
  assert.match((await page.getByTestId('sim-view-badge').textContent()) || '', /BACK/i);
  assert.equal(await page.getByTestId('sim-canvas').evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE, 'workbench surface stays neutral');
  await page.screenshot({ path: '.test/instructional/switch-standard-back.png', fullPage: true });
  await page.getByTestId('sim-view-toggle').click();
  await page.getByTestId('sim-marker-2').click();
  await page.waitForTimeout(60);
  const scrubA = await simAttrs();
  assert.equal(scrubA.phaseKey, 'h1-through', 'timeline marker scrubs to the through-loop state');
  assert.match(await simCaption(), /Pass under and through|از زیر/i, 'caption and state stay synchronized after scrubbing');
  await page.screenshot({ path: '.test/instructional/switch-standard.png', fullPage: true });
  await page.getByTestId('coach-more').click();
  await page.getByTestId('coach-mini-20').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-location]')?.getAttribute('data-knot-index') === '20');
  assert.equal((await locState()).mode, 'preview');
  assert.deepEqual(await progressOf('proj-a'), savedBefore, 'preview jumps and switch playback never write progress');
  await page.getByTestId('coach-return-weave').click();
  await waitMode('weave');
  const restored = await locState();
  assert.deepEqual(
    { knot: restored.knot, action: restored.action, phase: restored.phase, text: restored.actionText },
    { knot: savedState.knot, action: savedState.action, phase: savedState.phase, text: savedText },
    'returning restores exact saved knot/action/half-hitch phase',
  );

  // Row reversal: same workbench continues from row 1 into the row-2 start.
  await jumpRowKnot(2, 1);
  await page.waitForTimeout(90);
  const rt = await simAttrs();
  assert.equal(rt.row, 2, 'workbench shows row 2');
  assert.equal(rt.phaseKey, 'row', 'row-start action shows the continuous move-to-row segment');
  assert.match(await simCaption(), /Move to row 2|رفتن به رج/i, 'film caption names the physical row transition');
  assert.ok(rt.knotIndex > 0);
  const rtLoc = await locState();
  assert.equal(rtLoc.row, 2);
  assert.equal(rtLoc.pos, 1);
  await page.screenshot({ path: '.test/instructional/row-reversal.png', fullPage: true });

  // Reused colour and edge switch in Standard Alpha.
  let evs = await eventList();
  const reuse = evs.find((e) => e.tags.includes('reuse-color'));
  if (reuse) {
    await clickEvent(reuse.id);
    await page.getByTestId('coach-switch').waitFor();
    assert.equal(await page.getByTestId('coach-switch').getAttribute('data-reuse'), '1');
    assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  } else {
    await page.keyboard.press('Escape');
  }
  evs = await eventList();
  const edgeEv = evs.find((e) => e.tags.includes('edge-switch'));
  if (edgeEv) {
    await clickEvent(edgeEv.id);
    await page.getByTestId('coach-switch').waitFor();
    assert.match(await page.getByTestId('coach-switch').getAttribute('data-location') || '', /edge/);
    assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
    assert.equal((await markerLabels()).some((l) => /Tuck|جا دادن/i.test(l)), false, 'edge switch never shows a tuck phase');
    assert.match((await page.getByTestId('switch-expected').textContent()) || '', /outside/i);
  } else {
    await page.keyboard.press('Escape');
  }

  // Finishing guide: braids closure, project-specific steps, no progress writes.
  await openJump();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  assert.equal(await page.getByTestId('finishing-guide').getAttribute('data-closure'), 'braids');
  assert.equal(await page.locator('[data-testid^=finish-step-]').count(), 6);
  await page.getByTestId('finish-next').click();
  assert.equal(await page.getByTestId('finishing-guide').getAttribute('data-step'), 'secureWork');
  await page.getByTestId('finish-step-3').click();
  assert.equal(await page.getByTestId('finishing-guide').getAttribute('data-step'), 'closure');
  assert.match((await page.getByTestId('finish-action').textContent()) || '', /braid/i);
  assert.deepEqual(await progressOf('proj-a'), savedBefore, 'finishing preview never writes progress');
  await page.screenshot({ path: '.test/instructional/finishing-braids.png', fullPage: true });
  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  const restored2 = await locState();
  assert.deepEqual(
    { knot: restored2.knot, action: restored2.action, phase: restored2.phase, text: restored2.actionText },
    { knot: savedState.knot, action: savedState.action, phase: savedState.phase, text: savedText },
    'returning from finishing preview restores exact saved state',
  );

  // Compact preview advances one knot at a time without writing progress.
  await page.getByTestId('coach-enter-preview').click();
  await waitMode('preview');
  await page.getByTestId('coach-level-toggle').click();
  assert.equal((await locState()).level, 'compact');
  const kBefore = (await locState()).knot;
  await page.getByTestId('next-knot').click();
  await page.waitForTimeout(40);
  assert.equal((await locState()).knot, kBefore + 1);
  await page.getByTestId('coach-back').click();
  await page.waitForTimeout(40);
  assert.equal((await locState()).knot, kBefore);
  assert.deepEqual(await progressOf('proj-a'), savedBefore);
  await page.getByTestId('coach-return-weave').click();
  await waitMode('weave');
  await page.getByTestId('coach-level-toggle').click();
  assert.equal((await locState()).phase, 1);

  // ---------------- Project B: multicolour Flat Alpha ----------------------
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle();
  evs = await eventList();
  const tuckEvents = evs.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text));
  assert.ok(tuckEvents.length > 0, 'Project B has a Flat Alpha interior tuck');
  const tuckEv = tuckEvents.sort((a, b) => a.knot - b.knot).pop();
  const savedB = await progressOf('proj-b');
  await clickEvent(tuckEv.id);
  await page.getByTestId('coach-switch').waitFor();
  const swB = page.getByTestId('coach-switch');
  assert.equal(await swB.getAttribute('data-technique'), 'flat');
  assert.equal(await swB.getAttribute('data-location'), 'inside the row');
  assert.equal(await swB.getAttribute('data-tuck'), '1');
  const markersB = await markerLabels();
  const tuckMarkerIndex = markersB.findIndex((l) => /Tuck|جا دادن/i.test(l));
  assert.ok(tuckMarkerIndex >= 0, 'Flat interior switch exposes the tuck marker on the continuous timeline');
  await page.getByTestId('sim-marker-' + tuckMarkerIndex).click();
  await page.waitForTimeout(70);
  const tuckState = await simAttrs();
  assert.equal(tuckState.phaseKey, 'tuck', 'Flat Alpha interior timeline scrubs to the real tuck segment');
  assert.match(await simCaption(), /Lay the old thread across/i, 'phase caption explains the tuck step');
  assert.equal(await page.getByTestId('sim-canvas').evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE);
  const flatDrawn = await canvasStats();
  assert.ok(flatDrawn.colors >= 8, 'Flat Alpha switch draws project-specific threads and knot');
  await page.getByTestId('sim-view-toggle').click();
  await page.waitForTimeout(50);
  assert.equal((await simAttrs()).view, 'back', 'back view of the same physical switch state');
  assert.match((await page.getByTestId('sim-view-badge').textContent()) || '', /BACK/i);
  assert.match((await page.getByTestId('coach-switch').textContent()) || '', /trapped|across the first half-hitch|بین دو نیم‌گره/i, 'switch details explain the trapped old thread');
  await page.screenshot({ path: '.test/instructional/switch-flat-back.png', fullPage: true });
  await page.getByTestId('sim-view-toggle').click();
  await scrubTo(Math.max(0, tuckState.filmT - 0.03));
  await page.waitForTimeout(60);
  await page.screenshot({ path: '.test/instructional/switch-flat-interior.png', fullPage: true });

  evs = await eventList();
  const flatEdge = evs.find((e) => e.tags.includes('edge-switch'));
  assert.ok(flatEdge, 'Project B fixture has an ordinary edge switch');
  await clickEvent(flatEdge.id);
  await page.getByTestId('coach-switch').waitFor();
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'flat');
  assert.match(await page.getByTestId('coach-switch').getAttribute('data-location'), /edge/);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  assert.equal((await markerLabels()).some((l) => /Tuck|جا دادن/i.test(l)), false, 'Flat Alpha edge switches stay ordinary (no tuck)');
  assert.match((await page.getByTestId('switch-expected').textContent()) || '', /outside/i);
  await page.getByTestId('sim-view-toggle').click();
  await page.getByTestId('sim-marker-2').click();
  await page.waitForTimeout(60);
  assert.equal((await simAttrs()).phaseKey, 'h1-through');
  await page.screenshot({ path: '.test/instructional/switch-flat-edge.png', fullPage: true });

  await jumpRowKnot(2, 1);
  await page.waitForTimeout(90);
  const rtB = await simAttrs();
  assert.equal(rtB.row, 2);
  assert.equal(rtB.phaseKey, 'row');
  assert.match(await simCaption(), /Move to row 2|رفتن به رج/i);
  assert.equal((await locState()).pos, 1);

  await openJump();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  assert.equal(await page.getByTestId('finishing-guide').getAttribute('data-closure'), 'loop');
  await page.getByTestId('finish-step-3').click();
  assert.match((await page.getByTestId('finish-action').textContent()) || '', /loop/i);
  assert.match((await page.getByTestId('finish-action').textContent()) || '', /braid/i);
  await page.screenshot({ path: '.test/instructional/finishing-loop.png', fullPage: true });
  assert.deepEqual(await progressOf('proj-b'), savedB, 'Flat Alpha preview/finishing never writes progress');

  // ---------------- Project C: manually edited pattern --------------------
  await page.goto(url + '/#/project/proj-c');
  await page.getByTestId('project-hub').waitFor();
  await page.goto(url + '/#/weave/proj-c');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle();
  await openJump();
  assert.equal(await page.locator('.coach-map-cell[role=gridcell]').count(), 50, 'edited pattern keeps the project plan grid (5×10 render at 2.4 cm)');
  const mapColors = await page.locator('.coach-map-cell[role=gridcell]').evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).backgroundColor))]);
  assert.deepEqual([...mapColors].sort(), ['rgb(243, 234, 216)', 'rgb(34, 160, 107)'].sort(), 'edited green pattern plus only the plan background rows; no old source colour');
  const greenCells = await page.locator('.coach-map-cell[role=gridcell]').evaluateAll((els) => els.filter((e) => getComputedStyle(e).backgroundColor === 'rgb(34, 160, 107)').length);
  assert.equal(greenCells, 30, 'the full 5×6 edited motif occupies the map');
  await page.getByTestId('coach-cell-16').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  assert.equal((await locState()).knot, 16);
  await page.waitForTimeout(320);
  assert.ok((await hasCanvasColor(34, 160, 107)) > 5, 'workbench renders the edited green knot colour from the project plan');
  const pC = await readProject('proj-c');
  assert.equal(pC.manualEdited, true);
  assert.equal(pC.motif.cells.every((v) => v === 1), true);

  // ---------------- Contrast project, themes, RTL, lessons -----------------
  await page.goto(url + '/#/settings');
  await page.getByRole('heading', { name: 'Weaving assistant' }).waitFor();
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await page.getByRole('radio', { name: 'تیره' }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.dataset.theme === 'dark');

  // Persian dark mode: same physical plan/progress and fixed diagram paper.
  await page.goto(url + '/#/weave/proj-a');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle();
  const faState = await locState();
  assert.equal(faState.level, 'beginner');
  assert.deepEqual(
    { knot: faState.knot, savedAction: faState.savedAction, phase: faState.phase },
    { knot: savedBefore.knot, savedAction: String(savedBefore.action), phase: savedBefore.hitchPhase },
    'Persian RTL dark mode reopens the identical physical knot/action/half-hitch phase',
  );
  assert.equal(await page.locator('.weaving-canvas').first().evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE, 'workbench keeps its neutral craft surface in dark mode');
  const faDrawn = await canvasStats();
  assert.ok(faDrawn.colors >= 8, 'workbench draws the physical state in Persian dark mode');
  await page.screenshot({ path: '.test/instructional/fa-dark-coach.png', fullPage: true });
  await overflow('fa-dark coach 390');
  await page.setViewportSize({ width: 320, height: 680 });
  await overflow('fa-dark coach 320');
  await page.screenshot({ path: '.test/instructional/fa-dark-coach-320.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + '/#/project/proj-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  assert.ok(((await page.getByTestId('setup-hold').textContent()) || '').length > 10, 'Persian setup hold reference present');
  assert.ok(((await page.getByTestId('setup-move').textContent()) || '').length > 10, 'Persian setup move reference present');
  assert.deepEqual(await progressOf('proj-a'), savedBefore, 'language/theme switch never mutates physical progress');
  await page.screenshot({ path: '.test/instructional/fa-dark-setup.png', fullPage: true });
  await overflow('fa-dark setup 390');

  // Contrast threads: black base, white and base-like cream working threads.
  await page.goto(url + '/#/weave/proj-contrast');
  await page.getByTestId('coach-action').waitFor();
  await waitIdle();
  assert.equal(await page.locator('.weaving-canvas').first().evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE, 'workbench surface stays neutral with black/white/similar threads');
  const contrastDrawn = await canvasStats();
  assert.ok(contrastDrawn.colors >= 8 && contrastDrawn.dark > 0 && contrastDrawn.light > 0, 'black, white and cream threads are all drawn with contrast on the workbench');
  await page.screenshot({ path: '.test/instructional/contrast-fa-dark.png', fullPage: true });
  await overflow('contrast 390');

  // Shared visuals in the Academy + finishing practice + return to project.
  await page.goto(url + '/#/learn/flatalpha');
  await page.getByTestId('switch-lab').waitFor();
  await page.getByTestId('lab-phase-2').click();
  assert.match((await page.getByTestId('lab-caption').textContent()) || '', /Lay the old thread across|نیم‌گره اول عبور بده/i);
  await page.getByTestId('lab-view-back').click();
  assert.equal(await page.getByTestId('lab-view-back').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.switch-lab-stage [data-testid=sim-canvas]').evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE);
  assert.equal(await page.locator('.switch-lab-stage [data-testid=weaving-simulator]').getAttribute('data-view'), 'back');
  assert.equal(await page.locator('.switch-lab-stage [data-testid=weaving-simulator]').getAttribute('data-phase-key'), 'tuck');
  await page.screenshot({ path: '.test/instructional/lesson-flat-lab-fa-dark.png', fullPage: true });
  await page.goto(url + '/#/learn/finishing');
  await page.getByTestId('finishing-lesson-practice').waitFor();
  assert.equal(await page.locator('.finishing-guide').first().getAttribute('data-closure'), 'braids');
  await page.locator('.finishing-practice').getByRole('radio', { name: /حلقه/ }).click();
  await page.waitForFunction(() => document.querySelector('.finishing-practice .finishing-guide')?.getAttribute('data-closure') === 'loop');
  await page.screenshot({ path: '.test/instructional/lesson-finishing-fa-dark.png', fullPage: true });
  await page.goto(url + '/#/learn/knot-school');
  await page.getByTestId('knot-school-next').waitFor();
  await page.getByTestId('knot-school-next').click();
  await page.locator('.knot-school [data-testid=sim-canvas]').waitFor();
  assert.equal(await page.locator('.knot-school [data-testid=sim-canvas]').evaluate((e) => getComputedStyle(e).backgroundColor), SURFACE);
  await page.screenshot({ path: '.test/instructional/lesson-knot-school-fa-dark.png', fullPage: true });
  assert.equal(await page.getByTestId('lesson-project-return').count(), 1, 'lesson offers contextual return to the project');

  // Responsive matrix for key views (390/430/320) and 320 setup.
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(url + '/#/project/proj-a');
  await page.getByTestId('project-hub').waitFor();
  await page.getByTestId('project-stage-prepare').click();
  await page.getByTestId('preparation-guide').waitFor();
  await page.getByTestId('prep-step-3').click();
  await overflow('setup 320');
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await overflow('coach 430');
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(url + '/#/weave/proj-b');
  await page.getByTestId('coach-action').waitFor();
  await overflow('coach desktop');
  await page.setViewportSize({ width: 390, height: 844 });

  // Offline PWA reload still shows the project-specific coach.
  await page.goto(url + '/#/');
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, {}, { timeout: 15000 }).catch(() => {});
  if (await page.evaluate(() => navigator.serviceWorker?.controller !== null)) {
    await context.setOffline(true);
    await page.goto(url + '/#/weave/proj-a');
    await page.reload();
    await page.getByTestId('coach-action').waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId('weaving-simulator').isVisible(), true);
    await context.setOffline(false);
  }

  assert.deepEqual(errors, [], 'no page errors');
  console.log('Instructional validation passed', JSON.stringify({ projects: projects.map((p) => p.id), standardMarkers: markersA, flatMarkers: markersB }));
} finally {
  await page?.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
