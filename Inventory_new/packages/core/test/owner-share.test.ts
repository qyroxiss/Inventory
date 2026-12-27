// The Owner Panel's WhatsApp messages and balances (owner, 2026-12-27).
import { describe, expect, test } from 'vitest';
import {
  balanceText,
  loginMessage,
  receiptMessage,
  receiptNo,
  renewalMessage,
  rupeesText,
  whatsappLink,
  whatsappNumber,
} from '../src/index.ts';

const support = { name: 'Sample Support', phone: '+91 9000000001' };

describe('a phone number as WhatsApp wants it', () => {
  test.each([
    ['9000000000', '919000000000'],
    ['90000 00000', '919000000000'],
    ['+91 9000000000', '919000000000'],
    ['09000000000', '919000000000'],
    ['91-9000000000', '919000000000'],
    ['+971 501234567', '971501234567'],
  ])('%s', (typed, wanted) => expect(whatsappNumber(typed)).toBe(wanted));
  test.each(['', '12345', 'call the shop', '0522 2345678'])('%s is not a mobile', (typed) =>
    expect(whatsappNumber(typed)).toBeNull(),
  );
  test('the link opens that chat with the message in it; without a number, WhatsApp asks whom', () => {
    expect(whatsappLink('9000000000', 'Hello & welcome\n₹6,000')).toBe(
      'https://wa.me/919000000000?text=Hello%20%26%20welcome%0A%E2%82%B96%2C000',
    );
    expect(whatsappLink('', 'Hi')).toBe('https://wa.me/?text=Hi');
  });
});

test('money as people here write it', () => {
  expect(rupeesText(6000)).toBe('₹6,000');
  expect(rupeesText(125000.5)).toBe('₹1,25,000.50');
});

describe('the renewal reminder', () => {
  const base = {
    customer: 'Sample Kirana',
    validTill: '2027-01-01',
    today: '2026-12-27',
    price: 6000,
    balance: 0,
    upiId: '',
    support,
  };
  test('before the end: the date, the days left and the price', () => {
    const m = renewalMessage(base, 'en');
    expect(m).toContain('Sample Kirana');
    expect(m).toContain('01-01-2027');
    expect(m).toContain('5 days');
    expect(m).toContain('Renewal: ₹6,000');
    expect(m).toContain('Sample Support');
    expect(m).toContain('+91 9000000001');
    expect(m).not.toContain('Balance');
    expect(m).not.toContain('UPI');
  });
  test('the last day, and after the end', () => {
    expect(renewalMessage({ ...base, today: '2027-01-01' }, 'en')).toContain('ends today');
    expect(renewalMessage({ ...base, today: '2026-12-31' }, 'en')).toContain('1 day left');
    expect(renewalMessage({ ...base, today: '2027-01-04' }, 'en')).toContain('ended on 01-01-2027');
  });
  test('an old balance is added, and the UPI ID is there when it is set', () => {
    const m = renewalMessage({ ...base, balance: 1500, upiId: 'sample@upi' }, 'en');
    expect(m).toContain('Balance from before: ₹1,500');
    expect(m).toContain('Total: ₹7,500');
    expect(m).toContain('UPI: sample@upi');
  });
  test('no end date: only the balance is asked for', () => {
    const m = renewalMessage({ ...base, validTill: null, balance: 1500 }, 'en');
    expect(m).toContain('₹1,500');
    expect(m).not.toContain('Renewal');
  });
  test('in Hinglish too', () => {
    const m = renewalMessage(base, 'hi');
    expect(m).toContain('01-01-2027');
    expect(m).toContain('₹6,000');
    expect(m).toMatch(/Namaste/);
  });
});

test('the login details: where, with which email and password', () => {
  const m = loginMessage(
    {
      customer: 'Sample Kirana',
      url: 'https://shop.example.com',
      email: 'kirana@example.com',
      password: 'made-up-1',
      support,
    },
    'en',
  );
  for (const part of [
    'https://shop.example.com',
    'kirana@example.com',
    'made-up-1',
    'Sample Support',
  ])
    expect(m).toContain(part);
});

test('a receipt: its number, the money and the new date', () => {
  expect(receiptNo(7)).toBe('R-0007');
  const m = receiptMessage(
    {
      id: 7,
      customer: 'Sample Kirana',
      paidOn: '2026-12-27',
      amount: 4000,
      mode: 'UPI',
      validTill: '2027-12-26',
      balance: 2000,
      support,
    },
    'en',
  );
  for (const part of ['R-0007', '27-12-2026', '₹4,000', 'UPI', '26-12-2027', '₹2,000'])
    expect(m).toContain(part);
});

test('without a support name, "Thank you" ends the message, with no comma left hanging', () => {
  const none = { name: '', phone: '' };
  const reminder = {
    customer: 'Sample Kirana',
    validTill: '2027-01-01',
    today: '2026-12-27',
    price: 6000,
    balance: 0,
    upiId: '',
  };
  const paid = {
    id: 7,
    customer: 'Sample Kirana',
    paidOn: '2026-12-27',
    amount: 4000,
    mode: 'UPI',
    validTill: null,
    balance: 0,
  };
  expect(renewalMessage({ ...reminder, support: none }, 'en')).toMatch(/\nThank you$/);
  expect(renewalMessage({ ...reminder, support: none }, 'hi')).toMatch(/\nDhanyavaad$/);
  expect(receiptMessage({ ...paid, support: none }, 'en')).toMatch(/\nThank you$/);
  expect(receiptMessage({ ...paid, support }, 'en')).toMatch(/\nThank you,\nSample Support\n/);
});

test('a balance in words', () => {
  expect(balanceText(2000)).toBe('₹2,000 due');
  expect(balanceText(-500)).toBe('₹500 in advance');
  expect(balanceText(0)).toBe('Nothing due');
});
