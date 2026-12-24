// A Receipt or Payment for several parties under one number (owner, 2026-12-24, Food & Dairy):
// the voucher itself, then every place that shows it.

import { beforeAll, describe, expect, test } from 'vitest';
import { cashBankDraft, debitNoteDraft, type CashRow } from '@qi/core';
import { openDatabase, type Db } from '@qi/db';
import {
  cancelVoucher,
  createCompany,
  createLedger,
  createYear,
  dayBook,
  getDashboard,
  ledgerStatementReport,
  listVouchers,
  outstandingReport,
  saveVoucher,
  trialBalanceReport,
  updateVoucher,
  voucherForPrint,
  voucherLinesOf,
  type PostingContext,
} from '../src/index.ts';

const year = { from: '2026-04-01', to: '2027-03-31' };
const CASH = 'AC0001';
let db: Db;
let ctx: PostingContext;
let id: string;

const rows: CashRow[] = [
  { accCode: 'AC0002', amount: 500, narration: 'May bill' },
  { accCode: 'AC0003', amount: 250.5, narration: '' },
  { accCode: 'AC0002', amount: 100, narration: 'Old balance' },
];
const input = (list: CashRow[], receipt = true) => {
  const d = cashBankDraft(receipt, false, CASH, list, receipt ? 'RCP-001' : 'PAY-001');
  return { ...d, vchrNo: receipt ? 'RCP-001' : 'PAY-001', date: '2026-05-10', refNo: '' };
};

beforeAll(async () => {
  ({ db } = await openDatabase());
  const company = await createCompany(db, 'acc-1', { compName: 'Sample Agency', add1: 'Road' }, 1000);
  const y = await createYear(db, 'acc-1', company.id, {
    yearName: '2026-2027',
    fromDate: '01/04/2026',
    toDate: '31/03/2027',
  });
  ctx = {
    bookId: y.bookId,
    userName: 'admin',
    fyFrom: year.from,
    fyTo: year.to,
    financialYearLabel: '2026-2027',
  };
  const at = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'Cash', under: 'A003', ...at });
  await createLedger(db, ctx.bookId, { name: 'Gupta Store', under: 'A007', ...at });
  await createLedger(db, ctx.bookId, { name: 'Verma Sweets', under: 'A007', ...at });
  ({ id } = await saveVoucher(db, ctx, input(rows)));
}); // prettier-ignore

describe('One receipt for several parties', () => {
  test('one number, one cash line for the total, a line for each entry', async () => {
    const lines = await voucherLinesOf(db, ctx.bookId, id);
    expect(lines.map((l) => [l.accName, l.dr, l.cr, l.narration])).toEqual([
      ['Cash', 850.5, 0, null],
      ['Gupta Store', 0, 500, 'May bill'],
      ['Verma Sweets', 0, 250.5, ''],
      ['Gupta Store', 0, 100, 'Old balance'],
    ]);
    const t = await trialBalanceReport(db, ctx.bookId, year.to);
    expect(t.rows.find((r) => r.accName === 'Gupta Store')).toMatchObject({ credit: 600 });
    expect(t.debit).toBe(t.credit);
  });

  test('the View list, the Day Book and the Dashboard name the first party and how many more', async () => {
    const [v] = await listVouchers(db, ctx.bookId, ['RCP', 'BNK']);
    // Gupta Store twice is one party.
    expect(v).toMatchObject({ netAmount: 850.5, partyName: 'Gupta Store', more: 1 });
    const [d] = await dayBook(db, ctx.bookId, year);
    expect(d).toMatchObject({ particulars: 'Gupta Store + 1 more', debit: 850.5, credit: 850.5 });
    const home = await getDashboard(db, ctx, new Date('2026-05-10T10:00:00Z'));
    expect(home.recent[0]).toMatchObject({ party: 'Gupta Store + 1 more', amount: 850.5 });
  });

  test("a party's statement has its own entries and narrations; Cash has them all", async () => {
    const gupta = await ledgerStatementReport(db, ctx.bookId, 'AC0002', year);
    expect(gupta!.rows.map((r) => [r.particulars, r.narration, r.credit])).toEqual([
      ['Cash', 'May bill', 500],
      ['Cash', 'Old balance', 100],
    ]);
    const verma = await ledgerStatementReport(db, ctx.bookId, 'AC0003', year);
    expect(verma!.rows.map((r) => [r.narration, r.credit])).toEqual([['', 250.5]]);
    const cash = await ledgerStatementReport(db, ctx.bookId, CASH, year);
    expect(cash!.rows.map((r) => [r.particulars, r.narration, r.debit])).toEqual([
      ['Gupta Store + 1 more', 'May bill; Old balance', 850.5],
    ]);
  });

  test('each entry settles its own party', async () => {
    // A Debit Note to a customer is a bill of its own (reports.ts noteSettles).
    const bill = async (party: string, amount: number, vchrNo: string) => {
      const d = debitNoteDraft(party, 'Other', [{ accCode: 'SAL001', amount }], vchrNo);
      return (await saveVoucher(db, ctx, { ...d, vchrNo, date: '2026-05-01' })).id;
    };
    const bills = [await bill('AC0002', 1000, 'DRN-001'), await bill('AC0003', 300, 'DRN-002')];
    const open = await outstandingReport(db, ctx.bookId, year.to);
    expect(open.map((b) => [b.accName, b.pending]).sort()).toEqual([
      ['Gupta Store', 400],
      ['Verma Sweets', 49.5],
    ]);
    for (const b of bills) await cancelVoucher(db, ctx, b);
    const p = await voucherForPrint(db, ctx.bookId, 'RCP-001', ['RCP', 'BNK'], 'cr');
    expect(p!.lines.filter((l) => l.cr > 0)).toHaveLength(3);
    expect(p!.amount).toBe(850.5);
  });

  test('changing it to one party, and cancelling it', async () => {
    await updateVoucher(db, ctx, id, input([rows[1]!]));
    expect((await listVouchers(db, ctx.bookId, ['RCP']))[0]).toMatchObject({
      partyName: 'Verma Sweets',
      netAmount: 250.5,
      more: 0,
    });
    await updateVoucher(db, ctx, id, input(rows));
    await cancelVoucher(db, ctx, id);
    const gupta = await ledgerStatementReport(db, ctx.bookId, 'AC0002', year);
    expect(gupta).toMatchObject({ closing: 0 });
  });

  test('a payment works the same, the other way round', async () => {
    const pay = await saveVoucher(db, ctx, input(rows, false));
    const lines = await voucherLinesOf(db, ctx.bookId, pay.id);
    expect(lines.map((l) => [l.accName, l.dr, l.cr])).toEqual([
      ['Gupta Store', 500, 0],
      ['Verma Sweets', 250.5, 0],
      ['Gupta Store', 100, 0],
      ['Cash', 0, 850.5],
    ]);
    const cash = await ledgerStatementReport(db, ctx.bookId, CASH, year);
    expect(cash!.rows.map((r) => [r.particulars, r.credit])).toEqual([
      ['Gupta Store + 1 more', 850.5],
    ]);
  });
});
