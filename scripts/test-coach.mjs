// Browser validation for navigable weaving coach, preview/practice mode and
// preservation of exact saved weaving progress.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/coach', { recursive: true });
const port = 5185;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const url = `http://127.0.0.1:${port}`;
let page;
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });

  const rows = [
    '0011220',
    '2210001',
    '0112201',
    '1020120',
    '0001112',
    '1200120',
    '2220001',
    '0110221',
  ];
  const seed = await page.evaluate(async (rowsIn) => {
    const palette = ['#f3ead8', '#d7262c', '#1f4fa0'];
    const cells = rowsIn.join('').split('').map((c) => Number(c === '1' ? 1 : c === '2' ? 2 : 0));
    const motif = { w: 7, h: 8, palette, bg: 0, cells };
    const baseBracelet = {
      wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2, thread: 'standard', tension: 'normal',
      layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true,
      carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0,
      widthRequestCm: 2.1, fitAllowanceCm: 1,
    };
    const now = Date.now();
    const projects = [
      {
        schema: 1, id: 'coach-standard', name: 'Coach Standard', createdAt: now, updatedAt: now, favorite: false,
        status: 'weaving', stage: 'weave', motif,
        bracelet: { ...baseBracelet },
        progress: { knot: 2, action: 1, hitchPhase: 0, done: false, seconds: 42, updatedAt: now },
      },
      {
        schema: 1, id: 'coach-flat', name: 'Coach Flat Alpha', createdAt: now, updatedAt: now, favorite: false,
        status: 'weaving', stage: 'weave', motif,
        bracelet: { ...baseBracelet, carry: 'float', colorSwitch: 'flat' },
        progress: { knot: 4, action: 0, hitchPhase: 0, done: false, seconds: 63, updatedAt: now },
      },
    ];
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    await new Promise((res, rej) => {
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      for (const p of projects) store.put(p);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
    return { projects };
  }, rows);

  const readProject = (id) => page.evaluate(async (pid) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get(pid); r.onsuccess = () => res(r.result); });
    db.close();
    return p;
  }, id);
  const location = () => page.getByTestId('coach-location').evaluate((el) => ({
    knotIndex: Number(el.getAttribute('data-knot-index')), row: Number(el.getAttribute('data-row')),
    pos: Number(el.getAttribute('data-pos')), mode: el.getAttribute('data-mode'),
  }));
  const openJump = async () => {
    await page.getByTestId('coach-jump-open').click();
    await page.getByTestId('coach-jump-panel').waitFor();
  };
  const waitMode = (mode) => page.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
  const screenshotCheck = async (name) => {
    await page.screenshot({ path: `.test/coach/${name}.png`, fullPage: true });
    const layout = await page.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
    assert.ok(layout.sw <= layout.iw + 1, `${name} horizontal overflow: ${JSON.stringify(layout)}`);
    return layout;
  };

  // Reload so the app store picks up the seeded projects.
  await page.reload();
  await page.goto(url + '/#/');
  await page.getByTestId('cta-create').waitFor();

  // Standard Alpha project.
  await page.goto(url + '/#/weave/coach-standard');
  await page.getByTestId('coach-mode').waitFor();
  assert.equal(await page.getByTestId('coach-mode').getAttribute('data-mode'), 'weave');
  assert.deepEqual(await location(), { knotIndex: 2, row: 1, pos: 3, mode: 'weave' });
  assert.equal(await page.getByTestId('coach-action').getAttribute('data-saved-action'), '1');
  const initialActionText = await page.getByTestId('coach-action').textContent();
  const savedBefore = await readProject('coach-standard');
  assert.equal(savedBefore.progress.knot, 2);
  assert.equal(savedBefore.progress.action, 1);

  // Direct navigation enters Preview / Practice without touching real progress.
  await page.getByTestId('coach-next-switch').click();
  await waitMode('preview');
  assert.equal(await page.getByTestId('coach-preview-banner').count(), 1);
  assert.equal(await page.getByTestId('coach-return-weave').count(), 1);
  assert.equal(await page.getByTestId('coach-set-progress').count(), 1);
  const firstSwitchLoc = await location();
  assert.ok(firstSwitchLoc.knotIndex > 2, 'next switch jumps forward into the pattern');
  assert.equal(await page.getByTestId('coach-switch').count(), 1);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'standard');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  assert.equal(await page.locator('.switch-details').evaluate((e) => e.hasAttribute('open')), true, 'jumped switch shows its complete step sequence');
  let afterPreview = await readProject('coach-standard');
  assert.equal(afterPreview.progress.knot, 2, 'preview jump does not mark knots complete');
  assert.equal(afterPreview.progress.action, 1);

  // Demo stepping in preview never persists.
  const previewActionBefore = await page.getByTestId('coach-action').textContent();
  await page.getByTestId('next-knot').click();
  await page.waitForTimeout(150);
  assert.notEqual(await page.getByTestId('coach-action').textContent(), previewActionBefore, 'preview demo can step through actions');
  afterPreview = await readProject('coach-standard');
  assert.equal(afterPreview.progress.action, 1, 'preview demo leaves saved action unchanged');

  // Previous/next colour switch, row and knot navigation.
  const otherSwitch = await page.getByTestId('coach-next-switch').isEnabled() ? 'coach-next-switch' : 'coach-prev-switch';
  await page.getByTestId(otherSwitch).click();
  await waitMode('preview');
  const secondSwitchLoc = await location();
  assert.notEqual(secondSwitchLoc.knotIndex, firstSwitchLoc.knotIndex);
  await page.getByTestId('coach-prev-knot').click();
  assert.equal((await location()).knotIndex, secondSwitchLoc.knotIndex - 1);
  await page.getByTestId('coach-next-knot').click();
  assert.equal((await location()).knotIndex, secondSwitchLoc.knotIndex);
  const rowAtSwitch = (await location()).row;
  if (await page.getByTestId('coach-prev-row').isEnabled()) {
    await page.getByTestId('coach-prev-row').click();
    assert.equal((await location()).row, rowAtSwitch - 1);
    await page.getByTestId('coach-next-row').click();
    assert.equal((await location()).row, rowAtSwitch);
  } else {
    await page.getByTestId('coach-next-row').click();
    assert.equal((await location()).row, rowAtSwitch + 1);
    await page.getByTestId('coach-prev-row').click();
    assert.equal((await location()).row, rowAtSwitch);
  }

  // Pattern preview map: tap any knot cell.
  await openJump();
  const cellCount = await page.locator('.coach-map-cell[role=gridcell]').count();
  assert.equal(cellCount, 56, 'pattern preview renders every knot cell');
  const cell35 = page.getByTestId('coach-cell-35');
  assert.ok(await page.getByTestId('coach-pattern-map').isVisible());
  await cell35.click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  assert.equal((await location()).knotIndex, 35, 'tapping a pattern cell opens that exact knot');
  assert.equal((await readProject('coach-standard')).progress.knot, 2, 'pattern tap never changes progress');

  // Jump to a specific row and knot.
  await openJump();
  await page.getByTestId('coach-jump-row-input').fill('4');
  await page.getByTestId('coach-jump-pos-input').fill('3');
  await page.getByTestId('coach-jump-go').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  assert.deepEqual(await location(), { knotIndex: 23, row: 4, pos: 3, mode: 'preview' });

  // Event filters and event list cover all required categories.
  await openJump();
  const filterIds = ['all', 'first', 'row', 'new-color', 'reuse-color', 'interior-switch', 'edge-switch', 'finish'];
  for (const id of filterIds) assert.equal(await page.getByTestId('coach-filter-' + id).count(), 1, 'event filter ' + id);
  for (const kind of ['first', 'row', 'new-color', 'reuse-color', 'interior-switch', 'edge-switch']) {
    await page.getByTestId('coach-filter-' + kind).click();
    const events = page.locator('.coach-event');
    assert.ok((await events.count()) >= 1, `event filter ${kind} has events`);
    const tags = await events.evaluateAll((els) => els.map((e) => e.getAttribute('data-tags') || ''));
    assert.ok(tags.every((t) => t.split(' ').includes(kind)), `filter ${kind} lists matching events`);
  }
  await page.getByTestId('coach-filter-row').click();
  assert.equal(await page.locator('.coach-event').count(), 7, 'row-turn events for rows 2..8');
  await page.getByTestId('coach-filter-edge-switch').click();
  const edgeEvent = page.locator('.coach-event').filter({ has: page.locator('[data-tag="edge-switch"]') }).first();
  const edgeKnot = Number(await edgeEvent.getAttribute('data-knot'));
  await edgeEvent.click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  assert.equal((await location()).knotIndex, edgeKnot);
  assert.match(await page.getByTestId('coach-switch').getAttribute('data-location'), /edge/);
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-technique'), 'standard');
  assert.equal(await page.getByTestId('coach-switch').getAttribute('data-tuck'), '0');
  assert.match(await page.getByTestId('switch-expected').textContent(), /outside this knot/);
  assert.equal(await page.locator('.switch-sequence li').filter({ hasText: /tuck|sandwich|between the two half-hitches/i }).count(), 0, 'Standard Alpha never shows a Flat tuck move');

  // Finishing event opens the finish preview, and returning restores exact weave state.
  await openJump();
  await page.getByTestId('coach-filter-finish').click();
  await page.getByTestId('coach-event-finish').click();
  await page.getByTestId('coach-finish-preview').waitFor();
  assert.equal((await readProject('coach-standard')).progress.knot, 2);
  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  assert.deepEqual(await location(), { knotIndex: 2, row: 1, pos: 3, mode: 'weave' });
  assert.equal(await page.getByTestId('coach-action').getAttribute('data-saved-action'), '1');
  assert.equal(await page.getByTestId('coach-action').textContent(), initialActionText, 'returning restores the exact saved action');

  // Reload during preview restores the exact saved weaving position, not the preview cursor.
  await openJump();
  await page.getByTestId('coach-jump-row-input').fill('6');
  await page.getByTestId('coach-jump-pos-input').fill('2');
  await page.getByTestId('coach-jump-go').click();
  await waitMode('preview');
  assert.equal((await location()).row, 6);
  await page.reload();
  await page.getByTestId('coach-mode').waitFor();
  assert.equal(await page.getByTestId('coach-mode').getAttribute('data-mode'), 'weave');
  assert.deepEqual(await location(), { knotIndex: 2, row: 1, pos: 3, mode: 'weave' });
  assert.equal(await page.getByTestId('coach-action').getAttribute('data-saved-action'), '1');
  assert.equal(await page.getByTestId('coach-action').textContent(), initialActionText);

  // Set my progress here requires confirmation and never silently marks skipped knots.
  await openJump();
  await page.getByTestId('coach-jump-row-input').fill('4');
  await page.getByTestId('coach-jump-pos-input').fill('3');
  await page.getByTestId('coach-jump-go').click();
  await waitMode('preview');
  let dialogMsg = '';
  page.once('dialog', async (d) => { dialogMsg = d.message(); await d.dismiss(); });
  await page.getByTestId('coach-set-progress').click();
  await page.waitForTimeout(200);
  assert.match(dialogMsg, /marked complete|skipped knots are not verified/i, 'confirmation explains skipped knots');
  assert.equal((await readProject('coach-standard')).progress.knot, 2, 'cancelled set-progress keeps real progress');
  assert.equal(await page.getByTestId('coach-mode').getAttribute('data-mode'), 'preview');
  page.once('dialog', async (d) => { await d.accept(); });
  await page.getByTestId('coach-set-progress').click();
  await waitMode('weave');
  assert.deepEqual(await location(), { knotIndex: 23, row: 4, pos: 3, mode: 'weave' });
  await page.waitForFunction(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get('coach-standard'); r.onsuccess = () => res(r.result); });
    db.close();
    return p?.progress?.knot === 23 && p?.progress?.action === 0 && p?.progress?.hitchPhase === 0;
  }, {}, { timeout: 15000 });
  await page.getByTestId('next-knot').click();
  await page.waitForFunction(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get('coach-standard'); r.onsuccess = () => res(r.result); });
    db.close();
    return p?.progress?.knot === 23 && p?.progress?.action === 1;
  }, {}, { timeout: 15000 });
  // Move progress backward with explicit confirmation.
  await openJump();
  await page.getByTestId('coach-jump-row-input').fill('2');
  await page.getByTestId('coach-jump-pos-input').fill('1');
  await page.getByTestId('coach-jump-go').click();
  await waitMode('preview');
  dialogMsg = '';
  page.once('dialog', async (d) => { dialogMsg = d.message(); await d.accept(); });
  await page.getByTestId('coach-set-progress').click();
  await waitMode('weave');
  assert.match(dialogMsg, /Later knots will not count as complete/i);
  assert.equal((await readProject('coach-standard')).progress.knot, 7);
  await screenshotCheck('coach-standard-390');

  // Flat Alpha project: interior tuck vs ordinary edge switch.
  await page.goto(url + '/#/weave/coach-flat');
  await page.getByTestId('coach-mode').waitFor();
  assert.equal(await page.getByTestId('coach-mode').getAttribute('data-mode'), 'weave');
  assert.equal((await location()).knotIndex, 4);
  const flatBefore = await readProject('coach-flat');
  assert.equal(flatBefore.progress.knot, 4);
  await openJump();
  await page.getByTestId('coach-filter-interior-switch').click();
  let interiorEvent = page.locator('.coach-event[data-tags*="interior-switch"][data-tags*="reuse-color"]').first();
  if (!(await interiorEvent.count())) interiorEvent = page.locator('.coach-event').filter({ has: page.locator('[data-tag="interior-switch"]') }).first();
  await interiorEvent.click();
  await waitMode('preview');
  const flatSwitch = page.getByTestId('coach-switch');
  await flatSwitch.waitFor();
  assert.equal(await flatSwitch.getAttribute('data-technique'), 'flat');
  assert.equal(await flatSwitch.getAttribute('data-tuck'), '1');
  assert.equal(await flatSwitch.getAttribute('data-location'), 'inside the row');
  assert.match(await flatSwitch.textContent(), /Flat Alpha colour switch/);
  assert.equal(await page.locator('.switch-details').evaluate((e) => e.hasAttribute('open')), true);
  assert.ok((await page.locator('.switch-sequence li').allTextContents()).some((t) => /across the first half-hitch|tuck/i.test(t)), 'Flat Alpha interior sequence includes the tuck step');
  assert.match(await page.getByTestId('switch-expected').textContent(), /trapped between the two half-hitches/);
  assert.equal((await readProject('coach-flat')).progress.knot, 4, 'previewing Flat Alpha switch keeps progress');

  await openJump();
  await page.getByTestId('coach-filter-edge-switch').click();
  const flatEdgeEvent = page.locator('.coach-event').filter({ has: page.locator('[data-tag="edge-switch"]') }).first();
  await flatEdgeEvent.click();
  await waitMode('preview');
  assert.equal(await flatSwitch.getAttribute('data-technique'), 'flat');
  assert.equal(await flatSwitch.getAttribute('data-tuck'), '0');
  assert.match(await flatSwitch.getAttribute('data-location'), /edge/);
  assert.match(await flatSwitch.textContent(), /ordinary edge switch/);
  assert.match(await page.getByTestId('switch-expected').textContent(), /outside this knot/);
  assert.equal(await page.locator('.switch-sequence li').filter({ hasText: /across the first half-hitch|tuck the previous thread/i }).count(), 0, 'Flat Alpha edge switch is ordinary, never tucked');
  await page.getByTestId('coach-return-weave').click();
  await waitMode('weave');
  assert.equal((await location()).knotIndex, 4);
  const flatAfter = await readProject('coach-flat');
  assert.equal(flatAfter.progress.knot, 4);
  assert.equal(flatAfter.progress.action, 0);
  await page.setViewportSize({ width: 320, height: 680 });
  await openJump();
  await screenshotCheck('coach-jump-320');
  await page.locator('.sheet-head .iconbtn').click();
  await screenshotCheck('coach-main-320');
  await page.setViewportSize({ width: 390, height: 844 });

  assert.deepEqual(errors, []);
  console.log('Coach browser checks passed', JSON.stringify({ cells: cellCount, projects: seed.projects.map((p) => p.id) }));
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
