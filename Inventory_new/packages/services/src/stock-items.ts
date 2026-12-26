// Stock Item. Port of MDA-Inventory lib/stock_item_page.dart (Part_Master / our stock_items).
// As in MDA:
//   - Item Code and Item Name are required. The code is typed by the user and can't be changed
//     once saved; Save refuses a code that exists (exact match), then a name that exists.
//   - Update checks the name against the other items only (ignoring case, since 2026-11-14).
//   - Under Sub Group is optional (stored as the sub group's code, '' for none). Unit and GST
//     Rate are free text. GST Rate is cleared unless the Tax Type is Taxable (the screen does
//     this; the service stores what it's given, as MDA's does).
//   - Remove is refused while any stock entry or bill uses the item (MDA removed it anyway:
//     Q-42, fixed 2026-11-14); an item can be marked inactive instead.
// Added here: Purchase Rate and Sale Rate. MDA's table has them (the invoices fill them in and
// stock is valued at them) but its form never sets them. Leaving them out of an update keeps
// the stored rates, so an MDA import's rates survive.
// Barcode (2026-12-26): one barcode is on one item; left out of an update, the stored one stays.

import {
  STOCK_SUB_GROUP_TYPE,
  TAXABLE,
  barcodeKey,
  cleanBarcode,
  cleanSerials,
  gstRateNumber,
  mrpLessGst,
  nextItemCodes,
  serialLineProblem,
  serialMessages,
  qtyValue,
  rateValue,
  round2,
  stockItemFieldErrors,
  stockItemMessages as msg,
} from '@qi/core';
import { and, asc, eq, ne, schema, sql, type Db } from '@qi/db';
import { UserError, assertNoFieldErrors } from './errors.ts';
import { lockBook } from './lock.ts';
import { serialBillingOn, serialsInStock, setOpeningSerials } from './serials.ts';

const { financialYears, miscList, stockItems } = schema;

export type StockItem = {
  code: string;
  name: string;
  printName: string;
  subGrpCode: string;
  subGrpName: string;
  unit: string;
  regType: string;
  gstRate: string;
  hsn: string;
  barcode: string;
  purRate: number;
  saleRate: number;
  /** Opening Stock and Opening Rate (stored as the opening value, Stock × Rate), and MRP. */
  opQty: number;
  opRate: number;
  mrp: number;
  isActive: boolean;
  /** One serial number per piece (2026-12-02). */
  serialNo: boolean;
  /** A service: billed, never in stock. */
  isService: boolean;
};
export type StockItemInput = {
  code: string;
  name: string;
  printName?: string;
  subGrpCode?: string;
  unit?: string;
  regType?: string;
  gstRate?: string;
  hsn?: string;
  barcode?: string;
  purRate?: string;
  saleRate?: string;
  opQty?: string;
  opRate?: string;
  mrp?: string;
  /** Left out, an update keeps the stored status; a new item is active. */
  isActive?: boolean;
  serialNo?: boolean;
  isService?: boolean;
  /** The opening stock's serial numbers, one per piece; left out, they're kept as they are. */
  opSerials?: string[];
};

const t = (v: string | undefined) => (v ?? '').trim();

/** Every item by name, with its sub group's name (stock_item_page.dart:239-244). */
export async function listStockItems(db: Db, bookId: string): Promise<StockItem[]> {
  const rows = await db
    .select({ item: stockItems, subGrpName: miscList.miscName })
    .from(stockItems)
    .leftJoin(
      miscList,
      and(
        eq(miscList.bookId, stockItems.bookId),
        eq(miscList.miscCode, stockItems.subGrpCode),
        eq(miscList.miscType, STOCK_SUB_GROUP_TYPE),
      ),
    )
    .where(eq(stockItems.bookId, bookId))
    .orderBy(asc(stockItems.partName));
  return rows.map(({ item: i, subGrpName }) => ({
    code: i.partCode,
    name: i.partName,
    printName: i.printName ?? '',
    subGrpCode: i.subGrpCode ?? '',
    subGrpName: subGrpName ?? '',
    unit: i.unit ?? '',
    regType: i.regType ?? '',
    gstRate: i.gstRate ?? '',
    hsn: i.hsnNo ?? '',
    barcode: i.barcode ?? '',
    purRate: Number(i.purRate),
    saleRate: Number(i.saleRate),
    opQty: Number(i.opQty),
    // The opening value over the quantity gives back the rate as typed (2 decimals).
    opRate: Number(i.opQty) > 0 ? round2(Number(i.opValue) / Number(i.opQty)) : 0,
    mrp: Number(i.mrp),
    isActive: i.isActive,
    serialNo: i.serialNo,
    isService: i.isService,
  }));
}

async function nameTaken(db: Db, bookId: string, name: string, exceptCode?: string) {
  const clauses = [
    eq(stockItems.bookId, bookId),
    sql`lower(${stockItems.partName}) = ${name.toLowerCase()}`,
  ];
  if (exceptCode) clauses.push(ne(stockItems.partCode, exceptCode));
  const [clash] = await db
    .select({ code: stockItems.partCode })
    .from(stockItems)
    .where(and(...clauses));
  return !!clash;
}

/** Refuses a barcode that is on another item. */
async function assertBarcodeFree(db: Db, bookId: string, barcode: string, exceptCode?: string) {
  const key = barcodeKey(barcode);
  if (!key) return;
  const rows = await db
    .select({ code: stockItems.partCode, name: stockItems.partName, barcode: stockItems.barcode })
    .from(stockItems)
    .where(and(eq(stockItems.bookId, bookId), ne(stockItems.barcode, '')));
  const other = rows.find((r) => r.code !== exceptCode && barcodeKey(r.barcode ?? '') === key);
  if (other) {
    const text = msg.duplicateBarcode(other.name);
    throw new UserError(text, { barcode: text });
  }
}

const fields = (input: StockItemInput) => ({
  partName: t(input.name),
  printName: t(input.printName),
  subGrpCode: input.subGrpCode ?? '',
  unit: t(input.unit),
  regType: input.regType ?? '',
  gstRate: t(input.gstRate),
  hsnNo: t(input.hsn),
  ...(input.barcode === undefined ? {} : { barcode: cleanBarcode(input.barcode) }),
  ...(input.purRate === undefined ? {} : { purRate: rateValue(input.purRate)!.toFixed(2) }),
  ...(input.saleRate === undefined ? {} : { saleRate: rateValue(input.saleRate)!.toFixed(2) }),
  ...(input.mrp === undefined ? {} : { mrp: rateValue(input.mrp)!.toFixed(2) }),
  ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
  ...(input.serialNo === undefined ? {} : { serialNo: input.serialNo && !input.isService }),
  ...(input.isService === undefined ? {} : { isService: input.isService }),
  // Opening Stock × Opening Rate is kept as the item's opening value (MDA's OpValue), which the
  // Stock Summary and Profit & Loss read.
  ...(input.opQty === undefined && input.opRate === undefined
    ? {}
    : {
        opQty: String(qtyValue(input.opQty)!),
        opValue: round2(qtyValue(input.opQty)! * rateValue(input.opRate)!).toFixed(2),
      }),
});

export async function createStockItem(
  db: Db,
  bookId: string,
  input: StockItemInput,
): Promise<{ code: string; name: string }> {
  assertNoFieldErrors(stockItemFieldErrors(input));
  const code = t(input.code);
  const v = fields(input);

  const [codeClash] = await db
    .select({ code: stockItems.partCode })
    .from(stockItems)
    .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)));
  if (codeClash) throw new UserError(msg.duplicateCode(code), { code: msg.duplicateCode(code) });
  if (await nameTaken(db, bookId, v.partName)) {
    throw new UserError(msg.duplicateName, { name: msg.duplicateName });
  }
  await assertBarcodeFree(db, bookId, input.barcode ?? '');

  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await tx.insert(stockItems).values({ bookId, partCode: code, ...v });
    await syncOpeningSerials(tx, bookId, code, input);
  });
  return { code, name: v.partName };
}

/** Items a supplier's bill has and the book doesn't (2026-12-26), all of them or none. They take
 *  the next codes in the shop's own style, and the MRP less its GST as the Sale Rate. */
export async function createStockItems(
  db: Db,
  bookId: string,
  inputs: Omit<StockItemInput, 'code'>[],
): Promise<{ code: string; name: string }[]> {
  return db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, bookId);
    const used = await tx
      .select({ code: stockItems.partCode })
      .from(stockItems)
      .where(eq(stockItems.bookId, bookId));
    const codes = nextItemCodes(
      used.map((u) => u.code),
      inputs.length,
    );
    const made: { code: string; name: string }[] = [];
    for (const [i, input] of inputs.entries()) {
      const mrp = rateValue(input.mrp) ?? 0;
      const saleRate = String(mrpLessGst(mrp, gstRateNumber(input.gstRate)));
      try {
        const item = { saleRate, regType: TAXABLE, ...input, code: codes[i]! };
        made.push(await createStockItem(tx, bookId, item));
      } catch (e) {
        if (e instanceof UserError) throw new UserError(msg.about(t(input.name), e.message));
        throw e;
      }
    }
    return made;
  });
}

/** Opening stock serial numbers (2026-12-02): while Billing by Serial No. is on, a serial-
 *  numbered item's opening stock has exactly one per piece; an item that isn't has none. */
async function syncOpeningSerials(db: Db, bookId: string, code: string, input: StockItemInput) {
  if (!(await serialBillingOn(db, bookId))) return;
  const [item] = await db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)));
  if (!item) return;
  const [fy] = await db
    .select({ from: financialYears.fromDate })
    .from(financialYears)
    .where(eq(financialYears.bookId, bookId));
  const from = fy?.from ?? new Date().toISOString().slice(0, 10);
  if (item.serialNo && !item.isService) {
    if (input.opSerials === undefined) return;
    const serials = cleanSerials(input.opSerials);
    const problem = serialLineProblem(
      { itemName: item.partName, qty: Number(item.opQty), serials },
      new Set(),
    );
    if (problem) throw new UserError(problem, { opQty: problem });
    await setOpeningSerials(db, bookId, code, item.partName, from, serials);
    return;
  }
  // Not serial-numbered (any more): no opening serial numbers, and none may be left in stock.
  await setOpeningSerials(db, bookId, code, item.partName, from, []);
  const left = await serialsInStock(db, bookId, { partCode: code });
  if (left.length) throw new UserError(serialMessages.stillInStock(item.partName, left.length));
}

export async function updateStockItem(
  db: Db,
  bookId: string,
  code: string,
  input: StockItemInput,
): Promise<{ code: string; name: string }> {
  // The code is read-only while editing; the one in the address is the one updated.
  assertNoFieldErrors(stockItemFieldErrors({ ...input, code }));
  const v = fields(input);
  if (await nameTaken(db, bookId, v.partName, code)) {
    throw new UserError(msg.duplicateName, { name: msg.duplicateName });
  }
  await assertBarcodeFree(db, bookId, input.barcode ?? '', code);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await tx
      .update(stockItems)
      .set(v)
      .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)));
    await syncOpeningSerials(tx, bookId, code, input);
  });
  return { code, name: v.partName };
}

/** A barcode scanned on a bill, put on the item it belongs to; the rest of the item stays. */
export async function setStockItemBarcode(
  db: Db,
  bookId: string,
  code: string,
  scanned: string,
): Promise<{ code: string; name: string }> {
  const barcode = cleanBarcode(scanned);
  if (!barcode) throw new UserError(msg.barcodeRequired, { barcode: msg.barcodeRequired });
  await assertBarcodeFree(db, bookId, barcode, code);
  const [item] = await db
    .update(stockItems)
    .set({ barcode })
    .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)))
    .returning({ code: stockItems.partCode, name: stockItems.partName });
  if (!item) throw new UserError(msg.notFound);
  return item;
}

/** Stock entries and bill or journal lines that use the item. */
async function itemUses(db: Db, bookId: string, code: string) {
  const {
    stockTrn,
    purchases,
    purchaseLines,
    sales,
    saleLines,
    returns,
    returnLines,
    vouchers,
    stockJournalLines,
  } = schema;
  const n = sql<number>`count(*)::int`;
  const counts = await Promise.all([
    db
      .select({ n })
      .from(stockTrn)
      .where(and(eq(stockTrn.bookId, bookId), eq(stockTrn.partCode, code))),
    db
      .select({ n })
      .from(purchaseLines)
      .innerJoin(purchases, eq(purchases.id, purchaseLines.purchaseId))
      .where(and(eq(purchases.bookId, bookId), eq(purchaseLines.itemCode, code))),
    db
      .select({ n })
      .from(saleLines)
      .innerJoin(sales, eq(sales.id, saleLines.saleId))
      .where(and(eq(sales.bookId, bookId), eq(saleLines.itemCode, code))),
    db
      .select({ n })
      .from(returnLines)
      .innerJoin(returns, eq(returns.id, returnLines.returnId))
      .where(and(eq(returns.bookId, bookId), eq(returnLines.itemCode, code))),
    db
      .select({ n })
      .from(stockJournalLines)
      .innerJoin(vouchers, eq(vouchers.id, stockJournalLines.voucherId))
      .where(and(eq(vouchers.bookId, bookId), eq(stockJournalLines.itemCode, code))),
  ]);
  // A bill's stock entries and its lines are the same use: count the larger of the two.
  const [trn, ...lines] = counts.map((r) => Number(r[0]?.n ?? 0));
  return Math.max(
    trn!,
    lines.reduce((a, b) => a + b, 0),
  );
}

export async function removeStockItem(db: Db, bookId: string, code: string): Promise<void> {
  const [item] = await db
    .select({ name: stockItems.partName })
    .from(stockItems)
    .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)));
  if (!item) return;
  const used = await itemUses(db, bookId, code);
  if (used > 0) throw new UserError(msg.inUse(item.name, used));
  // Its opening serial numbers go with it (anything else would have counted as a use).
  await db
    .delete(schema.serialTrn)
    .where(
      and(
        eq(schema.serialTrn.bookId, bookId),
        eq(schema.serialTrn.kind, 'OP'),
        eq(schema.serialTrn.partCode, code),
      ),
    );
  await db
    .delete(stockItems)
    .where(and(eq(stockItems.bookId, bookId), eq(stockItems.partCode, code)));
}
