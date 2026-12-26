// End-to-end walk-through of the whole app in a real browser (launch checklist, 2026-11-15).
// Run it against a FRESH database: it signs the owner up first. See README.md.
//
//   E2E_URL      the web app (default http://localhost:5174)
//   E2E_EMAIL    the owner email the API was started with (default e2e@example.com)
//   E2E_SHOTS    folder for screenshots (default ./shots)
//   E2E_LOOK     food: the same walk as a Food & Dairy customer, on that look
//   CHROME_PATH  a Chromium/Chrome executable (default: Playwright's under %LOCALAPPDATA%)
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { signUp, steps } from './steps.mjs';
import { foodCustomer, foodSteps } from './food-steps.mjs';
import { tyreSteps } from './tyre-steps.mjs';
import { frameSteps } from './frame-steps.mjs';
import { ownerSteps } from './owner-steps.mjs';
import { scanSteps } from './scan-steps.mjs';
import { billSteps } from './bill-steps.mjs';

const URL = process.env.E2E_URL ?? 'http://localhost:5174';
const EMAIL = process.env.E2E_EMAIL ?? 'e2e@example.com';
const SHOTS = process.env.E2E_SHOTS ?? 'shots';
const FOOD = process.env.E2E_LOOK === 'food';
const PASS = 'owner-pass-123';
const BOOK_PASS = 'secret1';
mkdirSync(SHOTS, { recursive: true });

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  const dir = readdirSync(root)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort()
    .pop();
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
/** After a bill's Save: the usual look's message closes by itself; Food & Dairy's "Bill saved"
 *  popup waits for New Bill, which hands the cursor to the bill's first box. */
const billSaved = async (name) => {
  if (!FOOD) await p.waitForTimeout(1500);
  else await p.getByRole('dialog', { name: 'Bill saved' }).waitFor({ timeout: 10_000 });
  await shot(name);
  if (!FOOD) return;
  await p.locator('dialog[open]').getByRole('button', { name: 'New Bill', exact: true }).click();
  await p.waitForTimeout(800);
  const at = await p.evaluate(() => document.activeElement?.id);
  if (!/^(si-customer|pi-supplier)$/.test(at)) throw new Error(`the cursor is on "${at}"`);
};
await signUp({ p, check, go, EMAIL, PASS });
if (FOOD) await foodCustomer({ p, check, go, shot });
await steps({ p, check, go, message, billSaved, BOOK_PASS, shot, FOOD });
await tyreSteps({ p, check, go, message, billSaved, shot, FOOD });
await frameSteps({ p, check, go, shot, FOOD });
if (FOOD) await foodSteps({ p, check, go, message, billSaved, shot });
await scanSteps({ p, check, go, message, shot, FOOD });
await billSteps({ p, check, go, message, billSaved, shot, FOOD });
if (!FOOD) await ownerSteps({ p, check, go, shot, EMAIL, PASS });

await browser.close();
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
