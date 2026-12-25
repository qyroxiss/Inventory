// GSTR-9 (2026-12-25): the rows the bills fill, the typed ones, and every total and difference.
import { describe, expect, test } from 'vitest';
import {
  GSTR9_TABLES,
  cleanGstr9,
  g9CanType,
  g9Key,
  gstr9,
  gstr9Auto,
  type G9Line,
} from '../src/index.ts';

const l = (taxable: number, rate: number, inter = false, regType = 'Taxable'): G9Line => ({
  hsn: '0405', itemName: 'Ghee', unit: 'Pcs', qty: 1, rate, taxable, regType,
  igst: inter ? (taxable * rate) / 100 : 0,
  cgst: inter ? 0 : (taxable * rate) / 200,
  sgst: inter ? 0 : (taxable * rate) / 200,
}); // prettier-ignore
const NO_ITC = { igst: 0, cgst: 0, sgst: 0 };
const B2B = '09ABCDE1234F1ZY';
const row = (id: string) => GSTR9_TABLES.flatMap((t) => t.rows).find((x) => x.id === id)!;

describe('from the bills', () => {
  const auto = gstr9Auto(
    [
      { gstin: B2B, lines: [l(1000, 18), l(200, 0, false, 'Exempt')] },
      { gstin: B2B, lines: [l(500, 5, true)] },
      { gstin: '', lines: [l(300, 12), l(50, 0, false, 'Nil Rated'), l(70, 0, false, 'Non GST')] },
    ],
    [
      { gstin: B2B, lines: [l(100, 18), l(20, 0, false, 'Exempt')] },
      { gstin: ' ', lines: [l(40, 12)] },
    ],
    { igst: 10, cgst: 20, sgst: 20 },
  );
  test('B2B and B2C, B2C less its returns, credit notes only to registered buyers', () => {
    expect(auto['4A']).toMatchObject({ taxable: 260, cgst: 15.6, sgst: 15.6, igst: 0 });
    expect(auto['4B']).toMatchObject({ taxable: 1500, cgst: 90, sgst: 90, igst: 25 });
    expect(auto['4I']).toMatchObject({ taxable: 100, cgst: 9, sgst: 9 });
  });
  test("0% sales by their item's tax type", () => {
    expect([auto['5D'], auto['5E'], auto['5F'], auto['5H']]).toEqual(
      [200, 50, 70, 20].map((taxable) => ({ taxable })),
    );
  });
  test('the totals of Part II', () => {
    const v = gstr9(auto, {});
    expect(v['4H']).toMatchObject({ taxable: 1760, cgst: 105.6, igst: 25 });
    expect(v['4M']).toMatchObject({ taxable: -100, cgst: -9 });
    expect(v['4N']).toMatchObject({ taxable: 1660, cgst: 96.6, sgst: 96.6, igst: 25 });
    expect(v['5G']!.taxable).toBe(320);
    expect(v['5M']!.taxable).toBe(300);
    expect(v['5N']).toMatchObject({ taxable: 1960, cgst: 96.6, igst: 25 });
  });
  test('the credit fills 6A, 6B and 8B, with nothing left over in 6J', () => {
    const v = gstr9(auto, {});
    expect(v['6J']).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(v['7J']).toMatchObject({ cgst: 20, sgst: 20, igst: 10 });
    expect(v['8B']).toMatchObject({ cgst: 20, sgst: 20, igst: 10 });
  });
});

describe('typed rows', () => {
  const auto = gstr9Auto([{ gstin: '', lines: [l(1000, 18)] }], [], NO_ITC);
  test('reverse charge is in the taxable total but not in the turnover', () => {
    const v = gstr9(auto, { '4G.taxable': 400, '4G.cgst': 10, '4G1.taxable': 50 });
    expect(v['4N']).toMatchObject({ taxable: 1450, cgst: 100 });
    expect(v['5N']).toMatchObject({ taxable: 1000, cgst: 90 });
  });
  test("last year's credit comes out of 6A; 6J shows what is not explained", () => {
    const v = gstr9(auto, { '6A.cgst': 500, '6A1.cgst': 100, '6B2.cgst': 300, '6H.cgst': 60 });
    expect(v['6A2']!.cgst).toBe(400);
    expect(v['6I']!.cgst).toBe(360);
    expect(v['6J']!.cgst).toBe(-40);
  });
  test('6A can be typed over, also with nought', () => {
    const credit = gstr9Auto([], [], { igst: 0, cgst: 20, sgst: 20 });
    expect(gstr9(credit, {})['6A']!.cgst).toBe(20);
    expect(gstr9(credit, { '6A.cgst': 0 })['6A']!.cgst).toBe(0);
  });
  test('Table 7 and the net credit', () => {
    const v = gstr9(auto, { '6B2.igst': 900, '6K.cgst': 30, '7A1.igst': 100, '7H.cgst': 5 });
    expect(v['6O']).toMatchObject({ igst: 900, cgst: 30 });
    expect(v['7I']).toMatchObject({ igst: 100, cgst: 5 });
    expect(v['7J']).toMatchObject({ igst: 800, cgst: 25 });
  });
  test('Table 8: 2B against the credit taken; imports lapse only when not taken', () => {
    const v = gstr9(auto, {
      '6B2.igst': 100, '6E1.igst': 70, '8A.igst': 150, '8C.igst': 20, '8E.igst': 25, '8F.igst': 5,
      '8G.igst': 100, '8H1.igst': 10,
    }); // prettier-ignore
    expect(v['8D']!.igst).toBe(30);
    expect(v['8H']!.igst).toBe(70);
    expect(v['8I']!.igst).toBe(20);
    expect(v['8J']!.igst).toBe(20);
    expect(v['8K']!.igst).toBe(50);
    expect(v['13']!.igst).toBe(20); // follows 8C
    expect(gstr9(auto, { '8C.igst': 20, '13.igst': 18 })['13']!.igst).toBe(18);
  });
  test('Table 9: payable follows 4N until typed; paid and difference are worked out', () => {
    const v = gstr9(auto, { '9C.cash': 30, '9C.itcI': 40, '9C.itcC': 15, '9N.payable': 12 });
    expect(v['9C']).toMatchObject({ payable: 90, paid: 85, diff: 5 });
    expect(v['9N']).toMatchObject({ payable: 12, paid: 0, diff: 12 });
    expect(gstr9(auto, { '9C.payable': 85 })['9C']).toMatchObject({ payable: 85, diff: 85 });
  });
  test('Table 14: payable is 10 less 11', () => {
    const v = gstr9(auto, { '10.cgst': 50, '11.cgst': 20, '14C.paid': 25 });
    expect(v['14C']).toMatchObject({ payable: 30, paid: 25, diff: 5 });
  });
});

describe('the boxes', () => {
  test('no row is listed twice, and every total is worked out', () => {
    const ids = GSTR9_TABLES.flatMap((t) => t.rows.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    const v = gstr9({}, {});
    for (const t of GSTR9_TABLES)
      for (const x of t.rows.filter((y) => y.kind !== 'head'))
        for (const c of t.cols.filter((y) => !x.not?.includes(y)))
          expect(v[x.id]?.[c], `${x.id}.${c}`).toBe(0);
  });
  test('the rows added in September 2025 are there', () => {
    for (const id of ['6A1', '6A2', '7A1', '7A2', '8H1']) expect(row(id)).toBeTruthy();
  });
  test('totals and bill rows cannot be typed in', () => {
    const can = (key: string, id: string, c: 'cgst' | 'paid' | 'diff' | 'taxable') =>
      g9CanType(
        GSTR9_TABLES.find((t) => t.key === key)!,
        row(id),
        c,
      );
    expect(can('4', '4A', 'cgst')).toBe(false);
    expect(can('4', '4N', 'cgst')).toBe(false);
    expect(can('4', '4C', 'cgst')).toBe(false); // an export carries IGST only
    expect(can('4', '4E', 'cgst')).toBe(true);
    expect(can('6', '6A', 'cgst')).toBe(true);
    expect(can('9', '9C', 'diff')).toBe(false);
    expect(can('14', '14C', 'paid')).toBe(true);
    expect(can('10', '12', 'taxable')).toBe(false);
  });
  test('only real amounts in real boxes are kept', () => {
    expect(
      cleanGstr9({
        '8A.cgst': 12.345, '4A.cgst': 5, '4N.cgst': 5, 'zz.cgst': 1, '8A.sgst': '7',
        '8A.igst': NaN, '8C.igst': 1e15, '6A.cgst': 0, '8D.cgst': 4, __proto__: 3,
      }),
    ).toEqual({ '8A.cgst': 12.35, '6A.cgst': 0 }); // prettier-ignore
    for (const bad of [null, undefined, 'x', 5, []]) expect(cleanGstr9(bad)).toEqual({});
  });
  test('what was typed adds up to the paisa', () => {
    const v = gstr9({}, { [g9Key('4E', 'cgst')]: 0.1, [g9Key('4F', 'cgst')]: 0.2 });
    expect(v['4H']!.cgst).toBe(0.3);
  });
});
