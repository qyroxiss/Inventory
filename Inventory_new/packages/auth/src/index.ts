// @qi/auth — the account login (layer 1, web/mobile only). See docs/ARCHITECTURE.md §3.7.
// The book login (layer 2, MDA's own login) lives in @qi/services/book-auth.
//
// Owner Panel (added 2026-11-13): public sign-up is closed. Only an owner email (OWNER_EMAILS)
// may sign itself up; every other account is created by the owner from the Owner Panel. A
// blocked or expired account can't sign in.

import { accountStatus, indiaToday, isoToDmy, ownerMessages } from '@qi/core';
import { eq, schema, type Db } from '@qi/db';
import { betterAuth } from 'better-auth';
import { twoFactor } from 'better-auth/plugins';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';

export type AccountAuthOptions = {
  /** Secret used to sign account session cookies. */
  secret: string;
  /** Public origin of the API, e.g. https://inventory.example.com */
  baseURL: string;
  trustedOrigins?: string[];
  /** The software owner's emails (lower case). Only these may sign themselves up. */
  ownerEmails?: string[];
  /** The sign-in rate limit; on unless turned off (tests that sign in many times quickly). */
  rateLimit?: boolean;
};

const statusCols = {
  blocked: schema.user.blocked,
  validTill: schema.user.validTill,
  archived: schema.user.archived,
  customerId: schema.user.customerId,
};

/** Why an account may not sign in now, or null when it may. An extra login of a customer
 *  (2026-12-02) is shut out by its own block and by its customer's block, expiry or archive. */
export async function accountBlockedMessage(db: Db, by: { email?: string; id?: string }) {
  const [u] = await db
    .select(statusCols)
    .from(schema.user)
    .where(
      by.id ? eq(schema.user.id, by.id) : eq(schema.user.email, (by.email ?? '').toLowerCase()),
    );
  if (!u) return null;
  let main = u;
  if (u.customerId) {
    if (u.blocked) return ownerMessages.blocked;
    const [m] = await db
      .select(statusCols)
      .from(schema.user)
      .where(eq(schema.user.id, u.customerId));
    if (!m) return ownerMessages.blocked;
    main = m;
  }
  const status = accountStatus(main, indiaToday());
  if (status === 'archived') return ownerMessages.archived;
  if (status === 'blocked') return ownerMessages.blocked;
  if (status === 'expired') return ownerMessages.expired(isoToDmy(main.validTill!));
  return null;
}

export function createAccountAuth(db: Db, opts: AccountAuthOptions) {
  const owners = new Set((opts.ownerEmails ?? []).map((e) => e.toLowerCase()));
  // Kept on the login itself (2026-12-27): the session's own date is gone after a logout.
  const signedIn = async (s: { userId: string; updatedAt: Date }) => {
    await db
      .update(schema.user)
      .set({ lastSignIn: s.updatedAt })
      .where(eq(schema.user.id, s.userId));
  };
  return betterAuth({
    secret: opts.secret,
    baseURL: opts.baseURL,
    basePath: '/api/auth',
    trustedOrigins: opts.trustedOrigins ?? [],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
        twoFactor: schema.twoFactor,
      },
    }),
    // Two-step login (2026-12-02): after the password, a code from an authenticator app (or a
    // backup code), for accounts that turned it on: the Super Admin's, from the Owner Panel.
    plugins: [twoFactor({ issuer: 'Q Inventory' })],
    emailAndPassword: { enabled: true },
    databaseHooks: {
      session: { create: { after: signedIn }, update: { after: signedIn } },
    },
    // Always on (better-auth only turns it on when NODE_ENV is production), and counted in the
    // database so every instance shares it: 100 requests a minute per address, sign-in and
    // sign-up 3 per 10 seconds (security review, 2026-11-15).
    rateLimit: {
      enabled: opts.rateLimit ?? true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 10, max: 3 },
        '/sign-up/email': { window: 10, max: 3 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? '')
          .trim()
          .toLowerCase();
        // Sign-up from a browser: owners only. The Owner Panel creates accounts from the
        // server itself (no request), which is let through.
        if (ctx.path === '/sign-up/email' && ctx.request && !owners.has(email))
          throw new APIError('FORBIDDEN', { message: ownerMessages.signUpClosed });
        if (ctx.path === '/sign-in/email') {
          const why = await accountBlockedMessage(db, { email });
          if (why) throw new APIError('FORBIDDEN', { message: why });
        }
      }),
    },
  });
}

export type AccountAuth = ReturnType<typeof createAccountAuth>;

/** Owner Panel: a new email-and-password account. Returns its id. */
export async function createCustomerAccount(
  auth: AccountAuth,
  db: Db,
  v: { name: string; email: string; password: string },
) {
  const res = await auth.api.signUpEmail({
    body: { name: v.name.trim(), email: v.email.trim().toLowerCase(), password: v.password },
  });
  // Sign-up signs the new account in; the owner isn't that account, so drop the session.
  const ctx = await auth.$context;
  await ctx.internalAdapter.deleteUserSessions(res.user.id);
  await db.update(schema.user).set({ lastSignIn: null }).where(eq(schema.user.id, res.user.id));
  return res.user.id;
}

/** Owner Panel: a new password; the account is signed out everywhere. */
export async function setAccountPassword(auth: AccountAuth, userId: string, password: string) {
  const ctx = await auth.$context;
  await ctx.internalAdapter.updatePassword(userId, await ctx.password.hash(password));
  await ctx.internalAdapter.deleteUserSessions(userId);
}

/** Signs accounts out everywhere (on blocking one, archiving, or Force Logout). */
export async function endAccountSessions(auth: AccountAuth, ...userIds: string[]) {
  const ctx = await auth.$context;
  for (const id of userIds) await ctx.internalAdapter.deleteUserSessions(id);
}

/** The password length better-auth accepts. */
export async function passwordLimits(auth: AccountAuth) {
  return (await auth.$context).password.config;
}
