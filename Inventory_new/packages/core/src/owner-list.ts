// The Owner Panel's customer list (2026-12-27): which customers a filter shows, and their order.

import { addDaysIso, indiaToday, type AccountStatus } from './owner.ts';

export type ListedCustomer = {
  name: string;
  status: AccountStatus;
  archived: boolean;
  trial: boolean;
  validTill: string | null;
  balance: number;
  createdAt: string;
  lastSignIn: string | null;
  lastBill: string | null;
};

export const CUSTOMER_SHOWS = [
  'all',
  'active',
  'week',
  'month',
  'expired',
  'due',
  'trial',
  'quiet',
  'blocked',
  'archived',
] as const;
export type CustomerShow = (typeof CUSTOMER_SHOWS)[number];

/** No sign-in and no bill for this many days: the customer may have stopped using it. */
export const QUIET_DAYS = 30;

const endsWithin = (c: ListedCustomer, today: string, days: number) =>
  c.status === 'active' && !!c.validTill && c.validTill <= addDaysIso(today, days);

export function customerIs(show: CustomerShow, c: ListedCustomer, today: string): boolean {
  if (show === 'archived' || c.archived) return show === 'archived' && c.archived;
  switch (show) {
    case 'all':
      return true;
    case 'active':
    case 'expired':
    case 'blocked':
      return c.status === show;
    case 'week':
      return endsWithin(c, today, 7);
    case 'month':
      return endsWithin(c, today, 30);
    case 'due':
      return c.balance > 0;
    case 'trial':
      return c.trial;
    case 'quiet': {
      const since = addDaysIso(today, -QUIET_DAYS);
      // Never used: counted from the day the account was made.
      return [c.createdAt, c.lastSignIn, c.lastBill].every(
        (at) => !at || indiaToday(new Date(at)) < since,
      );
    }
  }
}

export type CustomerSort = 'new' | 'name' | 'till' | 'due';

/** `new` keeps the list as it comes: the newest account first. */
export function sortCustomers<T extends ListedCustomer>(list: T[], by: CustomerSort): T[] {
  if (by === 'new') return list;
  const name = (a: T, b: T) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  const far = '9999';
  return [...list].sort((a, b) =>
    by === 'till'
      ? (a.validTill ?? far).localeCompare(b.validTill ?? far) || name(a, b)
      : by === 'due'
        ? b.balance - a.balance || name(a, b)
        : name(a, b),
  );
}

/** A password to give a customer: easy to read out on the phone (no l, i, o, 0 or 1). */
export function suggestPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  while (s.length < 12) {
    // Only the part of a byte's range that divides evenly, so every letter is as likely.
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n! < 256 - (256 % letters.length)) s += letters[n! % letters.length];
  }
  return s.match(/.{4}/g)!.join('-');
}
