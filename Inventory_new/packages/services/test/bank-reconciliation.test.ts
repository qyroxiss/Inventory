// Bank Reconciliation (owner, 2026-12-26): bank dates kept by voucher, and what they make of it.
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { bankMessages as bm } from '@qi/core';
import { openDatabase, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  bankAccounts,
  bankReconciliation,
  createCompany,
  createLedger,
  createYear,
  deleteDocuments,
  exportBackup,
  listVouchers,
  saveBankDates,
  saveVoucher,
  updateVoucher,
  type PostingContext,
} from '../src/index.ts';

const ACC = 'acc-1';
let db: Db;
let ctx: PostingContext & { yearId: string; role: string };
let companyId: string;
const MAY = { from: '2026-05-01', to: '2026-05-31' };
const BANK = 'AC0001';

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE bank_dates, supplier_formats, audit_log, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sample Traders', add1: 'MG Road' }, 1000);
  companyId = company.id;
  const year = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: year.bookId, yearId: year.id, role: 'Admin', userName: 'admin', fyFrom: '2026-04-01', fyTo: '2027-03-31', financialYearLabel: '2026-2027' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'City Bank', under: 'A002', openingBalance: '1000', drCr: 'Dr', ...place });
  await createLedger(db, ctx.bookId, { name: 'North Foods', under: 'L007', ...place }); // AC0002
}); // prettier-ignore

/** Money out of the bank (or into it) on a day; returns the voucher's number. */
const pay = async (date: string, amount: number, into = false, no?: string) => {
  const lines = [
    { accCode: 'AC0002', dr: into ? 0 : amount, cr: into ? amount : 0 },
    { accCode: BANK, dr: into ? amount : 0, cr: into ? 0 : amount },
  ];
  const r = await saveVoucher(db, ctx, {
    vchrType: into ? 'BNK' : 'BPAY', date, lines, partyCode: 'AC0002', ...(no ? { vchrNo: no } : {}),
  } as Parameters<typeof saveVoucher>[2]); // prettier-ignore
  return r.vchrNo;
};
const see = (p = MAY) => bankReconciliation(db, ctx, BANK, p);
const mark = (dates: { type: string; no: string; date: string | null; last?: boolean }[]) =>
  saveBankDates(db, ctx, BANK, dates);
const rejects = async (p: Promise<unknown>, message: string) => {
  const err = await p.then(() => null, (e: unknown) => e); // prettier-ignore
  expect(err).toBeInstanceOf(UserError);
  expect((err as UserError).message).toBe(message);
};

test('only bank accounts are offered', async () => {
  expect((await bankAccounts(db, ctx.bookId)).map((b) => b.name)).toContain('City Bank');
  expect((await bankAccounts(db, ctx.bookId)).map((b) => b.name)).not.toContain('North Foods');
  expect(await bankReconciliation(db, ctx, 'AC0002', MAY)).toBeNull();
});

describe('one account', () => {
  test('the books, what the bank has not seen, and the bank', async () => {
    const paid = await pay('2026-05-04', 300);
    const got = await pay('2026-05-06', 500, true);
    let r = (await see())!;
    expect(r).toMatchObject({ book: 1200, notInBankDr: 500, notInBankCr: 300, bank: 1000 });
    expect(r.rows.map((x) => [x.no, x.particulars, x.dr, x.cr, x.bankDate])).toEqual([
      [paid, 'North Foods', 0, 300, null],
      [got, 'North Foods', 500, 0, null],
    ]);
    expect(await mark([{ type: 'BPAY', no: paid, date: '2026-05-08' }])).toEqual({ saved: 1 });
    r = (await see())!;
    expect(r).toMatchObject({ book: 1200, notInBankDr: 500, notInBankCr: 0, bank: 700 });
    // Taken off again.
    await mark([{ type: 'BPAY', no: paid, date: null }]);
    expect((await see())!.bank).toBe(1000);
  });
  test('an entry from an earlier month stays in the list until the bank has it', async () => {
    const no = await pay('2026-04-28', 200);
    expect((await see())!.rows.map((x) => x.no)).toEqual([no]);
    await mark([{ type: 'BPAY', no, date: '2026-05-02' }]);
    expect((await see())!.rows).toHaveLength(1); // it came into the bank in May
    await mark([{ type: 'BPAY', no, date: '2026-04-30' }]);
    expect((await see())!.rows).toHaveLength(0);
    expect((await see())!.bank).toBe(800);
  });
  test('an amount changed since then waits for its bank date again', async () => {
    const no = await pay('2026-05-04', 300);
    await mark([{ type: 'BPAY', no, date: '2026-05-08' }]);
    const [v] = await listVouchers(db, ctx.bookId, ['BPAY']);
    await updateVoucher(db, ctx, v!.id, {
      date: '2026-05-04', partyCode: 'AC0002',
      lines: [{ accCode: 'AC0002', dr: 350, cr: 0 }, { accCode: BANK, dr: 0, cr: 350 }],
    } as Parameters<typeof updateVoucher>[3]); // prettier-ignore
    expect((await see())!.rows[0]).toMatchObject({ cr: 350, bankDate: null });
  });
  test('a deleted voucher takes its bank date with it, as its number is used again', async () => {
    const no = await pay('2026-05-04', 300);
    await mark([{ type: 'BPAY', no, date: '2026-05-08' }]);
    const [v] = await listVouchers(db, ctx.bookId, ['BPAY']);
    await deleteDocuments(db, ctx, 'voucher', [v!.id]);
    expect(await pay('2026-05-20', 300)).toBe(no);
    expect((await see())!.rows[0]).toMatchObject({ no, bankDate: null });
  });
  test('says when an entry is no longer there', async () => {
    await rejects(mark([{ type: 'BPAY', no: 'BPAY-999', date: '2026-05-08' }]), bm.noEntry);
    await rejects(saveBankDates(db, ctx, 'AC0002', []), bm.notABank);
    expect(await db.select().from(schema.bankDates)).toEqual([]);
  });
  test('goes into the backup', async () => {
    const no = await pay('2026-05-04', 300);
    await mark([{ type: 'BPAY', no, date: '2026-05-08' }]);
    const backup = await exportBackup(db, ACC, companyId);
    expect(backup.years[0]!.tables.bankDates).toHaveLength(1);
  });
});

test("last year's cheque, cashed this year, is this year's to mark", async () => {
  const no = await pay('2027-03-29', 400);
  await mark([{ type: 'BPAY', no: await pay('2027-03-01', 100), date: '2027-03-02' }]);
  const next = await createYear(db, ACC, companyId, { yearName: '2027-2028', fromDate: '01/04/2027', toDate: '31/03/2028', copyFromPrevious: true }); // prettier-ignore
  const old = ctx;
  ctx = { ...ctx, bookId: next.bookId, yearId: next.id, fyFrom: '2027-04-01', fyTo: '2028-03-31' };
  const APRIL = { from: '2027-04-01', to: '2027-04-30' };
  expect(await see(APRIL)).toMatchObject({ book: 500, notInBankCr: 400, bank: 900 });
  expect((await see(APRIL))!.rows).toHaveLength(1); // the one marked last year is done with
  const [row] = (await see(APRIL))!.rows;
  expect(row).toMatchObject({ no, last: true, date: '2027-03-29' });
  await mark([{ type: 'BPAY', no, last: true, date: '2027-04-03' }]);
  expect(await see(APRIL)).toMatchObject({ book: 500, notInBankCr: 0, bank: 500 });
  // Last year still ends with it on its way.
  ctx = old;
  expect((await see({ from: '2027-03-01', to: '2027-03-31' }))!.bank).toBe(900);
});
