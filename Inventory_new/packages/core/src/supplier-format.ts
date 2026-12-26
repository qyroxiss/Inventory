// A supplier's bill format on its ledger (owner, 2026-12-26): what each column of the bill holds,
// learnt once from a sample in Ledger Creation. Also the codes given to items made from a bill.

import { BILL_FIELDS, type BillField, type BillFormat } from './supplier-bill.ts';

export const billFormatMessages = {
  missing: 'Choose which columns are the Item Name, the Quantity and the Rate or Amount.',
  notASupplier: 'A bill format is kept only for a ledger under Sundry Creditors.',
  noFormat: 'This supplier has no bill format yet. Add a sample bill in Ledger Creation.',
  saved: (name: string) => `Bill format saved for "${name}"`,
  removed: (name: string) => `Bill format removed from "${name}"`,
};

const FIELDS = new Set<unknown>(BILL_FIELDS.map(([f]) => f));
const PRICES: BillField[] = ['rate', 'rateIncl', 'amount', 'total'];

/** The columns as sent, or null when a bill couldn't be read by them. */
export function cleanBillFormat(raw: unknown): BillFormat | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fields = Object.values(raw);
  if (!fields.every((f) => FIELDS.has(f))) return null;
  const enough =
    fields.includes('name') && fields.includes('qty') && PRICES.some((f) => fields.includes(f));
  return enough ? { ...(raw as BillFormat) } : null;
}

/** The next [count] item codes in the shop's own style: its most used letters, and the number
 *  after the highest one. */
export function nextItemCodes(codes: string[], count: number): string[] {
  const groups = new Map<string, { used: number; max: number; width: number }>();
  for (const code of codes) {
    const m = /^(|.*\D)(\d{1,9})$/.exec(code.trim());
    if (!m) continue;
    const g = groups.get(m[1]!) ?? { used: 0, max: 0, width: 1 };
    g.used++;
    if (Number(m[2]) >= g.max) {
      g.max = Number(m[2]);
      g.width = m[2]!.length;
    }
    groups.set(m[1]!, g);
  }
  const [prefix, g] = [...groups].sort((a, b) => b[1].used - a[1].used)[0] ?? [
    'IT',
    { max: 0, width: 4 },
  ];
  return Array.from(
    { length: count },
    (_, i) => prefix + String(g.max + 1 + i).padStart(g.width, '0'),
  );
}
