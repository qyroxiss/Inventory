// A folder of its own in the database for every customer (2026-12-24, packages/db/src/customers.ts):
// their companies and books are only there, nobody else can reach them, and one customer's trouble
// stays that customer's. With QI_TEST_PG_URL the same tests run on real Postgres.
import { createAccountAuth } from '@qi/auth';
import { ownerMessages } from '@qi/core';
import {
  customerFolders,
  eq,
  folderName,
  openDatabase,
  schema,
  sql,
  type CustomerFolders,
  type Db,
} from '@qi/db';
import { accountFolders } from '@qi/services';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';

const BASE = 'http://localhost:3000';
const secret = 'test-secret-test-secret-test-secret';
const ownerEmails = ['sep-boss@example.com'];
let db: Db;
let real: CustomerFolders;
let app: ReturnType<typeof createApp>;
let closeAll: () => Promise<void>;
/** What the tests make go wrong. */
let onCreate: (() => Promise<void>) | null = null;

function client() {
  const jar = new Map<string, string>();
  const call = async (method: string, path: string, body?: unknown) => {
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
  return Object.assign(call, { jar });
}
const signIn = async (email: string) => {
  const c = client();
  await c('POST', '/api/auth/sign-in/email', { email, password: 'cust-pass-1' });
  return c;
};
const rows = async (d: Db, table: 'companies' | 'books' | 'financial_years' | 'book_users') => {
  const r = await d.execute(sql.raw(`select count(*)::int as n from ${table}`));
  return Number((r as unknown as { rows: { n: number }[] }).rows[0]!.n);
};
const folderOf = async (id: string) =>
  (await db.select({ f: schema.user.folder }).from(schema.user).where(eq(schema.user.id, id)))[0]!
    .f!;
const inDatabase = async () => {
  const r = await db.execute(sql`select nspname as n from pg_namespace order by 1`);
  return (r as unknown as { rows: { n: string }[] }).rows.map((x) => x.n);
};

const appWith = (folders: CustomerFolders) =>
  createApp({
    db,
    folders,
    secret,
    ownerEmails,
    accountAuth: createAccountAuth(db, { secret, baseURL: BASE, ownerEmails, rateLimit: false }),
  });

beforeAll(async () => {
  const main = await openDatabase();
  db = main.db;
  real = customerFolders(db);
  app = appWith({
    ...real,
    create: async (customer) => {
      await onCreate?.();
      return real.create(customer);
    },
  });
  closeAll = async () => {
    await real.close();
    await main.close();
  };
});
afterAll(() => closeAll());

describe('A folder of its own for every customer', () => {
  const owner = client();
  const id: Record<string, string> = {};
  const folder: Record<string, string> = {};
  const company: Record<string, string> = {};
  const year: Record<string, string> = {};
  let before: number[] = [];
  const mainRows = async () => [
    await rows(db, 'companies'),
    await rows(db, 'books'),
    await rows(db, 'financial_years'),
    await rows(db, 'book_users'),
  ];

  const openShop = async (who: string) => {
    const c = await signIn(`${who}@example.com`);
    const made = await c('POST', '/api/companies', { compName: 'Same Name Store' });
    expect(made.status).toBe(201);
    company[who] = made.body.id;
    const y = await c('POST', `/api/companies/${company[who]}/years`, {
      yearName: '2026-2027',
      fromDate: '2026-04-01',
      toDate: '2027-03-31',
    });
    expect(y.status).toBe(201);
    year[who] = (await c('GET', '/api/book-index')).body[0].years[0].id;
    const login = { yearId: year[who], username: 'admin', password: 'admin' };
    expect((await c('POST', '/api/book/login', login)).status).toBe(200);
    const pass = { newPassword: 'secret1', confirmPassword: 'secret1' };
    expect((await c('POST', '/api/book/change-password', pass)).status).toBe(200);
    return c;
  };

  test('making an account makes a folder named after it; the owner has none', async () => {
    const up = { name: 'Boss', email: ownerEmails[0], password: 'boss-pass-1' };
    await owner('POST', '/api/auth/sign-up/email', up);
    before = await mainRows();
    for (const [who, title, industry] of [
      ['ghee', 'Ghee & Dairy Agency', 'food'],
      ['tyre', 'Ghee & Dairy Agency', 'tyre'],
    ] as const) {
      const r = await owner('POST', '/api/owner/accounts', {
        name: title,
        email: `${who}@example.com`,
        password: 'cust-pass-1',
        industry,
      });
      expect(r.status).toBe(201);
      id[who] = r.body.id;
      folder[who] = await folderOf(r.body.id);
    }
    // The same name twice: the second one gets a number.
    expect(folder).toEqual({ ghee: 'ghee_dairy_agency', tyre: 'ghee_dairy_agency_2' });
    expect(await inDatabase()).toEqual(expect.arrayContaining(Object.values(folder)));
    expect(await accountFolders(db)).toEqual(expect.arrayContaining(Object.values(folder)));
    const [boss] = await db
      .select({ f: schema.user.folder })
      .from(schema.user)
      .where(eq(schema.user.email, ownerEmails[0]!));
    expect(boss!.f).toBeNull();
  });

  test("companies, years and users are only in the customer's own folder", async () => {
    await openShop('ghee');
    const tyre = await openShop('tyre');
    await tyre('POST', '/api/companies', { compName: 'Second Store' });
    expect(await mainRows()).toEqual(before);
    const ghee = await real.open(folder.ghee!);
    const other = await real.open(folder.tyre!);
    expect([await rows(ghee, 'companies'), await rows(ghee, 'books')]).toEqual([1, 1]);
    expect([await rows(other, 'companies'), await rows(other, 'books')]).toEqual([2, 1]);
    // The logins are never copied into it.
    expect(await ghee.select().from(schema.user)).toEqual([]);
  });

  test('a folder is complete: nothing in it links to another folder', async () => {
    const r = await db.execute(sql`
      select a.nspname as "from", b.nspname as "to", count(*)::int as n
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid join pg_namespace a on a.oid = t.relnamespace
      join pg_class u on u.oid = c.confrelid join pg_namespace b on b.oid = u.relnamespace
      where c.contype = 'f' group by 1, 2`);
    const links = (r as unknown as { rows: { from: string; to: string; n: number }[] }).rows;
    const own = (w: string) => links.filter((l) => l.from === w);
    const main = own('public')[0]!.n;
    expect(main).toBeGreaterThan(20);
    for (const f of Object.values(folder)) expect(own(f)).toEqual([{ from: f, to: f, n: main }]);
    const tables = async (f: string) => {
      const q = await db.execute(
        sql`select table_name as t, column_name as c, data_type as d, is_nullable as n
            from information_schema.columns
            where table_schema = ${f} and table_name <> '__drizzle_migrations' order by 1, 2`,
      );
      return (q as unknown as { rows: unknown[] }).rows;
    };
    expect(await tables(folder.ghee!)).toEqual(await tables('public'));
  });

  test('two customers working at the same moment never see each other', async () => {
    const [ghee, tyre] = [await signIn('ghee@example.com'), await signIn('tyre@example.com')];
    const all = await Promise.all(
      Array.from({ length: 60 }, (_, i) => (i % 2 ? ghee : tyre)('GET', '/api/companies')),
    );
    all.forEach((r, i) => {
      const ids = r.body.map((c: { id: string }) => c.id);
      expect(ids).toHaveLength(i % 2 ? 1 : 2);
      expect(ids).toContain(i % 2 ? company.ghee : company.tyre);
    });
  });

  test('another customer can not reach them, even with the ids and the book cookie', async () => {
    const ghee = await signIn('ghee@example.com');
    const tyre = await signIn('tyre@example.com');
    const names = (await tyre('GET', '/api/companies')).body.map((c: { id: string }) => c.id);
    expect(names).not.toContain(company.ghee);
    const login = { yearId: year.ghee, username: 'admin', password: 'secret1' };
    expect((await tyre('POST', '/api/book/login', login)).status).toBe(422);
    expect((await ghee('POST', '/api/book/login', login)).status).toBe(200);
    expect((await ghee('GET', '/api/ledgers')).status).toBe(200);
    tyre.jar.set('qi_book', ghee.jar.get('qi_book')!);
    expect((await tyre('GET', '/api/ledgers')).status).toBe(401);
    expect((await tyre('GET', '/api/backup')).status).toBe(401);
  });

  test("an extra login opens the same customer's folder", async () => {
    const r = await owner('POST', `/api/owner/accounts/${id.ghee}/logins`, {
      name: 'Counter',
      email: 'ghee-counter@example.com',
      password: 'cust-pass-1',
    });
    expect(r.status).toBe(201);
    const counter = await signIn('ghee-counter@example.com');
    const list = (await counter('GET', '/api/companies')).body;
    expect(list.map((c: { id: string }) => c.id)).toEqual([company.ghee]);
  });

  test('the Owner Panel still counts, backs up and opens every customer', async () => {
    const all = (await owner('GET', '/api/owner/accounts')).body.accounts;
    const seen = (w: string) => all.find((a: { id: string }) => a.id === id[w]);
    expect([seen('ghee').companies, seen('tyre').companies]).toEqual([1, 2]);
    expect(seen('ghee')).not.toHaveProperty('folder');
    const d = (await owner('GET', `/api/owner/accounts/${id.ghee}`)).body;
    expect(d).toMatchObject({ folder: folder.ghee, folderOpen: true });
    expect(d.companies).toHaveLength(1);
    const path = `/api/owner/accounts/${id.ghee}/companies/${company.ghee}/backup`;
    const b = await owner('GET', path);
    expect(b.body.summary.companyName).toBe('Same Name Store');
    await owner('POST', `/api/owner/accounts/${id.ghee}/view`);
    const mine = (await owner('GET', '/api/companies')).body;
    expect(mine.map((c: { id: string }) => c.id)).toEqual([company.ghee]);
    const open = await owner('POST', '/api/book/support-login', { yearId: year.ghee });
    expect(open.status).toBe(200);
    expect((await owner('GET', '/api/ledgers')).status).toBe(200);
    await owner('POST', '/api/owner/view/end');
    const log = (await owner('GET', '/api/owner/log')).body.log;
    expect(log.some((l: { action: string }) => l.action === 'Opened customer company')).toBe(true);
    // A backup goes back into the customer's own folder, not the main one.
    const tyre = await signIn('tyre@example.com');
    const file = { ...b.body.backup, company: { ...b.body.backup.company, compCode: 'RESTORED' } };
    expect((await tyre('POST', '/api/import/backup', file)).status).toBe(201);
    expect(await rows(await real.open(folder.tyre!), 'companies')).toBe(3);
    expect(await mainRows()).toEqual(before);
  });

  test('the company limit counts the companies in their own folder', async () => {
    const limits = { maxCompanies: 1, maxLogins: null };
    await owner('PUT', `/api/owner/accounts/${id.ghee}/limits`, limits);
    const ghee = await signIn('ghee@example.com');
    const r = await ghee('POST', '/api/companies', { compName: 'One Too Many' });
    expect([r.status, r.body.message]).toEqual([422, ownerMessages.companyLimit(1)]);
  });

  test('an account from before keeps its companies in the main folder', async () => {
    const r = await owner('POST', '/api/owner/accounts', {
      name: 'Older Customer',
      email: 'older@example.com',
      password: 'cust-pass-1',
    });
    const spare = await folderOf(r.body.id);
    await db.update(schema.user).set({ folder: null }).where(eq(schema.user.id, r.body.id));
    const older = await signIn('older@example.com');
    const made = await older('POST', '/api/companies', { compName: 'Old Shop' });
    expect(made.status).toBe(201);
    expect(await rows(db, 'companies')).toBe(before[0]! + 1);
    expect(await rows(await real.open(spare), 'companies')).toBe(0);
    const d = (await owner('GET', `/api/owner/accounts/${r.body.id}`)).body;
    expect(d).toMatchObject({ folder: null, folderOpen: true });
    expect(d.companies).toHaveLength(1);
    await older('DELETE', `/api/companies/${made.body.id}`);
  });

  const account = { name: 'Half Made', email: 'half@example.com', password: 'cust-pass-1' };
  const halfMade = () =>
    db.select().from(schema.user).where(eq(schema.user.email, 'half@example.com'));

  test('no folder, no account', async () => {
    onCreate = () => Promise.reject(new Error('disk full'));
    const r = await owner('POST', '/api/owner/accounts', account);
    onCreate = null;
    expect([r.status, r.body.message]).toEqual([422, ownerMessages.folderFailed]);
    expect(await halfMade()).toEqual([]);
  });

  test('no account, no folder left behind', async () => {
    const had = await inDatabase();
    // Someone takes the email while the folder is being made.
    onCreate = async () => {
      await db.insert(schema.user).values({ id: 'taken', name: 'X', email: 'half@example.com' });
    };
    const r = await owner('POST', '/api/owner/accounts', account);
    onCreate = null;
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await inDatabase()).toEqual(had);
    expect((await halfMade()).map((u) => u.id)).toEqual(['taken']);
    await db.delete(schema.user).where(eq(schema.user.id, 'taken'));
    expect((await owner('POST', '/api/owner/accounts', account)).status).toBe(201);
  });

  test("one customer's folder being missing stops only that customer", async () => {
    const ghee = await signIn('ghee@example.com');
    const usual = app;
    await db.execute(sql.raw(`alter schema ${folder.ghee} rename to away`));
    try {
      app = appWith(customerFolders(db)); // as after a restart of the server
      const r = await ghee('GET', '/api/companies');
      expect([r.status, r.body.message]).toEqual([503, ownerMessages.dataUnavailable]);
      // Never the main folder instead.
      const add = await ghee('POST', '/api/companies', { compName: 'Lost' });
      expect(add.status).toBe(503);
      expect(await mainRows()).toEqual(before);
      expect((await ghee('GET', '/api/account')).status).toBe(200);
      const tyre = await signIn('tyre@example.com');
      expect((await tyre('GET', '/api/companies')).status).toBe(200);
      const all = (await owner('GET', '/api/owner/accounts')).body.accounts;
      expect(all.find((a: { id: string }) => a.id === id.ghee).companies).toBeNull();
      const d = await owner('GET', `/api/owner/accounts/${id.ghee}`);
      expect(d.body).toMatchObject({ folderOpen: false, companies: [] });
      const failed = await real.updateAll([folder.ghee!, folder.tyre!]);
      expect(failed.map((f) => f.folder)).toEqual([folder.ghee]);
    } finally {
      await db.execute(sql.raw(`alter schema away rename to ${folder.ghee}`));
    }
    // Put back, it opens again without a restart.
    expect((await ghee('GET', '/api/companies')).body).toHaveLength(1);
    app = usual;
  });

  test('only names of our own form are ever used', async () => {
    expect(folderName('Shri Durga Enterprises')).toBe('shri_durga_enterprises');
    expect(folderName('श्री दुर्गा')).toBe('customer');
    expect(folderName('PG Traders')).toBe('c_pg_traders');
    expect(folderName('A'.repeat(200))).toHaveLength(50);
    for (const bad of ['public', 'pg_catalog', 'Shop', 'x"; drop schema public; --'])
      await expect(real.open(bad)).rejects.toThrow('Not a customer folder');
    // A customer called Public gets their own folder like anyone else.
    const made = await real.create('Public');
    expect(made.folder).toBe('public_2');
    await made.undo();
    expect(await inDatabase()).not.toContain('public_2');
    expect(await inDatabase()).toContain('public');
  });
});
