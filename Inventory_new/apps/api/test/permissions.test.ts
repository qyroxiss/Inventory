// Role Permissions through HTTP: pages an account can't use are refused by the server itself.
import { beforeAll, describe, expect, test } from 'vitest';
import { bankMessages, deleteMessages, gstFileMessages, permissionMessages as pm } from '@qi/core';
import { openDatabase, sql, type Db } from '@qi/db';
import { ruleFor, type CallInfo } from '../src/access.ts';
import { createApp } from '../src/app.ts';

const BASE = 'http://localhost:3000';
let db: Db;
let app: ReturnType<typeof createApp>;

/** A cookie-keeping client around app.request (one per signed-in person). */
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
      if (v) jar.set(k, v);
      else jar.delete(k);
    }
    return { status: res.status, body: (await res.json()) as any };
  };
}

beforeAll(async () => {
  ({ db } = await openDatabase());
  await db.execute(
    sql`TRUNCATE book_roles, book_users, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  app = createApp({ db, secret: 'test-secret-test-secret-test-secret' });
});

describe('Role Permissions over HTTP (desktop / local account)', () => {
  const admin = client();
  const ravi = client(); // Operator
  const gita = client(); // Viewer
  let yearId = '';

  test('set up: company, year, the Admin and two users', async () => {
    const company = await admin('POST', '/api/companies', { compName: 'Sharma Traders' });
    const year = await admin('POST', `/api/companies/${company.body.id}/years`, {
      yearName: '2026-2027',
      fromDate: '01/04/2026',
      toDate: '31/03/2027',
    });
    yearId = year.body.id;
    expect((await admin('POST', '/api/book/login', { yearId, username: 'admin', password: 'admin' })).status).toBe(200);
    await admin('POST', '/api/book/change-password', { newPassword: 'secret1', confirmPassword: 'secret1' });
    for (const [userName, role] of [['ravi', 'Operator'], ['gita', 'Viewer']]) {
      const r = await admin('POST', '/api/users', { userName, password: 'pass1', confirmPassword: 'pass1', role, isActive: true });
      expect(r.status).toBe(201);
    }
    expect((await ravi('POST', '/api/book/login', { yearId, username: 'ravi', password: 'pass1' })).status).toBe(200);
    expect((await gita('POST', '/api/book/login', { yearId, username: 'gita', password: 'pass1' })).status).toBe(200);
  }); // prettier-ignore

  test('each person gets their own page list', async () => {
    const a = (await admin('GET', '/api/book/access')).body.pages;
    expect(a['Role Permissions']).toBe('full');
    const r = (await ravi('GET', '/api/book/access')).body.pages;
    expect([r['Sales Invoice'], r['Ledger Creation'], r['Role Permissions']]).toEqual([
      'full',
      'hidden',
      'hidden',
    ]);
  });

  test('a hidden page is refused; shared lookups still work', async () => {
    expect(await ravi('POST', '/api/ledgers', { accName: 'X' })).toEqual({ status: 403, body: { message: pm.noAccess } });
    expect((await ravi('GET', '/api/ledgers')).status).toBe(200);
    expect((await ravi('GET', '/api/reports/trial-balance?to=2026-05-01')).status).toBe(403);
    expect((await gita('GET', '/api/sales')).status).toBe(403);
    expect((await gita('GET', '/api/reports/trial-balance?to=2026-05-01')).status).toBe(200);
    expect((await ravi('GET', '/api/dashboard')).status).toBe(200);
  }); // prettier-ignore

  test('deleting from a list is the Admin’s alone', async () => {
    const del = { kind: 'voucher', keys: ['01a2ae87-d3b4-7654-b08a-3566a046d92f'] };
    for (const who of [ravi, gita]) {
      const r = await who('POST', '/api/documents/delete', del);
      expect(r).toEqual({ status: 403, body: { message: deleteMessages.adminOnly } });
    }
    expect((await client()('POST', '/api/documents/delete', del)).status).toBe(401);
    // Nothing by that id: said so, not an error.
    expect(await admin('POST', '/api/documents/delete', del)).toEqual({
      status: 200,
      body: { deleted: [], refused: [{ key: del.keys[0], reason: deleteMessages.notFound }] },
    });
    for (const bad of [{ kind: 'ledger', keys: ['1'] }, { kind: 'sale', keys: [] }, { kind: 'sale' }])
      expect((await admin('POST', '/api/documents/delete', bad)).status).toBe(400);
  }); // prettier-ignore

  test('a barcode scanned on a bill is saved only by someone who may use Stock Item', async () => {
    await admin('POST', '/api/stock-items', { code: 'GHEE', name: 'Ghee 1 L' });
    const put = '/api/stock-items/GHEE/barcode';
    expect(await ravi('PUT', put, { barcode: '8901030865278' })).toEqual({ status: 403, body: { message: pm.noAccess } });
    expect(await admin('PUT', put, { barcode: '8901030865278' })).toEqual({ status: 200, body: { code: 'GHEE', name: 'Ghee 1 L' } });
    // Everyone's bills know it from then on.
    expect((await ravi('GET', '/api/sales/setup')).body.items[0].barcode).toBe('8901030865278');
    expect((await client()('PUT', put, { barcode: '1' })).status).toBe(401);
  }); // prettier-ignore

  test('View only: lists open, saving is refused', async () => {
    const roles = (await admin('GET', '/api/permissions')).body.roles;
    const op = roles.find((x: any) => x.name === 'Operator');
    const put = await admin('PUT', '/api/permissions/roles/Operator', { pages: { ...op.pages, Receipt: 'view' } });
    expect(put.status).toBe(200);
    expect((await ravi('GET', '/api/vouchers?types=RCP,BNK')).status).toBe(200);
    expect(await ravi('POST', '/api/vouchers', { vchrType: 'RCP' })).toEqual({ status: 403, body: { message: pm.viewOnly } });
    // Payment is still full: the request gets past permissions (and fails on its own checks).
    expect((await ravi('POST', '/api/vouchers', { vchrType: 'PAY' })).status).not.toBe(403);
  }); // prettier-ignore

  test('GSTR-9: a Viewer reads it, only full access saves its figures', async () => {
    const save = { values: { '8A.cgst': 200 } };
    expect((await admin('PUT', '/api/gst/gstr9', save)).body).toEqual({ typed: save.values });
    expect((await admin('GET', '/api/gst/gstr9')).body).toMatchObject({
      typed: save.values,
      savedBy: 'admin',
    });
    expect((await gita('GET', '/api/gst/gstr9')).status).toBe(200);
    expect(await gita('PUT', '/api/gst/gstr9', save)).toEqual({ status: 403, body: { message: pm.viewOnly } });
    expect((await ravi('GET', '/api/gst/gstr9')).status).toBe(403);
    expect((await admin('PUT', '/api/gst/gstr9', { values: { '8A.cgst': 'x' } })).status).toBe(400);
  }); // prettier-ignore

  test('Bank Reconciliation: a Viewer reads it, only full access saves bank dates', async () => {
    const at = '/api/reports/bank-reconciliation';
    const see = at + '?acc=NONE&from=2026-04-01&to=2026-04-30';
    expect(await admin('GET', see)).toEqual({ status: 200, body: { statement: null } });
    expect((await gita('GET', see)).status).toBe(200);
    expect((await gita('GET', '/api/reports/bank-accounts')).body).toEqual([]);
    expect((await ravi('GET', see)).status).toBe(403);
    const save = { acc: 'NONE', dates: [{ type: 'BPAY', no: '1', date: '2026-04-02' }] };
    expect(await gita('PUT', at, save)).toEqual({ status: 403, body: { message: pm.viewOnly } });
    expect(await admin('PUT', at, save)).toMatchObject({ status: 422, body: { message: bankMessages.notABank } });
    expect((await admin('PUT', at, { acc: 'NONE', dates: [{ type: 'BPAY', no: '1', date: 'soon' }] })).status).toBe(400);
  }); // prettier-ignore

  test("a supplier's bill format: set in Ledger Creation, used by whoever makes a Purchase", async () => {
    const led = await admin('POST', '/api/ledgers', { name: 'North Foods', under: 'L007', city: 'Pune', state: 'Maharashtra', pincode: '411001' });
    const at = `/api/ledgers/${led.body.accCode}/bill-format`;
    const format = { fileName: 'sample.pdf', columns: { product: 'name', qty: 'qty', rate: 'rate' } };
    expect(await ravi('PUT', at, format)).toEqual({ status: 403, body: { message: pm.noAccess } });
    expect((await admin('PUT', at, format)).body.format).toMatchObject(format);
    expect((await admin('PUT', at, { ...format, columns: {} })).status).toBe(422);
    // An Operator makes Purchases: may read it, and teach it the names, but not add items.
    expect((await ravi('GET', at)).body.format).toMatchObject(format);
    const learn = { supplier: led.body.accCode, names: { 'GHEE TIN 1L': 'GHEE' } };
    expect((await ravi('POST', '/api/purchases/bill-names', learn)).status).toBe(200);
    expect((await ravi('GET', at)).body.format.names).toEqual({ GHEETIN1L: 'GHEE' });
    expect((await gita('POST', '/api/purchases/bill-names', learn)).status).toBe(403);
    const items = { items: [{ name: 'Milk 1 L', unit: 'Pcs', gstRate: '5%', mrp: '63' }] };
    expect((await ravi('POST', '/api/stock-items/batch', items)).status).toBe(403);
    expect(await admin('POST', '/api/stock-items/batch', items)).toEqual({ status: 201, body: [{ code: 'IT0001', name: 'Milk 1 L' }] });
    expect((await admin('POST', '/api/stock-items/batch', { items: [] })).status).toBe(400);
    // A service on a bill becomes a Service item, so it isn't counted in the stock.
    const work = { items: [{ name: 'Online Backup', hsn: '998315', gstRate: '18%', isService: true }] };
    expect((await admin('POST', '/api/stock-items/batch', work)).status).toBe(201);
    expect((await admin('GET', '/api/stock-items')).body).toContainEqual(expect.objectContaining({ name: 'Online Backup', isService: true }));
    expect((await admin('DELETE', at)).status).toBe(200);
    expect((await ravi('GET', at)).body).toEqual({ format: null });
  }); // prettier-ignore

  test("the GST portal's files open to whoever may see that return", async () => {
    const month = '?from=2026-04-01&to=2026-04-30';
    for (const file of ['/api/gst/gstr1/file', '/api/gst/gstr3b/file']) {
      expect((await ravi('GET', file + month)).status).toBe(403);
      // This company has no GSTIN yet.
      expect(await admin('GET', file + month)).toMatchObject({ status: 422, body: { message: gstFileMessages.noGstin } });
    }
  }); // prettier-ignore

  test('a change for one user applies on their next request', async () => {
    const users = (await admin('GET', '/api/permissions')).body.users;
    const code = users.find((u: any) => u.userName === 'ravi').userCode;
    await admin('PUT', `/api/permissions/users/${code}`, { pages: { 'Trial Balance': 'view' } });
    expect((await ravi('GET', '/api/reports/trial-balance?to=2026-05-01')).status).toBe(200);
  });

  test('only an Admin can open Role Permissions', async () => {
    expect((await ravi('GET', '/api/permissions')).body.message).toBe(pm.adminOnly);
    expect((await ravi('PUT', '/api/permissions/roles/Operator', { pages: {} })).body.message).toBe(
      pm.adminOnly,
    );
  });
});

describe('which page an API call belongs to (access.ts)', () => {
  const call = (method: string, path: string, extra: Partial<CallInfo> = {}): CallInfo => ({
    method,
    path,
    query: () => undefined,
    body: async () => ({}),
    voucherType: async () => null,
    ...extra,
  });

  test('changing or cancelling a voucher goes by the voucher’s own type', async () => {
    const byId = { voucherType: async () => 'BPAY' };
    expect(await ruleFor(call('PUT', '/api/vouchers/abc', byId))).toEqual({
      pages: ['Payment'],
      need: 'full',
    });
    expect(await ruleFor(call('POST', '/api/vouchers/abc/cancel', byId))).toEqual({
      pages: ['Payment'],
      need: 'full',
    });
  });

  test('returns go by kind; masters only guard changes; lookups are open', async () => {
    expect(await ruleFor(call('POST', '/api/returns', { body: async () => ({ kind: 'SRT' }) }))).toEqual({ pages: ['Sales Return'], need: 'full' });
    expect(await ruleFor(call('GET', '/api/returns', { query: (k) => (k === 'kind' ? 'PRT' : undefined) }))).toEqual({ pages: ['Purchase Return'], need: 'view' });
    expect(await ruleFor(call('DELETE', '/api/misc-masters/godown/GD001'))).toEqual({ pages: ['Godown'], need: 'full' });
    expect(await ruleFor(call('GET', '/api/stock-items'))).toBeNull();
    expect(await ruleFor(call('GET', '/api/purchases/setup'))).toBeNull();
    expect(await ruleFor(call('GET', '/api/vouchers/abc/lines'))).toBeNull();
    expect(await ruleFor(call('PUT', '/api/settings/series/RCP'))).toEqual({ pages: ['Company Settings'], need: 'full' });
  }); // prettier-ignore
});
