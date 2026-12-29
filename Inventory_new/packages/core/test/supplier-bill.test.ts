// Reading a supplier's bill (owner, 2026-12-26). Every bill here is made up; the layouts are the
// ones suppliers' software really prints: words at places on a page, with no table in the file.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  billDate,
  billNameKey,
  cleanBillFormat,
  figureOnBill,
  gridPages,
  likelyItem,
  readSupplierBill,
  type BillWord,
} from '../src/index.ts';

/** A line of the page: [x, width, text]… at a height. */
const at = (y: number, ...ws: [number, number, string][]): BillWord[] =>
  ws.map(([x, w, s]) => ({ x, w, y, h: 8, s }));

// ── One page: tax in two columns under one heading, some amounts printed a little lower ──
const row1 = (y: number, n: number, name: string, qty: string, hsn: string, mrp: string, rate: string, amount: string, net: string, drop = 0) => [
  ...at(y, [27, 9, `${n}.`], [55, 110, name], [324, 20, qty], [407, 40, hsn], [474, 26, mrp], [512, 18, 'PCS'], [558, 26, rate], [604, 20, '0.00'], [642, 20, '2.50'], [673, 20, '2.50']),
  ...at(y + drop, [710, 42, amount], [766, 42, net]),
]; // prettier-ignore
const PRINTED: BillWord[] = [
  ...at(42, [25, 113, 'NORTH FOODS'], [580, 52, 'Party Name :']),
  ...at(52, [578, 123, 'SAMPLE TRADERS']),
  ...at(100, [372, 90, 'GST INVOICE']),
  ...at(126, [259, 45, 'Invoice No'], [340, 37, 'A000512'], [505, 24, 'Cases'], [553, 4, '0']),
  ...at(133, [578, 115, 'GSTIN : 09AAACB2894G1ZG']),
  ...at(140, [258, 47, 'Invoice Date'], [340, 40, '18/12/2026'], [415, 30, 'L.R. No.']),
  ...at(145, [25, 132, 'GSTIN : 09ABCDE1234F1ZY']),
  ...at(149, [258, 35, 'Due Date'], [340, 40, '25/12/2026']),
  ...at(161, [32, 12, 'Sn.'], [58, 31, 'Product'], [232, 20, 'EXP.'], [265, 32, 'BATCH'], [325, 20, 'QTY'], [363, 24, 'FREE'], [411, 19, 'HSN'], [467, 20, 'MRP'], [518, 13, 'Per'], [559, 18, 'Rate'], [604, 12, 'Dis'], [640, 23, 'SGST'], [715, 31, 'Amount'], [775, 34, 'Net Amount']),
  ...row1(172, 1, 'LEMON CAKE 130G', '12.0', '19059090', '90.00', '70.50', '846.00', '888.30'),
  ...row1(182, 2, 'PLUM CAKE 140GM', '36.0', '19059090', '65.00', '48.25', '1737.00', '1823.85', 3),
  ...row1(192, 3, 'NUT SPREAD 200G', '18.0', '18069010', '155.00', '118.40', '2131.20', '2237.76'),
  ...at(245, [37, 30, 'CLASS'], [132, 30, 'TOTAL'], [182, 38, 'SCHEME'], [323, 24, 'SGST'], [389, 25, 'CGST'], [677, 30, 'TOTAL'], [767, 48, '4714.20']),
  ...at(259, [32, 52, 'GST 5.00%'], [119, 33, '4714.20'], [197, 16, '0.00'], [265, 16, '0.00'], [315, 24, '117.86'], [383, 24, '117.86'], [461, 29, '235.71'], [583, 10, '3'], [677, 39, 'DIS AMT.'], [795, 20, '0.00']),
  ...at(329, [707, 71, 'Grand Total']),
  ...at(351, [725, 58, '4950.00']),
]; // prettier-ignore

describe('a printed bill', () => {
  const r = readSupplierBill([PRINTED]);
  test('every item with its figures, and none of the totals under them', () => {
    expect(r.lines.map((l) => [l.name, l.hsn, l.qty, l.unit, l.mrp, l.rate, l.gst, l.amount])).toEqual([
      ['LEMON CAKE 130G', '19059090', 12, 'PCS', 90, 70.5, 5, 846],
      ['PLUM CAKE 140GM', '19059090', 36, 'PCS', 65, 48.25, 5, 1737],
      ['NUT SPREAD 200G', '18069010', 18, 'PCS', 155, 118.4, 5, 2131.2],
    ]); // prettier-ignore
    expect(r.lines.every((l) => l.discPct === 0 && l.discAmt === 0)).toBe(true);
    expect([r.leftOut, r.others]).toEqual([[], []]);
  });
  test("the bill's own number and date, not the due date, and both GSTINs", () => {
    expect(r).toMatchObject({ billNo: 'A000512', billDate: '2026-12-18' });
    expect(r.gstins).toEqual(['09AAACB2894G1ZG', '09ABCDE1234F1ZY']);
  });
  test('the columns by their headings, for the owner to look over', () => {
    expect(r.columns.map((c) => [c.heading, c.field])).toEqual([
      ['Sn.', ''], ['Product', 'name'], ['QTY', 'qty'], ['HSN', 'hsn'], ['MRP', 'mrp'],
      ['Per', 'unit'], ['Rate', 'rate'], ['Dis', 'discPct'], ['SGST', 'halfGst'], ['', ''],
      ['Amount', 'amount'], ['Net Amount', 'total'],
    ]); // prettier-ignore
    expect(r.columns[1]!.samples[0]).toBe('LEMON CAKE 130G');
  });
  test('its total can be found again among its figures', () => {
    expect(figureOnBill(r, 4949.91)).toBe(true); // 4950.00 after rounding off
    expect(figureOnBill(r, 4714.2)).toBe(true);
    expect(figureOnBill(r, 5210)).toBe(false);
  });
  test('also when the figure and its words are one piece of text', () => {
    const joined = PRINTED.filter((w) => w.y < 300 && !w.s.startsWith('4714'));
    joined.push(...at(329, [640, 143, 'Grand Total Rs.4,950.00/-']));
    const b = readSupplierBill([joined]);
    expect(b.lines).toHaveLength(3);
    expect(figureOnBill(b, 4949.91)).toBe(true);
    expect(figureOnBill(b, 4714.2)).toBe(false);
  });
});

// ── Tally's print: two-line headings and names, GST only at the foot, more pages ──
const tallyItem = (y: number, n: number, name: string, more: string, qty: string, incl: string, rate: string, amount: string) => [
  ...at(y, [34, 5, String(n)], [42, 124, name], [189, 37, '04059020'], [251, 27, qty], [300, 27, qty], [339, 33, incl], [386, 33, rate], [424, 16, 'CTN'], [464, 41, amount]),
  ...at(y + 11, [42, 85, more]),
  ...at(y + 22, [236, 40, '(10.800 kgs)'], [283, 40, '(10.800 kgs)']),
]; // prettier-ignore
const tallyHead = (y: number) => [
  ...at(y, [32, 6, 'Sl'], [71, 65, 'Description of Goods'], [186, 37, 'HSN/SAC'], [261, 31, 'Quantity'], [341, 18, 'Rate'], [388, 18, 'Rate'], [425, 12, 'per'], [461, 29, 'Amount']),
  ...at(y + 15, [32, 7, 'No.'], [241, 31, 'Shipped'], [293, 20, 'Billed'], [329, 38, '(Incl. of Tax)']),
]; // prettier-ignore
const tallyTop = [
  ...at(142, [32, 167, 'M/S SAMPLE DAIRY FOODS - (2026-27)'], [296, 40, 'Invoice No.'], [355, 37, 'e-Way Bill No.'], [403, 22, 'Dated']),
  ...at(151, [296, 39, 'SD/26-27/00041'], [355, 36, '401812220000'], [403, 44, '17-Dec-26']),
  ...at(195, [32, 137, 'GSTIN/UIN: 09ABCDE1234F1ZY']),
  ...at(202, [296, 37, 'Order No.'], [403, 22, 'Dated']),
]; // prettier-ignore
const TALLY: BillWord[][] = [
  [
    ...tallyTop,
    ...tallyHead(386),
    ...tallyItem(417, 1, 'SAMPLE DESI GHEE', '1 LTR (12PCS) TIN', '1 CTN', '6,820.00', '6,495.24', '6,495.24'),
    ...tallyItem(447, 2, 'SAMPLE DESI GHEE', '250ML (48PCS) TIN', '2 CTN', '6,650.00', '6,333.34', '12,666.68'),
    ...at(538, [34, 5, '3'], [42, 74, 'SHOP ITEM (GIFT)']),
    ...at(550, [52, 112, 'BANNER-4, CAP-10']),
    ...at(577, [464, 41, '19,161.92']),
    ...at(590, [80, 90, 'SGST OUTPUT 2.5%'], [479, 28, '479.05']),
    ...at(593, [401, 18, '2.50'], [424, 8, '%']),
    ...at(601, [83, 88, 'CGST OUTPUT 2.5%'], [479, 28, '479.05']),
  ],
  [
    ...tallyTop,
    ...tallyHead(286),
    ...at(320, [180, 60, 'Less : Round Off'], [470, 36, '(-)0.02']),
    ...at(330, [42, 18, 'Less :'], [74, 96, 'ADVANCE RECEIVED'], [461, 45, '(-)2,000.00']),
    ...at(340, [180, 30, 'Total'], [251, 27, '3 CTN'], [464, 41, '¹ 18,120.00']),
  ],
  [
    ...at(20, [200, 80, 'e-Way Bill']),
    ...at(60, [30, 40, 'HSN Code'], [90, 90, 'Product Name & Desc.'], [250, 40, 'Quantity'], [320, 60, 'Taxable Amt'], [420, 50, 'Tax Rate (C+S)']),
    ...at(80, [30, 40, '04059020'], [90, 90, 'SAMPLE DESI GHEE'], [250, 40, '1 CTN'], [320, 60, '6,495.24'], [420, 50, '2.5+2.5']),
    ...at(95, [30, 40, '04059020'], [90, 90, 'SAMPLE DESI GHEE'], [250, 40, '2 CTN'], [320, 60, '12,666.68'], [420, 50, '2.5+2.5']),
  ],
]; // prettier-ignore

describe("Tally's print", () => {
  const r = readSupplierBill(TALLY);
  test('a name over two lines, the rate without GST, and the GST from the foot', () => {
    expect(r.lines).toMatchObject([
      {
        name: 'SAMPLE DESI GHEE 1 LTR (12PCS) TIN', hsn: '04059020',
        qty: 1, unit: 'CTN', rate: 6495.24, gst: 5, amount: 6495.24,
      },
      { name: 'SAMPLE DESI GHEE 250ML (48PCS) TIN', qty: 2, rate: 6333.34, amount: 12666.68 },
    ]); // prettier-ignore
    expect(r.lines).toHaveLength(2);
  });
  test('a gift without quantity and price is left out, and said', () => {
    expect(r.leftOut).toEqual(['SHOP ITEM (GIFT) BANNER-4, CAP-10']);
  });
  test('the number and date printed under their headings', () => {
    expect(r).toMatchObject({ billNo: 'SD/26-27/00041', billDate: '2026-12-17' });
  });
  test('an advance taken off at the foot is said, and the grand total still agrees', () => {
    expect(r.others).toEqual([{ label: 'Less : ADVANCE RECEIVED', amount: -2000 }]);
    expect(figureOnBill(r, 20120.02)).toBe(true);
  });
  test('the second and third copy of the same page are not read again', () => {
    expect(readSupplierBill([TALLY[0]!, TALLY[0]!, TALLY[0]!]).lines).toHaveLength(2);
  });
  test('a long bill goes on over the page, with or without its headings', () => {
    const more = tallyItem(330, 3, 'SAMPLE BUTTER', '100G (50PCS)', '1 CTN', '3,150.00', '3,000.00', '3,000.00');
    const names = (page: BillWord[]) => readSupplierBill([TALLY[0]!, page]).lines.map((l) => l.name);
    expect(names([...tallyHead(286), ...more])).toHaveLength(3);
    expect(names(more).at(-1)).toBe('SAMPLE BUTTER 100G (50PCS)');
  }); // prettier-ignore
});

// ── A service: a SAC and an amount, and nothing under Quantity and Rate (owner, 2026-12-29) ──
const service = (name: string, sac = '998315', qty = ''): BillWord[] => [
  ...at(35, [348, 44, 'Invoice No.'], [462, 24, 'Dated']),
  ...at(48, [348, 36, 'SV/43'], [462, 46, '30-Jun-26']),
  ...at(201, [70, 8, 'Sl'], [156, 40, 'Particulars'], [282, 42, 'HSN/SAC'], [336, 35, 'Quantity'], [394, 19, 'Rate'], [444, 19, 'Rate'], [484, 13, 'per'], [521, 32, 'Amount']),
  ...at(212, [70, 11, 'No.'], [374, 58, '(Incl. of Tax)']),
  ...at(228, [70, 5, '1'], [111, 121, name], [280, 31, sac], [531, 39, '9,000.00']),
  ...(qty ? at(228, [340, 30, qty]) : []),
  ...at(238, [111, 142, 'Yearly Plan 01-04-2026 to 31-03']),
  ...at(248, [111, 56, '-2027 (50 GB)']),
  ...at(258, [246, 28, 'CGST'], [470, 6, '9'], [481, 9, '%'], [541, 29, '810.00']),
  ...at(269, [246, 28, 'SGST'], [470, 6, '9'], [481, 9, '%'], [541, 29, '810.00']),
  ...at(631, [254, 20, 'Total'], [505, 65, '₹ 10,620.00']),
  ...at(670, [153, 38, 'HSN/SAC'], [299, 34, 'Taxable'], [364, 26, 'CGST'], [450, 58, 'SGST/UTGST'], [532, 22, 'Total']),
  ...at(680, [304, 24, 'Value'], [344, 19, 'Rate'], [386, 32, 'Amount'], [443, 19, 'Rate'], [472, 32, 'Amount'], [518, 54, 'Tax Amount']),
  ...at(690, [70, 31, sac], [300, 37, '9,000.00'], [355, 13, '9%'], [397, 29, '810.00'], [454, 13, '9%'], [484, 29, '810.00'], [535, 37, '1,620.00']),
]; // prettier-ignore

describe('a bill of services', () => {
  const page = service('Online Backup (UP)');
  const r = readSupplierBill([page, page]);
  test('a service without a quantity is one, at its amount', () => {
    expect(r.lines).toMatchObject([{ hsn: '998315', qty: 1, rate: 9000, gst: 18, amount: 9000 }]);
    expect(r.leftOut).toEqual([]);
    expect(figureOnBill(r, 10620)).toBe(true);
  });
  test('the dates it is for are not in its name, so the next bill has the same name', () => {
    expect(r.lines[0]!.name).toBe('Online Backup (UP) Yearly Plan');
  });
  test('the empty Quantity column is kept, so its format is enough and does for the next bill', () => {
    const format = Object.fromEntries(r.columns.map((c) => [c.key, c.field]));
    expect(cleanBillFormat(format)).toMatchObject({ quantity: 'qty', amount: 'amount' });
    const next = readSupplierBill([service('Online Backup (UP)', '998315', '2 NOS')], format);
    expect(next.lines).toMatchObject([{ qty: 2, unit: 'NOS', rate: 4500, amount: 9000 }]);
  });
  test('also when the bill has no Quantity column at all', () => {
    const gone = ['Quantity', 'Rate', 'per', '(Incl. of Tax)'];
    const b = readSupplierBill([page.filter((w) => w.y > 600 || !gone.includes(w.s))]);
    expect(b.lines).toMatchObject([{ qty: 1, rate: 9000 }]);
    expect(cleanBillFormat(Object.fromEntries(b.columns.map((c) => [c.key, c.field])))).toBeTruthy();
  });
  test('a service named like a tax is still an item', () => {
    expect(readSupplierBill([service('GST Return Filing')]).lines).toHaveLength(1);
  });
  test('goods without a quantity are not taken for one', () => {
    expect(readSupplierBill([service('Pen Drive 32GB', '84717020')]).lines).toEqual([]);
  });
  test('a service beside goods on one bill', () => {
    const rows = [
      ['Item Name', 'HSN/SAC', 'Qty', 'Rate', 'Amount'],
      ['Pen Drive 32GB', '84717020', '2', '250', '500'],
      ['Installation Charges', '998713', '', '', '300'],
      ['Total', '', '2', '', '800'],
    ];
    expect(readSupplierBill(gridPages([rows])).lines).toMatchObject([
      { name: 'Pen Drive 32GB', qty: 2, rate: 250, amount: 500 },
      { name: 'Installation Charges', qty: 1, rate: 300, amount: 300 },
    ]);
  });
}); // prettier-ignore

// ── Excel or CSV ──
const SHEET = [
  ['South Traders', '', '', '', '', '', ''],
  ['Bill No:', 'ST-88', '', 'Bill Date', '05-01-2027', '', ''],
  ['Item Name', 'HSN Code', 'Qty', 'Unit', 'Rate', 'Disc %', 'GST %', 'Taxable Value'],
  ['Mango Pickle 400g', '2001', '10', 'Nos', '50', '10', '12', '450'],
  ['Wheat Flour 5kg', '1101', '4', 'Bag', '210.50', '0', '0', '842'],
  ['Total', '', '14', '', '', '', '', '1292'],
];

describe('a sheet', () => {
  test('discounts and a GST rate for each item', () => {
    const r = readSupplierBill(gridPages([SHEET]));
    expect(r).toMatchObject({ billNo: 'ST-88', billDate: '2027-01-05' });
    expect(r.lines).toMatchObject([
      { name: 'Mango Pickle 400g', qty: 10, unit: 'Nos', rate: 50, discPct: 10, gst: 12, amount: 450 },
      { name: 'Wheat Flour 5kg', qty: 4, unit: 'Bag', rate: 210.5, discPct: 0, gst: 0, amount: 842 },
    ]); // prettier-ignore
    expect(r.lines).toHaveLength(2);
  });
  test('a discount in rupees, or one the columns do not explain, still gives the amount', () => {
    const sheet = (head: string, disc: string, amount: string) =>
      readSupplierBill(
        gridPages([
          [
            ['Particulars', 'Qty', 'Rate', head, 'Amount'],
            ['Soap', '10', '20', disc, amount],
            ['Brush', '2', '15', '0', '30'],
          ],
        ]),
      ).lines[0];
    expect(sheet('Discount', '35', '165')).toMatchObject({ discPct: 0, discAmt: 35, amount: 165 });
    expect(sheet('Scheme', 'B', '180')).toMatchObject({ discPct: 0, discAmt: 20, amount: 180 });
  });
  test('rates that have GST in them come down to the rate before it', () => {
    const r = readSupplierBill(
      gridPages([
        [
          ['Product', 'Qty', 'Rate (Incl. GST)', 'GST%', 'Total'],
          ['Paneer 1kg', '2', '₹315', '5', '630'],
          ['Biscuit Box', '1', '118', '18', '118'],
        ],
      ]),
    );
    expect(r.lines).toMatchObject([
      { rate: 300, gst: 5, amount: 600 },
      { rate: 100, gst: 18, amount: 100 },
    ]);
  });
  test('the owner’s own choice of columns wins, and is kept by heading', () => {
    const sheet = [
      ['Product', 'Qty', 'P.Rate', 'S.Rate', 'Value'],
      ['Tea 250g', '10', '80', '80', '800'],
    ];
    const first = readSupplierBill(gridPages([sheet]));
    expect(first.columns.map((c) => c.field)).toEqual(['name', 'qty', 'rate', '', 'amount']);
    const keys = first.columns.map((c) => c.key);
    const r = readSupplierBill(gridPages([sheet]), { [keys[2]!]: '', [keys[3]!]: 'rate' });
    expect(r.columns.map((c) => c.field)).toEqual(['name', 'qty', '', 'rate', 'amount']);
  });
  test('something that is not a bill gives nothing', () => {
    const r = readSupplierBill(gridPages([[['Hello'], ['A letter', 'with words']]]));
    expect([r.lines, r.columns, r.billNo]).toEqual([[], [], '']);
    expect(readSupplierBill([[]]).lines).toEqual([]);
  });
});

test('dates in every way they are printed', () => {
  for (const s of ['05/01/2027', '5-1-27', '05.01.2027', '5-Jan-27', '05 January 2027', '2027-01-05'])
    expect(billDate(s), s).toBe('2027-01-05'); // prettier-ignore
  expect([billDate('31/02/2027'), billDate('A000512'), billDate('')]).toEqual([null, null, null]);
});

describe('names on the bill and items in the book', () => {
  const items = [
    { code: '1', name: 'Lemon Cake 130 g', isActive: true },
    { code: '2', name: 'Plum Cake 140 g', isActive: true },
    { code: '3', name: 'Milk Spread', isActive: false },
  ];
  test('the same name however it is spaced or written', () => {
    expect(billNameKey(' Lemon  cake-130G. ')).toBe(billNameKey('LEMON CAKE 130 g'));
    expect(billNameKey('LEMON CAKE 130G')).not.toBe(billNameKey('LEMON CAKE 250G'));
  });
  test('the likely item is offered, never one of another size', () => {
    expect(likelyItem('LEMON CAKE 130G', items)?.code).toBe('1');
    expect(likelyItem('FRESH PLUM CAKE 140GM', items)?.code).toBe('2');
    expect(likelyItem('LEMON CAKE 250G', items)).toBeUndefined();
    expect(likelyItem('MILK SPREAD', items)).toBeUndefined();
    expect(likelyItem('PASTA SAUCE', items)).toBeUndefined();
  });
});

// Thirteen ways shops' software prints a bill: columns so close that the PDF gives two of them as one
// piece of text, and names over two lines with the figures in the middle beside them.
describe('bills printed by a browser', () => {
  const file = readFileSync(new URL('./made-up-bills.txt', import.meta.url), 'utf8');
  const bills = file.split(/^## /m).slice(1).map((part) => {
    const [title, ...lines] = part.split(/\r?\n/).filter(Boolean);
    const [wanted, words] = [lines.filter((l) => l.startsWith('= ')), lines.filter((l) => !l.startsWith('= '))];
    return {
      title: title!,
      want: wanted.map((l) => {
        const [name, qty, rate, gst, amount] = l.slice(2).split(' | ');
        return { name, qty: Number(qty), rate: Number(rate), gst: gst ? Number(gst) : null, amount: Number(amount) };
      }),
      page: words.map((l): BillWord => {
        const [x, y, w, h, ...s] = l.split(' ');
        return { x: Number(x), y: Number(y), w: Number(w), h: Number(h), s: s.join(' ') };
      }),
    };
  }); // prettier-ignore

  test.each(bills)('$title', ({ page, want }) => {
    const got = readSupplierBill([page]);
    expect(got.lines.map(({ name, qty, rate, gst, amount }) => ({ name, qty, rate, gst, amount }))).toEqual(want); // prettier-ignore
    expect(got.leftOut).toEqual([]);
    expect(got.billNo).toBe('SF/26-27/201');
    expect(got.billDate).toBe('2026-12-21');
  });
});
