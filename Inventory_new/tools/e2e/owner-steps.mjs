// Super Admin (2026-12-02, and the whole panel again 2026-12-27): a new account with its sign-in to
// send, a part payment and what stays due, a reminder, extra logins, login as customer, the
// customer's own My Account and the notice they see, payments (receipt, edit, delete, Excel),
// backup and delete of a company, deleting the account, and two-step login. Runs last: it changes
// how the owner signs in.
import { createHmac } from 'node:crypto';

/** The current 6-digit code for a base32 TOTP key (RFC 6238, SHA-1, 30 s). */
function totp(base32, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of base32.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** @param {{ p: import('playwright-core').Page, check: Function, go: Function, shot: Function, EMAIL: string, PASS: string }} t */
export async function ownerSteps({ p, check, go, shot, EMAIL, PASS }) {
  const dialog = () => p.locator('dialog[open]').last();
  const press = (name, where = p) => where.getByRole('button', { name, exact: true }).click();
  const tab = (name, where = p) => where.getByRole('tab', { name, exact: true }).click();
  const row = (name) => p.getByRole('listitem').filter({ hasText: name });
  const says = (text) => p.getByText(text).first().waitFor({ timeout: 10_000 });
  const customer = () => p.getByRole('dialog', { name: 'Customer Account', exact: true });
  /** The app's message box with this text, then OK: nothing behind it takes typing until then. */
  const told = async (text) => {
    const box = p.getByRole('dialog', { name: 'Message', exact: true });
    await box.getByText(text).waitFor({ timeout: 15_000 });
    await box.getByRole('button', { name: 'OK', exact: true }).click();
    await box.waitFor({ state: 'hidden', timeout: 5000 });
  };
  /** Runs what downloads a file, and gives its name back. */
  const file = async (act) => {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20_000 }), act()]);
    return d.suggestedFilename();
  };
  const site = new URL(p.url()).origin;
  let key = '';

  await check(
    'Settings: a support number, a notice and the receipt’s heading are kept',
    async () => {
      await go('/owner');
      await tab('Settings');
      await p.locator('#set-name').fill('Sample Support');
      await p.locator('#set-phone').fill('9000000001');
      await press('Save Contact');
      await told('Support contact saved');
      await p.locator('#set-notice').fill('Update tonight at 11. Please save your work.');
      await press('Show Notice');
      await told('Customers see the notice now');
      await p.locator('#set-business').fill('Sample Software House');
      await press('Save Business');
      await told('Business details saved');
      await go('/owner');
      await tab('Settings');
      if ((await p.locator('#set-business').inputValue()) !== 'Sample Software House')
        throw new Error('the business name was not kept');
      await shot('38-owner-settings');
    },
  );

  await check('a new account: its sign-in is ready to send, and it shows in Activity', async () => {
    await p.getByRole('button', { name: /New Account/ }).click();
    await dialog().getByLabel('Name', { exact: true }).fill('Gupta Tyres');
    await dialog().getByLabel('Phone', { exact: true }).fill('9000000002');
    await dialog().getByLabel('Email', { exact: true }).fill('gupta@example.com');
    await dialog().getByLabel('Password', { exact: true }).fill('gupta-pass-1');
    await dialog()
      .getByRole('button', { name: /Create/ })
      .click();
    await dialog().getByText('Account created for gupta@example.com').waitFor({ timeout: 10_000 });
    const text = dialog().locator('#share-text');
    await text.waitFor({ timeout: 10_000 });
    const said = await text.inputValue();
    for (const part of [site, 'gupta@example.com', 'gupta-pass-1', 'Sample Support'])
      if (!said.includes(part)) throw new Error(`the message has no "${part}"`);
    const to = await dialog()
      .getByRole('link', { name: /Open WhatsApp/ })
      .getAttribute('href');
    if (!to.startsWith('https://wa.me/919000000002?text=')) throw new Error(to.slice(0, 60));
    await shot('29-owner-login-details');
    await press('Close', dialog());
    await tab('Customers');
    await row('Gupta Tyres').waitFor({ timeout: 10_000 });
    await tab('Activity');
    await p.getByText('Account created').first().waitFor({ timeout: 5000 });
    await shot('30-owner-activity');
  });

  await check(
    'a renewal paid in part: the rest stays due, and the reminder asks for it',
    async () => {
      await tab('Customers');
      await row('Gupta Tyres').getByRole('button').click();
      const cust = customer();
      await tab('Plan & Renewal', cust);
      const price = Number(await cust.locator('#rn-price').inputValue());
      await cust.locator('#rn-amount').fill(String(price - 1500));
      await cust.locator('#rn-ref').fill('UPI-7788');
      await cust.getByText('₹1,500 stays due.').waitFor({ timeout: 5000 });
      await press('Renew', cust);
      await told(/^Renewed till/);
      await cust.getByText('UPI · UPI-7788').waitFor({ timeout: 10_000 });
      await cust.getByText('₹1,500 due').first().waitFor({ timeout: 5000 });
      await shot('33-owner-renewal');
      await press('Send Reminder', cust);
      const said = await dialog().locator('#share-text').inputValue();
      if (!said.includes('Balance from before: ₹1,500')) throw new Error(said);
      await press('Close', dialog());
    },
  );

  await check('limits, an extra login, and a login’s email changed', async () => {
    const cust = customer();
    await tab('Logins', cust);
    await cust.getByText(/logins of this customer are used/).waitFor({ timeout: 5000 });
    await tab('Plan & Renewal', cust);
    await cust.locator('#lim-logins').fill('2');
    await press('Save Limits', cust);
    await told('Limits saved');
    await tab('Logins', cust);
    await cust.locator('#nl-name').fill('Counter');
    await cust.locator('#nl-email').fill('counter@example.com');
    await cust.locator('#nl-pass').fill('counter-pass-1');
    await press('Add Login', cust);
    await dialog().getByText('Login added for counter@example.com').waitFor({ timeout: 10_000 });
    await dialog().locator('#share-text').waitFor({ timeout: 10_000 });
    await press('Close', dialog());
    await cust.getByText('counter@example.com', { exact: false }).first().waitFor();
    await cust.getByRole('button', { name: 'Change Email', exact: true }).last().click();
    await cust.getByLabel('New email for signing in').fill('till@example.com');
    await press('Save Email', cust);
    await told(/^They sign in with till@example.com now/);
    await cust.getByText(/^till@example\.com/).waitFor({ timeout: 10_000 });
    await shot('34-owner-logins');
  });

  await check('login as customer shows their screen, and Exit comes back', async () => {
    const cust = customer();
    await cust.getByRole('tab', { name: 'Account' }).click();
    await cust.getByRole('button', { name: 'Login as Customer', exact: true }).click();
    await dialog().getByRole('button', { name: 'Open', exact: true }).click();
    await p.getByText('Viewing as customer').waitFor({ timeout: 15_000 });
    // The customer's own company & year screen: they have no company yet.
    await p.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });
    await p.getByText(/Create one with New Company/).waitFor({ timeout: 15_000 });
    await shot('35-owner-viewing');
    // The strip must not cover a page's own buttons (it hid Delete and Update, 2026-12-24).
    await go('/company/new');
    await p.getByText('Viewing as customer').waitFor({ timeout: 15_000 });
    await p.getByPlaceholder('Enter company name').fill('Gupta Test Store');
    await p.getByRole('button', { name: /Save Company/ }).click({ timeout: 5000 });
    await p.waitForURL((u) => u.pathname !== '/company/new', { timeout: 15_000 });
    await p.getByRole('button', { name: 'Exit', exact: true }).click();
    await p.waitForURL('**/owner', { timeout: 15_000 });
  });

  await check(
    'the customer’s own side: help, the notice, My Account and a new password',
    async () => {
      const other = await p
        .context()
        .browser()
        .newContext({ viewport: { width: 390, height: 800 } });
      const q = await other.newPage();
      const signIn = async (email, pass) => {
        await q.locator('#acc-email').fill(email);
        await q.locator('#acc-pass').fill(pass);
        await press('Sign In', q);
      };
      try {
        await q.goto(site + '/signin');
        await q.getByText('Need help?').waitFor({ timeout: 10_000 });
        // A forgotten password is set by the owner, never from this page (owner, 2026-12-27).
        if (await q.getByText(/forgot/i).count()) throw new Error('Forgot password is back');
        const chat = await q.getByRole('link', { name: 'WhatsApp' }).first().getAttribute('href');
        if (!chat.startsWith('https://wa.me/919000000001')) throw new Error(chat.slice(0, 60));
        await signIn('till@example.com', 'counter-pass-1');
        const strip = q.getByText('Update tonight at 11. Please save your work.');
        await strip.waitFor({ timeout: 15_000 });
        await press('Close', q);
        await strip.waitFor({ state: 'detached', timeout: 5000 });
        await q.goto(site + '/account');
        await q.getByText('Valid till', { exact: false }).first().waitFor({ timeout: 10_000 });
        await q.locator('#my-now').fill('not-the-password');
        await q.locator('#my-next').fill('counter-pass-2');
        await q.locator('#my-again').fill('counter-pass-2');
        await press('Change Password', q);
        await q.locator('#my-now[aria-invalid="true"]').waitFor({ timeout: 10_000 });
        await q.locator('#my-now').fill('counter-pass-1');
        await press('Change Password', q);
        await q.getByText(/Password changed/).waitFor({ timeout: 10_000 });
        await q.screenshot({ path: `${process.env.E2E_SHOTS ?? 'shots'}/39-my-account.png` });
        await other.clearCookies();
        await q.goto(site + '/signin');
        await signIn('till@example.com', 'counter-pass-2');
        await q.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 });
      } finally {
        await other.close();
      }
    },
  );

  await check(
    'payments: a receipt that prints, an edit, Excel, and a delete that undoes',
    async () => {
      await tab('Plans');
      await row('Standard').waitFor({ timeout: 10_000 });
      await tab('Payments');
      await row('Gupta Tyres').waitFor({ timeout: 10_000 });
      await press('Receipt', row('Gupta Tyres'));
      await dialog().getByText('Sample Software House').first().waitFor({ timeout: 10_000 });
      await shot('36-owner-receipt');
      // The print window itself can't be read: what is on the paper is.
      await p.evaluate(() => {
        window.print = () => {
          window.printed = document.querySelector('.print-sheet')?.innerText ?? '';
        };
      });
      await press('Print', dialog());
      await p.waitForFunction(() => window.printed, null, { timeout: 5000 });
      const paper = await p.evaluate(() => window.printed);
      for (const part of ['Sample Software House', 'Gupta Tyres', 'R-0001', '₹1,500 due'])
        if (!paper.includes(part)) throw new Error(`the receipt has no "${part}"`);
      await p.evaluate(() => window.dispatchEvent(new window.Event('afterprint')));
      await press('Close', dialog());
      // The rest came too: the payment is put right and nothing stays due.
      await press('Edit', row('Gupta Tyres'));
      await dialog()
        .locator('#ep-amount')
        .fill(await dialog().locator('#ep-charged').inputValue());
      await press('Save Payment', dialog());
      await told('Payment saved');
      const sheet = await file(() => press('Excel'));
      if (!/^Payments_.*\.xlsx$/.test(sheet)) throw new Error(sheet);
      await told('Payments are in your Downloads');
      await tab('Customers');
      const list = await file(() => press('Excel'));
      if (!/^Customers_.*\.xlsx$/.test(list)) throw new Error(list);
      await told(/Downloads/);
      // A payment of its own, then deleted: only the renewal is left.
      await row('Gupta Tyres').getByRole('button').click();
      const cust = customer();
      await tab('Plan & Renewal', cust);
      await press('Payment only', cust);
      await cust.locator('#rn-amount').fill('250');
      await cust.locator('#rn-ref').fill('EXTRA-1');
      await cust.getByRole('button', { name: 'Record Payment', exact: true }).click();
      await told('Payment recorded');
      await cust.getByText('₹250 in advance').first().waitFor({ timeout: 10_000 });
      await cust
        .getByRole('button', { name: /^Delete the payment/ })
        .first()
        .click();
      await press('Delete Payment', dialog());
      await told('Payment deleted');
      await cust.getByText('UPI · EXTRA-1').waitFor({ state: 'detached', timeout: 10_000 });
      await cust.getByText('UPI · UPI-7788').waitFor();
      await press('Close', cust);
      await tab('Dashboard');
      await says('LATEST PAYMENTS');
    },
  );

  await check(
    'a customer’s companies: everything in one backup, and one deleted by name',
    async () => {
      await tab('Customers');
      await row('Gupta Tyres').getByRole('button').click();
      const cust = customer();
      await tab('Companies', cust);
      const zip = await file(() => press('Backup Everything', cust));
      if (!/^Gupta_Tyres_backup_.*\.zip$/.test(zip)) throw new Error(zip);
      await told('Full backup downloaded');
      await cust.getByText(/Last full backup from here/).waitFor({ timeout: 10_000 });
      await shot('40-owner-companies');
      await press('Delete', cust);
      const sure = dialog().getByRole('button', { name: 'Delete for Good', exact: true });
      await dialog().locator('#own-delete-company').fill('Gupta');
      if (!(await sure.isDisabled())) throw new Error('half the name was enough');
      await dialog().locator('#own-delete-company').fill('Gupta Test Store');
      await sure.click();
      await told('Gupta Test Store is deleted');
      await cust.getByText('No company made yet.').waitFor({ timeout: 15_000 });
      await tab('History', cust);
      await cust.getByText('Company deleted').waitFor({ timeout: 10_000 });
      await press('Close', cust);
    },
  );

  // Owner, 2026-12-25: "the super admin should have the power to delete accounts also".
  await check('a customer deleted for good: the name is typed, the payment stays', async () => {
    await p.getByRole('tab', { name: 'Customers' }).click();
    const row = p.getByRole('listitem').filter({ hasText: 'Gupta Tyres' });
    await row.getByRole('button').click();
    await dialog().getByRole('tab', { name: 'Account' }).click();
    await dialog().getByRole('button', { name: 'Delete Account', exact: true }).click();
    const sure = dialog().getByRole('button', { name: 'Delete for Good', exact: true });
    await dialog().locator('#own-delete-name').fill('Gupta');
    if (!(await sure.isDisabled())) throw new Error('half the name was enough');
    await dialog().locator('#own-delete-name').fill('Gupta Tyres');
    await shot('37-owner-delete');
    await sure.click();
    await row.waitFor({ state: 'detached', timeout: 15_000 });
    await p.getByRole('tab', { name: 'Payments' }).click();
    await p
      .getByRole('listitem')
      .filter({ hasText: 'Gupta Tyres · deleted' })
      .waitFor({ timeout: 10_000 });
    await p.getByRole('tab', { name: 'Dashboard' }).click();
  });

  await check('two-step login turns on with the password and a first code', async () => {
    await tab('Settings');
    await p.getByText('Two-Step Login: Off').waitFor({ timeout: 10_000 });
    await press('Turn On');
    await dialog().locator('#tf-pass').fill(PASS);
    await dialog().getByRole('button', { name: 'Continue', exact: true }).click();
    const code = dialog().locator('code');
    await code.waitFor({ timeout: 10_000 });
    key = (await code.innerText()).trim();
    await shot('31-two-step-setup');
    await dialog().locator('#tf-code').fill(totp(key));
    await dialog().getByRole('button', { name: 'Turn On', exact: true }).click();
    await p.getByText('Two-Step Login: On').waitFor({ timeout: 10_000 });
  });

  await check('signing in again asks for the code, and the code lets you in', async () => {
    await p.getByRole('button', { name: 'Logout', exact: true }).click();
    await dialog().getByRole('button', { name: 'Logout', exact: true }).click();
    await p.waitForURL('**/signin**', { timeout: 15_000 });
    await p.locator('#acc-email').fill(EMAIL);
    await p.locator('#acc-pass').fill(PASS);
    await press('Sign In');
    await p.locator('#acc-code').waitFor({ timeout: 10_000 });
    await shot('32-two-step-signin');
    await p.locator('#acc-code').fill('000000');
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.getByRole('alert').waitFor({ timeout: 5000 });
    // A fresh code, in case the wrong one used up this 30 s window's tries.
    await p.waitForTimeout(500);
    await p.locator('#acc-code').fill(totp(key));
    await p.getByRole('button', { name: 'Continue', exact: true }).click();
    await p.waitForURL((u) => !u.pathname.startsWith('/signin'), { timeout: 15_000 });
  });
}
