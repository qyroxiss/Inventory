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
  deleteMessages,
  isAdminRole,
  expiryWarning,
  indiaToday,
  industryLabel,
  INDUSTRY_KEYS,
  ownerMessages,
  PAYMENT_MODES,
  loginMessages,
  permissionMessages,
  partyStateCode,
  seriesMessages,
} from '@qi/core';
import { FolderUnavailable, and, eq, schema, sql, type CustomerFolders, type Db } from '@qi/db';
import {
  FULL_BACKUP,
  UserError,
  accessFor,
  emailTaken,
  listAccounts,
  requireOwnerAccount,
  setAccountBlocked,
  setAccountFolder,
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
  deleteAccount,
  deleteCustomerCompany,
  deleteDocuments,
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
  gstr9Report,
  bankAccounts,
  bankReconciliation,
  createStockItems,
  gstr1Portal,
  gstr3bPortal,
  rememberBillNames,
  removeSupplierFormat,
  saveBankDates,
  saveSupplierFormat,
  supplierFormat,
  saveGstr9,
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
  setStockItemBarcode,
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
  accountFolder,
  accountIndustry,
  accountLoginIds,
  assertCompanyRoom,
  assertLoginRoom,
  createPlan,
  customerDetails,
  deletePayment,
  deletePlan,
  givePlan,
  getOwnerSettings,
  linkLogin,
  listPayments,
  listPlans,
  mainAccountId,
  noticeOf,
  ownerDashboard,
  removeLogin,
  renewAccount,
  setArchived,
  setIndustry,
  saveOwnerSettings,
  setLimits,
  setLoginEmail,
  setProfile,
  setTrial,
  supportBookLogin,
  supportOf,
  updatePayment,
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
  /** The database's main folder (`public`): logins, plans, payments. */
  db: Db;
  /** Gives every new customer a folder of its own (packages/db/src/customers.ts). Without it
   *  (desktop, and tests of other things) everything stays in `db`. */
  folders?: CustomerFolders;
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
  /** Which version this server runs and since when, for the Owner Panel's Settings. */
  version?: ServerVersion;
};

export type ServerVersion = { version: string; startedAt: string };

type Env = {
  Variables: {
    /** The folder with this account's companies and books. Not set for the Owner Panel. */
    db: Db;
    accountId: string;
    accountEmail: string;
    /** Whose login this is: an extra login's own, not its customer's. */
    loginId: string;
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

/** The money side of a payment (2026-12-27: with what was agreed, so a balance is known). */
const money = z.number().min(0).max(1e9);
const paymentFields = {
  amount: money,
  mode: z.enum(PAYMENT_MODES),
  paidOn: isoDate,
  reference: z.string().max(100),
  note: z.string().max(500),
};

const tooBig = (c: Context) => c.json({ message: 'The file or form is too large to send.' }, 413);
const bodyLimitSmall = bodyLimit({ maxSize: 2 * 1024 * 1024, onError: tooBig });
const importLimit = bodyLimit({ maxSize: 50 * 1024 * 1024, onError: tooBig });
const claimLimit = bodyLimit({ maxSize: 4 * 1024 * 1024, onError: tooBig });

export function createApp(opts: AppOptions) {
  // Named so that nothing reaches for the main folder by habit: a customer's companies and
  // books are always read through c.get('db').
  const { db: mainDb, folders, secret, accountAuth } = opts;
  const owners = (opts.ownerEmails ?? []).map((e) => e.toLowerCase());
  const isOwner = (email: string) => owners.includes(email.toLowerCase());

  /** The folder with an account's companies: its own, or the main one for older accounts. */
  const booksOf = async (accountId: string): Promise<Db> => {
    const folder = accountAuth ? await accountFolder(mainDb, accountId) : null;
    if (!folder) return mainDb;
    if (!folders) throw new FolderUnavailable(folder, 'customer folders are not set up');
    return folders.open(folder);
  };
  const booksFor = async (c: Context<Env>): Promise<Db> => {
    const had = c.get('db') as Db | undefined;
    if (had) return had;
    const db = await booksOf(c.get('accountId'));
    c.set('db', db);
    return db;
  };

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
        const live = await liveBookUser(await booksFor(c), book.accountId, book);
        if (!live) return null;
        return { ...book, ...live, ...(book.support ? { mustChangePassword: false } : {}) };
      })();
      checked.set(c.req.raw, p);
    }
    return p;
  };

  /** A new customer and a folder of its own (2026-12-24): both are made, or neither is. */
  const newCustomer = async (v: { name: string; email: string; password: string }) => {
    if (!folders) return createCustomerAccount(accountAuth!, mainDb, v);
    const made = await folders.create(v.name).catch((e: unknown) => {
      console.error(`No folder for ${v.name}`, e);
      throw new UserError(ownerMessages.folderFailed);
    });
    let id: string | undefined;
    try {
      id = await createCustomerAccount(accountAuth!, mainDb, v);
      await setAccountFolder(mainDb, id, made.folder);
      return id;
    } catch (e) {
      if (id) await mainDb.delete(schema.user).where(eq(schema.user.id, id));
      await made.undo().catch((x: unknown) => console.error(`Could not remove ${made.folder}`, x));
      throw e;
    }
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
      if (err instanceof FolderUnavailable) {
        console.error(err);
        return c.json({ message: ownerMessages.dataUnavailable }, 503);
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
        await mainDb.execute(sql`select 1`);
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
      if (!accountAuth) return c.json({ ownerSignUp: false, support: null });
      let made = !owners.length;
      for (const e of owners) if (await emailTaken(mainDb, e)) made = true;
      // Whom to call when they can't sign in (2026-12-27).
      const support = supportOf(await getOwnerSettings(mainDb));
      return c.json({ ownerSignUp: !made, support });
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
      if (c.req.path.startsWith('/api/auth/') || ['/api/setup', '/api/health'].includes(c.req.path))
        return next();
      c.set('viewingAs', null);
      if (!accountAuth) {
        c.set('accountId', 'local');
        c.set('accountEmail', '');
        c.set('loginId', 'local');
        return next();
      }
      const session = await accountAuth.api.getSession({ headers: c.req.raw.headers });
      if (!session) return c.json({ message: 'Please sign in to your account.' }, 401);
      c.set('accountEmail', session.user.email);
      c.set('loginId', session.user.id);
      if (isOwner(session.user.email)) {
        // Viewing a customer: their companies, while the Owner Panel stays the owner's.
        const as = await getSignedCookie(c, secret, AS_COOKIE);
        const [cust] = as
          ? await mainDb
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
      const why = await accountBlockedMessage(mainDb, { id: session.user.id });
      if (why) return c.json({ message: why }, 401);
      c.set('accountId', await mainAccountId(mainDb, session.user.id));
      return next();
    })

    // ── The customer's own folder (2026-12-24): everything below reads and writes only there.
    // The Owner Panel and the account itself live in the main folder, so they still open when
    // one customer's folder can't be. ─────────
    .use('/api/*', async (c, next) => {
      const p = c.req.path;
      const main =
        p.startsWith('/api/auth/') ||
        p.startsWith('/api/owner/') ||
        [
          '/api/setup',
          '/api/health',
          '/api/account',
          '/api/my-account',
          '/api/book/logout',
        ].includes(p);
      if (!main) await booksFor(c);
      return next();
    })

    // ── A forced password change comes first: nothing else until it's done. ─────────
    .use('/api/*', async (c, next) => {
      const open = [
        '/api/book/login',
        '/api/book/me',
        '/api/book/change-password',
        '/api/book/logout',
        '/api/my-account',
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
          const [v] = await c
            .get('db')
            .select({ t: schema.vouchers.vchrType })
            .from(schema.vouchers)
            .where(and(eq(schema.vouchers.bookId, book.bookId), eq(schema.vouchers.id, id)));
          return v?.t ?? null;
        },
      });
      if (!rule) return next();
      const book = await readBook(c);
      if (!book) return next(); // the route itself answers "Not logged in to a book."
      const access = await accessFor(c.get('db'), book.bookId, book.userName);
      const ok = (test: (p: string) => boolean) => rule.pages.some(test);
      if (!ok((p) => canView(access, p)))
        return c.json({ message: permissionMessages.noAccess }, 403);
      if (rule.need === 'full' && !ok((p) => canEdit(access, p)))
        return c.json({ message: permissionMessages.viewOnly }, 403);
      return next();
    })

    // My Account (2026-12-27): every login sees its plan and what is used, and may change its own
    // password there (better-auth's /api/auth/change-password).
    .get('/api/my-account', async (c) => {
      if (!accountAuth) return c.json({ message: 'Not available' }, 404);
      const id = c.get('accountId');
      const as = c.get('viewingAs');
      const [login] = await mainDb
        .select({ name: schema.user.name, email: schema.user.email })
        .from(schema.user)
        .where(eq(schema.user.id, as ?? c.get('loginId')));
      const [main] = await mainDb.select().from(schema.user).where(eq(schema.user.id, id));
      const [plan] = main?.planId
        ? await mainDb
            .select({ name: schema.ownerPlan.name })
            .from(schema.ownerPlan)
            .where(eq(schema.ownerPlan.id, main.planId))
        : [];
      const companies = await booksOf(id)
        .then(async (books) => (await listCompanies(books, id)).length)
        .catch((e: unknown) => {
          console.error(e);
          return null;
        });
      return c.json({
        name: login?.name ?? '',
        email: login?.email ?? '',
        /** The customer's main login, not an extra one. */
        main: !!as || c.get('loginId') === id,
        owner: isOwner(c.get('accountEmail')),
        viewing: !!as,
        customer: main?.name ?? '',
        planName: plan?.name ?? '',
        trial: main?.trial ?? false,
        validTill: main?.validTill ?? null,
        companies,
        maxCompanies: main?.maxCompanies ?? null,
        logins: (await accountLoginIds(mainDb, id)).length,
        maxLogins: main?.maxLogins ?? null,
        industry: await accountIndustry(mainDb, id),
        support: supportOf(await getOwnerSettings(mainDb)),
        ...(await passwordLimits(accountAuth)),
      });
    })

    .get('/api/account', async (c) => {
      const owner = isOwner(c.get('accountEmail'));
      const as = c.get('viewingAs');
      let viewing: { id: string; name: string; email: string } | null = null;
      let warning: string | null = null;
      if (accountAuth && (as || !owner)) {
        const [u] = await mainDb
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
      // Which industry's screens open for this account (2026-12-24).
      const industry = await accountIndustry(mainDb, c.get('accountId'));
      // The Super Admin's number and notice, for customers (2026-12-27).
      const settings = accountAuth && !owner ? await getOwnerSettings(mainDb) : null;
      return c.json({
        accountId: c.get('accountId'),
        owner,
        viewing,
        warning,
        industry,
        support: settings && supportOf(settings),
        notice: settings && noticeOf(settings),
      });
    })

    // ── Owner Panel (added 2026-11-13): the software owner manages every account ──────
    .use('/api/owner/*', async (c, next) => {
      if (!accountAuth || !isOwner(c.get('accountEmail')))
        return c.json({ message: ownerMessages.notOwner }, 403);
      return next();
    })
    .get('/api/owner/accounts', async (c) =>
      c.json({
        accounts: await listAccounts(mainDb, owners),
        ...(await passwordLimits(accountAuth!)),
      }),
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
          industry: z.enum(INDUSTRY_KEYS).optional(),
          /** Companies they may make; null = no limit, left out = the plan's (2026-12-26). */
          maxCompanies: z.number().int().min(1).max(9999).nullable().optional(),
          /** Trying it out (2026-12-27); the first renewal ends that. */
          trial: z.boolean().optional(),
        }),
      ),
      async (c) => {
        const v = c.req.valid('json');
        const lim = await passwordLimits(accountAuth!);
        if (v.password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        if (await emailTaken(mainDb, v.email))
          throw new UserError(ownerMessages.emailTaken, { email: ownerMessages.emailTaken });
        const id = await newCustomer(v);
        if (v.validTill) await setAccountValidTill(mainDb, owners, id, v.validTill);
        const plan = v.planId ? await givePlan(mainDb, id, v.planId) : null;
        if (v.maxCompanies !== undefined)
          await setLimits(mainDb, owners, id, {
            maxCompanies: v.maxCompanies,
            maxLogins: plan?.maxLogins ?? null,
          });
        if (v.industry) await setIndustry(mainDb, owners, id, v.industry);
        if (v.trial) await setTrial(mainDb, id, true);
        if (v.phone?.trim())
          await mainDb
            .update(schema.user)
            .set({ phone: v.phone.trim() })
            .where(eq(schema.user.id, id));
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Account created',
          id,
          `${v.name.trim()}${v.trial ? ', trial' : ''}${v.industry ? `, ${industryLabel(v.industry)}` : ''}${plan ? `, plan ${plan.name}` : ''}${v.maxCompanies === undefined ? '' : `, companies ${v.maxCompanies ?? 'no limit'}`}${v.validTill ? `, valid till ${v.validTill}` : ''}`,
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
        await requireOwnerAccount(mainDb, id);
        const lim = await passwordLimits(accountAuth!);
        if (password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        await setAccountPassword(accountAuth!, id, password);
        await logOwner(mainDb, c.get('accountEmail'), 'Password changed', id);
        return c.json({ ok: true });
      },
    )
    .post('/api/owner/accounts/:id/block', json(z.object({ blocked: z.boolean() })), async (c) => {
      const id = c.req.param('id');
      const { blocked } = c.req.valid('json');
      await setAccountBlocked(mainDb, owners, id, blocked);
      if (blocked) await endAccountSessions(accountAuth!, ...(await accountLoginIds(mainDb, id)));
      await logOwner(mainDb, c.get('accountEmail'), blocked ? 'Blocked' : 'Unblocked', id);
      return c.json({ ok: true });
    })
    .post(
      '/api/owner/accounts/:id/valid-till',
      json(z.object({ validTill: isoDate.nullable() })),
      async (c) => {
        const { validTill } = c.req.valid('json');
        await setAccountValidTill(mainDb, owners, c.req.param('id'), validTill);
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Valid Till changed',
          c.req.param('id'),
          validTill ? `to ${validTill}` : 'no limit',
        );
        return c.json({ ok: true });
      },
    )
    .post('/api/owner/accounts/:id/trial', json(z.object({ trial: z.boolean() })), async (c) => {
      const id = c.req.param('id');
      const { trial } = c.req.valid('json');
      await requireOwnerAccount(mainDb, id);
      await setTrial(mainDb, id, trial);
      await logOwner(mainDb, c.get('accountEmail'), trial ? 'Trial marked' : 'Trial ended', id);
      return c.json({ ok: true });
    })
    .get('/api/owner/log', async (c) => c.json({ log: await listOwnerLog(mainDb) }))

    // ── Super Admin, steps 2–4 (2026-12-02) ─────────────────────────────────────
    .get('/api/owner/dashboard', async (c) => c.json(await ownerDashboard(mainDb, owners)))
    .get('/api/owner/accounts/:id', async (c) => {
      const id = c.req.param('id');
      // The profile, plan and logins still open when the customer's folder can't be opened.
      const books = await booksOf(id).catch((e: unknown) => {
        console.error(e);
        return null;
      });
      return c.json(await customerDetails(mainDb, owners, id, books));
    })
    .put(
      '/api/owner/accounts/:id/profile',
      json(
        z.object({
          name: z.string().trim().min(1).max(120),
          phone: z.string().max(40),
          address: z.string().max(400),
          gstin: z.string().max(20),
          notes: z.string().max(2000),
          industry: z.enum(INDUSTRY_KEYS).optional(),
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        const { industry, ...profile } = c.req.valid('json');
        await setProfile(mainDb, owners, id, profile);
        const before = industry && (await setIndustry(mainDb, owners, id, industry));
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Profile changed',
          id,
          ...(industry && before !== industry ? [`industry ${industryLabel(industry)}`] : []),
        );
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
        await setLimits(mainDb, owners, id, l);
        const n = (v: number | null) => (v == null ? 'no limit' : String(v));
        await logOwner(
          mainDb,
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
          charged: money.optional(),
          ...paymentFields,
        }),
      ),
      async (c) => {
        const id = c.req.param('id');
        const v = c.req.valid('json');
        const r = await renewAccount(mainDb, owners, id, v, c.get('accountEmail'));
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          v.months ? 'Renewed' : 'Payment recorded',
          id,
          `₹${v.amount} ${v.mode}${v.charged !== undefined && v.charged !== v.amount && v.months ? ` of ₹${v.charged}` : ''}${r.planName ? `, ${r.planName}` : ''}${v.months ? `, ${v.months} months, valid till ${r.validTill}` : ''}`,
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
        await assertLoginRoom(mainDb, owners, id);
        const lim = await passwordLimits(accountAuth!);
        if (v.password.length < lim.minPasswordLength)
          throw new UserError('Password too short', { password: 'Password too short' });
        if (await emailTaken(mainDb, v.email))
          throw new UserError(ownerMessages.emailTaken, { email: ownerMessages.emailTaken });
        const loginId = await createCustomerAccount(accountAuth!, mainDb, v);
        await linkLogin(mainDb, loginId, id);
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Login added',
          id,
          v.email.trim().toLowerCase(),
        );
        return c.json({ id: loginId }, 201);
      },
    )
    .put(
      '/api/owner/accounts/:id/logins/:loginId/email',
      json(z.object({ email: z.string().trim().email().max(200) })),
      async (c) => {
        const id = c.req.param('id');
        const { email } = c.req.valid('json');
        const was = await setLoginEmail(mainDb, owners, id, c.req.param('loginId'), email);
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Login email changed',
          id,
          `${was} to ${email.toLowerCase()}`,
        );
        return c.json({ ok: true });
      },
    )
    .delete('/api/owner/accounts/:id/logins/:loginId', async (c) => {
      const id = c.req.param('id');
      const email = await removeLogin(mainDb, id, c.req.param('loginId'));
      await logOwner(mainDb, c.get('accountEmail'), 'Login removed', id, email);
      return c.json({ ok: true });
    })
    .post('/api/owner/accounts/:id/logout', async (c) => {
      const id = c.req.param('id');
      await requireOwnerAccount(mainDb, id);
      await endAccountSessions(accountAuth!, ...(await accountLoginIds(mainDb, id)));
      await logOwner(mainDb, c.get('accountEmail'), 'Force logout', id);
      return c.json({ ok: true });
    })
    .post(
      '/api/owner/accounts/:id/archive',
      json(z.object({ archived: z.boolean() })),
      async (c) => {
        const id = c.req.param('id');
        const { archived } = c.req.valid('json');
        await setArchived(mainDb, owners, id, archived);
        if (archived)
          await endAccountSessions(accountAuth!, ...(await accountLoginIds(mainDb, id)));
        await logOwner(mainDb, c.get('accountEmail'), archived ? 'Archived' : 'Restored', id);
        return c.json({ ok: true });
      },
    )
    // Gone for good, with every company (2026-12-26). The name is typed to be sure.
    .post(
      '/api/owner/accounts/:id/delete',
      json(z.object({ name: z.string().max(200) })),
      async (c) => {
        const id = c.req.param('id');
        const { name } = c.req.valid('json');
        await deleteAccount(mainDb, folders, owners, id, name, c.get('accountEmail'));
        // The Super Admin was looking at this very customer.
        if (c.get('viewingAs') === id) {
          deleteCookie(c, AS_COOKIE, { path: '/api' });
          deleteCookie(c, BOOK_COOKIE, { path: '/api' });
        }
        return c.json({ ok: true });
      },
    )
    // One company, deleted for the customer; its name is typed (2026-12-27).
    .post(
      '/api/owner/accounts/:id/companies/:companyId/delete',
      json(z.object({ name: z.string().max(200) })),
      async (c) => {
        const id = c.req.param('id');
        await requireOwnerAccount(mainDb, id);
        const name = await deleteCustomerCompany(
          await booksOf(id),
          id,
          c.req.param('companyId'),
          c.req.valid('json').name,
        );
        await logOwner(mainDb, c.get('accountEmail'), 'Company deleted', id, name);
        return c.json({ ok: true });
      },
    )
    // Every company of the customer (2026-12-27), each as Tools > Backup Data makes it.
    .get('/api/owner/accounts/:id/backup', async (c) => {
      const id = c.req.param('id');
      await requireOwnerAccount(mainDb, id);
      const books = await booksOf(id);
      const companies: { name: string; backup: Awaited<ReturnType<typeof exportBackup>> }[] = [];
      for (const co of await listCompanies(books, id))
        companies.push({ name: co.compName, backup: await exportBackup(books, id, co.id) });
      if (!companies.length) throw new UserError('This customer has no company yet.');
      await logOwner(
        mainDb,
        c.get('accountEmail'),
        FULL_BACKUP,
        id,
        companies.map((x) => x.name).join(', '),
      );
      return c.json({ companies });
    })
    .get('/api/owner/accounts/:id/companies/:companyId/backup', async (c) => {
      const id = c.req.param('id');
      await requireOwnerAccount(mainDb, id);
      const backup = await exportBackup(await booksOf(id), id, c.req.param('companyId'));
      const summary = summarizeBackup(backup);
      await logOwner(mainDb, c.get('accountEmail'), 'Backup taken', id, summary.companyName);
      return c.json({ backup, summary });
    })
    // Login as customer: the Super Admin sees the customer's companies until Exit.
    .post('/api/owner/accounts/:id/view', async (c) => {
      const id = c.req.param('id');
      const [u] = await mainDb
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
      await logOwner(mainDb, c.get('accountEmail'), 'Logged in as customer', id);
      return c.json({ ok: true });
    })
    .post('/api/owner/view/end', async (c) => {
      const as = c.get('viewingAs');
      deleteCookie(c, AS_COOKIE, { path: '/api' });
      deleteCookie(c, BOOK_COOKIE, { path: '/api' });
      if (as) await logOwner(mainDb, c.get('accountEmail'), 'Left customer view', as);
      return c.json({ ok: true });
    })
    .get('/api/owner/plans', async (c) => c.json({ plans: await listPlans(mainDb) }))
    .post('/api/owner/plans', json(planInput), async (c) => {
      const v = c.req.valid('json');
      const id = await createPlan(mainDb, v);
      await logOwner(mainDb, c.get('accountEmail'), 'Plan added', null, planText(v));
      return c.json({ id }, 201);
    })
    .put('/api/owner/plans/:planId', json(planInput), async (c) => {
      const v = c.req.valid('json');
      await updatePlan(mainDb, Number(c.req.param('planId')), v);
      await logOwner(mainDb, c.get('accountEmail'), 'Plan changed', null, planText(v));
      return c.json({ ok: true });
    })
    .delete('/api/owner/plans/:planId', async (c) => {
      const name = await deletePlan(mainDb, Number(c.req.param('planId')));
      await logOwner(mainDb, c.get('accountEmail'), 'Plan deleted', null, name);
      return c.json({ ok: true });
    })
    .get('/api/owner/payments', async (c) =>
      c.json({
        payments: await listPayments(mainDb, {
          from: c.req.query('from') || undefined,
          to: c.req.query('to') || undefined,
        }),
      }),
    )
    .put(
      '/api/owner/payments/:paymentId',
      json(z.object({ charged: money, ...paymentFields })),
      async (c) => {
        const v = c.req.valid('json');
        const was = await updatePayment(mainDb, Number(c.req.param('paymentId')), v);
        const text = (p: { amount: number | string; mode: string; paidOn: string }) =>
          `₹${Number(p.amount)} ${p.mode} of ${p.paidOn}`;
        await logOwner(
          mainDb,
          c.get('accountEmail'),
          'Payment changed',
          was.accountId,
          `${text(was)} to ${text(v)}`,
        );
        return c.json({ ok: true });
      },
    )
    .delete('/api/owner/payments/:paymentId', async (c) => {
      const p = await deletePayment(
        mainDb,
        Number(c.req.param('paymentId')),
        c.req.query('undo') === '1',
      );
      await logOwner(
        mainDb,
        c.get('accountEmail'),
        'Payment deleted',
        p.accountId,
        `₹${Number(p.amount)} ${p.mode} of ${p.paidOn}${p.undone ? `, valid till back to ${p.validTillBefore ?? 'no limit'}` : ''}`,
      );
      return c.json({ ok: true, validTill: p.undone ? p.validTillBefore : undefined });
    })
    // ── Settings (2026-12-27) ──────────────────────────────────────────────────────
    .get('/api/owner/settings', async (c) => c.json({ settings: await getOwnerSettings(mainDb) }))
    .put(
      '/api/owner/settings',
      json(
        z.object({
          supportName: z.string().max(80),
          supportPhone: z.string().max(40),
          businessName: z.string().max(120),
          businessAddress: z.string().max(400),
          businessGstin: z.string().max(20),
          upiId: z.string().max(100),
          notice: z.string().max(300),
          noticeTill: isoDate.nullable(),
        }),
      ),
      async (c) => {
        const was = await getOwnerSettings(mainDb);
        const now = await saveOwnerSettings(mainDb, c.req.valid('json'));
        const { notice, noticeTill, ...rest } = now;
        const by = c.get('accountEmail');
        if (notice !== was.notice || noticeTill !== was.noticeTill)
          await logOwner(
            mainDb,
            by,
            notice ? 'Notice to customers' : 'Notice removed',
            null,
            `${notice}${noticeTill ? ` (till ${noticeTill})` : ''}`,
          );
        if (Object.entries(rest).some(([k, v]) => was[k as keyof typeof rest] !== v))
          await logOwner(mainDb, by, 'Settings changed', null);
        return c.json({ settings: now });
      },
    )
    .get('/api/owner/version', (c) => c.json(opts.version ?? { version: '', startedAt: '' }))
    // Two-step login turned on or off (better-auth did it; this keeps the record).
    .post('/api/owner/log/two-factor', json(z.object({ enabled: z.boolean() })), async (c) => {
      const on = c.req.valid('json').enabled;
      await logOwner(
        mainDb,
        c.get('accountEmail'),
        on ? 'Two-step login on' : 'Two-step login off',
        null,
      );
      return c.json({ ok: true });
    })

    // ── Company & year registry (the screen before MDA's login) ─────────────────
    .get('/api/book-index', async (c) =>
      c.json(await listBookIndex(c.get('db'), c.get('accountId'))),
    )
    .get('/api/companies', async (c) =>
      c.json(await listCompanies(c.get('db'), c.get('accountId'))),
    )
    .post('/api/companies', json(contract.companyCreate), async (c) => {
      if (accountAuth) await assertCompanyRoom(mainDb, c.get('db'), c.get('accountId'));
      return c.json(await createCompany(c.get('db'), c.get('accountId'), c.req.valid('json')), 201);
    })
    .put('/api/companies/:companyId', json(contract.companyCreate), async (c) =>
      c.json(
        await updateCompany(
          c.get('db'),
          c.get('accountId'),
          c.req.param('companyId'),
          c.req.valid('json'),
        ),
      ),
    )
    .delete('/api/companies/:companyId', async (c) => {
      await deleteCompany(c.get('db'), c.get('accountId'), c.req.param('companyId'));
      return c.json({ ok: true });
    })
    .delete('/api/years/:yearId', async (c) => {
      await deleteYear(c.get('db'), c.get('accountId'), c.req.param('yearId'));
      return c.json({ ok: true });
    })
    .get('/api/companies/:companyId/years', async (c) =>
      c.json(await listYears(c.get('db'), c.get('accountId'), c.req.param('companyId'))),
    )
    .post('/api/companies/:companyId/years', json(contract.yearCreate), async (c) =>
      c.json(
        await createYear(
          c.get('db'),
          c.get('accountId'),
          c.req.param('companyId'),
          c.req.valid('json'),
        ),
        201,
      ),
    )
    .post('/api/import/mda', json(contract.mdaImport), async (c) => {
      const v = c.req.valid('json');
      if (accountAuth)
        await assertCompanyRoom(
          mainDb,
          c.get('db'),
          c.get('accountId'),
          v.companies.map((x) => String(x.company.CompCode ?? '').trim()).filter(Boolean),
        );
      return c.json(await importMda(c.get('db'), c.get('accountId'), v), 201);
    })
    .post('/api/import/backup', json(contract.backupRestore), async (c) => {
      const v = c.req.valid('json');
      if (accountAuth) {
        const code = String((v as { company?: { compCode?: unknown } }).company?.compCode ?? '');
        await assertCompanyRoom(mainDb, c.get('db'), c.get('accountId'), code ? [code] : undefined);
      }
      return c.json(await restoreBackup(c.get('db'), c.get('accountId'), v), 201);
    })

    // ── Layer 2: book login (MDA's login) ───────────────────────────────────────
    .post('/api/book/login', json(contract.bookLogin), async (c) => {
      let book: BookSession;
      try {
        book = await bookLogin(c.get('db'), c.get('accountId'), c.req.valid('json'));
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
        c.get('db'),
        c.get('accountId'),
        c.req.valid('json').yearId,
        c.get('accountEmail'),
      );
      await writeBook(c, { ...book, accountId: c.get('accountId'), support: true });
      await logOwner(
        mainDb,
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
      await changeBookPassword(c.get('db'), book, c.req.valid('json'));
      const updated = { ...book, mustChangePassword: false };
      await writeBook(c, updated);
      return c.json(updated);
    })
    /** The signed-in user's level on every page, for the menu and the screens' buttons. */
    .get('/api/book/access', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ pages: await accessFor(c.get('db'), book.bookId, book.userName) });
    })
    .get('/api/dashboard', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await getDashboard(c.get('db'), book));
    })

    // ── Masters (book-scoped) ────────────────────────────────────────────────────
    .get('/api/groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listGroups(c.get('db'), book.bookId));
    })
    .post('/api/groups', json(contract.groupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createGroup(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/groups/:grpCode', json(contract.groupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateGroup(c.get('db'), book.bookId, c.req.param('grpCode'), c.req.valid('json')),
      );
    })
    .delete('/api/groups/:grpCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteGroup(c.get('db'), book.bookId, c.req.param('grpCode'));
      return c.json({ ok: true });
    })
    .get('/api/sub-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSubGroups(c.get('db'), book.bookId));
    })
    .post('/api/sub-groups', json(contract.subGroupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createSubGroup(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/sub-groups/:grpCode', json(contract.subGroupCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateSubGroup(c.get('db'), book.bookId, c.req.param('grpCode'), c.req.valid('json')),
      );
    })
    .delete('/api/sub-groups/:grpCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteSubGroup(c.get('db'), book.bookId, c.req.param('grpCode'));
      return c.json({ ok: true });
    })

    .get('/api/groups/all', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listAllGroups(c.get('db'), book.bookId));
    })
    .get('/api/ledgers', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listLedgers(c.get('db'), book.bookId));
    })
    .post('/api/ledgers', json(contract.ledgerCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createLedger(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/ledgers/:accCode', json(contract.ledgerCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateLedger(c.get('db'), book.bookId, c.req.param('accCode'), c.req.valid('json')),
      );
    })
    .delete('/api/ledgers/:accCode', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteLedger(c.get('db'), book.bookId, c.req.param('accCode'));
      return c.json({ ok: true });
    })
    // How this supplier's bills are read (2026-12-26); Purchase reads it too.
    .get('/api/ledgers/:accCode/bill-format', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        format: await supplierFormat(c.get('db'), book.bookId, c.req.param('accCode')),
      });
    })
    .put('/api/ledgers/:accCode/bill-format', json(contract.billFormatSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        format: await saveSupplierFormat(
          c.get('db'),
          book,
          c.req.param('accCode'),
          c.req.valid('json'),
        ),
      });
    })
    .delete('/api/ledgers/:accCode/bill-format', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeSupplierFormat(c.get('db'), book, c.req.param('accCode'));
      return c.json({ ok: true });
    })

    // ── Unit Master, Godown, Sales Executive (Misc_Master rows) ──────────────────
    .get('/api/misc-masters/:kind', kindParam, async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listMiscMaster(c.get('db'), book.bookId, c.req.valid('param').kind));
    })
    .post('/api/misc-masters/:kind', kindParam, json(contract.miscMasterSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind } = c.req.valid('param');
      return c.json(
        await createMiscMaster(c.get('db'), book.bookId, kind, c.req.valid('json')),
        201,
      );
    })
    .put(
      '/api/misc-masters/:kind/:code',
      kindCodeParam,
      json(contract.miscMasterSave),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { kind, code } = c.req.valid('param');
        return c.json(
          await updateMiscMaster(c.get('db'), book.bookId, kind, code, c.req.valid('json')),
        );
      },
    )
    .delete('/api/misc-masters/:kind/:code', kindCodeParam, async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, code } = c.req.valid('param');
      await removeMiscMaster(c.get('db'), book.bookId, kind, code);
      return c.json({ ok: true });
    })

    // ── Stock Group (Misc_Master rows of type 'StockGroup') ──────────────────────
    .get('/api/stock-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockGroups(c.get('db'), book.bookId));
    })
    .post('/api/stock-groups', json(contract.stockGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockGroup(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/stock-groups/:code', json(contract.stockGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockGroup(c.get('db'), book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/stock-groups/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockGroup(c.get('db'), book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Stock Sub Group ──
    .get('/api/stock-sub-groups', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockSubGroups(c.get('db'), book.bookId));
    })
    .post('/api/stock-sub-groups', json(contract.stockSubGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockSubGroup(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/stock-sub-groups/:code', json(contract.stockSubGroupSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockSubGroup(
          c.get('db'),
          book.bookId,
          c.req.param('code'),
          c.req.valid('json'),
        ),
      );
    })
    .delete('/api/stock-sub-groups/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockSubGroup(c.get('db'), book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Sale Type Master ──
    .get('/api/sale-types', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSaleTypes(c.get('db'), book.bookId));
    })
    .post('/api/sale-types', json(contract.saleTypeSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createSaleType(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .put('/api/sale-types/:code', json(contract.saleTypeSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateSaleType(c.get('db'), book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/sale-types/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeSaleType(c.get('db'), book.bookId, c.req.param('code'));
      return c.json({ ok: true });
    })

    // ── Stock Item (Part_Master) ──
    .get('/api/stock-items', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockItems(c.get('db'), book.bookId));
    })
    .post('/api/stock-items', json(contract.stockItemSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createStockItem(c.get('db'), book.bookId, c.req.valid('json')), 201);
    })
    .post('/api/stock-items/batch', json(contract.stockItemBatch), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await createStockItems(c.get('db'), book.bookId, c.req.valid('json').items),
        201,
      );
    })
    .put('/api/stock-items/:code', json(contract.stockItemSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockItem(c.get('db'), book.bookId, c.req.param('code'), c.req.valid('json')),
      );
    })
    .put('/api/stock-items/:code/barcode', json(contract.stockItemBarcode), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { barcode } = c.req.valid('json');
      return c.json(
        await setStockItemBarcode(c.get('db'), book.bookId, c.req.param('code'), barcode),
      );
    })
    .get('/api/stock-items/:code/serials', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        serials: await openingSerials(c.get('db'), book.bookId, c.req.param('code')),
      });
    })

    // ── The Add check (2026-12-03): beyond the stock in hand? Allow Negative Stock skips it. ──
    .post('/api/stock/check', json(contract.stockCheck), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        message: await stockShortfall(c.get('db'), book.bookId, c.req.valid('json')),
      });
    })

    // ── Serial numbers (2026-12-02) ──
    .get(
      '/api/serials/in-stock',
      zValidator(
        'query',
        z.object({
          item: z.string().optional(),
          serial: z.string().optional(),
          godown: z.string().optional(),
        }),
      ),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { item: partCode, serial, godown } = c.req.valid('query');
        return c.json(await serialsInStock(c.get('db'), book.bookId, { partCode, serial, godown }));
      },
    )
    .get('/api/serials/status', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await serialStatus(c.get('db'), book.bookId));
    })
    .get(
      '/api/serials/history',
      zValidator('query', z.object({ serial: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const s = c.req.valid('query').serial.replace(/\s+/g, '').toUpperCase();
        return c.json(await serialHistory(c.get('db'), book.bookId, s));
      },
    )

    // ── Tyre Claim (2026-12-02) ──
    .get('/api/claims', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listClaims(c.get('db'), book.bookId));
    })
    .get('/api/claims/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await claimLookups(c.get('db'), book.bookId));
    })
    .get('/api/claims/doc', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ claim: await claimDoc(c.get('db'), book.bookId, c.req.valid('query').no) });
    })
    .get('/api/claims/file', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ file: await claimFile(c.get('db'), book.bookId, c.req.valid('query').no) });
    })
    .post('/api/claims', json(contract.claimSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const ctx = { ...postingContext(book), companyStateCode: book.companyStateCode };
      return c.json(await saveClaim(c.get('db'), ctx, c.req.valid('json')), 201);
    })
    .put('/api/claims', json(contract.claimSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const ctx = { ...postingContext(book), companyStateCode: book.companyStateCode };
      return c.json(await updateClaim(c.get('db'), ctx, c.req.valid('json')));
    })
    .post('/api/claims/cancel', json(z.object({ claimNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelClaim(c.get('db'), postingContext(book), c.req.valid('json').claimNo);
      return c.json({ ok: true });
    })
    .post('/api/claims/receive', json(contract.claimReceipt), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { claimNo, ...r } = c.req.valid('json');
      await receiveClaim(c.get('db'), postingContext(book), claimNo, r);
      return c.json({ ok: true });
    })
    .post('/api/claims/undo-receive', json(z.object({ claimNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await undoReceiveClaim(c.get('db'), postingContext(book), c.req.valid('json').claimNo);
      return c.json({ ok: true });
    })
    .delete('/api/stock-items/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await removeStockItem(c.get('db'), book.bookId, c.req.param('code'));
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
          await listVouchers(
            c.get('db'),
            book.bookId,
            types.split(',').filter(Boolean),
            cancelled === '1',
          ),
        );
      },
    )
    .get('/api/vouchers/next', zValidator('query', z.object({ type: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        vchrNo: await nextVoucherNo(c.get('db'), book.bookId, c.req.valid('query').type),
      });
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
        const v = await voucherForPrint(c.get('db'), book.bookId, no.trim(), [...types], side);
        return c.json({ voucher: v });
      },
    )
    .get('/api/vouchers/:id/lines', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await voucherLinesOf(c.get('db'), book.bookId, c.req.param('id')));
    })
    .post('/api/vouchers', json(contract.voucherSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveVoucher(c.get('db'), postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/vouchers/:id', json(contract.voucherUpdate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateVoucher(
          c.get('db'),
          postingContext(book),
          c.req.param('id'),
          c.req.valid('json'),
        ),
      );
    })
    .post('/api/vouchers/:id/cancel', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelVoucher(c.get('db'), postingContext(book), c.req.param('id'));
      return c.json({ ok: true });
    })

    // ── Purchase Invoice (purchase_service.dart) ────────────────────────────────
    // Bill numbers travel in the query or body, never the path: a series prefix may hold '/'.
    .get('/api/purchases', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listPurchases(c.get('db'), book.bookId));
    })
    .get('/api/purchases/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        ...(await purchaseLookups(c.get('db'), book.bookId)),
        billNo: await nextPurchaseBillNo(c.get('db'), book.bookId),
        companyStateCode: book.companyStateCode,
      });
    })
    .post('/api/purchases/bill-names', json(contract.billNamesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { supplier, names } = c.req.valid('json');
      await rememberBillNames(c.get('db'), book, supplier, names);
      return c.json({ ok: true });
    })
    .get('/api/purchases/next', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ billNo: await nextPurchaseBillNo(c.get('db'), book.bookId) });
    })
    .get('/api/purchases/bill', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        bill: await purchaseBill(c.get('db'), book.bookId, c.req.valid('query').no),
      });
    })
    .get('/api/purchases/print', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        invoice: await purchaseForPrint(c.get('db'), book.bookId, c.req.valid('query').no),
      });
    })
    .post('/api/purchases', json(contract.purchaseSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await savePurchase(c.get('db'), postingContext(book), c.req.valid('json')),
        201,
      );
    })
    .put('/api/purchases', json(contract.purchaseSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await updatePurchase(c.get('db'), postingContext(book), c.req.valid('json')));
    })
    .post('/api/purchases/cancel', json(z.object({ billNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelPurchase(c.get('db'), postingContext(book), c.req.valid('json').billNo);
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
        return c.json(await listReturns(c.get('db'), book.bookId, c.req.valid('query').kind));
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
          bills: await returnableBills(c.get('db'), book.bookId, kind),
          returnNo: await nextReturnNo(c.get('db'), book.bookId, kind),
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
        return c.json({
          bill: await billForReturn(c.get('db'), book.bookId, q.kind, q.no, q.except),
        });
      },
    )
    .get(
      '/api/returns/doc',
      zValidator('query', z.object({ kind: contract.returnKind, no: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json({ doc: await returnDoc(c.get('db'), book.bookId, q.kind, q.no) });
      },
    )
    .get(
      '/api/returns/print',
      zValidator('query', z.object({ kind: contract.returnKind, no: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json({ note: await returnForPrint(c.get('db'), book.bookId, q.kind, q.no) });
      },
    )
    .post('/api/returns', json(contract.returnSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, ...input } = c.req.valid('json');
      return c.json(await saveReturn(c.get('db'), postingContext(book), kind, input), 201);
    })
    .put('/api/returns', json(contract.returnSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { kind, ...input } = c.req.valid('json');
      return c.json(await updateReturn(c.get('db'), postingContext(book), kind, input));
    })
    .post(
      '/api/returns/cancel',
      json(z.object({ kind: contract.returnKind, returnNo: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { kind, returnNo } = c.req.valid('json');
        await cancelReturn(c.get('db'), postingContext(book), kind, returnNo);
        return c.json({ ok: true });
      },
    )

    // ── Sales Invoice (sale_service.dart) ────────────────────────────────────────
    .get('/api/sales', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSales(c.get('db'), book.bookId));
    })
    .get('/api/sales/setup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        ...(await saleLookups(c.get('db'), book.bookId)),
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
          billNo: await nextSaleBillNo(c.get('db'), book.bookId, c.req.valid('query').prefix),
        });
      },
    )
    .get('/api/sales/bill', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ bill: await saleBill(c.get('db'), book.bookId, c.req.valid('query').no) });
    })
    .get('/api/sales/print', zValidator('query', z.object({ no: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({
        invoice: await saleForPrint(c.get('db'), book.bookId, c.req.valid('query').no),
      });
    })
    .post('/api/sales', json(contract.saleSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveSale(c.get('db'), postingContext(book), c.req.valid('json')), 201);
    })
    .put('/api/sales', json(contract.saleSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await updateSale(c.get('db'), postingContext(book), c.req.valid('json')));
    })
    .post('/api/sales/cancel', json(z.object({ billNo: z.string() })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelSale(c.get('db'), postingContext(book), c.req.valid('json').billNo);
      return c.json({ ok: true });
    })

    // ── Stock Journal (not built in MDA; docs/design/TRANSACTIONS.md) ───────────
    .get('/api/stock-journals', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listStockJournals(c.get('db'), book.bookId));
    })
    .get('/api/stock-journals/next', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ vchrNo: await nextStockJournalNo(c.get('db'), book.bookId) });
    })
    .get(
      '/api/stock-journals/in-hand',
      zValidator('query', z.object({ item: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const code = c.req.valid('query').item;
        return c.json({
          qty: (await stockInHand(c.get('db'), book.bookId, [code])).get(code) ?? 0,
        });
      },
    )
    .get('/api/stock-journals/:id/lines', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await stockJournalLinesOf(c.get('db'), book.bookId, c.req.param('id')));
    })
    .post('/api/stock-journals', json(contract.stockJournalSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await saveStockJournal(c.get('db'), postingContext(book), c.req.valid('json')),
        201,
      );
    })
    .put('/api/stock-journals/:id', json(contract.stockJournalSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateStockJournal(
          c.get('db'),
          postingContext(book),
          c.req.param('id'),
          c.req.valid('json'),
        ),
      );
    })
    .post('/api/stock-journals/:id/cancel', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await cancelStockJournal(c.get('db'), postingContext(book), c.req.param('id'));
      return c.json({ ok: true });
    })

    // ── Delete from a list, for good (owner, 2026-12-25): the Admin only ────────────
    .post('/api/documents/delete', json(contract.documentsDelete), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) return c.json({ message: deleteMessages.adminOnly }, 403);
      const { kind, keys } = c.req.valid('json');
      const ctx = { ...postingContext(book), role: book.role };
      return c.json(await deleteDocuments(c.get('db'), ctx, kind, keys));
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
        return c.json(await stockSummary(c.get('db'), book.bookId, c.req.valid('query')));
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
        return c.json(await stockRegister(c.get('db'), book.bookId, { ...q, codes }));
      },
    )
    .get(
      '/api/reports/day-book',
      zValidator('query', period.extend({ cancelled: z.string().optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const q = c.req.valid('query');
        return c.json(
          await dayBook(c.get('db'), book.bookId, { ...q, cancelled: q.cancelled === '1' }),
        );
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
          await salesRegister(c.get('db'), book.bookId, { ...q, cancelled: q.cancelled === '1' }),
        );
      },
    )
    .get('/api/reports/profit-loss', zValidator('query', z.object({ to: isoDate })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await profitLossReport(c.get('db'), book.bookId, c.req.valid('query').to));
    })
    .get(
      '/api/reports/balance-sheet',
      zValidator('query', z.object({ to: isoDate })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await balanceSheetReport(c.get('db'), book.bookId, c.req.valid('query').to));
      },
    )
    .get(
      '/api/reports/ledger-statement',
      zValidator('query', period.extend({ acc: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { acc, ...p } = c.req.valid('query');
        return c.json({ statement: await ledgerStatementReport(c.get('db'), book.bookId, acc, p) });
      },
    )
    // Bank Reconciliation (2026-12-26): the bank accounts, one account's entries, its bank dates.
    .get('/api/reports/bank-accounts', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await bankAccounts(c.get('db'), book.bookId));
    })
    .get(
      '/api/reports/bank-reconciliation',
      zValidator('query', period.extend({ acc: z.string() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { acc, ...p } = c.req.valid('query');
        return c.json({ statement: await bankReconciliation(c.get('db'), book, acc, p) });
      },
    )
    .put('/api/reports/bank-reconciliation', json(contract.bankDatesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { acc, dates } = c.req.valid('json');
      return c.json(await saveBankDates(c.get('db'), book, acc, dates));
    })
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
        return c.json({
          statements: await ledgerStatementsReport(c.get('db'), book.bookId, sel, p),
        });
      },
    )
    .get(
      '/api/reports/trial-balance',
      zValidator('query', z.object({ to: isoDate, from: isoDate.optional() })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        const { to, from } = c.req.valid('query');
        return c.json(await trialBalanceReport(c.get('db'), book.bookId, to, from));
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
          await purchaseRegister(c.get('db'), book.bookId, {
            ...q,
            cancelled: q.cancelled === '1',
          }),
        );
      },
    )
    .get('/api/reports/outstanding', zValidator('query', z.object({ to: isoDate })), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await outstandingReport(c.get('db'), book.bookId, c.req.valid('query').to));
    })

    // ── GST Reports (docs/design/GST-REPORTS.md) ────────────────────────────────
    .get('/api/gst/gstr1', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr1Report(c.get('db'), book, c.req.valid('query')));
    })
    // The portal's own files for the two monthly returns (2026-12-26); GSTR-9's is made on its page,
    // which has every figure.
    .get('/api/gst/gstr1/file', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr1Portal(c.get('db'), book, c.req.valid('query')));
    })
    .get('/api/gst/gstr3b/file', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr3bPortal(c.get('db'), book, c.req.valid('query')));
    })
    .get('/api/gst/gstr3b', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr3bReport(c.get('db'), book, c.req.valid('query')));
    })
    .get('/api/gst/gstr9', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstr9Report(c.get('db'), book));
    })
    .put('/api/gst/gstr9', json(contract.gstr9Save), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await saveGstr9(c.get('db'), book, c.req.valid('json').values));
    })
    .get(
      '/api/gst/hsn',
      zValidator('query', period.extend({ side: z.enum(['out', 'in']) })),
      async (c) => {
        const book = await readBook(c);
        if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
        return c.json(await hsnReport(c.get('db'), book, c.req.valid('query')));
      },
    )
    .get('/api/gst/itc', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await itcReport(c.get('db'), book, c.req.valid('query')));
    })
    .get('/api/gst/audit', zValidator('query', period), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await gstAudit(c.get('db'), book, c.req.valid('query')));
    })

    // ── Tools (docs/design/TOOLS.md) ────────────────────────────────────────────
    .get('/api/users', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listBookUsers(c.get('db'), book.bookId));
    })
    .post('/api/users', json(contract.bookUserSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await createBookUser(c.get('db'), book, c.req.valid('json')), 201);
    })
    .put('/api/users/:code', json(contract.bookUserSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(
        await updateBookUser(c.get('db'), book, c.req.param('code'), c.req.valid('json')),
      );
    })
    .delete('/api/users/:code', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteBookUser(c.get('db'), book, c.req.param('code'));
      return c.json({ ok: true });
    })
    // ── Role Permissions (Admin only; the rules are in services permissions.ts) ──
    .get('/api/permissions', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listPermissions(c.get('db'), book));
    })
    .get('/api/roles', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await roleNames(c.get('db'), book.bookId));
    })
    .post('/api/permissions/roles', json(contract.roleCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await createRole(c.get('db'), book, c.req.valid('json'));
      return c.json({ ok: true }, 201);
    })
    .put('/api/permissions/roles/:name', json(contract.rolePagesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await saveRolePages(c.get('db'), book, c.req.param('name'), c.req.valid('json').pages);
      return c.json({ ok: true });
    })
    .put('/api/permissions/roles/:name/rename', json(contract.roleRename), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await renameRole(c.get('db'), book, c.req.param('name'), c.req.valid('json').name);
      return c.json({ ok: true });
    })
    .delete('/api/permissions/roles/:name', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await deleteRole(c.get('db'), book, c.req.param('name'));
      return c.json({ ok: true });
    })
    .put('/api/permissions/users/:code', json(contract.userPagesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await saveUserPages(c.get('db'), book, c.req.param('code'), c.req.valid('json').pages);
      return c.json({ ok: true });
    })
    // ── Opening balances from the year before (services carry-forward.ts) ───────
    .get('/api/settings/openings', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const prev = await previousYear(c.get('db'), book.yearId);
      return c.json({ previousYear: prev?.yearName ?? null });
    })
    .post('/api/settings/refresh-openings', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await refreshOpenings(c.get('db'), book));
    })
    .get('/api/settings/company', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json({ company: await getCompany(c.get('db'), book.accountId, book.companyId) });
    })
    .put('/api/settings/company', json(contract.companyCreate), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      const company = await updateCompany(
        c.get('db'),
        book.accountId,
        book.companyId,
        c.req.valid('json'),
      );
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
      return c.json({ unsold: await unsoldSerialCount(c.get('db'), book.companyId) });
    })
    .post('/api/settings/serials/delete-unsold', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json({ deleted: await deleteUnsoldSerials(c.get('db'), book.companyId) });
    })
    .get('/api/settings/decimals', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await companyDecimals(c.get('db'), book.companyId));
    })
    .put('/api/settings/decimals', json(contract.decimalsSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json(await setCompanyDecimals(c.get('db'), book.companyId, c.req.valid('json')));
    })
    .get('/api/settings/preferences', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await companyPreferences(c.get('db'), book.companyId));
    })
    .put('/api/settings/preferences', json(contract.preferencesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(seriesMessages.adminOnly);
      return c.json(await setCompanyPreferences(c.get('db'), book.companyId, c.req.valid('json')));
    })
    .get('/api/settings/series', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await listSeries(c.get('db'), book.bookId));
    })
    .put('/api/settings/series/:type', json(contract.seriesSave), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      await updateSeries(c.get('db'), book, c.req.param('type'), c.req.valid('json'));
      return c.json({ ok: true });
    })
    .get('/api/backup', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      if (!isAdminRole(book.role)) throw new UserError(backupMessages.adminOnly);
      const backup = await exportBackup(c.get('db'), book.accountId, book.companyId);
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
        return c.json(await listAuditLog(c.get('db'), book.bookId, c.req.valid('query')));
      },
    )
    .get('/api/logs/filters', async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      return c.json(await auditLogFilters(c.get('db'), book.bookId));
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
        return c.json(await listMisc(c.get('db'), book.bookId, c.req.valid('query').type));
      },
    )
    .post('/api/misc-list', json(contract.miscListAdd), async (c) => {
      const book = await readBook(c);
      if (!book) return c.json({ message: 'Not logged in to a book.' }, 401);
      const { type, name } = c.req.valid('json');
      const stored = await addMiscIfNew(
        c.get('db'),
        book.bookId,
        type,
        MISC_CITY_CODE_PREFIX,
        name,
      );
      return c.json({ name: stored }, 201);
    })

    .post('/api/book/logout', (c) => {
      deleteCookie(c, BOOK_COOKIE, { path: '/api' });
      return c.json({ ok: true });
    });

  return app;
}

export type AppType = ReturnType<typeof createApp>;
