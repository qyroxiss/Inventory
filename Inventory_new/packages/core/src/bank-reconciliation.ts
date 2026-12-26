// Bank Reconciliation (Reports, Accounting Reports; owner, 2026-12-26). Beyond MDA, which has none.
// Each entry of a bank ledger gets the date it showed in the bank's own statement. What has none
// (or a later one) explains the difference between the books and the bank.

import { round2 } from './round.ts';

export type BankSide = {
  /** Money into the account, as the books have it. */
  dr: number;
  /** Money out of it. */
  cr: number;
  /** yyyy-MM-dd, or null while the bank hasn't shown it. */
  bankDate: string | null;
};

export type BankBalances = {
  /** As per the books: Dr positive, Cr (overdrawn) negative. */
  book: number;
  notInBankDr: number;
  notInBankCr: number;
  /** As the bank's statement should show it. */
  bank: number;
};

/** Is the entry in the bank's statement by that day? */
export const inBankBy = (e: { bankDate: string | null }, asOn: string) =>
  !!e.bankDate && e.bankDate <= asOn;

export function bankBalances(book: number, entries: BankSide[], asOn: string): BankBalances {
  const waiting = entries.filter((e) => !inBankBy(e, asOn));
  const notInBankDr = round2(waiting.reduce((a, e) => a + e.dr, 0));
  const notInBankCr = round2(waiting.reduce((a, e) => a + e.cr, 0));
  return { book, notInBankDr, notInBankCr, bank: round2(book - notInBankDr + notInBankCr) };
}

export const bankMessages = {
  noBank:
    'There is no bank account yet. Make one in Ledger Creation, under the group Bank Accounts.',
  notABank: 'Choose a bank account.',
  badDate: 'Type the bank date as dd-MM-yyyy.',
  noEntry: 'One of these entries has changed or is no longer in the books. Open the page again.',
  saved: (n: number) => (n === 1 ? 'Bank date saved' : `${n} bank dates saved`),
};
