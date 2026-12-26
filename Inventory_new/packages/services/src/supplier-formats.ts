// A supplier's bill format (owner, 2026-12-26). A sample bill given in Ledger Creation teaches the
// app which column of that supplier's bills is what; Purchase then reads the next bills from their
// files. The files themselves are read in the browser and never kept: only the columns, and which
// of our items the supplier's names mean, are.

import {
  SUPPLIER_GROUP,
  billFormatMessages as fm,
  billNameKey,
  cleanBillFormat,
  type BillFormat,
} from '@qi/core';
import { and, eq, inArray, schema, type Db } from '@qi/db';
import { UserError } from './errors.ts';
import { groupFamilyCodes } from './groups.ts';

const { auditLog, ledgers, stockItems, supplierFormats } = schema;

type Actor = { bookId: string; userName: string };

export type SupplierFormat = {
  fileName: string;
  columns: BillFormat;
  /** The supplier's name for an item (core billNameKey) → our Item Code. */
  names: Record<string, string>;
  savedBy: string;
  savedAt: string;
};

const ofLedger = (bookId: string, accCode: string) =>
  and(eq(supplierFormats.bookId, bookId), eq(supplierFormats.accCode, accCode));

export async function supplierFormat(
  db: Db,
  bookId: string,
  accCode: string,
): Promise<SupplierFormat | null> {
  const [f] = await db.select().from(supplierFormats).where(ofLedger(bookId, accCode));
  if (!f) return null;
  return {
    fileName: f.fileName,
    columns: f.columns as BillFormat,
    names: f.names,
    savedBy: f.savedBy ?? '',
    savedAt: f.savedAt.toISOString(),
  };
}

const log = (db: Db, ctx: Actor, action: string, name: string, details: string) =>
  db.insert(auditLog).values({
    bookId: ctx.bookId,
    userName: ctx.userName,
    action,
    tableName: 'Bill Format',
    recordKey: name,
    details,
  });

/** Keeps the format of a ledger under Sundry Creditors, in place of the one before it. The names
 *  learnt from its bills stay. */
export async function saveSupplierFormat(
  db: Db,
  ctx: Actor,
  accCode: string,
  input: { fileName: string; columns: unknown },
): Promise<SupplierFormat> {
  const columns = cleanBillFormat(input.columns);
  if (!columns) throw new UserError(fm.missing);
  const [ledger] = await db
    .select({ name: ledgers.accName, grpCode: ledgers.grpCode })
    .from(ledgers)
    .where(and(eq(ledgers.bookId, ctx.bookId), eq(ledgers.accCode, accCode)));
  const groups = await groupFamilyCodes(db, ctx.bookId, [SUPPLIER_GROUP]);
  if (!ledger || !groups.includes(ledger.grpCode)) throw new UserError(fm.notASupplier);
  const set = {
    fileName: input.fileName.trim().slice(0, 200),
    columns,
    savedBy: ctx.userName,
    savedAt: new Date(),
  };
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await tx
      .insert(supplierFormats)
      .values({ bookId: ctx.bookId, accCode, ...set })
      .onConflictDoUpdate({ target: [supplierFormats.bookId, supplierFormats.accCode], set });
    await log(tx, ctx, 'UPDATE', ledger.name, set.fileName);
  });
  return (await supplierFormat(db, ctx.bookId, accCode))!;
}

export async function removeSupplierFormat(db: Db, ctx: Actor, accCode: string): Promise<void> {
  const [gone] = await db
    .delete(supplierFormats)
    .where(ofLedger(ctx.bookId, accCode))
    .returning({ fileName: supplierFormats.fileName });
  if (gone) await log(db, ctx, 'DELETE', accCode, gone.fileName);
}

/** What the supplier's names mean, as just chosen on a Purchase: the next bill needn't ask. */
export async function rememberBillNames(
  db: Db,
  ctx: Actor,
  accCode: string,
  names: Record<string, string>,
): Promise<void> {
  const pairs = Object.entries(names)
    .map(([name, code]) => [billNameKey(name), code] as const)
    .filter(([key]) => key);
  if (!pairs.length) return;
  const codes = [...new Set(pairs.map(([, code]) => code))];
  const real = new Set(
    (
      await db
        .select({ code: stockItems.partCode })
        .from(stockItems)
        .where(and(eq(stockItems.bookId, ctx.bookId), inArray(stockItems.partCode, codes)))
    ).map((i) => i.code),
  );
  const learnt = Object.fromEntries(pairs.filter(([, code]) => real.has(code)));
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    const [f] = await tx
      .select({ id: supplierFormats.id, names: supplierFormats.names })
      .from(supplierFormats)
      .where(ofLedger(ctx.bookId, accCode))
      .for('update');
    if (f)
      await tx
        .update(supplierFormats)
        .set({ names: { ...f.names, ...learnt } })
        .where(eq(supplierFormats.id, f.id));
  });
}
