// Reads a supplier's bill (owner, 2026-12-26: "select invoice" on Purchase, with the format kept
// on the supplier's ledger). A PDF holds only words at places on a page, no table, so the table is
// found again from its headings, from what stands under what, and from the sums themselves:
// quantity × rate less discount is the amount. An Excel or CSV sheet comes in as the same thing,
// a word per cell. Nothing here knows about files or screens.

import { round2 } from './round.ts';

/** Words standing together on a page; y grows downwards. `cell`: a whole cell of a sheet. */
export type BillWord = { x: number; y: number; w: number; h: number; s: string; cell?: true };

/** What a column of the bill holds. '' is a column that isn't used. */
export type BillField =
  | 'name'
  | 'hsn'
  | 'qty'
  | 'free'
  | 'unit'
  | 'mrp'
  | 'rate'
  | 'rateIncl'
  | 'discPct'
  | 'discAmt'
  | 'gst'
  | 'halfGst'
  | 'amount'
  | 'total'
  | '';

export const BILL_FIELDS: [BillField, string][] = [
  ['name', 'Item Name'],
  ['hsn', 'HSN No.'],
  ['qty', 'Quantity'],
  ['free', 'Free Quantity'],
  ['unit', 'Unit'],
  ['mrp', 'MRP'],
  ['rate', 'Rate'],
  ['rateIncl', 'Rate with GST'],
  ['discPct', 'Discount %'],
  ['discAmt', 'Discount in Rs.'],
  ['gst', 'GST %'],
  ['halfGst', 'SGST or CGST %'],
  ['amount', 'Amount'],
  ['total', 'Amount with GST'],
  ['', 'Not used'],
];

/** A supplier's saved format: what each column holds, by the column's heading. */
export type BillFormat = Record<string, BillField>;

export type BillColumn = {
  /** The heading, made plain, with a number when it comes twice: what a format is kept by. */
  key: string;
  heading: string;
  field: BillField;
  /** The first few values under it. */
  samples: string[];
};

export type BillLine = {
  name: string;
  hsn: string;
  qty: number;
  free: number;
  unit: string;
  mrp: number;
  rate: number;
  discPct: number;
  discAmt: number;
  /** Null when the bill doesn't say it for this item. */
  gst: number | null;
  /** Before GST. */
  amount: number;
  /** The rate and amount still have GST in them, as its rate isn't on the bill. */
  withGst: boolean;
};

export type BillReading = {
  columns: BillColumn[];
  lines: BillLine[];
  /** Lines that can't go on the bill: gifts with no price, or an unreadable quantity. */
  leftOut: string[];
  /** What the foot adds or takes off besides GST and rounding: freight, an advance. */
  others: { label: string; amount: number }[];
  billNo: string;
  /** yyyy-MM-dd, or blank. */
  billDate: string;
  /** Every GSTIN on the bill, in the order they're printed. */
  gstins: string[];
  /** Every figure on the bill, to look a total up in. */
  figures: number[];
};

// ── Figures and dates as they're printed ────────────────────────────────────────

/** "1,250.00", "Rs. 50", "5 %" or "1 CTN" as a number; null for anything else. */
function figure(s: string): number | null {
  // The rupee sign comes out of some PDFs as another mark, or as a letter with an accent.
  const t = s.trim().replace(/^([^\w\s(.-]|rs\.?|inr)\s*/i, '');
  const m = /^(\(-\)|-)?\s*((?:\d[\d,]*)?\.?\d+)\s*(%|[a-z.]{0,8})$/i.exec(t);
  if (!m) return null;
  const n = Number(m[2]!.replace(/,/g, ''));
  return Number.isFinite(n) ? (m[1] ? -n : n) : null;
}
/** A service's code (SAC). They all start with 99, which no goods have. */
export const isSac = (code: string) => /^99\d{2,4}$/.test(code.trim());

const wordAfter = (s: string) => /\d\s*([a-z.]{2,8})$/i.exec(s.trim())?.[1] ?? '';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A date in any way a bill prints it, day first, as yyyy-MM-dd. */
export function billDate(s: string): string | null {
  const t = s.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
  const m = iso ?? /^(\d{1,2})[\s./-]+(\d{1,2}|[a-z]{3,9})[\s./,-]+(\d{4}|\d{2})\b/i.exec(t);
  if (!m) return null;
  const word = m[2]!.toLowerCase();
  const month = /^\d/.test(word) ? Number(word) : MONTHS.indexOf(word.slice(0, 3)) + 1;
  const day = Number(iso ? m[3] : m[1]);
  const y = Number(iso ? m[1] : m[3]);
  const year = y < 100 ? 2000 + y : y;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** Rows and cells (Excel, CSV) laid out as a page, so one reader does for all. */
export const gridPages = (sheets: string[][][]): BillWord[][] =>
  sheets.map((rows) =>
    rows.flatMap((cells, r) =>
      cells
        .map((s, c) => ({
          x: c * 100,
          y: r * 20,
          w: 90,
          h: 8,
          s: String(s ?? '').trim(),
          cell: true as const,
        }))
        .filter((w) => w.s),
    ),
  );

// ── Lines of the page ───────────────────────────────────────────────────────────

type Row = { y: number; h: number; words: BillWord[] };

const right = (w: { x: number; w: number }) => w.x + w.w;
const overlap = (a: { x: number; w: number }, b: { x: number; w: number }) =>
  Math.min(right(a), right(b)) - Math.max(a.x, b.x);

/** Words at one height, from left to right. */
function heights<W extends BillWord>(page: W[]): { y: number; h: number; words: W[] }[] {
  const rows: { y: number; h: number; words: W[] }[] = [];
  for (const w of page.filter((p) => p.s.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && w.y - row.y <= Math.max(3, w.h * 0.45)) row.words.push({ ...w });
    else rows.push({ y: w.y, h: w.h, words: [{ ...w }] });
  }
  for (const row of rows) row.words.sort((a, b) => a.x - b.x);
  return rows;
}

/** Words at one height make a row; words a space apart make one piece. */
function rowsOf(page: BillWord[], space = 0.35): Row[] {
  const rows: Row[] = heights(page);
  for (const row of rows) {
    row.words = row.words.reduce<BillWord[]>((out, w) => {
      const last = out.at(-1);
      // A serial number can stand as close to the name after it as one word to the next.
      const serial = out.length === 1 && /^\d{1,3}\W?$/.test(last!.s.trim());
      if (last && !serial && w.x - right(last) <= w.h * space) {
        last.s = `${last.s.trimEnd()} ${w.s.trimStart()}`;
        last.w = right(w) - last.x;
      } else out.push(w);
      return out;
    }, []);
  }
  return rows;
}

// ── Headings ────────────────────────────────────────────────────────────────────

/** What a heading says its column is. More than one column can say the same; the sums decide. */
function meaning(heading: string): BillField | 'sn' | '' {
  const h = heading.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!h) return '';
  if (/^(s\W*(no|n|r|l)|sl|sr|serial|#)\b/.test(h) && !/hsn/.test(h)) return 'sn';
  if (/m\W?r\W?p/.test(h)) return 'mrp';
  if (/hsn|\bsac\b/.test(h)) return 'hsn';
  if (/free|bonus/.test(h)) return 'free';
  if (/taxable/.test(h)) return 'amount';
  if (/\b(sgst|cgst|utgst|s\.gst|c\.gst)/.test(h)) return 'halfGst';
  if (/rate|price|cost/.test(h) && !/^(gst|tax|igst)/.test(h)) {
    if (/^s\W*rate|sale|retail/.test(h)) return '';
    return /incl/.test(h) ? 'rateIncl' : 'rate';
  }
  if (/gst|\btax\b/.test(h)) return 'gst';
  if (/\bdis|sch|\bc\.?d\b/.test(h)) return 'discPct';
  if (/qty|quantity|qnty|billed|^(pcs|nos)\b/.test(h)) return 'qty';
  if (/^(per|unit|units|uom|uqc)\b/.test(h)) return 'unit';
  if (/descri|particular|product|\bitem|goods|material/.test(h) && !/code/.test(h)) return 'name';
  if (/amount|\bamt|value|total|\bnet\b/.test(h)) return 'amount';
  return '';
}

type Heading = { x: number; w: number; text: string; parts: Token[] };
type Head = { headings: Heading[]; words: BillWord[]; next: number };

/** The row of headings on a page: the one that names the most of an item's columns. */
function headingsAt(rows: Row[]): Head | null {
  const plain = (r: Row | undefined) => !!r && !r.words.some((w) => /\d/.test(w.s));
  // Beside headings of one line, a heading of two has its lines half a line higher and lower.
  const beside = (i: number, by: number) => {
    const out: Row[] = [];
    for (
      let k = i + by;
      plain(rows[k]) && Math.abs(rows[k]!.y - rows[k - by]!.y) <= rows[i]!.h * 1.2;
      k += by
    ) {
      const half = Math.abs(rows[k]!.y - rows[i]!.y) <= rows[i]!.h * 0.9;
      const under = [rows[i]!, ...out].flatMap((r) => r.words);
      if (!half && !rows[k]!.words.every((w) => under.some((u) => overlap(u, w) > 0))) break;
      out.push(rows[k]!);
    }
    return out;
  };
  const says = (rs: Row[]) => {
    const f = new Set(rs.flatMap((r) => r.words).map((w) => meaning(w.s)));
    f.delete('');
    f.delete('sn');
    return f;
  };
  let best = -1;
  let most = 2;
  rows.forEach((r, i) => {
    const f = says([r, ...beside(i, -1), ...beside(i, 1)]);
    // Of the lines of one heading, the line that says the most itself.
    const more = f.size > most || (f.size === most && best >= 0 && i - best <= 2 && says([r]).size > says([rows[best]!]).size); // prettier-ignore
    if (f.has('name') && (f.has('qty') || f.has('amount') || f.has('total')) && more) {
      best = i;
      most = f.size;
    }
  });
  if (best < 0) return null;
  // Headings on two lines ("Rate" over "(Incl. of Tax)") stand under each other.
  const words = [...rows[best]!.words];
  const { h } = rows[best]!;
  let next = best + 1;
  for (const r of beside(best, -1)) words.push(...r.words);
  for (const r of beside(best, 1)) {
    words.push(...r.words);
    next++;
  }
  while (
    plain(rows[next]) &&
    rows[next]!.y - rows[next - 1]!.y <= h * 3 &&
    // Words of one piece of text are the first line of a long name.
    new Set(rows[next]!.words.map((w) => (w as Token).of ?? w)).size > 1
  )
    words.push(...rows[next++]!.words);
  const headings: Heading[] = [];
  for (const w of words) {
    const on = headings.find((h) => overlap(h, w) > Math.min(h.w, w.w) * 0.2);
    if (on) {
      on.text += ` ${w.s.trim()}`;
      on.parts.push(w);
      const x = Math.min(on.x, w.x);
      on.w = Math.max(right(on), right(w)) - x;
      on.x = x;
    } else headings.push({ x: w.x, w: w.w, text: w.s.trim(), parts: [w] });
  }
  return { headings: headings.sort((a, b) => a.x - b.x), words, next };
}

// ── Columns that stand close together ───────────────────────────────────────────
// A PDF gives text a letter apart as one piece, so two close columns come out as one word
// ("20079990 24"). Then each word is taken by itself, and what it is says where a column ends.

/** A word of a longer piece of text; `of` is the piece. */
type Token = BillWord & { of?: BillWord };

/** Rough widths of printed letters, in parts of their height. */
const letter = (c: string) =>
  /\d/.test(c) ? 0.556 : /[.,:;'|!ijlI/()[\]-]/.test(c) ? 0.3 : /[mwMW%@]/.test(c) ? 0.88 : /[A-Z&#]/.test(c) ? 0.69 : 0.52; // prettier-ignore

/** The words of a piece of text, about where each stands. */
function tokensOf(w: BillWord): Token[] {
  const parts = w.s.trim().split(/\s+/);
  if (parts.length < 2) return [{ ...w }];
  // A space at the end is part of the width.
  const end = /\s$/.test(w.s) ? w.h * 0.28 : 0;
  const wide = parts.map((s) => [...s].reduce((t, c) => t + letter(c), 0));
  const sum = wide.reduce((a, b) => a + b, 0);
  const gaps = parts.length - 1;
  // The letters take their share and the spaces the rest; a space is between a third and a half.
  const size = Math.min(1.2, Math.max(0.5, ((w.w - end) / w.h - gaps * 0.42) / sum)) * w.h;
  const gap = (w.w - end - size * sum) / gaps;
  let x = w.x;
  return parts.map((s, i) => {
    const at = x;
    x += wide[i]! * size + gap;
    // A little narrower where it's a guess, so that it doesn't reach under the next heading.
    const [l, r] = [i ? w.h * 0.1 : 0, i < gaps ? w.h * 0.1 : 0];
    return { ...w, x: at + l, w: Math.max(w.h * 0.1, wide[i]! * size - l - r), s, of: w };
  });
}

type Reach = { from: number; to: number };

/** Whether two headings side by side can be words of one. */
const sameText = (a: Heading, b: Heading) =>
  /^(name|of|and|&|goods|services|details)$/i.test(b.text) ||
  b.x - right(a) <= a.parts[0]!.h * 0.5 ||
  a.parts.some((p) => p.of && b.parts.some((q) => q.of === p.of));

/** From where to where an item's name can stand: from the heading before it to the one after. */
function nameReach(headings: Heading[]): Reach {
  const is = headings.map((h) => meaning(h.text));
  const code = (h: Heading | undefined) => !!h && /^(code|no)\b/i.test(h.text);
  let at = is.findIndex((m, i) => m === 'name' && !code(headings[i + 1]));
  if (at < 0) at = is.indexOf('name');
  let first = at;
  // "Name of Product" is one heading.
  while (/^(name|of|the)$/i.test(headings[first - 1]?.text ?? '')) first--;
  // It ends at the next column, whether that one is of use ("HSN") or not ("Batch").
  const after = headings.find(
    (h, i) =>
      i > at &&
      ((is[i] && is[i] !== 'name') ||
        !sameText(headings[i - 1]!, h) ||
        /^(batch|exp|mfg|mfd|lot|pack|size|colou?r|code|case|cs|ctn)/i.test(h.text)),
  );
  return { from: first > 0 ? right(headings[first - 1]!) : -Infinity, to: after ? after.x : Infinity }; // prettier-ignore
}
const within = (w: BillWord, r: Reach) =>
  // A serial number is small and starts under its own heading.
  (/^\d{1,3}\W?$/.test(w.s) ? w.x : w.x + w.w / 2) > r.from &&
  (right(w) <= r.to + w.h * 0.3 || (!/\d/.test(w.s) && w.x + w.w / 2 < r.to));

/** Two words that can't be of one column: a figure after a figure, a price or an HSN after text. */
function apart(one: string, two: string): boolean {
  const [a, b] = [one, two].map((s) => s.replace(/^([^\w(.,%-]|rs\.?|inr)(?=\d)/i, '')) as [string, string]; // prettier-ignore
  const num = /^[\d,]*\.?\d+$/;
  const code = /^(\d{6}|\d{8}|[\d,]*\.?\d+%|%)$/;
  const price = /^[\d,]*\.\d{2,}$/;
  if (b === '%') return !num.test(a);
  return (
    code.test(a) || code.test(b) || price.test(b) || num.test(b) || (/\d/.test(a) && /\d/.test(b))
  );
}

/** The words of a row put together into the cells of the table. */
function cellsOf(row: { y: number; h: number; words: Token[] }, name: Reach): Row {
  // A total at the foot has no name in it: "Sub Total" is one piece wherever it stands.
  const text = row.words.map((w) => w.s).join(' ');
  const reach = FOOT.test(text.replace(/^[^a-z]*/i, '')) ? { from: Infinity, to: Infinity } : name;
  const cells: BillWord[] = [];
  let last: Token | undefined;
  for (const w of row.words) {
    const cell = cells.at(-1);
    const joined =
      last &&
      ((within(last, reach) && within(w, reach)) ||
        (within(last, reach) === within(w, reach) &&
          !apart(last.s, w.s) &&
          // A typewriter's space is wider than a printer's.
          ((last.of && last.of === w.of) || w.x - right(last) <= w.h * 0.65)));
    if (cell && joined) {
      cell.s += ` ${w.s}`;
      cell.w = right(w) - cell.x;
    } else cells.push({ x: w.x, y: w.y, w: w.w, h: w.h, s: w.s });
    last = w;
  }
  return { ...row, words: cells };
}

/** A cell of two lines beside cells of one ("144" over "PCS") has them half a line higher and
 *  lower: they go on the item's own line. Names are left to foldNames. */
function foldCells(rows: Row[], reach: Reach): Row[] {
  const out = rows.map((r) => ({ ...r, words: [...r.words] }));
  out.forEach((main, i) => {
    if (rows[i]!.words.length < 3) return;
    const own = rows[i]!.words;
    for (const half of [out[i - 1], out[i + 1]]) {
      if (!half || Math.abs(half.y - main.y) > main.h * 0.9 || half.words.length >= own.length) continue; // prettier-ignore
      half.words = half.words.filter((w) => {
        if (within(w, reach) || own.some((o) => overlap(o, w) > 0)) return true;
        const on = main.words.find((o) => overlap(o, w) > 0);
        if (on) on.s += ` ${w.s}`;
        else main.words.push({ ...w, y: main.y });
        return false;
      });
    }
    main.words.sort((a, b) => a.x - b.x);
  });
  return out.filter((r) => r.words.length);
}

/**
 * Puts a name of several lines on its item's own line. The figures stand beside the first line of
 * the name, or beside its middle; then the name's first lines are above them.
 */
function foldNames(rows: Row[], reach: Reach): Row[] {
  const first = (r: Row) => r.words.find((w) => /[a-z]/i.test(w.s))?.s ?? '';
  const named = (r: Row) => r.words.find((w) => within(w, reach));
  const own = (r: Row | undefined) =>
    !!r && !FOOT.test(first(r)) &&
    r.words.some((w) => !within(w, reach) && right(w) > reach.to && figure(w.s) !== null); // prettier-ignore
  const loose = (r: Row | undefined) =>
    !!r && !own(r) && r.words.every((w) => within(w, reach)) &&
    !FOOT.test(first(r)) && !ABOUT.test(first(r)) && !/^\d{4,8}$/.test(r.words[0]!.s); // prettier-ignore
  const gap = (i: number) => (rows[i] && rows[i + 1] ? rows[i + 1]!.y - rows[i]!.y : Infinity);
  const items = rows.flatMap((r, i) => (own(r) ? [i] : []));

  const middle = items.some((i) => {
    const [up, down, h] = [gap(i - 1), gap(i), rows[i]!.h];
    if (!named(rows[i]!)) return (loose(rows[i - 1]) && up < h) || (loose(rows[i + 1]) && down < h);
    return (
      loose(rows[i - 1]) && loose(rows[i + 1]) &&
      up <= h * 1.7 && Math.abs(up - down) <= h * 0.15 && up < gap(i - 2) * 0.87
    ); // prettier-ignore
  });

  /** Which lines go to which item. */
  const lines = new Map<number, number[]>();
  const taken = new Set<number>();
  const give = (item: number, line: number) => {
    lines.set(item, [...(lines.get(item) ?? []), line]);
    taken.add(line);
  };
  items.forEach((i, n) => {
    const before = items[n - 1] ?? -1;
    if (middle) {
      // Up to the widest gap between this item and the one before it.
      let top = i;
      while (top - 1 > before && loose(rows[top - 1]) && gap(top - 1) <= rows[i]!.h * 1.7) top--;
      if (before >= 0 && top === before + 1) {
        const gaps = Array.from({ length: i - before }, (_, k) => gap(before + k));
        top = before + 1 + gaps.lastIndexOf(Math.max(...gaps));
        for (let k = before + 1; k < top; k++) give(before, k);
      }
      for (let k = top; k < i; k++) give(i, k);
      if (n === items.length - 1)
        for (let k = i + 1; k <= i + (i - top) && loose(rows[k]) && gap(k - 1) <= rows[i]!.h * 1.7; k++) give(i, k); // prettier-ignore
    } else if (named(rows[i]!))
      for (let k = i + 1; loose(rows[k]) && gap(k - 1) <= rows[i]!.h * 1.7; k++) give(i, k);
  });

  return rows.flatMap((r, i) => {
    if (taken.has(i)) return [];
    const more = lines.get(i);
    if (!more) return [r];
    const name = named(r);
    const parts = [...more.map((k) => rows[k]!.words[0]!), ...(name ? [name] : [])].sort(
      (a, b) => a.y - b.y,
    );
    const x = Math.min(...parts.map((p) => p.x));
    const whole = { ...parts[0]!, x, w: Math.max(...parts.map(right)) - x, y: r.y };
    whole.s = parts.map((p) => p.s.trim()).join(' ');
    return [{ ...r, words: [...r.words.filter((w) => w !== name), whole].sort((a, b) => a.x - b.x) }];
  }); // prettier-ignore
}

// ── Columns ─────────────────────────────────────────────────────────────────────

type Column = {
  x: number;
  w: number;
  key: string;
  heading: string;
  field: BillField;
  sn: boolean;
  /** How much of a word must stand in it, where places are partly worked out. */
  part: number;
};
const stands = (w: { x: number; w: number }, c: { x: number; w: number }, part: number) =>
  overlap(c, w) > Math.min(c.w, w.w) * part;

/** Lines at a bill's foot: totals, taxes, charges. */
const FOOT =
  /^\W*((sub|grand|net)?\s*-?\s*total|grand|class|less|add|round|r\/off|[csi]\.?\s*gst|ut\s*gst|gst|tax|freight|output|discount|amount|carried|brought|continued|e\s*&\s*o)\b/i;

/** Rows that must be items: a name, a quantity and an amount, each under its own heading. A bill
 *  with `services` only has no quantities; there the SAC says that a row is an item. */
function sureRows(rows: Row[], headings: Heading[]): { sure: Row[]; services: boolean } {
  const reach = headings.map((h, i) => ({
    is: meaning(h.text),
    x: headings[i - 1] ? right(headings[i - 1]!) : -Infinity,
    end: headings[i + 1] ? headings[i + 1]!.x : Infinity,
  }));
  const under = (r: Row, is: string, ok: (s: string) => boolean) =>
    reach.some((h) => h.is === is && r.words.some((w) => right(w) > h.x && w.x < h.end && ok(w.s)));
  const some = (s: string) => (figure(s) ?? 0) > 0;
  const has = (is: string) => reach.some((h) => h.is === is);
  const charged = rows.filter(
    (r) =>
      under(r, 'name', (s) => /[a-z]/i.test(s)) && (!has('amount') || under(r, 'amount', some)),
  );
  const items = charged.filter((r) => !FOOT.test(r.words.find((w) => /[a-z]/i.test(w.s))?.s ?? ''));
  const counted = items.filter((r) => under(r, 'qty', some));
  if (counted.length) return { sure: counted, services: false };
  // "GST Return Filing" starts like a tax at the foot, but those have no SAC.
  const services = charged.filter((r) => under(r, 'hsn', isSac));
  if (services.length) return { sure: services, services: true };
  return { sure: has('qty') ? [] : items, services: false };
}

const plainHeading = (s: string) => s.toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim(); // prettier-ignore

/** The columns of a bill of services. Nothing stands under Quantity there, but it is a column all
 *  the same, so that a format can be kept and does for the supplier's next bill too. */
function serviceColumns(rows: Row[], headings: Heading[], words?: BillWord[]): Column[] {
  const qty = headings.find((h) => meaning(h.text) === 'qty');
  const cols = columnsOf(
    rows,
    headings.filter((h) => h !== qty),
    words?.filter((w) => !qty?.parts.includes(w)),
  );
  const at = qty ?? { x: Math.max(...cols.map(right)) + 1, w: 0, text: '' };
  const key = plainHeading(at.text) || 'no quantity';
  cols.push({ x: at.x, w: at.w, key, heading: at.text, field: 'qty', sn: false, part: 0 });
  return cols.sort((a, b) => a.x - b.x);
}

/** What stands under what in those rows makes the columns; each takes the heading over it. */
function columnsOf(rows: Row[], headings: Heading[], words?: BillWord[]): Column[] {
  const cols: { x: number; w: number; texts: string[] }[] = [];
  const part = words ? 0.2 : 0;
  for (const w of rows.flatMap((r) => r.words)) {
    const on = cols.filter((c) => stands(w, c, part));
    const x = Math.min(w.x, ...on.map((c) => c.x));
    const end = Math.max(right(w), ...on.map(right));
    for (const c of on) cols.splice(cols.indexOf(c), 1);
    cols.push({ x, w: end - x, texts: [] });
  }
  cols.sort((a, b) => a.x - b.x);
  const over = (h: { x: number; w: number }) =>
    cols.map((c) => ({ c, by: overlap(c, h) })).sort((a, b) => b.by - a.by || a.c.x - b.c.x)[0];
  if (!words)
    for (const h of headings) {
      const to = over(h);
      if (to && to.by > -8) to.c.texts.push(h.text);
    }
  else {
    // Word by word: one that stands over no column goes with the word it belongs to.
    const at = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
    const col = at.map((w) => {
      const to = over(w);
      return to && stands(w, to.c, part) ? to.c : undefined;
    });
    at.forEach((w, i) => {
      if (col[i]) return;
      const side = /^(gst|tax|[csi]gst|disc?\.?|hsn|net|unit|taxable|basic|total)$/i.test(w.s) ? 1 : /^(%|amt\.?|amount|code|value|no\.?|per)$/i.test(w.s) ? -1 : 0; // prettier-ignore
      const with_ = side ? at[i + side] : undefined;
      const near = with_ && Math.abs(with_.y - w.y) < w.h * 0.5 ? col[i + side] : undefined;
      const to = over(w);
      col[i] = near ?? (to && to.by > -Math.max(8, w.h) ? to.c : undefined);
    });
    at.forEach((w, i) => col[i]?.texts.push(w.s.trim()));
  }
  const seen = new Map<string, number>();
  return cols.map((c) => {
    const heading = c.texts.join(' ');
    const plain = plainHeading(heading) || 'blank';
    const n = (seen.get(plain) ?? 0) + 1;
    seen.set(plain, n);
    const is = meaning(heading);
    return {
      x: c.x,
      w: c.w,
      heading,
      key: n > 1 ? `${plain} ${n}` : plain,
      field: is === 'sn' ? '' : is,
      sn: is === 'sn',
      part,
    };
  });
}

const cellOf = (row: Row, c: Column | undefined) =>
  c
    ? row.words
        .filter((w) => stands(w, c, c.part))
        .map((w) => w.s.trim())
        .join(' ')
    : '';

const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
const nearRate = (n: number) => GST_RATES.find((g) => Math.abs(g - n) <= 0.15) ?? null;
const near = (a: number, b: number, by = 0.06) => Math.abs(a - b) <= by + Math.abs(b) * 0.0002;

/**
 * Where several columns could be the quantity, the rate or the amount (shipped and billed, the
 * rate with and without GST, the amount before and after it), the ones whose sums come out right
 * are taken. The rest of the columns keep what their heading says, once each.
 */
function settle(cols: Column[], rows: Row[], figures: number[], saved?: BillFormat) {
  const of = (...f: BillField[]) => cols.filter((c) => f.includes(c.field));
  const v = (r: Row, c?: Column) => (c ? (figure(cellOf(r, c)) ?? NaN) : NaN);
  const discs = of('discPct');
  const amounts = of('amount');
  const works = (r: Row, q: Column, p: Column, a: Column) => {
    const [gross, amount] = [v(r, q) * v(r, p), v(r, a)];
    return [undefined, ...discs].some((d) => {
      const off = d ? v(r, d) : 0;
      return near(gross - off, amount) || near(gross * (1 - off / 100), amount);
    });
  };
  let best: { n: number; q?: Column; p?: Column; a?: Column } = { n: -1 };
  // The likeliest of each comes first, so it wins when two do as well.
  const qtys = of('qty').sort(
    (a, b) => Number(/billed/i.test(b.heading)) - Number(/billed/i.test(a.heading)),
  );
  for (const q of qtys)
    for (const p of [...of('rate'), ...of('rateIncl')])
      for (const a of amounts) {
        const n = rows.filter((r) => works(r, q, p, a)).length;
        if (n > best.n) best = { n, q, p, a };
      }
  best.q ??= qtys[0];
  best.a ??= amounts[0];
  best.p ??= of('rate')[0];

  // A tax column holds rates, or else sums of money that aren't needed.
  for (const c of of('gst', 'halfGst')) {
    const twice = c.field === 'halfGst' ? 2 : 1;
    const vals = rows.map((r) => v(r, c));
    if (!vals.some((n) => n >= 0) || vals.some((n) => n >= 0 && nearRate(n * twice) === null))
      c.field = '';
  }
  // Is a discount column a percentage or rupees?
  const { q, p, a } = best;
  for (const d of discs) {
    const off = rows.filter((r) => v(r, d) > 0);
    const isAmt =
      q && p && a && off.some((r) => near(v(r, q) * v(r, p) - v(r, d), v(r, a))) &&
      !off.every((r) => near(v(r, q) * v(r, p) * (1 - v(r, d) / 100), v(r, a))); // prettier-ignore
    if (isAmt || /amt|amount|rs/i.test(d.heading)) d.field = 'discAmt';
  }
  for (const c of of('qty')) if (c !== q) c.field = '';
  for (const c of of('rate')) if (c !== p) c.field = '';

  // Do the rate and the amount have GST in them? The heading says so, or the bill's own totals do.
  const gstOf = (r: Row) => v(r, of('gst')[0]) || v(r, of('halfGst')[0]) * 2 || 0;
  let incl = p?.field === 'rateIncl' && !of('rate').length;
  if (!incl && p && a) {
    const sum = (f: (r: Row) => number) => round2(rows.reduce((t, r) => t + (f(r) || 0), 0));
    const has = (n: number) => figures.some((f) => Math.abs(f - n) <= 1);
    const less = sum((r) => v(r, a) / (1 + gstOf(r) / 100));
    const plus = sum((r) => v(r, a) * (1 + gstOf(r) / 100));
    incl = Math.abs(plus - less) > 3 && has(less) && !has(plus);
  }
  for (const c of amounts) {
    if (c === a) c.field = incl ? 'total' : 'amount';
    else {
      const after = rows.every((r) => near(v(r, c), v(r, a) * (1 + gstOf(r) / 100), 1));
      c.field = !incl && after ? 'total' : '';
    }
  }
  if (incl && p) p.field = 'rateIncl';

  // One column for each thing: the first that says it. Then the owner's own choices, which win.
  const used = new Set<BillField>();
  for (const c of cols) {
    if (used.has(c.field)) c.field = '';
    if (c.field) used.add(c.field);
  }
  if (saved) {
    const kept = cols.filter((c) => saved[c.key] !== undefined);
    const taken = new Set(kept.map((c) => saved[c.key]).filter(Boolean));
    for (const c of cols)
      if (kept.includes(c)) c.field = saved[c.key]!;
      else if (taken.has(c.field)) c.field = '';
  }
}

// ── Items ───────────────────────────────────────────────────────────────────────

/** The figures of a line, made to agree: whatever its columns leave out or get wrong, quantity ×
 *  rate less discount is the amount the supplier charged. */
function lineOf(row: Row, col: (f: BillField) => Column | undefined, billGst: number | null) {
  const cell = (f: BillField) => cellOf(row, col(f));
  const n = (f: BillField) => figure(cell(f));
  const hsn = /\d{4,8}/.exec(cell('hsn').replace(/\s/g, ''))?.[0] ?? '';
  // A service is charged without a quantity: then it is one.
  const service = isSac(hsn) && !cell('qty') && (n('amount') ?? n('total') ?? 0) > 0;
  const qty = n('qty') ?? (service ? 1 : 0);
  const own = n('gst') || (n('halfGst') ?? 0) * 2 || (n('gst') ?? (n('halfGst') === 0 ? 0 : null));
  const ratio = (a: number | null, b: number | null) =>
    a && b && a >= b ? nearRate((a / b - 1) * 100) : null;
  const gst = own ?? ratio(n('total'), n('amount')) ?? ratio(n('rateIncl'), n('rate')) ?? billGst;
  const less = (v: number | null) => (v === null ? null : round2(v / (1 + (gst ?? 0) / 100)));

  const withGst =
    gst === null && ((n('rate') === null && n('rateIncl') !== null) || n('amount') === null);
  let rate = n('rate') ?? less(n('rateIncl'));
  const amount = n('amount') ?? less(n('total')) ?? round2(qty * (rate ?? 0));
  if (rate === null && qty) rate = round2(amount / qty);
  let [discPct, discAmt] = [0, 0];
  const gross = round2(qty * (rate ?? 0));
  const pct = n('discPct') ?? 0;
  // A rate rounded to paise is out by up to half a paisa a piece.
  const by = 0.02 + qty * 0.006;
  if (Math.abs(gross - amount) > by) {
    if (pct > 0 && Math.abs(gross * (1 - pct / 100) - amount) <= by + 0.02) discPct = pct;
    else if (gross > amount) discAmt = round2(gross - amount);
    else if (qty) rate = round2(amount / qty);
  }
  return {
    name: cell('name').replace(/\s+/g, ' ').trim(),
    hsn,
    qty,
    free: n('free') ?? 0,
    unit: cell('unit').replace(/[^a-z]/gi, '') || wordAfter(cell('qty')).replace(/\./g, ''),
    mrp: n('mrp') ?? 0,
    rate: rate ?? 0,
    discPct,
    discAmt,
    gst,
    amount,
    withGst,
  };
}

/** Freight, an advance, a discount… at the foot. Taxes, totals and rounding come out by themselves. */
const OTHER =
  /\b(less|add|advance|discount|freight|cartage|packing|transport\w*|loading|hamali|labour|insurance|charges?|tcs|scheme)\b/i;

function othersIn(rows: Row[], cols: Column[]): BillReading['others'] {
  const sum = cols.find((c) => c.field === 'amount') ?? cols.find((c) => c.field === 'total');
  if (!sum) return [];
  return rows.flatMap((r) => {
    const label = r.words.filter((w) => /[a-z]/i.test(w.s)).map((w) => w.s.trim()).join(' '); // prettier-ignore
    const amount = figure(cellOf(r, sum));
    const figures = r.words.filter((w) => figure(w.s) !== null).length;
    if (!amount || figures > 1 || !OTHER.test(label) || /gst|round|total|taxable/i.test(label))
      return [];
    return [{ label, amount: /\bless\b/i.test(label) ? -Math.abs(amount) : amount }];
  });
}

/** Lines printed under an item that say more about it but aren't its name. */
const ABOUT = /^\W*(batch|lot|exp|mfg|mfd|hsn|sac|mrp|imei)\b/i;

/** A service's name without the dates it is for: they change with every bill, and the name is
 *  what our item is found by. */
function undated(name: string): string {
  const at = name.search(/\b\d{1,2}[./-](\d{1,2}|[a-z]{3,9})[./-]\d{2,4}\b/i);
  const before =
    at < 0 ? name : name.slice(0, at).replace(/([\s(,:-]|\b(for|from|period|the)\b)+$/i, '');
  return before || name;
}

function itemsIn(rows: Row[], cols: Column[], billGst: number | null, strict: boolean) {
  const lines: BillLine[] = [];
  const leftOut: string[] = [];
  const col = (f: BillField) => cols.find((c) => c.field === f);
  const name = col('name');
  if (!name) return { lines, leftOut };
  /** Where the next line of a long name goes. */
  let add: ((more: string) => void) | null = null;
  let lastY = -Infinity;
  let foot = false;
  for (const r of rows) {
    const text = cellOf(r, name);
    const line = lineOf(r, col, billGst);
    const n = (f: BillField) => figure(cellOf(r, col(f)));
    const priced = (n('rate') ?? n('rateIncl') ?? 0) > 0;
    const sums =
      line.qty > 0 && priced && line.amount > 0 && line.discAmt < line.qty * line.rate * 0.9;
    const named = /[a-z]/i.test(text);
    const first = r.words.find((w) => /[a-z]/i.test(w.s))?.s ?? '';
    const charged = n('amount') !== null || n('total') !== null || n('rate') !== null;
    const service = !foot && charged && line.qty > 0 && isSac(line.hsn);
    const isFoot = FOOT.test(first) && !(sums && line.hsn) && !service;
    if (named && !isFoot && line.qty > 0 && (strict ? sums : charged) && !(foot && !sums)) {
      lines.push(line);
      add = (more) => void (line.name += ` ${more}`);
    } else if (isFoot) {
      foot = foot || lines.length > 0;
      add = null;
    } else if (strict && !lines.length) {
      continue;
    } else {
      const numbered = r.words.some(
        (w) => right(w) <= name.x + 2 && /^\d{1,3}\W?$/.test(w.s.trim()),
      );
      const inName = r.words.filter((w) => overlap(w, name) > 0);
      const alone = inName.length > 0 && r.words.every((w) => inName.includes(w) || right(w) <= name.x + 2 || /^\(.*\)$/.test(w.s.trim())); // prettier-ignore
      if (!foot && named && (numbered ? alone : charged)) {
        // An item without a price, or whose quantity can't be read: said, not lost.
        const at = leftOut.push(text) - 1;
        add = (more) => void (leftOut[at] += ` ${more}`);
      } else if (named && alone && add && r.y - lastY <= r.h * 2.5) {
        if (!ABOUT.test(text)) add(text);
      } else if (inName.length || r.words.some((w) => figure(w.s) !== null)) add = null;
    }
    lastY = r.y;
  }
  for (const l of lines) if (isSac(l.hsn)) l.name = undated(l.name);
  return { lines, leftOut };
}

// ── The rest of the bill ────────────────────────────────────────────────────────

/** The value of a label: after it, to its right, or below it. */
function valueOf(pages: Row[][], label: RegExp, take: (s: string) => string | null): string {
  for (const rows of pages)
    for (const [i, row] of rows.entries())
      for (const [j, w] of row.words.entries()) {
        const m = label.exec(w.s);
        if (!m) continue;
        const rest = w.s.slice(m.index + m[0].length).replace(/^[\s:.#-]+/, '');
        const beside = row.words.slice(j + 1).find((x) => /\w/.test(x.s));
        const below = rows
          .slice(i + 1, i + 3)
          .filter((r) => r.y - row.y <= w.h * 3)
          .flatMap((r) => r.words.filter((x) => overlap(x, w) > 0));
        for (const s of [rest, beside?.s.replace(/^[\s:]+/, '') ?? '', ...below.map((x) => x.s)]) {
          const v = s ? take(s.trim()) : null;
          if (v) return v;
        }
      }
  return '';
}

/** One GST rate for the whole bill, from its foot ("SGST OUTPUT 2.5%"). Null when it has two. */
function gstAtFoot(pages: Row[][]): number | null {
  const rates = new Set<number>();
  for (const r of pages.flat()) {
    const text = r.words.map((w) => w.s).join(' ');
    for (const m of text.matchAll(/\b([sci]|ut)?\.?\s?gst\b[^\d%]{0,24}(\d+(?:\.\d+)?)\s*%/gi)) {
      const half = m[1] && m[1].toLowerCase() !== 'i';
      const rate = nearRate(Number(m[2]) * (half ? 2 : 1));
      if (rate) rates.add(rate);
    }
  }
  return rates.size === 1 ? [...rates][0]! : null;
}

const sameLine = (a: BillLine, b: BillLine) =>
  a.name === b.name && a.qty === b.qty && a.amount === b.amount;

type Table = Pick<BillReading, 'columns' | 'lines' | 'leftOut' | 'others'>;

/** How well a table was read: its total is on the bill, and every item has its figures. */
function worth(t: Table, figures: number[]): number {
  if (!t.lines.length) return -1;
  const total = (gst: boolean) =>
    round2(t.lines.reduce((s, l) => s + l.amount * (gst ? 1 + (l.gst ?? 0) / 100 : 1), 0));
  const found = [false, true].some((g) => figureOnBill({ figures, others: t.others }, total(g)));
  return (
    (found ? 1000 : 0) + t.lines.length - t.leftOut.length +
    t.columns.filter((c) => c.field).length / 100
  ); // prettier-ignore
}

/**
 * Reads a bill from its pages. `saved` is the supplier's own format, if one is kept; a column it
 * doesn't name is worked out as for a new supplier. No table on the bill gives no lines.
 */
export function readSupplierBill(pages: BillWord[][], saved?: BillFormat): BillReading {
  const all = pages.map(rowsOf);
  const words = all.flat().flatMap((r) => r.words);
  // A figure on its own, or the amounts inside a longer text: "Grand Total Rs.4,948.00/-".
  const figures = words
    .flatMap((w) => {
      const n = figure(w.s);
      if (n !== null) return [n];
      const inside = w.s.match(/(?<!\d\.?)\d[\d,]*\.\d{2}(?![\d.])/g) ?? [];
      return inside.map((s) => Number(s.replace(/,/g, '')));
    })
    .filter((n) => n > 0);
  const gstins = [
    ...new Set(
      words.flatMap((w) => w.s.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/g) ?? []),
    ),
  ]; // prettier-ignore
  // A typewriter's words stand wider apart: "Invoice" and "No:" are one label there too.
  const labels = [...all, ...pages.map((p) => rowsOf(p, 0.65))];
  const about = {
    billNo: valueOf(labels, /(?<!way\s*)\b(invoice|inv|bill)\W{0,2}\s*(no|number|num)\b/i, (s) =>
      /^(?=.*\d)[\w/.-]+(\s?[\w/.-]+)?$/.test(s) && s.length <= 30 && !billDate(s) ? s : null,
    ),
    billDate:
      valueOf(labels, /\b(invoice|inv|bill)\W{0,2}\s*(date|dt)\b/i, billDate) ||
      valueOf(labels, /^\W*(dated?|dt)\b/i, billDate),
    gstins,
    figures,
  };
  const billGst = gstAtFoot(all);
  // A sheet has its cells; on a page the columns are found word by word, or from the pieces of
  // text as they come. The one that agrees with the bill's own total is taken.
  const pieces = readTable(all, figures, billGst, saved);
  if (pages.some((p) => p.some((w) => w.cell))) return { ...about, ...pieces };
  const byWord = readTable(pages.map((p) => heights(p.flatMap(tokensOf))), figures, billGst, saved, true); // prettier-ignore
  return { ...about, ...(worth(byWord, figures) >= worth(pieces, figures) ? byWord : pieces) };
}

/** The items' table over all the pages. `byWord`: the rows are single words, not cells yet. */
function readTable(
  all: Row[][],
  figures: number[],
  billGst: number | null,
  saved?: BillFormat,
  byWord = false,
): Table {
  const reading: Table = { columns: [], lines: [], leftOut: [], others: [] };
  let reach: Reach = { from: 0, to: 0 };
  const cells = (rows: Row[]) =>
    byWord ? foldNames(foldCells(rows.map((r) => cellsOf(r, reach)), reach), reach) : rows; // prettier-ignore

  // The table is on the first page that has headings with items under them.
  let cols: Column[] = [];
  let heads = new Set<string>();
  const start = all.findIndex((rows) => {
    const at = headingsAt(rows);
    if (!at) return false;
    reach = nameReach(at.headings);
    const { sure, services } = sureRows(cells(rows.slice(at.next)), at.headings);
    if (!sure.length) return false;
    const columns = services ? serviceColumns : columnsOf;
    cols = columns(sure, at.headings, byWord ? at.words : undefined);
    if (!cols.some((c) => c.field === 'name')) return false;
    settle(cols, sure, figures, saved);
    heads = new Set(at.headings.map((h) => h.text));
    reading.columns = cols.map(({ key, heading, field }, i) => ({
      key,
      heading,
      field,
      samples: sure.slice(0, 3).map((r) => cellOf(r, cols[i])),
    }));
    return true;
  });
  if (start < 0) return reading;

  const read: BillLine[][] = [];
  for (const rows of all.slice(start)) {
    const at = headingsAt(rows);
    // Another table (an e-way bill, a list of taxes) isn't this bill's goods.
    const same = at ? at.headings.filter((h) => heads.has(h.text)).length / heads.size : 0;
    if (at && same < 0.6) continue;
    const body = cells(rows.slice(at?.next ?? 0));
    const got = itemsIn(body, cols, billGst, !at);
    // Duplicate for transporter, triplicate for supplier.
    const copy = read.some(
      (p) => p.length === got.lines.length && p.every((l, i) => sameLine(l, got.lines[i]!)),
    );
    if (!copy) reading.others.push(...othersIn(body, cols));
    if (!got.lines.length || copy) {
      if (!copy && !read.length) reading.leftOut.push(...got.leftOut);
      continue;
    }
    read.push(got.lines);
    reading.leftOut.push(...got.leftOut);
  }
  reading.lines = read.flat();
  return reading;
}

/** Is this total printed on the bill, as it is or after what the foot adds and takes off? To the
 *  rupee, as bills round their last figure. */
export function figureOnBill(r: Pick<BillReading, 'figures' | 'others'>, total: number) {
  const last = r.others.reduce((t, o) => t + o.amount, total);
  return r.figures.some((f) => Math.abs(f - total) < 1 || Math.abs(f - last) < 1);
}
