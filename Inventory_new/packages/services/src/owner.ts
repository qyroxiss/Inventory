// Owner Panel (added 2026-11-13): every account of the software, for its owner.
// Creating an account and setting its password go through better-auth (@qi/auth).
//
// Super Admin (2026-12-02): a customer has a profile, a plan with limits (companies, logins),
// renewals with payments entered by hand, extra logins, and can be archived. An extra login is
// an auth_user row whose customer_id names the main account: it opens the same companies.

import {
  accountStatus,
  addDaysIso,
  indiaToday,
  industryOf,
  ownerMessages,
  renewedTill,
  type AccountStatus,
  type Industry,
} from '@qi/core';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  schema,
  sql,
  type Db,
} from '@qi/db';
import { listBookIndex } from './book-index.ts';
import { UserError } from './errors.ts';

const { user, session, companies, ownerLog, ownerPlan, ownerPayment } = schema;

export type OwnerAccount = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastSignIn: string | null;
  /** Null: the customer's own folder could not be read. */
  companies: number | null;
  blocked: boolean;
  validTill: string | null;
  status: AccountStatus;
  owner: boolean;
  /** Two-step login is on (2026-12-02). */
  twoFactor: boolean;
  phone: string;
  planName: string;
  maxCompanies: number | null;
  maxLogins: number | null;
  /** Logins in use, the main one included. */
  logins: number;
  archived: boolean;
  /** Which industry's screens the customer sees (2026-12-24). */
  industry: Industry;
};

/** Every main account (extra logins are listed inside their customer), newest first. */
export async function listAccounts(db: Db, owners: string[]): Promise<OwnerAccount[]> {
  const rows = await accountRows(db, owners);
  // The companies of a customer with a folder of its own are counted there, a few at a time.
  const own = rows.filter((r) => r.folder);
  for (let i = 0; i < own.length; i += 5)
    await Promise.all(
      own.slice(i, i + 5).map(async ({ account: a, folder }) => {
        const at = sql`${sql.identifier(folder!)}.companies`;
        a.companies = await db
          .execute(sql`select count(*) as n from ${at} where account_id = ${a.id}`)
          .then((r) => Number((r as unknown as { rows: { n: string }[] }).rows[0]!.n))
          .catch((e: unknown) => {
            console.error(e);
            return null;
          });
      }),
    );
  return rows.map((r) => r.account);
}

async function accountRows(
  db: Db,
  owners: string[],
): Promise<{ account: OwnerAccount; folder: string | null }[]> {
  const [users, comps, seen, subs, plans] = await Promise.all([
    db.select().from(user).where(isNull(user.customerId)).orderBy(desc(user.createdAt)),
    db.select({ id: companies.accountId, n: count() }).from(companies).groupBy(companies.accountId),
    db
      .select({
        id: sql<string>`coalesce(${user.customerId}, ${user.id})`,
        at: max(session.updatedAt),
      })
      .from(session)
      .innerJoin(user, eq(user.id, session.userId))
      .groupBy(sql`coalesce(${user.customerId}, ${user.id})`),
    db
      .select({ id: user.customerId, n: count() })
      .from(user)
      .where(sql`${user.customerId} is not null`)
      .groupBy(user.customerId),
    db.select({ id: ownerPlan.id, name: ownerPlan.name }).from(ownerPlan),
  ]);
  const nComp = new Map(comps.map((c) => [c.id, Number(c.n)]));
  const last = new Map(seen.map((s) => [s.id, s.at]));
  const nSub = new Map(subs.map((s) => [s.id, Number(s.n)]));
  const planName = new Map(plans.map((p) => [p.id, p.name]));
  const today = indiaToday();
  return users.map((u) => {
    const owner = owners.includes(u.email.toLowerCase());
    const at = last.get(u.id);
    const account: OwnerAccount = {
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt.toISOString(),
      lastSignIn: at ? new Date(at).toISOString() : null,
      companies: nComp.get(u.id) ?? 0,
      blocked: u.blocked,
      validTill: u.validTill,
      status: owner ? 'active' : accountStatus(u, today),
      owner,
      twoFactor: u.twoFactorEnabled,
      phone: u.phone ?? '',
      planName: (u.planId && planName.get(u.planId)) || '',
      maxCompanies: u.maxCompanies,
      maxLogins: u.maxLogins,
      logins: 1 + (nSub.get(u.id) ?? 0),
      archived: u.archived,
      industry: industryOf(u.industry),
    };
    return { account, folder: u.folder };
  });
}

async function customer(db: Db, owners: string[], id: string) {
  const [u] = await db.select().from(user).where(eq(user.id, id));
  if (!u) throw new UserError(ownerMessages.notFound);
  if (owners.includes(u.email.toLowerCase())) throw new UserError(ownerMessages.ownerLocked);
  return u;
}

/** A customer's main account (not the owner's, not an extra login). */
export async function mainCustomer(db: Db, owners: string[], id: string) {
  const u = await customer(db, owners, id);
  if (u.customerId) throw new UserError(ownerMessages.notCustomer);
  return u;
}

export async function emailTaken(db: Db, email: string) {
  const [u] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email.trim().toLowerCase()));
  return !!u;
}

/** The account must exist (any account, the owner's included). */
export async function requireAccount(db: Db, id: string) {
  const [u] = await db.select({ id: user.id }).from(user).where(eq(user.id, id));
  if (!u) throw new UserError(ownerMessages.notFound);
}

export async function setAccountBlocked(db: Db, owners: string[], id: string, blocked: boolean) {
  await customer(db, owners, id);
  await db.update(user).set({ blocked, updatedAt: new Date() }).where(eq(user.id, id));
}

export async function setAccountValidTill(
  db: Db,
  owners: string[],
  id: string,
  validTill: string | null,
) {
  await mainCustomer(db, owners, id);
  await db.update(user).set({ validTill, updatedAt: new Date() }).where(eq(user.id, id));
}

/** The account whose companies a login opens: its customer's for an extra login. */
export async function mainAccountId(db: Db, userId: string): Promise<string> {
  const [u] = await db
    .select({ customerId: user.customerId })
    .from(user)
    .where(eq(user.id, userId));
  return u?.customerId ?? userId;
}

/** A customer's own logins: the main one, then the extra ones. */
export async function accountLoginIds(db: Db, id: string): Promise<string[]> {
  const subs = await db.select({ id: user.id }).from(user).where(eq(user.customerId, id));
  return [id, ...subs.map((s) => s.id)];
}

// ── Profile, plan and limits ─────────────────────────────────────────────────────

export type CustomerProfile = {
  name: string;
  phone: string;
  address: string;
  gstin: string;
  notes: string;
};

export async function setProfile(db: Db, owners: string[], id: string, p: CustomerProfile) {
  await mainCustomer(db, owners, id);
  const t = (v: string) => v.trim() || null;
  await db
    .update(user)
    .set({
      name: p.name.trim(),
      phone: t(p.phone),
      address: t(p.address),
      gstin: t(p.gstin)?.toUpperCase() ?? null,
      notes: t(p.notes),
      updatedAt: new Date(),
    })
    .where(eq(user.id, id));
}

/** The industry whose screens the customer sees (2026-12-24). Returns the one before. */
export async function setIndustry(db: Db, owners: string[], id: string, industry: Industry) {
  const u = await mainCustomer(db, owners, id);
  await db.update(user).set({ industry, updatedAt: new Date() }).where(eq(user.id, id));
  return industryOf(u.industry);
}

/** The customer's own folder, or null when their companies are in `public`. */
export async function accountFolder(db: Db, accountId: string): Promise<string | null> {
  const [u] = await db.select({ name: user.folder }).from(user).where(eq(user.id, accountId));
  return u?.name ?? null;
}

export async function setAccountFolder(db: Db, id: string, folder: string) {
  await db.update(user).set({ folder }).where(eq(user.id, id));
}

/** Every customer folder there is, archived customers' too. */
export async function accountFolders(db: Db): Promise<string[]> {
  const rows = await db
    .select({ name: user.folder })
    .from(user)
    .where(isNotNull(user.folder))
    .orderBy(asc(user.createdAt));
  return rows.map((r) => r.name!);
}

/** The industry of the account whose companies are open. */
export async function accountIndustry(db: Db, accountId: string): Promise<Industry> {
  const [u] = await db.select({ industry: user.industry }).from(user).where(eq(user.id, accountId));
  return industryOf(u?.industry);
}

export type Limits = { maxCompanies: number | null; maxLogins: number | null };

export async function setLimits(db: Db, owners: string[], id: string, l: Limits) {
  await mainCustomer(db, owners, id);
  await db
    .update(user)
    .set({ maxCompanies: l.maxCompanies, maxLogins: l.maxLogins, updatedAt: new Date() })
    .where(eq(user.id, id));
}

/** A plan given at account creation: its limits copied to the account. */
export async function givePlan(db: Db, id: string, planId: number) {
  const plan = await getPlan(db, planId);
  await db
    .update(user)
    .set({ planId, maxCompanies: plan.maxCompanies, maxLogins: plan.maxLogins })
    .where(eq(user.id, id));
  return plan;
}

/** The company limit: refused when the account would go past it. `codes` (an import) are the
 *  company codes coming in; those the account already has are not new. `books` is the folder
 *  with the account's companies. */
export async function assertCompanyRoom(db: Db, books: Db, accountId: string, codes?: string[]) {
  const [u] = await db.select({ max: user.maxCompanies }).from(user).where(eq(user.id, accountId));
  if (!u || u.max == null) return;
  const have = await books
    .select({ code: companies.compCode })
    .from(companies)
    .where(eq(companies.accountId, accountId));
  const known = new Set(have.map((h) => h.code));
  const adding = codes ? new Set(codes.filter((c) => !known.has(c))).size : 1;
  if (adding > 0 && have.length + adding > u.max)
    throw new UserError(ownerMessages.companyLimit(u.max));
}

/** Room for one more login under this customer's limit. */
export async function assertLoginRoom(db: Db, owners: string[], id: string) {
  const u = await mainCustomer(db, owners, id);
  if (u.maxLogins == null) return u;
  const n = (await accountLoginIds(db, id)).length;
  if (n >= u.maxLogins) throw new UserError(ownerMessages.loginLimit(u.maxLogins));
  return u;
}

/** Marks a new login as an extra login of the customer. */
export async function linkLogin(db: Db, loginId: string, customerId: string) {
  await db.update(user).set({ customerId }).where(eq(user.id, loginId));
}

/** Removes an extra login (never the main one). Returns its email. */
export async function removeLogin(db: Db, customerId: string, loginId: string) {
  const [u] = await db
    .select({ email: user.email })
    .from(user)
    .where(and(eq(user.id, loginId), eq(user.customerId, customerId)));
  if (!u) throw new UserError(ownerMessages.notFound);
  await db.delete(user).where(eq(user.id, loginId));
  return u.email;
}

export async function setArchived(db: Db, owners: string[], id: string, archived: boolean) {
  await mainCustomer(db, owners, id);
  await db.update(user).set({ archived, updatedAt: new Date() }).where(eq(user.id, id));
}

// ── Plans ────────────────────────────────────────────────────────────────────────

export type Plan = {
  id: number;
  name: string;
  months: number;
  price: number;
  maxCompanies: number | null;
  maxLogins: number | null;
  customers: number;
};
export type PlanInput = Omit<Plan, 'id' | 'customers'>;

export async function listPlans(db: Db): Promise<Plan[]> {
  const [plans, used] = await Promise.all([
    db.select().from(ownerPlan).orderBy(asc(ownerPlan.price), asc(ownerPlan.name)),
    db
      .select({ id: user.planId, n: count() })
      .from(user)
      .where(and(isNull(user.customerId), eq(user.archived, false)))
      .groupBy(user.planId),
  ]);
  const n = new Map(used.map((u) => [u.id, Number(u.n)]));
  return plans.map((p) => ({
    id: p.id,
    name: p.name,
    months: p.months,
    price: Number(p.price),
    maxCompanies: p.maxCompanies,
    maxLogins: p.maxLogins,
    customers: n.get(p.id) ?? 0,
  }));
}

async function getPlan(db: Db, id: number) {
  const [p] = await db.select().from(ownerPlan).where(eq(ownerPlan.id, id));
  if (!p) throw new UserError('Plan not found.');
  return p;
}

async function planNameFree(db: Db, name: string, id?: number) {
  const [p] = await db
    .select({ id: ownerPlan.id })
    .from(ownerPlan)
    .where(sql`lower(${ownerPlan.name}) = ${name.trim().toLowerCase()}`);
  if (p && p.id !== id)
    throw new UserError(ownerMessages.planNameTaken, { name: ownerMessages.planNameTaken });
}

const planValues = (p: PlanInput) => ({
  name: p.name.trim(),
  months: p.months,
  price: String(p.price),
  maxCompanies: p.maxCompanies,
  maxLogins: p.maxLogins,
});

export async function createPlan(db: Db, p: PlanInput) {
  await planNameFree(db, p.name);
  const [row] = await db.insert(ownerPlan).values(planValues(p)).returning({ id: ownerPlan.id });
  return row!.id;
}

/** A changed plan; customers already on it keep their own limits. */
export async function updatePlan(db: Db, id: number, p: PlanInput) {
  await getPlan(db, id);
  await planNameFree(db, p.name, id);
  await db.update(ownerPlan).set(planValues(p)).where(eq(ownerPlan.id, id));
}

export async function deletePlan(db: Db, id: number) {
  const p = await getPlan(db, id);
  const [used] = await db.select({ n: count() }).from(user).where(eq(user.planId, id));
  if (Number(used?.n ?? 0) > 0) throw new UserError(ownerMessages.planInUse);
  await db.delete(ownerPlan).where(eq(ownerPlan.id, id));
  return p.name;
}

// ── Renewals and payments ───────────────────────────────────────────────────────

export type RenewInput = {
  planId: number | null;
  months: number;
  amount: number;
  mode: string;
  paidOn: string;
  reference: string;
  note: string;
};

/**
 * A payment received, and the renewal it pays for: Valid Till moves on by `months` (from the
 * current date if not yet past, else from today; 0 = a payment only). A different plan brings
 * its limits; the same plan keeps the customer's own.
 */
export async function renewAccount(
  db: Db,
  owners: string[],
  id: string,
  v: RenewInput,
  byEmail: string,
) {
  const u = await mainCustomer(db, owners, id);
  const plan = v.planId ? await getPlan(db, v.planId) : null;
  const after = renewedTill(u.validTill, indiaToday(), v.months);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await tx.insert(ownerPayment).values({
      accountId: id,
      paidOn: v.paidOn,
      amount: String(v.amount),
      mode: v.mode,
      reference: v.reference.trim() || null,
      note: v.note.trim() || null,
      planId: plan?.id ?? null,
      months: v.months,
      validTillBefore: u.validTill,
      validTillAfter: after,
      byEmail,
    });
    await tx
      .update(user)
      .set({
        validTill: after,
        ...(plan && plan.id !== u.planId
          ? { planId: plan.id, maxCompanies: plan.maxCompanies, maxLogins: plan.maxLogins }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(user.id, id));
  });
  return { validTill: after, planName: plan?.name ?? '', before: u.validTill };
}

export type PaymentRow = {
  id: number;
  /** Null: the account has been deleted. */
  accountId: string | null;
  accountName: string;
  accountEmail: string;
  paidOn: string;
  amount: number;
  mode: string;
  reference: string;
  note: string;
  planName: string;
  months: number;
  validTillBefore: string | null;
  validTillAfter: string | null;
};

/** Payments, newest first: one customer's, or everyone's within From–To. */
export async function listPayments(
  db: Db,
  by: { accountId?: string; from?: string; to?: string },
): Promise<PaymentRow[]> {
  const rows = await db
    .select({
      p: ownerPayment,
      name: user.name,
      email: user.email,
      plan: ownerPlan.name,
    })
    .from(ownerPayment)
    .leftJoin(user, eq(user.id, ownerPayment.accountId))
    .leftJoin(ownerPlan, eq(ownerPlan.id, ownerPayment.planId))
    .where(
      and(
        by.accountId ? eq(ownerPayment.accountId, by.accountId) : undefined,
        by.from ? gte(ownerPayment.paidOn, by.from) : undefined,
        by.to ? lte(ownerPayment.paidOn, by.to) : undefined,
      ),
    )
    .orderBy(desc(ownerPayment.paidOn), desc(ownerPayment.id));
  return rows.map(({ p, name, email, plan }) => ({
    id: p.id,
    accountId: p.accountId,
    accountName: name ?? p.accountName ?? '',
    accountEmail: email ?? p.accountEmail ?? '',
    paidOn: p.paidOn,
    amount: Number(p.amount),
    mode: p.mode,
    reference: p.reference ?? '',
    note: p.note ?? '',
    planName: plan ?? '',
    months: p.months,
    validTillBefore: p.validTillBefore,
    validTillAfter: p.validTillAfter,
  }));
}

/** A payment entered by mistake; Valid Till is left as it is (change it by hand if needed). */
export async function deletePayment(db: Db, id: number) {
  const [p] = await db.select().from(ownerPayment).where(eq(ownerPayment.id, id));
  if (!p) throw new UserError('Payment not found.');
  await db.delete(ownerPayment).where(eq(ownerPayment.id, id));
  return p;
}

// ── One customer in full ─────────────────────────────────────────────────────────

/** `books`: the folder with the customer's companies, or null when it can't be reached. */
export async function customerDetails(db: Db, owners: string[], id: string, books: Db | null) {
  const u = await mainCustomer(db, owners, id);
  const loginRows = await db
    .select()
    .from(user)
    .where(sql`${user.id} = ${id} or ${user.customerId} = ${id}`)
    .orderBy(asc(user.createdAt));
  const seen = await db
    .select({ id: session.userId, at: max(session.updatedAt), n: count() })
    .from(session)
    .where(
      inArray(
        session.userId,
        loginRows.map((l) => l.id),
      ),
    )
    .groupBy(session.userId);
  const last = new Map(seen.map((s) => [s.id, s]));
  const [payments, index] = await Promise.all([
    listPayments(db, { accountId: id }),
    books ? listBookIndex(books, id) : [],
  ]);
  return {
    profile: {
      name: u.name,
      phone: u.phone ?? '',
      address: u.address ?? '',
      gstin: u.gstin ?? '',
      notes: u.notes ?? '',
    },
    industry: industryOf(u.industry),
    planId: u.planId,
    limits: { maxCompanies: u.maxCompanies, maxLogins: u.maxLogins },
    logins: loginRows.map((l) => {
      const s = last.get(l.id);
      return {
        id: l.id,
        name: l.name,
        email: l.email,
        main: l.id === id,
        blocked: l.blocked,
        createdAt: l.createdAt.toISOString(),
        lastSignIn: s?.at ? new Date(s.at).toISOString() : null,
        signedIn: Number(s?.n ?? 0),
      };
    }),
    payments,
    /** Their own folder's name; null = `public`. */
    folder: u.folder,
    folderOpen: !!books,
    companies: index.map((b) => ({
      id: b.id,
      name: b.compName,
      city: b.city ?? '',
      years: b.years.map((y) => y.yearName),
    })),
  };
}

// ── Dashboard (step 3) ───────────────────────────────────────────────────────────

/** The Owner Panel's front page: counts, money received, and who needs a renewal soon. */
export async function ownerDashboard(db: Db, owners: string[], today = indiaToday()) {
  const all = (await accountRows(db, owners)).map((r) => r.account).filter((a) => !a.owner);
  const live = all.filter((a) => !a.archived);
  const soonTill = addDaysIso(today, 30);
  const expiring = live
    .filter((a) => a.status === 'active' && a.validTill && a.validTill <= soonTill)
    .sort((a, b) => a.validTill!.localeCompare(b.validTill!));
  const monthFrom = `${today.slice(0, 8)}01`;
  const fyStartYear =
    Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
  const fyFrom = `${fyStartYear}-04-01`;
  const sum = async (from: string) => {
    const [r] = await db
      .select({ total: sql<string>`coalesce(sum(${ownerPayment.amount}), 0)`, n: count() })
      .from(ownerPayment)
      .where(and(gte(ownerPayment.paidOn, from), lte(ownerPayment.paidOn, today)));
    return { total: Number(r?.total ?? 0), count: Number(r?.n ?? 0) };
  };
  const [month, year, recent] = await Promise.all([
    sum(monthFrom),
    sum(fyFrom),
    listPayments(db, {}).then((p) => p.slice(0, 8)),
  ]);
  const by = (s: AccountStatus) => live.filter((a) => a.status === s).length;
  return {
    today,
    customers: live.length,
    active: by('active'),
    expired: by('expired'),
    blocked: by('blocked'),
    archived: all.length - live.length,
    expiringIn7: expiring.filter((a) => a.validTill! <= addDaysIso(today, 7)).length,
    expiring: expiring.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone,
      validTill: a.validTill!,
    })),
    paidThisMonth: month,
    paidThisYear: { ...year, from: fyFrom },
    recent,
  };
}

// ── Activity (2026-12-02): every change made from the Owner Panel ─────────────────

export type OwnerLogRow = {
  id: number;
  at: string;
  byEmail: string;
  action: string;
  accountEmail: string;
  details: string;
};

/** Records one Owner Panel change. `accountId` names the customer account it was done to. */
export async function logOwner(
  db: Db,
  byEmail: string,
  action: string,
  accountId: string | null,
  details = '',
): Promise<void> {
  let accountEmail: string | null = null;
  if (accountId) {
    const [u] = await db.select({ email: user.email }).from(user).where(eq(user.id, accountId));
    accountEmail = u?.email ?? null;
  }
  await db.insert(ownerLog).values({ byEmail, action, accountId, accountEmail, details });
}

/** The latest Owner Panel changes, newest first. */
export async function listOwnerLog(db: Db, limit = 500): Promise<OwnerLogRow[]> {
  const rows = await db.select().from(ownerLog).orderBy(desc(ownerLog.id)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    at: r.at.toISOString(),
    byEmail: r.byEmail,
    action: r.action,
    accountEmail: r.accountEmail ?? '',
    details: r.details ?? '',
  }));
}
