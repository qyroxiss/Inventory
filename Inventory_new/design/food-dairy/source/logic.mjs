// What the screens do: menu, light/dark, item list, add/edit/remove, discounts, GST totals, Enter key, save popup.
// The sums follow the app (packages/core); this copy is only for the clickable design.
import { NAV, ICON, HELP } from './content.mjs';
export const script=(here,w,h)=>`<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
  constructor(p) {
    super(p);
    const L = (i, qty) => ({ i, qty, rate: this.items()[i].rate, dp: 0, da: 0 });
    this.state = { open: -1, menu: false, dark: false, cash: false, byCode: false, list: false, pick: null, edit: null, msg: '', saved: false,
      lines: [L(0, 4), L(1, 12), L(2, 6), L(3, 10), L(4, 36)],
      v: { saleType: 'Tax Invoice', date: '24-12-2026', location: 'Main Godown', name: 'Gupta Kirana Store', q: '', qty: '', rate: '', dp: '', da: '', bp: '0.00', ba: '0.00' } };
  }
  items() {
    return [['Desi Ghee 1 L Jar', 'DG-1000', 490, '04059020', '#FFC93C'], ['Desi Ghee 500 ML Jar', 'DG-500', 246, '04059020', '#FFC93C'], ['Chocolate Spread 225 G', 'CS-225', 118, '18069030', '#FFAA98'], ['Veg Mayonnaise 250 G', 'VM-250', 75.5, '21039030', '#86E5B5'], ['Waffles 22 G', 'WF-22', 8.4, '19053290', '#8CCBFF'], ['Peanut Butter 450 G', 'PB-450', 110, '20081100', '#CFC0FF']]
      .map(([name, code, rate, hsn, tint]) => ({ name, code, rate, hsn, tint, gst: 5 }));
  }
  r2(x) { return Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7) / 100; }
  line(l, off) {
    const it = this.items()[l.i], gross = this.r2(l.qty * l.rate), da = l.dp > 0 ? this.r2(gross * l.dp / 100) : l.da, amount = this.r2(gross - da);
    const gst = this.r2(this.r2(amount - (off || 0)) * it.gst / 100), cgst = this.r2(gst / 2);
    return { it, da, amount, cgst, sgst: this.r2(gst - cgst) };
  }
  renderVals() {
    const s = this.state, items = this.items(), n = (x) => Number(x) || 0, set = (o) => () => this.setState(o);
    const m = (x) => x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const put = (o) => this.setState((p) => ({ msg: '', v: Object.assign({}, p.v, o) }));
    const nav = ${JSON.stringify(NAV)}, help = ${JSON.stringify(HELP).replace(/'/g,'\\u0027')}, links = { 'Sales Invoice': 'ESale.dc.html' }, icons = ${JSON.stringify(NAV.map(n=>ICON[n[1]]))};
    const each = {}, on = {};
    nav.forEach(([label, , groups], i) => {
      const isOpen = s.open === i, here = label === '${here}';
      each['s' + i] = { label, help: help[label], icon: icons[i], count: groups.reduce((a, g) => a + g[1].length, 0) + ' entries' + (groups.length > 1 ? ' · ' + groups.length + ' categories' : ''), cls: (here ? 'here' : '') + (isOpen ? ' open' : ''), expanded: String(isOpen), current: here ? 'page' : undefined, toggle: set({ open: isOpen ? -1 : i }),
        groups: groups.map(([name, l]) => ({ name, named: name !== label, items: l.map((x) => ({ label: x, help: help[x], href: links[x], isLink: !!links[x], isPlain: !links[x] })) })) };
    });
    Object.keys(s.v).forEach((k) => { on[k] = (e) => put({ [k]: e.target.value }); });
    on.dp = (e) => put({ dp: e.target.value, da: '' }); on.da = (e) => put({ da: e.target.value, dp: '' });
    const amounts = s.lines.map((l) => this.line(l).amount), sub = this.r2(amounts.reduce((a, b) => a + b, 0));
    const bill = Math.min(sub, n(s.v.bp) > 0 ? this.r2(sub * n(s.v.bp) / 100) : n(s.v.ba));
    let left = bill;
    const calc = s.lines.map((l, k) => { const off = k === s.lines.length - 1 ? this.r2(left) : this.r2(sub ? bill * amounts[k] / sub : 0); left -= off; return this.line(l, off); });
    const add = (f) => this.r2(calc.reduce((a, c) => a + f(c), 0));
    const cgst = add((c) => c.cgst), sgst = add((c) => c.sgst), total = this.r2(sub - bill + cgst + sgst), net = Math.round(total);
    const sums = [['Qty', s.lines.reduce((a, l) => a + l.qty, 0).toFixed(3)], ['Sub Total', m(sub)]].concat(bill > 0 ? [['Less Discount', m(bill)]] : [], [['CGST', m(cgst)], ['SGST', m(sgst)], ['Total', m(total)], ['Round Off', this.r2(net - total).toFixed(2)]]).map(([l, v]) => ({ l, v }));
    const clear = { q: '', qty: '', rate: '', dp: '', da: '' }, key = s.byCode ? 'code' : 'name', other = s.byCode ? 'name' : 'code';
    const found = items.map((it, i) => ({ ...it, i })).filter((it) => s.pick !== null || it[key].toLowerCase().includes(s.v.q.trim().toLowerCase()));
    const matches = found.map((it) => ({ ...it, rate: m(it.rate), letter: it.name[0], pick: () => { this.setState({ pick: it.i, list: false }); put({ q: it[key], rate: it.rate.toFixed(2) }); } }));
    const cur = s.pick === null ? null : this.line({ i: s.pick, qty: n(s.v.qty), rate: n(s.v.rate), dp: n(s.v.dp), da: n(s.v.da) });
    const bump = (d) => () => put({ qty: String(Math.max(0, n(s.v.qty) + d)) });
    const addLine = () => {
      if (s.pick === null) return this.setState({ msg: 'Select an item first' });
      if (n(s.v.qty) <= 0) return this.setState({ msg: 'Quantity must be more than zero' });
      const l = { i: s.pick, qty: n(s.v.qty), rate: n(s.v.rate), dp: n(s.v.dp), da: n(s.v.da) };
      const lines = s.edit === null ? s.lines.concat([l]) : s.lines.map((x, k) => (k === s.edit ? l : x));
      this.setState({ lines, pick: null, edit: null }); put(clear);
    };
    const keys = (e) => {
      if (e.key === 'Escape') return this.setState({ list: false });
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      const f = Array.from(e.currentTarget.querySelectorAll('input')), id = e.target.id, go = (x) => { const el = f.find((i) => i.id === x) || f[f.indexOf(e.target) + 1]; if (el) { el.focus(); el.select(); } };
      if (id === 'q') { if (s.pick === null && matches.length) matches[0].pick(); else this.setState({ list: false }); return go('qty'); }
      if (id === 'da') { addLine(); return go('q'); }
      go();
    };
    const rows = s.lines.map((l, k) => { const c = calc[k]; return { no: String(k + 1), name: c.it.name, code: c.it.code, hsn: c.it.hsn, qty: l.qty.toFixed(3), rate: m(l.rate), dp: l.dp.toFixed(2), hasDp: l.dp > 0, da: m(c.da), amount: m(c.amount), sgst: m(c.sgst), cgst: m(c.cgst), half: (c.it.gst / 2).toFixed(2),
      edit: () => { this.setState({ pick: l.i, edit: k, list: false }); put({ q: c.it[key], qty: String(l.qty), rate: l.rate.toFixed(2), dp: l.dp ? String(l.dp) : '', da: l.da ? String(l.da) : '' }); },
      remove: () => { this.setState({ lines: s.lines.filter((x, j) => j !== k) }); if (s.edit !== null) { this.setState({ edit: null, pick: null }); put(clear); } } }; });
    return { ...each, mode: s.dark ? 'dark' : 'light', themeName: s.dark ? 'Light' : 'Dark', toggleDark: set({ dark: !s.dark }), sideCls: s.menu ? 'show' : '', toggleMenu: set({ menu: !s.menu, open: -1 }),
      panel: s.open > 0 ? each['s' + s.open] : null, hasPanel: s.open > 0, close: set({ open: -1 }), v: s.v, on,
      cash: s.cash, isCash: String(s.cash), isCredit: String(!s.cash), setCash: set({ cash: true }), setCredit: set({ cash: false }),
      byName: String(!s.byCode), byCode: String(s.byCode), setName: () => { this.setState({ byCode: false, pick: null }); put({ q: '' }); }, setCode: () => { this.setState({ byCode: true, pick: null }); put({ q: '' }); },
      itemLabel: s.byCode ? 'Item Code' : 'Item Name', otherLabel: s.byCode ? 'Item Name' : 'Item Code', otherText: s.pick === null ? '' : items[s.pick][other],
      onQ: (e) => { this.setState({ pick: null, list: true }); put({ q: e.target.value }); }, showList: set({ list: true }), hideList: set({ list: false }), listOpen: s.list, listZ: s.list ? 4 : 'auto', keys, matches, noMatch: s.list && !matches.length,
      less: bump(-1), more: bump(1), amount: m(cur ? this.r2(cur.amount + cur.cgst + cur.sgst) : 0), add: addLine, addLabel: s.edit === null ? 'Add' : 'Update', hasMsg: !!s.msg, msg: s.msg,
      rows, empty: !rows.length, sums, tot: { net: m(net) }, saved: s.saved, save: () => this.setState(s.lines.length ? { saved: true, list: false } : { msg: 'Add at least one item.' }), closeSaved: set({ saved: false }),
      newBill: () => { this.setState({ saved: false, lines: [], pick: null, edit: null, list: false }); put({ ...clear, name: '', bp: '0.00', ba: '0.00' }); } };
  }
}
</script>`;
