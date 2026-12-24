// Records video evidence: jump to a later colour switch in Preview mode, then
// navigate Next continuously through every remaining action, half-hitch, knot
// and row to the finishing preview (with a Back/Next knot-boundary check).
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs/promises';

const port = 5188;
const outDir = '.test/coach/video';
await fs.mkdir(outDir, { recursive: true });
await fs.mkdir('docs/coach', { recursive: true });
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const url = `http://127.0.0.1:${port}`;
const width = 700, height = 1300;
const context = await browser.newContext({ viewport: { width, height }, recordVideo: { dir: outDir, size: { width, height } } });
const page = await context.newPage();
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  const rows = [
    '0011220', '2210001', '0112201', '1020120',
    '0001112', '1200120', '2220001', '0110221',
  ];
  await page.evaluate(async (rowsIn) => {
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
    const p = {
      schema: 1, id: 'coach-video', name: 'Coach Video', createdAt: now, updatedAt: now, favorite: false,
      status: 'weaving', stage: 'weave', motif, bracelet: { ...baseBracelet },
      progress: { knot: 2, action: 1, hitchPhase: 0, done: false, seconds: 42, updatedAt: now },
    };
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    await new Promise((res, rej) => {
      const tx = db.transaction('projects', 'readwrite');
      tx.objectStore('projects').put(p);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
  }, rows);
  await page.reload();
  await page.goto(url + '/#/weave/coach-video');
  await page.getByTestId('coach-mode').waitFor();
  await page.waitForTimeout(800);

  const state = () => page.evaluate(() => {
    const loc = document.querySelector('[data-testid=coach-location]');
    const head = document.querySelector('.coach-step-head small');
    const action = document.querySelector('[data-testid=coach-action]');
    return {
      knot: loc ? Number(loc.getAttribute('data-knot-index')) : null,
      row: loc ? Number(loc.getAttribute('data-row')) : null,
      pos: loc ? Number(loc.getAttribute('data-pos')) : null,
      mode: loc?.getAttribute('data-mode') || document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') || null,
      actions: head?.textContent?.trim() || '',
      phase: action ? Number(action.getAttribute('data-hitch-phase')) : null,
      finish: !!document.querySelector('[data-testid=coach-finish-preview]'),
    };
  });

  // Show the jump panel and jump to a late colour switch.
  await page.getByTestId('coach-jump-open').click();
  await page.getByTestId('coach-jump-panel').waitFor();
  const events = await page.locator('.coach-event').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid'),
    tags: (e.getAttribute('data-tags') || '').split(' '),
    knot: Number(e.getAttribute('data-knot')),
    text: e.textContent || '',
    row: Number((e.textContent || '').match(/Row (\d+)/)?.[1] || 0),
  })));
  const switchEvents = events.filter((e) => (e.tags.includes('interior-switch') || e.tags.includes('edge-switch')) && e.row === 7 && e.knot < 55);
  const target = switchEvents[switchEvents.length - 1];
  if (!target) throw new Error('no row-7 switch event');
  await page.getByTestId(target.id).scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  await page.getByTestId(target.id).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid=coach-jump-panel]'));
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);

  // Step Next continuously from the jumped switch through every remaining action.
  let prev = await state();
  let clicks = 0;
  let boundaryChecked = false;
  while (!prev.finish) {
    await page.getByTestId('next-knot').click();
    await page.waitForTimeout(130);
    clicks++;
    const cur = await state();
    if (cur.finish) {
      prev = cur;
      break;
    }
    if (!boundaryChecked && cur.knot !== prev.knot) {
      // Pause on the new knot, step Back to the previous knot's last action,
      // then Next again to show continuous Back/Next across the boundary.
      await page.waitForTimeout(350);
      await page.getByTestId('coach-back').click();
      await page.waitForTimeout(500);
      await page.getByTestId('next-knot').click();
      await page.waitForTimeout(450);
      boundaryChecked = true;
      prev = await state();
      continue;
    }
    if (cur.knot !== prev.knot) await page.waitForTimeout(220);
    prev = cur;
    if (clicks > 1100) throw new Error('video stepping did not terminate');
  }
  if (!prev.finish) throw new Error('did not reach finishing preview');
  await page.waitForTimeout(1600);
  const finalState = await state();
  await context.close();
  const videoPath = await page.video()?.path().catch(() => null);
  if (!videoPath) throw new Error('no video path');
  const dest = 'docs/coach/continuous-navigation.webm';
  await fs.copyFile(videoPath, dest);
  const stat = await fs.stat(dest);
  console.log('Recorded coach navigation video', JSON.stringify({ targetKnot: target.knot, targetRow: target.row, clicks, boundaryChecked, finalState, video: dest, bytes: stat.size }));
} finally {
  await context.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
