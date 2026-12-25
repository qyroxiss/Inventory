// Super Admin, steps 2–4 (2026-12-02): plans and limits, extra logins, renewals and payments,
// the expiry warning, the dashboard, and the support tools (force logout, archive, backup,
// login as customer).
import { addDaysIso, indiaToday, renewedTill } from '@qi/core';
import { beforeAll, describe, expect, test } from 'vitest';
import { createAccountAuth } from '@qi/auth';
import { customerFolders, openDatabase, type Db } from '@qi/db';
import { createApp } from '../src/app.ts';

const BASE = 'http://localhost:3000';
const secret = 'test-secret-test-secret-test-secret';
let db: Db;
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
  ({ db } = await openDatabase());
  const ownerEmails = ['boss@example.com'];
  app = createApp({
    db,
    folders: customerFolders(db),
    secret,
    ownerEmails,
    accountAuth: createAccountAuth(db, { secret, baseURL: BASE, ownerEmails, rateLimit: false }),
  });
});

describe('Super Admin: customers', () => {
  const owner = client();
  let custId = '';
  let basicId = 0;
  let companyId = '';
  let yearId = '';
  const today = indiaToday();

  test('plans: three to start with; added, changed, and deleted only when unused', async () => {
    await owner('POST', '/api/auth/sign-up/email', {
      name: 'Boss',
      email: 'boss@example.com',
      password: 'boss-pass-1',
    });
    const plans = (await owner('GET', '/api/owner/plans')).body.plans;
    expect(plans.map((p: { name: string }) => p.name)).toEqual(['Basic', 'Standard', 'Premium']);
    basicId = plans[0].id;
    const add = await owner('POST', '/api/owner/plans', {
      name: 'Trial',
      months: 1,
      price: 0,
      maxCompanies: 1,
      maxLogins: 1,
    });
    expect(add.status).toBe(201);
    expect(
      (
        await owner('POST', '/api/owner/plans', {
          name: 'trial',
          months: 1,
          price: 0,
          maxCompanies: 1,
          maxLogins: 1,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await owner('PUT', `/api/owner/plans/${add.body.id}`, {
          name: 'Trial',
          months: 2,
          price: 0,
          maxCompanies: 2,
          maxLogins: null,
        })
      ).status,
    ).toBe(200);
    expect((await owner('DELETE', `/api/owner/plans/${add.body.id}`)).status).toBe(200);
  });

  test('a new account on a plan gets its limits; the company limit holds', async () => {
    const r = await owner('POST', '/api/owner/accounts', {
      name: 'Gupta Tyres',
      email: 'gupta@example.com',
      password: 'gupta-pass-1',
      validTill: addDaysIso(today, 100),
      planId: basicId,
      phone: '98100 00000',
    });
    expect(r.status).toBe(201);
    custId = r.body.id;
    const row = (await owner('GET', '/api/owner/accounts')).body.accounts.find(
      (a: { id: string }) => a.id === custId,
    );
    expect(row).toMatchObject({
      planName: 'Basic',
      maxCompanies: 1,
      maxLogins: 1,
      logins: 1,
      phone: '98100 00000',
    });
    // Basic plan in use: can't be deleted.
    expect((await owner('DELETE', `/api/owner/plans/${basicId}`)).status).toBe(422);

    const cust = await signIn('gupta@example.com', 'gupta-pass-1');
    const c1 = await cust('POST', '/api/companies', { compName: 'Gupta Tyres' });
    expect(c1.status).toBe(201);
    companyId = c1.body.id;
    const y = await cust('POST', `/api/companies/${companyId}/years`, {
      yearName: '2026-2027',
      fromDate: '01/04/2026',
      toDate: '31/03/2027',
    });
    yearId = y.body.id;
    const c2 = await cust('POST', '/api/companies', { compName: 'Second Shop' });
    expect(c2.status).toBe(422);
    expect(c2.body.message).toContain('allows 1 company');
    // The Super Admin raises it.
    await owner('PUT', `/api/owner/accounts/${custId}/limits`, { maxCompanies: 2, maxLogins: 1 });
    const c3 = await cust('POST', '/api/companies', { compName: 'Second Shop' });
    expect(c3.status).toBe(201);
  });

  test('extra logins: only within the limit; they open the same companies', async () => {
    const add = () =>
      owner('POST', `/api/owner/accounts/${custId}/logins`, {
        name: 'Counter',
        email: 'counter@example.com',
        password: 'counter-pass-1',
      });
    const refused = await add();
    expect(refused.status).toBe(422);
    expect(refused.body.message).toContain('allows 1 login');
    await owner('PUT', `/api/owner/accounts/${custId}/limits`, { maxCompanies: 2, maxLogins: 2 });
    const ok = await add();
    expect(ok.status).toBe(201);
    const counter = await signIn('counter@example.com', 'counter-pass-1');
    const names = (await counter('GET', '/api/companies')).body.map(
      (c: { compName: string }) => c.compName,
    );
    expect(names.sort()).toEqual(['Gupta Tyres', 'Second Shop']);
    // Listed inside the customer, not as an account of its own.
    const list = (await owner('GET', '/api/owner/accounts')).body.accounts;
    expect(list.some((a: { email: string }) => a.email === 'counter@example.com')).toBe(false);
    const d = (await owner('GET', `/api/owner/accounts/${custId}`)).body;
    expect(d.logins.map((l: { email: string; main: boolean }) => [l.email, l.main])).toEqual([
      ['gupta@example.com', true],
      ['counter@example.com', false],
    ]);
    expect(d.companies.map((c: { name: string }) => c.name).sort()).toEqual([
      'Gupta Tyres',
      'Second Shop',
    ]);
  });

  test('renewal records the payment and moves Valid Till on', async () => {
    const before = (await owner('GET', `/api/owner/accounts/${custId}`)).body;
    expect(before.payments).toEqual([]);
    const r = await owner('POST', `/api/owner/accounts/${custId}/renew`, {
      planId: basicId,
      months: 12,
      amount: 6000,
      mode: 'UPI',
      paidOn: today,
      reference: 'UPI-123',
      note: '',
    });
    expect(r.status).toBe(200);
    expect(r.body.validTill).toBe(renewedTill(addDaysIso(today, 100), today, 12));
    const d = (await owner('GET', `/api/owner/accounts/${custId}`)).body;
    expect(d.payments[0]).toMatchObject({ amount: 6000, mode: 'UPI', months: 12 });
    // Same plan: the raised limits stay.
    expect(d.limits).toEqual({ maxCompanies: 2, maxLogins: 2 });
    const dash = (await owner('GET', '/api/owner/dashboard')).body;
    expect(dash.paidThisMonth).toEqual({ total: 6000, count: 1 });
    expect(dash.customers).toBe(1);
  });

  test('the customer is warned 7 days before; at the end every login stops at once', async () => {
    const cust = await signIn('gupta@example.com', 'gupta-pass-1');
    expect((await cust('GET', '/api/account')).body.warning).toBeNull();
    await owner('POST', `/api/owner/accounts/${custId}/valid-till`, {
      validTill: addDaysIso(today, 3),
    });
    expect((await cust('GET', '/api/account')).body.warning).toContain('expires in 3 days');
    const dash = (await owner('GET', '/api/owner/dashboard')).body;
    expect(dash.expiringIn7).toBe(1);

    const counter = await signIn('counter@example.com', 'counter-pass-1');
    await owner('POST', `/api/owner/accounts/${custId}/valid-till`, {
      validTill: addDaysIso(today, -1),
    });
    expect((await cust('GET', '/api/companies')).status).toBe(401);
    expect((await counter('GET', '/api/companies')).status).toBe(401);
    expect((await signIn('counter@example.com', 'counter-pass-1')).signInStatus).toBe(403);
    await owner('POST', `/api/owner/accounts/${custId}/valid-till`, {
      validTill: addDaysIso(today, 300),
    });
  });

  test('force logout signs every login out', async () => {
    const cust = await signIn('gupta@example.com', 'gupta-pass-1');
    const counter = await signIn('counter@example.com', 'counter-pass-1');
    expect((await cust('GET', '/api/companies')).status).toBe(200);
    expect((await owner('POST', `/api/owner/accounts/${custId}/logout`)).status).toBe(200);
    expect((await cust('GET', '/api/companies')).status).toBe(401);
    expect((await counter('GET', '/api/companies')).status).toBe(401);
  });

  test('a backup of a customer company, and login as customer', async () => {
    const b = await owner('GET', `/api/owner/accounts/${custId}/companies/${companyId}/backup`);
    expect(b.status).toBe(200);
    expect(b.body.summary.companyName).toBe('Gupta Tyres');

    // Not viewing: no support login.
    expect((await owner('POST', '/api/book/support-login', { yearId })).status).toBe(403);
    expect((await owner('POST', `/api/owner/accounts/${custId}/view`)).status).toBe(200);
    const acc = (await owner('GET', '/api/account')).body;
    expect(acc).toMatchObject({ owner: true, viewing: { email: 'gupta@example.com' } });
    expect((await owner('GET', '/api/companies')).body.length).toBe(2);
    const book = await owner('POST', '/api/book/support-login', { yearId });
    expect(book.status).toBe(200);
    expect(book.body).toMatchObject({ userName: 'admin', mustChangePassword: false });
    expect((await owner('GET', '/api/book/me')).body.companyName).toBe('Gupta Tyres');
    // The Owner Panel still works while viewing.
    expect((await owner('GET', '/api/owner/plans')).status).toBe(200);

    expect((await owner('POST', '/api/owner/view/end')).status).toBe(200);
    expect((await owner('GET', '/api/account')).body.viewing).toBeNull();
    expect((await owner('GET', '/api/companies')).body).toEqual([]);
    expect((await owner('GET', '/api/book/me')).status).toBe(401);
  });

  test('archive: out of sign-in until restored; the extra login can be removed', async () => {
    expect(
      (await owner('POST', `/api/owner/accounts/${custId}/archive`, { archived: true })).status,
    ).toBe(200);
    const s = await signIn('gupta@example.com', 'gupta-pass-1');
    expect(s.signInStatus).toBe(403);
    expect(s.signInBody.message).toContain('closed');
    const row = (await owner('GET', '/api/owner/accounts')).body.accounts.find(
      (a: { id: string }) => a.id === custId,
    );
    expect(row.status).toBe('archived');
    await owner('POST', `/api/owner/accounts/${custId}/archive`, { archived: false });
    expect((await signIn('gupta@example.com', 'gupta-pass-1')).signInStatus).toBe(200);

    const d = (await owner('GET', `/api/owner/accounts/${custId}`)).body;
    const extra = d.logins.find((l: { main: boolean }) => !l.main);
    expect((await owner('DELETE', `/api/owner/accounts/${custId}/logins/${extra.id}`)).status).toBe(
      200,
    );
    expect((await owner('DELETE', `/api/owner/accounts/${custId}/logins/${custId}`)).status).toBe(
      422,
    );
    expect((await signIn('counter@example.com', 'counter-pass-1')).signInStatus).not.toBe(200);
  });

  test('Companies Allowed on a new account wins over the plan, and leaves its logins', async () => {
    const add = async (email: string, maxCompanies?: number | null) => {
      const r = await owner('POST', '/api/owner/accounts', {
        name: email,
        email,
        password: 'limit-pass-1',
        planId: basicId,
        maxCompanies,
      });
      expect(r.status).toBe(201);
      return (await owner('GET', `/api/owner/accounts/${r.body.id}`)).body.limits;
    };
    expect(await add('plan@example.com')).toEqual({ maxCompanies: 1, maxLogins: 1 });
    expect(await add('three@example.com', 3)).toEqual({ maxCompanies: 3, maxLogins: 1 });
    expect(await add('any@example.com', null)).toEqual({ maxCompanies: null, maxLogins: 1 });

    const cust = await signIn('three@example.com', 'limit-pass-1');
    const make = async (compName: string) =>
      (await cust('POST', '/api/companies', { compName })).status;
    expect([await make('One'), await make('Two'), await make('Three')]).toEqual([201, 201, 201]);
    expect(await make('Four')).toBe(422);
  }, 30_000); // three new customers, each with a folder to make

  test('every step is in Activity', async () => {
    const actions = (await owner('GET', '/api/owner/log')).body.log.map(
      (l: { action: string }) => l.action,
    );
    for (const a of [
      'Plan added',
      'Plan changed',
      'Plan deleted',
      'Account created',
      'Limits changed',
      'Login added',
      'Renewed',
      'Force logout',
      'Backup taken',
      'Logged in as customer',
      'Opened customer company',
      'Left customer view',
      'Archived',
      'Restored',
      'Login removed',
    ])
      expect(actions).toContain(a);
  });
});
