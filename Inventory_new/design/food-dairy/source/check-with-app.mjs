// node check-with-app.mjs [path to the app repo]   needs Node 22.18 or newer.
// Compares the designs with the real app: same menu, same quick actions, no Sales Invoice word lost,
// and the same theme colours. Default path: the app copy beside Inventory_new.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const app = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../../../../Inventory', import.meta.url));
const { NAV, QUICK_ACTIONS } = await import(pathToFileURL(app + '/apps/web/src/screens/main/nav.ts').href);
const WORDS = ['Sale Type','Cash','Credit','Bill No','Date','Location','Name','State','GST','Other Details…','Items Detail','Item Name','Item Code','Required Qty','Rate','Discount %','Discount Amount','Amount','SNo.','HSN','Qty.','SGST','CGST','Sub Total','Total','% On','Round Off','Grand Total Rs.','Sale Print','Show All Sale','New Bill','Save','Back','Change Year','Logout','Quick find...','FY 2026-2027','+ New','Cash / Bank A/c'];
let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', t); };
const real = NAV.map((s) => [s.label, s.groups.flatMap((g) => g.items)]), all = real.flatMap((r) => [r[0], ...r[1]]);
for (const f of ['EHome', 'ESale', 'EHomePhone', 'ESalePhone']) {
  const h = readFileSync(new URL(`../screens/${f}.dc.html`, import.meta.url), 'utf8').replace(/<\/?i>/g, '');
  const nav = JSON.parse(/const nav = (\[.*?\]), help/s.exec(h)[1]), help = JSON.parse(/help = (\{.*?\}), links/s.exec(h)[1]);
  say(JSON.stringify(real) === JSON.stringify(nav.map(([l, , g]) => [l, g.flatMap((x) => x[1])])), `${f}: menu same as the app (${all.length - real.length} items)`);
  const noHelp = all.filter((x) => !help[x]); say(!noHelp.length, `${f}: every menu item has a plain-word line ${noHelp}`);
  const lost = /Sale/.test(f) ? WORDS.filter((w) => !h.includes(w)) : QUICK_ACTIONS.map((q) => q.label).filter((l) => !h.includes(`>${l}</b>`));
  say(!lost.length, `${f}: ${/Sale/.test(f) ? 'Sales Invoice words' : 'quick actions'} all present ${lost}`);
}
// design variable -> the app's variable in styles.css
const MAP = { bg: 'background', ink: 'foreground', card: 'card', pri: 'primary', onpri: 'primary-foreground', acc: 'accent', mut: 'muted-foreground', red: 'destructive', line: 'border', field: 'field', fbd: 'field-border', ruled: 'ledger-ruled', margin: 'ledger-margin', ptx: 'primary-text' };
const norm = (v) => v.toLowerCase().replace(/\s+/g, '').replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').replace(/\/0\./, '/.');
const vars = (css, sel) => Object.fromEntries([...(new RegExp(`${sel.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '').matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)].map((m) => [m[1], m[2].replace(/\/\*.*?\*\//g, '').trim()]));
const theirs = readFileSync(app + '/packages/ui/src/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), ours = readFileSync(new URL('../screens/EHome.dc.html', import.meta.url), 'utf8');
for (const sel of [':root', '.dark']) { const a = vars(theirs, sel), b = vars(ours, sel); const off = Object.entries(MAP).filter(([k, v]) => a[v] && norm(a[v]) !== norm(b[k] ?? '')).map(([k, v]) => `${v}: app ${a[v]}, design ${b[k]}`); say(!off.length && Object.keys(a).length > 5, `${sel === ':root' ? 'light' : 'dark'} colours same as the app ${off.join(' | ')}`); }
if (bad) process.exitCode = 1;
