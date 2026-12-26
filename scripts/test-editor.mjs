// Browser validation for low-resolution repair tools in the pattern editor.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/editor', { recursive: true });
const port = 5186;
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
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.waitForFunction(() => !document.querySelector('[data-testid=journey-next]')?.disabled && document.querySelector('.mono-result')?.getAttribute('aria-busy') === 'false', {}, { timeout: 120000 });
  await page.getByTestId('edit-draft-pattern').click();
  const grid = page.getByTestId('draft-grid');
  await grid.waitFor();
  const cols = Number(await grid.getAttribute('data-cols'));
  const rows = Number(await grid.getAttribute('data-rows'));
  assert.ok(cols >= 5 && rows >= 5, `grid large enough for repair tests ${cols}x${rows}`);
  const cellBox = async (x, y) => {
    const box = await grid.boundingBox();
    assert.ok(box, 'grid is visible');
    return { x: box.x + (x + 0.5) * box.width / cols, y: box.y + (y + 0.5) * box.height / rows };
  };
  const clickCell = async (x, y) => {
    const p = await cellBox(x, y);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(80);
  };
  const pixel = (x, y) => grid.evaluate((c, p) => {
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.floor((p.x + 0.5) * c.width / p.cols), Math.floor((p.y + 0.5) * c.height / p.rows), 1, 1).data;
    return [d[0], d[1], d[2], d[3]].join(',');
  }, { x, y, cols, rows });
  const chooseColor = async (i) => { if (await page.getByTestId('draft-color-' + i).count()) await page.getByTestId('draft-color-' + i).click(); };

  // Repair toolbar is present.
  for (const id of ['draft-mirror-x', 'draft-mirror-y', 'draft-clean-strays', 'draft-fill-gaps', 'draft-symmetrize', 'draft-show-edits']) {
    assert.equal(await page.getByTestId(id).count(), 1, 'editor tool ' + id);
  }

  // Horizontal mirror drawing.
  await chooseColor(1);
  const leftX = 1, rightX = cols - 2, row = Math.max(1, Math.floor(rows / 2));
  const origL = await pixel(leftX, row), origR = await pixel(rightX, row);
  await page.getByTestId('draft-mirror-x').click();
  assert.equal(await page.getByTestId('draft-mirror-x').getAttribute('aria-pressed'), 'true');
  await clickCell(leftX, row);
  const newL = await pixel(leftX, row), newR = await pixel(rightX, row);
  assert.notEqual(newL, origL);
  assert.equal(newL, newR, 'mirror-x draw changes both mirrored cells');
  assert.match(await page.getByTestId('draft-changed').textContent(), /edited/);
  await page.getByTestId('draft-undo').click();
  assert.equal(await pixel(leftX, row), origL, 'undo reverts mirror stroke left');
  assert.equal(await pixel(rightX, row), origR, 'undo reverts mirror stroke right');
  await page.getByTestId('draft-mirror-x').click();

  // Vertical mirror drawing.
  const topY = 1, bottomY = rows - 2, col = Math.max(1, Math.floor(cols / 2));
  const origT = await pixel(col, topY), origB = await pixel(col, bottomY);
  await page.getByTestId('draft-mirror-y').click();
  await clickCell(col, topY);
  assert.equal(await pixel(col, bottomY), await pixel(col, topY), 'mirror-y draw changes both mirrored cells');
  await page.getByTestId('draft-undo').click();
  assert.equal(await pixel(col, topY), origT);
  assert.equal(await pixel(col, bottomY), origB);
  await page.getByTestId('draft-mirror-y').click();

  // Copy left half to right repairs symmetry without enabling mirror mode.
  await clickCell(leftX, row);
  await page.getByTestId('draft-symmetrize').click();
  assert.equal(await pixel(rightX, row), await pixel(leftX, row), 'copy left half mirrors the row');
  await page.getByTestId('draft-undo').click();

  // Remove isolated stray knots.
  const sx = 0, sy = 0;
  const cornerBefore = await pixel(sx, sy);
  await chooseColor(1);
  await clickCell(sx, sy);
  assert.notEqual(await pixel(sx, sy), cornerBefore, 'corner stray drawn');
  await page.getByTestId('draft-clean-strays').click();
  assert.equal(await pixel(sx, sy), cornerBefore, 'stray removed by quick repair');
  await page.getByTestId('draft-undo').click();
  assert.notEqual(await pixel(sx, sy), cornerBefore, 'undo restores the stray');
  await page.getByTestId('draft-undo').click();
  assert.equal(await pixel(sx, sy), cornerBefore);

  // Fill a single-knot gap surrounded on four orthogonal sides.
  const cx = Math.max(2, Math.min(cols - 3, Math.floor(cols / 2)));
  const cy = Math.max(2, Math.min(rows - 3, Math.floor(rows / 2)));
  // Use the erase tool for the centre, then draw four neighbours.
  await page.locator('.draft-tools button', { hasText: 'Erase' }).click();
  await clickCell(cx, cy);
  await chooseColor(1);
  await page.locator('.draft-tools button', { hasText: 'Draw' }).click();
  await clickCell(cx - 1, cy); await clickCell(cx + 1, cy); await clickCell(cx, cy - 1); await clickCell(cx, cy + 1);
  const near = await pixel(cx - 1, cy);
  await page.getByTestId('draft-fill-gaps').click();
  assert.equal(await pixel(cx, cy), near, 'single-knot gap filled with neighbour colour');
  await page.getByTestId('draft-undo').click();

  // Edit markers and undo/redo remain usable.
  await page.getByTestId('draft-show-edits').click();
  assert.equal(await page.getByTestId('draft-show-edits').getAttribute('aria-pressed'), 'true');
  await page.getByTestId('draft-zoom-in').click();
  await page.getByTestId('draft-fit').click();
  // Reference overlay helps locate features lost at narrow width.
  assert.equal(await page.getByTestId('draft-reference-overlay').count(), 1);
  const beforeOverlay = await pixel(cx, cy);
  await page.getByTestId('draft-reference-overlay').click();
  assert.equal(await page.getByTestId('draft-reference-overlay').getAttribute('aria-pressed'), 'true');
  await page.getByTestId('draft-reference-opacity').waitFor();
  await page.getByTestId('draft-reference-opacity').fill('0.65');
  await page.waitForTimeout(120);
  const afterOverlay = await pixel(cx, cy);
  assert.notEqual(afterOverlay, beforeOverlay, 'reference overlay visibly composites over the grid');
  await page.screenshot({ path: '.test/editor/draft-editor-tools.png', fullPage: true });
  await page.getByTestId('draft-reference-overlay').click();
  const layout = await page.evaluate(() => ({ iw: innerWidth, sw: document.documentElement.scrollWidth }));
  assert.ok(layout.sw <= layout.iw + 1, JSON.stringify(layout));
  await page.getByTestId('draft-apply').click();
  await page.getByTestId('manual-pattern-active').waitFor();
  assert.deepEqual(errors, []);
  console.log('Editor browser checks passed', JSON.stringify({ cols, rows, layout }));
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
  server.kill('SIGTERM');
}
