// Serial numbers and tyre claims (2026-12-02, tyre dealers).
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { openDatabase, sql, type Db } from '@qi/db';
import {
  cancelClaim,
  cancelPurchase,
  cancelReturn,
  cancelSale,
  carryOpenings,
  claimDoc,
  createCompany,
  createLedger,
  createStockItem,
  createYear,
  deleteUnsoldSerials,
  exportBackup,
  deleteCompany,
  restoreBackup,
  listBookIndex,
  getYear,
  listClaims,
  openingSerials,
  purchaseForPrint,
  receiveClaim,
  saleBill,
  saveClaim,
  savePurchase,
  saveReturn,
  saveSale,
  saveStockJournal,
  serialStatus,
  serialsInStock,
  stockInHand,
  undoReceiveClaim,
  unsoldSerialCount,
  updateClaim,
  updatePurchase,
  updateSale,
  updateStockItem,
  type PostingContext,
} from '../src/index.ts';
import { setCompanyPreferences } from '../src/companies.ts';
import { schema } from '@qi/db';

const ACC = 'acc-1';
let db: Db;
let ctx: PostingContext & { companyStateCode: string };
let companyId = '';

beforeAll(async () => {
  ({ db } = await openDatabase());
});

const tyre = {
  code: 'T1',
  name: 'MRF 145/80 R12',
  unit: 'Nos',
  regType: 'Taxable',
  gstRate: '28%',
  hsn: '4011',
};
const line = (qty: number, serials?: string[], rate = 1000) => ({
  itemCode: 'T1',
  itemName: tyre.name,
  unit: 'Nos',
  qty,
  rate,
  disP: 0,
  disA: 0,
  gstRate: 28,
  ...(serials ? { serials } : {}),
});
const pline = (qty: number, desc?: string[]) => {
  const { serials: _s, ...l } = line(qty);
  void _s;
  return { ...l, ...(desc ? { desc } : {}) };
};
const sale = (billNo: string, lines: ReturnType<typeof line>[], date = '2026-05-10') => ({
  billNo,
  billDate: date,
  isCash: true,
  custCode: null,
  custName: 'Ravi',
  billDiscPct: 0,
  billDiscAmt: 0,
  interState: false,
  lines,
});
const inStock = async () =>
  (await serialsInStock(db, ctx.bookId, { partCode: 'T1' })).map((s) => s.serial).sort();

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE claims, serial_trn, audit_log, return_lines, returns, stock_journal_lines, sale_lines, sales, purchase_lines, purchases, stock_trn, voucher_items, bill_refs, voucher_lines, vouchers, voucher_series, stock_items, misc_list, ledgers, book_roles, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const c = await createCompany(db, ACC, { compName: 'Mittal Tyres', state: 'Uttar Pradesh' }, 1000);
  companyId = c.id;
  const y = await createYear(db, ACC, c.id, {
    yearName: '2026-2027',
    fromDate: '01/04/2026',
    toDate: '31/03/2027',
  });
  ctx = {
    bookId: y.bookId,
    userName: 'admin',
    fyFrom: '2026-04-01',
    fyTo: '2027-03-31',
    financialYearLabel: '2026-2027',
    companyStateCode: '09',
  };
  await createLedger(db, ctx.bookId, { name: 'Aligarh Tyres', under: 'L007', city: 'Aligarh', state: 'Uttar Pradesh', pincode: '202001' }); // AC0001
  await createStockItem(db, ctx.bookId, { ...tyre, serialNo: true, opQty: '2', opRate: '900', opSerials: ['op 1', 'OP2'] });
}); // prettier-ignore

describe('Serial numbers', () => {
  test('opening stock takes exactly one serial number per piece, cleaned', async () => {
    expect(await openingSerials(db, ctx.bookId, 'T1')).toEqual(['OP1', 'OP2']);
    await expect(
      updateStockItem(db, ctx.bookId, 'T1', { ...tyre, serialNo: true, opQty: '3', opRate: '900', opSerials: ['OP1', 'OP2'] }),
    ).rejects.toThrow(/enter 3 serial numbers \(2 entered\)/);
    await updateStockItem(db, ctx.bookId, 'T1', { ...tyre, serialNo: true, opQty: '1', opRate: '900', opSerials: ['OP2'] });
    expect(await inStock()).toEqual(['OP2']);
  }); // prettier-ignore

  test('a purchase brings serials in through its description lines; never twice', async () => {
    await savePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A1', 'A2'])] });
    expect(await inStock()).toEqual(['A1', 'A2', 'OP1', 'OP2']);
    await expect(
      savePurchase(db, ctx, { billNo: 'PB-2', billDate: '2026-04-06', suppCode: 'AC0001', interState: false, lines: [pline(1, ['a1'])] }),
    ).rejects.toThrow(/A1 is already/);
    await expect(
      savePurchase(db, ctx, { billNo: 'PB-2', billDate: '2026-04-06', suppCode: 'AC0001', interState: false, lines: [pline(2, ['B1'])] }),
    ).rejects.toThrow(/enter 2 serial numbers/);
    await expect(
      savePurchase(db, ctx, { billNo: 'PB-2', billDate: '2026-04-06', suppCode: 'AC0001', interState: false, lines: [pline(1.5, ['B1'])] }),
    ).rejects.toThrow(/whole number/);
  }); // prettier-ignore

  test('a purchase prints its serial numbers apart from the description (2026-12-03)', async () => {
    await savePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A1', 'A2'])] });
    const p = await purchaseForPrint(db, ctx.bookId, 'PB-1');
    expect(p?.bill.lines[0]).toMatchObject({ desc: undefined, serials: ['A1', 'A2'] });
  }); // prettier-ignore

  test('a sale takes serials out; sold ones are never offered again; cancel brings them back', async () => {
    await saveSale(db, ctx, sale('S1', [line(1, ['OP1'])]));
    expect(await inStock()).toEqual(['OP2']);
    await expect(saveSale(db, ctx, sale('S2', [line(1, ['OP1'])]))).rejects.toThrow(/OP1 of .* is not in stock/);
    await expect(saveSale(db, ctx, sale('S2', [line(1, [])]))).rejects.toThrow(/enter 1 serial number/);
    expect((await saleBill(db, ctx.bookId, 'S1'))!.lines[0]!.serials).toEqual(['OP1']);
    await updateSale(db, ctx, sale('S1', [line(1, ['OP2'])]));
    expect(await inStock()).toEqual(['OP1']);
    await cancelSale(db, ctx, 'S1');
    expect(await inStock()).toEqual(['OP1', 'OP2']);
  }); // prettier-ignore

  test('a purchase whose tyre was sold can be neither cancelled nor stripped of it', async () => {
    await savePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A1', 'A2'])] });
    await saveSale(db, ctx, sale('S1', [line(1, ['A1'])]));
    await expect(cancelPurchase(db, ctx, 'PB-1')).rejects.toThrow(/A1 has been sold/);
    await expect(
      updatePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A3', 'A2'])] }),
    ).rejects.toThrow(/A1 has been sold/);
    // Changing the unsold one is fine.
    await updatePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A1', 'A9'])] });
    expect(await inStock()).toEqual(['A9', 'OP1', 'OP2']);
  }); // prettier-ignore

  test('returns: a sales return brings back what was sold on the bill; a purchase return sends back what came on it', async () => {
    await savePurchase(db, ctx, { billNo: 'PB-1', billDate: '2026-04-05', suppCode: 'AC0001', interState: false, lines: [pline(2, ['A1', 'A2'])] });
    await saveSale(db, ctx, sale('S1', [line(2, ['A1', 'OP1'])]));
    await expect(
      saveReturn(db, ctx, 'SRT', { returnNo: '', returnDate: '2026-05-11', againstBillNo: 'S1', lines: [{ srcLineNo: 1, qty: 1, serials: ['OP2'] }] }),
    ).rejects.toThrow(/OP2 was not sold on bill S1/);
    const r = await saveReturn(db, ctx, 'SRT', { returnNo: '', returnDate: '2026-05-11', againstBillNo: 'S1', lines: [{ srcLineNo: 1, qty: 1, serials: ['A1'] }] });
    expect(await inStock()).toEqual(['A1', 'A2', 'OP2']);
    await expect(
      saveReturn(db, ctx, 'PRT', { returnNo: '', returnDate: '2026-05-12', againstBillNo: 'PB-1', lines: [{ srcLineNo: 1, qty: 1, serials: ['OP2'] }] }),
    ).rejects.toThrow(/OP2 did not come on bill PB-1/);
    await saveReturn(db, ctx, 'PRT', { returnNo: '', returnDate: '2026-05-12', againstBillNo: 'PB-1', lines: [{ srcLineNo: 1, qty: 1, serials: ['A1'] }] });
    expect(await inStock()).toEqual(['A2', 'OP2']);
    // The sales return can't be cancelled now: A1 went back to the supplier since.
    await expect(cancelReturn(db, ctx, 'SRT', r.returnNo)).rejects.toThrow(/A1 has been sold or moved/);
  }); // prettier-ignore

  test('a stock journal moves a serial between godowns', async () => {
    await saveStockJournal(db, ctx, {
      date: '2026-04-10',
      lines: [
        { side: 'out', itemCode: 'T1', itemName: tyre.name, unit: 'Nos', godown: null, qty: 1, rate: 900, serials: ['OP1'] },
        { side: 'in', itemCode: 'T1', itemName: tyre.name, unit: 'Nos', godown: 'Shop 2', qty: 1, rate: 900, serials: ['OP1'] },
      ],
    });
    // One scanned on a bill is looked up by itself, wherever it is.
    const one = await serialsInStock(db, ctx.bookId, { serial: 'OP1' });
    expect(one.map((x) => [x.serial, x.partCode, x.godown])).toEqual([['OP1', 'T1', 'Shop 2']]);
    expect(await serialsInStock(db, ctx.bookId, { serial: 'NONE' })).toEqual([]);
    const s = await serialsInStock(db, ctx.bookId, { partCode: 'T1', godown: 'Shop 2' });
    // OP2 has no godown, so it can leave from any.
    expect(s.map((x) => [x.serial, x.godown])).toEqual([['OP2', ''], ['OP1', 'Shop 2']]);
  }); // prettier-ignore

  test('the setting can only be turned off once the unsold serials are deleted; sold ones stay', async () => {
    await saveSale(db, ctx, sale('S1', [line(1, ['OP1'])]));
    expect(await unsoldSerialCount(db, companyId)).toBe(1);
    const prefs = { itemEntry: 'name', paperSize: 'A4', paperOrientation: 'portrait' } as const;
    await expect(setCompanyPreferences(db, companyId, { ...prefs, serialBilling: false })).rejects.toThrow(/1 unsold serial number is/);
    expect(await deleteUnsoldSerials(db, companyId)).toBe(1);
    await setCompanyPreferences(db, companyId, { ...prefs, serialBilling: false });
    // Off: no serial numbers asked for.
    await saveSale(db, ctx, sale('S2', [line(1)]));
    expect((await serialStatus(db, ctx.bookId)).map((r) => [r.serial, r.status])).toEqual([['OP1', 'Sold']]);
  }); // prettier-ignore

  test('a new year starts with the serial numbers still unsold', async () => {
    await saveSale(db, ctx, sale('S1', [line(1, ['OP1'])]));
    const y2 = await createYear(db, ACC, companyId, { yearName: '2027-2028', fromDate: '01/04/2027', toDate: '31/03/2028', copyFromPrevious: true });
    // Bringing the openings again changes nothing.
    await carryOpenings(db, ctx.bookId, y2.bookId, '2027-03-31');
    expect((await serialsInStock(db, y2.bookId)).map((s) => s.serial)).toEqual(['OP2']);
    expect(await stockInHand(db, y2.bookId, ['T1'])).toEqual(new Map([['T1', 1]]));
  }); // prettier-ignore

  test('backup and restore keep the serial numbers', async () => {
    await saveSale(db, ctx, sale('S1', [line(1, ['OP1'])]));
    const before = await serialStatus(db, ctx.bookId);
    const backup = JSON.parse(JSON.stringify(await exportBackup(db, ACC, companyId)));
    await deleteCompany(db, ACC, companyId);
    await restoreBackup(db, ACC, backup);
    const [c] = await listBookIndex(db, ACC);
    const y = await getYear(db, ACC, c!.years[0]!.id);
    expect(await serialStatus(db, y!.bookId)).toEqual(before);
  }); // prettier-ignore
});

describe('Tyre claims', () => {
  beforeEach(async () => {
    await createStockItem(db, ctx.bookId, { code: 'SC', name: 'Service Charge', regType: 'Taxable', gstRate: '18%', hsn: '9987', isService: true });
  }); // prettier-ignore

  const claim = {
    claimNo: '5735',
    claimDate: '2026-06-23',
    custName: 'Paramjeet Arora',
    mobile: '9412228138',
    vehicleNo: 'up15t3634',
    supplier: 'Aligarh',
    tyreSize: '8/25/16 Vikrant 16PR',
    serialNo: 'u0870263825',
    billNo: 'INV-88',
    billDate: '2026-01-10',
    billFile: 'data:image/jpeg;base64,AAAA',
    billFileName: 'bill.jpg',
    adv: 'Mittal Tyre',
    outDate: '2026-07-01',
    claimAmount: 1530,
    serviceCharge: 300,
  };

  test('a claim with a tyre given makes a cash Sale bill for the claim amount and service charge', async () => {
    const r = await saveClaim(db, ctx, { ...claim, replacement: { itemCode: 'T1', serial: 'OP1', serviceItemCode: 'SC', isCash: true } });
    expect(r.saleBillNo).toBeTruthy();
    const bill = (await saleBill(db, ctx.bookId, r.saleBillNo!))!;
    expect(bill.lines.map((l) => [l.itemCode, l.serials])).toEqual([['T1', ['OP1']], ['SC', []]]);
    // 1530 incl. 28% and 300 incl. 18%, rounded to the rupee.
    expect(Math.abs(bill.lines.reduce((a, l) => a + l.lineTotal, 0) - 1830)).toBeLessThan(0.05);
    expect(await inStock()).toEqual(['OP2']);
    // The service is never in stock.
    expect((await stockInHand(db, ctx.bookId, ['SC'])).get('SC')).toBe(0);
    const [row] = await listClaims(db, ctx.bookId);
    expect(row).toMatchObject({ claimNo: '5735', status: 'Pending', vehicleNo: 'UP15T3634', serialNo: 'U0870263825', total: 1830, hasFile: true });
  }); // prettier-ignore

  test('receiving brings the company tyre into stock; undo takes it out; cancel cancels the bill', async () => {
    const r = await saveClaim(db, ctx, { ...claim, replacement: { itemCode: 'T1', serial: 'OP1', serviceItemCode: 'SC', isCash: true } });
    await receiveClaim(db, ctx, '5735', { receivedDate: '2026-07-21', itemCode: 'T1', serial: 'new 1' });
    expect(await inStock()).toEqual(['NEW1', 'OP2']);
    expect((await listClaims(db, ctx.bookId))[0]).toMatchObject({ status: 'Received', recvSerial: 'NEW1', receivedDate: '2026-07-21' });
    await expect(cancelClaim(db, ctx, '5735')).rejects.toThrow(/Undo the receipt/);
    await undoReceiveClaim(db, ctx, '5735');
    expect(await inStock()).toEqual(['OP2']);
    await cancelClaim(db, ctx, '5735');
    expect((await saleBill(db, ctx.bookId, r.saleBillNo!))!.status).toBe('Cancelled');
    expect(await inStock()).toEqual(['OP1', 'OP2']);
  }); // prettier-ignore

  test('editing a claim follows through to its bill, or makes one when the tyre is given later', async () => {
    await saveClaim(db, ctx, claim);
    expect((await claimDoc(db, ctx.bookId, '5735'))!.replacement).toBeNull();
    const u = await updateClaim(db, ctx, { ...claim, replacement: { itemCode: 'T1', serial: 'OP2', serviceItemCode: 'SC', isCash: true } });
    expect(u.saleBillNo).toBeTruthy();
    expect((await claimDoc(db, ctx.bookId, '5735'))!.replacement).toMatchObject({ itemCode: 'T1', serial: 'OP2' });
    await updateClaim(db, ctx, { ...claim, billFile: undefined, replacement: null });
    expect(await inStock()).toEqual(['OP1', 'OP2']);
    const [c] = await db.select().from(schema.claims);
    expect(c!.billFile).toBe(claim.billFile);
  }); // prettier-ignore
});
