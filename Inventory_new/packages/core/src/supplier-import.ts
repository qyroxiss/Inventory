// A supplier's bill, once read (supplier-bill.ts), put on a Purchase Invoice (owner, 2026-12-26):
// which of our items its names mean, its lines as ours, and what a person should look at after.
// Also the cells of an Excel or CSV bill as they look on the sheet.

import { billNameKey } from './bill-names.ts';
import { purcLine, type PurcLine } from './purchases.ts';
import { round2 } from './round.ts';
import { figureOnBill, type BillLine, type BillReading } from './supplier-bill.ts';

const rupees = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type OurItem = {
  code: string;
  name: string;
  unit?: string | null;
  hsnNo?: string | null;
  gstRate: number;
  isActive: boolean;
  serialNo?: boolean;
  isService?: boolean;
};

/** Our Item Code for each name on the bill (by billNameKey): as chosen before, or the item with
 *  the very same name. The rest are asked about, each once. */
export function matchBillNames(
  lines: BillLine[],
  names: Record<string, string>,
  items: Pick<OurItem, 'code' | 'name' | 'isActive'>[],
): { codes: Record<string, string>; ask: BillLine[] } {
  const usable = items.filter((i) => i.isActive);
  const real = new Set(usable.map((i) => i.code));
  const byName = new Map(usable.map((i) => [billNameKey(i.name), i.code]));
  const codes: Record<string, string> = {};
  const ask = new Map<string, BillLine>();
  for (const l of lines) {
    const key = billNameKey(l.name);
    const before = names[key];
    const code = before && real.has(before) ? before : byName.get(key);
    if (code) codes[key] = code;
    else if (!ask.has(key)) ask.set(key, l);
  }
  return { codes, ask: [...ask.values()] };
}

/** The GST a bill's line has: the bill's own, or our item's where the bill doesn't say. */
export const gstOfLine = (l: BillLine, item: Pick<OurItem, 'gstRate'>) => l.gst ?? item.gstRate;

/** One line of the bill as a line of our Purchase Invoice. */
export function purchaseLineOf(
  l: BillLine,
  item: OurItem,
  bill: { location: string | null; interState: boolean },
): PurcLine {
  const gstRate = gstOfLine(l, item);
  // A bill that only shows prices with GST: our rate and discount are before it.
  const net = (v: number) => (l.withGst ? round2(v / (1 + gstRate / 100)) : v);
  return purcLine({
    itemCode: item.code,
    itemName: item.name,
    hsnNo: item.hsnNo || l.hsn || null,
    unit: item.unit || l.unit || null,
    location: bill.location,
    qty: l.qty,
    rate: net(l.rate),
    disP: l.discPct,
    disA: l.discPct > 0 ? 0 : net(l.discAmt),
    gstRate,
    interState: bill.interState,
    mrp: l.mrp || undefined,
  });
}

/** What isn't as it should be, or wasn't brought in, in plain words. Empty when all agrees. */
export function billChecks(
  r: BillReading,
  lines: { bill: BillLine; item: OurItem }[],
  ours: { supplier: { name: string; gstin: string }; total: number },
): string[] {
  const said: string[] = [];
  const each = (xs: { bill: BillLine; item: OurItem }[], text: (l: BillLine, i: OurItem) => string) =>
    [...new Set(xs.map((x) => text(x.bill, x.item)))].join(', '); // prettier-ignore
  const gstin = ours.supplier.gstin.trim().toUpperCase();
  if (gstin && r.gstins.length && !r.gstins.includes(gstin))
    said.push(
      `The GST No. of ${ours.supplier.name} is not on this bill. Check that it is the right file.`,
    );
  if (!figureOnBill(r, ours.total))
    said.push(
      `The items come to ${rupees(ours.total)}, which is not printed on the bill. Check each quantity and rate.`,
    );
  const otherGst = lines.filter(({ bill, item }) => gstOfLine(bill, item) !== item.gstRate);
  if (otherGst.length)
    said.push(
      `The bill's GST was used where Stock Item has another rate: ${each(otherGst, (l, i) => `${i.name} (bill ${l.gst}%, Stock Item ${i.gstRate}%)`)}.`,
    );
  if (r.leftOut.length)
    said.push(
      `Not added, as the bill has no price or quantity for it: ${[...new Set(r.leftOut)].join(', ')}.`,
    );
  const free = lines.filter((x) => x.bill.free > 0);
  if (free.length)
    said.push(
      `Free goods are not added to the stock: ${each(free, (l, i) => `${i.name} (${l.free})`)}.`,
    );
  if (r.others.length)
    said.push(
      `Also on the bill, not added: ${r.others.map((o) => `${o.label} ${rupees(o.amount)}`).join(', ')}.`,
    );
  const serials = lines.filter(({ item }) => item.serialNo && !item.isService);
  if (serials.length)
    said.push(
      `Serial numbers are still to be entered for: ${each(serials, (_, i) => i.name)}. Click its line in the table.`,
    );
  return said;
}

// ── Excel and CSV ───────────────────────────────────────────────────────────────

/** A cell of an Excel sheet (exceljs's value and number format) as text. */
export function sheetCell(value: unknown, numFmt?: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    const percent = /%/.test(numFmt ?? '');
    const n = Math.round((percent ? value * 100 : value) * 1e4) / 1e4;
    return `${n}${percent ? '%' : ''}`;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    const [y, m, d] = value.toISOString().slice(0, 10).split('-');
    return `${d}-${m}-${y}`;
  }
  if (typeof value === 'object') {
    const v = value as { result?: unknown; richText?: { text: string }[]; text?: unknown };
    if (v.richText) return v.richText.map((t) => t.text).join('').trim(); // prettier-ignore
    if ('result' in v) return sheetCell(v.result, numFmt);
    return 'text' in v ? sheetCell(v.text) : '';
  }
  return String(value).trim();
}

/** The rows of a CSV file, whichever of , ; or tab it is parted by. */
export function csvRows(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const top = t.slice(0, 5000);
  const by = [',', ';', '\t']
    .map((c) => [c, top.split(c).length] as const)
    .sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (t[i + 1] === '"') cell += t[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = '';
    } else if (c === by) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}
