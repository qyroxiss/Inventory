import { describe, expect, test } from 'vitest';
import {
  CUSTOMER_SHOWS,
  customerIs,
  sortCustomers,
  suggestPassword,
  type ListedCustomer,
} from '../src/index.ts';

const today = '2026-12-27';
const base: ListedCustomer = {
  name: 'Sample',
  status: 'active',
  archived: false,
  trial: false,
  validTill: null,
  balance: 0,
  createdAt: '2026-01-01T05:00:00.000Z',
  lastSignIn: '2026-12-26T05:00:00.000Z',
  lastBill: '2026-12-26T05:00:00.000Z',
};
const c = (over: Partial<ListedCustomer>) => ({ ...base, ...over });

describe("the Owner Panel's customer list", () => {
  test('an archived customer is only under Archived', () => {
    const gone = c({ archived: true, status: 'archived', trial: true, balance: 500 });
    expect(CUSTOMER_SHOWS.filter((s) => customerIs(s, gone, today))).toEqual(['archived']);
  });

  test('expiring counts the last day itself, and never an expired or blocked one', () => {
    expect(customerIs('week', c({ validTill: today }), today)).toBe(true);
    expect(customerIs('week', c({ validTill: '2027-01-03' }), today)).toBe(true);
    expect(customerIs('week', c({ validTill: '2027-01-04' }), today)).toBe(false);
    expect(customerIs('month', c({ validTill: '2027-01-26' }), today)).toBe(true);
    expect(customerIs('month', c({ validTill: null }), today)).toBe(false);
    const past = c({ validTill: '2026-12-26', status: 'expired' });
    expect([customerIs('month', past, today), customerIs('expired', past, today)]).toEqual([
      false,
      true,
    ]);
    expect(customerIs('month', c({ validTill: today, status: 'blocked' }), today)).toBe(false);
  });

  test('balance due is money still owed, not money paid ahead', () => {
    expect(customerIs('due', c({ balance: 1 }), today)).toBe(true);
    expect(customerIs('due', c({ balance: -1 }), today)).toBe(false);
  });

  test('not used: no sign-in and no bill for 30 days; a new account gets its 30 days first', () => {
    const old = '2026-11-20T05:00:00.000Z';
    expect(customerIs('quiet', c({ lastSignIn: old, lastBill: old }), today)).toBe(true);
    expect(customerIs('quiet', c({ lastSignIn: old }), today)).toBe(false);
    expect(customerIs('quiet', c({ lastBill: old }), today)).toBe(false);
    const never = { lastSignIn: null, lastBill: null };
    expect(customerIs('quiet', c(never), today)).toBe(true);
    expect(customerIs('quiet', c({ ...never, createdAt: '2026-12-20T05:00:00.000Z' }), today)).toBe(
      false,
    );
  });

  test('sorting: by name, the soonest end first with no end last, the largest balance first', () => {
    const list = [
      c({ name: 'beta', validTill: null, balance: 5 }),
      c({ name: 'Alpha', validTill: '2027-05-01', balance: 50 }),
      c({ name: 'gamma', validTill: '2027-01-01', balance: 0 }),
    ];
    const names = (by: Parameters<typeof sortCustomers>[1]) =>
      sortCustomers(list, by).map((a) => a.name);
    expect(names('new')).toEqual(['beta', 'Alpha', 'gamma']);
    expect(names('name')).toEqual(['Alpha', 'beta', 'gamma']);
    expect(names('till')).toEqual(['gamma', 'Alpha', 'beta']);
    expect(names('due')).toEqual(['Alpha', 'beta', 'gamma']);
  });

  test('a suggested password is easy to read out and different each time', () => {
    const made = new Set(Array.from({ length: 200 }, () => suggestPassword()));
    expect(made.size).toBe(200);
    for (const p of made)
      expect(p).toMatch(/^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
  });
});
