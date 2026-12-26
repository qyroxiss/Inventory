// Bank Reconciliation (Reports, Accounting Reports; owner, 2026-12-26). Beyond MDA, which has none.
//
// Every entry of a bank account gets a Bank Date: the day it showed in the bank's own statement.
// The page lists the period's entries, and older ones the bank hadn't shown before the period.
// Dates are kept by voucher type and number (saving a bill again makes its voucher anew), with the
// amount: an entry whose amount has changed since waits for its date again.
//
// A cheque written last year and cashed this year is in this year's opening balance but not in its
// entries, so last year's open entries are listed too, once last year was being reconciled.

import { BANK_GROUP, bankBalances, bankMessages as bm, round2, type BankBalances } from '@qi/core';
import { and, asc, eq, inArray, schema, type Db } from '@qi/db';
import { previousYear } from './carry-forward.ts';
import { UserError } from './errors.ts';
import { groupFamilyCodes } from './groups.ts';
import { ledgerBalancesAsOn, ledgerEntries, type Period } from './reports.ts';

const { auditLog, bankDates, ledgers } = schema;

export type BankEntry = {
  /** The voucher's type code, with its number: what a bank date is kept by. */
  type: string;
  typeName: string;
  no: string;
  date: string;
  particulars: string;
  refNo: string;
  narration: string;
  dr: number;
  cr: number;
  bankDate: string | null;
  /** From the year before this one. */
  last: boolean;
};

export type BankReconciliation = BankBalances & {
  bank: number;
  ledger: { code: string; name: string };
  rows: BankEntry[];
};

/** The ledgers under Bank Accounts, or a sub group of it. */
export async function bankAccounts(db: Db, bookId: string) {
  const groups = await groupFamilyCodes(db, bookId, [BANK_GROUP]);
  if (!groups.length) return [];
  return db
    .select({ code: ledgers.accCode, name: ledgers.accName })
    .from(ledgers)
    .where(and(eq(ledgers.bookId, bookId), inArray(ledgers.grpCode, groups)))
    .orderBy(asc(ledgers.accName));
}

const keyOf = (e: { type: string; no: string }) => `${e.type}|${e.no}`;

/** An account's entries up to a day, one per voucher, with their bank dates. */
async function entriesUpTo(db: Db, bookId: string, accCode: string, to: string, last: boolean) {
  const kept = new Map(
    (
      await db
        .select()
        .from(bankDates)
        .where(and(eq(bankDates.bookId, bookId), eq(bankDates.accCode, accCode)))
    ).map((d) => [keyOf({ type: d.vchrType, no: d.vchrNo }), d]),
  );
  const byVoucher = new Map<string, BankEntry>();
  for (const e of await ledgerEntries(db, bookId, accCode, { to })) {
    const key = keyOf({ type: e.typeCode, no: e.vchrNo });
    const seen = byVoucher.get(key);
    const amount = round2((seen ? seen.dr - seen.cr : 0) + e.debit - e.credit);
    byVoucher.set(key, {
      type: e.typeCode,
      typeName: e.type,
      no: e.vchrNo,
      date: e.date,
      particulars: seen?.particulars || e.particulars,
      refNo: e.refNo,
      narration: e.narration,
      dr: Math.max(0, amount),
      cr: Math.max(0, -amount),
      bankDate: null,
      last,
    });
  }
  const rows = [...byVoucher.values()].filter((r) => r.dr || r.cr);
  for (const r of rows) {
    const d = kept.get(keyOf(r));
    if (d && Number(d.amount) === round2(r.dr - r.cr)) r.bankDate = d.bankDate;
  }
  return { rows, used: kept.size > 0 };
}

/** The year before, when it has the same account (codes are carried over with the year). */
async function lastYear(db: Db, yearId: string, account: { code: string; name: string }) {
  const y = await previousYear(db, yearId);
  if (!y) return null;
  const same = (await bankAccounts(db, y.bookId)).some(
    (b) => b.code === account.code && b.name === account.name,
  );
  return same ? y : null;
}

const accountOf = async (db: Db, bookId: string, accCode: string) =>
  (await bankAccounts(db, bookId)).find((b) => b.code === accCode);

export async function bankReconciliation(
  db: Db,
  ctx: { bookId: string; yearId: string },
  accCode: string,
  p: Period,
): Promise<BankReconciliation | null> {
  const account = await accountOf(db, ctx.bookId, accCode);
  if (!account) return null;
  const own = await entriesUpTo(db, ctx.bookId, accCode, p.to, false);
  const y = await lastYear(db, ctx.yearId, account);
  const old = y ? await entriesUpTo(db, y.bookId, accCode, y.toDate, true) : null;
  const all = [...(old?.used ? old.rows : []), ...own.rows];
  const book =
    (await ledgerBalancesAsOn(db, ctx.bookId, p.to)).find((b) => b.accCode === accCode)?.balance ??
    0;
  return {
    ledger: account,
    ...bankBalances(book, all, p.to),
    rows: all.filter((r) => (!r.last && r.date >= p.from) || !r.bankDate || r.bankDate >= p.from),
  };
}

/** Sets or clears the bank dates typed on the page. */
export async function saveBankDates(
  db: Db,
  ctx: { bookId: string; yearId: string; userName: string },
  accCode: string,
  dates: { type: string; no: string; last?: boolean; date: string | null }[],
): Promise<{ saved: number }> {
  const account = await accountOf(db, ctx.bookId, accCode);
  if (!account) throw new UserError(bm.notABank);
  const isDay = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d; // prettier-ignore
  if (dates.some((d) => d.date !== null && !isDay(d.date))) throw new UserError(bm.badDate);

  const y = dates.some((d) => d.last) ? await lastYear(db, ctx.yearId, account) : null;
  const amounts = async (bookId: string, last: boolean) =>
    new Map(
      (await entriesUpTo(db, bookId, accCode, '9999-12-31', last)).rows.map((r) => [
        keyOf(r),
        round2(r.dr - r.cr),
      ]),
    );
  const own = await amounts(ctx.bookId, false);
  const old = y ? await amounts(y.bookId, true) : null;

  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    for (const d of dates) {
      const amount = (d.last ? old : own)?.get(keyOf(d));
      if (amount === undefined) throw new UserError(bm.noEntry);
      const bookId = d.last ? y!.bookId : ctx.bookId;
      const entry = { bookId, accCode, vchrType: d.type, vchrNo: d.no };
      if (d.date === null) {
        await tx
          .delete(bankDates)
          .where(
            and(
              eq(bankDates.bookId, bookId),
              eq(bankDates.accCode, accCode),
              eq(bankDates.vchrType, d.type),
              eq(bankDates.vchrNo, d.no),
            ),
          );
        continue;
      }
      const set = {
        amount: amount.toFixed(2),
        bankDate: d.date,
        savedBy: ctx.userName,
        savedAt: new Date(),
      };
      await tx
        .insert(bankDates)
        .values({ ...entry, ...set })
        .onConflictDoUpdate({
          target: [bankDates.bookId, bankDates.accCode, bankDates.vchrType, bankDates.vchrNo],
          set,
        });
    }
    if (dates.length)
      await tx.insert(auditLog).values({
        bookId: ctx.bookId,
        userName: ctx.userName,
        action: 'UPDATE',
        tableName: 'Bank Reconciliation',
        recordKey: account.name,
        details: `${dates.length} bank date(s)`,
      });
  });
  return { saved: dates.length };
}
