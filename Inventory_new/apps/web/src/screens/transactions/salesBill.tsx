// The Sales Invoice's working parts, shared by every look of the screen (split out of
// SalesInvoiceScreen.tsx on 2026-12-24, unchanged): the bill being typed, its sums, Add, Save,
// reopening and cancelling, and the popups. The layouts are SalesInvoiceScreen.tsx (the usual
// one) and food/FoodSalesInvoice.tsx. A change here reaches both.
//
// Figures are worked out as you type with MDA's maths (@qi/core saleLine / saleTotals); the server works them out again and checks the stock.
//
// Kept as MDA has it:
//   - The page opens on Sale Type, set to the first type; changing it on a new bill renumbers
//     the bill under that type's prefix.
//   - The customer is picked from Sundry Debtors; picking fills the address block, which stays
//     editable for a one-off delivery address. An item jumps to Required Qty; Add returns to the
//     item.
//   - A cancelled bill opens for reference only and its Save collides with its own number.
//
// Changed 2026-11-14 (user's request: every option must work):
//   - Location is picked from Godown (when there are any) and applies to every line on save.
//   - A cash sale picks its Cash or Bank account, and can be to a walk-in customer: a typed
//     name, with the State chosen here and the GST No. in Other Details.
//   - Other Details has a Narration; Sale Type and Name say what's missing, not just turn red.
//
// Changed at the user's request (2026-10-11): the State sits beside the Name and decides CGST +
// SGST or IGST. Since 2026-11-13 it can't be edited here: it comes from the customer's ledger,
// and picking a customer recomputes every line.
// Changed at the user's request (2026-11-09), as on the Purchase Invoice: Mobile, Address, Area,
// City and GST No. moved into the "Other Details" popup beside GST. Picking a customer still
// fills them. Enter: Name → Other Details (Enter opens it and walks its boxes; the last
// one closes it and goes to the item).

import {
  GST_STATES,
  cleanSerial,
  f2,
  isInterState,
  itemOfScan,
  mrpLessGst,
  saleLine,
  saleMessages as sm,
  saleTotals,
  serialMessages,
  stateCodeOfName,
  stockItemMessages,
  type SaleLine as CoreLine,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useCanEdit } from '../../access.tsx';
import { api, unwrap, type OkBody } from '../../api.ts';
import { ConfirmDelete, Dialog } from '../../components/Dialog.tsx';
import { MOST_PIECES, serialNav, type SerialChoice } from '../../components/Serials.tsx';
import { toast } from '../../components/Toast.tsx';
import { fa, fq } from '../../format.ts';
import { preferences } from '../../prefs.ts';
import { defaultVoucherDate, errorText, numberTaken } from '../vouchers/shared.tsx';
import { PrintInvoice } from './print.tsx';
import { SaleList } from './SaleList.tsx';
import { NewBarcode, useScans, type ScanResult } from './scan.tsx';
import { Cell, GodownSelect, boxClass, focusNav, useOnce, type LineQty } from './shared.tsx';

type Setup = OkBody<Awaited<ReturnType<typeof api.api.sales.setup.$get>>>;
/** A line with the serial numbers sold on it (2026-12-02). */
export type SaleLine = CoreLine & { serials?: string[] };
export type Customer = Setup['customers'][number];
export type Item = Setup['items'][number];
export type SaleType = Setup['saleTypes'][number];
type ListRow = OkBody<Awaited<ReturnType<typeof api.api.sales.$get>>>[number];

/** Each box's place in the Enter order. A screen brings its own, in the order it draws them,
 *  without the Location if it keeps it inside Other Details. */
export type SaleNav = Record<
  | 'saleType'
  | 'billDate'
  | 'customer'
  | 'other'
  | 'item'
  | 'qty'
  | 'rate'
  | 'discPct'
  | 'discAmt'
  | 'add'
  | 'billDiscPct'
  | 'billDiscAmt'
  | 'save',
  number
> &
  Partial<Record<'location' | 'mrp', number>>;
const HEADER = ['saleType', 'billDate', 'location', 'customer', 'other'] as const;

/** The next header box after `from` in this screen's own Enter order. */
const after = (nav: SaleNav, from: (typeof HEADER)[number]) =>
  Math.min(...HEADER.map((k) => nav[k] ?? 0).filter((n) => n > nav[from]!));

/** The Other Details popup's boxes, in Enter order. */
const OTHER = [
  ['mobile', 'Mobile'],
  ['address', 'Address'],
  ['area', 'Area'],
  ['city', 'City'],
  ['gstNo', 'GST No'],
  ['narration', 'Narration'],
] as const;

type Header = {
  billNo: string;
  billDate: string;
  saleType: SaleType | null;
  isCash: boolean;
  customer: Customer | null;
  /** What's printed: the picked customer's name, or the stored one on a reopened bill. */
  custName: string;
  area: string;
  city: string;
  address: string;
  state: string;
  mobile: string;
  gstNo: string;
  location: string;
  interState: boolean;
  billDiscPct: string;
  billDiscAmt: string;
  /** The bill discount comes off the Total after GST; a bill brought back keeps its own way. */
  discAfterTax: boolean;
  /** A cash sale's Cash or Bank ledger. */
  cashAccount: string;
  narration: string;
};

type Entry = {
  item: Item | null;
  qty: string;
  /** Shown only when the company asks for it (Company Settings › Item Entry). */
  mrp: string;
  rate: string;
  discPct: string;
  discAmt: string;
  /** Which discount box was typed in; the other one is worked out from it. */
  discBy: 'pct' | 'amt';
  line: number | null;
  /** A serial-numbered item's pieces, ticked from those in stock; the quantity follows. */
  serials: string[];
};
const blankEntry = (): Entry => ({
  item: null,
  qty: fq(0),
  mrp: fa(0),
  rate: fa(0),
  discPct: '0.00',
  discAmt: fa(0),
  discBy: 'pct',
  line: null,
  serials: [],
});
export const num = (s: string) => Number(s) || 0;
/** Every state by name, for a walk-in customer's State. */
export const STATE_NAMES = [...new Set(Object.values(GST_STATES))].sort();
const nextNo = async (prefix?: string) =>
  (await unwrap(api.api.sales.next.$get({ query: prefix ? { prefix } : {} }))).billNo;

/** Everything a Sales Invoice screen does apart from its layout; null while it loads. */
export function useSalesBill({
  nav: NAV,
  start,
  onSaved,
  moreInOther = false,
  discAfterTax = false,
}: {
  nav: SaleNav;
  /** The box the cursor starts on. */
  start: (typeof HEADER)[number];
  /** Location (filled with the first godown), a cash sale's Cash / Bank A/c and a walk-in
   *  customer's State are kept inside Other Details (Food & Dairy, owner, 2026-12-24). */
  moreInOther?: boolean;
  /** New bills take their discount off the Total after GST (Food & Dairy, owner, 2026-12-25). */
  discAfterTax?: boolean;
  /** Shows the saved bill in the screen's own way, instead of the usual message. */
  onSaved?: (bill: { billNo: string; name: string; net: number; isNew: boolean }) => void;
}) {
  // Role Permissions: on a View only page nothing can be saved, changed or cancelled.
  const canEdit = useCanEdit();
  const once = useOnce();
  // A cancelled document is shown for reference only: no Save until New.
  const [shownCancelled, setShownCancelled] = useState(false);
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['book-me'], queryFn: () => unwrap(api.api.book.me.$get()) });
  const setup = useQuery({
    queryKey: ['sale-setup'],
    queryFn: () => unwrap(api.api.sales.setup.$get()),
    staleTime: 0,
    gcTime: 0,
  });
  const data = setup.data;

  const [h, setH] = useState<Header | null>(null);
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [entry, setEntry] = useState<Entry>(blankEntry);
  // Item Code or Item Name first, as the Admin set it in Company Settings.
  const codeFirst = () => preferences().itemEntry === 'code';
  const [byCode, setByCode] = useState(codeFirst);
  const showMrp = preferences().salesMrp ?? false;
  const [otherOpen, setOtherOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ saleType?: boolean; customer?: boolean }>({});
  const [saving, setSaving] = useState(false);
  const scans = useScans<Item>(saving);
  const [list, setList] = useState<ListRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  /** The bill last saved here, offered first by Sale Print. */
  const [lastSaved, setLastSaved] = useState('');
  const started = useRef(false);
  // Serial No. (2026-12-03): the item's serial numbers in stock, offered in each box below the
  // entry row; the boxes turn red when Add finds one empty.
  const [stock, setStock] = useState<SerialChoice[]>([]);
  const [serialError, setSerialError] = useState(false);
  // An Add waiting on the stock check (2026-12-03).
  const checking = useRef(false);

  const firstType = () => data?.saleTypes[0] ?? null;
  const blankHeader = (billNo: string): Header => ({
    billNo,
    billDate: defaultVoucherDate(me.data?.fyFrom, me.data?.fyTo),
    saleType: firstType(),
    isCash: true,
    customer: null,
    custName: '',
    area: '',
    city: '',
    address: '',
    state: '',
    mobile: '',
    gstNo: '',
    location: moreInOther ? (data?.godowns[0]?.name ?? '') : '',
    interState: false,
    billDiscPct: '0.00',
    billDiscAmt: fa(0),
    discAfterTax,
    cashAccount: data?.cashAccounts[0]?.code ?? '',
    narration: '',
  });

  useEffect(() => {
    if (!data || !me.data || started.current) return;
    started.current = true;
    void nextNo(firstType()?.prefix).then((no) => {
      setH(blankHeader(no));
      focusNav(NAV[start]!);
      if (!data.saleTypes.length) toast(sm.noSaleTypes, 'error');
    });
  }, [data, me.data]);

  if (!data || !me.data || !h) {
    return null;
  }

  const set = (patch: Partial<Header>) => setH((x) => ({ ...x!, ...patch }));
  const setE = (patch: Partial<Entry>) => setEntry((x) => ({ ...x, ...patch }));
  // The lookups show each item's Unit, GST % and Rate beside it.
  // Inactive items can't go on a new line (2026-11-14); old lines keep their stored name.
  const itemRefs = data.items
    .filter((i) => i.isActive)
    .map((i) => ({
      ...i,
      extra: [i.unit, `GST ${i.gstRate}%`, i.saleRate > 0 ? `₹${fa(i.saleRate)}` : '']
        .filter(Boolean)
        .join('  ·  '),
    }));
  const gstRateOf = (code: string) => data.items.find((i) => i.code === code)?.gstRate ?? 0;
  const totals = saleTotals(lines, num(h.billDiscPct), num(h.billDiscAmt), h.discAfterTax);
  // The entry row's discount: the box typed in wins, the other shows what it comes to.
  const disP = entry.discBy === 'pct' ? num(entry.discPct) : 0;
  const disA = entry.discBy === 'amt' ? num(entry.discAmt) : 0;
  const gross = num(entry.qty) * num(entry.rate);
  const shownPct =
    entry.discBy === 'pct' ? entry.discPct : gross > 0 ? f2((disA / gross) * 100) : '0.00';
  const shownAmt = entry.discBy === 'amt' ? entry.discAmt : fa(Math.round(gross * disP) / 100);
  /** Every piece of the item has a serial number of its own. */
  const bySerial = (it: Item | null) => !!(data.serialBilling && it?.serialNo && !it.isService);
  const serialMode = bySerial(entry.item);
  const piecesOf = (x: Entry) => Math.min(MOST_PIECES, Math.max(0, Math.floor(num(x.qty))));
  const pieces = piecesOf(entry);
  /** An entry's Serial No. boxes, one per piece. */
  const boxesOf = (x: Entry) => Array.from({ length: piecesOf(x) }, (_, k) => x.serials[k] ?? '');
  /** The item's serial numbers in stock in the bill's godown, less those already on the bill's
   *  other lines: what the Serial No. boxes offer. Sold ones never come back here. */
  const loadSerials = async (it: Item | null = entry.item, line = entry.line) => {
    if (!it) return;
    try {
      const rows = await unwrap(
        api.api.serials['in-stock'].$get({
          query: { item: it.code, ...(h.location.trim() ? { godown: h.location.trim() } : {}) },
        }),
      );
      const taken = new Set(lines.flatMap((l, i) => (i === line ? [] : (l.serials ?? []))));
      setStock(
        rows
          .filter((r) => !taken.has(r.serial))
          .map((r) => ({
            serial: r.serial,
            note: [r.godown, r.inKind === 'OP' ? 'Opening' : r.inRef].filter(Boolean).join(' · '),
          })),
      );
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };
  const entryLine = entry.item
    ? saleLine({
        itemCode: entry.item.code,
        itemName: entry.item.name,
        qty: num(entry.qty),
        rate: num(entry.rate),
        disP,
        disA,
        gstRate: entry.item.gstRate,
        interState: h.interState,
      })
    : null;
  const entryTax = entryLine ? entryLine.sgstA + entryLine.cgstA + entryLine.igstA : 0;

  /** Only a new bill renumbers; an existing one keeps the number it was saved under. */
  const onSaleType = async (t: SaleType) => {
    set({ saleType: t });
    setErrors((e) => ({ ...e, saleType: false }));
    if (editing === null) {
      const billNo = await nextNo(t.prefix);
      set({ billNo });
    }
    focusNav(after(NAV, 'saleType'));
  };

  /** A new State can change the supply type, so every line is recomputed. Blank counts as the
   *  company's own state. */
  const applyState = (state: string) => {
    const inter = isInterState(data.companyStateCode, stateCodeOfName(state));
    set({ state, interState: inter });
    setLines((ls) =>
      ls.map((l) => ({
        ...saleLine({
          ...l,
          disA: l.disP > 0 ? 0 : l.disA,
          gstRate: gstRateOf(l.itemCode),
          interState: inter,
        }),
        serials: l.serials,
      })),
    );
  };

  /** The address block comes from the ledger, the State too (else the state of its code). */
  const onCustomer = (c: Customer) => {
    set({
      customer: c,
      custName: c.name,
      address: c.address,
      city: c.city,
      mobile: c.mobile,
      gstNo: c.gstNo,
    });
    applyState(c.state.trim() || GST_STATES[c.stateCode] || '');
    setErrors((e) => ({ ...e, customer: false }));
    focusNav(after(NAV, 'customer'));
  };

  /** The rate an item starts at: its Sale Rate, or its MRP less GST where the MRP is shown. */
  const startRate = (it: Item) =>
    it.saleRate > 0 ? it.saleRate : showMrp ? mrpLessGst(it.mrp, it.gstRate) : 0;

  const onItem = (it: Item) => {
    setEntry((x) => ({
      ...x,
      item: it,
      mrp: fa(showMrp ? it.mrp : 0),
      rate: showMrp || num(x.rate) === 0 ? fa(startRate(it)) : x.rate,
      serials: x.item?.code === it.code ? x.serials : [],
    }));
    // A serial-numbered item fetches its serial numbers in stock for the boxes.
    if (bySerial(it)) void loadSerials(it, entry.line);
    focusNav(NAV.qty);
  };

  /** A new MRP works the Rate out again, from the GST Rate the item has. */
  const onMrp = (mrp: string) =>
    setE({
      mrp,
      ...(entry.item && num(mrp) > 0 ? { rate: fa(mrpLessGst(num(mrp), entry.item.gstRate)) } : {}),
    });

  /** What's wrong with selling `qty` of an item, counting the bill's other lines of it (not
   *  `except`): nothing if there's enough in stock, or if stock isn't checked. */
  const stockProblem = async (item: Item, qty: number, except: number | null) => {
    if (preferences().allowNegativeStock || bySerial(item) || item.isService) return null;
    const r = await unwrap(
      api.api.stock.check.$post({
        json: {
          lines: [
            ...lines
              .filter((l, i) => i !== except && l.itemCode === item.code)
              .map((l) => ({
                itemCode: l.itemCode,
                itemName: l.itemName,
                qty: l.qty,
                location: l.location,
              })),
            {
              itemCode: item.code,
              itemName: item.name,
              qty,
              location: h.location.trim() || null,
            },
          ],
          date: h.billDate || undefined,
          saleBillNo: editing ?? undefined,
        },
      }),
    );
    return r.message;
  };

  /** Puts the entry row (or what a scan makes of it) on the bill. True once it's there. */
  const addEntry = async (entry: Entry): Promise<boolean> => {
    if (checking.current) return false;
    if (!entry.item) {
      toast(sm.selectItemFirst, 'error');
      focusNav(NAV.item);
      return false;
    }
    if (num(entry.qty) <= 0) {
      toast(sm.qtyZero, 'error');
      focusNav(NAV.qty);
      return false;
    }
    // Serial No. (2026-12-03): one picked per piece, or the line isn't added.
    const boxes = boxesOf(entry);
    if (serialMode) {
      if (!Number.isInteger(num(entry.qty))) {
        toast(serialMessages.wholeQty(entry.item.name), 'error');
        focusNav(NAV.qty);
        return false;
      }
      const blank = boxes.findIndex((x) => !x);
      if (blank >= 0) {
        setSerialError(true);
        toast(
          serialMessages.missing(entry.item.name, boxes.filter((x) => !x).length, boxes.length),
          'error',
        );
        focusNav(serialNav(NAV.discAmt, 0));
        return false;
      }
    }
    // Stock in hand (user's request, 2026-12-03): unless Company Settings allows negative stock,
    // the line isn't added beyond it, counting the bill's other lines of the item. Serial pieces
    // are picked from stock already; services carry none.
    checking.current = true;
    try {
      const problem = await stockProblem(entry.item, num(entry.qty), entry.line);
      if (problem) {
        toast(problem, 'error');
        focusNav(NAV.qty);
        return false;
      }
    } catch (err) {
      toast(errorText(err), 'error');
      return false;
    } finally {
      checking.current = false;
    }
    const line: SaleLine = saleLine({
      itemCode: entry.item.code,
      itemName: entry.item.name,
      hsnNo: entry.item.hsnNo,
      unit: entry.item.unit,
      location: h.location.trim() || null,
      qty: num(entry.qty),
      rate: num(entry.rate),
      disP,
      disA,
      gstRate: entry.item.gstRate,
      interState: h.interState,
      mrp: num(entry.mrp) || undefined,
    });
    if (serialMode) line.serials = boxes;
    setLines((ls) =>
      entry.line !== null ? ls.map((l, i) => (i === entry.line ? line : l)) : [...ls, line],
    );
    setEntry(blankEntry());
    setSerialError(false);
    focusNav(NAV.item);
    return true;
  };
  const addLine = () => addEntry(entry);

  // ── Scanning (2026-12-26) ──
  /** A scanned item that needs the entry boxes: its Rate is missing, or its Serial No. What was
   *  being typed for another item goes on the bill first. */
  const toEntry = async (it: Item, serials: string[], todo: string): Promise<ScanResult> => {
    if (entry.item && num(entry.qty) > 0 && !(await addEntry(entry))) return null;
    const rate = startRate(it);
    const mrp = fa(showMrp ? it.mrp : 0);
    setEntry({ ...blankEntry(), item: it, qty: fq(1), mrp, rate: fa(rate), serials });
    setSerialError(false);
    if (bySerial(it)) void loadSerials(it, null);
    focusNav(rate > 0 ? serialNav(NAV.discAmt, 0) : NAV.rate);
    return { code: it.code, name: it.name, qty: 1, todo };
  };
  /** One more on a line that is on the bill already, at the line's own rate and discount. */
  const oneMore = (i: number, serial?: string): ScanResult => {
    const l = lines[i]!;
    const line: SaleLine = saleLine({
      ...l,
      qty: l.qty + 1,
      disA: l.disP > 0 ? 0 : l.disA,
      gstRate: gstRateOf(l.itemCode),
      interState: h.interState,
    });
    if (l.serials || serial) line.serials = [...(l.serials ?? []), ...(serial ? [serial] : [])];
    setLines((ls) => ls.map((x, k) => (k === i ? line : x)));
    return { code: l.itemCode, name: l.itemName, qty: line.qty };
  };
  const newLine = (it: Item, serial?: string): ScanResult => {
    const line: SaleLine = saleLine({
      itemCode: it.code,
      itemName: it.name,
      hsnNo: it.hsnNo,
      unit: it.unit,
      location: h.location.trim() || null,
      qty: 1,
      rate: startRate(it),
      disP: 0,
      disA: 0,
      gstRate: it.gstRate,
      interState: h.interState,
      mrp: showMrp ? it.mrp : undefined,
    });
    if (serial) line.serials = [serial];
    setLines((ls) => [...ls, line]);
    return { code: it.code, name: it.name, qty: 1 };
  };

  const scanItem = async (it: Item): Promise<ScanResult> => {
    if (!it.isActive) {
      toast(stockItemMessages.inactive(it.name), 'error');
      return null;
    }
    // It is in the entry boxes: one more there.
    if (entry.item?.code === it.code) {
      const qty = num(entry.qty) + 1;
      setE({ qty: fq(qty) });
      if (!serialMode) return { code: it.code, name: it.name, qty, todo: 'press Add' };
      focusNav(serialNav(NAV.discAmt, 0));
      return { code: it.code, name: it.name, qty, todo: 'scan its Serial No.' };
    }
    if (bySerial(it)) return toEntry(it, [], 'scan its Serial No.');
    const i = lines.findLastIndex((l, k) => l.itemCode === it.code && k !== entry.line);
    if (i < 0 && !(startRate(it) > 0)) return toEntry(it, [], 'enter the Rate');
    const problem = await stockProblem(it, i < 0 ? 1 : lines[i]!.qty + 1, i < 0 ? null : i);
    if (problem) {
      toast(problem, 'error');
      return null;
    }
    return i < 0 ? newLine(it) : oneMore(i);
  };

  /** A piece's own serial number: that piece goes on the bill. Undefined if it isn't in stock. */
  const scanSerial = async (code: string): Promise<ScanResult | undefined> => {
    const serial = cleanSerial(code);
    if ([...lines.flatMap((l) => l.serials ?? []), ...boxesOf(entry)].includes(serial)) {
      toast(serialMessages.repeated(serial), 'error');
      return null;
    }
    const [found] = await unwrap(api.api.serials['in-stock'].$get({ query: { serial } }));
    const it = found && data.items.find((i) => i.code === found.partCode);
    if (!it || !bySerial(it)) return undefined;
    const godown = h.location.trim();
    if (!it.isActive || (godown && found.godown && found.godown !== godown)) {
      const { inactive } = stockItemMessages;
      toast(it.isActive ? serialMessages.otherGodown(serial, godown) : inactive(it.name), 'error');
      return null;
    }
    const line = (rate: number) =>
      lines.findLastIndex(
        (l, k) =>
          l.itemCode === it.code &&
          k !== entry.line &&
          l.serials?.length === l.qty &&
          (!rate || l.rate === rate),
      );
    if (entry.item?.code !== it.code) {
      const i = line(0);
      if (i < 0 && !(startRate(it) > 0)) return toEntry(it, [serial], 'enter the Rate');
      return i < 0 ? newLine(it, serial) : oneMore(i, serial);
    }
    // Its item is in the entry boxes: the first empty one takes it, and the last one adds the line.
    const boxes = boxesOf(entry);
    const free = boxes.indexOf('');
    if (free < 0) boxes.push(serial);
    else boxes[free] = serial;
    const next = { ...entry, serials: boxes, qty: fq(boxes.length) };
    const left = boxes.filter((x) => !x).length;
    const result = { code: it.code, name: it.name, qty: boxes.length };
    if (left || entry.line !== null || !(num(entry.rate) > 0)) {
      setEntry(next);
      const todo = left
        ? `${left} Serial No. left`
        : `press ${entry.line === null ? 'Add' : 'Update'}`;
      return { ...result, todo };
    }
    // A single piece without a discount joins the item's line at the same rate.
    const i = boxes.length === 1 && !disP && !disA ? line(num(entry.rate)) : -1;
    if (i < 0) return (await addEntry(next)) ? result : null;
    setEntry(blankEntry());
    focusNav(NAV.item);
    return oneMore(i, serial);
  };
  scans.work.current = async (job) => {
    if ('item' in job) return scanItem(job.item);
    const it = itemOfScan(data.items, job.scanned);
    if (it) return scanItem(it);
    const piece = data.serialBilling ? await scanSerial(job.scanned) : undefined;
    return piece === undefined ? 'unknown' : piece;
  };

  const editLine = (i: number) => {
    const l = lines[i]!;
    const it = data.items.find((x) => x.code === l.itemCode) ?? {
      code: l.itemCode,
      name: l.itemName,
      unit: l.unit,
      hsnNo: l.hsnNo,
      gstRate: l.sgstP + l.cgstP + l.igstP,
      saleRate: 0,
      mrp: 0,
      barcode: '',
      isActive: false,
      serialNo: (l.serials?.length ?? 0) > 0,
      isService: false,
    };
    setEntry({
      item: it,
      qty: fq(l.qty),
      mrp: fa(l.mrp ?? 0),
      rate: fa(l.rate),
      discPct: f2(l.disP),
      discAmt: fa(l.disA),
      discBy: l.disP > 0 ? 'pct' : 'amt',
      line: i,
      serials: l.serials ?? [],
    });
    setSerialError(false);
    if (bySerial(it)) void loadSerials(it, i);
    focusNav(NAV.qty);
  };

  /** A quantity typed over in the table (2026-12-26), if the stock allows it. Everything else on
   *  the line stays. */
  const lineQty: LineQty<SaleLine> = {
    of: (l) => ({ name: l.itemName, qty: l.qty }),
    can: (l) =>
      !l.serials?.length && !bySerial(data.items.find((x) => x.code === l.itemCode) ?? null),
    set: (i, qty) =>
      void (async () => {
        const l = lines[i]!;
        const it = data.items.find((x) => x.code === l.itemCode);
        const problem = it && qty > l.qty ? await stockProblem(it, qty, i) : null;
        if (problem) return toast(problem, 'error');
        setLines((ls) =>
          ls.map((x, k) =>
            k === i
              ? saleLine({
                  ...x,
                  qty,
                  disA: x.disP > 0 ? 0 : x.disA,
                  gstRate: x.sgstP + x.cgstP + x.igstP,
                  interState: h.interState,
                })
              : x,
          ),
        );
        if (entry.line === i) setE({ qty: fq(qty) });
      })().catch((err: unknown) => toast(errorText(err), 'error')),
  };

  const removeLine = (i: number) => {
    setLines((ls) => ls.filter((_, k) => k !== i));
    if (entry.line === i) setE({ line: null });
    // The line being edited moved up with the rest; Update must still change that one.
    else if (entry.line !== null && entry.line > i) setE({ line: entry.line - 1 });
  };

  const newBill = async () => {
    setShownCancelled(false);
    const billNo = await nextNo(firstType()?.prefix);
    // Masters added meanwhile (another tab) show up on the fresh bill.
    void setup.refetch();
    setH(blankHeader(billNo));
    setLines([]);
    scans.clear();
    setEditing(null);
    setErrors({});
    setByCode(codeFirst());
    setEntry(blankEntry());
    focusNav(NAV[start]!);
  };

  const save = async () => {
    // The form's validators: Sale Type and the customer turn red.
    const e = { saleType: !h.saleType, customer: !h.custName.trim() };
    setErrors(e);
    // The message too, not just the red box (MDA's text was hidden: Q-22).
    if (e.saleType) toast(sm.saleTypeRequired, 'error');
    else if (e.customer) toast(sm.customerRequired, 'error');
    if (e.saleType || e.customer || saving) return;
    setSaving(true);
    const body = {
      billNo: h.billNo,
      billDate: h.billDate,
      saleType: h.saleType?.name ?? null,
      isCash: h.isCash,
      custCode: h.customer?.code ?? null,
      custName: h.custName,
      address: h.address,
      area: h.area,
      city: h.city,
      state: h.state,
      stateCode: stateCodeOfName(h.state) || null,
      mobile: h.mobile,
      gstNo: h.gstNo,
      location: h.location,
      billDiscPct: num(h.billDiscPct),
      billDiscAmt: num(h.billDiscAmt),
      discAfterTax: h.discAfterTax,
      interState: h.interState,
      cashAccount: h.isCash ? h.cashAccount || null : null,
      narration: h.narration,
      lines: lines.map((l) => ({
        itemCode: l.itemCode,
        itemName: l.itemName,
        hsnNo: l.hsnNo,
        unit: l.unit,
        // The bill's Location applies to every line (MDA stamped it as each line was added).
        location: h.location.trim() || null,
        qty: l.qty,
        rate: l.rate,
        disP: l.disP,
        disA: l.disA,
        gstRate: l.sgstP + l.cgstP + l.igstP,
        mrp: l.mrp,
        ...(l.serials?.length ? { serials: l.serials } : {}),
      })),
    };
    try {
      if (editing === null) await unwrap(api.api.sales.$post({ json: body }));
      else await unwrap(api.api.sales.$put({ json: body }));
      const isNew = editing === null;
      if (onSaved) onSaved({ billNo: h.billNo, name: h.custName, net: totals.net, isNew });
      else toast(isNew ? sm.saved(h.billNo, totals.net) : sm.updated(h.billNo));
      setLastSaved(h.billNo);
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await newBill();
    } catch (err) {
      toast(errorText(err), 'error');
      // The number was taken meanwhile (another user or tab): take the next free one, so the
      // message's "Save again" works.
      if (editing === null && numberTaken(err)) {
        const billNo = await nextNo(h.billNo.replace(/\d+$/, '') || undefined).catch(() => '');
        if (billNo) setH((x) => (x ? { ...x, billNo } : x));
      }
    }
    setSaving(false);
  };

  const showAll = async () => {
    try {
      setList(await unwrap(api.api.sales.$get()));
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; only its number moves up when the last one is gone. */
  const afterDelete = async (gone: string[]) => {
    const rows = await unwrap(api.api.sales.$get());
    setList((was) => (was ? rows : was));
    if (gone.includes(lastSaved)) setLastSaved('');
    const saved = editing !== null || shownCancelled;
    if (saved && gone.includes(h.billNo)) return newBill();
    if (saved) return;
    const billNo = await nextNo(h.saleType?.prefix);
    setH((x) => (x ? { ...x, billNo } : x));
  };

  const loadBill = async (billNo: string) => {
    setList(null);
    const { bill } = await unwrap(api.api.sales.bill.$get({ query: { no: billNo } }));
    if (!bill) return;
    const cancelled = bill.status === 'Cancelled';
    setH({
      billNo: bill.billNo,
      billDate: bill.billDate,
      saleType: data.saleTypes.find((t) => t.name === bill.saleType) ?? null,
      isCash: bill.payMode !== 'Credit',
      // A customer no longer listed (inactive, or moved) keeps its link (MDA dropped it: Q-53).
      customer:
        data.customers.find((c) => c.code === bill.custCode) ??
        (bill.custCode
          ? {
              code: bill.custCode,
              name: bill.custName,
              address: bill.address,
              city: bill.city,
              state: bill.state,
              stateCode: stateCodeOfName(bill.state),
              mobile: bill.mobile,
              gstNo: bill.gstNo,
            }
          : null),
      custName: bill.custName,
      area: bill.area,
      city: bill.city,
      address: bill.address,
      state: bill.state,
      mobile: bill.mobile,
      gstNo: bill.gstNo,
      location: bill.location,
      interState: bill.isInterState,
      billDiscPct: f2(bill.billDiscPct),
      billDiscAmt: fa(bill.billDiscAmt),
      discAfterTax: bill.discAfterTax,
      cashAccount: bill.cashAccount,
      narration: bill.narration,
    });
    setLines(bill.lines);
    scans.clear();
    setEditing(cancelled ? null : bill.billNo);
    setShownCancelled(cancelled);
    setErrors({});
    setEntry(blankEntry());
    if (cancelled) toast(sm.shownCancelled(bill.billNo), 'error');
  };

  const cancelBill = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await unwrap(api.api.sales.cancel.$post({ json: { billNo: editing } }));
      toast(sm.cancelled(h.billNo));
      setConfirm(false);
      await newBill();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setConfirm(false);
    setSaving(false);
  };

  // Filled boxes in the popup, shown on its button so nothing there goes unseen.
  // Not the Location and the Cash / Bank A/c: they fill themselves.
  const otherCount =
    OTHER.filter(([k]) => h[k].trim()).length + (moreInOther && !h.customer && h.state ? 1 : 0);
  /** The popup's boxes, in Enter order. */
  const otherIds = [
    ...(moreInOther
      ? [
          'si-location',
          ...(h.isCash ? ['si-cashAccount'] : []),
          ...(h.customer ? [] : ['si-state']),
        ]
      : []),
    ...OTHER.map(([k]) => `si-${k}`),
  ];
  const openOther = () => {
    setOtherOpen(true);
    // The cursor starts on the popup's first box.
    setTimeout(() => document.getElementById(otherIds[0]!)?.focus(), 50);
  };
  const closeOther = () => {
    setOtherOpen(false);
    focusNav(NAV.item);
  };

  return {
    canEdit,
    once,
    shownCancelled,
    fyFrom: me.data.fyFrom,
    fyTo: me.data.fyTo,
    data,
    setup,
    h,
    set,
    lines,
    entry,
    setE,
    byCode,
    setByCode,
    errors,
    setErrors,
    editing,
    saving,
    list,
    setList,
    confirm,
    setConfirm,
    printOpen,
    setPrintOpen,
    lastSaved,
    otherOpen,
    setOtherOpen,
    otherCount,
    otherIds,
    moreInOther,
    openOther,
    closeOther,
    stock,
    serialError,
    serialMode,
    pieces,
    itemRefs,
    totals,
    entryLine,
    entryTax,
    shownPct,
    shownAmt,
    applyState,
    onSaleType,
    onCustomer,
    onItem,
    showMrp,
    onMrp,
    /** Each line's MRP for the table, where the company shows it. */
    mrpOfLine: showMrp ? (l: SaleLine) => l.mrp ?? 0 : undefined,
    scans,
    /** Enter in the item box: a barcode typed there goes on the bill like a scanned one. */
    onBarcode: (text: string, found: number) => scans.typed(data.items, text, found),
    addLine,
    editLine,
    lineQty,
    removeLine,
    newBill,
    save,
    showAll,
    loadBill,
    afterDelete,
    cancelBill,
  };
}
export type SalesBill = NonNullable<ReturnType<typeof useSalesBill>>;

/** A plain text box of the header or of Other Details. */
export function SaleText({
  s: { h, set },
  id,
  nav,
}: {
  s: SalesBill;
  id: 'area' | 'city' | 'address' | 'mobile' | 'gstNo' | 'location' | 'narration';
  nav?: number;
}) {
  return (
    <input
      id={`si-${id}`}
      data-nav={nav}
      value={h[id]}
      autoComplete="off"
      onChange={(e) => set({ [id]: e.target.value })}
      className={boxClass()}
    />
  );
}

/** A cash sale's Cash or Bank ledger. */
export const CashAccountBox = ({ s: { h, set, data } }: { s: SalesBill }) => (
  <select
    id="si-cashAccount"
    value={h.cashAccount}
    onChange={(e) => set({ cashAccount: e.target.value })}
    className={`${boxClass()} cursor-pointer`}
  >
    {!data.cashAccounts.length && <option value="">Cash</option>}
    {data.cashAccounts.map((a) => (
      <option key={a.code} value={a.code}>
        {a.name}
      </option>
    ))}
  </select>
);

/** The popups every Sales Invoice screen opens: print, Other Details, all sales, cancel. */
export function SalesPopups({ s }: { s: SalesBill }) {
  const { h, editing, lastSaved, saving, list, setList, confirm, setConfirm } = s;
  const { printOpen, setPrintOpen, otherOpen, setOtherOpen, closeOther, loadBill, cancelBill } = s;
  const { afterDelete } = s;
  const { otherIds, moreInOther, data } = s;
  return (
    <>
      <PrintInvoice
        kind="sale"
        open={printOpen}
        defaultNo={editing ?? lastSaved}
        onDone={() => setPrintOpen(false)}
      />
      <NewBarcode
        scans={s.scans}
        items={s.itemRefs}
        refetch={async () => (await s.setup.refetch()).data?.items}
        note={
          data.serialBilling && data.items.some((i) => i.serialNo)
            ? 'If this is a serial number, it is not in stock.'
            : undefined
        }
      />
      <Dialog
        open={otherOpen}
        onClose={() => setOtherOpen(false)}
        title={['Other', 'Details']}
        className="w-[560px]"
      >
        <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-[14px]">
          <div
            className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 max-sm:grid-cols-1"
            // Enter walks the boxes; on the last one it closes and goes to the item.
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey) return;
              const i = otherIds.indexOf((e.target as HTMLElement).id);
              if (i < 0) return;
              e.preventDefault();
              if (i < otherIds.length - 1) document.getElementById(otherIds[i + 1]!)?.focus();
              else closeOther();
            }}
          >
            {moreInOther && (
              <>
                <Cell id="si-location" label="Location">
                  {data.godowns.length ? (
                    <GodownSelect
                      id="si-location"
                      value={h.location}
                      godowns={data.godowns}
                      onChange={(location) => s.set({ location })}
                    />
                  ) : (
                    <SaleText s={s} id="location" />
                  )}
                </Cell>
                {h.isCash && (
                  <Cell id="si-cashAccount" label="Cash / Bank A/c">
                    <CashAccountBox s={s} />
                  </Cell>
                )}
                {/* A picked customer's State comes from the ledger; a walk-in customer's is chosen
                    here. It decides CGST + SGST or IGST. */}
                {!h.customer && (
                  <Cell id="si-state" label="State">
                    <select
                      id="si-state"
                      value={h.state}
                      onChange={(e) => s.applyState(e.target.value)}
                      className={`${boxClass()} cursor-pointer`}
                    >
                      <option value="">Own state</option>
                      {STATE_NAMES.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </Cell>
                )}
              </>
            )}
            {OTHER.map(([k, label]) => (
              <Cell
                key={k}
                id={`si-${k}`}
                label={label}
                className={k === 'address' ? 'col-span-2 max-sm:col-span-1' : undefined}
              >
                <SaleText s={s} id={k} />
              </Cell>
            ))}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={closeOther}
              className="flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
            >
              Done
            </button>
          </div>
        </div>
      </Dialog>
      <SaleList
        open={!!list}
        rows={list ?? []}
        onPick={(r) =>
          void loadBill(r.billNo).catch((err: unknown) => toast(errorText(err), 'error'))
        }
        onClose={() => setList(null)}
        onDeleted={afterDelete}
      />
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Sale']}
        text={sm.cancelConfirm(h.billNo)}
        confirmLabel="Cancel bill"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void cancelBill()}
        busy={saving}
      />
    </>
  );
}
