// Draws a screen to a PNG with Chrome or Edge, so it can be looked at without the canvas.
//   node preview.mjs                                      refreshes ../screenshots (all of them)
//   node preview.mjs ESale 1440 860 '{"list":true}' x.png  one screen in one state
// States: open (menu section 1-6), menu (phone), dark, cash, byCode, list, saved, msg.
// It draws the starting state only; clicks don't work here (test.mjs covers the behaviour).
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
if (!chrome) throw Error('Chrome or Edge not found. Set CHROME to its full path.');

function expand(name, patch) {
  const src = readFileSync(at(`../screens/${name}.dc.html`), 'utf8');
  const code = /<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/.exec(src)[1];
  class DCLogic { constructor(p) { this.props = p; this.state = {}; } setState() {} }
  const c = new (new Function('DCLogic', code + ';return Component')(DCLogic))({});
  Object.assign(c.state, patch);
  const get = (sc, p) => { p = p.trim(); if (p === 'true') return true; if (p === 'false') return false; return p.split('.').reduce((v, k) => (v == null ? undefined : v[k]), sc); };
  const missing = new Set();
  const holes = (t, sc) => t.replace(/\son[A-Z]\w+="\{\{.*?\}\}"/g, '').replace(/\{\{(.*?)\}\}/g, (_, p) => { const v = get(sc, p); if (v === undefined && !/current/.test(p)) missing.add(p); return v ?? ''; });
  const close = (t, tag, i) => { let d = 0, m; const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g'); re.lastIndex = i; while ((m = re.exec(t))) { if (m[0][1] !== '/') d++; else if (--d === 0) return m.index; } throw Error('unclosed ' + tag); };
  const run = (t, sc) => {
    let o = '', i = 0, m; const re = /<sc-(for|if)\b([^>]*)>/g;
    while (((re.lastIndex = i), (m = re.exec(t)))) {
      o += holes(t.slice(i, m.index), sc); const tag = 'sc-' + m[1], end = close(t, tag, m.index), inner = t.slice(m.index + m[0].length, end);
      if (m[1] === 'for') { const as = /as="(.*?)"/.exec(m[2])[1]; (get(sc, /list="\{\{(.*?)\}\}"/.exec(m[2])[1]) || []).forEach((x) => { o += run(inner, { ...sc, [as]: x }); }); }
      else if (get(sc, /value="\{\{(.*?)\}\}"/.exec(m[2])[1])) o += run(inner, sc);
      i = end + tag.length + 3;
    }
    return o + holes(t.slice(i), sc);
  };
  const body = /<x-dc>([\s\S]*)<\/x-dc>/.exec(src)[1], head = /<helmet>([\s\S]*?)<\/helmet>/.exec(body)[1];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">${head}</head><body>${run(body.replace(/<helmet>[\s\S]*?<\/helmet>/, ''), c.renderVals())}</body></html>`;
  if (missing.size) console.log(name, 'UNRESOLVED', [...missing]);
  return html;
}

function shoot(name, w, h, patch, out) {
  const dir = mkdtempSync(join(tmpdir(), 'food-dairy-'));
  try {
    let page = join(dir, 'page.html'); writeFileSync(page, expand(name, patch));
    // A Chrome window can't be narrower than about 500 px, so phone screens go in a frame.
    if (w < 500) { const f = join(dir, 'frame.html'); writeFileSync(f, `<body style="margin:0"><iframe src="page.html" style="display:block;width:${w}px;height:${h}px;border:0"></iframe>`); page = f; }
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=6000', `--user-data-dir=${join(dir, 'profile')}`, `--window-size=${w < 500 ? 500 : w},${h}`, `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' });
    console.log(out);
  } finally { try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may still hold the folder; it is temporary */ } }
}

const [name, w, h, patch, out] = process.argv.slice(2);
if (name) shoot(name, Number(w), Number(h), JSON.parse(patch || '{}'), resolve(out || name + '.png'));
else for (const [n, W, H, p, f] of [
  ['EHome', 1440, 860, {}, 'dashboard'], ['EHome', 1440, 860, { open: 1 }, 'dashboard-menu-open'], ['EHome', 1440, 860, { dark: true }, 'dashboard-dark'],
  ['ESale', 1440, 860, {}, 'sales-invoice'], ['ESale', 1440, 860, { list: true }, 'sales-invoice-item-list'], ['ESale', 1440, 860, { saved: true }, 'sales-invoice-saved'],
  ['EHomePhone', 390, 1815, {}, 'phone-dashboard'], ['ESalePhone', 390, 2955, {}, 'phone-sales-invoice'],
]) shoot(n, W, H, p, at(`../screenshots/${f}.png`));
