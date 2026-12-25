// The claim page's words. A tyre dealer claims a tyre; a food and dairy shop claims goods that came
// damaged or expired (owner, 2026-12-26). The boxes and the rules are the same.

import { useIndustry } from '../../industry.tsx';

type Words = {
  title: [string, string];
  list: [string, string];
  /** What is claimed, given and received: "tyre". */
  thing: string;
  Thing: string;
  /** The two boxes that say which one it was. */
  size: string;
  serial: string;
};

const TYRE: Words = {
  title: ['Tyre', 'Claim'],
  list: ['Tyre', 'Claims'],
  thing: 'tyre',
  Thing: 'Tyre',
  size: 'Tyre Size',
  serial: 'Serial No.',
};
const FOOD: Words = {
  title: ['Damage', 'Claim'],
  list: ['Damage', 'Claims'],
  thing: 'item',
  Thing: 'Item',
  size: 'Item & Pack Size',
  serial: 'Batch / Serial No.',
};

export const useClaimWords = () => (useIndustry() === 'food' ? FOOD : TYRE);
