import { describe, expect, test } from 'vitest';
import {
  billChecks,
  csvRows,
  matchBillNames,
  purchaseLineOf,
  sheetCell,
  type BillLine,
  type BillReading,
} from '../src/index.ts';

const line = (x: Partial<BillLine>): BillLine => ({
  name: 'CAKE FRUIT 130G',
  hsn: '1905',
  qty: 10,
  free: 0,
  unit: 'PCS',
  mrp: 50,
  rate: 40,
  discPct: 0,
  discAmt: 0,
  gst: 5,
  amount: 400,
  withGst: false,
  ...x,
});
const item = (code: string, name: string, x = {}) => ({
  code,
  name,
  unit: 'Pcs',
  hsnNo: '19059090',
  gstRate: 5,
  isActive: true,
  serialNo: false,
  isService: false,
  ...x,
});
const inside = { location: 'Main', interState: false };

describe('the supplier’s names and our items', () => {
  const items = [item('A1', 'Fruit Cake 130 g'), item('A2', 'Rusk 250 g')];
  test('a name chosen before, or written the same, needs no asking', () => {
    const r = matchBillNames(
      [line({}), line({ name: 'RUSK 250GM' }), line({ name: 'Bun' })],
      { CAKEFRUIT130G: 'A1' },
      items,
    );
    expect(r.codes).toEqual({ CAKEFRUIT130G: 'A1', RUSK250G: 'A2' });
    expect(r.ask.map((l) => l.name)).toEqual(['Bun']);
  });
  test('each new name is asked about once', () => {
    const r = matchBillNames([line({ name: 'Bun 4' }), line({ name: 'BUN-4' })], {}, items);
    expect(r.ask).toHaveLength(1);
  });
  test('an item that has gone or is inactive is asked about again', () => {
    const off = [item('A1', 'Fruit Cake 130 g', { isActive: false })];
    expect(matchBillNames([line({})], { CAKEFRUIT130G: 'A1' }, off).ask).toHaveLength(1);
    expect(matchBillNames([line({})], { CAKEFRUIT130G: 'GONE' }, items).ask).toHaveLength(1);
  });
});

describe('a line of the bill as a line of ours', () => {
  test('takes the bill’s figures and our name, unit and HSN', () => {
    const l = purchaseLineOf(line({ discPct: 10 }), item('A1', 'Fruit Cake 130 g'), inside);
    expect(l).toMatchObject({
      itemCode: 'A1',
      itemName: 'Fruit Cake 130 g',
      unit: 'Pcs',
      hsnNo: '19059090',
      location: 'Main',
      qty: 10,
      rate: 40,
      mrp: 50,
      disP: 10,
      disA: 40,
      amount: 360,
      cgstA: 9,
      sgstA: 9,
      lineTotal: 378,
    });
  });
  test('fills an HSN and a unit we don’t have', () => {
    const l = purchaseLineOf(line({}), item('A1', 'x', { unit: '', hsnNo: null }), inside);
    expect(l).toMatchObject({ unit: 'PCS', hsnNo: '1905' });
  });
  test('keeps the bill’s GST, and takes ours when the bill doesn’t say', () => {
    const ours = item('A1', 'x', { gstRate: 18 });
    expect(purchaseLineOf(line({}), ours, inside).cgstP).toBe(2.5);
    expect(purchaseLineOf(line({ gst: null }), ours, { ...inside, interState: true }).igstP).toBe(18);
  }); // prettier-ignore
  test('takes the GST out of a rate that has it', () => {
    const with18 = line({ gst: null, rate: 118, discAmt: 23.6, withGst: true });
    const l = purchaseLineOf(with18, item('A1', 'x', { gstRate: 18 }), inside);
    expect(l).toMatchObject({ rate: 100, disA: 20, amount: 980, lineTotal: 1156.4 });
  });
});

describe('what to look at after a bill has come in', () => {
  const ours = item('A1', 'Fruit Cake 130 g');
  const reading = (x: Partial<BillReading>): BillReading => ({
    columns: [],
    lines: [line({})],
    leftOut: [],
    others: [],
    billNo: '1',
    billDate: '',
    gstins: ['27AAPFU0939F1ZV'],
    figures: [400, 420],
    ...x,
  });
  const check = (r: BillReading, o = ours, gstin = '27AAPFU0939F1ZV') =>
    billChecks(r, [{ bill: r.lines[0]!, item: o }], {
      supplier: { name: 'Sample Foods', gstin },
      total: 420,
    });

  test('nothing, when it all agrees', () => {
    expect(check(reading({}))).toEqual([]);
    expect(check(reading({ gstins: [] }))).toEqual([]);
    expect(check(reading({}), ours, '')).toEqual([]);
  });
  test('another supplier’s bill', () => {
    expect(check(reading({ gstins: ['27AABCU9603R1ZN'] }))).toEqual([
      'The GST No. of Sample Foods is not on this bill. Check that it is the right file.',
    ]);
  });
  test('a total that isn’t on the bill', () => {
    expect(check(reading({ figures: [500] }))).toEqual([
      'The items come to 420.00, which is not printed on the bill. Check each quantity and rate.',
    ]);
  });
  test('a GST that isn’t the item’s', () => {
    expect(check(reading({}), item('A1', 'Fruit Cake 130 g', { gstRate: 18 }))).toEqual([
      "The bill's GST was used where Stock Item has another rate: Fruit Cake 130 g (bill 5%, Stock Item 18%).",
    ]);
  });
  test('what was not brought in', () => {
    const r = reading({
      lines: [line({ free: 2 })],
      leftOut: ['Gift Tray'],
      others: [{ label: 'Freight', amount: 50 }],
    });
    expect(check(r)).toEqual([
      'Not added, as the bill has no price or quantity for it: Gift Tray.',
      'Free goods are not added to the stock: Fruit Cake 130 g (2).',
      'Also on the bill, not added: Freight 50.00.',
    ]);
  });
  test('serial numbers still to be typed', () => {
    expect(check(reading({}), { ...ours, serialNo: true })).toEqual([
      'Serial numbers are still to be entered for: Fruit Cake 130 g. Click its line in the table.',
    ]);
  });
});

describe('Excel and CSV sheets', () => {
  test('a cell as it looks on the sheet', () => {
    expect(sheetCell(null)).toBe('');
    expect(sheetCell('  Cake ')).toBe('Cake');
    expect(sheetCell(12.300000000000001)).toBe('12.3');
    expect(sheetCell(0.05, '0%')).toBe('5%');
    expect(sheetCell(0.125, '0.00%')).toBe('12.5%');
    expect(sheetCell(new Date(Date.UTC(2026, 3, 9)))).toBe('09-04-2026');
    expect(sheetCell({ formula: 'A1*2', result: 24 })).toBe('24');
    expect(sheetCell({ richText: [{ text: 'Fruit ' }, { text: 'Cake' }] })).toBe('Fruit Cake');
    expect(sheetCell({ text: 'a@b.in', hyperlink: 'mailto:a@b.in' })).toBe('a@b.in');
    expect(sheetCell({ error: '#N/A' })).toBe('');
  });
  test('CSV with quotes, commas and line breaks inside', () => {
    expect(csvRows('\uFEFFItem,Qty\r\n"Cake, Fruit",2\n"12"" plate",1\n')).toEqual([
      ['Item', 'Qty'],
      ['Cake, Fruit', '2'],
      ['12" plate', '1'],
    ]);
    expect(csvRows('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(csvRows('a\tb\n1\t2')[1]).toEqual(['1', '2']);
  });
});
