// Deleting saved entries for good (owner, 2026-12-25). MDA only cancels: the entry stays in its
// list, crossed out. That is still there, and is right for a bill a customer already has; Delete is
// for test and mistaken entries, by an Admin only. The Logs page keeps a line for each one.

/** What can be deleted from its list. A return is PRT (purchase) or SRT (sales). */
export const DOCUMENT_KINDS = [
  'sale',
  'purchase',
  'PRT',
  'SRT',
  'stockJournal',
  'voucher',
  'claim',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** The most sent in one go; a longer choice goes in several. */
export const DELETE_AT_ONCE = 100;

export type DeleteResult = {
  /** The keys that are gone. */
  deleted: string[];
  /** The ones left as they were, and why. */
  refused: { key: string; reason: string }[];
};

export const deleteMessages = {
  adminOnly: 'Only an Admin can delete entries.',
  notFound: 'This entry was not found. It may already be deleted.',
  hasReturn: (billNo: string, returnNo: string) =>
    `Bill ${billNo} has return ${returnNo} against it. Delete that return first.`,
  ofClaim: (billNo: string, claimNo: string) =>
    `Bill ${billNo} was made by claim ${claimNo}. Delete that claim instead.`,
  claimReceived: (claimNo: string) =>
    `Claim ${claimNo} is already received. Undo the receipt first.`,
};
