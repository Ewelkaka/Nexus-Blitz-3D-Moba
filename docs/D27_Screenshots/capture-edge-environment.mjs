import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'msedge', headless: false });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await context.addInitScript(() => localStorage.setItem('aether-quality', 'LOW'));
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
page.on('requestfailed', (request) => errors.push(`request: ${request.failure()?.errorText} ${request.url()}`));
mkdirSync('docs/D27_Screenshots', { recursive: true });

try {
  await page.goto('http://127.0.0.1:3000', { waitUntil: 'domcontentloaded' });
  await page.screenshot({ path: 'docs/D27_Screenshots/edge-menu-before.png', fullPage: true });
  const launch = page.getByRole('button', { name: 'Uruchom grę' });
  if (await launch.count()) await launch.click();
  await page.getByRole('button', { name: 'Practice Mode' }).click({ timeout: 15000 });
  await page.getByRole('button', { name: 'Lock In' }).click({ timeout: 15000 });
  await page.getByRole('button', { name: 'Enter the Rift' }).click({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('canvas').length > 0, undefined, { timeout: 20000 });
  await page.waitForTimeout(7000);
  const canvas = await page.locator('canvas[data-engine="three.js r183"]').evaluate((el) => ({ width: el.width, height: el.height }));
  assert.ok(canvas.width > 0 && canvas.height > 0, `invalid WebGL canvas ${JSON.stringify(canvas)}`);
  await page.screenshot({ path: 'docs/D27_Screenshots/edge-practice-environment-low.png', fullPage: true, timeout: 15000 });
  assert.equal(errors.length, 0, `browser errors: ${errors.join('\n')}`);
  console.log(JSON.stringify({ result: 'PASS', profile: 'LOW', canvas, errors }));
} finally {
  await context.close();
  await browser.close();
}
