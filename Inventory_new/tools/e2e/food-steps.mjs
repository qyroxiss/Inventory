// The Food & Dairy look (2026-12-24): the owner creates a customer with that industry, who signs
// in on the same page as everyone. steps.mjs and tyre-steps.mjs then run as that customer, so
// every bill, voucher and report is proved on this look too; foodSteps checks what is its own.

const CUSTOMER = { name: 'Durga Foods', email: 'durga@example.com', pass: 'durga-pass-1' };

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, shot: Function }} t */
export async function foodCustomer({ p, check, go, shot }) {
  await check('Owner Panel: a customer with the Food & Dairy industry', async () => {
    await go('/owner');
    await p.getByRole('button', { name: /New Account/ }).click();
    const d = p.locator('dialog[open]').last();
    await d.getByLabel('Name', { exact: true }).fill(CUSTOMER.name);
    await d.getByLabel('Email', { exact: true }).fill(CUSTOMER.email);
    await d.getByLabel('Password', { exact: true }).fill(CUSTOMER.pass);
    await d.locator('#own-industry').selectOption('food');
    await d.locator('#own-companies').fill('3');
    await shot('00-owner-industry');
    await d.getByRole('button', { name: /Create/ }).click();
    await p.getByRole('tab', { name: 'Customers' }).click();
    const row = p.getByRole('listitem').filter({ hasText: CUSTOMER.name });
    await row.waitFor({ timeout: 10_000 });
    // The number of companies typed for this customer, in place of the plan's.
    await row.getByRole('button').click();
    await d.getByRole('tab', { name: 'Companies' }).click();
    await d.getByText('COMPANIES · 0 OF 3').waitFor({ timeout: 10_000 });
    await d.getByRole('button', { name: 'Close', exact: true }).click();
  });

  await check('the customer signs in on the same sign-in page', async () => {
    await p.context().clearCookies();
    await go('/signin');
    await p.locator('#acc-email').fill(CUSTOMER.email);
    await p.locator('#acc-pass').fill(CUSTOMER.pass);
    await p.getByRole('button', { name: 'Sign In', exact: true }).click();
    await p.getByText('New Company', { exact: true }).first().waitFor({ timeout: 15_000 });
  });
}

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, billSaved: Function, shot: Function }} t */
export async function foodSteps({ p, check, go, message, billSaved, shot }) {
  const dialog = () => p.locator('dialog[open]').last();
  /** Types in a bill's box that suggests, and takes the match. */
  const pick = async (sel, text) => {
    const box = p.locator(sel);
    await box.click();
    await box.fill(text);
    await p.waitForTimeout(400);
    await box.press('Enter');
  };
  const menu = p.getByRole('navigation', { name: 'Navigation' });

  await check('dashboard: six tiles, four figures, and the page does not scroll', async () => {
    const size = p.viewportSize();
    for (const [w, h] of [
      [1440, 860],
      [1366, 650],
      [1920, 950],
    ]) {
      await p.setViewportSize({ width: w, height: h });
      await go('/app');
      await shot(`40-food-dashboard-${w}`);
      const tiles = await p
        .getByRole('region', { name: 'Quick Actions' })
        .getByRole('link')
        .count();
      if (tiles !== 6) throw new Error(`${tiles} tiles`);
      const over = await p
        .locator('main')
        .evaluate((m) => m.scrollHeight - m.clientHeight || m.scrollWidth - m.clientWidth);
      if (over > 0) throw new Error(`${w}×${h}: ${over}px too big`);
    }
    await p.setViewportSize(size);
  });

  await check('menu: every section opens its cards, and every one of the pages opens', async () => {
    await go('/app');
    const rows = menu.getByRole('button', { expanded: false });
    const names = (await rows.locator('b').allInnerTexts()).map((t) => t.trim());
    const links = [];
    for (const name of names) {
      await menu.getByRole('button', { name: new RegExp(`^${name} `) }).click();
      const panel = menu.getByRole('region', { name, exact: true });
      await panel.waitFor({ timeout: 5000 });
      if (name === 'Reports') await shot('41-food-menu');
      for (const a of await panel.getByRole('link').all()) {
        const text = (await a.locator('b').innerText()).trim();
        if (!(await a.locator('.hp').innerText()).trim()) throw new Error(`${text}: no help line`);
        links.push([text, await a.getAttribute('href')]);
      }
      await p.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached', timeout: 5000 });
    }
    if (links.length !== 45) throw new Error(`${links.length} pages: ${links.map((l) => l[0])}`);
    const bad = [];
    for (const [text, href] of links) {
      await p.evaluate((to) => window.history.pushState({}, '', to), href);
      await p.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
      const h1 = p.locator('main h1').first();
      await h1.waitFor({ timeout: 10_000 }).catch(() => bad.push(`${text}: no heading`));
      if (new URL(p.url()).pathname !== href) bad.push(`${text}: ${p.url()}`);
    }
    if (bad.length) throw new Error(bad.join('; '));
    const tyre = links.filter(([text, href]) => /tyre/i.test(text + href));
    if (tyre.length) throw new Error(`a tyre page in the menu: ${tyre}`);
  });

  await check(
    'menu: Hide slides it away and the page takes its room, Menu brings it back',
    async () => {
      await go('/app/purchase-invoice');
      const width = () => p.locator('main').evaluate((m) => m.getBoundingClientRect().width);
      const opener = p.getByRole('button', { name: 'Menu', exact: true });
      const before = await width();
      if (await opener.isVisible()) throw new Error('Menu shows while the side menu is open');
      await p.getByRole('button', { name: 'Hide', exact: true }).click();
      await menu.waitFor({ state: 'hidden', timeout: 5000 });
      if ((await width()) - before < 200) throw new Error('the page got no wider');
      await go('/app/purchase-invoice'); // remembered after a reload
      if (await menu.isVisible()) throw new Error('hidden was not remembered');
      await shot('41b-food-menu-hidden');
      await opener.click();
      await menu.getByRole('button', { name: /^Transactions / }).click();
      await menu.getByRole('link', { name: /Sales Invoice/ }).click();
      await p.waitForURL('**/app/sales-invoice', { timeout: 10_000 });
      await p.waitForTimeout(500);
      await shot('41c-food-menu-back');
      if (!(await menu.isVisible()) || Math.abs((await width()) - before) > 1)
        throw new Error('the menu did not go back to the side');
    },
  );

  await check(
    'menu: on a section page, another section opens in its place, one at a time',
    async () => {
      await go('/app/section/masters');
      await menu.getByRole('button', { name: /^Transactions / }).click();
      await p.waitForURL('**/app/section/transactions', { timeout: 10_000 });
      await p.waitForTimeout(500);
      if (await menu.getByRole('region').count())
        throw new Error('its cards also opened over the page');
      const on = await menu.locator('.fd-nav.on b').allInnerTexts();
      if (on.join() !== 'Transactions') throw new Error(`marked in the menu: ${on}`);
      await shot('41d-food-section-switch');
    },
  );

  await check('Quick find also searches the plain words', async () => {
    await go('/app');
    await p.keyboard.press('Control+k');
    await p.getByPlaceholder('Quick find...').fill('still has to pay');
    await p
      .locator('dialog[open]')
      .getByRole('button', { name: /Outstanding/ })
      .click();
    await p.waitForURL('**/app/outstanding', { timeout: 10_000 });
    await p.locator('main').getByText('Who still has to pay').waitFor({ timeout: 5000 });
  });

  await check('sale: − and +, a tap on an item to change it, and Remove', async () => {
    await p.setViewportSize({ width: 1440, height: 860 });
    await go('/app/sales-invoice');
    const box = p.locator('#si-item');
    await box.click();
    await box.fill('Basmati');
    await p.waitForTimeout(400);
    await box.press('Enter');
    for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'One more' }).click();
    await p.getByRole('button', { name: 'One less' }).click();
    if ((await p.locator('#si-qty').inputValue()) !== '2.000')
      throw new Error(`qty ${await p.locator('#si-qty').inputValue()}`);
    // 9% of 200.50 is 18.045: both halves round to 18.05.
    await p.locator('#si-rate').fill('100.25');
    const entry = await p.locator('.fd-entry').innerText();
    if (!/Tax\s+36\.10/.test(entry)) throw new Error(`no tax of 36.10 beside the rate: ${entry}`);
    // Other Details is after the name, on its line.
    const name = await p.locator('#si-customer').boundingBox();
    const other = await p.getByRole('button', { name: /^Other Details/ }).boundingBox();
    if (other.x < name.x + name.width || Math.abs(other.y - name.y) > 4)
      throw new Error(`Other Details at ${other.x},${other.y}, the name at ${name.x},${name.y}`);
    // The table shows before anything is in it, and it's as wide as the boxes above.
    const table = p.locator('.fd-table');
    for (const add of [false, true]) {
      if (add) await p.getByRole('button', { name: /^Add$/ }).click();
      await p.getByRole('columnheader', { name: 'SGST', exact: true }).waitFor({ timeout: 5000 });
      const w = (await table.boundingBox()).width;
      if (w < 600) throw new Error(`the item table is ${w}px wide`);
    }
    const row = p.getByRole('row').filter({ hasText: 'Basmati Rice' });
    await row.waitFor({ timeout: 5000 });
    const cell = async (label) =>
      (await row.locator(`td[data-label="${label}"]`).innerText()).split(/\s/)[0];
    const line = [await cell('SGST'), await cell('CGST'), await cell('Total Amt')].join(' ');
    if (line !== '18.05 18.05 236.60') throw new Error(`SGST, CGST and Total Amt: ${line}`);
    await shot('42-food-sale');
    await row.click();
    await p.getByText('Editing line 1').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: /^Update$/ }).click();
    await p.getByRole('button', { name: 'Remove line 1' }).click();
    await p.getByText('No items yet.').waitFor({ timeout: 5000 });
  });

  await check(
    'sale: taking out a line above the one being changed keeps the change on its line',
    async () => {
      for (const qty of ['1', '2', '3']) {
        await pick('#si-item', 'Basmati');
        await p.locator('#si-qty').fill(qty);
        await p.locator('#si-rate').fill('100');
        await p.getByRole('button', { name: /^Add$/ }).click();
        // Add asks for the stock in hand first, then puts the line in.
        await p.getByRole('button', { name: `Edit line ${qty}` }).waitFor({ timeout: 5000 });
      }
      await p.getByRole('button', { name: 'Edit line 2' }).click();
      await p.getByRole('button', { name: 'Remove line 1' }).click();
      await p.locator('#si-qty').fill('7');
      await p.getByRole('button', { name: /^Update$/ }).click();
      // It asks for the stock in hand first.
      await p.getByText('Editing line 1').waitFor({ state: 'detached', timeout: 5000 });
      const qtys = await p.locator('.fd-table td[data-label="Qty."]').allInnerTexts();
      if (qtys.join() !== '7.000,3.000') throw new Error(`quantities ${qtys}`);
      await p.getByRole('button', { name: 'New Bill', exact: true }).click();
    },
  );

  await check(
    'purchase: Location fills in by itself, and Save asks for No. in Other Details',
    async () => {
      await go('/app/godown');
      await p.locator('#master-name').fill('Main Godown');
      await p.getByRole('button', { name: /^Save/ }).first().click();
      const m = await message();
      if (!/saved/i.test(m)) throw new Error(m);
      await go('/app/purchase-invoice');
      await pick('#pi-supplier', 'Bharat');
      await pick('#pi-item', 'Basmati');
      await p.locator('#pi-qty').fill('4');
      await p.locator('#pi-rate').fill('50');
      await p.getByRole('button', { name: /^Add$/ }).click();
      await p.getByRole('button', { name: /^Save$/ }).click();
      // Says what's missing, then opens the popup at that box.
      const missing = await message();
      if (!/Supply With is required/.test(missing)) throw new Error(missing);
      await p.locator('#pi-supplyWith').waitFor({ timeout: 10_000 });
      await p.waitForTimeout(200);
      const at = await p.evaluate(() => document.activeElement?.id);
      if (at !== 'pi-supplyWith') throw new Error(`the cursor is on "${at}"`);
      const place = await p.locator('#pi-location option:checked').innerText();
      if (place !== 'Main Godown') throw new Error(`Location is "${place}"`);
      await shot('43b-food-purchase-other');
      await p.locator('#pi-supplyWith').fill('Invoice');
      await p.locator('#pi-suppInvNo').fill('INV-104');
      await dialog().getByRole('button', { name: 'Done', exact: true }).click();
      await p.getByRole('button', { name: /^Save$/ }).click();
      await billSaved('43c-food-purchase');
    },
  );

  await check(
    'vouchers: each page says which it is, and the list at its right opens the others',
    async () => {
      await go('/app/receipt');
      const others = p.getByRole('navigation', { name: 'Accounting Vouchers' });
      for (const [name, title] of [
        ['Payment', 'Payment Voucher'],
        ['Journal Voucher', 'Journal Voucher'],
        ['Debit Note', 'Debit Note'],
        ['Credit Note', 'Credit Note'],
        ['Receipt', 'Receipt Voucher'],
      ]) {
        await others.getByRole('link', { name: new RegExp(`^${name}`) }).click();
        await p
          .getByRole('heading', { level: 1, name: title, exact: true })
          .waitFor({ timeout: 5000 });
        const at = await others.locator('[aria-current="page"] b').innerText();
        if (at !== name) throw new Error(`${title}: "${at}" is marked`);
      }
    },
  );

  await check(
    'receipt: three entries added, saved under one number, opened, changed and printed',
    async () => {
      await go('/app/receipt');
      // The first cash sale makes this account; without one, + New does, and picks it here.
      const cash = p.locator('#cb-account option', { hasText: /^Cash$/ });
      if (await cash.count()) await p.locator('#cb-account').selectOption({ label: 'Cash' });
      else {
        await p.getByRole('button', { name: 'New ledger' }).first().click();
        await p.locator('#ledger-name').fill('Cash');
        await pick('#ledger-city', 'Pune');
        await pick('#ledger-state', 'Maharashtra');
        await p.locator('#ledger-pincode').fill('411001');
        await p.getByRole('button', { name: /Save Ledger/ }).click();
        const m = await message();
        if (!/saved/i.test(m)) throw new Error(m);
        await cash.waitFor({ state: 'attached', timeout: 5000 });
        const picked = await p.locator('#cb-account option:checked').innerText();
        if (picked !== 'Cash') throw new Error(`picked "${picked}"`);
      }
      const add = async (name, amount, note) => {
        await p.locator('#cb-party').selectOption({ label: name });
        await p.locator('#cb-amount').fill(amount);
        await p.locator('#cb-narration').fill(note);
        await p.getByRole('button', { name: '+ Add', exact: true }).click();
      };
      await add('Acme Traders', '100', 'Bill 1');
      await add('Bharat Suppliers', '250.50', 'Refund');
      await add('Acme Traders', '50', '');
      const foot = p.locator('.fd-foot');
      if (!/3 entries\s+Total ₹400\.50/.test(await foot.innerText()))
        throw new Error(await foot.innerText());
      await shot('48-food-receipt');
      await p.getByRole('button', { name: /^Save/ }).click();
      let m = await message();
      if (!/saved/i.test(m)) throw new Error(m);
      await p.getByText('No entries yet.').waitFor({ timeout: 5000 });

      await p.getByRole('button', { name: 'View', exact: true }).click();
      await shot('48b-food-receipt-list');
      await dialog()
        .getByRole('button', { name: /Acme Traders \+ 1 more/ })
        .click();
      await p.getByText('Editing RCP-001').waitFor({ timeout: 5000 });
      await p.getByRole('button', { name: 'Edit entry 2' }).click();
      if ((await p.locator('#cb-narration').inputValue()) !== 'Refund')
        throw new Error('narration lost');
      await p.locator('#cb-amount').fill('300');
      // Saved straight away: what's in the boxes counts without pressing its own Update first.
      await p
        .getByRole('button', { name: /^Update/ })
        .last()
        .click();
      m = await message();
      if (!/updated/i.test(m)) throw new Error(m);

      await p.getByRole('button', { name: 'Print', exact: true }).click();
      await p.locator('#print-no').fill('RCP-001');
      await p.getByRole('button', { name: 'Preview', exact: true }).click();
      const cell = dialog().getByRole('cell', { name: 'BHARAT SUPPLIERS' });
      await cell.waitFor({ timeout: 5000 });
      await shot('48c-food-receipt-print');
      const sheet = await dialog().innerText();
      if (!/300\.00/.test(sheet) || !/450\.00/.test(sheet)) throw new Error(sheet);
      await dialog().getByRole('button', { name: 'Close', exact: true }).click();
    },
  );

  await check(
    'payment: one entry saves without Add; a cancelled one opens to look at only',
    async () => {
      await go('/app/payment');
      await p.locator('#cb-account').selectOption({ label: 'Cash' });
      await p.locator('#cb-party').selectOption({ label: 'Bharat Suppliers' });
      await p.locator('#cb-amount').fill('75');
      await p.getByRole('button', { name: /^Save/ }).click();
      let m = await message();
      if (!/saved/i.test(m)) throw new Error(m);
      const open = async () => {
        await p.getByRole('button', { name: 'View', exact: true }).click();
        await dialog()
          .getByRole('button', { name: /^PAY-001/ })
          .click();
      };
      await open();
      await p.getByRole('button', { name: 'Remove', exact: true }).click();
      await dialog().getByRole('button', { name: 'Cancel voucher' }).click();
      await p.getByText('Payment PAY-001 cancelled').waitFor({ timeout: 10_000 });
      m = await message();
      if (!/cancelled/i.test(m)) throw new Error(m);
      await open();
      await p.getByText('PAY-001 is cancelled').waitFor({ timeout: 5000 });
      if (await p.getByRole('button', { name: /^Save/ }).isEnabled()) throw new Error('Save is on');
    },
  );

  await check('journal, debit and credit note: their grids add, remove and save', async () => {
    const account = (n) => p.getByLabel(`Ledger account ${n}`, { exact: true });
    const amount = (n) => p.getByLabel(`Amount ${n}`, { exact: true });
    await go('/app/journal-voucher');
    await p.getByRole('button', { name: '+ Add Entry' }).click();
    await account(1).selectOption({ label: 'Bharat Suppliers' });
    await amount(1).fill('60');
    await account(3).selectOption({ label: 'Acme Traders' });
    await amount(3).fill('60');
    await p.getByRole('group', { name: 'Dr or Cr 3' }).getByRole('button', { name: 'Cr' }).click();
    await p.getByRole('button', { name: 'Remove entry' }).nth(1).click();
    await p.getByText('Balanced ✓').waitFor({ timeout: 5000 });
    await shot('49-food-journal');
    await p.getByRole('button', { name: /^Save Voucher/ }).click();
    let m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    for (const [slug, party, word] of [
      ['debit-note', 'Bharat Suppliers', 'Debit Note'],
      ['credit-note', 'Acme Traders', 'Credit Note'],
    ]) {
      await go(`/app/${slug}`);
      await p.getByRole('button', { name: `Save ${word}` }).click();
      // Nothing filled: each empty box says so, in the grid too.
      await p.locator('.fd-grid small').first().waitFor({ timeout: 5000 });
      await p.locator('#nt-party').selectOption({ label: party });
      await p.locator('#nt-reason').selectOption({ index: 1 });
      await p.getByRole('button', { name: '+ Add Item' }).click();
      for (const n of [1, 2]) {
        await account(n).selectOption({ index: n });
        await amount(n).fill('12.50');
      }
      await shot(`49-food-${slug}`);
      await p.getByRole('button', { name: `Save ${word}` }).click();
      m = await message();
      if (!/saved/i.test(m)) throw new Error(m);
    }
    const origin = new URL(p.url()).origin;
    const me = await (await p.request.get(`${origin}/api/book/me`)).json();
    const tb = await (
      await p.request.get(`${origin}/api/reports/trial-balance?to=${me.fyTo}`)
    ).json();
    // Opening stock sits on the items, not on a ledger, so it is the only gap there may be.
    const openingStock = tb.rows.find((r) => r.accName === 'Opening Stock')?.debit ?? 0;
    if (tb.difference !== openingStock)
      throw new Error(`trial balance off by ${tb.difference}, opening stock ${openingStock}`);
  });

  // The right-hand box of a bill, as { 'Sub Total': 200, … }, and its big figure.
  const total = async () => {
    const n = (t) => Number(t.replace(/,/g, '').replace('−', '-'));
    const rows = await p
      .locator('.fd-total dl > div')
      .evaluateAll((d) =>
        d.map((x) => [x.querySelector('dt').textContent, x.querySelector('dd').textContent]),
      );
    const net = await p.locator('.fd-total .text-4xl').innerText();
    return { ...Object.fromEntries(rows.map(([k, v]) => [k, n(v)])), net: n(net) };
  };
  const line = async (kind, qty, rate) => {
    await pick(`#${kind}-item`, 'Basmati');
    await p.locator(`#${kind}-qty`).fill(qty);
    await p.locator(`#${kind}-rate`).fill(rate);
    await p.getByRole('button', { name: /^Add$/ }).click();
    await p.getByRole('button', { name: 'Edit line 1' }).waitFor({ timeout: 5000 });
  };
  const same = (what, a, b) => {
    if (Math.abs(a - b) > 0.001) throw new Error(`${what}: ${a}, not ${b}`);
  };

  await check('sale: the discount comes off the Total, and the GST stays', async () => {
    await go('/app/sales-invoice');
    await pick('#si-customer', 'Acme');
    await line('si', '2', '100');
    const before = await total();
    await p.locator('#si-billDiscAmt').fill('10');
    const t = await total();
    same('SGST', t.SGST, before.SGST);
    same('Total', t.Total, before['Sub Total'] + before.SGST + before.CGST);
    same('Grand Total', t.net, Math.round(t.Total - 10));
    // A % of the Total shows what it comes to in Discount Amount…
    const amt = p.locator('#si-billDiscAmt');
    await p.locator('#si-billDiscPct').fill('5');
    const five = await total();
    same('5% of the Total', Number(await amt.inputValue()), Math.round(t.Total * 5) / 100);
    same('Less Discount', five['Less Discount'], -Number(await amt.inputValue()));
    same('Total with a %', five.Total, t.Total);
    // …passing through that box keeps the %, and an amount typed there takes its place.
    await amt.focus();
    await p.locator('#si-billDiscPct').focus();
    if ((await p.locator('#si-billDiscPct').inputValue()) !== '5') throw new Error('the % went');
    await shot('43d-food-sale-discount');
    await amt.fill('10');
    if ((await p.locator('#si-billDiscPct').inputValue()) !== '0.00')
      throw new Error('the % stayed');
    same('Grand Total again', (await total()).net, t.net);
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('43e-food-sale-saved');
  });

  await check(
    'purchase: a discount, freight and a typed round off save and open again',
    async () => {
      await go('/app/purchase-invoice');
      await pick('#pi-supplier', 'Bharat');
      await line('pi', '3', '33.33');
      await p.locator('#pi-billDiscAmt').fill('10');
      await p.locator('#pi-freight').fill('5');
      let t = await total();
      // To the rupee by itself, the discount and the freight counted.
      same('Net Amount', t.net, Math.round(t.Total - 10 + 5));
      await p.locator('#pi-roundOff').fill('0.25');
      t = await total();
      same('Net Amount typed', t.net, t.Total - 10 + 5 + 0.25);
      const bill = await p.locator('.fd-sheet .fd-ro').first().innerText();
      await p.getByRole('button', { name: /^Other Details/ }).click();
      await p.locator('#pi-supplyWith').fill('Invoice');
      await p.locator('#pi-suppInvNo').fill('INV-105');
      await dialog().getByRole('button', { name: 'Done', exact: true }).click();
      await shot('43f-food-purchase-round');
      await p.getByRole('button', { name: /^Save$/ }).click();
      await billSaved('43g-food-purchase-saved');
      await p.getByRole('button', { name: 'Show All Purchase' }).click();
      await dialog()
        .getByRole('button', { name: new RegExp(`^${bill} `) })
        .click();
      await p.getByText(`Editing ${bill}`).waitFor({ timeout: 10_000 });
      const boxes = await p.locator('.fd-small input').evaluateAll((b) => b.map((x) => x.value));
      if (boxes.join() !== '0.00,10.00,5.00,0.25') throw new Error(`opened with ${boxes}`);
      same('Net Amount opened', (await total()).net, t.net);
    },
  );

  await check('GSTR-9: a typed figure is worked in, saved, and there again', async () => {
    await go('/app/gstr-9');
    await p.getByRole('heading', { level: 1, name: 'GSTR-9' }).waitFor({ timeout: 5000 });
    const save = p.getByRole('button', { name: 'Save', exact: true });
    if (await save.isEnabled()) throw new Error('Save is on with nothing typed');
    await p.getByRole('tab', { name: /Credit Check/ }).click();
    const box = p.getByLabel('8A ITC as per GSTR-2B, CGST', { exact: true });
    await box.fill('1,200.5');
    await box.press('Enter');
    const at = await p.evaluate(() => document.activeElement?.id);
    if (at !== 'g9-8A.sgst') throw new Error(`the cursor is on "${at}"`);
    const row = await p.getByRole('row', { name: /8D/ }).innerText();
    if (!/1,200\.50/.test(row)) throw new Error(row);
    await shot('49b-food-gstr9');
    await save.click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
    await go('/app/gstr-9');
    await p.getByRole('tab', { name: /Credit Check/ }).click();
    if ((await box.inputValue()) !== '1200.50') throw new Error(await box.inputValue());
  });

  await check('a page opened from its own link in the menu starts again, empty', async () => {
    await go('/app/sales-invoice');
    await line('si', '2', '100');
    await menu.getByRole('button', { name: /^Transactions / }).click();
    await p.getByRole('link', { name: /^Sales Invoice/ }).click();
    await p.getByText('No items yet.').waitFor({ timeout: 5000 });
  });

  await check('a saved bill opens again, and Update says so', async () => {
    await go('/app/sales-invoice');
    await p.getByRole('button', { name: 'Show All Sale' }).click();
    await shot('43-food-all-sales');
    await p
      .locator('dialog[open]')
      .getByRole('button', { name: /^TI-0001 / })
      .click();
    await p.getByText('Editing TI-0001').waitFor({ timeout: 10_000 });
    await shot('44-food-sale-editing');
    await p
      .getByRole('button', { name: /^Update$/ })
      .last()
      .click();
    await p.getByRole('dialog', { name: 'Bill updated' }).waitFor({ timeout: 10_000 });
    await p.locator('dialog[open]').getByRole('button', { name: 'New Bill', exact: true }).click();
  });

  await check(
    'phone: the menu is a full page with Logout in it, and nothing is too wide',
    async () => {
      await p.setViewportSize({ width: 390, height: 844 });
      const wide = [];
      for (const [name, path] of [
        ['dashboard', '/app'],
        ['section', '/app/section/reports'],
        ['receipt', '/app/receipt'],
        ['journal', '/app/journal-voucher'],
        ['credit-note', '/app/credit-note'],
        ['report', '/app/stock-summary'],
      ]) {
        await go(path);
        await shot(`45-food-phone-${name}`);
        const w = await p.evaluate(() => document.documentElement.scrollWidth);
        if (w > 390) wide.push(`${name} ${w}px`);
      }
      if (wide.length) throw new Error(`wider than the phone: ${wide.join(', ')}`);
      await go('/app');
      await p.getByRole('button', { name: 'Menu', exact: true }).click();
      await menu.getByRole('button', { name: 'Logout' }).waitFor({ timeout: 5000 });
      await shot('46-food-phone-menu');
      await menu.getByRole('button', { name: /^Transactions / }).click();
      await shot('47-food-phone-section');
      await menu.getByRole('link', { name: /Sales Invoice/ }).click();
      await p.waitForURL('**/app/sales-invoice', { timeout: 10_000 });
      await menu.waitFor({ state: 'hidden', timeout: 5000 }); // it slides away
      await p.setViewportSize({ width: 1366, height: 800 });
    },
  );

  // Owner, 2026-12-25: "looking congested", the name and year "like they are overlapped".
  await check('phone: the company, its year and the dashboard have room around them', async () => {
    await go('/app');
    await p.locator('.fd-figures dd').first().waitFor();
    for (const width of [464, 390, 360, 320]) {
      await p.setViewportSize({ width, height: 800 });
      await p.waitForTimeout(150);
      const tight = await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const gaps = {
          'name and year': box('.fd-company small').top - box('.fd-company b').bottom,
          'logo and year': box('.fd-company small').left - box('.fd-top a svg').right,
          'figures and actions': box('.fd-tiles').top - box('.fd-figures').bottom - 16,
        };
        const cut = [...document.querySelectorAll('.fd-figures dt span')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => `cut off: ${e.textContent}`);
        return [...Object.keys(gaps).filter((k) => gaps[k] < 4), ...cut];
      });
      if (tight.length) throw new Error(`at ${width} px: ${tight.join(', ')}`);
      if (width === 464) await shot('48-food-phone-dashboard');
    }
    await p.setViewportSize({ width: 390, height: 844 });
  });

  // Owner, 2026-12-25: "No logo or any icons visible anywhere?"
  await check('phone: logo on top, icons at the thumb, and + New opens a bill', async () => {
    await p.setViewportSize({ width: 390, height: 844 });
    await go('/app');
    await p.locator('.fd-top').getByRole('img').first().waitFor({ timeout: 5000 });
    const tabs = p.getByRole('navigation', { name: 'Main pages' });
    for (const name of ['Dashboard', 'Transactions', 'Reports'])
      await tabs.getByRole('link', { name, exact: true }).waitFor({ timeout: 5000 });
    const bare = await tabs
      .locator('a, button')
      .evaluateAll((all) => all.filter((e) => !e.querySelector('svg')).length);
    if (bare) throw new Error(`${bare} buttons without a picture`);
    await tabs.getByRole('button', { name: 'New', exact: true }).click();
    await shot('48-food-phone-new');
    await p
      .locator('dialog[open]')
      .getByRole('link', { name: /^New Sale/ })
      .click();
    await p.waitForURL('**/app/sales-invoice', { timeout: 10_000 });
  });

  await check('phone: a bill shows its total and Save without scrolling', async () => {
    await line('si', '2', '100');
    const bar = p.locator('.fd-savebar');
    const box = await bar.getByRole('button', { name: /^Save/ }).boundingBox();
    if (!box || box.y + box.height > 844) throw new Error(`Save is at ${JSON.stringify(box)}`);
    const total = await bar.locator('b').innerText();
    if (!/[1-9]/.test(total)) throw new Error(`the bar says ${total}`);
    await shot('49-food-phone-bill');
  });

  await check('phone: a report is cards on the screen, and still a table on paper', async () => {
    await go('/app/sales-register');
    await p.locator('.rp-card').first().waitFor({ timeout: 10_000 });
    await p.locator('.rp-card').getByRole('button', { name: 'All details' }).first().click();
    await p.locator('.rp-card').getByRole('button', { name: 'Less' }).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'All totals' }).click();
    await shot('50-food-phone-cards');
    await p.emulateMedia({ media: 'print' });
    const cards = await p.locator('.rp-cards').isVisible();
    const table = await p.locator('.rp-cards').locator('xpath=following-sibling::*[1]').isVisible();
    await p.emulateMedia({ media: 'screen' });
    await p.setViewportSize({ width: 1366, height: 800 });
    if (cards || !table) throw new Error(`on paper: cards ${cards}, table ${table}`);
  });

  // Owner, 2026-12-25: "there should be a delete button". Last, because it takes the bills away.
  const api = (path, body) =>
    p.evaluate(
      async ([u, b]) => {
        const r = await globalThis.fetch(
          u,
          b && { method: 'POST', headers: { 'content-type': 'application/json' }, body: b },
        );
        if (!r.ok) throw new Error(`${u}: ${await r.text()}`);
        return r.json();
      },
      [path, body && JSON.stringify(body)],
    );
  const rows = () => dialog().locator('.fd-del:not(.head)');
  const no = (row) => row.getByRole('checkbox').getAttribute('aria-label');
  // The list is read again after "deleted" shows: wait for that, not for a fixed time.
  const rowsBecome = async (n) => {
    for (let i = 0; i < 50 && (await rows().count()) !== n; i++) await p.waitForTimeout(200);
    return rows().count();
  };

  await check(
    'Show All Sale: the bin deletes one bill, and the page showing it clears',
    async () => {
      const returned = new Set((await api('/api/returns?kind=SRT')).map((r) => r.againstBillNo));
      const claimed = new Set((await api('/api/claims')).map((c) => c.saleBillNo));
      const bill = (await api('/api/sales')).find(
        (s) => s.status !== 'Cancelled' && !returned.has(s.billNo) && !claimed.has(s.billNo),
      ).billNo;
      await go('/app/sales-invoice');
      await p.getByRole('button', { name: 'Show All Sale' }).click();
      await dialog()
        .getByRole('button', { name: new RegExp(`^${bill} `) })
        .click();
      await p.getByText(`Editing ${bill}`).waitFor({ timeout: 10_000 });
      await p.getByRole('button', { name: 'Show All Sale' }).click();
      const bin = dialog().getByRole('button', { name: `Delete ${bill}` });
      await bin.waitFor({ timeout: 10_000 });
      const all = await rows().count();
      await bin.click();
      await shot('51-food-delete-one');
      await dialog().getByRole('button', { name: 'Delete', exact: true }).click();
      await dialog().getByText('1 bill deleted').waitFor({ timeout: 10_000 });
      if ((await rowsBecome(all - 1)) !== all - 1) throw new Error('the row is still there');
      if ((await api('/api/sales')).some((s) => s.billNo === bill)) throw new Error('still saved');
      await dialog().getByRole('button', { name: 'Close', exact: true }).click();
      await p.getByText(`Editing ${bill}`).waitFor({ state: 'detached', timeout: 10_000 });
    },
  );

  await check('a bill with a return stays, and the message says why', async () => {
    const [r] = await api('/api/returns?kind=PRT');
    await go('/app/purchase-invoice');
    await p.getByRole('button', { name: 'Show All Purchase' }).click();
    await dialog()
      .getByRole('button', { name: `Delete ${r.againstBillNo}` })
      .click();
    await dialog().getByRole('button', { name: 'Delete', exact: true }).click();
    const why = p.getByRole('alertdialog', { name: 'Not Deleted' });
    await why.waitFor({ timeout: 10_000 });
    if (!(await why.innerText()).includes(r.returnNo)) throw new Error(await why.innerText());
    await why.getByRole('button', { name: 'OK', exact: true }).click();
    await dialog().getByRole('button', { name: 'Close', exact: true }).click();
  });

  await check('ticked vouchers go together, in every list that has them', async () => {
    // The walk so far makes no sales return and no stock journal: one of each from a bill it
    // made, so their lists are tried too.
    const { bills, returnNo } = await api('/api/returns/setup?kind=SRT');
    let made = false;
    for (const { billNo } of bills) {
      const { bill } = await api(`/api/returns/bill?kind=SRT&no=${encodeURIComponent(billNo)}`);
      const l = bill.lines.find((x) => x.left >= 1 && !x.serialNo);
      if (!l) continue;
      const lines = [{ srcLineNo: l.lineNo, qty: 1 }];
      const returnDate = bill.billDate;
      await api('/api/returns', {
        kind: 'SRT',
        returnNo,
        returnDate,
        againstBillNo: billNo,
        lines,
      });
      const { itemCode, itemName } = l;
      const goods = { itemCode, itemName, unit: null, godown: null, qty: 1, rate: 1 };
      await api('/api/stock-journals', { date: returnDate, lines: [{ side: 'in', ...goods }] });
      made = true;
      break;
    }
    if (!made) throw new Error('no bill to return from');
    const left = [];
    for (const [path, open] of [
      ['receipt', 'View'],
      ['payment', 'View'],
      ['journal-voucher', 'View'],
      ['debit-note', 'View'],
      ['credit-note', 'View'],
      ['stock-journal', 'View'],
      ['sales-return', /^Show All/],
      ['purchase-return', /^Show All/],
    ]) {
      await go(`/app/${path}`);
      await p
        .getByRole('button', { name: open, exact: open === 'View' })
        .first()
        .click();
      await dialog().waitFor({ timeout: 5000 });
      const n = await rows().count();
      if (!n) {
        left.push(`${path}: nothing to delete`);
        continue;
      }
      if (path === 'receipt') await shot('52-food-delete-list');
      if (n === 1)
        await dialog()
          .getByLabel(await no(rows().first()))
          .check();
      else await dialog().getByLabel('Select all').check();
      await dialog()
        .getByRole('button', { name: `Delete ${n}`, exact: true })
        .click();
      await p
        .getByRole('alertdialog')
        .last()
        .getByRole('button', { name: n === 1 ? 'Delete' : `Delete ${n}`, exact: true })
        .click();
      await dialog()
        .getByText(/ deleted$/)
        .waitFor({ timeout: 10_000 });
      const now = await rowsBecome(0);
      if (now) left.push(`${path}: ${now} of ${n} left`);
    }
    if (left.length) throw new Error(left.join('; '));
  });
}
