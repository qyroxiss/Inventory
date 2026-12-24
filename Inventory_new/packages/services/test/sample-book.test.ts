// A month of trading, worked out by hand first, then checked against every report (2026-11-15,
// launch checklist: "each report checked against a hand-computed sample book").
//
// Company in Maharashtra (27). Openings: Cash 50,000 Dr, Owner Capital 50,000 Cr.
//   P1  05-04  Bharat (MH)  Rice 100 kg @ 50 = 5,000 + CGST 450 + SGST 450        = 5,900 credit
//   P2  06-04  Delhi Mills  Sugar 50 kg @ 40 = 2,000 + IGST 240                    = 2,240 credit
//   S1  10-04  Acme (MH)    Rice 40 kg @ 80 = 3,200, less 10% before tax = 2,880
//                           + CGST 259.20 + SGST 259.20 = 3,398.40 → 3,398       credit
//   S2  12-04  walk-in      Sugar 10 kg @ 60 = 600 + CGST 36 + SGST 36            = 672 cash
//   BNK 15-04  Acme pays 2,000 into HDFC Bank
//   PAY 16-04  Bharat paid 3,000 in cash
//   PRT 18-04  10 kg rice back to Bharat: 500 + 45 + 45                            = 590
//   SRT 20-04  4 kg rice back from Acme: 320 less 10% = 288 + 25.92 + 25.92 = 339.84 → 340
//   JNL 25-04  Rent 1,000 paid in cash
//
// Stock: rice 100 − 40 − 10 + 4 = 54 kg, sugar 50 − 10 = 40 kg; at the last purchase rates
//   54 × 50 + 40 × 40 = 4,300.
// Trading: Sales 3,200 + 600 − 320 = 3,480; Purchases 5,000 + 2,000 − 500 = 6,500;
//   gross profit = 3,480 + 4,300 − 6,500 = 1,280.
// P&L: Discount 320 − 32 = 288, Rent 1,000, Round Off 0.40 + 0.16 → 1,288.56; net loss 8.56.
// Balances: Acme 3,398 − 2,000 − 340 = 1,058 Dr; Bharat 5,900 − 3,000 − 590 = 2,310 Cr;
//   Delhi 2,240 Cr; Cash 50,000 + 672 − 3,000 − 1,000 = 46,672 Dr; Bank 2,000 Dr.
// GST (the suppliers are registered, so their tax is ITC): outward 2,880 + 600 − 288 = 3,192 taxable, CGST = SGST = 259.20 + 36 − 25.92 = 269.28;
//   ITC CGST = SGST = 450 − 45 = 405, IGST 240.
// Balance Sheet: Capital 50,000 + creditors 4,550 + taxes (538.56 − 1,050 = −511.44) − loss 8.56
//   = 54,030 = Cash 46,672 + Bank 2,000 + Acme 1,058 + stock 4,300.
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { openDatabase, sql, type Db } from '@qi/db';
import {
  balanceSheetReport,
  deleteCompany,
  exportBackup,
  getYear,
  listBookIndex,
  restoreBackup,
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  gstr3bReport,
  outstandingReport,
  profitLossReport,
  saveReturn,
  savePurchase,
  saveSale,
  saveVoucher,
  stockSummary,
  trialBalanceReport,
  type PostingContext,
} from '../src/index.ts';

const ACC = 'acc-1';
const year = { from: '2026-04-01', to: '2027-03-31' };
let db: Db;
let ctx: PostingContext;
let companyId = '';

beforeAll(async () => {
  ({ db } = await openDatabase());
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE audit_log, return_lines, returns, stock_journal_lines, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_roles, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sharma Traders', state: 'Maharashtra' }, 1000);
  companyId = company.id;
  const y = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: y.bookId, userName: 'admin', fyFrom: year.from, fyTo: year.to, financialYearLabel: '2026-2027' };
  const mh = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'Bharat Suppliers', under: 'L007', gstin: '27ABCDE1234F1Z0', ...mh }); // AC0001
  await createLedger(db, ctx.bookId, { name: 'Delhi Mills', under: 'L007', gstin: '07PQRST5678K1Z4', city: 'Delhi', state: 'Delhi', pincode: '110001' }); // AC0002
  await createLedger(db, ctx.bookId, { name: 'Acme Traders', under: 'A007', ...mh }); // AC0003
  await createLedger(db, ctx.bookId, { name: 'Cash', under: 'A003', openingBalance: '50000', drCr: 'Dr', ...mh }); // AC0004
  await createLedger(db, ctx.bookId, { name: 'HDFC Bank', under: 'A002', ...mh }); // AC0005
  await createLedger(db, ctx.bookId, { name: 'Owner Capital', under: 'L002', openingBalance: '50000', drCr: 'Cr', ...mh }); // AC0006
  await createLedger(db, ctx.bookId, { name: 'Rent', under: 'E002', ...mh }); // AC0007
  await createStockItem(db, ctx.bookId, { code: 'IT01', name: 'Rice', unit: 'Kgs', regType: 'Taxable', gstRate: '18%', hsn: '1006' });
  await createStockItem(db, ctx.bookId, { code: 'IT02', name: 'Sugar', unit: 'Kgs', regType: 'Taxable', gstRate: '12%', hsn: '1701' });

  const line = (itemCode: string, itemName: string, qty: number, rate: number, gstRate: number) =>
    ({ itemCode, itemName, unit: 'Kgs', qty, rate, disP: 0, disA: 0, gstRate });
  await savePurchase(db, ctx, { billNo: 'PB-0001', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [line('IT01', 'Rice', 100, 50, 18)] });
  await savePurchase(db, ctx, { billNo: 'PB-0002', billDate: '2026-04-06', suppCode: 'AC0002', interState: true, lines: [line('IT02', 'Sugar', 50, 40, 12)] });
  await saveSale(db, ctx, {
    billNo: 'SB-0001', billDate: '2026-04-10', isCash: false, custCode: 'AC0003', custName: 'Acme Traders',
    billDiscPct: 10, billDiscAmt: 0, interState: false, lines: [line('IT01', 'Rice', 40, 80, 18)],
  });
  await saveSale(db, ctx, {
    billNo: 'SB-0002', billDate: '2026-04-12', isCash: true, custCode: null, custName: 'Walk-in',
    billDiscPct: 0, billDiscAmt: 0, interState: false, lines: [line('IT02', 'Sugar', 10, 60, 12)],
  });
  await saveVoucher(db, ctx, {
    vchrType: 'BNK', date: '2026-04-15', partyCode: 'AC0003',
    lines: [{ accCode: 'AC0005', dr: 2000, cr: 0 }, { accCode: 'AC0003', dr: 0, cr: 2000 }],
    bills: [{ accCode: 'AC0003', billNo: 'BNK-001', refType: 'On Account', amount: 2000 }],
  });
  await saveVoucher(db, ctx, {
    vchrType: 'PAY', date: '2026-04-16', partyCode: 'AC0001',
    lines: [{ accCode: 'AC0001', dr: 3000, cr: 0 }, { accCode: 'AC0004', dr: 0, cr: 3000 }],
    bills: [{ accCode: 'AC0001', billNo: 'PAY-001', refType: 'On Account', amount: 3000 }],
  });
  await saveReturn(db, ctx, 'PRT', { returnNo: '', returnDate: '2026-04-18', againstBillNo: 'PB-0001', lines: [{ srcLineNo: 1, qty: 10 }] });
  await saveReturn(db, ctx, 'SRT', { returnNo: '', returnDate: '2026-04-20', againstBillNo: 'SB-0001', lines: [{ srcLineNo: 1, qty: 4 }] });
  await saveVoucher(db, ctx, {
    vchrType: 'JNL', date: '2026-04-25', narration: 'Rent for April',
    lines: [{ accCode: 'AC0007', dr: 1000, cr: 0 }, { accCode: 'AC0004', dr: 0, cr: 1000 }],
  });
}); // prettier-ignore

describe('A hand-worked month of trading', () => {
  test('Stock Summary: quantities and value at the last purchase rate', async () => {
    const rows = await stockSummary(db, ctx.bookId, year);
    expect(rows.map((r) => [r.name, r.closing])).toEqual([
      ['Rice', 54],
      ['Sugar', 40],
    ]);
  });

  test('Profit & Loss: gross profit 1,280, net loss 8.56', async () => {
    const pl = await profitLossReport(db, ctx.bookId, year.to);
    expect(pl.trading.closingStock).toBe(4300);
    expect(pl.trading.gross).toBe(1280);
    expect(pl.pl.net).toBe(-8.56);
  });

  test('Trial Balance agrees, with each party at its hand-worked balance', async () => {
    const t = await trialBalanceReport(db, ctx.bookId, year.to);
    expect(t.difference).toBe(0);
    expect(t.debit).toBe(t.credit);
    const bal = (name: string) => t.rows.find((r) => r.accName === name)!;
    expect(bal('Acme Traders')).toMatchObject({ debit: 1058, credit: 0 });
    expect(bal('Bharat Suppliers')).toMatchObject({ debit: 0, credit: 2310 });
    expect(bal('Delhi Mills')).toMatchObject({ debit: 0, credit: 2240 });
    expect(bal('Cash')).toMatchObject({ debit: 46672, credit: 0 });
    expect(bal('HDFC Bank')).toMatchObject({ debit: 2000, credit: 0 });
    expect(bal('Rent')).toMatchObject({ debit: 1000 });
  });

  test('Balance Sheet: 54,030 on both sides, no difference', async () => {
    const bs = await balanceSheetReport(db, ctx.bookId, year.to);
    expect(bs.profit).toBe(-8.56);
    expect(bs.closingStock).toBe(4300);
    expect(bs.difference).toBe(0);
    expect(bs.total).toBe(54030);
  });

  test('GSTR-3B: outward net of the sales return, ITC net of the purchase return', async () => {
    const g = await gstr3bReport(db, { bookId: ctx.bookId, companyStateCode: '27' }, year);
    expect(g.outward).toMatchObject({ taxable: 3192, cgst: 269.28, sgst: 269.28, igst: 0 });
    expect(g.itc).toEqual({ igst: 240, cgst: 405, sgst: 405 });
  });

  test('Outstanding: what each party still owes or is owed', async () => {
    const open = await outstandingReport(db, ctx.bookId, '2026-04-30');
    const pending = (billNo: string) => open.find((b) => b.billNo === billNo)?.pending;
    expect(pending('SB-0001')).toBe(1058);
    expect(pending('PB-0001')).toBe(2310);
    expect(pending('PB-0002')).toBe(2240);
    // The walk-in cash sale leaves nothing outstanding.
    expect(pending('SB-0002')).toBeUndefined();
  });
});

describe('Backup and restore', () => {
  test('a restored backup gives exactly the same reports', async () => {
    const reports = async (bookId: string) => ({
      tb: await trialBalanceReport(db, bookId, year.to),
      pl: await profitLossReport(db, bookId, year.to),
      bs: await balanceSheetReport(db, bookId, year.to),
      stock: await stockSummary(db, bookId, year),
      gst: await gstr3bReport(db, { bookId, companyStateCode: '27' }, year),
    });
    const before = await reports(ctx.bookId);
    // Through JSON, as the downloaded file is.
    const file = JSON.parse(JSON.stringify(await exportBackup(db, ACC, companyId)));
    await deleteCompany(db, ACC, companyId);
    expect((await restoreBackup(db, ACC, file)).restored).toBe(true);
    const [company] = await listBookIndex(db, ACC);
    const restored = await getYear(db, ACC, company!.years[0]!.id);
    expect(restored!.bookId).not.toBe(ctx.bookId);
    const after = await reports(restored!.bookId);
    expect(after).toEqual(before);
  });
});
