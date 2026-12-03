// End-to-end walk-through of the whole app in a real browser (launch checklist, 2026-11-15).
// Run it against a FRESH database: it signs the owner up first. See README.md.
//
//   E2E_URL      the web app (default http://localhost:5174)
//   E2E_EMAIL    the owner email the API was started with (default e2e@example.com)
//   E2E_SHOTS    folder for screenshots (default ./shots)
//   CHROME_PATH  a Chromium/Chrome executable (default: Playwright's under %LOCALAPPDATA%)
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { steps } from './steps.mjs';
import { tyreSteps } from './tyre-steps.mjs';
import { ownerSteps } from './owner-steps.mjs';

const URL = process.env.E2E_URL ?? 'http://localhost:5174';
const EMAIL = process.env.E2E_EMAIL ?? 'e2e@example.com';
const SHOTS = process.env.E2E_SHOTS ?? 'shots';
const PASS = 'owner-pass-123';
const BOOK_PASS = 'secret1';
mkdirSync(SHOTS, { recursive: true });

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dir = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().pop();
  return join(root, dir, 'chrome-win64', 'chrome.exe');
}

const browser = await chromium.launch({ executablePath: chromePath() });
const p = await browser.newPage({ viewport: { width: 1366, height: 800 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));

let step = 0;
async function check(name, fn) {
  step++;
  try {
    await fn();
    console.log(`ok ${step} - ${name}`);
  } catch (e) {
    await p.screenshot({ path: join(SHOTS, `fail-${step}.png`) });
    console.log(`not ok ${step} - ${name}\n  ${String(e.message ?? e).split('\n')[0]}`);
    await browser.close();
    process.exit(1);
  }
}
/** The app's message box (a modal dialog): its text, then OK. */
async function message() {
  const d = p.locator('dialog[open]').last();
  await d.waitFor({ timeout: 10_000 });
  const text = (await d.innerText()).replace(/\s+/g, ' ');
  const ok = d.getByRole('button', { name: 'OK', exact: true });
  if (await ok.count()) await ok.click();
  return text;
}
const go = async (path) => {
  await p.goto(URL + path, { waitUntil: 'networkidle' });
  await p.waitForTimeout(600);
};

const shot = (name) => p.screenshot({ path: join(SHOTS, `${name}.png`) });
await steps({ p, check, go, message, EMAIL, PASS, BOOK_PASS, shot });
await tyreSteps({ p, check, go, message, shot });
await ownerSteps({ p, check, go, shot, EMAIL, PASS });

await browser.close();
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
