import { describe, expect, test } from 'vitest';
import {
  barcodeKey,
  cameraReader,
  cleanBarcode,
  findItems,
  itemOfScan,
  looksLikeBarcode,
  scanReader,
} from '../src/index.ts';

describe('a barcode as text', () => {
  test('loses the scanner’s line end and stray spaces, nothing else', () => {
    expect(cleanBarcode(' 8901030865278\r\n')).toBe('8901030865278');
    expect(cleanBarcode('Ghee-1L a')).toBe('Ghee-1L a');
  });

  test('is the same barcode in small letters, with spaces, or as the 13 digits of a 12-digit one', () => {
    expect(barcodeKey('abc 12')).toBe(barcodeKey('ABC12'));
    // A UPC of 12 digits is read by some scanners with a 0 in front.
    expect(barcodeKey('0012345678905')).toBe(barcodeKey('012345678905'));
    expect(barcodeKey('0123')).not.toBe(barcodeKey('123'));
  });

  test('typed text is taken for one only when it can’t be a name', () => {
    expect(looksLikeBarcode('8901030865278')).toBe(true);
    expect(looksLikeBarcode('MRF1002345')).toBe(true);
    for (const t of ['amul', '500', 'amulghee500', 'amul ghee 1000000', ''])
      expect(looksLikeBarcode(t)).toBe(false);
  });
});

describe('the item a scan means', () => {
  const item = (code: string, barcode: string, isActive = true) => ({ code, barcode, isActive });
  const items = [
    item('1001', ''),
    item('1002', '8901030865278'),
    item('OLD', '7770001', false),
    item('NEW', '7770001'),
    item('8888888', ''),
    item('X', '8888888'),
  ];

  test('has that barcode', () => {
    expect(itemOfScan(items, '8901030865278\r')?.code).toBe('1002');
  });
  test('is the active one when two have it', () => {
    expect(itemOfScan(items, '7770001')?.code).toBe('NEW');
  });
  test('may be known by its Item Code, on the shop’s own labels; a barcode comes first', () => {
    expect(itemOfScan(items, '1001')?.code).toBe('1001');
    expect(itemOfScan(items, '8888888')?.code).toBe('X');
  });
  test('is none for an unknown or empty one', () => {
    expect(itemOfScan(items, '999')).toBeUndefined();
    expect(itemOfScan(items, ' ')).toBeUndefined();
  });
});

describe('telling a scanner from a person typing', () => {
  /** Feeds the keys, `gap` ms apart, and returns the last step. */
  const type = (keys: string[], gap: number, read = scanReader()) => {
    let at = 1000;
    let step = { start: false, code: null as string | null };
    for (const k of keys) step = read(k, (at += gap));
    return step;
  };
  const code = [...'8901030865278'];

  test('a fast run of keys ending in Enter or Tab is a scan', () => {
    expect(type([...code, 'Enter'], 8).code).toBe('8901030865278');
    expect(type([...code, 'Tab'], 8).code).toBe('8901030865278');
  });
  test('Shift for a capital letter doesn’t break it', () => {
    expect(type(['Shift', 'M', 'Shift', 'R', '1', '0', '0', '2', 'Enter'], 5).code).toBe('MR1002');
  });
  test('typing at a person’s speed is not', () => {
    expect(type([...code, 'Enter'], 90).code).toBeNull();
  });
  test('one key held up on a busy computer doesn’t lose the scan, or its first letter', () => {
    for (const late of [1, 6, 13]) {
      const read = scanReader();
      let at = 1000;
      const steps = [...code, 'Enter'].map((k, i) => read(k, (at += i === late ? 180 : 6)));
      expect(steps.at(-1)!.code).toBe('8901030865278');
      expect(steps.map((s) => s.start).lastIndexOf(true)).toBe(0);
    }
  });
  test('but a scan right after something typed is only the scan', () => {
    const read = scanReader();
    type([...'gh'], 90, read);
    let at = 1500;
    for (const k of code) read(k, (at += 6));
    expect(read('Enter', at + 6).code).toBe('8901030865278');
  });
  test('nor is a short figure, or a fast run without Enter', () => {
    expect(type([...'1500', 'Enter'], 8).code).toBeNull();
    expect(type(code, 8).code).toBeNull();
  });
  test('Enter much later, or another key in between, ends nothing', () => {
    const read = scanReader();
    type(code, 8, read);
    expect(read('Enter', 5000).code).toBeNull();
    expect(type([...code, 'Backspace', 'Enter'], 8).code).toBeNull();
  });
  test('says where a run starts, so the box it landed in can be put back', () => {
    const read = scanReader();
    expect(read('8', 100).start).toBe(true);
    expect(read('9', 108).start).toBe(false);
    expect(read('5', 900).start).toBe(true);
  });
  test('two scans one after another are two codes', () => {
    const read = scanReader();
    expect(type([...'111111', 'Enter'], 5, read).code).toBe('111111');
    let at = 2000;
    for (const k of '222222') read(k, (at += 5));
    expect(read('Enter', at + 5).code).toBe('222222');
  });
});

describe('the camera reads the same barcode many times a second', () => {
  /** What the camera saw every 100 ms from `from`; the codes that count, in order. */
  const see = (frames: (string | null)[], read = cameraReader(), from = 0) =>
    frames.map((f, i) => read(f, from + i * 100)).filter((c) => c !== null);
  const many = (v: string | null, n: number) => Array.from({ length: n }, () => v);

  test('held in front of it, a barcode counts once', () => {
    expect(see(many('8901', 60))).toEqual(['8901']);
  });
  test('one reading alone isn’t trusted: it takes two the same', () => {
    expect(see(['8907', null, null, '8901', '8901'])).toEqual(['8901']);
    expect(see(['8907', '8901', '8907'])).toEqual([]);
  });
  test('a hand that shakes doesn’t add another; taking it away and showing it again does', () => {
    expect(see([...many('8901', 5), ...many(null, 8), ...many('8901', 5)])).toEqual(['8901']);
    expect(see([...many('8901', 5), ...many(null, 14), ...many('8901', 5)])).toEqual([
      '8901',
      '8901',
    ]);
  });
  test('the next product counts at once, but two in view don’t keep adding each other', () => {
    expect(see([...many('8901', 5), ...many('7702', 3), ...many('8901', 3)])).toEqual([
      '8901',
      '7702',
    ]);
  });
});

describe('finding an item in a list', () => {
  const items = [
    { code: 'GHE1', name: 'SAMPLE DESI GHEE 1 LTR', barcode: '8901030100017' },
    { code: 'GHE100', name: 'SAMPLE DESI GHEE 100 ML', barcode: '' },
    { code: 'PNR', name: 'Paneer 200 g', barcode: '8901030100200' },
  ];
  const found = (q: string) => findItems(items, q).map((i) => i.code);

  test('nothing typed shows them all', () => {
    expect(found('  ')).toEqual(['GHE1', 'GHE100', 'PNR']);
  });
  test('by a part of the code or the name, in any case', () => {
    expect(found('ghe100')).toEqual(['GHE100']);
    expect(found('paneer')).toEqual(['PNR']);
    expect(found('pnx')).toEqual([]);
  });
  test('by words in any order, each of them there', () => {
    expect(found('100 ghee')).toEqual(['GHE100']);
  });
  test('by its whole barcode, so digits of a size don’t find barcodes', () => {
    expect(found('8901030100200')).toEqual(['PNR']);
    expect(found('200')).toEqual(['PNR']);
    expect(found('100')).toEqual(['GHE100']);
  });
});
