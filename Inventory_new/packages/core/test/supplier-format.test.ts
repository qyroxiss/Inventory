import { describe, expect, test } from 'vitest';
import { billFormatMessages as fm, cleanBillFormat, nextItemCodes } from '../src/index.ts';

describe('a supplier’s saved format', () => {
  test('needs the item’s name, its quantity and one price', () => {
    const ok = { product: 'name', qty: 'qty', rate: 'rate', hsn: '' };
    expect(cleanBillFormat(ok)).toEqual(ok);
    expect(cleanBillFormat({ a: 'name', b: 'qty', c: 'total' })).toBeTruthy();
    expect(cleanBillFormat({ a: 'name', b: 'qty' })).toBeNull();
    expect(cleanBillFormat({ a: 'name', c: 'rate' })).toBeNull();
    expect(cleanBillFormat({ b: 'qty', c: 'rate' })).toBeNull();
    expect(cleanBillFormat({})).toBeNull();
  });
  test('holds only fields a bill can have', () => {
    expect(cleanBillFormat({ a: 'name', b: 'qty', c: 'rate', d: 'nonsense' })).toBeNull();
    expect(cleanBillFormat({ a: 'name', b: 'qty', c: 'rate', d: 5 })).toBeNull();
    expect(cleanBillFormat(null)).toBeNull();
    expect(cleanBillFormat(['name'])).toBeNull();
  });
  test('says what is missing in plain words', () => {
    expect(fm.missing).toBe('Choose which columns are the Item Name, the Quantity and the Rate or Amount.');
  }); // prettier-ignore
});

describe('codes for items made from a bill', () => {
  test('follow the shop’s own', () => {
    expect(nextItemCodes(['IT01'], 2)).toEqual(['IT02', 'IT03']);
    expect(nextItemCodes(['IT0009', 'IT0002', 'X9'], 2)).toEqual(['IT0010', 'IT0011']);
    expect(nextItemCodes(['1', '2', '10'], 1)).toEqual(['11']);
    expect(nextItemCodes(['P-099'], 2)).toEqual(['P-100', 'P-101']);
  });
  test('start at IT0001 when there is nothing to follow', () => {
    expect(nextItemCodes([], 1)).toEqual(['IT0001']);
    expect(nextItemCodes(['GHEE', 'MILK'], 1)).toEqual(['IT0001']);
    // A barcode used as a code is not a number to count on from.
    expect(nextItemCodes(['8901234567890'], 1)).toEqual(['IT0001']);
  });
});
