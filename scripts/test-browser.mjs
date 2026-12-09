import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';

await fs.mkdir('.test/browser', { recursive: true });
await build({ entryPoints: ['tests/browser.ts'], bundle: true, format: 'esm', outfile: '.test/browser/test.js' });
await fs.cp('tests/images', '.test/browser/images', { recursive: true });
await fs.writeFile('.test/browser/index.html', '<!doctype html><meta charset="utf-8"><script type="module" src="./test.js"></script>');
const server = spawn(process.execPath, ['scripts/serve.mjs', '.', '5173'], { stdio: 'inherit' });
let browser;
try {
  const url = 'http://127.0.0.1:5173';
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(url + '/.test/browser/index.html')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + '/.test/browser/index.html');
  await page.waitForFunction(() => window.__results !== null && window.__results !== undefined, { }, { timeout: 180000 });
  const result = await page.evaluate(() => window.__results);
  console.log(JSON.stringify(result, null, 2));
  assert.ok(!result.error, result.error);
  assert.deepEqual(result.failures, []);
  assert.ok(result.cases >= 165);
  assert.deepEqual(errors, []);
  await page.goto(url + '/dist/');
  await page.getByTestId('cta-create').waitFor();
  await page.getByTestId('cta-create').click();
  await page.getByTestId('file-input').setInputFiles('tests/images/heart_transparent.png');
  await page.getByTestId('generate').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-testid=generate]')?.disabled);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.getByTestId('candidate-recommended').waitFor();
  assert.equal(await page.locator('.mono-result').getAttribute('data-processing'),'worker');
  await page.getByTestId('adjust-pattern').click();
  await page.getByTestId('candidate-baseline').click();
  await page.getByTestId('candidate-recommended').click();
  await page.getByTestId('adjust-pattern').click();
  await page.getByTestId('generate').click();
  await page.waitForURL(/#\/project\//);
  const projectId=page.url().split('/').pop();
  await page.goto(url+'/dist/#/weave/'+projectId);
  await page.getByTestId('coach-action').waitFor();
  const firstAction=await page.getByTestId('coach-action').textContent();
  await page.getByTestId('next-knot').click();
  assert.notEqual(await page.getByTestId('coach-action').textContent(),firstAction);
  await page.goto(url + '/dist/#/learn/materials');
  await page.getByTestId('lesson-next').waitFor();
  await page.getByTestId('lesson-next').click();
  assert.ok(await page.getByTestId('lesson-next').isVisible());
  await fs.writeFile('.test/browser/comparison.json',JSON.stringify(result.comparisons,null,2));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.kill();
}
