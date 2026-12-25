// Food & Dairy (owner, 2026-12-25): a bill's discount comes off its Total after GST, so the tax
// stays as it is on the goods. Purchases get the same discount and a Round Off that can be typed.
import { describe, expect, test } from 'vitest';
import {
  ROUND_OFF_LIMIT,
  purcAutoRound,
  purcLine,
  purcTotals,
  purchaseMessages as pm,
  purchasePosting,
  purchaseProblem,
  purchaseReturnPosting,
  returnTotals,
  saleBillDiscPct,
  saleLine,
  saleMessages as sm,
  salePosting,
  saleProblem,
  saleTotals,
  salesReturnPosting,
} from '../src/index.ts';

const line = (code: string, qty: number, rate: number, gstRate: number, interState = false) =>
  saleLine({ itemCode: code, itemName: code, qty, rate, gstRate, interState });
const balance = (p: { dr: number; cr: number }[]) =>
  Math.abs(p.reduce((a, l) => a + l.dr - l.cr, 0));

describe('sale: discount off the Total', () => {
  test("the owner's example: 1,000 + 180 GST = 1,180, less 100 = 1,080, GST still 180", () => {
    const t = saleTotals([line('A', 2, 500, 18)], 0, 100, true);
    expect(t).toMatchObject({
      subTotal: 1000, sgst: 90, cgst: 90, total: 1180, billDisc: 100, roundOff: 0, net: 1080,
    }); // prettier-ignore
    expect(t.taxed[0]).toMatchObject({ amount: 1000, cgstA: 90, sgstA: 90, lineTotal: 1180 });
  });
  test('a % is of the Total with its GST', () => {
    const t = saleTotals([line('A', 2, 500, 18)], 10, 0, true);
    expect(t).toMatchObject({ billDisc: 118, sgst: 90, net: 1062 });
  });
  test('round off is worked out after the discount', () => {
    const t = saleTotals([line('A', 1, 100, 5)], 0, 4.6, true);
    expect(t).toMatchObject({ total: 105, billDisc: 4.6, roundOff: -0.4, net: 100 });
  });
  test('inter-state keeps its IGST', () => {
    expect(saleTotals([line('A', 1, 1000, 12, true)], 0, 50, true)).toMatchObject({
      igst: 120, billDisc: 50, net: 1070,
    }); // prettier-ignore
  });
  test('the posting balances: the full tax is owed, the discount is its own ledger', () => {
    const t = saleTotals([line('A', 3, 333.33, 18), line('B', 1, 10.05, 5)], 0, 77.77, true);
    const p = salePosting('CUST', t, false);
    expect(balance(p)).toBeLessThan(0.005);
    expect(p).toContainEqual({ accCode: 'SAL002', dr: 77.77, cr: 0 });
    expect(p).toContainEqual({ accCode: 'TAX004', dr: 0, cr: t.cgst });
  });
  test('without the mark a bill is worked out before tax, as it always was', () => {
    expect(saleTotals([line('A', 2, 500, 18)], 0, 100)).toMatchObject({ sgst: 81, net: 1062 });
  });
  test('it can go up to the Total, not over it', () => {
    const h = {
      billNo: 'SB-1', custName: 'X', custCode: null, isCash: true, billDate: '2026-05-01',
      fyFrom: '2026-04-01', fyTo: '2027-03-31', fyLabel: '2026-2027', billDiscPct: 0,
      discAfterTax: true,
    }; // prettier-ignore
    const l = [line('A', 1, 1000, 18)];
    expect(saleProblem({ ...h, billDiscAmt: 1100 }, l)).toBeNull();
    expect(saleProblem({ ...h, billDiscAmt: 1181 }, l)).toBe(sm.discOverTotal);
  });
});

const p = (code: string, qty: number, rate: number, gstRate: number, interState = false) =>
  purcLine({ itemCode: code, itemName: code, qty, rate, gstRate, interState });

describe('purchase: discount and round off', () => {
  test('the discount comes off the Total; the input tax stays as the supplier charged it', () => {
    const t = purcTotals([p('A', 2, 500, 18)], 25, { billDiscAmt: 100 });
    expect(t).toMatchObject({
      subTotal: 1000, sgst: 90, cgst: 90, total: 1180, billDisc: 100, freight: 25, net: 1105,
    }); // prettier-ignore
    const post = purchasePosting('S', t, false);
    expect(balance(post)).toBeLessThan(0.005);
    expect(post).toContainEqual({ accCode: 'PUR004', dr: 0, cr: 100 });
    expect(post).toContainEqual({ accCode: 'TAX001', dr: 90, cr: 0 });
  });
  test('a % wins over the amount and is of the Total', () => {
    const x = { billDiscPct: 10, billDiscAmt: 5 };
    expect(purcTotals([p('A', 2, 500, 18)], 0, x).billDisc).toBe(118);
  });
  test('the box fills itself so the bill comes to a whole rupee, freight and discount counted', () => {
    const lines = [p('A', 1, 99.5, 18)]; // 117.42 (8.96 + 8.96)
    const x = { billDiscAmt: 2.1 };
    const roundOff = purcAutoRound(lines, 10.3, x);
    const t = purcTotals(lines, 10.3, { ...x, roundOff });
    expect(t.net).toBe(Math.round(t.net));
    expect(t.net).toBe(126); // 117.42 - 2.10 + 10.30 = 125.62
    expect(roundOff).toBe(0.38);
  });
  test("the supplier's own round off is kept as typed, up or down", () => {
    const lines = [p('A', 1, 99.5, 18)];
    for (const roundOff of [0, -0.42, 0.58, -2.42]) {
      const t = purcTotals(lines, 0, { roundOff });
      expect(t.net).toBeCloseTo(117.42 + roundOff, 2);
      expect(balance(purchasePosting('S', t, false))).toBeLessThan(0.005);
    }
  });
  test('left out, a bill rounds as it always did: the goods, then the freight on top', () => {
    expect(purcTotals([p('A', 1, 100, 18)], 50.5)).toMatchObject({ roundOff: 0, net: 168.5 });
  });
  test('slips are refused', () => {
    const h = {
      billNo: 'PB-1', suppCode: 'S', billDate: '2026-05-01',
      fyFrom: '2026-04-01', fyTo: '2027-03-31', fyLabel: '2026-2027',
    }; // prettier-ignore
    const l = [p('A', 1, 100, 18)];
    expect(purchaseProblem({ ...h, billDiscAmt: 117 }, l)).toBeNull();
    expect(purchaseProblem({ ...h, billDiscAmt: 119 }, l)).toBe(pm.billDiscTooBig);
    expect(purchaseProblem({ ...h, billDiscAmt: -1 }, l)).toBe(pm.billDiscNegative);
    expect(purchaseProblem({ ...h, billDiscPct: -1 }, l)).toBe(pm.billDiscNegative);
    expect(purchaseProblem({ ...h, roundOff: ROUND_OFF_LIMIT + 1 }, l)).toBe(pm.roundOffTooBig);
    expect(purchaseProblem({ ...h, roundOff: -ROUND_OFF_LIMIT }, l)).toBeNull();
    expect(purchaseProblem({ ...h, billDiscAmt: 118 }, l)).toBe(pm.zero);
  });
});

describe('returns give back the same share of the discount', () => {
  test('a sale: half the goods, half the discount, full tax on what came back', () => {
    const bill = [line('A', 2, 500, 18)];
    const pct = saleBillDiscPct(0, 100, saleTotals(bill, 0, 100, true).total);
    const t = returnTotals('SRT', [line('A', 1, 500, 18)], pct, true);
    expect(t).toMatchObject({ subTotal: 500, cgst: 45, sgst: 45, billDisc: 50, net: 540 });
    expect(balance(salesReturnPosting('CUST', t, false))).toBeLessThan(0.005);
  });
  test('a purchase', () => {
    const t = returnTotals('PRT', [p('A', 1, 500, 18)], saleBillDiscPct(0, 100, 1180));
    expect(t).toMatchObject({ subTotal: 500, cgst: 45, billDisc: 50, net: 540 });
    const post = purchaseReturnPosting('S', t, false);
    expect(balance(post)).toBeLessThan(0.005);
    expect(post).toContainEqual({ accCode: 'PUR004', dr: 50, cr: 0 });
  });
  test('a purchase with no discount is as before', () => {
    expect(returnTotals('PRT', [p('A', 1, 500, 18)])).toMatchObject({ billDisc: 0, net: 590 });
  });
});
