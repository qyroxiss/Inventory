// The owner's list of 2026-12-26, in both looks: a supplier's bill read from its PDF into a
// purchase, the quantity typed in the table, MRP on Stock Item and Purchase, the GST files and
// Bank Reconciliation. The bill is made up here and printed to a PDF by the browser itself, so
// nothing of a real supplier is kept with the code. Runs after steps.mjs, in the same book.

import { readFileSync } from 'node:fs';
import { scanner } from './scan-steps.mjs';

const SUPPLIER = 'Sunrise Foods Agency';
const GSTIN = '27AABCU9603R1ZN';
/** name, HSN, quantity, MRP, rate, discount %, GST % */
const FIRST = [
  ['SUNRISE JAM 500G', '20079990', 24, 140, 100, 0, 5],
  ['SUNRISE KETCHUP 1KG', '21032000', 10, 118, 80, 10, 18],
  ['CREAM BISCUIT 100G', '19053100', 48, 10, 8.5, 0, 18],
];
const money = (n) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, billSaved: Function, shot: Function, FOOD: boolean }} t */
export async function billSteps({ p, check, go, message, billSaved, shot, FOOD }) {
  const origin = () => new URL(p.url()).origin;
  const api = async (path) => (await p.request.get(`${origin()}${path}`, { maxRetries: 2 })).json();
  const dialog = () => p.locator('dialog[open]').last();
  const pick = async (sel, text) => {
    const box = p.locator(sel);
    await box.click();
    await box.fill(text);
    await p.waitForTimeout(400);
    await box.press('Enter');
  };
  /** The supplier's printed bill, as a file for the page's file box. */
  const bill = async (no, items) => {
    const net = items.map(([, , q, , r, d]) => Math.round(q * r * (100 - d)) / 100);
    const tax = items.map((i, k) => Math.round(net[k] * i[6]) / 100);
    const sum = (list) => list.reduce((a, b) => a + b, 0);
    const total = sum(net) + sum(tax);
    const page = await p.context().browser().newPage();
    await page.setContent(`<style>
        body { font: 11px Arial; } table { width: 100%; border-collapse: collapse; }
        td, th { border: 1px solid #000; padding: 4px; } .n { text-align: right; }
      </style>
      <h2>${SUPPLIER.toUpperCase()}</h2><div>GSTIN : ${GSTIN}</div>
      <p>Invoice No : ${no} &nbsp; &nbsp; Invoice Date : 20/12/2026</p>
      <table><tr><th>Sn.</th><th>Description of Goods</th><th>HSN</th><th>Qty</th><th>Unit</th>
        <th>MRP</th><th>Rate</th><th>Disc %</th><th>GST %</th><th>Amount</th></tr>
      ${items
        .map(
          ([name, hsn, q, mrp, r, d, g], k) =>
            `<tr><td>${k + 1}</td><td>${name}</td><td>${hsn}</td><td class="n">${q}</td><td>PCS</td>
             <td class="n">${money(mrp)}</td><td class="n">${money(r)}</td><td class="n">${d}</td>
             <td class="n">${g}</td><td class="n">${money(net[k])}</td></tr>`,
        )
        .join('')}
      </table>
      <p class="n">Taxable ${money(sum(net))}</p><p class="n">Total Tax ${money(sum(tax))}</p>
      <p class="n">Grand Total ${money(Math.round(total))}</p>`);
    const buffer = await page.pdf({ format: 'A4' });
    await page.close();
    return { name: `${no.replace(/\W/g, '-')}.pdf`, mimeType: 'application/pdf', buffer };
  };
  const file = () => p.locator('input[type=file]').first();
  const qtyOf = (name) => p.getByLabel(`Quantity of ${name}`, { exact: true });

  await check("ledger: a supplier's bill is read, checked and kept with the ledger", async () => {
    await go('/app/ledger-creation');
    await p.locator('#ledger-name').fill(SUPPLIER);
    await pick('#ledger-city', 'Pune');
    await pick('#ledger-state', 'Maharashtra');
    const box = p.getByRole('button', { name: 'Purchase Bill' });
    await pick('#ledger-under', 'Sundry Debtors');
    if (await box.count()) throw new Error('a customer has the Purchase Bill box');
    await pick('#ledger-under', 'Sundry Creditors');
    await box.waitFor({ timeout: 5000 });
    await p.locator('#ledger-pincode').fill('411001');
    await shot('70-ledger-purchase-bill');
    await file().setInputFiles(await bill('SF/26-27/117', FIRST));
    await dialog().getByText('3 items read from').waitFor({ timeout: 20_000 });
    await dialog().getByText('✓ Total 3,851.04, the same as on the bill.').waitFor();
    await shot('71-ledger-bill-format');
    await dialog().getByRole('button', { name: 'Use This Format' }).click();
    await p.getByTitle('Read from SF-26-27-117.pdf').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: /Save Ledger/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    const all = await api('/api/ledgers');
    const code = all.find((l) => l.accName === SUPPLIER).accCode;
    const { format } = await api(`/api/ledgers/${code}/bill-format`);
    if (format?.fileName !== 'SF-26-27-117.pdf') throw new Error(JSON.stringify(format));
  });

  await check('purchase: Select Invoice brings every item in, new names asked once', async () => {
    await go('/app/purchase-invoice');
    const choose = p.getByRole('button', { name: 'Select Invoice' });
    await pick('#pi-supplier', 'Bharat');
    await p.waitForTimeout(700);
    if (await choose.count()) throw new Error('Select Invoice for a supplier with no bill kept');
    await pick('#pi-supplier', SUPPLIER);
    await choose.waitFor({ timeout: 5000 });
    await file().setInputFiles(await bill('SF/26-27/118', FIRST));
    await p.getByRole('dialog', { name: 'New Names' }).waitFor({ timeout: 20_000 });
    await shot('72-purchase-new-names');
    await dialog().getByRole('button', { name: 'Add to Bill' }).click();
    await qtyOf('CREAM BISCUIT 100G').waitFor({ timeout: 10_000 });
    await p.waitForTimeout(500);
    if (await p.locator('dialog[open]').count()) throw new Error(await dialog().innerText());
    await shot('73-purchase-imported');
    for (const [name, , q] of FIRST) {
      const v = await qtyOf(name).inputValue();
      if (Number(v) !== q) throw new Error(`${name}: ${v}`);
    }
    if (FOOD) await p.getByRole('button', { name: /^Other Details/ }).click();
    const no = await p.locator('#pi-suppInvNo').inputValue();
    if (no !== 'SF/26-27/118') throw new Error(`the bill's number is "${no}"`);
    await p.locator('#pi-supplyWith').fill('Invoice');
    if (!(await p.locator('#pi-location').inputValue()))
      await p.locator('#pi-location').fill('Main');
    if (FOOD) await dialog().getByRole('button', { name: 'Done', exact: true }).click();
    await p.getByText('3,851.00').first().waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('74-purchase-imported-saved');
    const item = (await api('/api/stock-items')).find((i) => i.name === 'SUNRISE KETCHUP 1KG');
    if (Number(item?.mrp) !== 118) throw new Error(`the new item: ${JSON.stringify(item)}`);
  });

  await check('purchase: the next bill asks no names, and says what to look at', async () => {
    await go('/app/purchase-invoice');
    await pick('#pi-supplier', SUPPLIER);
    // The ketchup comes with 12% this time; Stock Item has 18%.
    const [jam, [...ketchup]] = FIRST;
    ketchup[6] = 12;
    await file().setInputFiles(await bill('SF/26-27/119', [jam, ketchup]));
    await dialog().getByText('SUNRISE KETCHUP 1KG (bill 12%, Stock Item 18%)').waitFor();
    await shot('74b-purchase-please-check');
    await dialog().getByRole('button', { name: 'OK', exact: true }).click();
    await qtyOf('SUNRISE KETCHUP 1KG').waitFor({ timeout: 5000 });
    if (await qtyOf('CREAM BISCUIT 100G').count()) throw new Error('an item that is not on it');
    // A photo gets an answer in plain words.
    const buffer = Buffer.from('not a real photo');
    await file().setInputFiles({ name: 'bill.jpg', mimeType: 'image/jpeg', buffer });
    await p.getByText("A photo can't be read yet.").first().waitFor({ timeout: 5000 });
    if (await p.locator('dialog[open]').count()) await message();
  });

  await check('the quantity is typed in the table itself', async () => {
    const box = qtyOf('SUNRISE JAM 500G');
    await box.fill('30');
    await box.press('Enter');
    // 30 × 100 + 5% = 3,150.00; with the ketchup's 806.40 it is 3,956.40.
    await p.getByText('3,956.00').first().waitFor({ timeout: 5000 });
    await box.fill('');
    await box.press('Enter');
    if (Number(await box.inputValue()) !== 30) throw new Error('an empty box changed it');
    await go('/app/sales-invoice');
    await pick('#si-item', 'SUNRISE JAM');
    await p.locator('#si-qty').fill('1');
    await p.locator('#si-rate').fill('120');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await box.fill('3');
    await box.press('Enter');
    await p.getByText('378.00').first().waitFor({ timeout: 5000 });
    // More than there is in stock isn't taken.
    await box.fill('5000');
    await box.press('Enter');
    await p.waitForTimeout(800);
    if (Number(await box.inputValue()) !== 3) throw new Error(`took ${await box.inputValue()}`);
    await shot('75-qty-in-table');
  });

  await check('stock item: Sale Rate is the MRP less its GST', async () => {
    await go('/app/stock-item');
    await p.locator('#si-code').fill('MRP1');
    await p.locator('#si-name').fill('Orange Drink 1 L');
    await pick('#si-unit', 'Nos');
    await pick('#si-tax', 'Taxable');
    await pick('#si-gst', '18%');
    await p.locator('#si-mrp').fill('118');
    const sale = p.locator('#si-sale');
    const says = async (rate) => {
      await p.waitForTimeout(200);
      if (Number(await sale.inputValue()) !== rate)
        throw new Error(`Sale Rate ${await sale.inputValue()}, not ${rate}`);
    };
    await says(100);
    await pick('#si-gst', '12%');
    await says(105.36);
    await pick('#si-gst', '18%');
    await says(100);
    await shot('76-item-mrp');
    await p.getByRole('button', { name: /Save Item/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
  });

  await check('purchase: MRP beside Rate when the admin has chosen it', async () => {
    await go('/app/purchase-invoice');
    await pick('#pi-item', 'Orange Drink');
    if (await p.locator('#pi-mrp').count()) throw new Error('MRP shows before it is chosen');
    await go('/app/company-settings');
    await p.getByRole('tab', { name: 'Item Entry' }).click();
    await p.getByLabel(/Show MRP in Purchase Invoice/).check();
    await shot('77-settings-mrp');
    await p.getByRole('button', { name: 'Update', exact: true }).click();
    await p.waitForTimeout(800);
    await go('/app/purchase-invoice');
    await pick('#pi-supplier', 'Bharat');
    await pick('#pi-item', 'Orange Drink');
    const mrp = p.locator('#pi-mrp');
    if (Number(await mrp.inputValue()) !== 118) throw new Error(`MRP ${await mrp.inputValue()}`);
    await mrp.fill('236');
    await p.waitForTimeout(200);
    const rate = await p.locator('#pi-rate').inputValue();
    if (Number(rate) !== 200) throw new Error(`MRP 236 made the rate ${rate}`);
    await p.locator('#pi-qty').fill('2');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await qtyOf('Orange Drink 1 L').waitFor({ timeout: 5000 });
    await shot('78-purchase-mrp');
    await supplierDetails();
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('79-purchase-mrp-saved');
    const item = (await api('/api/stock-items')).find((i) => i.name === 'Orange Drink 1 L');
    if (Number(item.mrp) !== 118) throw new Error(`the item's own MRP became ${item.mrp}`);
  });

  await check('sales: MRP beside Rate, turned on by itself', async () => {
    const mrp = p.locator('#si-lineMrp');
    const rate = p.locator('#si-rate');
    const says = async (box, want) => {
      await p.waitForTimeout(200);
      if (Number(await box.inputValue()) !== want)
        throw new Error(`${await box.getAttribute('id')} ${await box.inputValue()}, not ${want}`);
    };
    // Purchase shows it already; Sales has its own choice.
    await go('/app/sales-invoice');
    await pick('#si-item', 'Orange Drink');
    await says(rate, 100);
    if (await mrp.count()) throw new Error('MRP shows before it is chosen');
    await go('/app/company-settings');
    await p.getByRole('tab', { name: 'Item Entry' }).click();
    if (!(await p.getByLabel(/Show MRP in Purchase Invoice/).isChecked()))
      throw new Error('the Purchase choice is gone');
    await p.getByLabel(/Show MRP in Sales Invoice/).check();
    await shot('79a-settings-sales-mrp');
    await p.getByRole('button', { name: 'Update', exact: true }).click();
    await p.waitForTimeout(800);
    await go('/app/sales-invoice');
    await pick('#si-customer', 'Acme');
    await pick('#si-item', 'Orange Drink');
    await says(mrp, 118);
    await says(rate, 100);
    await mrp.fill('236');
    await says(rate, 200);
    await p.locator('#si-qty').fill('1');
    await shot('79b-sales-mrp');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await qtyOf('Orange Drink 1 L').waitFor({ timeout: 5000 });
    // The next item starts clean, and the line brings its own MRP back for a change.
    await says(mrp, 0);
    await shot('79c-sales-mrp-line');
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('79d-sales-mrp-saved');
    const [last] = await api('/api/sales');
    const { bill: b } = await api(`/api/sales/bill?no=${encodeURIComponent(last.billNo)}`);
    if (b.lines[0].mrp !== 236 || b.lines[0].rate !== 200)
      throw new Error(`saved as ${JSON.stringify(b.lines[0])}`);
    const item = (await api('/api/stock-items')).find((i) => i.name === 'Orange Drink 1 L');
    if (Number(item.mrp) !== 118) throw new Error(`the item's own MRP became ${item.mrp}`);
  });

  await check('sales: a scanned item with only an MRP comes at that MRP less GST', async () => {
    const drink = { code: 'MRP2', name: 'Lemon Drink 1 L', unit: 'Nos', regType: 'Taxable' };
    const data = { ...drink, gstRate: '18%', mrp: '59', opQty: '5', barcode: '8901234500017' };
    const made = await p.request.post(`${origin()}/api/stock-items`, { data });
    if (!made.ok()) throw new Error(await made.text());
    await go('/app/sales-invoice');
    await pick('#si-customer', 'Acme');
    const scan = await scanner(p);
    await scan(data.barcode);
    await qtyOf(drink.name).waitFor({ timeout: 5000 });
    // 59 at 18% is 50, and with its GST the bill is the MRP again.
    for (const text of ['MRP 59.00', '50.00', '59.00']) {
      const shown = p.getByText(text, { exact: true }).filter({ visible: true });
      await shown.first().waitFor({ timeout: 5000 });
    }
    await shot('79e-sales-mrp-scanned');
  });
  async function supplierDetails() {
    if (FOOD) await p.getByRole('button', { name: /^Other Details/ }).click();
    await p.locator('#pi-supplyWith').fill('Invoice');
    await p.locator('#pi-suppInvNo').fill('MRP-1');
    if (!(await p.locator('#pi-location').inputValue()))
      await p.locator('#pi-location').fill('Main');
    if (FOOD) await dialog().getByRole('button', { name: 'Done', exact: true }).click();
  }

  await check('GST reports: each page gives its own JSON and Excel file', async () => {
    const pages = {
      'gstr-1': 'GSTR-1',
      'gstr-3b': 'GSTR-3B',
      'gstr-9': 'GSTR-9',
      'gst-audit': 'GST-Audit',
      'hsn-summary': 'HSN-Summary-Sales',
      'input-tax-credit': 'Input-Tax-Credit',
    };
    const has = { 'gstr-1': 'hsn', 'gstr-3b': 'sup_details', 'gstr-9': 'table4' };
    // The portal's file needs the company's GSTIN, and the page says so.
    await go('/app/gstr-1');
    await p.getByRole('button', { name: 'Export to JSON' }).click();
    await dialog().getByText("Fill in the company's GSTIN").waitFor({ timeout: 10_000 });
    await message();
    await go('/app/company-settings');
    await p.getByLabel(/GSTIN/).first().fill('27AAPFU0939F1ZV');
    await p.getByRole('button', { name: /Update Company/ }).click();
    await p.waitForTimeout(1000);
    for (const [path, name] of Object.entries(pages)) {
      await go(`/app/${path}`);
      for (const kind of ['JSON', 'Excel']) {
        const [got] = await Promise.all([
          p.waitForEvent('download', { timeout: 20_000 }),
          p.getByRole('button', { name: `Export to ${kind}` }).click(),
        ]);
        const said = got.suggestedFilename();
        if (!said.startsWith(`${name}_`) || !said.endsWith(kind === 'JSON' ? '.json' : '.xlsx'))
          throw new Error(`${path}: ${said}`);
        const bytes = readFileSync(await got.path());
        if (kind === 'JSON') {
          const made = JSON.parse(bytes.toString('utf8'));
          if (has[path] && !(has[path] in made)) throw new Error(`${path}: ${Object.keys(made)}`);
        } else if (bytes.subarray(0, 2).toString() !== 'PK') throw new Error(`${said} isn't Excel`);
        await p.waitForTimeout(300);
        if (await p.locator('dialog[open]').count()) {
          await shot(`80-${path}-before-filing`);
          await dialog().getByRole('button', { name: 'OK', exact: true }).click();
        }
      }
      if (path === 'gstr-1') await shot('80-gst-export');
    }
  });

  await check('bank reconciliation: dates are kept and the bank’s balance worked out', async () => {
    await go('/app/ledger-creation');
    await p.locator('#ledger-name').fill('City Bank Current');
    await pick('#ledger-city', 'Pune');
    await pick('#ledger-state', 'Maharashtra');
    await pick('#ledger-under', 'Bank Accounts');
    await p.locator('#ledger-pincode').fill('411001');
    await p.getByRole('button', { name: /Save Ledger/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    const all = await api('/api/ledgers');
    const code = (name) => all.find((l) => l.accName === name).accCode;
    const me = await api('/api/book/me');
    for (const [type, party, sum] of [
      ['BNK', 'Acme Traders', 5000],
      ['BPAY', 'Bharat Suppliers', 1200],
    ]) {
      const { vchrNo } = await api(`/api/vouchers/next?type=${type}`);
      const [bank, other] = [code('City Bank Current'), code(party)];
      const [inn, out] = type === 'BNK' ? [bank, other] : [other, bank];
      const made = await p.request.post(`${origin()}/api/vouchers`, {
        headers: { origin: origin() },
        data: {
          vchrType: type,
          vchrNo,
          date: me.fyFrom,
          partyCode: other,
          refNo: 'CHQ 11',
          narration: '',
          lines: [
            { accCode: inn, dr: sum, cr: 0 },
            { accCode: out, dr: 0, cr: sum },
          ],
          bills: [],
        },
      });
      if (!made.ok()) throw new Error(await made.text());
    }
    await go('/app/bank-reconciliation');
    const end = p.locator('.bank-sum .end');
    await p.locator('#rp-bank').selectOption({ label: 'City Bank Current' });
    await p.getByRole('button', { name: 'Not in bank (2)' }).waitFor({ timeout: 10_000 });
    if (!/0\.00/.test(await end.innerText())) throw new Error(await end.innerText());
    await p.getByRole('button', { name: 'Fill Same Dates' }).click();
    await p.getByRole('button', { name: 'Not in bank (0)' }).waitFor({ timeout: 5000 });
    if (!/3,800\.00/.test(await end.innerText())) throw new Error(await end.innerText());
    await p.locator('#rp-says').fill('3,800');
    await p.getByText('✓ Matches').waitFor({ timeout: 5000 });
    await shot('81-bank-reconciliation');
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    await p.waitForTimeout(800);
    await go('/app/bank-reconciliation');
    await p.locator('#rp-bank').selectOption({ label: 'City Bank Current' });
    await p.getByRole('button', { name: 'Not in bank (0)' }).waitFor({ timeout: 10_000 });
  });
}
