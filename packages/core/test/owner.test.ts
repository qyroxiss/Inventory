// Super Admin (2026-12-02): renewal dates, the expiry warning and the account status.
import { describe, expect, test } from 'vitest';
import { accountStatus, addMonthsIso, daysLeft, expiryWarning, renewedTill } from '../src/index.ts';

describe('renewal', () => {
  test('months move to the last day of a shorter month', () => {
    expect(addMonthsIso('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsIso('2026-12-15', 12)).toBe('2027-12-15');
  });
  test('a date not yet past is extended; a past or missing one counts from today', () => {
    expect(renewedTill('2026-12-10', '2026-12-02', 12)).toBe('2027-12-10');
    expect(renewedTill('2026-12-02', '2026-12-02', 12)).toBe('2027-12-02');
    expect(renewedTill('2026-11-01', '2026-12-05', 12)).toBe('2027-12-04');
    expect(renewedTill(null, '2026-12-05', 1)).toBe('2027-01-04');
    expect(renewedTill('2026-11-01', '2026-12-05', 0)).toBe('2026-11-01');
  });
});

describe('expiry warning', () => {
  test('only in the last 7 days', () => {
    expect(daysLeft('2026-12-09', '2026-12-02')).toBe(7);
    expect(expiryWarning('2026-12-10', '2026-12-02')).toBeNull();
    expect(expiryWarning('2026-12-09', '2026-12-02')).toContain('in 7 days (09-12-2026)');
    expect(expiryWarning('2026-12-03', '2026-12-02')).toContain('tomorrow');
    expect(expiryWarning('2026-12-02', '2026-12-02')).toContain('today');
    expect(expiryWarning('2026-12-01', '2026-12-02')).toBeNull();
    expect(expiryWarning(null, '2026-12-02')).toBeNull();
  });
});

test('status: archived, then blocked, then expired', () => {
  const today = '2026-12-02';
  expect(accountStatus({ blocked: true, validTill: null, archived: true }, today)).toBe('archived');
  expect(accountStatus({ blocked: true, validTill: '2026-01-01' }, today)).toBe('blocked');
  expect(accountStatus({ blocked: false, validTill: '2026-12-01' }, today)).toBe('expired');
  expect(accountStatus({ blocked: false, validTill: '2026-12-02' }, today)).toBe('active');
});
