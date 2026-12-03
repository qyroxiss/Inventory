// Tyre dealer walk-through (2026-12-02): serial numbers from opening stock and purchase to sale,
// a tyre claim with a tyre given and one received, and the two reports. Runs after steps.mjs,
// in the same signed-in book.

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, shot: Function }} t */
export async function tyreSteps({ p, check, go, message, shot }) {
  const api = async (path) => (await p.request.get(`${new URL(p.url()).origin}${path}`)).json();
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

  await check('purchase: a Serial No. box per tyre; Add refuses an empty one', async () => {
    await go('/app/purchase-invoice');
    await p.locator('#pi-supplyWith').fill('Invoice');
    await p.locator('#pi-suppInvNo').fill('INV-91');
    await p.locator('#pi-location').fill('Main');
    await pick('#pi-supplier', 'Bharat');
    await pick('#pi-item', 'MRF');
    await p.locator('#pi-qty').fill('2');
    await p.locator('#pi-rate').fill('2100');
    // The boxes come with the quantity (2026-12-03).
    await p.locator('#pi-sn-1').waitFor({ timeout: 5000 });
    await p.locator('#pi-sn-0').fill('A1');
    await p.getByRole('button', { name: /^Add$/ }).click();
    const m = await message();
    if (!/Serial No\. not entered for 1 of 2/.test(m)) throw new Error(m);
    await p.locator('#pi-sn-1').fill('A2');
    await shot('21a-purchase-serial-boxes');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await p.getByRole('button', { name: /^Save$/ }).click();
    await p.waitForTimeout(1500);
    await shot('21-tyre-purchase');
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

  await check('sale: the quantity opens a box per tyre, each offering those in stock', async () => {
    await go('/app/sales-invoice');
    await p.getByRole('radio', { name: 'Credit' }).click();
    await pick('#si-customer', 'Acme');
    await pick('#si-item', 'MRF');
    await p.locator('#si-qty').fill('1');
    await p.locator('#si-rate').fill('2600');
    await p.getByRole('button', { name: /^Add$/ }).click();
    const m = await message();
    if (!/Serial No\. not entered for 1 of 1/.test(m)) throw new Error(m);
    await p.locator('#si-sn-0').click();
    // The list offers the opening and purchased pieces.
    for (const s of ['OP1', 'OP2', 'A1', 'A2'])
      await p.getByRole('button', { name: new RegExp(`^${s}`) }).waitFor({ timeout: 5000 });
    await shot('22a-sale-serial-list');
    await pickSerial('#si-sn-0', 'A1');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await shot('22-tyre-sale');
    await p.getByRole('button', { name: /^Save$/ }).click();
    await p.waitForTimeout(1500);
    if ((await inStock()) !== 'A2,OP1,OP2') throw new Error(`in stock: ${await inStock()}`);
  });

  await check('tyre claim: a tyre given from stock makes a Sale bill', async () => {
    await go('/app/tyre-claim');
    await pick('#tc-cust', 'Acme');
    await p.locator('#tc-vehicleNo').fill('up15t3634');
    await p.locator('#tc-tyreSize').fill('145/80 R12');
    await p.locator('#tc-serialNo').fill('X123');
    await p.locator('#tc-supplier').fill('Aligarh');
    await p.locator('#tc-adv').fill('Mittal Tyre');
    await p.locator('#tc-claimAmount').fill('1530');
    await p.locator('#tc-serviceCharge').fill('300');
    await p.getByText('Tyre given now').click();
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
    await go('/app/tyre-claim');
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
}
