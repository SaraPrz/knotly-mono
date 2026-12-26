// Browser validation for the sizing planner, hard-width constraint, four
// narrow-width styles, calibration sample and cross-surface synchronization.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/features', { recursive: true });
const port = 5184;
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

  const openDetails = async (selector) => {
    const el = page.locator(selector).first();
    await el.waitFor({ state: 'attached' });
    if (!(await el.evaluate((e) => e.hasAttribute('open')))) await el.locator('summary').first().click();
    await page.waitForFunction((sel) => document.querySelector(sel)?.hasAttribute('open'), selector);
  };
  const waitResultIdle = async () => {
    await page.waitForFunction(() => document.querySelector('.mono-result')?.getAttribute('aria-busy') === 'false', {}, { timeout: 120000 });
    await page.waitForTimeout(120);
  };
  const openCalibration = async () => {
    await openDetails('[data-testid=planner-advanced]');
    await page.getByTestId('planner-calibrate').click();
    await page.getByTestId('calibration-sample').waitFor();
  };
  const adjustSampleWidth = async (minusClicks) => {
    const row = page.locator('.stepper').filter({ hasText: 'Sample width' }).first();
    const minus = row.locator('.stepper-ctl button').first();
    for (let i = 0; i < minusClicks; i++) await minus.click();
  };

  await page.goto(url + '/#/create');
  await page.getByTestId('size-planner').waitFor();

  // Pre-import planner: 14 cm wrist primary scenario.
  await page.getByTestId('planner-wrist').fill('14');
  await page.getByTestId('planner-width').fill('2.4');
  await page.waitForFunction(() => document.querySelector('[data-testid=planner-length-auto]')?.textContent?.includes('12.5'));
  assert.match(await page.getByTestId('planner-length-auto').textContent(), /12\.5/);
  assert.match(await page.getByTestId('planner-width-achievable').textContent(), /2\.4 cm with 8 base strings/);
  assert.match(await page.getByTestId('answer-strings').textContent(), /8/);
  assert.equal(await page.getByTestId('planner-diagram').count(), 1);
  assert.ok((await page.getByTestId('planner-base-thread').textContent()).length > 10);
  assert.ok((await page.getByTestId('planner-thread-0').textContent()).length > 20, 'plain-band working thread is listed before an image');
  assert.match(await page.getByTestId('planner-detailed-caveat, [data-testid=planner-distinction]').first().textContent().catch(() => page.getByTestId('planner-distinction').textContent()), /estimated|تخمین/i);
  assert.equal(await page.locator('.planner-start input[type=hidden]').inputValue(), 'wrist');

  // A: known desired length is independent from wrist circumference.
  await page.locator('.planner-start').getByRole('radio', { name: 'Set length myself' }).click();
  await page.getByTestId('planner-length').waitFor();
  await page.getByTestId('planner-length').fill('15');
  await page.waitForFunction(() => document.querySelector('[data-testid=answer-length]')?.textContent?.includes('15 cm'));
  await page.getByTestId('planner-wrist').fill('20');
  await page.waitForTimeout(120);
  assert.equal(await page.getByTestId('planner-length').inputValue(), '15');
  assert.match(await page.getByTestId('answer-length').textContent(), /15 cm/);
  await page.getByTestId('planner-wrist').fill('14');

  // Back to B and verify closure/fit allowance independently change automatic length.
  await page.locator('.planner-start').getByRole('radio', { name: 'Automatic length' }).click();
  await openDetails('[data-testid=planner-advanced]');
  const adv = page.getByTestId('planner-advanced');
  await adv.getByRole('radio', { name: 'Loop & knot', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=planner-length-auto]')?.textContent?.includes('13.5'));
  await page.getByTestId('planner-allowance').fill('2');
  await page.waitForFunction(() => document.querySelector('[data-testid=planner-length-auto]')?.textContent?.includes('14.5'));
  // wrist 14 + allowance 2 - loop gap 1.5 = 14.5
  assert.match(await page.getByTestId('planner-length-auto').textContent(), /14\.5/);
  await page.getByTestId('planner-allowance').fill('1');
  await adv.getByRole('radio', { name: 'Braided ties', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=planner-length-auto]')?.textContent?.includes('12.5'));

  // Pin a narrow 1.8 cm width before import.
  await page.getByTestId('planner-width').fill('1.8');
  await page.waitForFunction(() => document.querySelector('[data-testid=planner-width-achievable]')?.textContent?.includes('1.8 cm with 6 base strings'));
  assert.match(await page.getByTestId('answer-width').textContent(), /1\.8 cm/);

  // Calibration sample visually explains density and updates the same width.
  await openCalibration();
  assert.equal(await page.getByTestId('calibration-sample').count(), 1);
  assert.match(await page.getByTestId('calibration-density-note').textContent(), /base strings/);
  assert.match(await page.getByTestId('calibration-density-caveat').textContent(), /does not automatically guarantee|به‌خودی‌خود/);
  await adjustSampleWidth(6); // 3.0 -> 2.4 cm across 10 knots = 2.40 mm knots
  await page.waitForFunction(() => document.querySelector('.cal-live')?.textContent?.includes('2.4'));
  assert.match(await page.getByTestId('calibration-density-note').textContent(), /8 base strings instead of 6/, 'smaller calibrated knots allow more base strings at the same physical width');
  await page.getByRole('button', { name: 'Save calibration', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.waitForFunction(() => document.querySelector('[data-testid=size-planner]')?.getAttribute('data-calibration') === 'sample');
  await page.waitForFunction(() => document.querySelector('[data-testid=answer-strings]')?.textContent?.includes('8'));
  assert.match(await page.getByTestId('answer-width').textContent(), /1\.9 cm/, '1.8 cm requested with 8 × 0.24 cm knots');
  await openCalibration();
  await page.getByRole('button', { name: 'Reset defaults', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.waitForFunction(() => document.querySelector('[data-testid=answer-strings]')?.textContent?.includes('6'));

  // Upload with the pre-chosen width: auto width recommendation must not widen it.
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(() => document.querySelector('.mono-result')?.getAttribute('aria-busy') === 'false', {}, { timeout: 120000 });
  await page.getByTestId('journey-next').click();
  await page.getByTestId('width-detail-check').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid=width-strings]')?.value === '6' && document.querySelector('.mono-result')?.getAttribute('aria-busy') === 'false', {}, { timeout: 120000 });
  assert.equal(await page.getByTestId('width-cm').inputValue(), '1.8');
  assert.equal(await page.getByTestId('size-width-custom').getAttribute('aria-pressed'), 'true', 'non-featured chosen width stays selected');
  assert.match(await page.getByTestId('width-detail-note').textContent(), /stays fixed; wider widths are optional|ثابت می‌ماند/);
  // Wrist changes never alter the chosen width/strings.
  await page.getByTestId('size-wrist').fill('20');
  await page.waitForTimeout(180);
  assert.equal(await page.getByTestId('width-slider').inputValue(), '6');
  assert.equal(await page.getByTestId('width-cm').inputValue(), '1.8');
  await page.getByTestId('size-wrist').fill('14');

  // Move to an exact 2.4 cm width, then change thread thickness and calibration.
  await openDetails('[data-testid=size-custom]');
  await page.getByTestId('width-cm').fill('2.4');
  await page.getByTestId('width-cm').press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid=width-slider]')?.value === '8');
  await waitResultIdle();
  await openDetails('[data-testid=planner-advanced]');
  const advSize = page.getByTestId('planner-advanced');
  await advSize.getByRole('radio', { name: 'Fine', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=width-strings]')?.value === '10', {}, { timeout: 120000 });
  await waitResultIdle();
  assert.equal(await page.getByTestId('width-cm').inputValue(), '2.4', 'fine calibration preserves the 2.4 cm requested width');
  await advSize.getByRole('radio', { name: 'Standard', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-testid=width-strings]')?.value === '8', {}, { timeout: 120000 });
  await waitResultIdle();
  await openCalibration();
  await adjustSampleWidth(6); // 0.30 -> 0.24 cm knot width, exact 10 strings at 2.4 cm
  await page.getByRole('button', { name: 'Save calibration', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.waitForFunction(() => document.querySelector('[data-testid=width-strings]')?.value === '10', {}, { timeout: 120000 });
  await waitResultIdle();
  assert.equal(await page.getByTestId('width-cm').inputValue(), '2.4', 'calibration keeps requested width fixed');
  assert.match(await page.getByTestId('answer-width').textContent(), /2\.4 cm/);
  await page.getByTestId('size-wrist').fill('16');
  await page.waitForTimeout(180);
  assert.equal(await page.getByTestId('width-slider').inputValue(), '10', 'wrist change preserves calibrated width/strings');
  await page.getByTestId('size-wrist').fill('14');
  await openCalibration();
  await page.getByRole('button', { name: 'Reset defaults', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.sheet'));
  await page.waitForFunction(() => document.querySelector('[data-testid=width-strings]')?.value === '8', {}, { timeout: 120000 });
  await waitResultIdle();

  // Known desired woven length in the Size stage.
  await page.locator('.planner-start').getByRole('radio', { name: 'Set length myself' }).click();
  await page.getByTestId('planner-length').fill('15');
  await page.getByTestId('size-wrist').fill('20');
  await page.waitForTimeout(150);
  assert.equal(await page.getByTestId('planner-length').inputValue(), '15');
  assert.match(await page.getByTestId('answer-length').textContent(), /15 cm/);
  await page.getByTestId('size-wrist').fill('14');
  await page.screenshot({ path: '.test/features/planner-size-en.png', fullPage: true });
  const plannerBaseText = await page.getByTestId('planner-base-thread').textContent();
  const plannerThreadsText = await page.getByTestId('planner-threads').textContent();

  // Strongest result is recommended; inferior duplicates/alternatives are not forced.
  await page.getByTestId('journey-next').click();
  await page.getByTestId('review-summary').waitFor();
  await openDetails('[data-testid=review-optional]');
  await page.getByTestId('strategy-picker').waitFor();
  const offered = await page.locator('.strategy-option').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') || '').replace('strategy-', '')));
  assert.ok(offered.includes('recommended'), 'recommended style is always available');
  assert.ok(offered.length >= 1 && offered.length <= 4, 'only useful pattern styles are shown: ' + JSON.stringify(offered));
  for (const st of offered) assert.equal(await page.getByTestId('strategy-' + st).count(), 1);
  const labels = await page.locator('.strategy-option b').allTextContents();
  assert.equal(labels[0], 'Recommended', 'strongest result is labelled Recommended');
  const sigs = [];
  for (const st of offered) {
    await page.getByTestId('strategy-' + st).click();
    await waitResultIdle();
    sigs.push(await page.getByTestId('current-pattern-signature').getAttribute('data-signature'));
  }
  assert.equal(new Set(sigs).size, offered.length, 'shown styles produce distinct grids at the same width');
  await page.getByTestId('strategy-recommended').click();
  await waitResultIdle();
  await page.screenshot({ path: '.test/features/four-styles-en.png', fullPage: true });
  await page.locator('[data-testid=review-optional] > summary').click();

  // Materials and project synchronization.
  await page.getByTestId('journey-next').click();
  await page.getByTestId('size-step-d').waitFor();
  assert.equal(await page.getByTestId('size-thread-0').getAttribute('data-count'), '8');
  assert.match(plannerBaseText, /8 ×/);
  assert.match(plannerThreadsText, /practical|برش عملی/i);
  assert.match(await page.locator('.size-step-materials').textContent(), /practical cut|برش عملی/i);
  assert.match(await page.locator('.size-step-materials').textContent(), /join allowance|اضافه اتصال/i);
  await page.getByTestId('journey-next').click();
  await page.getByTestId('setup-hold').waitFor();
  await page.getByTestId('generate-save').click();
  await page.waitForURL(/#\/project\//);
  const projectId = page.url().split('/').pop();
  const saved = await page.evaluate(async (id) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const p = await new Promise((res) => { const r = db.transaction('projects').objectStore('projects').get(id); r.onsuccess = () => res(r.result); });
    db.close();
    return p;
  }, projectId);
  assert.ok(saved && saved.motif, 'project saved');
  assert.equal(saved.bracelet.widthRequestCm, 2.4);
  assert.equal(saved.bracelet.wristCm, 14);
  assert.equal(saved.bracelet.fitAllowanceCm, 1);
  assert.equal(saved.bracelet.closure, 'braids');
  assert.equal(saved.bracelet.thread, 'standard');
  assert.equal(saved.bracelet.lengthMode, 'manual');
  assert.equal(saved.bracelet.wovenLengthCm, 15);
  await page.getByTestId('project-essentials').waitFor();
  assert.match(await page.getByTestId('project-essentials').textContent(), /2\.4\s*×\s*15(?:\D|$)/);
  assert.match(await page.getByTestId('project-essentials').textContent(), /8/);
  await page.getByTestId('project-details').click();
  await page.getByTestId('project-spec').waitFor();
  await page.getByTestId('project-spec').locator('summary').click();
  const specText = await page.getByTestId('project-spec').textContent();
  assert.match(specText, /Fit allowance|لقی انتخابی/);
  assert.match(specText, /Estimated consumption|مصرف تخمینی/);
  assert.match(specText, /Practical cutting total|برش عملی/);
  assert.match(specText, /Join allowance|اضافه اتصال/);
  const projectText = await page.locator('.page.project').textContent();
  assert.match(projectText, /practical|برش عملی/i);
  const [pdfDl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.getByTestId('export-pdf').click()]);
  const pdfPath = '.test/features/project-export.pdf';
  await pdfDl.saveAs(pdfPath);
  assert.ok((await fs.stat(pdfPath)).size > 1000, 'project PDF export still works with synchronized practical/estimated measures');
  await page.screenshot({ path: '.test/features/project-sync-en.png', fullPage: true });

  // RTL/dark planner layout remains usable.
  await page.goto(url + '/#/settings');
  await page.getByRole('radio', { name: 'فارسی' }).click();
  await page.locator('.seg button').nth(4).click().catch(async () => {
    await page.locator('.seg').filter({ hasText: 'روشن' }).getByRole('radio').nth(1).click();
  });
  await page.waitForFunction(() => document.documentElement.dir === 'rtl');
  await page.goto(url + '/#/create');
  await page.getByTestId('size-planner').waitFor();
  const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(layout.scroll <= layout.width + 1, JSON.stringify(layout));
  await page.screenshot({ path: '.test/features/planner-rtl-fa.png', fullPage: true });

  assert.deepEqual(errors, []);
  console.log('Feature browser checks passed', JSON.stringify({ strategySigs: sigs.length, projectId, layout }));
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
