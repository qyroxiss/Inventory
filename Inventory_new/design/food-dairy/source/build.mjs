// node build.mjs   writes the canvas screens into ../screens and the double-click versions into ../open-in-browser
import { mkdirSync, writeFileSync } from 'node:fs';
import screens from './screens.mjs';
import { toBrowserPage } from './browser.mjs';
const PAGES = { 'EHome.dc.html': 'dashboard.html', 'ESale.dc.html': 'sales-invoice.html' };
mkdirSync(new URL('../open-in-browser/', import.meta.url), { recursive: true });
for (const [file, html] of screens) {
  writeFileSync(new URL('../screens/' + file, import.meta.url), html); console.log('screens/' + file);
  // The computer version already adapts to a phone's width, so one page covers both.
  if (PAGES[file]) { writeFileSync(new URL('../open-in-browser/' + PAGES[file], import.meta.url), toBrowserPage(html, PAGES)); console.log('open-in-browser/' + PAGES[file]); }
}
