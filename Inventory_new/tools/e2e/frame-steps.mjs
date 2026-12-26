// The frame every industry shares (2026-12-26): the dashboard, the menu and its cards, Quick find, and
// the phone's bars and report cards. Runs after tyre-steps.mjs, in the same signed-in book, on
// whichever look the walk is of.

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, shot: Function, FOOD: boolean }} t */
export async function frameSteps({ p, check, go, shot, FOOD }) {
  const look = FOOD ? 'food' : 'tyre';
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
      await shot(`40-${look}-dashboard-${w}`);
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
      if (name === 'Reports') await shot(`41-${look}-menu`);
      for (const a of await panel.getByRole('link').all()) {
        const text = (await a.locator('b').innerText()).trim();
        if (!(await a.locator('.hp').innerText()).trim()) throw new Error(`${text}: no help line`);
        links.push([text, await a.getAttribute('href')]);
      }
      await p.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached', timeout: 5000 });
    }
    if (links.length !== 46) throw new Error(`${links.length} pages: ${links.map((l) => l[0])}`);
    const bad = [];
    for (const [text, href] of links) {
      await p.evaluate((to) => window.history.pushState({}, '', to), href);
      await p.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
      const h1 = p.locator('main h1').first();
      await h1.waitFor({ timeout: 10_000 }).catch(() => bad.push(`${text}: no heading`));
      if (new URL(p.url()).pathname !== href) bad.push(`${text}: ${p.url()}`);
    }
    if (bad.length) throw new Error(bad.join('; '));
    // Food & Dairy calls the claim page by a name of its own.
    const tyre = links.filter(([text, href]) => /tyre/i.test(text + href));
    if (tyre.length !== (FOOD ? 0 : 1)) throw new Error(`tyre pages in the menu: ${tyre}`);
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
      await shot(`41b-${look}-menu-hidden`);
      await opener.click();
      await menu.getByRole('button', { name: /^Transactions / }).click();
      await menu.getByRole('link', { name: /Sales Invoice/ }).click();
      await p.waitForURL('**/app/sales-invoice', { timeout: 10_000 });
      await p.waitForTimeout(500);
      await shot(`41c-${look}-menu-back`);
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
      await shot(`41d-${look}-section-switch`);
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
        await shot(`45-${look}-phone-${name}`);
        const w = await p.evaluate(() => document.documentElement.scrollWidth);
        if (w > 390) wide.push(`${name} ${w}px`);
      }
      if (wide.length) throw new Error(`wider than the phone: ${wide.join(', ')}`);
      await go('/app');
      await p.getByRole('button', { name: 'Menu', exact: true }).click();
      await menu.getByRole('button', { name: 'Logout' }).waitFor({ timeout: 5000 });
      await shot(`46-${look}-phone-menu`);
      await menu.getByRole('button', { name: /^Transactions / }).click();
      await shot(`47-${look}-phone-section`);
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
      if (width === 464) await shot(`48-${look}-phone-dashboard`);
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
    await shot(`48-${look}-phone-new`);
    await p
      .locator('dialog[open]')
      .getByRole('link', { name: /^New Sale/ })
      .click();
    await p.waitForURL('**/app/sales-invoice', { timeout: 10_000 });
  });

  // The usual bills and vouchers; Food & Dairy's own bill has its total in the bar too (food-steps.mjs).
  if (!FOOD)
    await check('phone: Save is in view on every bill and voucher', async () => {
      const hidden = [];
      for (const page of [
        'sales-invoice',
        'purchase-invoice',
        'receipt',
        'journal-voucher',
        'credit-note',
      ]) {
        await go(`/app/${page}`);
        const box = await p
          .locator('main .page-acts')
          .getByRole('button', { name: /^Save/ })
          .boundingBox();
        if (!box || box.y < 0 || box.y + box.height > 844)
          hidden.push(`${page} ${JSON.stringify(box)}`);
      }
      await shot(`49-${look}-phone-voucher`);
      if (hidden.length) throw new Error(hidden.join(', '));
    });

  await check('phone: a report is cards on the screen, and still a table on paper', async () => {
    await go('/app/sales-register');
    await p.locator('.rp-card').first().waitFor({ timeout: 10_000 });
    await p.locator('.rp-card').getByRole('button', { name: 'All details' }).first().click();
    await p.locator('.rp-card').getByRole('button', { name: 'Less' }).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'All totals' }).click();
    await shot(`50-${look}-phone-cards`);
    await p.emulateMedia({ media: 'print' });
    const cards = await p.locator('.rp-cards').isVisible();
    const table = await p.locator('.rp-cards').locator('xpath=following-sibling::*[1]').isVisible();
    await p.emulateMedia({ media: 'screen' });
    await p.setViewportSize({ width: 1366, height: 800 });
    if (cards || !table) throw new Error(`on paper: cards ${cards}, table ${table}`);
  });
}
