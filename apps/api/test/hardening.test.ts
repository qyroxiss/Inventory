// Pre-launch security review fixes (2026-11-15), through HTTP.
import { beforeAll, describe, expect, test } from 'vitest';
import { createAccountAuth } from '@qi/auth';
import { verifyPassword } from '@qi/core';
import { openDatabase, type Db } from '@qi/db';
import { createApp } from '../src/app.ts';

const BASE = 'http://localhost:3000';
const secret = 'test-secret-test-secret-test-secret';
let db: Db;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  ({ db } = await openDatabase());
  app = createApp({
    db,
    secret,
    ownerEmails: ['boss@example.com'],
    trustedOrigins: [BASE],
    accountAuth: createAccountAuth(db, {
      secret,
      baseURL: BASE,
      trustedOrigins: [BASE],
      ownerEmails: ['boss@example.com'],
    }),
  });
});

const post = (path: string, body: unknown, origin = BASE, ip = '203.0.113.7') =>
  app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, 'x-forwarded-for': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('Hardening', () => {
  test('a fourth sign-in try within 10 seconds is refused (429)', async () => {
    const bad = { email: 'nobody@example.com', password: 'wrong-pass-1' };
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await post('/api/auth/sign-in/email', bad)).status);
    expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
    expect(codes[3]).toBe(429);
  });

  test('a change posted from another site is refused', async () => {
    const r = await post('/api/companies', { compName: 'X' }, 'https://evil.example');
    expect(r.status).toBe(403);
  });

  test('an oversized request is refused before it is read', async () => {
    const r = await post('/api/companies', 'x'.repeat(3 * 1024 * 1024));
    expect(r.status).toBe(413);
  });

  test('the health check answers without signing in', async () => {
    const r = await app.request(`${BASE}/api/health`);
    expect(r.status).toBe(200);
  });

  test('a stored hash asking for billions of rounds is refused at once', async () => {
    const started = Date.now();
    expect(await verifyPassword('x', 'pbkdf2$2000000000$AAAA$AAAA')).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
