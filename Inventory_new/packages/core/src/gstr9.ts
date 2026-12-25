// GSTR-9, the annual return (docs/design/GST-REPORTS.md §GSTR-9), at the owner's request
// (2026-12-25). The rows are the form's own, as amended by Notification 13/2025-Central Tax
// (17-09-2025: 6A1, 6A2, 7A1, 7A2, 8H1, 8B from 6B alone, Table 9's new columns), which
// Notification 05/2026-Central Tax (26-10-2026) carries on from FY 2025-26.
//
// Sales, sales returns and purchases fill their rows. What the bills can't say (credit as per
// GSTR-2B, imports, tax paid in cash, last year's credit…) is typed once and kept for the year.
// Every total and difference is worked out here, on the screen and in the tests alike.

import { negateLines, sumTax, type GstLine, type TaxSums } from './gst.ts';
import { round2 } from './round.ts';

/** Every column any table uses; each table shows its own. */
export type G9Col =
  | 'taxable'
  | 'cgst'
  | 'sgst'
  | 'igst'
  | 'cess'
  // Table 9
  | 'payable'
  | 'cash'
  | 'itcC'
  | 'itcS'
  | 'itcI'
  | 'itcCess'
  | 'paid'
  | 'diff'
  // Table 15
  | 'interest'
  | 'penalty'
  | 'fee';

export type G9Row = {
  /** The form's serial number ("4A", "6B1" for the Inputs line of 6B). */
  id: string;
  label: string;
  /**
   * auto  – filled from the bills;
   * type  – a box to type in;
   * edit  – filled, and can be typed over (as filed on the portal);
   * total – worked out from the other rows;
   * head  – a line that only names the ones under it.
   */
  kind: 'auto' | 'type' | 'edit' | 'total' | 'head';
  /** Columns this row leaves empty. */
  not?: G9Col[];
  /** A line under a `head`. */
  sub?: boolean;
  /** A difference the form expects to be nil. */
  nil?: boolean;
};

export type G9Table = {
  key: string;
  /** The form's table numbers. */
  no: string;
  /** The short name on its button. */
  tab: string;
  title: string;
  cols: G9Col[];
  rows: G9Row[];
  /** May be left blank for now, by the form's own instructions. */
  optional?: boolean;
};

export const G9_COL_LABEL: Record<G9Col, string> = {
  taxable: 'Taxable Value',
  cgst: 'CGST',
  sgst: 'SGST',
  igst: 'IGST',
  cess: 'Cess',
  payable: 'Tax Payable',
  cash: 'Paid in Cash',
  itcC: 'By CGST Credit',
  itcS: 'By SGST Credit',
  itcI: 'By IGST Credit',
  itcCess: 'By Cess Credit',
  paid: 'Total Paid',
  diff: 'Difference',
  interest: 'Interest',
  penalty: 'Penalty',
  fee: 'Late Fee / Others',
};

const TAX: G9Col[] = ['cgst', 'sgst', 'igst', 'cess'];
const FULL: G9Col[] = ['taxable', ...TAX];
const NOT_CS: G9Col[] = ['cgst', 'sgst']; // exports, SEZ and imports carry IGST only

const r = (id: string, label: string, kind: G9Row['kind'], more: Partial<G9Row> = {}): G9Row => ({
  id,
  label,
  kind,
  ...more,
});
/** Inputs, Capital Goods, Input Services under one serial number. */
const split = (id: string, label: string, first: G9Row['kind'] = 'type', more = {}): G9Row[] => [
  r(id, label, 'head'),
  r(`${id}1`, 'Inputs (goods for sale)', first, { sub: true, ...more }),
  r(`${id}2`, 'Capital Goods', 'type', { sub: true, ...more }),
];
const services = (id: string): G9Row => r(`${id}3`, 'Input Services', 'type', { sub: true });

export const GSTR9_TABLES: G9Table[] = [
  {
    key: '4',
    no: '4',
    tab: 'Taxable Sales',
    title: 'Sales, advances and reverse-charge purchases on which tax is payable',
    cols: FULL,
    rows: [
      r('4A', 'Sales to unregistered buyers (B2C), less their returns', 'auto'),
      r('4B', 'Sales to registered buyers (B2B)', 'auto'),
      r('4C', 'Exports on payment of tax (not SEZ)', 'type', { not: NOT_CS }),
      r('4D', 'Supplies to SEZ on payment of tax', 'type', { not: NOT_CS }),
      r('4E', 'Deemed exports', 'type'),
      r('4F', 'Advances taxed, invoice not yet issued', 'type'),
      r('4G', 'Purchases on which you pay tax under reverse charge', 'type'),
      r('4G1', 'Supplies on which an e-commerce operator pays tax, sec. 9(5)', 'type'),
      r('4H', 'Sub-total (A to G1)', 'total'),
      r('4I', 'Credit notes against B to E (−)', 'auto'),
      r('4J', 'Debit notes against B to E (+)', 'type'),
      r('4K', 'Added through amendments (+)', 'type'),
      r('4L', 'Reduced through amendments (−)', 'type'),
      r('4M', 'Sub-total (I to L)', 'total'),
      r('4N', 'Total on which tax is payable (H + M)', 'total'),
    ],
  },
  {
    key: '5',
    no: '5',
    tab: 'Untaxed Sales',
    title: 'Sales on which tax is not payable',
    cols: FULL,
    rows: [
      r('5A', 'Exports without payment of tax', 'type', { not: TAX }),
      r('5B', 'Supplies to SEZ without payment of tax', 'type', { not: TAX }),
      r('5C', 'Sales on which the buyer pays tax under reverse charge', 'type', { not: TAX }),
      r('5C1', 'Sales on which an e-commerce operator pays tax, sec. 9(5)', 'type', { not: TAX }),
      r('5D', 'Exempted', 'auto', { not: TAX }),
      r('5E', 'Nil rated', 'auto', { not: TAX }),
      r('5F', 'Non-GST (and no-supply)', 'auto', { not: TAX }),
      r('5G', 'Sub-total (A to F)', 'total', { not: TAX }),
      r('5H', 'Credit notes against A to F (−)', 'auto', { not: TAX }),
      r('5I', 'Debit notes against A to F (+)', 'type', { not: TAX }),
      r('5J', 'Added through amendments (+)', 'type', { not: TAX }),
      r('5K', 'Reduced through amendments (−)', 'type', { not: TAX }),
      r('5L', 'Sub-total (H to K)', 'total', { not: TAX }),
      r('5M', 'Turnover on which tax is not payable (G + L)', 'total', { not: TAX }),
      r('5N', 'Total turnover (4N + 5M − 4G − 4G1)', 'total'),
    ],
  },
  {
    key: '6',
    no: '6',
    tab: 'Credit Taken',
    title: 'Input tax credit (ITC) taken during the year',
    cols: TAX,
    rows: [
      r('6A', 'Total ITC taken through GSTR-3B', 'edit'),
      r('6A1', "Last year's ITC taken this year (included in A)", 'type'),
      r('6A2', 'Net ITC of this year (A − A1)', 'total'),
      ...split('6B', 'Purchases (not imports or reverse charge)', 'auto'),
      services('6B'),
      ...split('6C', 'Reverse charge, from unregistered suppliers'),
      services('6C'),
      ...split('6D', 'Reverse charge, from registered suppliers'),
      services('6D'),
      ...split('6E', 'Import of goods, including from SEZ', 'type', { not: NOT_CS }),
      r('6F', 'Import of services (not from SEZ)', 'type', { not: NOT_CS }),
      r('6G', 'ITC received from an input service distributor', 'type'),
      r('6H', 'ITC taken again after reversal, rule 37 or 37A', 'type'),
      r('6I', 'Sub-total (B to H)', 'total'),
      r('6J', 'Difference (I − A2)', 'total', { nil: true }),
      r('6K', 'Transition credit, TRAN-I', 'type', { not: ['igst', 'cess'] }),
      r('6L', 'Transition credit, TRAN-II', 'type', { not: ['igst', 'cess'] }),
      r('6M', 'ITC through ITC-01, ITC-02 and ITC-02A', 'type'),
      r('6N', 'Sub-total (K to M)', 'total'),
      r('6O', 'Total ITC taken (I + N)', 'total'),
    ],
  },
  {
    key: '7',
    no: '7',
    tab: 'Credit Back',
    title: 'ITC reversed, and ITC not allowed',
    cols: TAX,
    rows: [
      r('7A', 'Rule 37: supplier not paid within 180 days', 'type'),
      r('7A1', 'Rule 37A: supplier did not file GSTR-3B', 'type'),
      r('7A2', 'Rule 38: banks and financial institutions', 'type'),
      r('7B', 'Rule 39: input service distributor', 'type'),
      r('7C', 'Rule 42: used partly for exempt sales or own use', 'type'),
      r('7D', 'Rule 43: capital goods used partly for exempt sales', 'type'),
      r('7E', 'Section 17(5): credit the law does not allow', 'type'),
      r('7F', 'TRAN-I credit reversed', 'type', { not: ['igst', 'cess'] }),
      r('7G', 'TRAN-II credit reversed', 'type', { not: ['igst', 'cess'] }),
      r('7H', 'Other reversals', 'type'),
      r('7I', 'Total ITC reversed (A to H)', 'total'),
      r('7J', 'Net ITC available (6O − 7I)', 'total'),
    ],
  },
  {
    key: '8',
    no: '8',
    tab: 'Credit Check',
    title: 'ITC as the government has it (GSTR-2B), against what you took',
    cols: TAX,
    rows: [
      r('8A', 'ITC as per GSTR-2B', 'type'),
      r('8B', 'ITC as per 6B above', 'total'),
      r('8C', "This year's ITC taken in the next year", 'type'),
      r('8D', 'Difference (A − B − C)', 'total'),
      r('8E', 'ITC available but not taken', 'type'),
      r('8F', 'ITC available but not allowed', 'type'),
      r('8G', 'IGST paid on import of goods, including from SEZ', 'type', { not: NOT_CS }),
      r('8H', 'IGST credit on imports taken this year (6E above)', 'total', { not: NOT_CS }),
      r('8H1', 'IGST credit on imports taken in the next year', 'type', { not: NOT_CS }),
      r('8I', 'Difference (G − H − H1)', 'total', { not: NOT_CS }),
      r('8J', 'Import ITC available but not taken (same as I)', 'total', { not: NOT_CS }),
      r('8K', 'ITC that lapses this year (E + F + J)', 'total'),
    ],
  },
  {
    key: '9',
    no: '9',
    tab: 'Tax Paid',
    title: 'Tax payable and paid, as in the returns filed during the year',
    cols: ['payable', 'cash', 'itcC', 'itcS', 'itcI', 'itcCess', 'paid', 'diff'],
    rows: [
      r('9I', 'Integrated Tax (IGST)', 'edit', { not: ['itcCess'] }),
      r('9C', 'Central Tax (CGST)', 'edit', { not: ['itcS', 'itcCess'] }),
      r('9S', 'State / UT Tax (SGST)', 'edit', { not: ['itcC', 'itcCess'] }),
      r('9X', 'Cess', 'edit', { not: ['itcC', 'itcS', 'itcI'] }),
      ...(
        [
          ['9N', 'Interest'],
          ['9F', 'Late Fee'],
          ['9P', 'Penalty'],
          ['9O', 'Other'],
        ] as const
      ).map(([id, label]) => r(id, label, 'type', { not: ['itcC', 'itcS', 'itcI', 'itcCess'] })),
    ],
  },
  {
    key: '10',
    no: '10–13',
    tab: 'Next Year',
    title: "This year's sales and credit, corrected in the next year's returns",
    cols: FULL,
    rows: [
      r('10', 'Sales or tax added by invoices, debit notes or amendments (+)', 'type'),
      r('11', 'Sales or tax reduced by credit notes or amendments (−)', 'type'),
      r('12', "This year's ITC reversed in the next year", 'type', { not: ['taxable'] }),
      r('13', "This year's ITC taken in the next year", 'edit', { not: ['taxable'] }),
    ],
  },
  {
    key: '14',
    no: '14',
    tab: 'Extra Tax',
    title: 'Extra tax paid because of 10 and 11',
    cols: ['payable', 'paid', 'diff'],
    rows: [
      r('14I', 'Integrated Tax (IGST)', 'edit'),
      r('14C', 'Central Tax (CGST)', 'edit'),
      r('14S', 'State / UT Tax (SGST)', 'edit'),
      r('14X', 'Cess', 'edit'),
      r('14N', 'Interest', 'type'),
    ],
  },
  {
    key: '15',
    no: '15–16',
    tab: 'Others',
    title: 'Demands and refunds; supplies from composition dealers, job work and approval goods',
    cols: ['taxable', ...TAX, 'interest', 'penalty', 'fee'],
    optional: true,
    rows: [
      ...(
        [
          ['15A', 'Refund claimed'],
          ['15B', 'Refund sanctioned'],
          ['15C', 'Refund rejected'],
          ['15D', 'Refund pending'],
        ] as const
      ).map(([id, label]) =>
        r(id, label, 'type', { not: ['taxable', 'interest', 'penalty', 'fee'] }),
      ),
      ...(
        [
          ['15E', 'Tax demanded'],
          ['15F', 'Tax paid against E'],
          ['15G', 'Demand pending out of E'],
        ] as const
      ).map(([id, label]) => r(id, label, 'type', { not: ['taxable'] })),
      r('16A', 'Purchases from composition dealers', 'type', {
        not: [...TAX, 'interest', 'penalty', 'fee'],
      }),
      r('16B', 'Deemed supply under section 143 (job work)', 'type', {
        not: ['interest', 'penalty', 'fee'],
      }),
      r('16C', 'Goods sent on approval but not returned', 'type', {
        not: ['interest', 'penalty', 'fee'],
      }),
    ],
  },
];

export type G9Cells = Partial<Record<G9Col, number>>;
export type G9Values = Record<string, G9Cells>;
/** What was typed, by "row.column" ("8A.cgst"). A box left blank isn't here. */
export type G9Typed = Record<string, number>;

export const g9Key = (row: string, col: G9Col) => `${row}.${col}`;

/** Can this cell be typed in? Table 9's and 14's paid and difference are always worked out. */
export function g9CanType(table: G9Table, row: G9Row, col: G9Col): boolean {
  if (row.not?.includes(col) || !table.cols.includes(col)) return false;
  if (row.kind !== 'type' && row.kind !== 'edit') return false;
  if (table.key === '9') return col !== 'paid' && col !== 'diff';
  if (table.key === '14') return col !== 'diff';
  return true;
}

/** Every box there is. */
const BOXES = new Set(
  GSTR9_TABLES.flatMap((t) =>
    t.rows.flatMap((row) =>
      t.cols.filter((c) => g9CanType(t, row, c)).map((c) => g9Key(row.id, c)),
    ),
  ),
);
export const G9_MAX = 999_999_999_999.99;

/** Keeps only the form's own boxes with a real amount in them, to the paisa. */
export function cleanGstr9(raw: unknown): G9Typed {
  const out: G9Typed = {};
  if (raw && typeof raw === 'object')
    for (const [k, v] of Object.entries(raw as Record<string, unknown>))
      if (BOXES.has(k) && typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= G9_MAX)
        out[k] = round2(v);
  return out;
}

/** A bill line with its item's tax type ("Exempt", "Nil Rated", "Non GST"). */
export type G9Line = GstLine & { regType?: string | null };
export type G9Bill = { gstin: string; lines: G9Line[] };
type Heads3 = Omit<TaxSums, 'taxable'>;

const cells = (t: TaxSums): G9Cells => ({ ...t, cess: 0 });
const kindOf = (l: G9Line) =>
  l.regType === 'Exempt' ? '5D' : l.regType === 'Non GST' ? '5F' : '5E';

/**
 * The rows the year's bills fill, on GSTR-1's and GSTR-3B's own rules: a sale to a buyer with a
 * GSTIN is B2B, any other B2C with its returns taken off; a line at 0% goes to Exempted, Nil rated
 * or Non-GST by its item; the credit is what GSTR-3B takes (suppliers with a valid GSTIN, less
 * purchase returns).
 */
export function gstr9Auto(sold: G9Bill[], returned: G9Bill[], itc: Heads3): G9Values {
  const taxed = (b: G9Bill[], reg: boolean) =>
    b.filter((x) => !!x.gstin.trim() === reg).flatMap((x) => x.lines.filter((l) => l.rate > 0));
  const free = (b: G9Bill[]) => b.flatMap((x) => x.lines.filter((l) => l.rate <= 0));
  const value = (l: G9Line[]): G9Cells => ({ taxable: sumTax(l).taxable });
  const credit: G9Cells = { cgst: itc.cgst, sgst: itc.sgst, igst: itc.igst, cess: 0 };
  return {
    '4A': cells(sumTax([...taxed(sold, false), ...negateLines(taxed(returned, false))])),
    '4B': cells(sumTax(taxed(sold, true))),
    '4I': cells(sumTax(taxed(returned, true))),
    '5D': value(free(sold).filter((l) => kindOf(l) === '5D')),
    '5E': value(free(sold).filter((l) => kindOf(l) === '5E')),
    '5F': value(free(sold).filter((l) => kindOf(l) === '5F')),
    '5H': value(free(returned)),
    '6A': credit,
    '6B1': credit,
  };
}

/** The whole form: the bills' rows, the typed ones, and every total and difference. */
export function gstr9(auto: G9Values, typed: G9Typed): G9Values {
  const v: G9Values = {};
  const at = (id: string, c: G9Col) => v[id]?.[c] ?? 0;
  /** Works a row out column by column: +ids and −ids. */
  const row = (id: string, cols: G9Col[], plus: string[], minus: string[] = []) => {
    v[id] = Object.fromEntries(
      cols.map((c) => [
        c,
        round2(plus.reduce((a, x) => a + at(x, c), 0) - minus.reduce((a, x) => a + at(x, c), 0)),
      ]),
    );
  };
  for (const t of GSTR9_TABLES)
    for (const x of t.rows) {
      if (x.kind === 'total' || x.kind === 'head') continue;
      v[x.id] = Object.fromEntries(
        t.cols
          .filter((c) => !x.not?.includes(c))
          .map((c) => [c, typed[g9Key(x.id, c)] ?? auto[x.id]?.[c] ?? 0]),
      );
    }

  // Part II
  row('4H', FULL, ['4A', '4B', '4C', '4D', '4E', '4F', '4G', '4G1']);
  row('4M', FULL, ['4J', '4K'], ['4I', '4L']);
  row('4N', FULL, ['4H', '4M']);
  row('5G', ['taxable'], ['5A', '5B', '5C', '5C1', '5D', '5E', '5F']);
  row('5L', ['taxable'], ['5I', '5J'], ['5H', '5K']);
  row('5M', ['taxable'], ['5G', '5L']);
  row('5N', FULL, ['4N', '5M'], ['4G', '4G1']);

  // Part III
  const inputs = ['6B1', '6B2', '6B3'];
  const imports = ['6E1', '6E2'];
  row('6A2', TAX, ['6A'], ['6A1']);
  row(
    '6I',
    TAX,
    [...inputs, '6C1', '6C2', '6C3', '6D1', '6D2', '6D3', ...imports, '6F', '6G', '6H'],
  ); // prettier-ignore
  row('6J', TAX, ['6I'], ['6A2']);
  row('6N', TAX, ['6K', '6L', '6M']);
  row('6O', TAX, ['6I', '6N']);
  row('7I', TAX, ['7A', '7A1', '7A2', '7B', '7C', '7D', '7E', '7F', '7G', '7H']);
  row('7J', TAX, ['6O'], ['7I']);
  row('8B', TAX, inputs);
  row('8D', TAX, ['8A'], ['8B', '8C']);
  row('8H', ['igst', 'cess'], imports);
  row('8I', ['igst', 'cess'], ['8G'], ['8H', '8H1']);
  row('8J', ['igst', 'cess'], ['8I']);
  row('8K', TAX, ['8E', '8F', '8J']);

  // The rows that fill from others until typed over.
  const fill = (id: string, c: G9Col, n: number) => {
    v[id]![c] = typed[g9Key(id, c)] ?? round2(n);
  };
  const HEADS = [
    ['I', 'igst'],
    ['C', 'cgst'],
    ['S', 'sgst'],
    ['X', 'cess'],
  ] as const;
  for (const [h, c] of HEADS) {
    fill(`9${h}`, 'payable', at('4N', c));
    fill(`14${h}`, 'payable', at('10', c) - at('11', c));
    fill('13', c, at('8C', c));
  }
  for (const x of GSTR9_TABLES.find((t) => t.key === '9')!.rows) {
    const c = v[x.id]!;
    c.paid = round2(
      (c.cash ?? 0) + (c.itcC ?? 0) + (c.itcS ?? 0) + (c.itcI ?? 0) + (c.itcCess ?? 0),
    );
    c.diff = round2((c.payable ?? 0) - c.paid);
  }
  for (const x of GSTR9_TABLES.find((t) => t.key === '14')!.rows) {
    const c = v[x.id]!;
    c.diff = round2((c.payable ?? 0) - (c.paid ?? 0));
  }
  return v;
}

/** Up to this turnover the annual return need not be filed (Notification 15/2025-Central Tax). */
export const G9_EXEMPT_TURNOVER = 2_00_00_000;

export const gstr9Messages = {
  saved: 'GSTR-9 figures saved for this year',
  badNumber: 'Type an amount, such as 1250.50',
  tooBig: 'That amount is too big.',
} as const;
