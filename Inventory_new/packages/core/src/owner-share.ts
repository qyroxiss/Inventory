// The Owner Panel's messages to a customer (owner, 2026-12-27): the renewal reminder, the login
// details and a payment's receipt. They open in WhatsApp ready to send; the Super Admin reads them,
// may change them and presses send there. Nothing goes out by itself.

import { daysLeft, isoToDmy } from './owner.ts';

export type ShareLanguage = 'en' | 'hi';
/** Whom a customer calls: the name and number from the Owner Panel's Settings. */
export type Support = { name: string; phone: string };

/** A mobile number as WhatsApp wants it, digits only with the country code; null when it isn't
 *  one. A number without a code is Indian. */
export function whatsappNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (phone.trim().startsWith('+') && !digits.startsWith('91'))
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  const m = /^(?:0|91)?([6-9]\d{9})$/.exec(digits);
  return m ? `91${m[1]}` : null;
}

/** Opens that customer's chat with the message typed in; without a number WhatsApp asks whom. */
export const whatsappLink = (phone: string, text: string) =>
  `https://wa.me/${whatsappNumber(phone) ?? ''}?text=${encodeURIComponent(text)}`;

/** ₹1,25,000 or ₹1,25,000.50: paise only when there are any. */
export const rupeesText = (v: number) =>
  `₹${v.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** What a customer still owes (+) or has paid ahead (−). */
export const balanceText = (v: number) =>
  v > 0 ? `${rupeesText(v)} due` : v < 0 ? `${rupeesText(-v)} in advance` : 'Nothing due';

const sign = (s: Support) => [s.name.trim(), s.phone.trim()].filter(Boolean);
/** "Thank you," and who it is from; just "Thank you" when Settings has no name or number yet. */
const farewell = (bye: string, s: Support) => (sign(s).length ? [`${bye},`, ...sign(s)] : [bye]);
const lines = (all: (string | false | null | undefined)[]) =>
  all
    .filter((l): l is string => typeof l === 'string')
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export function renewalMessage(
  v: {
    customer: string;
    validTill: string | null;
    today: string;
    /** The plan's price; 0 leaves the line out. */
    price: number;
    balance: number;
    upiId: string;
    support: Support;
  },
  lang: ShareLanguage,
): string {
  const till = v.validTill;
  const n = till ? daysLeft(till, v.today) : 0;
  const price = till ? v.price : 0;
  const owed = Math.max(0, v.balance);
  const date = till ? isoToDmy(till) : '';
  const en = !till
    ? 'This is a reminder about the balance on your Q Inventory account.'
    : n < 0
      ? `Your Q Inventory account ended on ${date}. Your data is safe. Renew it and you can work again at once.`
      : n === 0
        ? 'Your Q Inventory account ends today. Please renew it to keep working without a break.'
        : `Your Q Inventory account is valid till ${date} (${n} day${n === 1 ? '' : 's'} left). Please renew it to keep working without a break.`;
  const hi = !till
    ? 'Aapke Q Inventory account ka kuch balance baaki hai.'
    : n < 0
      ? `Aapka Q Inventory account ${date} ko khatam ho gaya hai. Aapka data safe hai. Renew karte hi kaam phir se shuru ho jayega.`
      : n === 0
        ? 'Aapka Q Inventory account aaj khatam ho raha hai. Kaam na ruke, isliye aaj hi renew kar lein.'
        : `Aapka Q Inventory account ${date} tak chalega (${n} din baaki). Kaam na ruke, isliye pehle renew kar lein.`;
  const w =
    lang === 'hi'
      ? {
          hello: 'Namaste',
          price: 'Renewal',
          old: 'Pehle ka balance',
          all: 'Total',
          bye: 'Dhanyavaad',
        }
      : {
          hello: 'Hello',
          price: 'Renewal',
          old: 'Balance from before',
          all: 'Total',
          bye: 'Thank you',
        };
  return lines([
    `${w.hello} ${v.customer.trim()},`,
    '',
    lang === 'hi' ? hi : en,
    '',
    price > 0 && `${w.price}: ${rupeesText(price)}`,
    owed > 0 && `${w.old}: ${rupeesText(owed)}`,
    price > 0 && owed > 0 && `${w.all}: ${rupeesText(price + owed)}`,
    v.upiId.trim() && `UPI: ${v.upiId.trim()}`,
    '',
    ...farewell(w.bye, v.support),
  ]);
}

export function loginMessage(
  v: { customer: string; url: string; email: string; password: string; support: Support },
  lang: ShareLanguage,
): string {
  const hi = lang === 'hi';
  return lines([
    `${hi ? 'Namaste' : 'Hello'} ${v.customer.trim()},`,
    '',
    hi ? 'Aapka Q Inventory account taiyaar hai.' : 'Your Q Inventory account is ready.',
    '',
    `Website: ${v.url}`,
    `Email: ${v.email}`,
    `Password: ${v.password}`,
    '',
    hi
      ? 'Sign in karke pehle My Account mein apna password badal lein. Yeh message kisi ko na bhejein.'
      : 'After signing in, please change the password in My Account. Do not forward this message.',
    '',
    ...(sign(v.support).length ? [hi ? 'Madad ke liye:' : 'For help:', ...sign(v.support)] : []),
  ]);
}

/** A receipt's number: the payment's own, so it never changes. */
export const receiptNo = (paymentId: number) => `R-${String(paymentId).padStart(4, '0')}`;

export function receiptMessage(
  v: {
    id: number;
    customer: string;
    paidOn: string;
    amount: number;
    mode: string;
    /** The Valid Till this payment gave; null when it only paid money. */
    validTill: string | null;
    balance: number;
    support: Support;
  },
  lang: ShareLanguage,
): string {
  const hi = lang === 'hi';
  return lines([
    `${hi ? 'Namaste' : 'Hello'} ${v.customer.trim()},`,
    '',
    hi
      ? `Aapka ${rupeesText(v.amount)} ka payment mil gaya hai (${v.mode}, ${isoToDmy(v.paidOn)}).`
      : `We have received your payment of ${rupeesText(v.amount)} (${v.mode}, ${isoToDmy(v.paidOn)}).`,
    `Receipt No. ${receiptNo(v.id)}`,
    v.validTill && `Account valid till: ${isoToDmy(v.validTill)}`,
    v.balance > 0 && `${hi ? 'Baaki balance' : 'Balance due'}: ${rupeesText(v.balance)}`,
    '',
    ...farewell(hi ? 'Dhanyavaad' : 'Thank you', v.support),
  ]);
}
