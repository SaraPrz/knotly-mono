// Verifies voice narration is fully retired: legacy settings with voice:true
// are stripped, no speechSynthesis/SpeechSynthesisUtterance calls happen in
// settings, lessons or the weaving coach, and no voice controls remain.
import { spawn } from 'node:child_process';
import { chromium } from '../.browser-tools/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

await fs.mkdir('.test/voice', { recursive: true });
const port = 5189;
const server = spawn(process.execPath, ['scripts/serve.mjs', 'dist', String(port)], { stdio: 'ignore' });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const url = `http://127.0.0.1:${port}`;
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  // Spy installed before app scripts run on every navigation.
  await context.addInitScript(() => {
    window.__speechCalls = [];
    const fake = {
      speak(text) { window.__speechCalls.push(['speak', text]); },
      cancel() { window.__speechCalls.push(['cancel']); },
      getVoices() { return []; },
    };
    try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fake }); } catch { window.speechSynthesis = fake; }
    window.SpeechSynthesisUtterance = function (text) { window.__speechCalls.push(['utterance', text]); return { text }; };
  });
  await page.goto(url + '/#/create');
  await page.getByTestId('file-input').waitFor({ state: 'attached' });
  await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const now = Date.now();
    const settings = { lang: 'en', theme: 'light', voice: true, wakeLock: false, animSpeed: 1, onboarded: true };
    const cells = [0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0];
    const project = {
      schema: 1, id: 'voice-check', name: 'Voice Check', createdAt: now, updatedAt: now, favorite: false,
      status: 'weaving', stage: 'weave',
      motif: { w: 4, h: 4, palette: ['#f3ead8', '#d7262c'], bg: 0, cells },
      bracelet: {
        wristCm: 16, lengthMode: 'manual', wovenLengthCm: 2, thread: 'standard', tension: 'normal',
        layout: 'single', repeatGap: 0, orientation: 'vertical', closure: 'braids', straightEdges: true,
        carry: 'inside', colorSwitch: 'regular', introduceWhenNeeded: true, baseColor: 0,
        widthRequestCm: 1.2, fitAllowanceCm: 1,
      },
      progress: { knot: 0, action: 0, hitchPhase: 0, done: false, seconds: 1, updatedAt: now },
    };
    await new Promise((res, rej) => {
      const tx = db.transaction(['kv', 'projects'], 'readwrite');
      tx.objectStore('kv').put(settings, 'settings');
      tx.objectStore('projects').put(project);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.goto(url + '/#/settings');
  await page.getByRole('heading', { name: 'Weaving assistant' }).waitFor();
  assert.equal(await page.getByText(/Voice instructions|راهنمای صوتی/i).count(), 0, 'voice setting removed from Settings');
  assert.equal(await page.locator('button[aria-label="Voice instructions"], button[aria-label="راهنمای صوتی"]').count(), 0);
  const stored = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('mono-knotly'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const s = await new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('settings'); r.onsuccess = () => res(r.result); });
    db.close();
    return s;
  });
  assert.equal('voice' in stored, false, 'legacy voice preference stripped and saved back');
  assert.equal(stored.wakeLock, false, 'other settings preserved/merged');

  await page.goto(url + '/#/weave/voice-check');
  await page.getByTestId('coach-action').waitFor();
  assert.equal(await page.locator('button[aria-label="Voice instructions"], button[aria-label="راهنمای صوتی"], .topbar .iconbtn[aria-label*="Voice"]').count(), 0, 'no voice control in coach');
  await page.getByTestId('next-knot').click();
  await page.waitForTimeout(150);
  await page.goto(url + '/#/learn/first-knot');
  await page.waitForTimeout(350);
  const calls = await page.evaluate(() => window.__speechCalls || []);
  assert.deepEqual(calls, [], 'no speech synthesis calls or utterances in settings/coach/lessons');
  const src = await fs.readFile('src/ui/Weave.tsx', 'utf8');
  assert.equal(/speechSynthesis|SpeechSynthesisUtterance/.test(src), false, 'coach source has no speechSynthesis code');
  const lessonFiles = await Promise.all((await fs.readdir('src/learn')).map((f) => fs.readFile(`src/learn/${f}`, 'utf8')));
  assert.equal(lessonFiles.some((t) => /speechSynthesis|SpeechSynthesisUtterance/.test(t)), false, 'lesson sources have no speechSynthesis code');
  await page.screenshot({ path: '.test/voice/coach-no-voice.png', fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Voice removal checks passed', JSON.stringify({ storedKeys: Object.keys(stored), speechCalls: calls.length }));
} finally {
  await page.close();
  await context.close();
  await browser.close();
  server.kill('SIGTERM');
}
