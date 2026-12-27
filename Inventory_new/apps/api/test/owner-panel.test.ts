// The Owner Panel's second round (owner, 2026-12-27): last sign-in that survives a logout, the
// support number and notice, balances, changing a payment, a login's email, deleting a company, a
// whole customer's backup, usage, My Account, no public password reset, and the version.
import { addDaysIso, indiaToday } from '@qi/core';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createAccountAuth } from '@qi/auth';
import { customerFolders, eq, openDatabase, schema, type CustomerFolders, type Db } from '@qi/db';
import { createApp } from '../src/app.ts';

const BASE = 'http://localhost:3000';
const secret = 'test-secret-test-secret-test-secret';
const ownerEmails = ['boss@example.com'];
let db: Db;
let folders: CustomerFolders;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;

function client() {
  const jar = new Map<string, string>();
  return async (method: string, path: string, body?: unknown) => {
    const res = await app.request(`${BASE}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        origin: BASE,
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const [k, v] = [pair!.slice(0, i), pair!.slice(i + 1)];
      if (v && !/max-age=0/i.test(c)) jar.set(k, v);
      else jar.delete(k);
    }
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
}
const signIn = async (email: string, password: string) => {
  const c = client();
  const r = await c('POST', '/api/auth/sign-in/email', { email, password });
  return Object.assign(c, { signInStatus: r.status, signInBody: r.body });
};

beforeAll(async () => {
  const main = await openDatabase();
  db = main.db;
  folders = customerFolders(db);
  close = async () => {
    await folders.close();
    await main.close();
  };
  app = createApp({
    db,
    folders,
    secret,
    ownerEmails,
    version: { version: 'abc1234', startedAt: '2026-12-27T10:00:00.000Z' },
    accountAuth: createAccountAuth(db, { secret, baseURL: BASE, ownerEmails, rateLimit: false }),
  });
});
afterAll(() => close());

const today = indiaToday();
const owner = client();
let id = '';
let planId = 0;
const row = async (who = id) =>
  (await owner('GET', '/api/owner/accounts')).body.accounts.find(
    (a: { id: string }) => a.id === who,
  );
const details = async (who = id) => (await owner('GET', `/api/owner/accounts/${who}`)).body;
const pay = (over: object) =>
  owner('POST', `/api/owner/accounts/${id}/renew`, {
    planId,
    months: 0,
    amount: 0,
    mode: 'UPI',
    paidOn: today,
    reference: '',
    note: '',
    ...over,
  });

describe('Owner Panel, 27 Dec 2026', () => {
  test('a new trial account has never signed in', async () => {
    await owner('POST', '/api/auth/sign-up/email', {
      name: 'Boss',
      email: 'boss@example.com',
      password: 'boss-pass-1',
    });
    planId = (await owner('GET', '/api/owner/plans')).body.plans[2].id;
    const r = await owner('POST', '/api/owner/accounts', {
      name: 'Sample Kirana',
      email: 'kirana@example.com',
      password: 'kirana-pass-1',
      phone: '9000000000',
      planId,
      validTill: addDaysIso(today, 15),
      trial: true,
    });
    expect(r.status).toBe(201);
    id = r.body.id;
    expect(await row()).toMatchObject({ lastSignIn: null, trial: true, balance: 0 });
    expect((await owner('GET', '/api/owner/dashboard')).body.trials).toBe(1);
    // It can be ended, and given to a customer already made.
    const mark = (trial: boolean) => owner('POST', `/api/owner/accounts/${id}/trial`, { trial });
    expect((await mark(false)).status).toBe(200);
    expect((await row()).trial).toBe(false);
    expect((await mark(true)).status).toBe(200);
    expect((await row()).trial).toBe(true);
  });

  test('Last Sign-in stays after the customer logs out', async () => {
    const cust = await signIn('kirana@example.com', 'kirana-pass-1');
    const at = (await row()).lastSignIn;
    expect(Date.now() - Date.parse(at)).toBeLessThan(60_000);
    expect((await cust('POST', '/api/auth/sign-out', {})).status).toBe(200);
    expect((await row()).lastSignIn).toBe(at);
    expect((await details()).logins[0].lastSignIn).toBe(at);
  });

  test('the support number: a mobile only; customers see it before and after signing in', async () => {
    const empty = {
      supportName: '',
      supportPhone: '',
      businessName: '',
      businessAddress: '',
      businessGstin: '',
      upiId: '',
      notice: '',
      noticeTill: null,
    };
    expect((await owner('GET', '/api/owner/settings')).body.settings).toEqual(empty);
    expect((await client()('GET', '/api/setup')).body.support).toBeNull();
    const bad = await owner('PUT', '/api/owner/settings', { ...empty, supportPhone: '12345' });
    expect(bad.status).toBe(422);
    expect(bad.body.fieldErrors.supportPhone).toBeTruthy();

    const good = { ...empty, supportName: ' Sample Support ', supportPhone: '9000000001' };
    expect((await owner('PUT', '/api/owner/settings', good)).status).toBe(200);
    const support = { name: 'Sample Support', phone: '9000000001' };
    expect((await client()('GET', '/api/setup')).body.support).toEqual(support);
    const cust = await signIn('kirana@example.com', 'kirana-pass-1');
    expect((await cust('GET', '/api/account')).body).toMatchObject({ support, notice: null });
    expect((await cust('GET', '/api/owner/settings')).status).toBe(403);
    expect((await cust('PUT', '/api/owner/settings', good)).status).toBe(403);
  });

  test('a notice shows to every customer till its last day', async () => {
    const { settings } = (await owner('GET', '/api/owner/settings')).body;
    const cust = await signIn('kirana@example.com', 'kirana-pass-1');
    const seen = async (noticeTill: string | null) => {
      const notice = 'Update tonight at 11';
      await owner('PUT', '/api/owner/settings', { ...settings, notice, noticeTill });
      return (await cust('GET', '/api/account')).body.notice;
    };
    expect(await seen(null)).toBe('Update tonight at 11');
    expect(await seen(today)).toBe('Update tonight at 11');
    expect(await seen(addDaysIso(today, -1))).toBeNull();
    await owner('PUT', '/api/owner/settings', settings);
    expect((await cust('GET', '/api/account')).body.notice).toBeNull();
  });

  test('paid in part: the rest is due until it is paid; a renewal ends the trial', async () => {
    const till = (await row()).validTill;
    expect((await pay({ months: 12, charged: 6000, amount: 4000 })).status).toBe(200);
    expect(await row()).toMatchObject({ balance: 2000, trial: false });
    const d = await details();
    expect(d.payments[0]).toMatchObject({ charged: 6000, amount: 4000, validTillBefore: till });
    const dash = (await owner('GET', '/api/owner/dashboard')).body;
    expect(dash.due).toEqual({
      total: 2000,
      customers: [
        {
          id,
          name: 'Sample Kirana',
          phone: '9000000000',
          email: 'kirana@example.com',
          balance: 2000,
        },
      ],
    });
    await pay({ amount: 2000 });
    expect((await row()).balance).toBe(0);
    const paid = (await owner('GET', '/api/owner/payments')).body.payments;
    expect(paid.map((p: { balanceAfter: number }) => p.balanceAfter)).toEqual([0, 2000]);
    // Without a price, what was received is the price: nothing is due.
    await pay({ months: 1, amount: 500 });
    expect((await row()).balance).toBe(0);
  });

  test('a payment can be changed', async () => {
    const [last] = (await details()).payments;
    const change = {
      charged: 700,
      amount: 600,
      mode: 'Bank',
      paidOn: addDaysIso(today, -1),
      reference: 'NEFT-1',
      note: 'typed wrong',
    };
    expect((await owner('PUT', `/api/owner/payments/${last.id}`, change)).status).toBe(200);
    expect((await details()).payments.find((p: { id: number }) => p.id === last.id)).toMatchObject(
      change,
    );
    expect((await row()).balance).toBe(100);
    expect((await owner('PUT', '/api/owner/payments/999999', change)).status).toBe(422);
  });

  test('deleting a renewal can take Valid Till back, but only the last one', async () => {
    const all = (await details()).payments;
    const last = all.find((p: { months: number }) => p.months === 1);
    const first = all.find((p: { months: number }) => p.months === 12);
    expect([last.canUndo, first.canUndo]).toEqual([true, false]);
    const r = await owner('DELETE', `/api/owner/payments/${last.id}?undo=1`);
    expect(r.body.validTill).toBe(last.validTillBefore);
    expect((await row()).validTill).toBe(last.validTillBefore);
    // Without the question answered yes, the date stays.
    const till = (await row()).validTill;
    const again = (await details()).payments.find((p: { months: number }) => p.months === 12);
    expect(again.canUndo).toBe(true);
    await owner('DELETE', `/api/owner/payments/${again.id}`);
    expect((await row()).validTill).toBe(till);
  });

  test("a login's email can be changed; a taken one and the owner's are refused", async () => {
    const add = await owner('POST', `/api/owner/accounts/${id}/logins`, {
      name: 'Counter',
      email: 'counter@example.com',
      password: 'counter-pass-1',
    });
    const to = (login: string, email: string) =>
      owner('PUT', `/api/owner/accounts/${id}/logins/${login}/email`, { email });
    expect((await to(id, 'counter@example.com')).status).toBe(422);
    expect((await to(id, 'boss@example.com')).status).toBe(422);
    expect((await to('no-such-login', 'x@example.com')).status).toBe(422);
    expect((await to(id, ' New.Kirana@example.com ')).status).toBe(200);
    expect((await signIn('kirana@example.com', 'kirana-pass-1')).signInStatus).not.toBe(200);
    expect((await signIn('new.kirana@example.com', 'kirana-pass-1')).signInStatus).toBe(200);
    expect((await to(add.body.id, 'counter2@example.com')).status).toBe(200);
    expect((await signIn('counter2@example.com', 'counter-pass-1')).signInStatus).toBe(200);
  });

  test('usage: how many bills, and when the last one was made', async () => {
    const cust = await signIn('new.kirana@example.com', 'kirana-pass-1');
    const c = await cust('POST', '/api/companies', { compName: 'Shop One' });
    await cust('POST', `/api/companies/${c.body.id}/years`, {
      yearName: '2026-2027',
      fromDate: '2026-04-01',
      toDate: '2027-03-31',
    });
    await cust('POST', '/api/companies', { compName: 'Shop Two' });
    expect(await row()).toMatchObject({ companies: 2, bills: 0, lastBill: null });
    const books = await folders.open((await details()).folder);
    const [y] = await books.select().from(schema.financialYears);
    await books.insert(schema.purchases).values({
      bookId: y!.bookId,
      billNo: 'P-1',
      billDate: today,
      suppCode: 'S1',
      suppName: 'Sample Supplier',
    } as typeof schema.purchases.$inferInsert);
    const now = await row();
    expect(now.bills).toBe(1);
    expect(Date.now() - Date.parse(now.lastBill)).toBeLessThan(60_000);
  });

  test('a backup of the whole customer: every company, and the day it was taken', async () => {
    expect((await row()).lastBackup).toBeNull();
    const r = await owner('GET', `/api/owner/accounts/${id}/backup`);
    expect(r.status).toBe(200);
    expect(r.body.companies.map((c: { name: string }) => c.name).sort()).toEqual([
      'Shop One',
      'Shop Two',
    ]);
    expect(Date.now() - Date.parse((await row()).lastBackup)).toBeLessThan(60_000);
    // Each one restores as Tools > Backup Data's own file does.
    await owner('POST', '/api/owner/accounts', {
      name: 'Other',
      email: 'other@example.com',
      password: 'other-pass-1',
    });
    const other = await signIn('other@example.com', 'other-pass-1');
    const one = r.body.companies.find((c: { name: string }) => c.name === 'Shop One');
    expect((await other('POST', '/api/import/backup', one.backup)).status).toBe(201);
  }, 30_000);

  test('a company is deleted from the panel once its name is typed', async () => {
    const two = (await details()).companies.find((c: { name: string }) => c.name === 'Shop Two');
    const del = (name: string) =>
      owner('POST', `/api/owner/accounts/${id}/companies/${two.id}/delete`, { name });
    expect((await del('Shop One')).status).toBe(422);
    expect((await details()).companies).toHaveLength(2);
    expect((await del(' shop two ')).status).toBe(200);
    expect((await details()).companies.map((c: { name: string }) => c.name)).toEqual(['Shop One']);
    expect((await del('Shop Two')).status).toBe(422);
  });

  test("the customer's own history lists what was done to them, newest first", async () => {
    const { history } = await details();
    expect(history[0]).toMatchObject({ action: 'Company deleted', details: 'Shop Two' });
    expect(history.map((h: { action: string }) => h.action)).toContain('Account created');
  });

  test('My Account: the plan, the date, what is used, and a new password', async () => {
    const cust = await signIn('new.kirana@example.com', 'kirana-pass-1');
    const phone = await signIn('new.kirana@example.com', 'kirana-pass-1');
    expect((await cust('GET', '/api/my-account')).body).toMatchObject({
      name: 'Sample Kirana',
      email: 'new.kirana@example.com',
      main: true,
      customer: 'Sample Kirana',
      planName: 'Premium',
      companies: 1,
      logins: 2,
      support: { name: 'Sample Support', phone: '9000000001' },
    });
    const change = (currentPassword: string) =>
      cust('POST', '/api/auth/change-password', {
        currentPassword,
        newPassword: 'kirana-pass-2',
        revokeOtherSessions: true,
      });
    expect((await change('not-this-one')).status).toBe(400);
    expect((await change('kirana-pass-1')).status).toBe(200);
    expect((await cust('GET', '/api/account')).status).toBe(200);
    expect((await phone('GET', '/api/account')).status).toBe(401);
    expect((await signIn('new.kirana@example.com', 'kirana-pass-2')).signInStatus).toBe(200);
    // An extra login sees the same plan, under its own name.
    const counter = await signIn('counter2@example.com', 'counter-pass-1');
    expect((await counter('GET', '/api/my-account')).body).toMatchObject({
      name: 'Counter',
      main: false,
      customer: 'Sample Kirana',
    });
  });

  // Owner, 2026-12-27: "they have to contact us to reset their passwords".
  test('nobody can reset a password without signing in: only the owner sets a new one', async () => {
    const visitor = client();
    for (const [path, body] of [
      ['/api/recover', { email: 'boss@example.com', code: 'AAAA', password: 'guess-pass-1' }],
      ['/api/auth/request-password-reset', { email: 'boss@example.com' }],
      ['/api/auth/reset-password', { token: 'AAAA', newPassword: 'guess-pass-1' }],
    ] as const) {
      const { status } = await visitor('POST', path, body);
      expect([400, 401, 404], path).toContain(status);
    }
    // Nor is there a code to make: such a code would only be good on a public page.
    expect(
      (await owner('POST', '/api/owner/recovery-codes', { password: 'boss-pass-1' })).status,
    ).toBe(404);
    expect((await owner('GET', '/api/owner/settings')).body).not.toHaveProperty('recoveryLeft');
    expect((await signIn('boss@example.com', 'boss-pass-1')).signInStatus).toBe(200);
  });

  test('the server says which version it runs, to the owner only', async () => {
    expect((await owner('GET', '/api/owner/version')).body).toEqual({
      version: 'abc1234',
      startedAt: '2026-12-27T10:00:00.000Z',
    });
    const cust = await signIn('new.kirana@example.com', 'kirana-pass-2');
    expect((await cust('GET', '/api/owner/version')).status).toBe(403);
  });

  test('an expired customer is on the Dashboard by name; a deleted one owes nothing there', async () => {
    await owner('POST', `/api/owner/accounts/${id}/valid-till`, {
      validTill: addDaysIso(today, -3),
    });
    // 2,000 was paid ahead once its renewal was deleted.
    expect((await row()).balance).toBe(-2000);
    expect((await owner('GET', '/api/owner/dashboard')).body.due.total).toBe(0);
    await pay({ charged: 5000, amount: 0 });
    const dash = (await owner('GET', '/api/owner/dashboard')).body;
    expect(dash.expiredList).toMatchObject([{ id, name: 'Sample Kirana' }]);
    expect(dash.due.total).toBe(3000);
    await owner('POST', `/api/owner/accounts/${id}/delete`, { name: 'Sample Kirana' });
    expect((await owner('GET', '/api/owner/dashboard')).body.due).toEqual({
      total: 0,
      customers: [],
    });
    expect(await db.select().from(schema.user).where(eq(schema.user.id, id))).toEqual([]);
  });
});
