// Super Admin, step 1 (2026-12-02): every Owner Panel change is recorded, and the Super Admin
// can turn on two-step login (an authenticator app's code after the password).
import { createHmac } from 'node:crypto';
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
      if (v) jar.set(k, v);
      else jar.delete(k);
    }
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
}

/** The current 6-digit code for a base32 TOTP secret (RFC 6238, SHA-1, 30 s). */
function totp(base32: string, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of base32.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, '0');
}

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

describe('Super Admin', () => {
  const owner = client();
  let custId = '';
  let totpSecret = '';
  let backup: string[] = [];

  test('Owner Panel changes are recorded in Activity', async () => {
    await owner('POST', '/api/auth/sign-up/email', {
      name: 'Boss',
      email: 'boss@example.com',
      password: 'boss-pass-1',
    });
    const r = await owner('POST', '/api/owner/accounts', {
      name: 'Gupta Tyres',
      email: 'gupta@example.com',
      password: 'gupta-pass-1',
      validTill: '2027-03-31',
    });
    custId = r.body.id;
    await owner('POST', `/api/owner/accounts/${custId}/block`, { blocked: true });
    await owner('POST', `/api/owner/accounts/${custId}/block`, { blocked: false });
    await owner('POST', `/api/owner/accounts/${custId}/password`, { password: 'gupta-pass-2' });
    const log = (await owner('GET', '/api/owner/log')).body.log;
    expect(log.map((l: { action: string }) => l.action)).toEqual([
      'Password changed',
      'Unblocked',
      'Blocked',
      'Account created',
    ]);
    expect(log[3]).toMatchObject({
      byEmail: 'boss@example.com',
      accountEmail: 'gupta@example.com',
      details: 'Gupta Tyres, valid till 2027-03-31',
    });
    // Customers can't read it.
    const cust = client();
    await cust('POST', '/api/auth/sign-in/email', {
      email: 'gupta@example.com',
      password: 'gupta-pass-2',
    });
    expect((await cust('GET', '/api/owner/log')).status).toBe(403);
  });

  test('two-step login: turned on with the password and a first code', async () => {
    const wrong = await owner('POST', '/api/auth/two-factor/enable', { password: 'nope-nope-1' });
    expect(wrong.status).toBe(400);
    const r = await owner('POST', '/api/auth/two-factor/enable', { password: 'boss-pass-1' });
    expect(r.status).toBe(200);
    totpSecret = new URL(r.body.totpURI).searchParams.get('secret')!;
    backup = r.body.backupCodes;
    expect(backup.length).toBeGreaterThan(5);
    const ok = await owner('POST', '/api/auth/two-factor/verify-totp', { code: totp(totpSecret) });
    expect(ok.status).toBe(200);
    const list = (await owner('GET', '/api/owner/accounts')).body.accounts;
    expect(list.find((a: { owner: boolean }) => a.owner).twoFactor).toBe(true);
  });

  test('signing in then needs the code; a wrong one is refused, a backup code works', async () => {
    const b = client();
    const first = await b('POST', '/api/auth/sign-in/email', {
      email: 'boss@example.com',
      password: 'boss-pass-1',
    });
    expect(first.body.twoFactorRedirect).toBe(true);
    // Not signed in yet.
    expect((await b('GET', '/api/owner/log')).status).toBe(401);
    expect(
      (await b('POST', '/api/auth/two-factor/verify-totp', { code: '000000' })).status,
    ).not.toBe(200);
    expect(
      (await b('POST', '/api/auth/two-factor/verify-totp', { code: totp(totpSecret) })).status,
    ).toBe(200);
    expect((await b('GET', '/api/owner/log')).status).toBe(200);

    const c = client();
    await c('POST', '/api/auth/sign-in/email', {
      email: 'boss@example.com',
      password: 'boss-pass-1',
    });
    expect(
      (await c('POST', '/api/auth/two-factor/verify-backup-code', { code: backup[0] })).status,
    ).toBe(200);
    expect((await c('GET', '/api/owner/log')).status).toBe(200);
  });
});
