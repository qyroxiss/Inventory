// The customer's industry (added 2026-12-24): one login for everyone, and the industry set on the
// customer's account in the Owner Panel decides which screens open after it. The options and
// business rules are the same for every industry until a customer asks for a change.

/** Every industry, in the order the Owner Panel lists them. */
export const INDUSTRIES = [
  { key: 'tyre', label: 'Tyre' },
  { key: 'food', label: 'Food & Dairy' },
] as const;

export type Industry = (typeof INDUSTRIES)[number]['key'];

/** The keys alone, for checking input. */
export const INDUSTRY_KEYS = INDUSTRIES.map((i) => i.key) as [Industry, ...Industry[]];

/** Accounts made before industries existed keep the screens they have. */
export const DEFAULT_INDUSTRY: Industry = 'tyre';

/** A stored value as an industry; anything unknown opens the default screens. */
export const industryOf = (v: string | null | undefined): Industry =>
  INDUSTRY_KEYS.find((k) => k === v) ?? DEFAULT_INDUSTRY;

export const industryLabel = (v: Industry) => INDUSTRIES.find((i) => i.key === v)!.label;
