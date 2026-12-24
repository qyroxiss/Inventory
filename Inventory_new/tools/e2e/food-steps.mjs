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
    await shot('00-owner-industry');
    await d.getByRole('button', { name: /Create/ }).click();
    await p.getByRole('tab', { name: 'Customers' }).click();
    await p.getByRole('listitem').filter({ hasText: CUSTOMER.name }).waitFor({ timeout: 10_000 });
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

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, shot: Function }} t */
export async function foodSteps({ p, check, go, shot }) {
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
    if (links.length !== 44) throw new Error(`${links.length} pages: ${links.map((l) => l[0])}`);
    const bad = [];
    for (const [text, href] of links) {
      await p.evaluate((to) => window.history.pushState({}, '', to), href);
      await p.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
      const h1 = p.locator('main h1').first();
      await h1.waitFor({ timeout: 10_000 }).catch(() => bad.push(`${text}: no heading`));
      if (new URL(p.url()).pathname !== href) bad.push(`${text}: ${p.url()}`);
    }
    if (bad.length) throw new Error(bad.join('; '));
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
    await p.locator('#si-rate').fill('100');
    await p.getByRole('button', { name: /^Add$/ }).click();
    const row = p.getByRole('row').filter({ hasText: 'Basmati Rice' });
    await row.waitFor({ timeout: 5000 });
    await shot('42-food-sale');
    await row.click();
    await p.getByText('Editing line 1').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: /^Update$/ }).click();
    await p.getByRole('button', { name: 'Remove line 1' }).click();
    await p.getByText('No items yet.').waitFor({ timeout: 5000 });
  });

  await check('a saved bill opens again, and Update says so', async () => {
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
}
