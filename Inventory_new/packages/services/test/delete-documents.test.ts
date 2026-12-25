// Delete from a list (2026-12-25). The books after a delete are compared, table by table, with the
// books as they were before the entry was made: nothing of it may be left, and nothing else touched.
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { deleteMessages as dm } from '@qi/core';
import { openDatabase, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  cancelReturn,
  cancelSale,
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  deleteDocuments,
  listClaims,
  listPurchases,
  listReturns,
  listSales,
  listStockJournals,
  listVouchers,
  nextPurchaseBillNo,
  nextReturnNo,
  nextSaleBillNo,
  nextVoucherNo,
  outstandingReport,
  receiveClaim,
  salesRegister,
  saveClaim,
  savePurchase,
  saveReturn,
  saveSale,
  saveStockJournal,
  saveVoucher,
  serialsInStock,
  stockInHand,
  type PostingContext,
} from '../src/index.ts';

const ACC = 'acc-1';
let db: Db;
let ctx: PostingContext & { role: string };

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE claims, serial_trn, audit_log, return_lines, returns, stock_journal_lines, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  ctx = await makeBook('Sharma Traders');
}); // prettier-ignore

async function makeBook(compName: string) {
  const company = await createCompany(db, ACC, { compName, add1: 'MG Road' }, 1000);
  const year = await createYear(db, ACC, company.id, { yearName: '2026-2027', fromDate: '01/04/2026', toDate: '31/03/2027' });
  const made = { bookId: year.bookId, userName: 'admin', role: 'Admin', fyFrom: '2026-04-01', fyTo: '2027-03-31', financialYearLabel: '2026-2027' };
  const place = { city: 'Pune', state: 'Maharashtra', pincode: '411001' };
  await createLedger(db, made.bookId, { name: 'Bharat Suppliers', under: 'L007', ...place }); // AC0001
  await createLedger(db, made.bookId, { name: 'Acme Traders', under: 'A007', ...place }); // AC0002
  await createLedger(db, made.bookId, { name: 'Cash', under: 'A003', ...place }); // AC0003
  await createStockItem(db, made.bookId, { code: 'IT01', name: 'Ghee 1 L', unit: 'Pcs', regType: 'Taxable', gstRate: '5%', hsn: '0405' });
  await createStockItem(db, made.bookId, { code: 'SR01', name: 'Cold Box', unit: 'Pcs', regType: 'Taxable', gstRate: '18%', hsn: '8418', serialNo: true });
  await savePurchase(db, made, purchase('PB-0001'));
  return made;
} // prettier-ignore

const ghee = (qty: number, rate = 500) => ({ itemCode: 'IT01', itemName: 'Ghee 1 L', unit: 'Pcs', hsnNo: '0405', qty, rate, disP: 0, disA: 0, gstRate: 5 }); // prettier-ignore
const purchase = (billNo: string, lines: any[] = [ghee(50, 450)]) => ({ billNo, billDate: '2026-05-01', suppCode: 'AC0001', interState: false, lines }); // prettier-ignore
const sale = (billNo: string, over: object = {}) => ({ billNo, billDate: '2026-05-10', isCash: false, custCode: 'AC0002', custName: 'Acme Traders', billDiscPct: 0, billDiscAmt: 0, interState: false, lines: [ghee(5)], ...over }); // prettier-ignore
const receipt = (no: string, amount = 100) => ({ vchrType: 'RCP', vchrNo: no, date: '2026-05-12', partyCode: 'AC0002', narration: '', lines: [{ accCode: 'AC0003', dr: amount, cr: 0 }, { accCode: 'AC0002', dr: 0, cr: amount }], bills: [{ accCode: 'AC0002', billNo: no, refType: 'On Account', amount }] }); // prettier-ignore

/** Every row of every book table but the log. The system ledgers (Sales Return…) are left out: the
 *  first entry that needs one adds it, and it stays, empty. */
async function everything() {
  const S = schema;
  const out: Record<string, string[]> = {};
  for (const [name, table] of Object.entries({
    vouchers: S.vouchers, voucherLines: S.voucherLines, billRefs: S.billRefs, voucherItems: S.voucherItems,
    voucherSeries: S.voucherSeries, stockTrn: S.stockTrn, serialTrn: S.serialTrn, sales: S.sales,
    saleLines: S.saleLines, purchases: S.purchases, purchaseLines: S.purchaseLines, returns: S.returns,
    returnLines: S.returnLines, stockJournalLines: S.stockJournalLines, claims: S.claims,
    ledgers: S.ledgers, stockItems: S.stockItems,
  })) out[name] = (await db.select().from(table as any)).filter((r: any) => name !== 'ledgers' || r.accCode.startsWith('AC')).map((r) => JSON.stringify(r)).sort(); // prettier-ignore
  return out;
}

const gone = async (kind: Parameters<typeof deleteDocuments>[2], ...keys: string[]) => {
  const r = await deleteDocuments(db, ctx, kind, keys);
  expect(r.refused).toEqual([]);
  expect(r.deleted).toEqual(keys);
};

describe('Delete leaves the books as if the entry was never made', () => {
  test('a sale, and its number is given out again', async () => {
    const before = await everything();
    await saveSale(db, ctx, sale('SB-0001'));
    expect((await stockInHand(db, ctx.bookId, ['IT01'])).get('IT01')).toBe(45);
    await gone('sale', 'SB-0001');
    expect(await everything()).toEqual(before);
    expect(await listSales(db, ctx.bookId)).toEqual([]);
    expect(await nextSaleBillNo(db, ctx.bookId)).toBe('SB-0001');
    expect((await outstandingReport(db, ctx.bookId, '2026-06-01')).filter((r: any) => r.accCode === 'AC0002')).toEqual([]);
  }); // prettier-ignore

  test('a cancelled sale', async () => {
    const before = await everything();
    await saveSale(db, ctx, sale('SB-0001'));
    await cancelSale(db, ctx, 'SB-0001');
    await gone('sale', 'SB-0001');
    expect(await everything()).toEqual(before);
  });

  test('a purchase', async () => {
    const before = await everything();
    await savePurchase(db, ctx, purchase('PB-0002'));
    await gone('purchase', 'PB-0002');
    expect(await everything()).toEqual(before);
    expect((await listPurchases(db, ctx.bookId)).map((p) => p.billNo)).toEqual(['PB-0001']);
    expect(await nextPurchaseBillNo(db, ctx.bookId)).toBe('PB-0002');
  });

  test('a sales return and a purchase return', async () => {
    await saveSale(db, ctx, sale('SB-0001'));
    const before = await everything();
    for (const [kind, against, no] of [['SRT', 'SB-0001', 'SRT-001'], ['PRT', 'PB-0001', 'PRT-001']] as const) {
      const r = await saveReturn(db, ctx, kind, { returnNo: no, returnDate: '2026-05-20', againstBillNo: against, lines: [{ srcLineNo: 1, qty: 2 }] } as any);
      expect(await everything()).not.toEqual(before);
      await gone(kind, r.returnNo);
      expect(await everything()).toEqual(before);
      expect(await listReturns(db, ctx.bookId, kind)).toEqual([]);
      expect(await nextReturnNo(db, ctx.bookId, kind)).toBe(no);
    }
  }); // prettier-ignore

  test('a receipt, a journal and a note', async () => {
    const before = await everything();
    for (const vchrType of ['RCP', 'JNL', 'CRN']) {
      const no = await nextVoucherNo(db, ctx.bookId, vchrType);
      const v = await saveVoucher(db, ctx, { ...receipt(no), vchrType });
      expect((await listVouchers(db, ctx.bookId, [vchrType])).length).toBe(1);
      await gone('voucher', v.id);
      expect(await everything()).toEqual(before);
      expect(await nextVoucherNo(db, ctx.bookId, vchrType)).toBe(no);
    }
  });

  test('a stock journal', async () => {
    const before = await everything();
    await saveStockJournal(db, ctx, { date: '2026-05-15', lines: [{ side: 'out', itemCode: 'IT01', itemName: 'Ghee 1 L', unit: 'Pcs', godown: null, qty: 3, rate: 450 }] } as any);
    const [j] = await listStockJournals(db, ctx.bookId);
    await gone('stockJournal', j!.id);
    expect(await everything()).toEqual(before);
  }); // prettier-ignore

  test('a claim goes with the Sale bill it made', async () => {
    const before = await everything();
    const c = await saveClaim(db, ctx, { claimNo: '1', claimDate: '2026-06-01', custCode: 'AC0002', custName: 'Acme Traders', claimAmount: 100, serviceCharge: 0, replacement: { itemCode: 'IT01', isCash: true } } as any);
    expect(c.saleBillNo).toBeTruthy();
    // The bill can't be deleted by itself.
    expect((await deleteDocuments(db, ctx, 'sale', [c.saleBillNo!])).refused).toEqual([
      { key: c.saleBillNo, reason: dm.ofClaim(c.saleBillNo!, '1') },
    ]);
    await gone('claim', '1');
    expect(await listClaims(db, ctx.bookId)).toEqual([]);
    const after = await everything();
    // The hidden "Claim Sale" type and the like, if made, are not entries; bills and stock are.
    expect(after).toEqual({ ...before, voucherSeries: after.voucherSeries });
    expect(await nextVoucherNo(db, ctx.bookId, 'SAL')).toBe('SAL-001');
  }); // prettier-ignore

  test('serial numbers go back, and one sold since keeps its purchase', async () => {
    const box = (serials: string[]) => ({ itemCode: 'SR01', itemName: 'Cold Box', unit: 'Pcs', hsnNo: '8418', qty: serials.length, rate: 900, disP: 0, disA: 0, gstRate: 18 }); // prettier-ignore
    await savePurchase(db, ctx, purchase('PB-0002', [{ ...box(['A1', 'A2']), desc: ['A1', 'A2'] }]));
    const before = await everything();
    await saveSale(db, ctx, sale('SB-0001', { lines: [{ ...box(['A1']), serials: ['A1'] }] }));
    const r = await deleteDocuments(db, ctx, 'purchase', ['PB-0002']);
    expect(r.deleted).toEqual([]);
    expect(r.refused[0]!.reason).toMatch(/A1 has been sold/);
    await gone('sale', 'SB-0001');
    expect(await everything()).toEqual(before);
    expect((await serialsInStock(db, ctx.bookId)).map((s) => s.serial).sort()).toEqual(['A1', 'A2']);
    await gone('purchase', 'PB-0002');
    expect(await serialsInStock(db, ctx.bookId)).toEqual([]);
  }); // prettier-ignore
});

describe('Delete: many at once, and what has to stay', () => {
  test('several bills: the total goes from the register, one with a return stays', async () => {
    for (const n of [1, 2, 3, 4]) await saveSale(db, ctx, sale(`SB-000${n}`));
    await saveReturn(db, ctx, 'SRT', { returnNo: '', returnDate: '2026-05-20', againstBillNo: 'SB-0002', lines: [{ srcLineNo: 1, qty: 1 }] } as any);
    const [ret] = await listReturns(db, ctx.bookId, 'SRT');
    const r = await deleteDocuments(db, ctx, 'sale', ['SB-0004', 'SB-0003', 'SB-0002', 'SB-0001']);
    expect(r.deleted).toEqual(['SB-0004', 'SB-0003', 'SB-0001']);
    expect(r.refused).toEqual([{ key: 'SB-0002', reason: dm.hasReturn('SB-0002', ret!.returnNo) }]);
    const reg: any = await salesRegister(db, ctx.bookId, { from: '2026-04-01', to: '2027-03-31', cancelled: true });
    expect(JSON.stringify(reg)).not.toMatch(/SB-000[134]/);
    expect(JSON.stringify(reg)).toMatch(/SB-0002/);
    // A cancelled return still names the bill, so it has to go first too.
    await cancelReturn(db, ctx, 'SRT', ret!.returnNo);
    expect((await deleteDocuments(db, ctx, 'sale', ['SB-0002'])).deleted).toEqual([]);
    await gone('SRT', ret!.returnNo);
    await gone('sale', 'SB-0002');
  }); // prettier-ignore

  test('numbers: the latest ones are used again, one in the middle is not', async () => {
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4]) ids.push((await saveVoucher(db, ctx, receipt(`RCP-00${n}`))).id);
    expect(await nextVoucherNo(db, ctx.bookId, 'RCP')).toBe('RCP-005');
    await gone('voucher', ids[1]!);
    expect(await nextVoucherNo(db, ctx.bookId, 'RCP')).toBe('RCP-005');
    await gone('voucher', ids[3]!, ids[2]!);
    // 002 was a gap already, so it stays one.
    expect(await nextVoucherNo(db, ctx.bookId, 'RCP')).toBe('RCP-003');
  });

  test('a starting number set in Company Settings is kept', async () => {
    await db.execute(sql`update voucher_series set last_no = 100 where vchr_type = 'RCP'`);
    const v = await saveVoucher(db, ctx, receipt('RCP-101'));
    await gone('voucher', v.id);
    expect(await nextVoucherNo(db, ctx.bookId, 'RCP')).toBe('RCP-101');
  });

  test('a received claim, an unknown number and a bill sent as a voucher', async () => {
    await saveClaim(db, ctx, { claimNo: '7', claimDate: '2026-06-01', custName: 'Walk-in', claimAmount: 0, serviceCharge: 0 } as any);
    await receiveClaim(db, ctx, '7', { receivedDate: '2026-06-05', itemCode: 'IT01' });
    expect((await deleteDocuments(db, ctx, 'claim', ['7'])).refused[0]!.reason).toBe(dm.claimReceived('7'));
    expect((await deleteDocuments(db, ctx, 'sale', ['nope'])).refused[0]!.reason).toBe(dm.notFound);
    const [pur] = await listVouchers(db, ctx.bookId, ['PUR']);
    const before = await everything();
    for (const kind of ['voucher', 'stockJournal'] as const)
      expect((await deleteDocuments(db, ctx, kind, [pur!.id, "x' or 1=1"])).deleted).toEqual([]);
    expect(await everything()).toEqual(before);
  }); // prettier-ignore

  test('only the Admin, only this book, and the log names who did it', async () => {
    await saveSale(db, ctx, sale('SB-0001'));
    for (const role of ['Manager', 'Accountant', 'Operator', ''])
      await expect(deleteDocuments(db, { ...ctx, role }, 'sale', ['SB-0001'])).rejects.toThrow(
        UserError,
      );
    const other = await makeBook('Gupta Traders');
    await saveSale(db, other, sale('SB-0001'));
    const [theirs] = await listVouchers(db, other.bookId, ['SAL']);
    await saveVoucher(db, other, receipt('RCP-001'));
    const [rec] = await listVouchers(db, other.bookId, ['RCP']);
    expect((await deleteDocuments(db, ctx, 'voucher', [rec!.id, theirs!.id])).deleted).toEqual([]);
    await gone('sale', 'SB-0001');
    expect((await listSales(db, other.bookId)).map((s) => s.billNo)).toEqual(['SB-0001']);
    const logs = await db.select().from(schema.auditLog);
    expect(JSON.stringify(logs)).toMatch(/DELETE/);
    expect(JSON.stringify(logs)).toMatch(/SaleMaster.*SB-0001.*Acme Traders, Net 2625\.00/);
  });
});
