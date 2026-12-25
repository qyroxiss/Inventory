// Super Admin (2026-12-02): the Owner Panel's Dashboard, a customer's renewal, limits and extra
// login, login as customer, Plans and Payments, Activity, and two-step login. Runs last: it
// turns two-step login on for the owner and signs in again with a code.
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
  let key = '';

  await check('Owner Panel: a new customer account shows in Activity', async () => {
    await go('/owner');
    await p.getByRole('button', { name: /New Account/ }).click();
    await dialog().getByLabel('Name', { exact: true }).fill('Gupta Tyres');
    await dialog().getByLabel('Email', { exact: true }).fill('gupta@example.com');
    await dialog().getByLabel('Password', { exact: true }).fill('gupta-pass-1');
    await dialog()
      .getByRole('button', { name: /Create/ })
      .click();
    await shot('29-owner-dashboard');
    await p.getByRole('tab', { name: 'Customers' }).click();
    await p.getByRole('listitem').filter({ hasText: 'Gupta Tyres' }).waitFor({ timeout: 10_000 });
    await p.getByRole('button', { name: 'Activity', exact: true }).click();
    await dialog().getByText('Account created').waitFor({ timeout: 5000 });
    await shot('30-owner-activity');
    await dialog().getByRole('button', { name: 'Close', exact: true }).click();
  });

  await check(
    'a customer: renewal with a payment, a higher login limit and an extra login',
    async () => {
      await p.getByRole('listitem').filter({ hasText: 'Gupta Tyres' }).getByRole('button').click();
      const cust = dialog();
      await cust.getByRole('tab', { name: 'Plan & Renewal' }).click();
      await cust.locator('#rn-ref').fill('UPI-7788');
      await cust.getByRole('button', { name: 'Renew', exact: true }).click();
      await cust.getByText('UPI · UPI-7788').waitFor({ timeout: 10_000 });
      await shot('33-owner-renewal');
      await cust.getByRole('tab', { name: 'Logins' }).click();
      await cust.getByText(/logins of this customer are used/).waitFor({ timeout: 5000 });
      await cust.getByRole('tab', { name: 'Plan & Renewal' }).click();
      await cust.locator('#lim-logins').fill('2');
      await cust.getByRole('button', { name: 'Save Limits', exact: true }).click();
      await p.getByText('Limits saved').waitFor({ timeout: 10_000 });
      await cust.getByRole('tab', { name: 'Logins' }).click();
      await cust.locator('#nl-name').fill('Counter');
      await cust.locator('#nl-email').fill('counter@example.com');
      await cust.locator('#nl-pass').fill('counter-pass-1');
      await cust.getByRole('button', { name: 'Add Login', exact: true }).click();
      await cust
        .getByText('counter@example.com', { exact: false })
        .first()
        .waitFor({ timeout: 10_000 });
      await shot('34-owner-logins');
    },
  );

  await check('login as customer shows their screen, and Exit comes back', async () => {
    const cust = dialog();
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
    await p.getByRole('button', { name: /Save Company/ }).click({ trial: true, timeout: 5000 });
    await p.getByRole('button', { name: 'Exit', exact: true }).click();
    await p.waitForURL('**/owner', { timeout: 15_000 });
  });

  await check('Plans and Payments tabs', async () => {
    await p.getByRole('tab', { name: 'Plans' }).click();
    await p.getByRole('listitem').filter({ hasText: 'Standard' }).waitFor({ timeout: 10_000 });
    await p.getByRole('tab', { name: 'Payments' }).click();
    await p.getByRole('listitem').filter({ hasText: 'Gupta Tyres' }).waitFor({ timeout: 10_000 });
    await shot('36-owner-payments');
    await p.getByRole('tab', { name: 'Dashboard' }).click();
    await p.getByText('LATEST PAYMENTS').waitFor({ timeout: 10_000 });
  });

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
    await p.getByRole('button', { name: /Two-Step Login: Off/ }).click();
    await dialog().locator('#tf-pass').fill(PASS);
    await dialog().getByRole('button', { name: 'Continue', exact: true }).click();
    const code = dialog().locator('code');
    await code.waitFor({ timeout: 10_000 });
    key = (await code.innerText()).trim();
    await shot('31-two-step-setup');
    await dialog().locator('#tf-code').fill(totp(key));
    await dialog().getByRole('button', { name: 'Turn On', exact: true }).click();
    await p.getByRole('button', { name: /Two-Step Login: On/ }).waitFor({ timeout: 10_000 });
  });

  await check('signing in again asks for the code, and the code lets you in', async () => {
    await p.getByRole('button', { name: 'Logout', exact: true }).click();
    await dialog().getByRole('button', { name: 'Logout', exact: true }).click();
    await p.waitForURL('**/signin**', { timeout: 15_000 });
    await p.locator('#acc-email').fill(EMAIL);
    await p.locator('#acc-pass').fill(PASS);
    await p.getByRole('button', { name: 'Sign In', exact: true }).click();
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
