// The Purchase Invoice's working parts, shared by every look of the screen (split out of
// PurchaseInvoiceScreen.tsx on 2026-12-24, unchanged): the bill being typed, its sums, Add, Save,
// reopening and cancelling, and the popups. The layouts are PurchaseInvoiceScreen.tsx (the usual
// one) and food/FoodPurchaseInvoice.tsx. A change here reaches both.
//
// Every figure is worked out as you type with MDA's own maths (@qi/core purcLine / purcTotals); the
// server works it out again on save. The State beside the supplier decides CGST + SGST or IGST: it
// shows the supplier's ledger State and cannot be edited on the bill (user's request, 2026-11-09).
//
// Changed from MDA at the user's request (2026-10-11): one Location for the whole bill sits in
// the header; Order No./Date/Type, Goods Rec No, Rec. Date, Narration and Transporter moved into
// the optional "Other Details" popup.
//
// Kept as MDA has it: Enter walks the fields in order, starting on Supply With; picking an item
// jumps to Quantity; Add returns to the item. After the supplier, Enter reaches Other Details
// (Enter opens it, Enter walks its boxes, the last one closes it and goes to the item).
// Supply With, No., Location, the supplier and at least one item are compulsory (2026-11-09).
// Item Name or Item Code comes first, in the boxes and the grid, as Company Settings says.
// A cancelled bill opens for reference only and its Save collides with its own number (Q-50).

import {
  GST_STATES,
  cleanSerial,
  f2,
  billChecks,
  billNameKey,
  gstOfLine,
  isInterState,
  itemOfScan,
  mrpLessGst,
  purchaseLineOf,
  purcLine,
  purcAutoRound,
  purcTotals,
  purchaseMessages as pm,
  serialMessages,
  stateCodeOfName,
  stockItemMessages,
  type PurcLine,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useCanEdit } from '../../access.tsx';
import { api, unwrap, type OkBody } from '../../api.ts';
import { ConfirmDelete, Dialog } from '../../components/Dialog.tsx';
import { MOST_PIECES, serialNav } from '../../components/Serials.tsx';
import { toast, whenToastClosed } from '../../components/Toast.tsx';
import { fa, fq } from '../../format.ts';
import { preferences } from '../../prefs.ts';
import { DateBox, defaultVoucherDate, errorText, numberTaken } from '../vouchers/shared.tsx';
import { PrintInvoice } from './print.tsx';
import { billFileProblem } from '../../lib/bill-file.ts';
import { InvoicePopups, useInvoiceImport } from './invoiceImport.tsx';
import { PurchaseList } from './PurchaseList.tsx';
import { ScanPopups, useScans, type ScanResult } from './scan.tsx';
import { Cell, GodownSelect, boxClass, dmy, focusNav, useOnce, type LineQty } from './shared.tsx';

type Setup = OkBody<Awaited<ReturnType<typeof api.api.purchases.setup.$get>>>;
export type Supplier = Setup['suppliers'][number];
export type Item = Setup['items'][number];
export type Godown = Setup['godowns'][number];
type ListRow = OkBody<Awaited<ReturnType<typeof api.api.purchases.$get>>>[number];

/** Each box's place in the Enter order. A screen brings its own, in the order it draws them,
 *  without the boxes it keeps inside Other Details. */
export type PurchaseNav = Record<
  'billDate' | 'supplier' | 'other' | 'item' | 'qty' | 'rate' | 'discPct' | 'discAmt' | 'add',
  number
> &
  Partial<Record<'supplyWith' | 'suppInvNo' | 'suppInvDate' | 'location' | 'mrp', number>>;
const HEADER = [
  'billDate',
  'supplyWith',
  'suppInvNo',
  'suppInvDate',
  'location',
  'supplier',
  'other',
] as const;

/** The next header box after `from` in this screen's own Enter order. */
const after = (nav: PurchaseNav, from: (typeof HEADER)[number]) =>
  Math.min(...HEADER.map((k) => nav[k] ?? 0).filter((n) => n > nav[from]!));

/** A supplier's State as the bill shows it: the ledger's State, else the state of its code. */
const stateOf = (s: Supplier) => s.state.trim() || GST_STATES[s.stateCode] || '';

export type Header = {
  billNo: string;
  billDate: string;
  supplyWith: string;
  suppInvNo: string;
  suppInvDate: string;
  orderNo: string;
  orderDate: string;
  orderType: string;
  goodsRecNo: string;
  recDate: string;
  transporter: string;
  narration: string;
  location: string;
  supplier: Supplier | null;
  state: string;
  interState: boolean;
  /** The supplier's discount on the whole bill, off the Total after GST (2026-12-25). */
  billDiscPct: string;
  billDiscAmt: string;
  /** Added straight to the net, without GST. */
  freight: string;
  /** A Round Off typed in, and the amount it was typed for: once the bill comes to another
   *  amount it is worked out again. Null while it fills itself. */
  roundOff: { value: number; of: number } | null;
};

type Entry = {
  item: Item | null;
  qty: string;
  /** Shown when Company Settings says so (2026-12-26); it stays on this bill. */
  mrp: string;
  rate: string;
  discPct: string;
  discAmt: string;
  /** Which discount box was typed in; the other one is worked out from it. */
  discBy: 'pct' | 'amt';
  /** Up to four description lines for this item; a serial-numbered item's serial numbers, one
   *  per piece (2026-12-02). */
  desc: string[];
  /** Index being re-edited, null when adding. */
  line: number | null;
};
const blankEntry = (): Entry => ({
  item: null,
  qty: fq(0),
  mrp: fa(0),
  rate: fa(0),
  discPct: '0.00',
  discAmt: fa(0),
  discBy: 'pct',
  desc: ['', '', '', ''],
  line: null,
});
export const num = (s: string) => Number(s) || 0;
/** The Other Details popup's boxes, in Enter order. */
const OTHER_IDS = [
  'pi-orderNo',
  'pi-orderDate',
  'pi-orderType',
  'pi-goodsRecNo',
  'pi-recDate',
  'pi-transporter',
  'pi-narration',
];

/** The boxes that come first in it on a screen that keeps them there. */
const OTHER_FIRST = ['pi-supplyWith', 'pi-suppInvNo', 'pi-suppInvDate', 'pi-location'];

/** The header boxes Save insists on (with at least one item). */
export type MustFill = 'supplyWith' | 'suppInvNo' | 'location' | 'supplier';

/** Everything a Purchase Invoice screen does apart from its layout; null while it loads. */
export function usePurchaseBill({
  nav: NAV,
  start,
  onSaved,
  moreInOther = false,
  wholeBill = false,
}: {
  nav: PurchaseNav;
  /** The box the cursor starts on. */
  start: (typeof HEADER)[number];
  /** Supply With, No., Date and Location are kept inside Other Details (Food & Dairy, owner,
   *  2026-12-24). Location is then filled with the first godown and can be left blank; the other
   *  two compulsory ones stay so, and Save opens Other Details at an empty one. */
  moreInOther?: boolean;
  /** The screen has the bill's discount and Round Off boxes (Food & Dairy, owner, 2026-12-25).
   *  The Round Off then takes the whole bill, freight counted, to the rupee until it is typed. */
  wholeBill?: boolean;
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
    queryKey: ['purchase-setup'],
    queryFn: () => unwrap(api.api.purchases.setup.$get()),
    // The next bill number and the masters are read fresh each time the page opens (`_load`).
    staleTime: 0,
    gcTime: 0,
  });
  const data = setup.data;

  const blankHeader = (billNo: string): Header => ({
    billNo,
    billDate: defaultVoucherDate(me.data?.fyFrom, me.data?.fyTo),
    supplyWith: '',
    suppInvNo: '',
    suppInvDate: '',
    orderNo: '',
    orderDate: '',
    orderType: '',
    goodsRecNo: '',
    recDate: '',
    transporter: '',
    narration: '',
    location: moreInOther ? (data?.godowns[0]?.name ?? '') : '',
    supplier: null,
    state: '',
    interState: false,
    billDiscPct: '0.00',
    billDiscAmt: fa(0),
    freight: fa(0),
    roundOff: null,
  });

  const [h, setH] = useState<Header | null>(null);
  const [lines, setLines] = useState<PurcLine[]>([]);
  const [entry, setEntry] = useState<Entry>(blankEntry);
  // Item Code or Item Name first, as the Admin set it in Company Settings.
  const codeFirst = () => preferences().itemEntry === 'code';
  const [byCode, setByCode] = useState(codeFirst);
  /** Show MRP in Purchase Invoice (Company Settings, 2026-12-26). */
  const showMrp = preferences().purchaseMrp ?? false;
  const [editing, setEditing] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<MustFill, boolean>>>({});
  const [saving, setSaving] = useState(false);
  const scans = useScans<Item>(saving);
  /** Select Invoice (2026-12-26): the supplier's own bill, read from its file. */
  const imports = useInvoiceImport<Item>();
  /** The GST a supplier's bill has for an item, by Item Code, while that bill is being entered. */
  const [billGst, setBillGst] = useState<Record<string, number>>({});
  const [list, setList] = useState<ListRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  /** The bill last saved here, offered first by Purchase Print. */
  const [lastSaved, setLastSaved] = useState('');
  const [otherOpen, setOtherOpen] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  /** Add was pressed with serial boxes empty: they turn red (2026-12-03). */
  const [serialError, setSerialError] = useState(false);
  const started = useRef(false);

  // First load: a fresh bill, the cursor on Supply With, and MDA's warning when there's no
  // supplier to buy from.
  useEffect(() => {
    if (!data || !me.data || started.current) return;
    started.current = true;
    setH(blankHeader(data.billNo));
    focusNav(NAV[start]!);
    if (!data.suppliers.length) toast(pm.noSuppliers, 'error');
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
      extra: [i.unit, `GST ${i.gstRate}%`, i.purRate > 0 ? `₹${fa(i.purRate)}` : '']
        .filter(Boolean)
        .join('  ·  '),
    }));
  const gstRateOf = (code: string) =>
    billGst[code] ?? data.items.find((i) => i.code === code)?.gstRate ?? 0;
  /** What the bill comes to before its round off, and the round off it fills in by itself:
   *  undefined where the usual rule does it (the goods rounded, the freight on top). */
  const rounding = (ls: PurcLine[], b: Pick<Header, 'freight' | 'billDiscPct' | 'billDiscAmt'>) => {
    const x = { billDiscPct: num(b.billDiscPct), billDiscAmt: num(b.billDiscAmt) };
    const of = purcTotals(ls, num(b.freight), { ...x, roundOff: 0 }).net;
    return { x, of, auto: wholeBill ? purcAutoRound(ls, num(b.freight), x) : undefined };
  };
  const { x: discounts, of: beforeRound, auto: autoRound } = rounding(lines, h);
  const typedRound = h.roundOff && h.roundOff.of === beforeRound ? h.roundOff.value : null;
  const roundOff = typedRound ?? autoRound;
  const totals = purcTotals(lines, num(h.freight), { ...discounts, roundOff });
  /** A Round Off typed in; null puts it back to filling itself. */
  const setRoundOff = (value: number | null) =>
    set({ roundOff: value === null ? null : { value, of: beforeRound } });

  // The entry row's discount: the box typed in wins, the other shows what it comes to.
  const disP = entry.discBy === 'pct' ? num(entry.discPct) : 0;
  const disA = entry.discBy === 'amt' ? num(entry.discAmt) : 0;
  const gross = num(entry.qty) * num(entry.rate);
  const shownPct =
    entry.discBy === 'pct' ? entry.discPct : gross > 0 ? f2((disA / gross) * 100) : '0.00';
  const shownAmt = entry.discBy === 'amt' ? entry.discAmt : fa(Math.round(gross * disP) / 100);
  const descCount = entry.desc.filter((d) => d.trim()).length;
  // Serial No. (2026-12-02): a serial-numbered item's description lines are its serial numbers,
  // as many as the quantity.
  const bySerial = (it: Item | null) => !!(data.serialBilling && it?.serialNo && !it.isService);
  const serialMode = bySerial(entry.item);
  const pieces = Math.min(MOST_PIECES, Math.max(0, Math.floor(num(entry.qty))));

  // The entry row's Tax and Amount, as typed.
  const entryLine = entry.item
    ? purcLine({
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

  /** A new State can change the tax split, so every line is recomputed with the item master's
   *  current rate (`_onSupplierChanged` → `_recomputeAllLines`). Blank counts as the company's
   *  own state. */
  const applyState = (state: string, supplier: Supplier | null) => {
    const inter = isInterState(data.companyStateCode, stateCodeOfName(state));
    set({ supplier, state, interState: inter });
    setLines((ls) =>
      ls.map((l) =>
        purcLine({
          ...l,
          disA: l.disP > 0 ? 0 : l.disA,
          gstRate: gstRateOf(l.itemCode),
          interState: inter,
          desc: l.desc,
        }),
      ),
    );
  };

  const onSupplier = (s: Supplier) => {
    applyState(stateOf(s), s);
    setErrors((e) => ({ ...e, supplier: false }));
    focusNav(after(NAV, 'supplier'));
  };

  /** The rate an item starts at: its Purchase Rate, or its MRP less GST where the MRP is shown. */
  const startRate = (it: Item) =>
    it.purRate > 0 ? it.purRate : showMrp ? mrpLessGst(it.mrp, gstRateOf(it.code)) : 0;

  const onItem = (it: Item) => {
    // The purchase rate travels with the item and fills an empty Rate.
    setEntry((x) => ({
      ...x,
      item: it,
      mrp: fa(showMrp ? it.mrp : 0),
      rate: showMrp || num(x.rate) === 0 ? fa(startRate(it)) : x.rate,
    }));
    focusNav(NAV.qty);
  };

  /** A new MRP works the Rate out again, from the GST Rate the item has. */
  const onMrp = (mrp: string) =>
    setE({
      mrp,
      ...(entry.item && num(mrp) > 0 ? { rate: fa(mrpLessGst(num(mrp), entry.item.gstRate)) } : {}),
    });

  const clearEntry = () => {
    setEntry(blankEntry());
    setSerialError(false);
  };

  /** Puts the entry row on the bill. True once it's there. */
  const addLine = (): boolean => {
    const stop = (message: string, at: number) => {
      toast(message, 'error');
      focusNav(at);
      return false;
    };
    if (!entry.item) {
      return stop(pm.selectItemFirst, NAV.item);
    }
    if (num(entry.qty) <= 0) {
      return stop(pm.qtyZero, NAV.qty);
    }
    if (!h.supplier) {
      return stop(pm.supplierFirst, NAV.supplier);
    }
    // Serial No. (2026-12-03): every box below the entry row filled, none twice, or the line
    // isn't added and the first empty box gets the cursor.
    const boxes = Array.from({ length: pieces }, (_, k) => cleanSerial(entry.desc[k] ?? ''));
    const serials = boxes.filter(Boolean);
    if (serialMode) {
      if (!Number.isInteger(num(entry.qty))) {
        return stop(serialMessages.wholeQty(entry.item.name), NAV.qty);
      }
      const blank = boxes.findIndex((x) => !x);
      if (blank >= 0) {
        setSerialError(true);
        const left = pieces - serials.length;
        return stop(
          serialMessages.missing(entry.item.name, left, pieces),
          serialNav(NAV.discAmt, 0),
        );
      }
      const onOther = new Set(
        lines.flatMap((l, i) => (i === entry.line ? [] : (l.desc ?? []).map(cleanSerial))),
      );
      const twice = serials.find((x, k) => onOther.has(x) || serials.indexOf(x) !== k);
      if (twice) {
        setSerialError(true);
        return stop(serialMessages.repeated(twice), serialNav(NAV.discAmt, 0));
      }
    }
    const line = purcLine({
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
      desc: serialMode
        ? serials
        : descCount
          ? entry.desc.slice(0, 4).map((d) => d.trim())
          : undefined,
      mrp: num(entry.mrp) || undefined,
    });
    setLines((ls) =>
      entry.line !== null ? ls.map((l, i) => (i === entry.line ? line : l)) : [...ls, line],
    );
    clearEntry();
    focusNav(NAV.item);
    return true;
  };

  // ── Scanning (2026-12-26) ──
  const scanItem = (it: Item): ScanResult => {
    const { code, name } = it;
    if (!it.isActive) {
      toast(stockItemMessages.inactive(name), 'error');
      return null;
    }
    // As for Add: the supplier's State decides the line's tax.
    if (!h.supplier) {
      toast(pm.supplierFirst, 'error');
      focusNav(NAV.supplier);
      return null;
    }
    // It is in the entry boxes: one more there.
    if (entry.item?.code === code) {
      const qty = num(entry.qty) + 1;
      setE({ qty: fq(qty) });
      if (!serialMode) return { code, name, qty, todo: 'press Add' };
      focusNav(serialNav(NAV.discAmt, 0));
      return { code, name, qty, todo: 'scan its Serial No.' };
    }
    const i = lines.findLastIndex((l, k) => l.itemCode === code && k !== entry.line);
    const rate = startRate(it);
    if (bySerial(it) || (i < 0 && !(rate > 0))) {
      // It needs the entry boxes: for its serial numbers, or its missing Rate. What was being
      // typed for another item goes on the bill first.
      if (entry.item && num(entry.qty) > 0 && !addLine()) return null;
      const mrp = fa(showMrp ? it.mrp : 0);
      setEntry({ ...blankEntry(), item: it, qty: fq(1), mrp, rate: fa(rate) });
      setSerialError(false);
      focusNav(rate > 0 ? serialNav(NAV.discAmt, 0) : NAV.rate);
      const todo = rate > 0 ? 'scan its Serial No.' : 'enter the Rate';
      return { code, name, qty: 1, todo, atBoxes: !(rate > 0) };
    }
    const was = i < 0 ? null : lines[i]!;
    const line = purcLine({
      ...(was ?? {
        itemCode: code,
        itemName: name,
        hsnNo: it.hsnNo,
        unit: it.unit,
        location: h.location.trim() || null,
        rate,
        disP: 0,
        mrp: showMrp ? it.mrp : undefined,
      }),
      qty: (was?.qty ?? 0) + 1,
      disA: was && !(was.disP > 0) ? was.disA : 0,
      gstRate: gstRateOf(code),
      interState: h.interState,
      desc: was?.desc,
    });
    setLines((ls) => (was ? ls.map((l, k) => (k === i ? line : l)) : [...ls, line]));
    return { code, name, qty: line.qty };
  };

  /** A new piece's serial number, for the item in the entry boxes: into the first empty box, or
   *  one piece more. */
  const scanSerial = async (code: string): Promise<ScanResult> => {
    const it = entry.item!;
    const serial = cleanSerial(code);
    const boxes = Array.from({ length: pieces }, (_, k) => cleanSerial(entry.desc[k] ?? ''));
    const onOther = lines.flatMap((l, i) => (i === entry.line ? [] : (l.desc ?? [])));
    if ([...onOther.map(cleanSerial), ...boxes].includes(serial)) {
      toast(serialMessages.repeated(serial), 'error');
      return null;
    }
    const known = await unwrap(api.api.serials['in-stock'].$get({ query: { serial } }));
    if (known.length && editing === null) {
      toast(serialMessages.exists(serial), 'error');
      return null;
    }
    const free = boxes.indexOf('');
    if (free < 0) boxes.push(serial);
    else boxes[free] = serial;
    setE({ desc: boxes, qty: fq(boxes.length) });
    setSerialError(false);
    const left = boxes.filter((x) => !x).length;
    if (!left) focusNav(NAV.add);
    const todo = left
      ? `${left} Serial No. left`
      : `press ${entry.line === null ? 'Add' : 'Update'}`;
    return { code: it.code, name: it.name, qty: boxes.length, todo };
  };
  scans.work.current = async (job) => {
    if ('item' in job) return scanItem(job.item);
    const it = itemOfScan(data.items, job.scanned);
    if (it) return scanItem(it);
    return serialMode ? scanSerial(job.scanned) : 'unknown';
  };

  // ── Select Invoice (2026-12-26) ──
  imports.work.current = ({ reading, codes }, items) => {
    const pairs = reading.lines.flatMap((bill) => {
      const item = items.find((i) => i.code === codes[billNameKey(bill.name)]);
      return item ? [{ bill, item }] : [];
    });
    const place = { location: h.location.trim() || null, interState: h.interState };
    const added = pairs.map(({ bill, item }) => purchaseLineOf(bill, item, place));
    setBillGst((g) => ({
      ...g,
      ...Object.fromEntries(pairs.map(({ bill, item }) => [item.code, gstOfLine(bill, item)])),
    }));
    setLines((ls) => [...ls, ...added]);
    // The supplier's own bill number and date, unless a bill before this one has filled them.
    if (reading.billNo && !(lines.length && h.suppInvNo.trim())) {
      set({ suppInvNo: reading.billNo, suppInvDate: reading.billDate || h.suppInvDate });
      setErrors((e) => ({ ...e, suppInvNo: false }));
    }
    focusNav(NAV.item);
    return {
      count: added.length,
      checks: billChecks(
        reading,
        pairs.map(({ bill, item }) => ({ bill, item: { ...item, serialNo: bySerial(item) } })),
        {
          supplier: { name: h.supplier?.name ?? '', gstin: h.supplier?.gstin ?? '' },
          total: purcTotals(added, 0, { roundOff: 0 }).total,
        },
      ),
    };
  };
  /** Takes the place of Scan once the supplier has a bill format. */
  const invoice = h.supplier?.hasFormat
    ? {
        busy: imports.busy,
        added: imports.added,
        onFile: (file: File) => {
          const problem = billFileProblem(file);
          if (problem) toast(problem, 'error');
          else if (lines.length) imports.setWaiting(file);
          else void imports.read(file, h.supplier!.code, data.items);
        },
      }
    : undefined;

  const editLine = (i: number) => {
    const l = lines[i]!;
    // The item may have left the master since the bill was entered; the line's own details
    // stand in for it.
    const it = data.items.find((x) => x.code === l.itemCode) ?? {
      code: l.itemCode,
      name: l.itemName,
      unit: l.unit,
      hsnNo: l.hsnNo,
      gstRate: l.sgstP + l.cgstP + l.igstP,
      purRate: 0,
      mrp: 0,
      barcode: '',
      isActive: false,
      serialNo: false,
      isService: false,
    };
    setEntry({
      item: { ...it, gstRate: billGst[it.code] ?? it.gstRate },
      qty: fq(l.qty),
      mrp: fa(l.mrp ?? 0),
      rate: fa(l.rate),
      discPct: f2(l.disP),
      discAmt: fa(l.disA),
      discBy: l.disP > 0 ? 'pct' : 'amt',
      desc: (l.desc?.length ?? 0) > 4 ? [...l.desc!] : [0, 1, 2, 3].map((k) => l.desc?.[k] ?? ''),
      line: i,
    });
    focusNav(NAV.qty);
  };

  /** A quantity typed over in the table (2026-12-26). Everything else on the line stays. */
  const lineQty: LineQty<PurcLine> = {
    of: (l) => ({ name: l.itemName, qty: l.qty }),
    can: (l) => !bySerial(data.items.find((x) => x.code === l.itemCode) ?? null),
    set: (i, qty) => {
      setLines((ls) =>
        ls.map((l, k) =>
          k === i
            ? purcLine({
                ...l,
                qty,
                disA: l.disP > 0 ? 0 : l.disA,
                gstRate: l.sgstP + l.cgstP + l.igstP,
                interState: h.interState,
              })
            : l,
        ),
      );
      if (entry.line === i) setE({ qty: fq(qty) });
    },
  };

  const removeLine = (i: number) => {
    setLines((ls) => ls.filter((_, k) => k !== i));
    if (entry.line === i) setE({ line: null });
    // The line being edited moved up with the rest; Update must still change that one.
    else if (entry.line !== null && entry.line > i) setE({ line: entry.line - 1 });
  };

  const newBill = async () => {
    setShownCancelled(false);
    const { billNo } = await unwrap(api.api.purchases.next.$get());
    // Masters added meanwhile (another tab) show up on the fresh bill.
    void setup.refetch();
    setH(blankHeader(billNo));
    setLines([]);
    setBillGst({});
    imports.clear();
    scans.clear();
    setEditing(null);
    setErrors({});
    setByCode(codeFirst());
    clearEntry();
    focusNav(NAV[start]!);
  };

  const save = async () => {
    // The compulsory boxes turn red; the first one missing gets the cursor and its message.
    const missing: [MustFill, boolean, string][] = [
      ['supplyWith', !h.supplyWith.trim(), pm.supplyWithRequired],
      ['suppInvNo', !h.suppInvNo.trim(), pm.suppInvNoRequired],
      ['location', !moreInOther && !h.location.trim(), pm.locationRequired],
      ['supplier', !h.supplier, pm.supplierRequired],
    ];
    // The supplier is asked for first where the others are out of sight.
    if (moreInOther) missing.unshift(missing.pop()!);
    const bad = missing.filter(([, m]) => m);
    setErrors(Object.fromEntries(bad.map(([k]) => [k, true])));
    if (bad.length) {
      const [box, , message] = bad[0]!;
      toast(message, 'error');
      const at = NAV[box];
      if (at) focusNav(at);
      else whenToastClosed(() => openOtherAt(`pi-${box}`));
      return;
    }
    if (!lines.length) {
      toast(pm.noItems, 'error');
      return focusNav(NAV.item);
    }
    if (saving || !h.supplier) return;
    setSaving(true);
    const body = {
      billNo: h.billNo,
      billDate: h.billDate,
      suppCode: h.supplier.code,
      suppInvNo: h.suppInvNo,
      suppInvDate: h.suppInvDate,
      supplyWith: h.supplyWith,
      orderNo: h.orderNo,
      orderDate: h.orderDate || null,
      orderType: h.orderType,
      goodsRecNo: h.goodsRecNo,
      recDate: h.recDate,
      transporter: h.transporter,
      narration: h.narration,
      state: h.state,
      interState: h.interState,
      ...discounts,
      freight: num(h.freight),
      ...(roundOff === undefined ? {} : { roundOff }),
      lines: lines.map((l) => ({
        itemCode: l.itemCode,
        itemName: l.itemName,
        hsnNo: l.hsnNo,
        unit: l.unit,
        // One Location for the whole bill.
        location: h.location.trim() || null,
        qty: l.qty,
        rate: l.rate,
        disP: l.disP,
        disA: l.disA,
        gstRate: l.sgstP + l.cgstP + l.igstP,
        desc: l.desc,
        mrp: l.mrp,
      })),
    };
    try {
      if (editing === null) await unwrap(api.api.purchases.$post({ json: body }));
      else await unwrap(api.api.purchases.$put({ json: body }));
      const isNew = editing === null;
      if (onSaved) onSaved({ billNo: h.billNo, name: h.supplier.name, net: totals.net, isNew });
      else toast(isNew ? pm.saved(h.billNo, totals.net) : pm.updated(h.billNo));
      setLastSaved(h.billNo);
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await newBill();
    } catch (err) {
      toast(errorText(err), 'error');
      // The number was taken meanwhile (another user or tab): take the next free one, so the
      // message's "Save again" works.
      if (editing === null && numberTaken(err)) {
        const next = await unwrap(api.api.purchases.next.$get()).catch(() => null);
        if (next) setH((x) => (x ? { ...x, billNo: next.billNo } : x));
      }
    }
    setSaving(false);
  };

  const showAll = async () => {
    try {
      setList(await unwrap(api.api.purchases.$get()));
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; only its number moves up when the last one is gone. */
  const afterDelete = async (gone: string[]) => {
    const rows = await unwrap(api.api.purchases.$get());
    setList((was) => (was ? rows : was));
    if (gone.includes(lastSaved)) setLastSaved('');
    const saved = editing !== null || shownCancelled;
    if (saved && gone.includes(h.billNo)) return newBill();
    if (saved) return;
    const { billNo } = await unwrap(api.api.purchases.next.$get());
    setH((x) => (x ? { ...x, billNo } : x));
  };

  const loadBill = async (billNo: string) => {
    setList(null);
    const { bill } = await unwrap(api.api.purchases.bill.$get({ query: { no: billNo } }));
    if (!bill) return;
    const cancelled = bill.status === 'Cancelled';
    const supplier = data.suppliers.find((s) => s.code === bill.suppCode) ?? {
      code: bill.suppCode,
      name: bill.suppName,
      state: '',
      stateCode: '',
      gstin: '',
      hasFormat: false,
    };
    const money = {
      billDiscPct: f2(bill.billDiscPct),
      billDiscAmt: fa(bill.billDiscAmt),
      freight: fa(bill.freight),
    };
    // A round off that isn't the one it would fill in by itself was typed: it stays.
    const { x, of, auto } = rounding(bill.lines, money);
    const own = auto ?? purcTotals(bill.lines, bill.freight, x).roundOff;
    setH({
      billNo: bill.billNo,
      billDate: bill.billDate,
      supplyWith: bill.supplyWith,
      suppInvNo: bill.suppInvNo,
      suppInvDate: bill.suppInvDate,
      orderNo: bill.orderNo,
      orderDate: bill.orderDate ?? '',
      orderType: bill.orderType,
      goodsRecNo: bill.goodsRecNo,
      recDate: bill.recDate,
      transporter: bill.transporter,
      narration: bill.narration,
      location: bill.lines.find((l) => l.location)?.location ?? '',
      supplier,
      // Bills saved before the State box existed show the supplier's.
      state: bill.state || stateOf(supplier),
      interState: bill.isInterState,
      ...money,
      roundOff: Math.abs(bill.roundOff - own) < 0.005 ? null : { value: bill.roundOff, of },
    });
    setLines(bill.lines);
    setBillGst({});
    imports.clear();
    scans.clear();
    // A cancelled bill opens for reference only: saving would re-post it.
    setEditing(cancelled ? null : bill.billNo);
    setShownCancelled(cancelled);
    setErrors({});
    clearEntry();
    if (cancelled) toast(pm.shownCancelled(bill.billNo), 'error');
  };

  const cancelBill = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await unwrap(api.api.purchases.cancel.$post({ json: { billNo: editing } }));
      toast(pm.cancelled(h.billNo));
      setConfirm(false);
      await newBill();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setConfirm(false);
    setSaving(false);
  };

  // Filled boxes in the popup, shown on its button so nothing entered there goes unseen.
  const otherIds = moreInOther ? [...OTHER_FIRST, ...OTHER_IDS] : OTHER_IDS;
  const otherCount = [
    // Not the Location: it fills itself.
    ...(moreInOther ? [h.supplyWith, h.suppInvNo, h.suppInvDate] : []),
    h.orderNo,
    h.orderDate,
    h.orderType,
    h.goodsRecNo,
    h.recDate,
    h.narration,
    h.transporter,
  ].filter((v) => v.trim()).length;
  /** Opens it with the cursor in one of its boxes. */
  const openOtherAt = (box: string) => {
    setOtherOpen(true);
    setTimeout(() => document.getElementById(box)?.focus(), 50);
  };
  const openOther = () => openOtherAt(otherIds[0]!);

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
    codeFirst,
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
    openOther,
    otherIds,
    moreInOther,
    descOpen,
    setDescOpen,
    descCount,
    serialError,
    serialMode,
    pieces,
    itemRefs,
    totals,
    typedRound,
    setRoundOff,
    entryLine,
    entryTax,
    shownPct,
    shownAmt,
    onSupplier,
    onItem,
    onMrp,
    showMrp,
    /** Each line's MRP, where the company shows it. */
    mrpOfLine: showMrp ? (l: PurcLine) => l.mrp ?? 0 : undefined,
    lineQty,
    scans,
    imports,
    invoice,
    /** Enter in the item box: a barcode typed there goes on the bill like a scanned one. */
    onBarcode: (text: string, found: number) => scans.typed(data.items, text, found),
    addLine,
    editLine,
    removeLine,
    newBill,
    save,
    showAll,
    loadBill,
    afterDelete,
    cancelBill,
    /** The screen's Enter order, for the popups that hand the cursor back. */
    nav: NAV,
  };
}
export type PurchaseBill = NonNullable<ReturnType<typeof usePurchaseBill>>;

/** A plain text box of the header or of Other Details; red while Save is waiting for it. */
export function PurchaseText({
  s: { h, set, errors, setErrors },
  id,
  nav,
  hint,
}: {
  s: PurchaseBill;
  id: keyof Header & string;
  nav?: number;
  hint?: string;
}) {
  return (
    <input
      id={`pi-${id}`}
      data-nav={nav}
      value={h[id] as string}
      placeholder={hint}
      autoComplete="off"
      onChange={(e) => {
        set({ [id]: e.target.value });
        if (errors[id as MustFill]) setErrors((x) => ({ ...x, [id]: false }));
      }}
      className={boxClass(errors[id as MustFill])}
    />
  );
}

/** The popups every Purchase Invoice screen opens: print, all purchases, an item's description
 *  lines, Other Details, cancel. */
export function PurchasePopups({ s }: { s: PurchaseBill }) {
  const { h, set, entry, setE, editing, lastSaved, saving, serialMode, nav } = s;
  const { list, setList, confirm, setConfirm, printOpen, setPrintOpen, loadBill, cancelBill } = s;
  const { otherOpen, setOtherOpen, otherIds, moreInOther, descOpen, setDescOpen, afterDelete } = s;
  return (
    <>
      <PrintInvoice
        kind="purchase"
        open={printOpen}
        defaultNo={editing ?? lastSaved}
        onDone={() => setPrintOpen(false)}
      />
      <ScanPopups
        scans={s.scans}
        items={s.itemRefs}
        refetch={async () => (await s.setup.refetch()).data?.items}
        note={
          s.data.serialBilling && s.data.items.some((i) => i.serialNo)
            ? 'If this is a serial number, scan or choose its item first.'
            : undefined
        }
      />
      <InvoicePopups
        imports={s.imports}
        items={s.data.items}
        supplier={h.supplier}
        lines={s.lines.length}
        refetch={async () => (await s.setup.refetch()).data?.items}
      />
      <PurchaseList
        open={!!list}
        rows={list ?? []}
        onPick={(r) =>
          void loadBill(r.billNo).catch((err: unknown) => toast(errorText(err), 'error'))
        }
        onClose={() => setList(null)}
        onDeleted={afterDelete}
      />
      <Dialog
        open={descOpen && !serialMode}
        onClose={() => setDescOpen(false)}
        title={['Item', 'Description']}
        className="w-[520px]"
      >
        <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-[14px]">
          {entry.item && <p className="m-0 text-sm font-semibold">{entry.item.name}</p>}
          {[0, 1, 2, 3].map((k) => (
            <Cell key={k} id={`pi-desc-${k}`} label={`Description ${k + 1}`}>
              <input
                id={`pi-desc-${k}`}
                autoFocus={k === 0}
                value={entry.desc[k]}
                autoComplete="off"
                onChange={(e) =>
                  setE({ desc: entry.desc.map((d, i) => (i === k ? e.target.value : d)) })
                }
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (k < 3) document.getElementById(`pi-desc-${k + 1}`)?.focus();
                  else setDescOpen(false);
                }}
                className={boxClass()}
              />
            </Cell>
          ))}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setDescOpen(false);
                focusNav(nav.qty);
              }}
              className="flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
            >
              Done
            </button>
          </div>
        </div>
      </Dialog>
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
              else {
                setOtherOpen(false);
                focusNav(nav.item);
              }
            }}
          >
            {moreInOther && (
              <>
                <Cell id="pi-supplyWith" label="Supply With" required>
                  <PurchaseText s={s} id="supplyWith" hint="Sale / Challan" />
                </Cell>
                <Cell id="pi-suppInvNo" label="No." required>
                  <PurchaseText s={s} id="suppInvNo" hint="Supplier bill no" />
                </Cell>
                <Cell id="pi-suppInvDate" label="Date">
                  {/* The supplier's bill can be older than the open year, so no limits here. */}
                  <DateBox
                    id="pi-suppInvDate"
                    value={h.suppInvDate}
                    placeholder="dd-mm-yyyy"
                    format={dmy}
                    className={boxClass()}
                    onChange={(suppInvDate) => set({ suppInvDate })}
                  />
                </Cell>
                <Cell id="pi-location" label="Location">
                  {s.data.godowns.length ? (
                    <GodownSelect
                      id="pi-location"
                      value={h.location}
                      godowns={s.data.godowns}
                      onChange={(location) => set({ location })}
                    />
                  ) : (
                    <PurchaseText s={s} id="location" hint="Godown" />
                  )}
                </Cell>
              </>
            )}
            <Cell id="pi-orderNo" label="Order No.">
              <PurchaseText s={s} id="orderNo" />
            </Cell>
            <Cell id="pi-orderDate" label="Order Date">
              <DateBox
                id="pi-orderDate"
                value={h.orderDate}
                placeholder="Select date"
                format={dmy}
                className={boxClass()}
                onChange={(orderDate) => set({ orderDate })}
              />
            </Cell>
            <Cell id="pi-orderType" label="Order Type">
              <PurchaseText s={s} id="orderType" />
            </Cell>
            <Cell id="pi-goodsRecNo" label="Goods Rec No">
              <PurchaseText s={s} id="goodsRecNo" />
            </Cell>
            <Cell id="pi-recDate" label="Rec. Date">
              <PurchaseText s={s} id="recDate" />
            </Cell>
            <Cell id="pi-transporter" label="Transporter">
              <PurchaseText s={s} id="transporter" />
            </Cell>
            <Cell id="pi-narration" label="Narration" className="col-span-2 max-sm:col-span-1">
              <PurchaseText s={s} id="narration" hint="Optional" />
            </Cell>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setOtherOpen(false);
                focusNav(nav.item);
              }}
              className="flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
            >
              Done
            </button>
          </div>
        </div>
      </Dialog>
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Purchase']}
        text={pm.cancelConfirm(h.billNo)}
        confirmLabel="Cancel bill"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void cancelBill()}
        busy={saving}
      />
    </>
  );
}
