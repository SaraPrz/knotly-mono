// End-to-end beginner journey + mobile usability regression (390px and 320px).
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/usability', { recursive: true });
const port = 5193;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const url = `http://127.0.0.1:${port}`;
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = async (name) => {
  await page.screenshot({ path: `.test/usability/${name}.png`, fullPage: true });
  const layout = await page.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
  assert.ok(layout.sw <= layout.iw + 1, `${name} horizontal overflow: ${JSON.stringify(layout)}`);
  return layout;
};
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  await page.waitForFunction(() => !document.querySelector('[data-testid=draft-restoring]'), {}, { timeout: 30000 }).catch(() => {});
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(() => document.querySelector('.mono-result')?.getAttribute('aria-busy') === 'false' && document.querySelector('[data-testid=current-pattern-signature]') && !document.querySelector('.mono-result .spinner'), {}, { timeout: 120000 });
  // Design: picture + pattern visible; only one set of pattern choices (no duplicate raw list).
  assert.equal(await page.getByTestId('compare-options').count(), 0, 'duplicate design-stage pattern list removed');
  assert.equal(await page.getByTestId('edit-draft-pattern').count(), 1);
  await shot('journey-01-design');
  await page.getByTestId('journey-next').click();
  await page.getByTestId('size-summary').waitFor();
  await page.waitForFunction(() => { const cards = [...document.querySelectorAll('.size-width-option')]; return cards.length === 3 && cards.every((c) => { const img = c.querySelector('.size-width-art img'); return img && img.complete && img.naturalWidth > 0; }); }, {}, { timeout: 120000 });
  assert.ok((await page.getByTestId('size-summary').textContent()).includes('working threads'), 'size summary shows thread counts');
  assert.ok((await page.getByTestId('size-summary').textContent()).includes('Practical thread cut'), 'size summary shows practical thread cut');
  assert.equal(await page.getByTestId('width-fit-note').count(), 1, 'honest width guidance is visible');
  assert.equal(await page.getByTestId('size-placement').count(), 1, 'picture placement control is visible');
  assert.equal(await page.locator('.size-length-mode').count(), 0, 'duplicate length control removed');
  assert.equal(await page.getByTestId('planner-compact-summary').isVisible(), true, 'compact thread count summary visible');
  await shot('journey-02-size');
  await page.getByTestId('journey-next').click();
  await page.getByTestId('review-summary').waitFor();
  assert.equal(await page.locator('.review-advanced .mono-candidates').count(), 0, 'duplicate review pattern versions removed');
  await shot('journey-03-review');
  await page.getByTestId('journey-next').click();
  await page.getByTestId('size-step-d').waitFor();
  assert.equal(await page.getByTestId('material-setup').count(), 0, 'base-string setup check lives in setup step only');
  assert.ok(((await page.locator('.journey-heading').textContent()) || '').includes('Cut your threads'));
  await shot('journey-04-prepare');
  await page.getByTestId('journey-next').click();
  await page.getByTestId('setup-hold').waitFor();
  assert.equal(await page.locator('.setup-diagram').count(), 1, 'visual setup diagram present');
  assert.ok(((await page.getByTestId('generate').textContent()) || '').includes('Start weaving'), 'one primary Start weaving action');
  assert.ok(((await page.getByTestId('generate-save').textContent()) || '').includes('Save for later'), 'secondary save is clearly labelled');
  await shot('journey-05-setup');
  await page.getByTestId('generate').click();
  await page.waitForURL(/#\/weave\//, { timeout: 60000 });
  await page.getByTestId('coach-action').waitFor();
  const boxes = await page.evaluate(() => {
    const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height }; };
    return {
      instruction: rect('.coach-instruction'), animation: rect('.coach-animation'), switchCard: rect('.coach-switch'), followCard: rect('.coach-follow'),
      next: rect('[data-testid=next-knot]'), back: rect('[data-testid=coach-back]'),
      nextColour: !!document.querySelector('[data-testid=coach-next-switch]'),
      animSvg: rect('.coach-animation .knot-anim'),
    };
  });
  assert.ok(boxes.instruction && boxes.animation && boxes.animation.top < boxes.instruction.top, 'video-like workbench precedes the short synchronized instruction');
  const supporting = boxes.switchCard || boxes.followCard;
  assert.ok(supporting && boxes.instruction.top < supporting.top, 'supporting thread state and actions follow the short instruction');
  assert.ok(boxes.animSvg && boxes.animSvg.h >= 220, 'knot visualization is large and clear');
  assert.ok(boxes.instruction.h <= 260, 'instruction stays short, not a wall of cards');
  assert.ok(boxes.nextColour, 'next colour control is directly available');
  assert.ok(boxes.back && boxes.next, 'obvious Back/Next controls remain');
  await shot('journey-06-coach');
  // Practice/real separation stays one tap away.
  await page.getByTestId('coach-enter-preview').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'preview');
  assert.equal(await page.getByTestId('coach-return-weave').isVisible(), true);
  await page.getByTestId('coach-return-weave').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=coach-mode]')?.getAttribute('data-mode') === 'weave');
  // Narrow phone width stays usable through the same key screens.
  await page.setViewportSize({ width: 320, height: 680 });
  await shot('journey-06-coach-320');
  await page.goto(url + '/#/projects');
  await page.getByTestId('project-tab-all').waitFor().catch(() => {});
  await shot('journey-07-projects-320');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.deepEqual(errors, []);
  console.log('Beginner usability journey checks passed', JSON.stringify({ animationHeight: boxes.animSvg.h }));
} finally {
  await page.close();
  await browser.close();
  server.kill('SIGTERM');
}
