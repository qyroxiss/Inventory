// Tyre dealer walk-through (2026-12-02): serial numbers from opening stock and purchase to sale,
// a tyre claim with a tyre given and one received, and the two reports. Runs after steps.mjs,
// in the same signed-in book.

import { supplierBill } from './steps.mjs';

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, billSaved: Function, shot: Function, FOOD: boolean }} t */
export async function tyreSteps({ p, check, go, message, billSaved, shot, FOOD }) {
  const api = async (path) => {
    // The server closes an idle connection after 5 seconds: ask again on a new one.
    const url = `${new URL(p.url()).origin}${path}`;
    return (await p.request.get(url, { maxRetries: 2 })).json();
  };
  const inStock = async () =>
    (await api('/api/serials/in-stock?item=TYRE1'))
      .map((s) => s.serial)
      .sort()
      .join(',');
  const pick = async (sel, text) => {
    const box = p.locator(sel);
    await box.click();
    await box.fill(text);
    await p.waitForTimeout(400);
    await box.press('Enter');
  };
  const dialog = () => p.locator('dialog[open]').last();
  /** Types serial numbers into the Serial No. popup and closes it. */
  const typeSerials = async (list) => {
    await p.locator('#sn-0').waitFor({ timeout: 5000 });
    for (const [i, s] of list.entries()) await p.locator(`#sn-${i}`).fill(s);
    await dialog().getByRole('button', { name: 'Done', exact: true }).click();
  };
  /** Picks a serial number in a Serial No. box below the entry row (2026-12-03). */
  const pickSerial = async (sel, serial) => {
    const box = p.locator(sel);
    await box.click();
    await box.fill(serial);
    await p.waitForTimeout(300);
    await box.press('Enter');
  };
  /** Ticks serial numbers in the pick list and closes it. */
  const tickSerials = async (list) => {
    await dialog().getByPlaceholder('Find serial no.').waitFor({ timeout: 5000 });
    for (const s of list) await dialog().locator('label', { hasText: s }).locator('input').check();
    await dialog().getByRole('button', { name: 'Done', exact: true }).click();
  };

  await check('a tyre with Serial No. and two opening pieces', async () => {
    await go('/app/stock-item');
    await p.locator('#si-code').fill('TYRE1');
    await p.locator('#si-name').fill('MRF 145/80 R12');
    for (const [id, v] of [
      ['si-unit', 'Nos'],
      ['si-tax', 'Taxable'],
    ])
      await pick(`#${id}`, v);
    await pick('#si-gst', '28%');
    await p.locator('#si-opqty').fill('2');
    await p.locator('#si-oprate').fill('2000');
    await p.locator('#si-serial').check();
    await p.getByRole('button', { name: /Opening Serials/ }).click();
    await typeSerials(['op1', 'OP2']);
    await shot('20-tyre-item');
    await p.getByRole('button', { name: /Save Item/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    if ((await inStock()) !== 'OP1,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  await check('a Service item for the claim service charge', async () => {
    await go('/app/stock-item');
    await p.locator('#si-code').fill('SVC');
    await p.locator('#si-name').fill('Service Charge');
    await pick('#si-tax', 'Taxable');
    await pick('#si-gst', '18%');
    await p.getByText('Service, not kept in stock').click();
    await p.getByRole('button', { name: /Save Item/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
  });

  await check('purchase: one Serial No. box opens a popup; Add refuses missing ones', async () => {
    await go('/app/purchase-invoice');
    await supplierBill({ p, FOOD }, 'INV-91');
    await pick('#pi-supplier', 'Bharat');
    await pick('#pi-item', 'MRF');
    await p.locator('#pi-rate').fill('2100');
    // Many tyres: still one box, so the item table keeps its room (2026-12-03).
    await p.locator('#pi-qty').fill('20');
    await p.locator('#pi-sn').waitFor({ timeout: 5000 });
    await shot('21c-purchase-20-serials');
    // The usual look's table scrolls on its own; the Food & Dairy page grows with its items.
    if (!FOOD) {
      const table = (
        await p
          .getByText('No items added yet')
          .locator('xpath=ancestor::div[contains(@class,"overflow-auto")][1]')
          .boundingBox()
      ).height;
      if (table < 150) throw new Error(`item table ${table}px`);
    }
    await p.locator('#pi-qty').fill('2');
    // The popup takes part of the list; Add asks for the rest and opens it again.
    await p.locator('#pi-sn').click();
    await p.locator('#sn-1').waitFor({ timeout: 5000 });
    await p.locator('#sn-0').fill('A1');
    await dialog().getByRole('button', { name: 'Done', exact: true }).click();
    await p.getByRole('button', { name: /^Add$/ }).click();
    const m = await message();
    if (!/Serial No\. not entered for 1 of 2/.test(m)) throw new Error(m);
    await p.locator('#sn-1').waitFor({ timeout: 5000 });
    await p.locator('#sn-1').fill('A2');
    await shot('21a-purchase-serial-popup');
    await dialog().getByRole('button', { name: 'Done', exact: true }).click();
    const box = await p.locator('#pi-sn').innerText();
    if (!/2\/2/.test(box) || !/A1, A2/.test(box)) throw new Error(`box: ${box}`);
    await shot('21d-purchase-serial-box');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('21-tyre-purchase');
    if ((await inStock()) !== 'A1,A2,OP1,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  await check('purchase print: Serial No. prints, or is left off in the preview', async () => {
    await p.getByRole('button', { name: 'Purchase Print', exact: true }).click();
    await p.locator('#invoice-print-no').fill('PB-0002');
    await dialog().getByRole('button', { name: 'Preview', exact: true }).click();
    const sr = p.getByText('Sr. No.: A1, A2');
    await sr.waitFor({ timeout: 10_000 });
    await shot('21b-purchase-print-serials');
    await p.getByLabel('Print Serial No.').uncheck();
    await sr.waitFor({ state: 'detached', timeout: 5000 });
    await dialog().getByRole('button', { name: 'Close', exact: true }).click();
  });

  await check('sale: the Serial No. popup lists the pieces in stock to tick', async () => {
    await go('/app/sales-invoice');
    await p.getByRole('radio', { name: 'Credit' }).click();
    await pick('#si-customer', 'Acme');
    await pick('#si-item', 'MRF');
    await p.locator('#si-qty').fill('1');
    await p.locator('#si-rate').fill('2600');
    await p.getByRole('button', { name: /^Add$/ }).click();
    const m = await message();
    if (!/Serial No\. not entered for 1 of 1/.test(m)) throw new Error(m);
    // The popup opens by itself, listing the opening and purchased pieces.
    for (const t of ['OP1', 'OP2', 'A1', 'A2'])
      await dialog().locator('label', { hasText: t }).waitFor({ timeout: 5000 });
    await shot('22a-sale-serial-list');
    await tickSerials(['A1']);
    await p.getByRole('button', { name: /^Add$/ }).click();
    await shot('22-tyre-sale');
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('22b-tyre-sale-saved');
    if ((await inStock()) !== 'A2,OP1,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  // The Food & Dairy look calls the page Damage Claim (owner, 2026-12-26).
  const claimPage = FOOD ? '/app/damage-claim' : '/app/tyre-claim';

  await check('claim: a piece given from stock makes a Sale bill', async () => {
    await go(claimPage);
    const words = (await p.locator('main').innerText()).includes('Tyre');
    if (words === FOOD) throw new Error(`the page ${words ? 'says' : 'does not say'} Tyre`);
    await pick('#tc-cust', 'Acme');
    await p.locator('#tc-vehicleNo').fill('up15t3634');
    await p.locator('#tc-tyreSize').fill('145/80 R12');
    await p.locator('#tc-serialNo').fill('X123');
    await p.locator('#tc-supplier').fill('Aligarh');
    await p.locator('#tc-adv').fill('Mittal Tyre');
    await p.locator('#tc-claimAmount').fill('1530');
    await p.locator('#tc-serviceCharge').fill('300');
    await p.getByText(`${FOOD ? 'Item' : 'Tyre'} given now`).click();
    await pick('#tc-item', 'MRF');
    await pickSerial('#tc-sn', 'OP1');
    await shot('23-claim');
    await p.getByRole('button', { name: /^Save$/ }).click();
    await p.waitForTimeout(2000);
    const [c] = await api('/api/claims');
    if (!c || c.status !== 'Pending' || !c.saleBillNo || c.total !== 1830)
      throw new Error(`claim: ${JSON.stringify(c)}`);
    if ((await inStock()) !== 'A2,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  await check('receiving the company tyre brings it into stock', async () => {
    await go(claimPage);
    await p.getByRole('button', { name: 'View', exact: true }).click();
    await dialog().getByRole('button', { name: /Acme/ }).click();
    await p.waitForTimeout(800);
    await p.getByRole('button', { name: 'Receive', exact: true }).click();
    await pick('#rc-item', 'MRF');
    await p.locator('#rc-serial').fill('new9');
    await dialog().getByRole('button', { name: 'Receive', exact: true }).click();
    await p.waitForTimeout(1500);
    const [c] = await api('/api/claims');
    if (c.status !== 'Received' || c.recvSerial !== 'NEW9')
      throw new Error(`claim: ${JSON.stringify(c)}`);
    if ((await inStock()) !== 'A2,NEW9,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  await check('Claim Register and Serial No. Status show it all', async () => {
    await go('/app/claim-register');
    await p.locator('#cr-status').selectOption('All');
    await p.getByText('UP15T3634').waitFor({ timeout: 5000 });
    await shot('24-claim-register');
    await go('/app/serial-no-status');
    await p.locator('#ss-status').selectOption('All');
    await p.getByText('NEW9').waitFor({ timeout: 5000 });
    await shot('25-serial-status');
    const rows = await api('/api/serials/status');
    const sold = rows
      .filter((r) => r.status === 'Sold')
      .map((r) => r.serial)
      .sort()
      .join(',');
    if (sold !== 'A1,OP1') throw new Error(`sold: ${sold}`);
  });

  await check('Company Settings › Serial No. counts the unsold ones', async () => {
    await go('/app/company-settings');
    await p.getByText('Serial No.', { exact: true }).first().click();
    await p.getByText('Unsold serial numbers in stock:').waitFor({ timeout: 5000 });
    await shot('26-serial-setting');
    const r = await api('/api/settings/serials');
    if (r.unsold !== 3) throw new Error(`unsold: ${r.unsold}`);
  });

  await check('purchase return: the quantity opens the bill pieces to tick', async () => {
    await go('/app/purchase-return');
    await pick('#rt-bill', 'PB-0002');
    await p.getByRole('columnheader', { name: 'Purchased' }).waitFor({ timeout: 5000 });
    // A1 of this bill is sold: only A2 can go back, so Left is 1.
    const row = p.getByRole('row').filter({ hasText: 'MRF' });
    if ((await row.locator('td').nth(5).innerText()).trim() !== '1.000')
      throw new Error(`left: ${await row.locator('td').nth(5).innerText()}`);
    const qty = p.locator('[id^="rt-qty-"]').first();
    await qty.fill('1');
    await qty.press('Enter');
    await tickSerials(['A2']);
    await shot('27-purchase-return');
    await p.getByRole('button', { name: /^Save/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    if ((await inStock()) !== 'NEW9,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  // 2026-12-03: Add checks the stock in hand, unless Company Settings allows negative stock.
  const saleBeyondStock = async () => {
    await go('/app/sales-invoice');
    await p.getByRole('radio', { name: 'Credit' }).click();
    await pick('#si-customer', 'Acme');
    await pick('#si-item', 'Basmati');
    await p.locator('#si-qty').fill('999');
    await p.locator('#si-rate').fill('120');
    await p.getByRole('button', { name: /^Add$/ }).click();
  };
  const setNegative = async (on) => {
    await go('/app/company-settings');
    await p.getByText('Stock', { exact: true }).first().click();
    const box = p.getByLabel('Allow Negative Stock');
    if (on) await box.check();
    else await box.uncheck();
    await p.waitForTimeout(800);
    const d = p.locator('dialog[open]').last();
    if (await d.count()) await d.getByRole('button', { name: 'OK', exact: true }).click();
  };

  await check('sale: Add refuses more than the stock in hand', async () => {
    await saleBeyondStock();
    const m = await message();
    if (!/Not enough stock for Basmati Rice/.test(m)) throw new Error(m);
    await shot('29a-sale-add-stock');
    if (await p.getByText('999.000', { exact: true }).count())
      throw new Error('the line was added');
  });

  await check('Company Settings › Stock › Allow Negative Stock lets it through', async () => {
    await setNegative(true);
    await shot('29b-negative-stock-setting');
    await saleBeyondStock();
    await p.getByText('999.000', { exact: true }).first().waitFor({ timeout: 5000 });
    await setNegative(false);
  });

  await check('phone width: no transaction page scrolls sideways', async () => {
    const size = p.viewportSize();
    // Tall, so the shot shows the whole page.
    await p.setViewportSize({ width: 390, height: 1900 });
    const wide = [];
    for (const page of [
      'purchase-invoice',
      'sales-invoice',
      'purchase-return',
      'sales-return',
      'stock-journal',
      'tyre-claim',
    ]) {
      await go(`/app/${page}`);
      await p.waitForTimeout(600);
      await shot(`28-phone-${page}`);
      const w = await p.evaluate(() => document.documentElement.scrollWidth);
      if (w > 390) wide.push(`${page} ${w}px`);
    }
    await p.setViewportSize(size);
    if (wide.length) throw new Error(`wider than the phone: ${wide.join(', ')}`);
  });

  if (!FOOD)
    await check('Show All Sale is as it was: nothing to tick, nothing to delete', async () => {
      await go('/app/sales-invoice');
      await p.getByRole('button', { name: /Show All Sale/ }).click();
      const list = p.locator('dialog[open]').last();
      await list.getByRole('button', { name: /TI-0001/ }).waitFor({ timeout: 5000 });
      if ((await list.getByRole('checkbox').count()) + (await list.locator('.bin').count()))
        throw new Error('the usual look has a Delete');
      await list.getByRole('button', { name: 'Close', exact: true }).click();
    });

  if (!FOOD)
    await check('a receipt with several parties opens to look at only, its rows kept', async () => {
      const me = await api('/api/book/me');
      const all = await api('/api/ledgers');
      const code = (name) => all.find((l) => l.accName === name).accCode;
      const [cash, a, b] = [code('Cash'), code('Acme Traders'), code('Bharat Suppliers')];
      const { vchrNo } = await api('/api/vouchers/next?type=RCP');
      // Only the Food & Dairy page adds several; a customer moved to this look may have some.
      const made = await p.request.post(`${new URL(p.url()).origin}/api/vouchers`, {
        headers: { origin: new URL(p.url()).origin },
        data: {
          vchrType: 'RCP',
          vchrNo,
          date: me.fyFrom,
          partyCode: a,
          refNo: '',
          narration: '',
          lines: [
            { accCode: cash, dr: 30, cr: 0 },
            { accCode: a, dr: 0, cr: 10 },
            { accCode: b, dr: 0, cr: 20 },
          ],
          bills: [],
        },
      });
      if (!made.ok()) throw new Error(await made.text());
      await go('/app/receipt');
      await p.getByRole('button', { name: 'View', exact: true }).click();
      await dialog()
        .getByRole('button', { name: /Acme Traders \+ 1 more/ })
        .click();
      const m = await message();
      if (!/has 2 entries/.test(m)) throw new Error(m);
      if (await p.getByRole('button', { name: /^Update/ }).isEnabled())
        throw new Error('Update is on');
      await p.getByRole('button', { name: 'Remove', exact: true }).click();
      await dialog().getByRole('button', { name: 'Cancel voucher' }).click();
      await p.getByText(`Receipt ${vchrNo} cancelled`).waitFor({ timeout: 10_000 });
      const c = await message();
      if (!/cancelled/i.test(c)) throw new Error(c);
    });
}
