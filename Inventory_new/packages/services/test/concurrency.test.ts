// Many users at once (launch checklist, 2026-11-15). Meaningful on a real Postgres: run with
// QI_TEST_PG_URL set (PGlite runs one statement at a time, so it can't race).
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { openDatabase, sql, type Db } from '@qi/db';
import {
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  listVouchers,
  savePurchase,
  saveSale,
  saveVoucher,
  stockInHand,
  type PostingContext,
  type SaleInput,
} from '../src/index.ts';

const ACC = 'acc-1';
let db: Db;
let ctx: PostingContext;

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE audit_log, return_lines, returns, stock_journal_lines, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_roles, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sharma Traders' }, 1000);
  const y = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: y.bookId, userName: 'admin', fyFrom: '2026-04-01', fyTo: '2027-03-31', financialYearLabel: '2026-2027' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'Bharat Suppliers', under: 'L007', ...place }); // AC0001
  await createLedger(db, ctx.bookId, { name: 'Cash', under: 'A003', ...place }); // AC0002
  await createLedger(db, ctx.bookId, { name: 'Acme', under: 'A007', ...place }); // AC0003
  await createStockItem(db, ctx.bookId, { code: 'IT01', name: 'Rice', unit: 'Kgs', regType: 'Taxable', gstRate: '18%' });
  await savePurchase(db, ctx, {
    billNo: 'PB-0001', billDate: '2026-04-05', suppCode: 'AC0001', interState: false,
    lines: [{ itemCode: 'IT01', itemName: 'Rice', unit: 'Kgs', qty: 10, rate: 50, disP: 0, disA: 0, gstRate: 18 }],
  });
}); // prettier-ignore

const sale = (billNo: string, qty: number): SaleInput => ({
  billNo, billDate: '2026-04-10', isCash: true, custCode: null, custName: 'Walk-in',
  billDiscPct: 0, billDiscAmt: 0, interState: false,
  lines: [{ itemCode: 'IT01', itemName: 'Rice', unit: 'Kgs', qty, rate: 80, disP: 0, disA: 0, gstRate: 18 }],
}); // prettier-ignore

describe('Many users at once', () => {
  test('ten sales saved together: all saved, each with its own voucher number', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => saveSale(db, ctx, sale(`SB-${100 + i}`, 1))),
    );
    const failed = results.filter((r) => r.status === 'rejected');
    expect(failed.map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
    const nos = (await listVouchers(db, ctx.bookId, ['SAL'])).map((v) => v.vchrNo);
    expect(new Set(nos).size).toBe(10);
    expect((await stockInHand(db, ctx.bookId, ['IT01'])).get('IT01')).toBe(0);
  });

  test('stock can not be oversold by two sales at the same moment', async () => {
    // 10 kg in hand; two users each sell 6 kg at once: one must be refused.
    const results = await Promise.allSettled([
      saveSale(db, ctx, sale('SB-201', 6)),
      saveSale(db, ctx, sale('SB-202', 6)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await stockInHand(db, ctx.bookId, ['IT01'])).get('IT01')).toBe(4);
  });

  test('the same bill number from two users: one is saved, the other told to save again', async () => {
    const results = await Promise.allSettled([
      saveSale(db, ctx, sale('SB-300', 1)),
      saveSale(db, ctx, sale('SB-300', 1)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const why = (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason;
    expect(String(why.message)).toContain('already exists');
  });

  test('ten receipts saved together get ten different numbers', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        saveVoucher(db, ctx, {
          vchrType: 'RCP', date: '2026-04-12', partyCode: 'AC0003',
          lines: [{ accCode: 'AC0002', dr: 10, cr: 0 }, { accCode: 'AC0003', dr: 0, cr: 10 }],
        }),
      ),
    ); // prettier-ignore
    const failed = results.filter((r) => r.status === 'rejected');
    expect(failed.map((r) => String((r as PromiseRejectedResult).reason))).toEqual([]);
    const nos = (await listVouchers(db, ctx.bookId, ['RCP'])).map((v) => v.vchrNo);
    expect(new Set(nos).size).toBe(10);
  });
});
