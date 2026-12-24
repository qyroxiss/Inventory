import { expect, test } from 'vitest';
import { DEFAULT_INDUSTRY, INDUSTRY_KEYS, industryLabel, industryOf } from '../src/index.ts';

test('a known industry is kept; anything else opens the default screens', () => {
  expect(industryOf('food')).toBe('food');
  expect(industryOf('tyre')).toBe('tyre');
  for (const v of [null, undefined, '', 'FOOD', 'bakery']) expect(industryOf(v)).toBe('tyre');
});

test('every industry has a name to show', () => {
  expect(DEFAULT_INDUSTRY).toBe('tyre');
  expect(INDUSTRY_KEYS.map(industryLabel)).toEqual(['Tyre', 'Food & Dairy']);
});
