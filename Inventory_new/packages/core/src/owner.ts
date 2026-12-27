// Owner Panel (added 2026-11-13, at the user's request): the software's owner creates the
// customer accounts, resets their passwords, blocks them and sets how long they work. Public
// sign-up is closed; only an owner email (OWNER_EMAILS on the server) may sign itself up.

export const ownerMessages = {
  blocked: 'This account is blocked. Please contact your software provider.',
  expired: (dmy: string) =>
    `This account expired on ${dmy}. Please contact your software provider to renew it.`,
  signUpClosed: 'New accounts are created by your software provider.',
  notOwner: 'Only the software owner can open this page.',
  emailTaken: 'An account with this email already exists.',
  ownerLocked: "The owner's own account can't be blocked or given an end date.",
  notFound: 'Account not found.',
  // Super Admin (2026-12-02)
  archived: 'This account is closed. Please contact your software provider.',
  companyLimit: (n: number) =>
    `Your plan allows ${n} compan${n === 1 ? 'y' : 'ies'}. Please contact your software provider for more.`,
  loginLimit: (n: number) =>
    `This customer's plan allows ${n} login${n === 1 ? '' : 's'}. Raise the limit first.`,
  notCustomer: 'Only a customer account can be used here.',
  planNameTaken: 'A plan with this name already exists.',
  planInUse: 'This plan is given to customers and can not be deleted.',
  notArchived: 'Archive the account first.',
  // A folder in the database for every customer (2026-12-24)
  folderFailed:
    "The account was not created, because the customer's own data folder could not be made. Please try again.",
  // Delete an account for good (2026-12-26)
  nameMismatch: "The name typed is not this customer's name. Nothing was deleted.",
  deleteFailed: 'The account was not deleted, and nothing was changed. Please try again.',
  // Settings and payments (2026-12-27)
  supportPhone: 'Enter a mobile number customers can call or WhatsApp.',
  companyNameMismatch: "The name typed is not this company's name. Nothing was deleted.",
  dataUnavailable:
    "This customer's data can not be opened right now. Please try again in a minute.",
};

export type AccountStatus = 'active' | 'blocked' | 'expired' | 'archived';

/** Archived, then blocked; else expired once today is past the valid-till day; else active. */
export function accountStatus(
  a: { blocked: boolean; validTill: string | null; archived?: boolean },
  today: string,
): AccountStatus {
  if (a.archived) return 'archived';
  if (a.blocked) return 'blocked';
  if (a.validTill && today > a.validTill) return 'expired';
  return 'active';
}

/** Owner emails from a comma-separated setting, trimmed and lower-cased. */
export const parseOwnerEmails = (raw: string | undefined) =>
  (raw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/** Today in India (yyyy-MM-dd), whatever the server's own time zone. */
export const indiaToday = (now = new Date()) =>
  now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** yyyy-MM-dd → dd-MM-yyyy. */
export const isoToDmy = (iso: string) => iso.split('-').reverse().join('-');

// ── Super Admin, step 2 (2026-12-02): renewals and the expiry warning ──────────────

/** A yyyy-MM-dd date moved by whole days. */
export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A yyyy-MM-dd date moved by whole months; the 31st becomes the month's last day. */
export function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

/** The Valid Till after renewing for `months`: added on to a date not yet past, else counted
 *  from today (12 months from 05-12-2026 → 04-12-2027). 0 months keeps it as it is. */
export function renewedTill(validTill: string | null, today: string, months: number) {
  if (months <= 0) return validTill;
  if (validTill && validTill >= today) return addMonthsIso(validTill, months);
  return addDaysIso(addMonthsIso(today, months), -1);
}

/** Days from today to the valid-till day (0 = its last day; negative = past). */
export function daysLeft(validTill: string, today: string): number {
  return Math.round(
    (Date.parse(`${validTill}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** How many days before the end the customer is warned (the user's choice, 2026-12-02). */
export const EXPIRY_WARN_DAYS = 7;

/** The customer's warning line, or null outside the last EXPIRY_WARN_DAYS days. */
export function expiryWarning(validTill: string | null, today: string): string | null {
  if (!validTill) return null;
  const n = daysLeft(validTill, today);
  if (n < 0 || n > EXPIRY_WARN_DAYS) return null;
  const when = n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
  return `Your account expires ${when} (${isoToDmy(validTill)}). Please contact your software provider to renew it.`;
}

export const PAYMENT_MODES = ['Cash', 'UPI', 'Bank', 'Cheque'] as const;
