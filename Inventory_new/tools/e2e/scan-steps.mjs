// Barcode walk-through (2026-12-26): the barcode on a stock item, then a sale and a purchase made
// with a scanner. Makes its own items, so it can run anywhere after steps.mjs, in both looks.

import { supplierBill } from './steps.mjs';

/** What a USB scanner does: the code as keys a few milliseconds apart, then Enter.
 *  @param {import('playwright-core').Page} p */
export async function scanner(p) {
  const cdp = await p.context().newCDPSession(p);
  return async (code) => {
    let at = Date.now() / 1000;
    const send = (type, k, text) =>
      cdp.send('Input.dispatchKeyEvent', {
        type,
        key: k,
        text,
        unmodifiedText: text,
        windowsVirtualKeyCode: k === 'Enter' ? 13 : k.charCodeAt(0),
        timestamp: (at += 0.003),
      });
    await Promise.all(
      [...code, 'Enter'].flatMap((k) => [
        send('keyDown', k, k === 'Enter' ? '\r' : k),
        send('keyUp', k, ''),
      ]),
    );
    await p.waitForTimeout(700);
  };
}

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, message: Function, shot: Function, FOOD: boolean }} t */
export async function scanSteps({ p, check, go, message, shot, FOOD }) {
  const scan = await scanner(p);
  const dialog = () => p.locator('dialog[open]').last();
  const pick = async (sel, text) => {
    const box = p.locator(sel);
    await box.click();
    await box.fill(text);
    await p.waitForTimeout(400);
    await box.press('Enter');
  };
  /** The line last scanned, as the page says it above the items: "Tea 250 g × 2". */
  const last = async (item, qty) => {
    const said = p.locator('button.scan-last', { hasText: item });
    await said.getByText(`× ${qty}`, { exact: true }).waitFor({ timeout: 5000 });
  };
  /** The scanner alone adds items: the page has no Scan button (owner, 2026-12-27). */
  const noScanButton = async () => {
    await p.locator('#si-item, #pi-item').first().waitFor({ timeout: 5000 });
    if (await p.getByRole('button', { name: 'Scan', exact: true }).count())
      throw new Error('there is a Scan button');
  };
  const newItem = async (code, name, more) => {
    await go('/app/stock-item');
    await p.locator('#si-code').fill(code);
    await p.locator('#si-name').fill(name);
    await pick('#si-unit', 'Nos');
    await pick('#si-tax', 'Taxable');
    await pick('#si-gst', '18%');
    await p.locator('#si-opqty').fill('20');
    await p.locator('#si-oprate').fill('40');
    await p.locator('#si-sale').fill('50');
    await more?.();
    await p.getByRole('button', { name: /Save Item/ }).click();
    const m = await message();
    if (!/saved/i.test(m)) throw new Error(m);
  };

  await check('stock item: a scan fills Barcode, and no two items share one', async () => {
    await newItem('SCAN1', 'Tea 250 g', async () => {
      // The cursor is in another box: the barcode still goes to Barcode, and only there.
      await p.locator('#si-name').click();
      await scan('8901234567890');
      const got = await p.locator('#si-barcode').inputValue();
      const name = await p.locator('#si-name').inputValue();
      if (got !== '8901234567890' || name !== 'Tea 250 g') throw new Error(`${got} | ${name}`);
      await shot('60-item-barcode');
    });
    await newItem('SCAN2', 'Coffee 100 g');
    await go('/app/stock-item');
    await p.locator('#si-code').fill('SCAN3');
    await scan('8901234567890');
    await p.getByText('This barcode is already on "Tea 250 g".').first().waitFor({ timeout: 5000 });
  });

  await check(
    'stock item: GST Rate is there from the start, and the MRP gives the Sale Rate',
    async () => {
      await go('/app/stock-item');
      await pick('#si-gst', '18%');
      const type = await p.locator('#si-tax').inputValue();
      if (type !== 'Taxable') throw new Error(`Tax Type is "${type}"`);
      await p.locator('#si-mrp').fill('118');
      const rate = await p.locator('#si-sale').inputValue();
      if (Number(rate) !== 100) throw new Error(`Sale Rate is "${rate}"`);
      await shot('60b-item-gst');
      // Goods without GST have no rate to give.
      await pick('#si-tax', 'Exempt');
      if (await p.locator('#si-gst').count()) throw new Error('GST Rate on an exempt item');
    },
  );

  await check('stock item list: found by code or name, and Enter opens it', async () => {
    await go('/app/stock-item');
    await p.getByRole('button', { name: 'View', exact: true }).click();
    const box = dialog().getByPlaceholder('Search by code or name');
    await box.fill('scan');
    await dialog().getByText('2 of ').waitFor({ timeout: 5000 });
    await box.fill('100 coffee');
    await dialog().getByText('1 of ').waitFor({ timeout: 5000 });
    await shot('60a-item-search');
    await box.press('Enter');
    const code = await p.locator('#si-code').inputValue();
    if (code !== 'SCAN2') throw new Error(`opened "${code}"`);
    // Opened again, the whole list is back.
    await p.getByRole('button', { name: 'View', exact: true }).click();
    await dialog()
      .getByText(/^\d+ records$/)
      .waitFor({ timeout: 5000 });
    await p.keyboard.press('Escape');
  });

  await check('sale: each scan adds one, and a new barcode is asked about once', async () => {
    await go('/app/sales-invoice');
    await noScanButton();
    await scan('8901234567890');
    await last('Tea 250 g', 1);
    await scan('8901234567890');
    await last('Tea 250 g', 2);
    await scan('8900000000011');
    await p.getByRole('dialog', { name: 'New Barcode' }).waitFor({ timeout: 5000 });
    // Scanned again while it asks: the list of items stays.
    await scan('8900000000011');
    const typed = await dialog().getByPlaceholder('Find the item').inputValue();
    if (typed) throw new Error(`"${typed}" went into Find the item`);
    await dialog().getByPlaceholder('Find the item').fill('coffee');
    await p.keyboard.press('Enter');
    await shot('61-new-barcode');
    await dialog().getByRole('button', { name: 'Save and Add' }).click();
    await last('Coffee 100 g', 1);
    await scan('8900000000011');
    await last('Coffee 100 g', 2);
    // Without a scanner: the number typed in the item box.
    await pick('#si-item', '8901234567890');
    await last('Tea 250 g', 3);
    await shot('62-sale-scanned');
  });

  await check('sale: the first scan after Save starts the next bill', async () => {
    await p.getByRole('radio', { name: 'Credit' }).click();
    await pick('#si-customer', 'Acme');
    await p.getByRole('button', { name: /^Save$/ }).click();
    if (FOOD) await p.getByRole('dialog', { name: 'Bill saved' }).waitFor({ timeout: 10_000 });
    else await p.locator('dialog[open]').filter({ hasText: 'saved' }).waitFor({ timeout: 10_000 });
    await scan('8900000000011');
    await last('Coffee 100 g', 1);
    if (await p.locator('dialog[open]').count()) throw new Error(await dialog().innerText());
    if (await p.locator('#si-customer').inputValue()) throw new Error('the customer stayed');
  });

  await check('purchase: scanning adds the item at its last rate', async () => {
    await go('/app/purchase-invoice');
    await noScanButton();
    await supplierBill({ p, FOOD }, 'INV-SCAN');
    await pick('#pi-supplier', 'Bharat');
    await scan('8901234567890');
    // Never bought before: the page waits for the rate of the first one.
    const rate = p.locator('#pi-rate');
    if (!(Number(await rate.inputValue()) > 0)) {
      const at = await p.evaluate(() => document.activeElement?.id);
      if (at !== 'pi-rate') throw new Error(`the cursor is on "${at}"`);
      await rate.fill('42');
      await p.getByRole('button', { name: /^Add$/ }).click();
      await p.waitForTimeout(400);
    }
    await scan('8901234567890');
    await last('Tea 250 g', 2);
    await shot('63-purchase-scanned');
  });
}
