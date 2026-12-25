// The owner's rules of 2026-12-25, saved and read back: the discount on the whole bill comes off
// the Total after GST (sales, and new on purchases, with a round off that can be typed), so the
// tax and the GST returns don't move; and GSTR-9 with its typed figures.
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { gstr9, purchaseMessages as pm, saleMessages as sm } from '@qi/core';
import { and, eq, openDatabase, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  exportBackup,
  gstr1Report,
  gstr3bReport,
  gstr9Report,
  outstandingReport,
  purchaseBill,
  purchaseRegister,
  restoreBackup,
  returnDoc,
  saleBill,
  saveGstr9,
  savePurchase,
  saveReturn,
  saveSale,
  updatePurchase,
  updateSale,
  type PostingContext,
} from '../src/index.ts';

const ACC = 'acc-1';
const YEAR = { from: '2026-04-01', to: '2027-03-31' };
let db: Db;
let ctx: PostingContext;
let companyId = '';
const gst = () => ({ bookId: ctx.bookId, companyStateCode: '27' });
const g9 = () => ({ ...gst(), fyFrom: YEAR.from, fyTo: YEAR.to });

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE gstr9_entries, audit_log, return_lines, returns, stock_journal_lines, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sharma Traders', add1: 'MG Road', gstin: '27ABCDE1234F1Z0' }, 1000);
  companyId = company.id;
  const year = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  ctx = { bookId: year.bookId, userName: 'admin', fyFrom: YEAR.from, fyTo: YEAR.to, financialYearLabel: '2026-2027' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, ctx.bookId, { name: 'Pune Wholesale', under: 'L007', gstin: '27AAAAA1111A1ZW', ...place }); // AC0001
  await createLedger(db, ctx.bookId, { name: 'Acme Traders', under: 'A007', gstin: '27ABCDE1234F1Z0', ...place }); // AC0002
  await createLedger(db, ctx.bookId, { name: 'Cash', under: 'A003', ...place }); // AC0003
  await createStockItem(db, ctx.bookId, { code: 'IT01', name: 'Basmati Rice', unit: 'Kgs', regType: 'Taxable', gstRate: '18%', hsn: '1006' });
  await createStockItem(db, ctx.bookId, { code: 'IT02', name: 'Sugar', unit: 'Kgs', regType: 'Taxable', gstRate: '12%', hsn: '1701' });
  await createStockItem(db, ctx.bookId, { code: 'IT03', name: 'Fresh Milk', unit: 'Ltr', regType: 'Exempt', gstRate: '0%', hsn: '0401' });
}); // prettier-ignore

const rejects = async (p: Promise<unknown>, message: string) => {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(UserError);
  expect((err as UserError).message).toBe(message);
};

/** A voucher's ledger lines as [code, dr, cr]; always balanced. */
async function posting(type: string) {
  const [v] = await db
    .select()
    .from(schema.vouchers)
    .where(and(eq(schema.vouchers.bookId, ctx.bookId), eq(schema.vouchers.vchrType, type)));
  const lines = await db
    .select()
    .from(schema.voucherLines)
    .where(eq(schema.voucherLines.voucherId, v!.id))
    .orderBy(schema.voucherLines.lineNo);
  const out = lines.map((l) => [l.accCode, Number(l.drAmount), Number(l.crAmount)] as const);
  const sum = (i: 1 | 2) => Math.round(out.reduce((a, l) => a + l[i], 0) * 100);
  expect(sum(1)).toBe(sum(2));
  return out.map((l) => [...l]);
}

// 3 kg sugar @ 33.33 + 12%: 99.99 + 6.00 + 6.00 = 111.99.
const purchase = (over = {}) => ({
  billNo: 'PB-0001', billDate: '2026-05-01', suppCode: 'AC0001', suppInvNo: 'PW-1', interState: false,
  lines: [{ itemCode: 'IT02', itemName: 'Sugar', unit: 'Kgs', hsnNo: '1701', qty: 3, rate: 33.33, disP: 0, disA: 0, gstRate: 12 }],
  ...over,
}); // prettier-ignore

describe('Purchase: a discount on the whole bill, and the round off', () => {
  test('10% off the total with GST, freight, and a round off as the supplier has it', async () => {
    // 111.99 − 11.20 = 100.79, + 20 freight + 0.21 = 121.00.
    const r = await savePurchase(
      db,
      ctx,
      purchase({ billDiscPct: 10, freight: 20, roundOff: 0.21 }),
    );
    expect(r.net).toBe(121);
    expect(await posting('PUR')).toEqual([
      ['PUR001', 99.99, 0],
      ['TAX001', 6, 0],
      ['TAX002', 6, 0],
      ['TAX007', 0.21, 0],
      ['PUR002', 20, 0],
      ['PUR004', 0, 11.2],
      ['AC0001', 0, 121],
    ]);
    const [l] = await db.select().from(schema.ledgers).where(eq(schema.ledgers.accCode, 'PUR004'));
    expect([l!.accName, l!.grpCode]).toEqual(['Discount Received', 'I002']);
    // Opened again, every box is as it was typed.
    const read = await purchaseBill(db, ctx.bookId, 'PB-0001');
    expect(read).toMatchObject({ billDiscPct: 10, billDiscAmt: 11.2, roundOff: 0.21 });
    expect((await purchaseRegister(db, ctx.bookId, YEAR))[0]).toMatchObject({
      taxable: 99.99, cgst: 6, sgst: 6, discount: 11.2, freight: 20, roundOff: 0.21, net: 121,
    }); // prettier-ignore
    expect((await outstandingReport(db, ctx.bookId, '2026-06-30'))[0]!.pending).toBe(121);
    // The credit is what the supplier charged.
    expect((await gstr3bReport(db, gst(), YEAR)).itc).toEqual({ igst: 0, cgst: 6, sgst: 6 });
  });

  test('an update takes the discount off again, and an old bill keeps the old rounding', async () => {
    await savePurchase(db, ctx, purchase({ billDiscAmt: 11.99, roundOff: 0 }));
    expect((await purchaseBill(db, ctx.bookId, 'PB-0001'))!.billDiscAmt).toBe(11.99);
    // Neither sent, as the usual screen does: 111.99 → 112, and freight on top of the rupee.
    const r = await updatePurchase(db, ctx, purchase({ freight: 20.5 }));
    expect(r.net).toBe(132.5);
    expect((await posting('PUR')).map((l) => l[0])).not.toContain('PUR004');
    expect(await purchaseBill(db, ctx.bookId, 'PB-0001')).toMatchObject({
      billDiscPct: 0,
      billDiscAmt: 0,
      roundOff: 0.01,
    });
  });

  test('refuses a discount above the total, and a round off that is a slip', async () => {
    await rejects(savePurchase(db, ctx, purchase({ billDiscAmt: 112 })), pm.billDiscTooBig);
    await rejects(savePurchase(db, ctx, purchase({ billDiscAmt: -1 })), pm.billDiscNegative);
    await rejects(savePurchase(db, ctx, purchase({ roundOff: 21 })), pm.roundOffTooBig);
  });

  test('a return gives back its share of the discount', async () => {
    await savePurchase(db, ctx, purchase({ billDiscPct: 10 }));
    // 1 of the 3 kg: 33.33 + 2 + 2 = 37.33, less 10% = 33.60, to the rupee 34.
    const r = await saveReturn(db, ctx, 'PRT', {
      returnNo: '', returnDate: '2026-05-05', againstBillNo: 'PB-0001', lines: [{ srcLineNo: 1, qty: 1 }],
    }); // prettier-ignore
    expect(r.net).toBe(34);
    expect(await posting('PRT')).toEqual([
      ['AC0001', 34, 0],
      ['PUR004', 3.73, 0],
      ['PUR003', 0, 33.33],
      ['TAX001', 0, 2],
      ['TAX002', 0, 2],
      ['TAX007', 0, 0.4],
    ]);
  });
});

// 5 kg rice @ 120 + 18%: 600 + 54 + 54 = 708.
const sale = (over = {}) => ({
  saleType: null, isCash: false, billNo: 'SB-0001', billDate: '2026-05-10', custCode: 'AC0002', custName: 'Acme Traders',
  gstNo: '27ABCDE1234F1Z0', interState: false, billDiscPct: 0, billDiscAmt: 0, discAfterTax: true,
  lines: [{ itemCode: 'IT01', itemName: 'Basmati Rice', unit: 'Kgs', hsnNo: '1006', qty: 5, rate: 120, disP: 0, disA: 0, gstRate: 18 }],
  ...over,
}); // prettier-ignore
const buyRice = () =>
  savePurchase(db, ctx, {
    billNo: 'PB-0009', billDate: '2026-05-01', suppCode: 'AC0001', interState: false,
    lines: [{ itemCode: 'IT01', itemName: 'Basmati Rice', unit: 'Kgs', hsnNo: '1006', qty: 20, rate: 100, disP: 0, disA: 0, gstRate: 18 }],
  }); // prettier-ignore

describe('Sale: the discount comes off the Total', () => {
  beforeEach(async () => {
    await buyRice();
  });

  test('the GST stays on the whole value, in the books and in GSTR-1', async () => {
    const r = await saveSale(db, ctx, sale({ billDiscAmt: 8 }));
    expect(r.net).toBe(700);
    expect(await posting('SAL')).toEqual([
      ['AC0002', 700, 0],
      ['SAL002', 8, 0],
      ['SAL001', 0, 600],
      ['TAX004', 0, 54],
      ['TAX005', 0, 54],
    ]);
    const [b] = (await gstr1Report(db, gst(), YEAR)).b2b;
    expect(b).toMatchObject({ taxable: 600, cgst: 54, sgst: 54, value: 700 });
    expect(await saleBill(db, ctx.bookId, 'SB-0001')).toMatchObject({
      discAfterTax: true,
      billDiscAmt: 8,
    });
  });

  test('a bill made the old way keeps it, and the usual screen still takes it before GST', async () => {
    const r = await saveSale(db, ctx, sale({ billDiscAmt: 8, discAfterTax: undefined }));
    expect(r.net).toBe(699); // 592 + 53.28 + 53.28 = 698.56
    expect((await saleBill(db, ctx.bookId, 'SB-0001'))!.discAfterTax).toBe(false);
    expect((await gstr1Report(db, gst(), YEAR)).b2b[0]!.taxable).toBe(592);
    await updateSale(db, ctx, sale({ billDiscPct: 10 }));
    // 708 − 70.80 = 637.20
    expect((await saleBill(db, ctx.bookId, 'SB-0001'))!).toMatchObject({ discAfterTax: true, billDiscPct: 10 }); // prettier-ignore
    expect((await posting('SAL'))[0]).toEqual(['AC0002', 637, 0]);
  });

  test('up to the total with GST is allowed, more is refused', async () => {
    await rejects(saveSale(db, ctx, sale({ billDiscAmt: 708.01 })), sm.discOverTotal);
    expect((await saveSale(db, ctx, sale({ billDiscAmt: 650 }))).net).toBe(58);
  });

  test('a return gives back its share, with the GST of the goods', async () => {
    await saveSale(db, ctx, sale({ billDiscAmt: 8 }));
    // 1 of the 5 kg: 120 + 10.80 + 10.80 = 141.60, less 8/708 of it (1.60) = 140.
    const r = await saveReturn(db, ctx, 'SRT', {
      returnNo: '', returnDate: '2026-05-12', againstBillNo: 'SB-0001', lines: [{ srcLineNo: 1, qty: 1 }],
    }); // prettier-ignore
    expect(r.net).toBe(140);
    const lines = Object.fromEntries((await posting('SRT')).map(([c, dr, cr]) => [c, [dr, cr]]));
    expect(lines).toMatchObject({ AC0002: [0, 140], SAL002: [0, 1.6], TAX004: [10.8, 0] });
    expect((await returnDoc(db, ctx.bookId, 'SRT', r.returnNo))!.discAfterTax).toBe(true);
    const note = (await gstr1Report(db, gst(), YEAR)).cdnr[0]!;
    expect([note.taxable, note.cgst, note.sgst]).toEqual([120, 10.8, 10.8]);
  });
});

describe('GSTR-9', () => {
  beforeEach(async () => {
    await buyRice(); // credit 180 + 180
    await savePurchase(db, ctx, {
      billNo: 'PB-0010', billDate: '2026-05-01', suppCode: 'AC0001', interState: false,
      lines: [{ itemCode: 'IT03', itemName: 'Fresh Milk', unit: 'Ltr', hsnNo: '0401', qty: 10, rate: 50, disP: 0, disA: 0, gstRate: 0 }],
    }); // prettier-ignore
    await saveSale(db, ctx, sale({ billDiscAmt: 8 })); // B2B 600 + 54 + 54
    await saveSale(db, ctx, sale({
      billNo: 'SB-0002', custCode: 'AC0003', custName: 'Walk-in', gstNo: '', isCash: true,
      lines: [
        { itemCode: 'IT01', itemName: 'Basmati Rice', unit: 'Kgs', hsnNo: '1006', qty: 2, rate: 150, disP: 0, disA: 0, gstRate: 18 },
        { itemCode: 'IT03', itemName: 'Fresh Milk', unit: 'Ltr', hsnNo: '0401', qty: 4, rate: 60, disP: 0, disA: 0, gstRate: 0 },
      ],
    })); // prettier-ignore
    await saveReturn(db, ctx, 'SRT', {
      returnNo: '', returnDate: '2026-05-12', againstBillNo: 'SB-0001', lines: [{ srcLineNo: 1, qty: 1 }],
    }); // prettier-ignore
  });

  test('the bills fill their rows, and agree with the year’s GSTR-1 and GSTR-3B', async () => {
    const r = await gstr9Report(db, g9());
    expect(r).toMatchObject({ gstin: '27ABCDE1234F1Z0', name: 'Sharma Traders', ...YEAR });
    expect(r.auto['4A']).toEqual({ taxable: 300, cgst: 27, sgst: 27, igst: 0, cess: 0 });
    expect(r.auto['4B']).toEqual({ taxable: 600, cgst: 54, sgst: 54, igst: 0, cess: 0 });
    expect(r.auto['4I']).toEqual({ taxable: 120, cgst: 10.8, sgst: 10.8, igst: 0, cess: 0 });
    expect(r.auto['5D']).toEqual({ taxable: 240 });
    expect(r.auto['5E']).toEqual({ taxable: 0 });
    expect(r.auto['6B1']).toEqual({ cgst: 180, sgst: 180, igst: 0, cess: 0 });
    const v = gstr9(r.auto, r.typed);
    const b3 = await gstr3bReport(db, gst(), YEAR);
    expect(v['4N']).toMatchObject({ taxable: b3.outward.taxable, cgst: b3.outward.cgst });
    expect(v['5N']!.taxable).toBe(780 + 240);
    expect(r.hsnOut.map((h) => [h.hsn, h.qty, h.taxable])).toEqual([
      ['0401', 4, 240],
      ['1006', 6, 780],
    ]);
    expect(r.hsnIn.map((h) => [h.hsn, h.taxable])).toEqual([
      ['0401', 500],
      ['1006', 2000],
    ]);
    expect([r.typed, r.savedBy]).toEqual([{}, '']);
  });

  test('typed figures are kept for the year; only the form’s own boxes, and a cleared one goes', async () => {
    const typed = { '8A.cgst': 200.555, '6A.sgst': 0, '4N.cgst': 5, 'nonsense.x': 1 };
    expect((await saveGstr9(db, ctx, typed)).typed).toEqual({ '8A.cgst': 200.56, '6A.sgst': 0 });
    let r = await gstr9Report(db, g9());
    expect(r.typed).toEqual({ '8A.cgst': 200.56, '6A.sgst': 0 });
    expect([r.savedBy, r.savedAt.length > 10]).toEqual(['admin', true]);
    await saveGstr9(db, ctx, { '8A.cgst': 180 });
    r = await gstr9Report(db, g9());
    expect(r.typed).toEqual({ '8A.cgst': 180 });
    expect(await db.select().from(schema.gstr9Entries)).toHaveLength(1);
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.tableName, 'GSTR-9'));
    expect(log).toHaveLength(2);
  }); // prettier-ignore

  test('they are in the company’s backup', async () => {
    await saveGstr9(db, ctx, { '8A.cgst': 180 });
    const backup = JSON.parse(JSON.stringify(await exportBackup(db, ACC, companyId)));
    await db.execute(sql`TRUNCATE books, companies RESTART IDENTITY CASCADE`);
    expect((await restoreBackup(db, ACC, backup)).restored).toBe(true);
    const [b] = await db.select().from(schema.books);
    const r = await gstr9Report(db, { ...g9(), bookId: b!.id });
    expect(r.typed).toEqual({ '8A.cgst': 180 });
    expect(r.auto['4B']).toMatchObject({ taxable: 600 });
    expect(await purchaseBill(db, b!.id, 'PB-0009')).toMatchObject({ billDiscAmt: 0 });
    expect((await saleBill(db, b!.id, 'SB-0001'))!.discAfterTax).toBe(true);
  });
});
