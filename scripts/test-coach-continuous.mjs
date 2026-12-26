// Continuous coach navigation regression test.
// Jumps to a later colour switch, then steps Next through every remaining
// action/half-hitch/knot/row to the finishing preview; verifies Back across
// actions, half-hitches and knot boundaries, animation reset after jumps,
// fast mode, Flat Alpha interior switches, and that Preview never writes
// actual weaving progress.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/coach', { recursive: true });
const port = 5187;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const url = `http://127.0.0.1:${port}`;
let page;
const errors = [];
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
const TOTAL_KNOTS = 56;
const PLAN_ROWS = 8;

const pick = (s) => ({ knot: s.knot, actionIndex: s.actionIndex, phase: s.phase, actionText: s.actionText, stepTitle: s.stepTitle });

try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });

  await page.evaluate(async ({ rowsIn }) => {
    const palette = ['#f3ead8', '#d7262c', '#1f4fa0'];
    const cells = rowsIn.join('').split('').map((c) => Number(c));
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
        progress: { knot: 4, action: 2, hitchPhase: 1, done: false, seconds: 42, updatedAt: now },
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
  }, { rowsIn: rows });

  const readProject = (id) => page.evaluate(async (pid) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get(pid); r.onsuccess = () => res(r.result); });
    db.close();
    return p;
  }, id);

  const state = () => page.evaluate(() => {
    const loc = document.querySelector('[data-testid=coach-location]');
    const action = document.querySelector('[data-testid=coach-action]');
    const head = document.querySelector('.coach-step-head small');
    const next = document.querySelector('[data-testid=next-knot]');
    const back = document.querySelector('[data-testid=coach-back]');
    const switchEl = document.querySelector('[data-testid=coach-switch]');
    const m = (head?.textContent || '').match(/(\d+)\s*\/\s*(\d+)/);
    const details = document.querySelector('.switch-details');
    const play = document.querySelector('.anim-ctl button[aria-pressed]');
    const phaseBtns = [...document.querySelectorAll('.coach-phase-buttons .chip')];
    return {
      knot: loc ? Number(loc.getAttribute('data-knot-index')) : null,
      row: loc ? Number(loc.getAttribute('data-row')) : null,
      pos: loc ? Number(loc.getAttribute('data-pos')) : null,
      mode: loc?.getAttribute('data-mode') || document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') || null,
      actionIndex: m ? Number(m[1]) - 1 : null,
      actionCount: m ? Number(m[2]) : null,
      phase: action ? Number(action.getAttribute('data-hitch-phase')) : null,
      actionText: action?.textContent?.trim() || '',
      stepTitle: document.querySelector('.coach-instruction .coach-step-head .studio-eyebrow')?.textContent?.trim() || document.querySelector('.coach-instruction h2')?.textContent?.trim() || '',
      nextLabel: next?.textContent?.trim() || '',
      backDisabled: back?.disabled ?? null,
      switchVisible: !!switchEl,
      switchTechnique: switchEl?.getAttribute('data-technique') ?? null,
      switchLocation: switchEl?.getAttribute('data-location') ?? null,
      switchTuck: switchEl?.getAttribute('data-tuck') ?? null,
      switchDetailsOpen: details ? details.hasAttribute('open') : null,
      switchSequenceCount: document.querySelectorAll('.switch-sequence li').length,
      finish: !!document.querySelector('[data-testid=coach-finish-preview]'),
      finishText: document.querySelector('[data-testid=coach-finish-preview]')?.textContent || '',
      playLabel: play?.getAttribute('aria-label') || null,
      playPressed: play?.getAttribute('aria-pressed') || null,
      phasePressed: phaseBtns.findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
      savedAction: action?.getAttribute('data-saved-action') || null,
    };
  });

  const openJump = async () => {
    await page.getByTestId('coach-jump-open').click();
    await page.getByTestId('coach-jump-panel').waitFor();
  };
  const waitMode = (mode) => page.waitForFunction((m) => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === m, mode);
  const clickNext = async () => {
    await page.getByTestId('next-knot').click();
    await page.waitForTimeout(15);
    return state();
  };
  const clickBack = async () => {
    await page.getByTestId('coach-back').click();
    await page.waitForTimeout(15);
    return state();
  };

  const listEvents = () => page.locator('.coach-event').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid'),
    tags: (e.getAttribute('data-tags') || '').split(' '),
    knot: Number(e.getAttribute('data-knot')),
    text: e.textContent || '',
    row: Number((e.textContent || '').match(/Row (\d+)/)?.[1] || 0),
  })));

  const jumpEventById = async (id) => {
    await openJump();
    await page.getByTestId(id).click();
    await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
    await waitMode('preview');
    return state();
  };

  await page.reload();
  await page.goto(url + '/#/');
  await page.getByTestId('cta-create').waitFor();

  // ---------------------------------------------------------------------
  // Standard Alpha: jump to a late colour switch and traverse to the end.
  // ---------------------------------------------------------------------
  await page.goto(url + '/#/weave/coach-standard');
  await page.getByTestId('coach-mode').waitFor();
  const initial = await state();
  assert.equal(initial.mode, 'weave');
  assert.equal(initial.knot, 4);
  assert.equal(initial.actionIndex, 2);
  assert.equal(initial.phase, 1);
  assert.equal(initial.phasePressed, 1, 'saved sub-phase is shown on load');
  assert.equal(initial.savedAction, '2');
  const initialActionText = initial.actionText;
  const savedBefore = await readProject('coach-standard');
  assert.deepEqual(
    { knot: savedBefore.progress.knot, action: savedBefore.progress.action, hitchPhase: savedBefore.progress.hitchPhase, done: savedBefore.progress.done },
    { knot: 4, action: 2, hitchPhase: 1, done: false },
  );

  await openJump();
  const allEvents = await listEvents();
  const switchEvents = allEvents.filter((e) => e.tags.includes('interior-switch') || e.tags.includes('edge-switch'));
  assert.ok(switchEvents.length > 0, 'fixture has colour switch events');
  const lateInRange = switchEvents.filter((e) => e.row >= 5 && e.row < PLAN_ROWS && e.knot < TOTAL_KNOTS - 4);
  const latePool = (lateInRange.length ? lateInRange : switchEvents.filter((e) => e.knot > 10 && e.knot < TOTAL_KNOTS - 4)).sort((a, b) => a.knot - b.knot);
  const targetEvent = latePool[latePool.length - 1];
  assert.ok(targetEvent, 'there is a later colour switch with remaining knots and rows');
  assert.ok(targetEvent.knot > initial.knot + 10, `target switch is far into pattern (knot ${targetEvent.knot})`);
  assert.ok(targetEvent.row < PLAN_ROWS, `target switch is before the last row (row ${targetEvent.row})`);
  await page.getByTestId(targetEvent.id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  let target = await state();
  assert.equal(target.knot, targetEvent.knot);
  assert.equal(target.row, targetEvent.row);
  assert.equal(target.mode, 'preview');
  assert.equal(target.switchVisible, true, 'jump opens the target colour-switch card');
  assert.equal(target.switchDetailsOpen, true, 'jump opens the complete switch movement sequence');
  assert.ok(target.switchSequenceCount >= 4, 'switch thread state and steps are shown');
  assert.equal(target.savedAction, '2');
  const firstTarget = target;
  assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'jumping never writes progress');

  // Animation/state reset after jump and full interactivity afterwards.
  assert.equal(target.playLabel, 'Play');
  await page.locator('.anim-ctl button[aria-pressed]').click();
  await page.waitForTimeout(60);
  let playing = await state();
  assert.equal(playing.playLabel, 'Pause', 'playback can be started in preview');
  assert.equal(playing.playPressed, 'true');
  await page.getByTestId('coach-next-knot').click();
  await page.waitForTimeout(30);
  let afterJumpAway = await state();
  assert.equal(afterJumpAway.mode, 'preview');
  assert.equal(afterJumpAway.knot, target.knot + 1);
  assert.equal(afterJumpAway.playLabel, 'Play', 'jumping stops/reset animation playback');
  assert.equal(afterJumpAway.playPressed, 'false');
  assert.notEqual(afterJumpAway.switchDetailsOpen, true, 'switch details do not stay stuck open on another knot');
  target = await jumpEventById(targetEvent.id);
  assert.deepEqual(pick(target), pick(firstTarget), 'jump event remains fully interactive and targets the same switch step after another jump');
  assert.equal(target.switchDetailsOpen, true, 'jump event remains fully interactive after another jump');
  assert.equal(target.playLabel, 'Play');
  assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'preview jumps and playback never write progress');

  // Continuous Next through every remaining action, half-hitch, knot and row.
  let prev = await state();
  let forwardClicks = 0;
  const visitedKnots = new Set([prev.knot]);
  const visitedRows = new Set([prev.row]);
  const switchKnots = new Set(prev.switchVisible ? [prev.knot] : []);
  let actionBackTested = false;
  let hitchBackTested = false;
  let knotBoundaryBackTested = false;
  let rowChangeSeen = false;
  let lastKnotBeforeFinish = null;
  while (!prev.finish) {
    let cur = await clickNext();
    forwardClicks++;
    assert.ok(forwardClicks < 1200, 'continuous navigation terminates instead of looping');
    if (cur.finish) {
      lastKnotBeforeFinish = prev;
      break;
    }
    assert.equal(cur.mode, 'preview');
    assert.notDeepEqual(pick(cur), pick(prev), `Next must advance at click ${forwardClicks} (knot ${prev.knot}, action ${prev.actionIndex}, phase ${prev.phase})`);
    if (cur.knot !== prev.knot) {
      assert.equal(cur.knot, prev.knot + 1, 'Next enters the next knot sequentially');
      assert.equal(cur.actionIndex, 0, 'Next enters a newly reached knot at its first action');
      if (cur.row !== prev.row) rowChangeSeen = true;
      if (!knotBoundaryBackTested) {
        const newKnot = cur;
        const back = await clickBack();
        assert.deepEqual(pick(back), pick(prev), 'Back from the first action of a knot returns to the previous knot’s last action/phase');
        const again = await clickNext();
        assert.deepEqual(pick(again), pick(newKnot), 'Next after crossing back re-enters the next knot start');
        cur = again;
        knotBoundaryBackTested = true;
      }
    }
    if (!actionBackTested && cur.knot === prev.knot && cur.actionIndex === prev.actionIndex + 1 && cur.phase === 0) {
      const nextAction = cur;
      const back = await clickBack();
      assert.deepEqual(pick(back), pick(prev), 'Back crosses an action boundary inside a knot');
      const again = await clickNext();
      assert.deepEqual(pick(again), pick(nextAction), 'Next crosses the same action boundary forward');
      cur = again;
      actionBackTested = true;
    }
    if (!hitchBackTested && cur.knot === prev.knot && cur.actionIndex === prev.actionIndex && prev.phase === 0 && cur.phase === 1) {
      assert.match(cur.stepTitle, /Half-hitch/i);
      const b1 = await clickBack();
      assert.equal(b1.phase, 0, 'Back reverses half-hitch phase 1 → 0');
      assert.equal(b1.actionIndex, cur.actionIndex);
      const f1 = await clickNext();
      assert.equal(f1.phase, 1, 'Next advances half-hitch phase 0 → 1');
      const f2 = await clickNext();
      assert.equal(f2.phase, 2, 'Next advances half-hitch phase 1 → 2');
      const b2 = await clickBack();
      assert.equal(b2.phase, 1, 'Back reverses half-hitch phase 2 → 1');
      const f2b = await clickNext();
      assert.equal(f2b.phase, 2, 'Next returns to half-hitch phase 2');
      cur = f2b;
      hitchBackTested = true;
    }
    visitedKnots.add(cur.knot);
    visitedRows.add(cur.row);
    if (cur.switchVisible) switchKnots.add(cur.knot);
    assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'continuous preview stepping never writes progress');
    prev = cur;
  }

  assert.ok(actionBackTested, 'action-boundary Back was exercised');
  assert.ok(hitchBackTested, 'half-hitch Back was exercised');
  assert.ok(knotBoundaryBackTested, 'knot-boundary Back was exercised');
  assert.ok(rowChangeSeen, 'continuous Next crossed a row boundary');
  assert.equal(lastKnotBeforeFinish.knot, TOTAL_KNOTS - 1, 'finish preview appears only after the final knot');
  assert.equal(lastKnotBeforeFinish.actionIndex, lastKnotBeforeFinish.actionCount - 1, 'finish preview appears after the final action');
  assert.equal(visitedKnots.size, TOTAL_KNOTS - target.knot, 'every remaining knot was reached sequentially');
  for (let i = target.knot; i < TOTAL_KNOTS; i++) assert.ok(visitedKnots.has(i), `visited knot ${i}`);
  assert.deepEqual([...visitedRows].sort((a, b) => a - b), Array.from({ length: PLAN_ROWS - target.row + 1 }, (_, i) => target.row + i), 'every remaining row was traversed');
  assert.ok(switchKnots.size >= 1, 'switch cards remain available along the journey');

  const finish = await state();
  assert.equal(finish.finish, true, 'reaching the end shows the clear finishing preview');
  assert.match(finish.finishText, /FINISHING PREVIEW/i);
  assert.match(finish.finishText, /last knot|finish/i);
  assert.equal(await page.getByTestId('coach-return-weave-finish').count(), 1);
  assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'finishing preview never marks anything done');

  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  const returned = await state();
  assert.equal(returned.mode, 'weave');
  assert.equal(returned.knot, 4);
  assert.equal(returned.actionIndex, 2);
  assert.equal(returned.phase, 1);
  assert.equal(returned.phasePressed, 1);
  assert.equal(returned.actionText, initialActionText, 'returning restores exact saved knot/action/half-hitch phase');
  assert.equal(returned.savedAction, '2');
  assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'returning does not alter saved progress');

  // ---------------------------------------------------------------------
  // Fast mode in preview behaves consistently across knots.
  // ---------------------------------------------------------------------
  await page.reload();
  await page.getByTestId('coach-mode').waitFor();
  await openJump();
  await page.getByTestId(targetEvent.id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  await page.getByRole('button', { name: /Pattern & more options/i }).click();
  await page.getByRole('radio', { name: /Fast knots/i }).click();
  await page.waitForTimeout(30);
  let fastState = await state();
  assert.equal(fastState.knot, target.knot);
  assert.equal(fastState.nextLabel, 'Next knot');
  fastState = await clickNext();
  assert.equal(fastState.knot, target.knot + 1);
  assert.equal(fastState.actionIndex, 0);
  assert.equal(fastState.phase, 0);
  fastState = await clickBack();
  assert.equal(fastState.knot, target.knot, 'fast Back crosses a knot boundary');
  assert.equal(fastState.actionIndex, 0);
  fastState = await clickBack();
  assert.equal(fastState.knot, target.knot - 1, 'fast Back continues across knot boundaries');
  fastState = await clickNext();
  assert.equal(fastState.knot, target.knot, 'fast Next returns to the next knot');
  let fastClicks = 0;
  while (!fastState.finish) {
    const prevKnot = fastState.knot;
    fastState = await clickNext();
    fastClicks++;
    assert.ok(fastClicks < 100, 'fast preview terminates');
    if (!fastState.finish) {
      assert.equal(fastState.knot, prevKnot + 1, 'fast Next advances exactly one knot');
      assert.equal(fastState.actionIndex, 0);
    }
  }
  assert.equal(fastState.finish, true, 'fast preview reaches the clear ending');
  assert.match(fastState.finishText, /FINISHING PREVIEW/i);
  assert.deepEqual((await readProject('coach-standard')).progress, savedBefore.progress, 'fast preview never writes progress');
  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  const fastReturn = await state();
  assert.equal(fastReturn.knot, 4);
  assert.equal(fastReturn.actionIndex, 2);
  assert.equal(fastReturn.phase, 1, 'fast preview return restores exact saved half-hitch phase');
  assert.equal(fastReturn.savedAction, '2');
  await page.getByRole('radio', { name: /Guided actions/i }).click();
  await page.waitForTimeout(30);
  const guidedReturn = await state();
  assert.equal(guidedReturn.knot, 4);
  assert.equal(guidedReturn.actionIndex, 2);
  assert.equal(guidedReturn.phase, 1);
  assert.equal(guidedReturn.phasePressed, 1);
  assert.equal(guidedReturn.actionText, initialActionText, 'returning restores exact saved knot/action/half-hitch phase');

  // ---------------------------------------------------------------------
  // Flat Alpha: jump to an interior tuck switch and traverse continuously.
  // ---------------------------------------------------------------------
  await page.goto(url + '/#/weave/coach-flat');
  await page.getByTestId('coach-mode').waitFor();
  const flatSaved = await readProject('coach-flat');
  assert.deepEqual(
    { knot: flatSaved.progress.knot, action: flatSaved.progress.action, hitchPhase: flatSaved.progress.hitchPhase },
    { knot: 4, action: 0, hitchPhase: 0 },
  );
  await openJump();
  const flatEvents = await listEvents();
  const flatTuckEvents = flatEvents.filter((e) => e.tags.includes('interior-switch') && /interior tuck/i.test(e.text));
  assert.ok(flatTuckEvents.length > 0, 'Flat Alpha fixture has interior tuck switches');
  const flatRange = flatTuckEvents.filter((e) => e.row >= 5 && e.row < PLAN_ROWS && e.knot < TOTAL_KNOTS - 4);
  const flatPool = (flatRange.length ? flatRange : flatTuckEvents.filter((e) => e.knot < TOTAL_KNOTS - 4)).sort((a, b) => a.knot - b.knot);
  const flatTargetEvent = flatPool[flatPool.length - 1];
  await page.getByTestId(flatTargetEvent.id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await waitMode('preview');
  let flatState = await state();
  assert.equal(flatState.knot, flatTargetEvent.knot);
  assert.equal(flatState.switchTechnique, 'flat');
  assert.equal(flatState.switchTuck, '1');
  assert.equal(flatState.switchLocation, 'inside the row');
  assert.equal(flatState.switchDetailsOpen, true);
  assert.ok((await page.locator('.switch-sequence li').allTextContents()).some((t) => /tuck|across the first half-hitch/i.test(t)), 'Flat Alpha interior sequence shows the tuck move');
  assert.equal(flatState.playLabel, 'Play');
  let flatClicks = 0;
  let flatPrev = flatState;
  const flatVisitedKnots = new Set([flatState.knot]);
  while (!flatPrev.finish) {
    flatState = await clickNext();
    flatClicks++;
    assert.ok(flatClicks < 1200, 'Flat Alpha continuous navigation terminates');
    if (flatState.finish) break;
    assert.notDeepEqual(pick(flatState), pick(flatPrev), `Flat Alpha Next advances at click ${flatClicks}`);
    if (flatState.knot !== flatPrev.knot) {
      assert.equal(flatState.knot, flatPrev.knot + 1);
      assert.equal(flatState.actionIndex, 0);
      const b = await clickBack();
      assert.deepEqual(pick(b), pick(flatPrev), 'Flat Alpha Back crosses the knot boundary');
      const f = await clickNext();
      assert.deepEqual(pick(f), pick(flatState), 'Flat Alpha Next resumes at the new knot');
      flatState = f;
      assert.notEqual(flatState.switchDetailsOpen, true, 'switch details reset after leaving the switch knot');
    }
    flatVisitedKnots.add(flatState.knot);
    flatPrev = flatState;
  }
  assert.equal(flatPrev.knot, TOTAL_KNOTS - 1);
  assert.equal(flatVisitedKnots.size, TOTAL_KNOTS - flatTargetEvent.knot);
  assert.equal(flatState.finish, true, 'Flat Alpha reaches the finishing preview continuously');
  assert.deepEqual((await readProject('coach-flat')).progress, flatSaved.progress, 'Flat Alpha preview never writes progress');
  await page.getByTestId('coach-return-weave-finish').click();
  await waitMode('weave');
  const flatReturned = await state();
  assert.equal(flatReturned.knot, 4);
  assert.equal(flatReturned.actionIndex, 0);
  assert.equal(flatReturned.phase, 0);
  assert.equal(flatReturned.savedAction, '0');

  await page.screenshot({ path: '.test/coach/continuous-final.png', fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Continuous coach navigation checks passed', JSON.stringify({
    standardTargetKnot: targetEvent.knot,
    standardTargetRow: targetEvent.row,
    standardForwardClicks: forwardClicks,
    standardVisitedRows: [...visitedRows].sort((a, b) => a - b),
    standardVisitedKnots: visitedKnots.size,
    standardSwitchKnots: [...switchKnots],
    fastClicks,
    flatTargetKnot: flatTargetEvent.knot,
    flatTargetRow: flatTargetEvent.row,
    flatClicks,
    flatVisitedKnots: flatVisitedKnots.size,
  }));
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
