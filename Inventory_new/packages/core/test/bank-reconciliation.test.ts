// Bank Reconciliation (owner, 2026-12-26): the book balance, what the bank hasn't seen yet, and the
// balance the bank's own statement should show.
import { describe, expect, test } from 'vitest';
import { bankBalances } from '../src/index.ts';

const e = (dr: number, cr: number, bankDate: string | null = null) => ({ dr, cr, bankDate });

describe('bank balances', () => {
  test('a cheque the bank has not paid out leaves more in the bank than in the books', () => {
    // Books: 10,000 deposited and in the bank, 3,000 paid by a cheque not yet cashed.
    expect(bankBalances(7000, [e(10000, 0, '2026-05-02'), e(0, 3000)], '2026-05-31')).toEqual({
      book: 7000,
      notInBankDr: 0,
      notInBankCr: 3000,
      bank: 10000,
    });
  });
  test('a deposit the bank has not credited leaves less in the bank', () => {
    expect(bankBalances(5000, [e(2000, 0)], '2026-05-31').bank).toBe(3000);
  });
  test('a bank date after the day asked for is not in the bank yet', () => {
    const rows = [e(0, 400, '2026-06-01'), e(0, 100, '2026-05-31')];
    expect(bankBalances(500, rows, '2026-05-31')).toMatchObject({ notInBankCr: 400, bank: 900 });
    expect(bankBalances(500, rows, '2026-06-01')).toMatchObject({ notInBankCr: 0, bank: 500 });
  });
  test('an overdrawn account and paise add up', () => {
    expect(bankBalances(-150.1, [e(0.1, 0), e(0.2, 0)], '2026-05-31').bank).toBe(-150.4);
  });
});
