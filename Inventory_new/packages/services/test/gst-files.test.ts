// The GST portal's files from the book's own bills (owner, 2026-12-26); their shape is checked in
// core's gst-files.test.ts.
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { gstFileMessages as gf } from '@qi/core';
import { openDatabase, sql, type Db } from '@qi/db';
import {
  UserError,
  cancelSale,
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  gstr1Portal,
  gstr3bPortal,
  gstr3bReport,
  savePurchase,
  saveSale,
  updateCompany,
  type PostingContext,
  type SaleInput,
} from '../src/index.ts';

const ACC = 'acc-1';
const ME = '27AAPFU0939F1ZV';
const MAY = { from: '2026-05-01', to: '2026-05-31' };
let db: Db;
let ctx: PostingContext & { companyStateCode: string };
let companyId: string;

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE bank_dates, supplier_formats, audit_log, return_lines, returns, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sample Traders', add1: 'MG Road', gstin: ME }, 1000);
  companyId = company.id;
  const year = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: year.bookId, userName: 'admin', fyFrom: '2026-04-01', fyTo: '2027-03-31', financialYearLabel: '2026-2027', companyStateCode: '27' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'North Foods', under: 'L007', gstin: '27AABCU9603R1ZN', ...place });
  await createStockItem(db, ctx.bookId, { code: 'G', name: 'Ghee', unit: 'Kgs', regType: 'Taxable', gstRate: '5%', hsn: '0405', opQty: '100' });
  await createStockItem(db, ctx.bookId, { code: 'M', name: 'Milk', unit: 'Ltr', regType: 'Exempt', hsn: '0401', opQty: '100' });
}); // prettier-ignore

const sale = (billNo: string, gstNo = ''): SaleInput => ({
  billNo, billDate: '2026-05-10', custName: 'Buyer', custCode: null, isCash: true, billDiscPct: 0, billDiscAmt: 0, gstNo, state: 'Maharashtra', stateCode: '27', interState: false,
  lines: [
    { itemCode: 'G', itemName: 'Ghee', hsnNo: '0405', unit: 'Kgs', qty: 2, rate: 500, disP: 0, disA: 0, gstRate: 5 },
    { itemCode: 'M', itemName: 'Milk', hsnNo: '0401', unit: 'Ltr', qty: 1, rate: 60, disP: 0, disA: 0, gstRate: 0 },
  ],
} as unknown as SaleInput); // prettier-ignore

test('GSTR-1: bills, exempt goods by their item, and cancelled numbers counted', async () => {
  await saveSale(db, ctx, sale('S-1', '27AABCU9603R1ZN'));
  await saveSale(db, ctx, sale('S-2'));
  await saveSale(db, ctx, sale('S-3'));
  await cancelSale(db, ctx, 'S-3');
  const { file, problems } = await gstr1Portal(db, ctx, MAY);
  expect(problems).toEqual([]);
  expect(file).toMatchObject({ gstin: ME, fp: '052026' });
  expect(file.b2b!.map((b) => b.inv.map((i) => i.inum))).toEqual([['S-1']]);
  expect(file.b2cs).toMatchObject([{ txval: 1000, camt: 25, samt: 25, pos: '27' }]);
  expect(file.nil!.inv).toEqual([
    { sply_ty: 'INTRAB2B', expt_amt: 60, nil_amt: 0, ngsup_amt: 0 },
    { sply_ty: 'INTRAB2C', expt_amt: 60, nil_amt: 0, ngsup_amt: 0 },
  ]);
  expect(file.doc_issue!.doc_det[0]!.docs).toEqual([
    { num: 1, from: 'S-1', to: 'S-3', totnum: 3, cancel: 1, net_issue: 2 },
  ]);
});

test('GSTR-3B has the report’s own figures', async () => {
  await saveSale(db, ctx, sale('S-1'));
  await savePurchase(db, ctx, {
    billNo: 'PB-1', billDate: '2026-05-02', suppCode: 'AC0001', interState: false,
    lines: [{ itemCode: 'G', itemName: 'Ghee', qty: 1, rate: 400, disP: 0, disA: 0, gstRate: 5 }],
  }); // prettier-ignore
  const { file } = await gstr3bPortal(db, ctx, MAY);
  const r = await gstr3bReport(db, ctx, MAY);
  expect(file.sup_details.osup_det).toMatchObject({
    txval: r.outward.taxable,
    camt: r.outward.cgst,
  });
  expect(file.sup_details.osup_nil_exmp.txval).toBe(60);
  expect(file.itc_elg.itc_net).toEqual({ iamt: 0, camt: 10, samt: 10, csamt: 0 });
});

test('needs one return’s period and the company’s GSTIN', async () => {
  const why = (p: Promise<unknown>) => p.then(() => '', (e: UserError) => e.message); // prettier-ignore
  const year = { from: '2026-04-01', to: '2027-03-31' };
  expect(await why(gstr1Portal(db, ctx, year))).toBe(gf.period);
  expect(await why(gstr3bPortal(db, ctx, year))).toBe(gf.period);
  await updateCompany(db, ACC, companyId, { compName: 'Sample Traders', add1: 'MG Road' });
  expect(await why(gstr1Portal(db, ctx, MAY))).toBe(gf.noGstin);
});
