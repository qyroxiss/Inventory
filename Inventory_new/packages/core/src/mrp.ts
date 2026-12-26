import { round2 } from './round.ts';

/** The rate inside an MRP: the MRP less its GST, so that the rate with that GST on top is the MRP
 *  again (owner, 2026-12-26: Sale Rate on Stock Item, Rate on Purchase). 118 at 18% is 100. */
export function mrpLessGst(mrp: number, gstRate: number): number {
  if (!(mrp > 0)) return 0;
  return round2(gstRate > 0 ? mrp / (1 + gstRate / 100) : mrp);
}
