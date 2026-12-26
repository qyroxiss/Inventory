// The rate inside an MRP (owner, 2026-12-26): the MRP less the item's own GST Rate, so that the rate
// with its GST on top comes back to the MRP.
import { describe, expect, test } from 'vitest';
import { mrpLessGst, round2 } from '../src/index.ts';

describe('MRP less GST', () => {
  test('takes out whatever the GST Rate box says', () => {
    expect(mrpLessGst(118, 18)).toBe(100);
    expect(mrpLessGst(105, 5)).toBe(100);
    expect(mrpLessGst(560, 12)).toBe(500);
    expect(mrpLessGst(99, 40)).toBe(70.71);
  });
  test('with its GST on top it is the MRP again, to a paisa', () => {
    for (const gst of [0, 0.25, 3, 5, 12, 18, 28, 40])
      for (const mrp of [1, 9.99, 45, 99, 610, 12_499]) {
        const back = round2(mrpLessGst(mrp, gst) * (1 + gst / 100));
        expect(Math.abs(back - mrp), `${mrp} at ${gst}%`).toBeLessThanOrEqual(0.011);
      }
  });
  test('no GST, no MRP or a wrong figure changes nothing', () => {
    expect(mrpLessGst(50, 0)).toBe(50);
    expect(mrpLessGst(0, 18)).toBe(0);
    expect(mrpLessGst(50, -5)).toBe(50);
    expect(mrpLessGst(NaN, 18)).toBe(0);
  });
});
