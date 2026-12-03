// The HTTP app. Mounted by src/server.ts (cloud / local dev) and, in Phase 7, by apps/desktop.
//
// Two login layers (docs/ARCHITECTURE.md §3.7):
//   1. account  — better-auth at /api/auth/*  (cloud only; desktop is always account 'local')
//   2. book     — MDA's login at /api/book/*, kept in a signed cookie per browser

import { zValidator } from '@hono/zod-validator';
import {
  accountBlockedMessage,
  createCustomerAccount,
  endAccountSessions,
  passwordLimits,
  setAccountPassword,
  type AccountAuth,
} from '@qi/auth';
import * as contract from '@qi/contract';
import {
  MISC_CITY_CODE_PREFIX,
  MISC_MASTER_KINDS,
  backupMessages,
  canEdit,
  canView,
  isAdminRole,
  expiryWarning,
  indiaToday,
  ownerMessages,
  PAYMENT_MODES,
  loginMessages,
  permissionMessages,
  partyStateCode,
  seriesMessages,
} from '@qi/core';
import { and, eq, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  accessFor,
  emailTaken,
  listAccounts,
  requireOwnerAccount,
  setAccountBlocked,
  setAccountValidTill,
  liveBookUser,
  createRole,
  deleteRole,
  listPermissions,
  renameRole,
  roleNames,
  saveRolePages,
  saveUserPages,
  previousYear,
  refreshOpenings,
  addMiscIfNew,
  bookLogin,
  changeBookPassword,
  createCompany,
  createGroup,
  createLedger,
  createSubGroup,
  createMiscMaster,
  createStockGroup,
  createStockSubGroup,
  createSaleType,
  createStockItem,
  balanceSheetReport,
  auditLogFilters,
  createBookUser,
  deleteBookUser,
  exportBackup,
  listAuditLog,
  listBookUsers,
  listSeries,
  restoreBackup,
  summarizeBackup,
  updateBookUser,
  updateSeries,
  companyDecimals,
  getCompany,
  setCompanyDecimals,
  companyPreferences,
  billForReturn,
  cancelReturn,
  listReturns,
  nextReturnNo,
  returnDoc,
  returnForPrint,
  returnableBills,
  saveReturn,
  updateReturn,
  setCompanyPreferences,
  gstAudit,
  gstr1Report,
  gstr3bReport,
  hsnReport,
  itcReport,
  dayBook,
  ledgerStatementReport,
  ledgerStatementsReport,
  outstandingReport,
  purchaseRegister,
  trialBalanceReport,
  profitLossReport,
  salesRegister,
  stockRegister,
  stockSummary,
  cancelPurchase,
  cancelSale,
  listSales,
  nextSaleBillNo,
  saleBill,
  saleForPrint,
  saleLookups,
  saveSale,
  updateSale,
  cancelStockJournal,
  listStockJournals,
  nextStockJournalNo,
  saveStockJournal,
  stockInHand,
  stockShortfall,
  stockJournalLinesOf,
  updateStockJournal,
  listPurchases,
  nextPurchaseBillNo,
  purchaseBill,
  purchaseForPrint,
  purchaseLookups,
  savePurchase,
  updatePurchase,
  cancelVoucher,
  listVouchers,
  nextVoucherNo,
  saveVoucher,
  updateVoucher,
  voucherForPrint,
  voucherLinesOf,
  createYear,
  deleteCompany,
  deleteGroup,
  deleteLedger,
  deleteSubGroup,
  deleteYear,
  getDashboard,
  importMda,
  listAllGroups,
  listGroups,
  listLedgers,
  listMisc,
  listSubGroups,
  listMiscMaster,
  listStockGroups,
  listStockSubGroups,
  listSaleTypes,
  listStockItems,
  removeMiscMaster,
  removeStockGroup,
  removeStockSubGroup,
  removeSaleType,
  removeStockItem,
  updateCompany,
  updateGroup,
  updateLedger,
  updateSubGroup,
  updateMiscMaster,
  updateStockGroup,
  updateStockSubGroup,
  updateSaleType,
  updateStockItem,
  listBookIndex,
  listCompanies,
  listYears,
  listOwnerLog,
  logOwner,
  accountLoginIds,
  assertCompanyRoom,
  assertLoginRoom,
  createPlan,
  customerDetails,
  deletePayment,
  deletePlan,
  givePlan,
  linkLogin,
  listPayments,
  listPlans,
  mainAccountId,
  ownerDashboard,
  removeLogin,
  renewAccount,
  setArchived,
  setLimits,
  setProfile,
  supportBookLogin,
  updatePlan,
  cancelClaim,
  claimDoc,
  claimFile,
  claimLookups,
  deleteUnsoldSerials,
  listClaims,
  openingSerials,
  receiveClaim,
  saveClaim,
  serialHistory,
  serialStatus,
  serialsInStock,
  undoReceiveClaim,
  unsoldSerialCount,
  updateClaim,
  type BookSession,
} from '@qi/services';
import { bodyLimit } from 'hono/body-limit';
import { Hono, type Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { type ZodType, z } from 'zod';
import { ruleFor } from './access.ts';

export type AppOptions = {
  db: Db;
  /** The site's own addresses. When given, a change (POST, PUT, DELETE) to /api/* from any other
   *  Origin is refused, so another site can't make a signed-in browser post here. */
  trustedOrigins?: string[];
  /** Signs the book-session cookie. */
  secret: string;
  /** Cloud: the better-auth instance. Omit for desktop, where the account is always 'local'. */
  accountAuth?: AccountAuth;
  /** Send cookies with the Secure flag (true behind HTTPS). */
  secureCookies?: boolean;
  /** The software owner's emails (OWNER_EMAILS): they alone open the Owner Panel. */
  ownerEmails?: string[];
};

type Env = {
  Variables: {
    accountId: string;
    accountEmail: string;
    /** Super Admin viewing a customer's account (login as customer, 2026-12-02). */
    viewingAs: string | null;
  };
};

const BOOK_COOKIE = 'qi_book';
/** `support`: opened by the Super Admin while viewing the customer, without the password. */
type StoredBook = BookSession & { accountId: string; support?: boolean };
/** Login as customer (2026-12-02): the customer the Super Admin is viewing, signed. */
const AS_COOKIE = 'qi_as';

/** `:kind` (and `:code`) of /api/misc-masters: 'unit', 'godown' or 'salesExec'; else a 404. */
const params = <T extends z.ZodRawShape>(shape: T) =>
  zValidator('param', z.object(shape), (result, c) => {
    if (!result.success) return c.json({ message: 'Not found' }, 404);
  });
const kindParam = params({ kind: z.enum(MISC_MASTER_KINDS) });
const kindCodeParam = params({ kind: z.enum(MISC_MASTER_KINDS), code: z.string() });

/** Who is posting and the open year, for the posting gate. */
const postingContext = (book: BookSession) => ({
  bookId: book.bookId,
  userName: book.userName,
  fyFrom: book.fyFrom,
  fyTo: book.fyTo,
  financialYearLabel: book.financialYearLabel,
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A report's From–To (yyyy-MM-dd). */
const period = z.object({ from: isoDate, to: isoDate });

const json = <T extends ZodType>(schema: T) =>
  zValidator('json', schema, (result, c) => {
    if (!result.success) return c.json({ message: 'Invalid request' }, 400);
  });

/** Super Admin plans (2026-12-02). */
const planInput = z.object({
  name: z.string().trim().min(1).max(60),
  months: z.number().int().min(1).max(120),
  price: z.number().min(0).max(1e9),
  maxCompanies: z.number().int().min(1).max(9999).nullable(),
  maxLogins: z.number().int().min(1).max(999).nullable(),
});
const planText = (p: z.infer<typeof planInput>) =>
  `${p.name.trim()}: ${p.months} months, ₹${p.price}, companies ${p.maxCompanies ?? 'no limit'}, logins ${p.maxLogins ?? 'no limit'}`;

const tooBig = (c: Context) => c.json({ message: 'The file or form is too large to send.' }, 413);
const bodyLimitSmall = bodyLimit({ maxSize: 2 * 1024 * 1024, onError: tooBig });
const importLimit = bodyLimit({ maxSize: 50 * 1024 * 1024, onError: tooBig });
const claimLimit = bodyLimit({ maxSize: 4 * 1024 * 1024, onError: tooBig });

export function createApp(opts: AppOptions) {
  const { db, secret, accountAuth } = opts;
  const owners = (opts.ownerEmails ?? []).map((e) => e.toLowerCase());
  const isOwner = (email: string) => owners.includes(email.toLowerCase());

  // The signed-in book user, checked against the database once per request (liveBookUser):
  // a deleted or deactivated user, or a deleted year or company, is signed out at once, and
  // the role, name and forced password change are always the current ones, never the cookie's.
  const checked = new WeakMap<Request, Promise<StoredBook | null>>();
  const readBook = (c: Context<Env>): Promise<StoredBook | null> => {
    let p = checked.get(c.req.raw);
    if (!p) {
      p = (async () => {
        const raw = await getSignedCookie(c, secret, BOOK_COOKIE);
        if (!raw) return null;
        let book: StoredBook;
        try {
          book = JSON.parse(raw) as StoredBook;
        } catch {
          return null;
        }
        if (book.accountId !== c.get('accountId')) return null;
        const live = await liveBookUser(db, book.accountId, book);
        if (!live) return null;
        return { ...book, ...live, ...(book.support ? { mustChangePassword: false } : {}) };
      })();
      checked.set(c.req.raw, p);
    }
    return p;
  };

  const writeBook = (c: Context<Env>, book: StoredBook) =>
    setSignedCookie(c, BOOK_COOKIE, JSON.stringify(book), secret, {
      path: '/api',
      httpOnly: true,
      sameSite: 'Lax',
      secure: opts.secureCookies ?? false,
    });

  const app = new Hono<Env>()
    .onError((err, c) => {
      if (err instanceof UserError) {
        return c.json({ message: err.message, fieldErrors: err.fieldErrors }, 422);
      }
      // A unique key taken by someone else at the same moment (Postgres 23505): say so, rather
      // than a bare "something went wrong" (2026-11-15).
      const e = err as { code?: string; cause?: { code?: string } };
      if ((e.code ?? e.cause?.code) === '23505')
        return c.json(
          { message: 'Someone saved the same record at the same moment. Please save again.' },
          409,
        );
      console.error(err);
      return c.json({ message: 'Something went wrong. Please try again.' }, 500);
    })

    .get('/healthz', (c) => c.json({ ok: true }))
    // For an uptime monitor (2026-11-15): reachable under /api on Vercel, and it asks the
    // database too, so a dead database shows as down (503), not as up.
    .get('/api/health', async (c) => {
      try {
        await db.execute(sql`select 1`);
        return c.json({ ok: true, database: 'ok' });
      } catch {
        return c.json({ ok: false, database: 'unavailable' }, 503);
      }
    })

    // ── Layer 1: account ────────────────────────────────────────────────────────
    .on(['GET', 'POST'], '/api/auth/*', (c) =>
      accountAuth ? accountAuth.handler(c.req.raw) : c.json({ message: 'Not available' }, 404),
    )

    // Before signing in: may the owner still create their own account? (Owner Panel: public
    // sign-up is closed; the owner signs up once, then creates everyone else's accounts.)
    .get('/api/setup', async (c) => {
      if (!accountAuth || !owners.length) return c.json({ ownerSignUp: false });
      let made = false;
      for (const e of owners) if (await emailTaken(db, e)) made = true;
      return c.json({ ownerSignUp: !made });
    })

    // Request size: imports carry a whole company, everything else is small (security review,
    // 2026-11-15). Then: a change must come from the site's own pages.
    .use('/api/*', async (c, next) => {
      const big = c.req.path.startsWith('/api/import/');
      // A claim carries the old bill's scan (up to 1.5 MB).
      const claim = c.req.path.startsWith('/api/claims');
      return (big ? importLimit : claim ? claimLimit : bodyLimitSmall)(c, next);
    })
    .use('/api/*', async (c, next) => {
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
      const origin = c.req.header('origin');
      if (write && origin && opts.trustedOrigins && !opts.trustedOrigins.includes(origin))
        return c.json({ message: 'This request is not allowed from another site.' }, 403);
      return next();
    })
    .use('/api/*', async (c, next) => {
      if (
        c.req.path.startsWith('/api/auth/') ||
        c.req.path === '/api/setup' ||
        c.req.path === '/api/health'
      )
        return next();
      c.set('viewingAs', null);
      if (!accountAuth) {
        c.set('accountId', 'local');
        c.set('accountEmail', '');
        return next();
      }
      const session = await accountAuth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ message: 'Please sign in to your account.' }, 401);
      c.set('accountEmail', session.user.email);
      if (isOwner(session.user.email)) {
        // Viewing a customer: their companies, while the Owner Panel stays the owner's.
        const as = await getSignedCookie(c, secret, AS_COOKIE);
        const [cust] = as
          ? await db
              .select({
                id: schema.user.id,
                customerId: schema.user.customerId,
                email: schema.user.email,
              })
              .from(schema.user)
              .where(eq(schema.user.id, as))
          : [];
        if (cust && !cust.customerId && !isOwner(cust.email)) {
          c.set('accountId', cust.id);
          c.set('viewingAs', cust.id);
        } else c.set('accountId', session.user.id);
        return next();
      }
      // Blocked, archived or past its valid-till date: shut out at once, not just at the next
      // sign-in. An extra login opens its customer's companies (2026-12-02).
      const why = await accountBlockedMessage(db, { id: session.user.id });
      if (why) return c.json({ message: why }, 401);
      c.set('accountId', await mainAccountId(db, session.user.id));
      return next();
    })

    // ── A forced password change comes first: nothing else until it's done. ─────────
    .use('/api/*', async (c, next) => {
      const open = [
        '/api/book/login',
        '/api/book/me',
        '/api/book/change-password',
        '/api/book/logout',
      ];
      if (open.includes(c.req.path) || !c.req.path.startsWith('/api/')) return next();
      if (c.req.path.startsWith('/api/auth/') || c.req.path.startsWith('/api/owner/'))
        return next();
      const book = await readBook(c);
      if (book?.mustChangePassword) return c.json({ message: loginMessages.changeRequired }, 403);
      return next();
    })

    // ── Role Permissions: is this page open to the signed-in user? (access.ts) ────
    .use('/api/*', async (c, next) => {
      const rule = await ruleFor({
        method: c.req.method,
        path: c.req.path,
        query: (k) => c.req.query(k),
        body: async () => {
          const b: unknown = await c.req.json().catch(() => ({}));
          return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
        },
        voucherType: async (id) => {
          const book = await readBook(c);
          if (!book || !/^[0-9a-f-]{36}$/i.test(id)) return null;
          const [v] = await db
            .select({ t: schema.vouchers.vchrType })
            .from(schema.vouchers)
            .where(and(eq(schema.vouchers.bookId, book.bookId), eq(schema.vouchers.id, id)));
          return v?.t ?? null;
        },
      });
      if (!rule) return next();
      const book = await readBook(c);
      if (!book) return next(); // the route itself answers "Not logged in to a book."
      const access = await accessFor(db, book.bookId, book.userName);
      const ok = (test: (p: string) => boolean) => rule.pages.some(test);
      if (!ok((p) => canView(access, p)))
        return c.json({ message: permissionMessages.noAccess }, 403);
      if (rule.need === 'full' && !ok((p) => canEdit(access, p)))
        return c.json({ message: permissionMessages.viewOnly }, 403);
      return next();
    })

    .get('/api/account', async (c) => {
      const owner = isOwner(c.get('accountEmail'));
      const as = c.get('viewingAs');
      let viewing: { id: string; name: string; email: string } | null = null;
      let warning: string | null = null;
      if (accountAuth && (as || !owner)) {
        const [u] = await db
          .select({
            id: schema.user.id,
            name: schema.user.name,
            email: schema.user.email,
            validTill: schema.user.validTill,
          })
          .from(schema.user)
          .where(eq(schema.user.id, c.get('accountId')));
        if (u && as) viewing = { id: u.id, name: u.name, email: u.email };
        // The customer's own warning, 7 days before the end (2026-12-02).
        if (u && !as) warning = expiryWarning(u.validTill, indiaToday());
      }
      return c.json({ accountId: c.get('accountId'), owner, viewing, warning });
    })

    // ── Owner Panel (added 2026-11-13): the software owner manages every account ──────
    .use('/api/owner/*', async (c, next) => {
      if (!accountAuth || !isOwner(c.get('accountEmail')))
        return c.json({ message: ownerMessages.notOwner }, 403);
      return next();
    })
    .get('/api/owner/accounts', async (c) =>
      c.json({ accounts: await listAccounts(db, owners), ...(await passwordLimits(accountAuth!)) }),
    )
    .post(
      '/api/owner/accounts',
      json(
        z.object({
          name: z.string().trim().min(1),
          email: z.string().trim().email(),
          password: z.string().min(1),
          validTill: isoDate.nullable().optional(),
          planId: z.number().int().nullable().optional(),
          phone: z.string().max(40).optional(),
        }),
      ),
      async (c) => {
        const v = c.req.valid('json');
        const lim = await passwordLimits(accountAuth!);
        if (v.password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        if (await emailTaken(db, v.email))
          throw new UserError(ownerMessages.emailTaken, { email: ownerMessages.emailTaken });
        const id = await createCustomerAccount(accountAuth!, v);
        if (v.validTill) await setAccountValidTill(db, owners, id, v.validTill);
        const plan = v.planId ? await givePlan(db, id, v.planId) : null;
        if (v.phone?.trim())
          await db.update(schema.user).set({ phone: v.phone.trim() }).where(eq(schema.user.id, id));
        await logOwner(
          db,
          c.get('accountEmail'),
          'Account created',
          id,
          `${v.name.trim()}${plan ? `, plan ${plan.name}` : ''}${v.validTill ? `, valid till ${v.validTill}` : ''}`,
        );
        return c.json({ id }, 201);
      },
    )
    .post(
      '/api/owner/accounts/:id/password',
      json(z.object({ password: z.string().min(1) })),
      async (c) => {
        const id = c.req.param('id');
        const { password } = c.req.valid('json');
        await requireOwnerAccount(db, id);
        const lim = await passwordLimits(accountAuth!);
        if (password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        await setAccountPassword(accountAuth!, id, password);
        await logOwner(db, c.get('accountEmail'), 'Password changed', id);
        return c.json({ ok: true });
      },
    )
    .post('/api/owner/accounts/:id/block', json(z.object({ blocked: z.boolean() })), async (c) => {
      const id = c.req.param('id');
      const { blocked } = c.req.valid('json');
      await setAccountBlocked(db, owners, id, blocked);
      if (blocked) await endAccountSessions(accountAuth!, ...(await accountLoginIds(db, id)));
      await logOwner(db, c.get('accountEmail'), blocked ? 'Blocked' : 'Unblocked', id);
      return c.json({ ok: true });
    })
    .post(
      '/api/owner/accounts/:id/valid-till',
      json(z.object({ validTill: isoDate.nullable() })),
      async (c) => {
        const { validTill } = c.req.valid('json');
        await setAccountValidTill(db, owners, c.req.param('id'), validTill);
        await logOwner(
          db,
          c.get('accountEmail'),
          'Valid Till changed',
          c.req.param('id'),
          validTill ? `to ${validTill}` : 'no limit',
        );
        return c.json({ ok: true });
      },
    )
    .get('/api/owner/log', async (c) => c.json({ log: await listOwnerLog(db) }))

    // ── Super Admin, steps 2–4 (2026-12-02) ─────────────────────────────────────
    .get('/api/owner/dashboard', async (c) => c.json(await ownerDashboard(db, owners)))
    .get('/api/owner/accounts/:id', async (c) =>
      c.json(await customerDetails(db, owners, c.req.param('id'))),
    )
    .put(
      '/api/owner/accounts/:id/profile',
      json(
        z.object({
          name: z.string().trim().min(1).max(120),
          phone: z.string().max(40),
          address: z.string().max(400),
          gstin: z.string().max(20),
          notes: z.string().max(2000),
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        await setProfile(db, owners, id, c.req.valid('json'));
        await logOwner(db, c.get('accountEmail'), 'Profile changed', id);
        return c.json({ ok: true });
      },
    )
    .put(
      '/api/owner/accounts/:id/limits',
      json(
        z.object({
          maxCompanies: z.number().int().min(1).max(9999).nullable(),
          maxLogins: z.number().int().min(1).max(999).nullable(),
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        const l = c.req.valid('json');
        await setLimits(db, owners, id, l);
        const n = (v: number | null) => (v == null ? 'no limit' : String(v));
        await logOwner(
          db,
          c.get('accountEmail'),
          'Limits changed',
          id,
          `companies ${n(l.maxCompanies)}, logins ${n(l.maxLogins)}`,
        );
        return c.json({ ok: true });
      },
    )
    .post(
      '/api/owner/accounts/:id/renew',
      json(
        z.object({
          planId: z.number().int().nullable(),
          months: z.number().int().min(0).max(120),
          amount: z.number().min(0).max(1e9),
          mode: z.enum(PAYMENT_MODES),
          paidOn: isoDate,
          reference: z.string().max(100),
          note: z.string().max(500),
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        const v = c.req.valid('json');
        const r = await renewAccount(db, owners, id, v, c.get('accountEmail'));
        await logOwner(
          db,
          c.get('accountEmail'),
          v.months ? 'Renewed' : 'Payment recorded',
          id,
          `₹${v.amount} ${v.mode}${r.planName ? `, ${r.planName}` : ''}${v.months ? `, ${v.months} months, valid till ${r.validTill}` : ''}`,
        );
        return c.json({ validTill: r.validTill });
      },
    )
    .post(
      '/api/owner/accounts/:id/logins',
      json(
        z.object({
          name: z.string().trim().min(1),
          email: z.string().trim().email(),
          password: z.string().min(1),
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        const v = c.req.valid('json');
        await assertLoginRoom(db, owners, id);
        const lim = await passwordLimits(accountAuth!);
        if (v.password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        if (await emailTaken(db, v.email))
          throw new UserError(ownerMessages.emailTaken, { email: ownerMessages.emailTaken });
        const loginId = await createCustomerAccount(accountAuth!, v);
        await linkLogin(db, loginId, id);
        await logOwner(db, c.get('accountEmail'), 'Login added', id, v.email.trim().toLowerCase());
        return c.json({ id: loginId }, 201);
      },
    )
    .delete('/api/owner/accounts/:id/logins/:loginId', async (c) => {
      const id = c.req.param('id');
      const email = await removeLogin(db, id, c.req.param('loginId'));
      await logOwner(db, c.get('accountEmail'), 'Login removed', id, email);
      return c.json({ ok: true });
    })
    .post('/api/owner/accounts/:id/logout', async (c) => {
      const id = c.req.param('id');
      await requireOwnerAccount(db, id);
      await endAccountSessions(accountAuth!, ...(await accountLoginIds(db, id)));
      await logOwner(db, c.get('accountEmail'), 'Force logout', id);
      return c.json({ ok: true });
    })
    .post(
      '/api/owner/accounts/:id/archive',
      json(z.object({ archived: z.boolean() })),
      async (c) => {
        const id = c.req.param('id');
        const { archived } = c.req.valid('json');
        await setArchived(db, owners, id, archived);
        if (archived) await endAccountSessions(accountAuth!, ...(await accountLoginIds(db, id)));
        await logOwner(db, c.get('accountEmail'), archived ? 'Archived' : 'Restored', id);
        return c.json({ ok: true });
      },
    )
    .get('/api/owner/accounts/:id/companies/:companyId/backup', async (c) => {
      const id = c.req.param('id');
      await requireOwnerAccount(db, id);
      const backup = await exportBackup(db, id, c.req.param('companyId'));
      const summary = summarizeBackup(backup);
      await logOwner(db, c.get('accountEmail'), 'Backup taken', id, summary.companyName);
      return c.json({ backup, summary });
    })
    // Login as customer: the Super Admin sees the customer's companies until Exit.
    .post('/api/owner/accounts/:id/view', async (c) => {
      const id = c.req.param('id');
      const [u] = await db
        .select({ email: schema.user.email, customerId: schema.user.customerId })
        .from(schema.user)
        .where(eq(schema.user.id, id));
      if (!u || u.customerId || isOwner(u.email)) throw new UserError(ownerMessages.notCustomer);
      await setSignedCookie(c, AS_COOKIE, id, secret, {
        path: '/api',
        httpOnly: true,
        sameSite: 'Lax',
        secure: opts.secureCookies ?? false,
      });
      deleteCookie(c, BOOK_COOKIE, { path: '/api' });
      await logOwner(db, c.get('accountEmail'), 'Logged in as customer', id);
      return c.json({ ok: true });
    })
    .post('/api/owner/view/end', async (c) => {
      const as = c.get('viewingAs');
      deleteCookie(c, AS_COOKIE, { path: '/api' });
      deleteCookie(c, BOOK_COOKIE, { path: '/api' });
      if (as) await logOwner(db, c.get('accountEmail'), 'Left customer view', as);
      return c.json({ ok: true });
    })
    .get('/api/owner/plans', async (c) => c.json({ plans: await listPlans(db) }))
    .post('/api/owner/plans', json(planInput), async (c) => {
      const v = c.req.valid('json');
      const id = await createPlan(db, v);
      await logOwner(db, c.get('accountEmail'), 'Plan added', null, planText(v));
      return c.json({ id }, 201);
    })
    .put('/api/owner/plans/:planId', json(planInput), async (c) => {
      const v = c.req.valid('json');
      await updatePlan(db, Number(c.req.param('planId')), v);
      await logOwner(db, c.get('accountEmail'), 'Plan changed', null, planText(v));
      return c.json({ ok: true });
    })
    .delete('/api/owner/plans/:planId', async (c) => {
      const name = await deletePlan(db, Number(c.req.param('planId')));
      await logOwner(db, c.get('accountEmail'), 'Plan deleted', null, name);
      return c.json({ ok: true });
    })
    .get('/api/owner/payments', async (c) =>
      c.json({
        payments: await listPayments(db, {
          from: c.req.query('from') || undefined,
          to: c.req.query('to') || undefined,
        }),
      }),
    )
    .delete('/api/owner/payments/:paymentId', async (c) => {
      const p = await deletePayment(db, Number(c.req.param('paymentId')));
      await logOwner(
        db,
        c.get('accountEmail'),
        'Payment deleted',
        p.accountId,
        `₹${Number(p.amount)} ${p.mode} of ${p.paidOn}`,
      );
      return c.json({ ok: true });
    })
    // Two-step login turned on or off (better-auth did it; this keeps the record).
    .post('/api/owner/log/two-factor', json(z.object({ enabled: z.boolean() })), async (c) => {
      const on = c.req.valid('json').enabled;
      await logOwner(
        db,
        c.get('accountEmail'),
        on ? 'Two-step login on' : 'Two-step login off',
        null,
      );
      return c.json({ ok: true });
    })

    // ── Company & year registry (the screen before MDA's login) ─────────────────
    .get('/api/book-index', async (c) => c.json(await listBookIndex(db, c.get('accountId'))))
    .get('/api/companies', async (c) => c.json(await listCompanies(db, c.get('accountId'))))
    .post('/api/companies', json(contract.companyCreate), async (c) => {
      if (accountAuth) await assertCompanyRoom(db, c.get('accountId'));
      return c.json(await createCompany(db, c.get('accountId'), c.req.valid('json')), 201);
    })
    .put('/api/companies/:companyId', json(contract.companyCreate), async (c) =>
      c.json(
        await updateCompany(db, c.get('accountId'), c.req.param('companyId'), c.req.valid('json')),
      ),
    )
    .delete('/api/companies/:companyId', async (c) => {
      await deleteCompany(db, c.get('accountId'), c.req.param('companyId'));
      return c.json({ ok: true });
    })
    .delete('/api/years/:yearId', async (c) => {
      await deleteYear(db, c.get('accountId'), c.req.param('yearId'));
      return c.json({ ok: true });
    })
    .get('/api/companies/:companyId/years', async (c) =>
      c.json(await listYears(db, c.get('accountId'), c.req.param('companyId'))),
    )
    .post('/api/companies/:companyId/years', json(contract.yearCreate), async (c) =>
      c.json(
        await createYear(db, c.get('accountId'), c.req.param('companyId'), c.req.valid('json')),
        201,
      ),
    )
    .post('/api/import/mda', json(contract.mdaImport), async (c) => {
      const v = c.req.valid('json');
      if (accountAuth)
        await assertCompanyRoom(
          db,
          c.get('accountId'),
          v.companies.map((x) => String(x.company.CompCode ?? '').trim()).filter(Boolean),
        );
      return c.json(await importMda(db, c.get('accountId'), v), 201);
    })
    .post('/api/import/backup', json(contract.backupRestore), async (c) => {
      const v = c.req.valid('json');
      if (accountAuth) {
        const code = String((v as { company?: { compCode?: unknown } }).company?.compCode ?? '');
        await assertCompanyRoom(db, c.get('accountId'), code ? [code] : undefined);
      }
      return c.json(await restoreBackup(db, c.get('accountId'), v), 201);
    })

    // ── Layer 2: book login (MDA's login) ───────────────────────────────────────
    .post('/api/book/login', json(contract.bookLogin), async (c) => {
      let book: BookSession;
      try {
        book = await bookLogin(db, c.get('accountId'), c.req.valid('json'));
      } catch (err) {
        if (err instanceof UserError) throw err;
        console.error(err);
        return c.json({ message: loginMessages.failed }, 500);
      }
      await writeBook(c, { ...book, accountId: c.get('accountId') });
      return c.json(book);
    })
    // Super Admin viewing a customer: open a year as its Admin, without the password.
    .post('/api/book/support-login', json(z.object({ yearId: z.string() })), async (c) => {
      if (!c.get('viewingAs')) return c.json({ message: ownerMessages.notOwner }, 403);
      const book = await supportBookLogin(
        db,
        c.get('accountId'),
        c.req.valid('json').yearId,
        c.get('accountEmail'),
      );
      await writeBook(c, { ...book, accountId: c.get('accountId'), support: true });
      await logOwner(
        db,
        c.get('accountEmail'),
        'Opened customer company',
        c.get('accountId'),
        `${book.companyName}, ${book.yearName}`,
      );
      return c.json(book);
    })
    .get('/api/book/me', async (c) => {
      const book = await readBook(c);
      return book ? c.json(book) : c.json({ message: 'Not logged in to a book.' }, 401);
    })
    .post('/api/book/change-password', json(contract.changePassword), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await changeBookPassword(db, book, c.req.valid('json'));
      const updated = { ...book, mustChangePassword: false };
      await writeBook(c, updated);
      return c.json(updated);
    })
    /** The signed-in user's level on every page, for the menu and the screens' buttons. */
    .get('/api/book/access', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ pages: await accessFor(db, book.bookId, book.userName) });
    })
    .get('/api/dashboard', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await getDashboard(db, book));
    })

    // ── Masters (book-scoped) ────────────────────────────────────────────────────
    .get('/api/groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listGroups(db, book.bookId));
    })
    .post('/api/groups', json(contract.groupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createGroup(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/groups/:grpCode', json(contract.groupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateGroup(db, book.bookId, c.req.param('grpCode'), c.req.valid('json')),
      );
    })
    .delete('/api/groups/:grpCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteGroup(db, book.bookId, c.req.param('grpCode'));
      return c.json({ ok: true });
    })
    .get('/api/sub-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSubGroups(db, book.bookId));
    })
    .post('/api/sub-groups', json(contract.subGroupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createSubGroup(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/sub-groups/:grpCode', json(contract.subGroupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateSubGroup(db, book.bookId, c.req.param('grpCode'), c.req.valid('json')),
      );
    })
    .delete('/api/sub-groups/:grpCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteSubGroup(db, book.bookId, c.req.param('grpCode'));
      return c.json({ ok: true });
    })

    .get('/api/groups/all', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listAllGroups(db, book.bookId));
    })
    .get('/api/ledgers', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listLedgers(db, book.bookId));
    })
    .post('/api/ledgers', json(contract.ledgerCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createLedger(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/ledgers/:accCode', json(contract.ledgerCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateLedger(db, book.bookId, c.req.param('accCode'), c.req.valid('json')),
      );
    })
    .delete('/api/ledgers/:accCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteLedger(db, book.bookId, c.req.param('accCode'));
      return c.json({ ok: true });
    })

    // ── Unit Master, Godown, Sales Executive (Misc_Master rows) ──────────────────
    .get('/api/misc-masters/:kind', kindParam, async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listMiscMaster(db, book.bookId, c.req.valid('param').kind));
    })
    .post('/api/misc-masters/:kind', kindParam, json(contract.miscMasterSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind } = c.req.valid('param');
      return c.json(await createMiscMaster(db, book.bookId, kind, c.req.valid('json')), 201);
    })
    .put(
      '/api/misc-masters/:kind/:code',
      kindCodeParam,
      json(contract.miscMasterSave),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { kind, code } = c.req.valid('param');
        return c.json(await updateMiscMaster(db, book.bookId, kind, code, c.req.valid('json')));
      },
    )
    .delete('/api/misc-masters/:kind/:code', kindCodeParam, async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, code } = c.req.valid('param');
      await removeMiscMaster(db, book.bookId, kind, code);
      return c.json({ ok: true });
    })

    // ── Stock Group (Misc_Master rows of type 'StockGroup') ──────────────────────
    .get('/api/stock-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockGroups(db, book.bookId));
    })
    .post('/api/stock-groups', json(contract.stockGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockGroup(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/stock-groups/:code', json(contract.stockGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockGroup(db, book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/stock-groups/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockGroup(db, book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Stock Sub Group ──
    .get('/api/stock-sub-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockSubGroups(db, book.bookId));
    })
    .post('/api/stock-sub-groups', json(contract.stockSubGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockSubGroup(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/stock-sub-groups/:code', json(contract.stockSubGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockSubGroup(db, book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/stock-sub-groups/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockSubGroup(db, book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Sale Type Master ──
    .get('/api/sale-types', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSaleTypes(db, book.bookId));
    })
    .post('/api/sale-types', json(contract.saleTypeSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createSaleType(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/sale-types/:code', json(contract.saleTypeSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateSaleType(db, book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/sale-types/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeSaleType(db, book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Stock Item (Part_Master) ──
    .get('/api/stock-items', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockItems(db, book.bookId));
    })
    .post('/api/stock-items', json(contract.stockItemSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockItem(db, book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/stock-items/:code', json(contract.stockItemSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockItem(db, book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .get('/api/stock-items/:code/serials', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ serials: await openingSerials(db, book.bookId, c.req.param('code')) });
    })

    // ── The Add check (2026-12-03): beyond the stock in hand? Allow Negative Stock skips it. ──
    .post('/api/stock/check', json(contract.stockCheck), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ message: await stockShortfall(db, book.bookId, c.req.valid('json')) });
    })

    // ── Serial numbers (2026-12-02) ──
    .get(
      '/api/serials/in-stock',
      zValidator('query', z.object({ item: z.string().optional(), godown: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json(
          await serialsInStock(db, book.bookId, { partCode: q.item, godown: q.godown }),
        );
      },
    )
    .get('/api/serials/status', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await serialStatus(db, book.bookId));
    })
    .get(
      '/api/serials/history',
      zValidator('query', z.object({ serial: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const s = c.req.valid('query').serial.replace(/\s+/g, '').toUpperCase();
        return c.json(await serialHistory(db, book.bookId, s));
      },
    )

    // ── Tyre Claim (2026-12-02) ──
    .get('/api/claims', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listClaims(db, book.bookId));
    })
    .get('/api/claims/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await claimLookups(db, book.bookId));
    })
    .get('/api/claims/doc', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ claim: await claimDoc(db, book.bookId, c.req.valid('query').no) });
    })
    .get('/api/claims/file', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ file: await claimFile(db, book.bookId, c.req.valid('query').no) });
    })
    .post('/api/claims', json(contract.claimSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const ctx = { ...postingContext(book), companyStateCode: book.companyStateCode };
      return c.json(await saveClaim(db, ctx, c.req.valid('json')), 201);
    })
    .put('/api/claims', json(contract.claimSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const ctx = { ...postingContext(book), companyStateCode: book.companyStateCode };
      return c.json(await updateClaim(db, ctx, c.req.valid('json')));
    })
    .post('/api/claims/cancel', json(z.object({ claimNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelClaim(db, postingContext(book), c.req.valid('json').claimNo);
      return c.json({ ok: true });
    })
    .post('/api/claims/receive', json(contract.claimReceipt), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { claimNo, ...r } = c.req.valid('json');
      await receiveClaim(db, postingContext(book), claimNo, r);
      return c.json({ ok: true });
    })
    .post('/api/claims/undo-receive', json(z.object({ claimNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await undoReceiveClaim(db, postingContext(book), c.req.valid('json').claimNo);
      return c.json({ ok: true });
    })
    .delete('/api/stock-items/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockItem(db, book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Accounting Vouchers (posting_service.dart) ──────────────────────────────
    .get(
      '/api/vouchers',
      zValidator('query', z.object({ types: z.string(), cancelled: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { types, cancelled } = c.req.valid('query');
        return c.json(
          await listVouchers(db, book.bookId, types.split(',').filter(Boolean), cancelled === '1'),
        );
      },
    )
    .get('/api/vouchers/next', zValidator('query', z.object({ type: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ vchrNo: await nextVoucherNo(db, book.bookId, c.req.valid('query').type) });
    })
    .get(
      '/api/vouchers/print',
      zValidator(
        'query',
        z.object({
          no: z.string(),
          kind: z.enum(['receipt', 'payment', 'journal', 'debit', 'credit']),
        }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { no, kind } = c.req.valid('query');
        const [types, side] = (
          {
            receipt: [['RCP', 'BNK'], 'cr'],
            payment: [['PAY', 'BPAY'], 'dr'],
            journal: [['JNL'], null],
            debit: [['DRN'], 'dr'],
            credit: [['CRN'], 'cr'],
          } as const
        )[kind];
        const v = await voucherForPrint(db, book.bookId, no.trim(), [...types], side);
        return c.json({ voucher: v });
      },
    )
    .get('/api/vouchers/:id/lines', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await voucherLinesOf(db, book.bookId, c.req.param('id')));
    })
    .post('/api/vouchers', json(contract.voucherSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveVoucher(db, postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/vouchers/:id', json(contract.voucherUpdate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateVoucher(db, postingContext(book), c.req.param('id'), c.req.valid('json')),
      );
    })
    .post('/api/vouchers/:id/cancel', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelVoucher(db, postingContext(book), c.req.param('id'));
      return c.json({ ok: true });
    })

    // ── Purchase Invoice (purchase_service.dart) ────────────────────────────────
    // Bill numbers travel in the query or body, never the path: a series prefix may hold '/'.
    .get('/api/purchases', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listPurchases(db, book.bookId));
    })
    .get('/api/purchases/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        ...(await purchaseLookups(db, book.bookId)),
        billNo: await nextPurchaseBillNo(db, book.bookId),
        companyStateCode: book.companyStateCode,
      });
    })
    .get('/api/purchases/next', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ billNo: await nextPurchaseBillNo(db, book.bookId) });
    })
    .get('/api/purchases/bill', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ bill: await purchaseBill(db, book.bookId, c.req.valid('query').no) });
    })
    .get('/api/purchases/print', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ invoice: await purchaseForPrint(db, book.bookId, c.req.valid('query').no) });
    })
    .post('/api/purchases', json(contract.purchaseSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await savePurchase(db, postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/purchases', json(contract.purchaseSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await updatePurchase(db, postingContext(book), c.req.valid('json')));
    })
    .post('/api/purchases/cancel', json(z.object({ billNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelPurchase(db, postingContext(book), c.req.valid('json').billNo);
      return c.json({ ok: true });
    })

    // ── Purchase Return / Sales Return (added 2026-11-09) ───────────────────────
    // `kind` is PRT or SRT; numbers travel in the query or body, never the path.
    .get(
      '/api/returns',
      zValidator('query', z.object({ kind: contract.returnKind })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await listReturns(db, book.bookId, c.req.valid('query').kind));
      },
    )
    .get(
      '/api/returns/setup',
      zValidator('query', z.object({ kind: contract.returnKind })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { kind } = c.req.valid('query');
        return c.json({
          bills: await returnableBills(db, book.bookId, kind),
          returnNo: await nextReturnNo(db, book.bookId, kind),
        });
      },
    )
    .get(
      '/api/returns/bill',
      zValidator(
        'query',
        z.object({ kind: contract.returnKind, no: z.string(), except: z.string().optional() }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json({ bill: await billForReturn(db, book.bookId, q.kind, q.no, q.except) });
      },
    )
    .get(
      '/api/returns/doc',
      zValidator('query', z.object({ kind: contract.returnKind, no: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json({ doc: await returnDoc(db, book.bookId, q.kind, q.no) });
      },
    )
    .get(
      '/api/returns/print',
      zValidator('query', z.object({ kind: contract.returnKind, no: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json({ note: await returnForPrint(db, book.bookId, q.kind, q.no) });
      },
    )
    .post('/api/returns', json(contract.returnSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, ...input } = c.req.valid('json');
      return c.json(await saveReturn(db, postingContext(book), kind, input), 201);
    })
    .put('/api/returns', json(contract.returnSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, ...input } = c.req.valid('json');
      return c.json(await updateReturn(db, postingContext(book), kind, input));
    })
    .post(
      '/api/returns/cancel',
      json(z.object({ kind: contract.returnKind, returnNo: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { kind, returnNo } = c.req.valid('json');
        await cancelReturn(db, postingContext(book), kind, returnNo);
        return c.json({ ok: true });
      },
    )

    // ── Sales Invoice (sale_service.dart) ────────────────────────────────────────
    .get('/api/sales', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSales(db, book.bookId));
    })
    .get('/api/sales/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        ...(await saleLookups(db, book.bookId)),
        companyStateCode: book.companyStateCode,
      });
    })
    .get(
      '/api/sales/next',
      zValidator('query', z.object({ prefix: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json({
          billNo: await nextSaleBillNo(db, book.bookId, c.req.valid('query').prefix),
        });
      },
    )
    .get('/api/sales/bill', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ bill: await saleBill(db, book.bookId, c.req.valid('query').no) });
    })
    .get('/api/sales/print', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ invoice: await saleForPrint(db, book.bookId, c.req.valid('query').no) });
    })
    .post('/api/sales', json(contract.saleSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveSale(db, postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/sales', json(contract.saleSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await updateSale(db, postingContext(book), c.req.valid('json')));
    })
    .post('/api/sales/cancel', json(z.object({ billNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelSale(db, postingContext(book), c.req.valid('json').billNo);
      return c.json({ ok: true });
    })

    // ── Stock Journal (not built in MDA; docs/design/TRANSACTIONS.md) ───────────
    .get('/api/stock-journals', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockJournals(db, book.bookId));
    })
    .get('/api/stock-journals/next', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ vchrNo: await nextStockJournalNo(db, book.bookId) });
    })
    .get(
      '/api/stock-journals/in-hand',
      zValidator('query', z.object({ item: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const code = c.req.valid('query').item;
        return c.json({ qty: (await stockInHand(db, book.bookId, [code])).get(code) ?? 0 });
      },
    )
    .get('/api/stock-journals/:id/lines', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await stockJournalLinesOf(db, book.bookId, c.req.param('id')));
    })
    .post('/api/stock-journals', json(contract.stockJournalSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveStockJournal(db, postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/stock-journals/:id', json(contract.stockJournalSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockJournal(db, postingContext(book), c.req.param('id'), c.req.valid('json')),
      );
    })
    .post('/api/stock-journals/:id/cancel', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelStockJournal(db, postingContext(book), c.req.param('id'));
      return c.json({ ok: true });
    })

    // ── Reports (docs/design/REPORTS.md) ────────────────────────────────────────
    .get(
      '/api/reports/stock-summary',
      zValidator(
        'query',
        period.extend({
          godown: z.string().optional(),
          // How stock is valued (2026-11-10): Opening Rate, Average, FIFO or MRP.
          method: z.enum(['opening', 'average', 'fifo', 'mrp']).optional(),
        }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await stockSummary(db, book.bookId, c.req.valid('query')));
      },
    )
    .get(
      '/api/reports/stock-register',
      zValidator(
        'query',
        period.extend({
          show: z.enum(['all', 'purchase', 'sales']).default('all'),
          // Comma-separated item codes; none means every item.
          items: z.string().optional(),
        }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { items, ...q } = c.req.valid('query');
        const codes = items ? items.split(',').filter(Boolean) : undefined;
        return c.json(await stockRegister(db, book.bookId, { ...q, codes }));
      },
    )
    .get(
      '/api/reports/day-book',
      zValidator('query', period.extend({ cancelled: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json(await dayBook(db, book.bookId, { ...q, cancelled: q.cancelled === '1' }));
      },
    )
    .get(
      '/api/reports/sales-register',
      zValidator('query', period.extend({ cancelled: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json(
          await salesRegister(db, book.bookId, { ...q, cancelled: q.cancelled === '1' }),
        );
      },
    )
    .get('/api/reports/profit-loss', zValidator('query', z.object({ to: isoDate })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await profitLossReport(db, book.bookId, c.req.valid('query').to));
    })
    .get(
      '/api/reports/balance-sheet',
      zValidator('query', z.object({ to: isoDate })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await balanceSheetReport(db, book.bookId, c.req.valid('query').to));
      },
    )
    .get(
      '/api/reports/ledger-statement',
      zValidator('query', period.extend({ acc: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { acc, ...p } = c.req.valid('query');
        return c.json({ statement: await ledgerStatementReport(db, book.bookId, acc, p) });
      },
    )
    // Several ledgers at once: the ones listed, or every ledger (or party) in use.
    .get(
      '/api/reports/ledger-statements',
      zValidator(
        'query',
        period.extend({ accs: z.string().optional(), parties: z.enum(['1']).optional() }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { accs, parties, ...p } = c.req.valid('query');
        const sel = { accs: accs ? accs.split(',') : [], parties: parties === '1' };
        return c.json({ statements: await ledgerStatementsReport(db, book.bookId, sel, p) });
      },
    )
    .get(
      '/api/reports/trial-balance',
      zValidator('query', z.object({ to: isoDate, from: isoDate.optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { to, from } = c.req.valid('query');
        return c.json(await trialBalanceReport(db, book.bookId, to, from));
      },
    )
    .get(
      '/api/reports/purchase-register',
      zValidator('query', period.extend({ cancelled: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json(
          await purchaseRegister(db, book.bookId, { ...q, cancelled: q.cancelled === '1' }),
        );
      },
    )
    .get('/api/reports/outstanding', zValidator('query', z.object({ to: isoDate })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await outstandingReport(db, book.bookId, c.req.valid('query').to));
    })

    // ── GST Reports (docs/design/GST-REPORTS.md) ────────────────────────────────
    .get('/api/gst/gstr1', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr1Report(db, book, c.req.valid('query')));
    })
    .get('/api/gst/gstr3b', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr3bReport(db, book, c.req.valid('query')));
    })
    .get(
      '/api/gst/hsn',
      zValidator('query', period.extend({ side: z.enum(['out', 'in']) })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await hsnReport(db, book, c.req.valid('query')));
      },
    )
    .get('/api/gst/itc', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await itcReport(db, book, c.req.valid('query')));
    })
    .get('/api/gst/audit', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstAudit(db, book, c.req.valid('query')));
    })

    // ── Tools (docs/design/TOOLS.md) ────────────────────────────────────────────
    .get('/api/users', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listBookUsers(db, book.bookId));
    })
    .post('/api/users', json(contract.bookUserSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createBookUser(db, book, c.req.valid('json')), 201);
    })
    .put('/api/users/:code', json(contract.bookUserSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await updateBookUser(db, book, c.req.param('code'), c.req.valid('json')));
    })
    .delete('/api/users/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteBookUser(db, book, c.req.param('code'));
      return c.json({ ok: true });
    })
    // ── Role Permissions (Admin only; the rules are in services permissions.ts) ──
    .get('/api/permissions', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listPermissions(db, book));
    })
    .get('/api/roles', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await roleNames(db, book.bookId));
    })
    .post('/api/permissions/roles', json(contract.roleCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await createRole(db, book, c.req.valid('json'));
      return c.json({ ok: true }, 201);
    })
    .put('/api/permissions/roles/:name', json(contract.rolePagesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await saveRolePages(db, book, c.req.param('name'), c.req.valid('json').pages);
      return c.json({ ok: true });
    })
    .put('/api/permissions/roles/:name/rename', json(contract.roleRename), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await renameRole(db, book, c.req.param('name'), c.req.valid('json').name);
      return c.json({ ok: true });
    })
    .delete('/api/permissions/roles/:name', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteRole(db, book, c.req.param('name'));
      return c.json({ ok: true });
    })
    .put('/api/permissions/users/:code', json(contract.userPagesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await saveUserPages(db, book, c.req.param('code'), c.req.valid('json').pages);
      return c.json({ ok: true });
    })
    // ── Opening balances from the year before (services carry-forward.ts) ───────
    .get('/api/settings/openings', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const prev = await previousYear(db, book.yearId);
      return c.json({ previousYear: prev?.yearName ?? null });
    })
    .post('/api/settings/refresh-openings', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await refreshOpenings(db, book));
    })
    .get('/api/settings/company', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ company: await getCompany(db, book.accountId, book.companyId) });
    })
    .put('/api/settings/company', json(contract.companyCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      const company = await updateCompany(db, book.accountId, book.companyId, c.req.valid('json'));
      // The open book shows the company's name and decides GST by its state: keep both current.
      await writeBook(c, {
        ...book,
        companyName: company.compName,
        companyStateCode: partyStateCode(company.stateCode, company.gstin, company.state),
      });
      return c.json(company);
    })
    // Billing by Serial No.: how many unsold serial numbers stand in the way of turning it off,
    // and deleting them (Admin).
    .get('/api/settings/serials', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ unsold: await unsoldSerialCount(db, book.companyId) });
    })
    .post('/api/settings/serials/delete-unsold', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json({ deleted: await deleteUnsoldSerials(db, book.companyId) });
    })
    .get('/api/settings/decimals', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await companyDecimals(db, book.companyId));
    })
    .put('/api/settings/decimals', json(contract.decimalsSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json(await setCompanyDecimals(db, book.companyId, c.req.valid('json')));
    })
    .get('/api/settings/preferences', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await companyPreferences(db, book.companyId));
    })
    .put('/api/settings/preferences', json(contract.preferencesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json(await setCompanyPreferences(db, book.companyId, c.req.valid('json')));
    })
    .get('/api/settings/series', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSeries(db, book.bookId));
    })
    .put('/api/settings/series/:type', json(contract.seriesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await updateSeries(db, book, c.req.param('type'), c.req.valid('json'));
      return c.json({ ok: true });
    })
    .get('/api/backup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(backupMessages.adminOnly);
      const backup = await exportBackup(db, book.accountId, book.companyId);
      return c.json({ backup, summary: summarizeBackup(backup) });
    })
    .get(
      '/api/logs',
      zValidator(
        'query',
        period.extend({ user: z.string().optional(), action: z.string().optional() }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await listAuditLog(db, book.bookId, c.req.valid('query')));
      },
    )
    .get('/api/logs/filters', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await auditLogFilters(db, book.bookId));
    })

    // ── Misc lists (City today; Unit/Godown/Stock Group/Sale Type share this later) ─────────────
    .get(
      '/api/misc-list',
      zValidator('query', z.object({ type: z.string() }), (result, c) => {
        if (!result.success) return c.json({ message: 'Invalid request' }, 400);
      }),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await listMisc(db, book.bookId, c.req.valid('query').type));
      },
    )
    .post('/api/misc-list', json(contract.miscListAdd), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { type, name } = c.req.valid('json');
      const stored = await addMiscIfNew(db, book.bookId, type, MISC_CITY_CODE_PREFIX, name);
      return c.json({ name: stored }, 201);
    })

    .post('/api/book/logout', (c) => {
      deleteCookie(c, BOOK_COOKIE, { path: '/api' });
      return c.json({ ok: true });
    });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
