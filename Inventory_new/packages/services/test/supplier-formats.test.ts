// A supplier's bill format, the names remembered for it, items made from a bill, and the MRP kept
// on a purchase line (owner, 2026-12-26).
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { billFormatMessages as fm } from '@qi/core';
import { openDatabase, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  companyPreferences,
  createCompany,
  createLedger,
  createStockItem,
  createStockItems,
  createYear,
  deleteLedger,
  exportBackup,
  listStockItems,
  purchaseBill,
  purchaseLookups,
  rememberBillNames,
  removeSupplierFormat,
  savePurchase,
  saveSupplierFormat,
  setCompanyPreferences,
  supplierFormat,
  updateLedger,
  updatePurchase,
  type PostingContext,
  type PurchaseInput,
} from '../src/index.ts';

const ACC = 'acc-1';
let db: Db;
let ctx: PostingContext;
let companyId: string;
const COLUMNS = { product: 'name', qty: 'qty', rate: 'rate', amount: 'amount' } as const;

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE bank_dates, supplier_formats, audit_log, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sample Traders', add1: 'MG Road' }, 1000);
  companyId = company.id;
  const year = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: year.bookId, userName: 'admin', fyFrom: '2026-04-01', fyTo: '2027-03-31', financialYearLabel: '2026-2027' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'North Foods', under: 'L007', ...place }); // AC0001
  await createLedger(db, ctx.bookId, { name: 'Acme Traders', under: 'A007', ...place }); // AC0002
  await createStockItem(db, ctx.bookId, { code: 'IT01', name: 'Lemon Cake', unit: 'Pcs', regType: 'Taxable', gstRate: '5%', mrp: '99' });
}); // prettier-ignore

const rejects = async (p: Promise<unknown>, message: string) => {
  const err = await p.then(() => null, (e: unknown) => e); // prettier-ignore
  expect(err).toBeInstanceOf(UserError);
  expect((err as UserError).message).toBe(message);
};
const save = (acc = 'AC0001', columns: Record<string, string> = COLUMNS) =>
  saveSupplierFormat(db, ctx, acc, { fileName: 'sample.pdf', columns });

describe('the format on the ledger', () => {
  test('is kept once per supplier, and replaced by the next sample', async () => {
    expect(await supplierFormat(db, ctx.bookId, 'AC0001')).toBeNull();
    await save();
    await rememberBillNames(db, ctx, 'AC0001', { 'LEMON CAKE 130G': 'IT01' });
    await save('AC0001', { ...COLUMNS, mrp: 'mrp' });
    expect(await supplierFormat(db, ctx.bookId, 'AC0001')).toMatchObject({
      fileName: 'sample.pdf',
      columns: { ...COLUMNS, mrp: 'mrp' },
      names: { LEMONCAKE130G: 'IT01' }, // what was learnt stays
      savedBy: 'admin',
    });
    expect(await db.select().from(schema.supplierFormats)).toHaveLength(1);
  });
  test('needs a name, a quantity and a price, and a supplier', async () => {
    await rejects(save('AC0001', { product: 'name', qty: 'qty' }), fm.missing);
    await rejects(save('AC0001', { ...COLUMNS, x: 'nonsense' }), fm.missing);
    await rejects(save('AC0002'), fm.notASupplier);
    await rejects(save('AC9999'), fm.notASupplier);
  });
  test('Purchase knows which suppliers have one', async () => {
    await save();
    const { suppliers, items } = await purchaseLookups(db, ctx.bookId);
    expect(suppliers).toMatchObject([{ code: 'AC0001', hasFormat: true }]);
    expect(items[0]).toMatchObject({ code: 'IT01', mrp: 99 });
    await removeSupplierFormat(db, ctx, 'AC0001');
    expect((await purchaseLookups(db, ctx.bookId)).suppliers[0]!.hasFormat).toBe(false);
  });
  test('goes with the ledger, into the backup and into the next year', async () => {
    await save();
    const backup = await exportBackup(db, ACC, companyId);
    expect(backup.years[0]!.tables.supplierFormats).toHaveLength(1);
    const next = await createYear(db, ACC, companyId, { yearName: '2027-2028', fromDate: '01/04/2027', toDate: '31/03/2028', copyFromPrevious: true }); // prettier-ignore
    expect(await supplierFormat(db, next.bookId, 'AC0001')).toMatchObject({ columns: COLUMNS });
    await deleteLedger(db, ctx.bookId, 'AC0001');
    expect(await supplierFormat(db, ctx.bookId, 'AC0001')).toBeNull();
  });
  test('stays while the ledger is under another group, but is not used', async () => {
    await save();
    const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
    await updateLedger(db, ctx.bookId, 'AC0001', { name: 'North Foods', under: 'A007', ...place });
    expect((await purchaseLookups(db, ctx.bookId)).suppliers).toEqual([]);
  });
  test('remembers only items that exist', async () => {
    await save();
    await rememberBillNames(db, ctx, 'AC0001', { Lemon: 'IT01', Ghost: 'NOPE', '': 'IT01' });
    expect((await supplierFormat(db, ctx.bookId, 'AC0001'))!.names).toEqual({ LEMON: 'IT01' });
  });
});

describe('items made from a bill', () => {
  test('take the next codes in the shop’s own style', async () => {
    const made = await createStockItems(db, ctx.bookId, [
      { name: 'Plum Cake 140G', unit: 'Pcs', hsn: '19059090', gstRate: '5%', mrp: '65', purRate: '48.25' },
      { name: 'Nut Spread 200G', unit: 'Pcs', hsn: '18069010', gstRate: '5%', mrp: '155' },
    ]); // prettier-ignore
    expect(made.map((m) => m.code)).toEqual(['IT02', 'IT03']);
    const item = (await listStockItems(db, ctx.bookId)).find((i) => i.code === 'IT02')!;
    expect(item).toMatchObject({ name: 'Plum Cake 140G', hsn: '19059090', gstRate: '5%', regType: 'Taxable' }); // prettier-ignore
    // The sale rate is the MRP less its GST, as on the Stock Item page.
    expect([item.mrp, item.purRate, item.saleRate]).toEqual([65, 48.25, 61.9]); // prettier-ignore
  });
  test('all of them or none', async () => {
    await rejects(
      createStockItems(db, ctx.bookId, [{ name: 'New One' }, { name: 'Lemon Cake' }]),
      'Lemon Cake: Item Name is Already Exists..',
    );
    expect(await listStockItems(db, ctx.bookId)).toHaveLength(1);
  });
});

const bill = (mrp?: number): PurchaseInput => ({
  billNo: 'PB-0001', billDate: '2026-05-10', suppCode: 'AC0001', interState: false,
  lines: [{ itemCode: 'IT01', itemName: 'Lemon Cake', qty: 10, rate: 90, disP: 0, disA: 0, gstRate: 5, mrp }],
}); // prettier-ignore

test('an MRP stays on its bill and never touches the Stock Item', async () => {
  await savePurchase(db, ctx, bill(120));
  expect((await purchaseBill(db, ctx.bookId, 'PB-0001'))!.lines[0]).toMatchObject({ rate: 90, mrp: 120 }); // prettier-ignore
  expect((await listStockItems(db, ctx.bookId))[0]!.mrp).toBe(99);
  await updatePurchase(db, ctx, bill());
  expect((await purchaseBill(db, ctx.bookId, 'PB-0001'))!.lines[0]!.mrp).toBeUndefined();
});

test('Show MRP in Purchase Invoice is off until an Admin turns it on', async () => {
  const before = await companyPreferences(db, companyId);
  expect(before.purchaseMrp).toBe(false);
  await setCompanyPreferences(db, companyId, { ...before, purchaseMrp: true });
  expect((await companyPreferences(db, companyId)).purchaseMrp).toBe(true);
  // A screen from before this setting leaves it as it is.
  const { purchaseMrp: _, ...old } = before;
  void _;
  await setCompanyPreferences(db, companyId, old);
  expect((await companyPreferences(db, companyId)).purchaseMrp).toBe(true);
});
