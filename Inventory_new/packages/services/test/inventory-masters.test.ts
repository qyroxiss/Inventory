import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { saleTypeMessages, stockItemMessages, stockSubGroupMessages } from '@qi/core';
import { openDatabase, schema, sql, type Db } from '@qi/db';
import {
  UserError,
  createCompany,
  createSaleType,
  createStockGroup,
  createStockItem,
  createStockSubGroup,
  createYear,
  listSaleTypes,
  listStockItems,
  listStockSubGroups,
  purchaseLookups,
  removeSaleType,
  removeStockGroup,
  removeStockItem,
  removeStockSubGroup,
  saleLookups,
  setStockItemBarcode,
  updateSaleType,
  updateStockItem,
  updateStockSubGroup,
} from '../src/index.ts';

const ACC = 'acc-1';
let db: Db;
let bookId: string;

beforeAll(async () => {
  ({ db } = await openDatabase());
});
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE audit_log, stock_items, misc_list, ledgers, book_users, account_groups, financial_years, books, companies RESTART IDENTITY CASCADE`,
  );
  const company = await createCompany(db, ACC, { compName: 'Sharma Traders' }, 1000);
  const year = await createYear(db, ACC, company.id, {
    yearName: '2026-2027',
    fromDate: '01/04/2026',
    toDate: '31/03/2027',
  });
  bookId = year.bookId;
});

const rejects = async (p: Promise<unknown>, message: string) => {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(UserError);
  expect((err as UserError).message).toBe(message);
};

describe('Stock Sub Group', () => {
  test('SSG codes, Under required, group name joined in, duplicates refused', async () => {
    await createStockGroup(db, bookId, { name: 'Grocery' });
    await rejects(
      createStockSubGroup(db, bookId, { name: '' }),
      stockSubGroupMessages.nameRequired,
    );
    await rejects(
      createStockSubGroup(db, bookId, { name: 'Chips' }),
      stockSubGroupMessages.underRequired,
    );
    expect(await createStockSubGroup(db, bookId, { name: ' Chips ', under: 'SG0001' })).toEqual({
      code: 'SSG0001',
      name: 'Chips',
    });
    await createStockSubGroup(db, bookId, { name: 'Biscuits', under: 'SG0001' });
    await rejects(
      createStockSubGroup(db, bookId, { name: 'Chips', under: 'SG0001' }),
      stockSubGroupMessages.duplicate,
    );
    await rejects(
      updateStockSubGroup(db, bookId, 'SSG0002', { name: 'Chips', under: 'SG0001' }),
      stockSubGroupMessages.duplicate,
    );
    expect(await listStockSubGroups(db, bookId)).toEqual([
      { code: 'SSG0002', name: 'Biscuits', under: 'SG0001', underName: 'Grocery' },
      { code: 'SSG0001', name: 'Chips', under: 'SG0001', underName: 'Grocery' },
    ]);
  });

  test('a group or sub group in use can not be removed', async () => {
    await createStockGroup(db, bookId, { name: 'Grocery' });
    await createStockSubGroup(db, bookId, { name: 'Chips', under: 'SG0001' });
    await rejects(
      removeStockGroup(db, bookId, 'SG0001'),
      '"Grocery" has 1 stock sub group(s) under it and cannot be removed.',
    );
    await createStockItem(db, bookId, { code: 'C1', name: 'Lays', subGrpCode: 'SSG0001' });
    await rejects(
      removeStockSubGroup(db, bookId, 'SSG0001'),
      '"Chips" is used by 1 stock item(s) and cannot be removed.',
    );
    await removeStockItem(db, bookId, 'C1');
    await removeStockSubGroup(db, bookId, 'SSG0001');
    await removeStockGroup(db, bookId, 'SG0001');
    expect(await listStockSubGroups(db, bookId)).toEqual([]);
  });

  test('an item can be made inactive; an update without the status keeps it', async () => {
    await createStockItem(db, bookId, { code: 'A1', name: 'CHIPPS' });
    await updateStockItem(db, bookId, 'A1', { code: 'A1', name: 'CHIPPS', isActive: false });
    await updateStockItem(db, bookId, 'A1', { code: 'A1', name: 'CHIPPS', unit: 'Pcs' });
    expect(await listStockItems(db, bookId)).toMatchObject([{ isActive: false }]);
  });
});

describe('Sale Type Master', () => {
  test('ST codes, prefix upper-cased, Sale By required, duplicates refused', async () => {
    await rejects(
      createSaleType(db, bookId, { name: ' ', saleBy: 'Counter' }),
      saleTypeMessages.nameRequiredService,
    );
    await rejects(
      createSaleType(db, bookId, { name: 'Cash Sale' }),
      saleTypeMessages.saleByRequiredService,
    );
    expect(
      await createSaleType(db, bookId, { name: 'CASH SALE', prefix: ' cs ', saleBy: 'counter ' }),
    ).toEqual({ code: 'ST001', name: 'CASH SALE', prefix: 'CS', saleBy: 'counter' });
    await createSaleType(db, bookId, { name: 'GST SALE', prefix: 'GS', saleBy: 'SALE' });
    await rejects(
      createSaleType(db, bookId, { name: 'GST SALE', saleBy: 'x' }),
      saleTypeMessages.duplicate('GST SALE'),
    );
    await rejects(
      updateSaleType(db, bookId, 'ST001', { name: 'GST SALE', saleBy: 'x' }),
      saleTypeMessages.duplicate('GST SALE'),
    );
    await updateSaleType(db, bookId, 'ST001', {
      name: 'Counter Sale',
      prefix: 'cs-',
      saleBy: 'Counter',
    });
    expect(await listSaleTypes(db, bookId)).toEqual([
      { code: 'ST001', name: 'Counter Sale', prefix: 'CS-', saleBy: 'Counter' },
      { code: 'ST002', name: 'GST SALE', prefix: 'GS', saleBy: 'SALE' },
    ]);
    await removeSaleType(db, bookId, 'ST002');
    expect((await listSaleTypes(db, bookId)).map((s) => s.code)).toEqual(['ST001']);
  });
});

describe('Stock Item', () => {
  test('save: typed code, sub group name joined in; duplicate code, then name', async () => {
    await createStockGroup(db, bookId, { name: 'Grocery' });
    await createStockSubGroup(db, bookId, { name: 'Chips', under: 'SG0001' });
    await rejects(createStockItem(db, bookId, { code: '', name: 'x' }), stockItemMessages.required);
    expect(
      await createStockItem(db, bookId, {
        code: ' U001 ',
        name: ' UNCLE CHIPPS ',
        printName: 'UNCLE CHIPPS',
        subGrpCode: 'SSG0001',
        unit: 'Pcs',
        regType: 'Taxable',
        gstRate: '18%',
        hsn: '2005',
      }),
    ).toEqual({ code: 'U001', name: 'UNCLE CHIPPS' });
    await rejects(
      createStockItem(db, bookId, { code: 'U001', name: 'Other' }),
      stockItemMessages.duplicateCode('U001'),
    );
    await rejects(
      createStockItem(db, bookId, { code: 'A1', name: 'UNCLE CHIPPS' }),
      stockItemMessages.duplicateName,
    );
    await createStockItem(db, bookId, {
      code: 'A1',
      name: 'CHIPPS',
      unit: 'Pcs',
      regType: 'Exempt',
    });
    expect(await listStockItems(db, bookId)).toEqual([
      { code: 'A1', name: 'CHIPPS', printName: '', subGrpCode: '', subGrpName: '', unit: 'Pcs', regType: 'Exempt', gstRate: '', hsn: '', barcode: '', purRate: 0, saleRate: 0, opQty: 0, opRate: 0, mrp: 0, isActive: true, serialNo: false, isService: false },
      { code: 'U001', name: 'UNCLE CHIPPS', printName: 'UNCLE CHIPPS', subGrpCode: 'SSG0001', subGrpName: 'Chips', unit: 'Pcs', regType: 'Taxable', gstRate: '18%', hsn: '2005', barcode: '', purRate: 0, saleRate: 0, opQty: 0, opRate: 0, mrp: 0, isActive: true, serialNo: false, isService: false },
    ]); // prettier-ignore
  });

  test('Purchase Rate and Sale Rate: saved, checked, and kept when an update leaves them out', async () => {
    await createStockItem(db, bookId, { code: 'A1', name: 'CHIPPS', purRate: '80', saleRate: '120.5' });
    expect(await listStockItems(db, bookId)).toMatchObject([{ purRate: 80, saleRate: 120.5 }]);
    const err = await createStockItem(db, bookId, { code: 'A2', name: 'X', purRate: '-1', saleRate: '1.234' })
      .catch((e: unknown) => e as UserError);
    expect((err as UserError).fieldErrors).toEqual({
      purRate: stockItemMessages.invalidRate,
      saleRate: stockItemMessages.invalidRate,
    });
    // An update without the rates (an older client, or an MDA import's rates) keeps them.
    await updateStockItem(db, bookId, 'A1', { code: 'A1', name: 'CHIPPS', unit: 'Kg' });
    expect(await listStockItems(db, bookId)).toMatchObject([{ purRate: 80, saleRate: 120.5 }]);
    // A blank box clears the rate.
    await updateStockItem(db, bookId, 'A1', { code: 'A1', name: 'CHIPPS', purRate: '', saleRate: '99' });
    expect(await listStockItems(db, bookId)).toMatchObject([{ purRate: 0, saleRate: 99 }]);
  }); // prettier-ignore

  test('Opening Stock × Opening Rate is kept as the opening value; MRP saved; bad entries refused', async () => {
    await createStockItem(db, bookId, { code: 'A1', name: 'CHIPPS', opQty: '12.5', opRate: '40.25', mrp: '55' });
    expect(await listStockItems(db, bookId)).toMatchObject([{ opQty: 12.5, opRate: 40.25, mrp: 55 }]);
    const [row] = await db.select().from(schema.stockItems);
    expect([Number(row!.opQty), Number(row!.opValue)]).toEqual([12.5, 503.13]);
    const err = await createStockItem(db, bookId, { code: 'A2', name: 'X', opQty: '1.2345', opRate: 'x', mrp: '-1' })
      .catch((e: unknown) => e as UserError);
    expect((err as UserError).fieldErrors).toEqual({
      opQty: stockItemMessages.invalidQty,
      opRate: stockItemMessages.invalidRate,
      mrp: stockItemMessages.invalidRate,
    });
  }); // prettier-ignore

  test('update keeps the code, checks the name against the others only; remove', async () => {
    await createStockItem(db, bookId, { code: 'A1', name: 'CHIPPS' });
    await createStockItem(db, bookId, { code: 'A2', name: 'NAMKEEN' });
    await rejects(
      updateStockItem(db, bookId, 'A2', { code: 'A2', name: 'CHIPPS' }),
      stockItemMessages.duplicateName,
    );
    expect(
      await updateStockItem(db, bookId, 'A2', { code: 'ZZ', name: 'NAMKEEN', unit: 'Kg' }),
    ).toEqual({
      code: 'A2',
      name: 'NAMKEEN',
    });
    expect((await listStockItems(db, bookId)).find((i) => i.code === 'A2')?.unit).toBe('Kg');
    await removeStockItem(db, bookId, 'A1');
    expect((await listStockItems(db, bookId)).map((i) => i.code)).toEqual(['A2']);
  });
});

describe('Stock Item barcode', () => {
  const EAN = '8901030865278';
  const barcodes = async () =>
    Object.fromEntries((await listStockItems(db, bookId)).map((i) => [i.code, i.barcode]));

  test('is saved with the item, kept by an update that leaves it out, and can be cleared', async () => {
    await createStockItem(db, bookId, { code: 'GHEE', name: 'Ghee 1 L', barcode: ` ${EAN}\r\n` });
    await createStockItem(db, bookId, { code: 'MILK', name: 'Milk 500 ml' });
    expect(await barcodes()).toEqual({ GHEE: EAN, MILK: '' });
    await updateStockItem(db, bookId, 'GHEE', { code: 'GHEE', name: 'Ghee 1 Litre' });
    expect((await barcodes()).GHEE).toBe(EAN);
    await updateStockItem(db, bookId, 'GHEE', { code: 'GHEE', name: 'Ghee 1 Litre', barcode: '' });
    expect((await barcodes()).GHEE).toBe('');
  });

  test('belongs to one item only; the message names it', async () => {
    await createStockItem(db, bookId, { code: 'GHEE', name: 'Ghee 1 L', barcode: '012345678905' });
    const used = stockItemMessages.duplicateBarcode('Ghee 1 L');
    // The same barcode, read with a 0 in front.
    const milk = { code: 'MILK', name: 'Milk 500 ml', barcode: '0012345678905' };
    await rejects(createStockItem(db, bookId, milk), used);
    await createStockItem(db, bookId, { ...milk, barcode: '' });
    await rejects(updateStockItem(db, bookId, 'MILK', milk), used);
    await rejects(setStockItemBarcode(db, bookId, 'MILK', '012345678905'), used);
    // Its own is no clash, and any number of items can have none.
    await updateStockItem(db, bookId, 'GHEE', {
      code: 'GHEE',
      name: 'Ghee',
      barcode: '012345678905',
    });
    await createStockItem(db, bookId, { code: 'CURD', name: 'Curd', barcode: '' });
  });

  test('scanned on a bill, it is put on an item without touching the rest of it', async () => {
    await createStockItem(db, bookId, {
      code: 'GHEE',
      name: 'Ghee 1 L',
      saleRate: '660',
      mrp: '700',
    });
    const [before] = await listStockItems(db, bookId);
    expect(await setStockItemBarcode(db, bookId, 'GHEE', EAN)).toEqual({
      code: 'GHEE',
      name: 'Ghee 1 L',
    });
    expect(await listStockItems(db, bookId)).toEqual([{ ...before, barcode: EAN }]);
    await rejects(setStockItemBarcode(db, bookId, 'GHEE', ' '), stockItemMessages.barcodeRequired);
    await rejects(setStockItemBarcode(db, bookId, 'NONE', '555555'), stockItemMessages.notFound);
  });

  test('reaches both bills with the item', async () => {
    await createStockItem(db, bookId, { code: 'GHEE', name: 'Ghee 1 L', barcode: EAN });
    await createStockItem(db, bookId, { code: 'MILK', name: 'Milk 500 ml' });
    for (const { items } of [await saleLookups(db, bookId), await purchaseLookups(db, bookId)])
      expect(items.map((i) => [i.code, i.barcode])).toEqual([
        ['GHEE', EAN],
        ['MILK', ''],
      ]);
  });
});
