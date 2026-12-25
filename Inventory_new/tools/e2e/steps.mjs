// The walk-through itself, step by step. flow.mjs runs it, on the usual look or, with
// E2E_LOOK=food, on the Food & Dairy one (food-steps.mjs).

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, EMAIL: string, PASS: string }} t */
export async function signUp({ p, check, go, EMAIL, PASS }) {
  await check('owner signs up (Create Account only while the owner has no account)', async () => {
    await go('/signin');
    await p.getByText('Create Account', { exact: true }).first().click();
    await p.locator('#new-name').fill('E2E Owner');
    await p.locator('#new-email').fill(EMAIL);
    await p.locator('#new-pass').fill(PASS);
    await p.locator('#new-confirm').fill(PASS);
    await p
      .getByRole('button', { name: /Create Account/ })
      .last()
      .click();
    await p.getByText('New Company', { exact: true }).first().waitFor({ timeout: 15_000 });
  });

  await check('the sign-up tab is gone once the owner exists', async () => {
    const r = await p.request.get(`${new URL(p.url()).origin}/api/setup`);
    const body = await r.json();
    if (body.ownerSignUp !== false) throw new Error(`ownerSignUp is ${body.ownerSignUp}`);
  });
}

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, billSaved: Function, BOOK_PASS: string, shot: Function }} t */
export async function steps({ p, check, go, message, billSaved, BOOK_PASS, shot, FOOD }) {
  const label = (text) => p.getByLabel(text, { exact: true });

  await check('a new company gets the current year at once', async () => {
    await p.getByText('New Company', { exact: true }).first().click();
    await p.waitForLoadState('networkidle');
    await p.getByPlaceholder('Enter company name').fill('E2E Traders');
    await p.getByLabel('State').first().selectOption('Maharashtra');
    await p.getByRole('button', { name: /Save Company/ }).click();
    await p.getByText('E2E Traders').first().waitFor({ timeout: 15_000 });
    await p.getByText('E2E Traders').first().click();
    await p.locator('[aria-label="Financial year"] button').first().waitFor({ timeout: 10_000 });
    const years = await p.locator('[aria-label="Financial year"] button').allInnerTexts();
    if (!years.some((y) => /\d{4}-\d{4}/.test(y))) throw new Error(`no year: ${years}`);
  });

  // Owner, 2026-12-25: "the second login page still needs improvement."
  await check('the second sign-in page is the company’s own shop, at every size', async () => {
    const size = p.viewportSize();
    const button = p.getByRole('button', { name: 'Sign In', exact: true });
    const change = p.getByRole('button', { name: 'Choose another company or year' });
    for (const [w, h] of [
      [1536, 730],
      [1366, 625],
      [820, 1180],
      [390, 844],
      [320, 640],
    ]) {
      await p.setViewportSize({ width: w, height: h });
      await p.locator('.fd-sign', { hasText: 'E2E Traders' }).waitFor({ timeout: 5000 });
      await button.scrollIntoViewIfNeeded();
      await shot(`02-${FOOD ? 'food' : 'tyre'}-shop-${w}`);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (wide > 0) throw new Error(`${wide}px too wide at ${w}`);
      const box = await button.boundingBox();
      if (!box || box.y < 0 || box.y + box.height > h)
        throw new Error(`Sign In is at ${JSON.stringify(box)} at ${w} x ${h}`);
      if ((await change.isVisible()) !== w < 1024) throw new Error(`Change at ${w}`);
    }
    await p.setViewportSize(size);
  });

  await check('book login: admin/admin, then the forced password change', async () => {
    await p
      .locator('[aria-label="Financial year"] button', { hasText: /\d{4}-\d{4}/ })
      .first()
      .click();
    await label('User Name').fill('admin');
    await label('Password').fill('admin');
    await label('Password').press('Enter');
    await label('New password').waitFor({ timeout: 10_000 });
    await label('New password').fill(BOOK_PASS);
    await label('Confirm password').fill(BOOK_PASS);
    await label('Confirm password').press('Enter');
    await p.waitForURL('**/app**', { timeout: 15_000 });
  });

  await check('ledgers: a supplier, a customer and the cash account', async () => {
    const ledger = async (name, under) => {
      await go('/app/ledger-creation');
      await p.locator('#ledger-name').fill(name);
      for (const [id, v] of [
        ['ledger-city', 'Pune'],
        ['ledger-state', 'Maharashtra'],
        ['ledger-under', under],
      ]) {
        const box = p.locator(`#${id}`);
        await box.click();
        await box.fill(v);
        await p.waitForTimeout(300);
        await box.press('Enter');
      }
      await p.locator('#ledger-pincode').fill('411001');
      await p.getByRole('button', { name: /Save Ledger/ }).click();
      const m = await message();
      if (!/saved/i.test(m)) throw new Error(m);
    };
    await ledger('Bharat Suppliers', 'Sundry Creditors');
    await ledger('Acme Traders', 'Sundry Debtors');
  });

  await check('stock item with its unit from Unit Master', async () => {
    await go('/app/stock-item');
    await p.locator('#si-code').fill('RICE');
    await p.locator('#si-name').fill('Basmati Rice');
    for (const [id, v] of [
      ['si-unit', 'Kgs'],
      ['si-tax', 'Taxable'],
    ]) {
      const box = p.locator(`#${id}`);
      await box.click();
      await box.fill(v);
      await p.waitForTimeout(300);
      await box.press('Enter');
    }
    const gst = p.locator('#si-gst');
    await gst.click();
    await gst.fill('18%');
    await p.waitForTimeout(300);
    await gst.press('Enter');
    await p.getByRole('button', { name: /Save Item/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
  });

  await check('sale type (a new book has none, and a sale needs one)', async () => {
    await go('/app/sale-type');
    await p.locator('#st-name').fill('Tax Invoice');
    await p.locator('#st-prefix').fill('TI');
    await p.locator('#st-saleby').fill('Invoice');
    await p.getByRole('button', { name: /^Save/ }).first().click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
  });

  await check('purchase invoice: 20 kg on credit', async () => {
    await go('/app/purchase-invoice');
    const pick = async (sel, text) => {
      const box = p.locator(sel);
      await box.click();
      await box.fill(text);
      await p.waitForTimeout(400);
      await box.press('Enter');
    };
    await supplierBill({ p, FOOD }, 'INV-77');
    await pick('#pi-supplier', 'Bharat');
    await pick('#pi-item', 'Basmati');
    await p.locator('#pi-qty').fill('20');
    await p.locator('#pi-rate').fill('80');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('07-purchase');
  });

  await check('sales invoice: credit sale with 10% off before tax', async () => {
    await go('/app/sales-invoice');
    await p.getByRole('radio', { name: 'Credit' }).click();
    const pick = async (sel, text) => {
      const box = p.locator(sel);
      await box.click();
      await box.fill(text);
      await p.waitForTimeout(400);
      await box.press('Enter');
    };
    await pick('#si-customer', 'Acme');
    await pick('#si-item', 'Basmati');
    await p.locator('#si-qty').fill('5');
    await p.locator('#si-rate').fill('120');
    await p.getByRole('button', { name: /^Add$/ }).click();
    await p.locator('#si-billDiscPct').fill('10');
    await p.locator('#si-billDiscPct').press('Tab');
    await p.waitForTimeout(400);
    // 600 less 60 = 540 taxed, + 48.60 + 48.60 = 637.20 → 637.
    const grand = await p.getByText('Grand Total Rs.').locator('xpath=..').innerText();
    if (!/637\.00/.test(grand)) throw new Error(`grand total: ${grand}`);
    await p.getByRole('button', { name: /^Save$/ }).click();
    await billSaved('08-sale');
  });

  await check('a page keeps nothing typed once it is left, or opened again', async () => {
    const find = async (page) => {
      await p.keyboard.press('Control+k');
      await p.getByPlaceholder('Quick find...').fill(page);
      await p.locator('dialog[open]').getByRole('button').filter({ hasText: page }).first().click();
      await p.locator('dialog[open]').waitFor({ state: 'detached', timeout: 5000 });
    };
    await go('/app/payment');
    const note = p.locator('#cb-narration');
    for (const next of [['Day Book', 'Payment'], ['Payment']]) {
      await note.fill('Left behind');
      for (const page of next) await find(page);
      await p.waitForURL('**/app/payment', { timeout: 5000 });
      await p.waitForFunction(() => document.querySelector('#cb-narration')?.value === '', null, {
        timeout: 5000,
      });
    }
    // One name everywhere: the logo and the browser tab.
    await p.getByRole('img', { name: 'Q Inventory' }).first().waitFor({ timeout: 5000 });
    const tab = await p.title();
    if (tab !== 'Q Inventory') throw new Error(`the tab says "${tab}"`);
  });

  await check('reports: Trial Balance agrees and Outstanding shows the sale', async () => {
    const api = async (path) => {
      // The server closes an idle connection after 5 seconds: ask again on a new one.
      const url = `${new URL(p.url()).origin}${path}`;
      return (await p.request.get(url, { maxRetries: 2 })).json();
    };
    const me = await api('/api/book/me');
    const tb = await api(`/api/reports/trial-balance?to=${me.fyTo}`);
    if (tb.difference !== 0 || tb.debit !== tb.credit)
      throw new Error(
        `trial balance off: ${JSON.stringify({ d: tb.debit, c: tb.credit, diff: tb.difference })}`,
      );
    const out = await api(`/api/reports/outstanding?to=${me.fyTo}`);
    const rows = Array.isArray(out) ? out : (out.rows ?? out.bills ?? []);
    const sale = rows.find((r) => r.accName === 'Acme Traders');
    if (!sale || sale.pending !== 637) throw new Error(`outstanding: ${JSON.stringify(rows)}`);
    await go('/app/trial-balance');
    await shot('09-trial-balance');
  });
}

/** The supplier's own bill on a purchase: on the page itself, or inside Other Details on the Food &
 *  Dairy look, where Location may stay empty. */
export async function supplierBill({ p, FOOD }, no) {
  if (FOOD) await p.getByRole('button', { name: /^Other Details/ }).click();
  await p.locator('#pi-supplyWith').fill('Invoice');
  await p.locator('#pi-suppInvNo').fill(no);
  // A fresh book has no godowns, so Location is typed.
  if (!FOOD) return p.locator('#pi-location').fill('Main');
  await p.locator('dialog[open]').getByRole('button', { name: 'Done', exact: true }).click();
}
