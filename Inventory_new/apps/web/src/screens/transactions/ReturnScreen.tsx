// Purchase Return and Sales Return (added at the user's request, 2026-11-09; MDA only seeded
// their PRT/SRT series). One screen for both:
//   - Pick the bill the goods came on ("Against Bill No.": type its number or the party's name);
//     the party, its State and the GST split come from that bill and can't be changed here.
//   - The bill's items load; enter how many of each go back. Nothing more than what is left on
//     the bill (billed less earlier returns) can be returned. Rate, discount and GST rate are the
//     bill's own.
//   - Save posts the return (stock out to the supplier / back in from the customer, the Return
//     ledger, the tax, and less owed / less due); Update keeps the number; Cancel reverses it.
//   - Printed as a Debit Note (purchase return) or a Credit Note (sales return).
//   - Item Name or Item Code comes first in the grid, as Company Settings › Item Entry says.

import {
  f2,
  returnLine,
  returnMessages as rm,
  returnTotals,
  serialMessages,
  type ReturnKind,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, unwrap, type OkBody } from '../../api.ts';
import { BarIcon } from '../../components/BarIcon.tsx';
import { ConfirmDelete, Dialog } from '../../components/Dialog.tsx';
import { SerialPickDialog } from '../../components/Serials.tsx';
import { toast } from '../../components/Toast.tsx';
import { fa, faIN, fq } from '../../format.ts';
import { preferences } from '../../prefs.ts';
import { DateBox, defaultVoucherDate, errorText, numberTaken } from '../vouchers/shared.tsx';
import {
  DeleteHead,
  DeleteRow,
  ListFooter,
  useListDelete,
  type Doc,
} from '../../food/ListDelete.tsx';
import { PrintInvoice } from './print.tsx';
import {
  BAR_BTN,
  Cell,
  Chip,
  Lookup,
  NumBox,
  ReadOnly,
  Total,
  TotalsBar,
  GrandTotal,
  TransactionPage,
  boxClass,
  dmy,
  enterToNext,
  focusNav,
  useOnce,
} from './shared.tsx';
import { useCanEdit } from '../../access.tsx';

type Bill = NonNullable<OkBody<Awaited<ReturnType<typeof api.api.returns.bill.$get>>>['bill']>;
type ListRow = OkBody<Awaited<ReturnType<typeof api.api.returns.$get>>>[number];

/** Enter order: Date → Against Bill → Narration → each Return Qty → Save. */
const NAV = { date: 1, bill: 2, narration: 3, qty: 10, save: 999 } as const;

const num = (s: string) => Number(s) || 0;

export function ReturnScreen({ kind }: { kind: ReturnKind }) {
  // Role Permissions: on a View only page nothing can be saved, changed or cancelled.
  const canEdit = useCanEdit();
  const once = useOnce();
  // A cancelled document is shown for reference only: no Save until New.
  const [shownCancelled, setShownCancelled] = useState(false);
  const title = rm.title(kind);
  const words: [string, string] = kind === 'PRT' ? ['Purchase', 'Return'] : ['Sales', 'Return'];
  const party = kind === 'PRT' ? 'Supplier' : 'Customer';
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['book-me'], queryFn: () => unwrap(api.api.book.me.$get()) });
  const setup = useQuery({
    queryKey: ['return-setup', kind],
    queryFn: () => unwrap(api.api.returns.setup.$get({ query: { kind } })),
    staleTime: 0,
    gcTime: 0,
  });

  const [returnNo, setReturnNo] = useState('');
  const [date, setDate] = useState('');
  const [bill, setBill] = useState<Bill | null>(null);
  /** Return Qty typed per bill line (by its line number). */
  const [qtys, setQtys] = useState<Record<number, string>>({});
  const [narration, setNarration] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [billError, setBillError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [list, setList] = useState<ListRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [lastSaved, setLastSaved] = useState('');
  const started = useRef(false);
  /** Serial numbers ticked per serial-numbered bill line (2026-12-02); its quantity follows. */
  const [sers, setSers] = useState<Record<number, string[]>>({});
  const [picking, setPicking] = useState<number | null>(null);

  // First load: a fresh return with the cursor on the bill.
  useEffect(() => {
    if (!setup.data || !me.data || started.current) return;
    started.current = true;
    setReturnNo(setup.data.returnNo);
    setDate(defaultVoucherDate(me.data.fyFrom, me.data.fyTo));
    focusNav(NAV.bill);
  }, [setup.data, me.data]);

  if (!setup.data || !me.data || !returnNo) {
    return <TransactionPage title={words}>{null}</TransactionPage>;
  }
  const bills = setup.data.bills.map((b) => ({
    code: b.billNo,
    name: b.partyName,
    extra: `${dmy(b.billDate)}  ·  ₹${fa(b.net)}`,
  }));

  // ── The return as typed ──
  const lines = (bill?.lines ?? []).flatMap((l) => {
    const q = num(qtys[l.lineNo] ?? '');
    return q > 0 ? [returnLine(l, q, bill!.interState)] : [];
  });
  const t = returnTotals(kind, lines, bill?.billDiscPct ?? 0, bill?.discAfterTax);
  /** What can still go back: the bill's quantity less earlier returns, and for a
   *  serial-numbered line only the pieces still to hand (a purchased tyre sold since can't be
   *  sent back; 2026-12-03). */
  const leftOf = (l: Bill['lines'][number]) =>
    l.serialNo ? Math.min(l.left, l.serials.length) : l.left;
  const over = (l: Bill['lines'][number]) => num(qtys[l.lineNo] ?? '') > leftOf(l) + 0.0005;

  const loadBill = async (billNo: string, except?: string) => {
    const { bill: b } = await unwrap(
      api.api.returns.bill.$get({ query: { kind, no: billNo, ...(except ? { except } : {}) } }),
    );
    return b;
  };

  const pickBill = async (billNo: string) => {
    const b = await loadBill(billNo, editing ?? undefined);
    if (!b) return toast(rm.billNotFound, 'error');
    setBill(b);
    setQtys({});
    setSers({});
    setBillError(false);
    focusNav(NAV.narration);
  };

  const fresh = async () => {
    setShownCancelled(false);
    const s = await setup.refetch();
    setReturnNo(s.data?.returnNo ?? returnNo);
    setDate(defaultVoucherDate(me.data.fyFrom, me.data.fyTo));
    setBill(null);
    setQtys({});
    setSers({});
    setNarration('');
    setEditing(null);
    setBillError(false);
    focusNav(NAV.bill);
  };

  const save = async () => {
    if (!bill) {
      setBillError(true);
      toast(rm.billRequired, 'error');
      return focusNav(NAV.bill);
    }
    const bad = bill.lines.find(over);
    if (bad) {
      toast(rm.tooMuch(bad.itemName, leftOf(bad)), 'error');
      return focusNav(NAV.qty + bill.lines.indexOf(bad));
    }
    if (!lines.length) {
      toast(rm.nothingReturned, 'error');
      return focusNav(NAV.qty);
    }
    const short = bill.lines.find(
      (l) => l.serialNo && num(qtys[l.lineNo] ?? '') !== (sers[l.lineNo] ?? []).length,
    );
    if (short) {
      const want = num(qtys[short.lineNo] ?? '');
      const got = (sers[short.lineNo] ?? []).length;
      toast(
        got < want
          ? serialMessages.missing(short.itemName, want - got, want)
          : serialMessages.count(short.itemName, want, got),
        'error',
      );
      return setPicking(short.lineNo);
    }
    if (saving) return;
    setSaving(true);
    const json = {
      kind,
      returnNo,
      returnDate: date,
      againstBillNo: bill.billNo,
      narration,
      lines: bill.lines
        .filter((l) => num(qtys[l.lineNo] ?? '') > 0)
        .map((l) => ({
          srcLineNo: l.lineNo,
          qty: num(qtys[l.lineNo] ?? ''),
          ...(l.serialNo ? { serials: sers[l.lineNo] ?? [] } : {}),
        })),
    };
    try {
      const r =
        editing === null
          ? await unwrap(api.api.returns.$post({ json }))
          : await unwrap(api.api.returns.$put({ json }));
      toast(editing === null ? rm.saved(kind, r.returnNo, r.net) : rm.updated(kind, r.returnNo));
      setLastSaved(r.returnNo);
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await fresh();
    } catch (err) {
      toast(errorText(err), 'error');
      // The number was taken meanwhile (another user or tab): take the next free one, so the
      // message's "Save again" works.
      if (editing === null && numberTaken(err)) {
        const s = await setup.refetch();
        if (s.data?.returnNo) setReturnNo(s.data.returnNo);
      }
    }
    setSaving(false);
  };

  const showAll = async () => {
    try {
      setList(await unwrap(api.api.returns.$get({ query: { kind } })));
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; only its number moves up when the last one is gone. */
  const afterDelete = async (gone: string[]) => {
    const rows = await unwrap(api.api.returns.$get({ query: { kind } }));
    setList((was) => (was ? rows : was));
    if (gone.includes(lastSaved)) setLastSaved('');
    const saved = editing !== null || shownCancelled;
    if (saved && gone.includes(returnNo)) return fresh();
    // What a deleted return took back can go back again.
    if (bill) setBill(await loadBill(bill.billNo, saved ? returnNo : undefined));
    const s = await setup.refetch();
    if (!saved && s.data) setReturnNo(s.data.returnNo);
  };

  const open = async (no: string) => {
    setList(null);
    const { doc } = await unwrap(api.api.returns.doc.$get({ query: { kind, no } }));
    if (!doc) return;
    const cancelled = doc.status === 'Cancelled';
    // What's left on the bill, counting everything but this return.
    const b = await loadBill(doc.againstBillNo, doc.returnNo);
    setReturnNo(doc.returnNo);
    setDate(doc.returnDate);
    setBill(b);
    setQtys(Object.fromEntries(doc.lines.map((l) => [l.srcLineNo, fq(l.qty)])));
    setSers(Object.fromEntries(doc.lines.map((l) => [l.srcLineNo, l.serials ?? []])));
    setNarration(doc.narration);
    setEditing(cancelled ? null : doc.returnNo);
    setShownCancelled(cancelled);
    setBillError(false);
    if (cancelled) toast(rm.shownCancelled(doc.returnNo), 'error');
  };

  const cancel = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await unwrap(api.api.returns.cancel.$post({ json: { kind, returnNo: editing } }));
      toast(rm.cancelled(kind, editing));
      setConfirm(false);
      await fresh();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setConfirm(false);
    setSaving(false);
  };

  const returnAll = () => {
    if (!bill) return;
    // A serial-numbered line takes back every piece it can, up to what's left.
    const all = Object.fromEntries(
      bill.lines
        .filter((l) => l.serialNo)
        .map((l) => [l.lineNo, l.serials.slice(0, Math.floor(l.left))]),
    );
    setSers(all);
    setQtys(
      Object.fromEntries(
        bill.lines.map((l) => [
          l.lineNo,
          l.serialNo
            ? all[l.lineNo]!.length
              ? fq(all[l.lineNo]!.length)
              : ''
            : l.left > 0
              ? fq(l.left)
              : '',
        ]),
      ),
    );
  };

  // Item Name or Item Code first, as the Admin set it.
  const codeFirst = preferences().itemEntry === 'code';
  const head = 'px-2 py-2 text-left text-[13px] font-medium text-muted-foreground';
  const cell = 'px-2 py-1.5 text-[14px]';
  const numCell = `${cell} text-right font-mono tabular-nums`;

  return (
    <>
      <TransactionPage
        title={words}
        chips={<>{editing && <Chip tone="warn">Editing {editing}</Chip>}</>}
      >
        <div
          className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2.5"
          onKeyDown={(e) => enterToNext(e)}
        >
          {/* ── Header ── */}
          {/* No box round the header: space and the rule below group it (2026-12-05). */}
          <div className="grid grid-cols-6 gap-x-3.5 gap-y-2 max-lg:grid-cols-3 max-md:grid-cols-2">
            <Cell label="Return No." required>
              <ReadOnly text={returnNo} strong />
            </Cell>
            <Cell id="rt-date" label="Date" required>
              <DateBox
                id="rt-date"
                data-nav={NAV.date}
                value={date}
                min={me.data.fyFrom}
                max={me.data.fyTo}
                format={dmy}
                className={boxClass()}
                onChange={(d, how) => {
                  setDate(d);
                  if (how === 'calendar') focusNav(NAV.bill);
                }}
              />
            </Cell>
            <Cell
              id="rt-bill"
              label="Against Bill No."
              required
              className="col-span-2 max-md:col-span-2"
            >
              <Lookup
                id="rt-bill"
                nav={NAV.bill}
                value={bill ? { code: bill.billNo, name: bill.partyName, extra: '' } : null}
                items={bills}
                showCode
                hint={bills.length ? `Bill no. or ${party.toLowerCase()} name` : rm.noBills(kind)}
                error={billError}
                onChange={(b) => void pickBill(b.code)}
              />
            </Cell>
            <Cell label="Bill Date">
              <ReadOnly text={bill ? dmy(bill.billDate) : ''} />
            </Cell>
            <Cell label="GST">
              <ReadOnly text={bill ? (bill.interState ? 'IGST' : 'CGST + SGST') : ''} strong />
            </Cell>
            <Cell label={party} className="col-span-2 max-md:col-span-2">
              <ReadOnly text={bill?.partyName ?? ''} strong />
            </Cell>
            <Cell label="State" className="max-md:col-span-2">
              <ReadOnly text={bill?.state ?? ''} />
            </Cell>
            <Cell
              id="rt-narration"
              label="Narration"
              className="col-span-3 max-lg:col-span-3 max-md:col-span-2"
            >
              <input
                id="rt-narration"
                data-nav={NAV.narration}
                value={narration}
                placeholder="Reason for the return (optional)"
                autoComplete="off"
                onChange={(e) => setNarration(e.target.value)}
                className={boxClass()}
              />
            </Cell>
          </div>

          {/* ── Items of the bill ── */}
          <div className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2 bg-accent/40 px-4 py-2.5 max-md:px-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h2 className="m-0 font-mono text-xs font-medium uppercase tracking-[0.12em] text-primary-text">
                Returned Item Detail
              </h2>
              <span className="flex-1" />
              {bill && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={returnAll}
                  className="flex h-8 cursor-pointer items-center border-[1.5px] border-foreground px-3 text-sm font-semibold"
                >
                  Return all
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 max-lg:flex-none overflow-auto border border-border/70 bg-card">
              <table className="w-full min-w-[1060px] border-collapse">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr className="border-b border-border">
                    <th className={`${head} w-[44px]`}>SNo.</th>
                    {codeFirst && <th className={`${head} w-[90px]`}>Code</th>}
                    <th className={head}>Item Name</th>
                    {!codeFirst && <th className={`${head} w-[90px]`}>Code</th>}
                    {/* Purchased / Sold: what came on the bill (user's request, 2026-12-03). */}
                    <th className={`${head} w-[90px] text-right`}>
                      {kind === 'PRT' ? 'Purchased' : 'Sold'}
                    </th>
                    <th className={`${head} w-[84px] text-right`}>Returned</th>
                    <th className={`${head} w-[84px] text-right`}>Left</th>
                    <th className={`${head} w-[150px] text-right`}>Return Qty</th>
                    <th className={`${head} w-[84px] text-right`}>Rate</th>
                    <th className={`${head} w-[60px] text-right`}>Disc %</th>
                    <th className={`${head} w-[96px] text-right`}>Taxable</th>
                    <th className={`${head} w-[60px] text-right`}>GST %</th>
                    <th className={`${head} w-[96px] text-right`}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {!bill && (
                    <tr>
                      <td
                        colSpan={13}
                        className="px-2 py-10 text-center text-sm text-muted-foreground"
                      >
                        Select the bill the goods are returned against
                      </td>
                    </tr>
                  )}
                  {bill?.lines.map((l, i) => {
                    const q = num(qtys[l.lineNo] ?? '');
                    const r = q > 0 ? returnLine(l, q, bill.interState) : null;
                    const disc =
                      l.disP > 0
                        ? l.disP
                        : l.qty * l.rate > 0
                          ? (l.disA / (l.qty * l.rate)) * 100
                          : 0;
                    const bad = over(l);
                    return (
                      <tr
                        key={l.lineNo}
                        className={`border-b border-border/50 ${q > 0 ? 'bg-accent/60' : 'even:bg-muted/30'}`}
                      >
                        <td className={cell}>{i + 1}</td>
                        {codeFirst && <td className={`${cell} font-mono text-xs`}>{l.itemCode}</td>}
                        <td className={cell}>
                          {l.itemName}
                          {(sers[l.lineNo] ?? []).length > 0 && (
                            <span className="block font-mono text-[11px] text-muted-foreground">
                              {(sers[l.lineNo] ?? []).join(', ')}
                            </span>
                          )}
                        </td>
                        {!codeFirst && (
                          <td className={`${cell} font-mono text-xs`}>{l.itemCode}</td>
                        )}
                        <td className={numCell}>{fq(l.qty)}</td>
                        <td className={`${numCell} text-muted-foreground`}>
                          {l.returned > 0 ? fq(l.returned) : ''}
                        </td>
                        <td className={numCell}>{fq(leftOf(l))}</td>
                        <td className="px-1 py-0.5">
                          {l.serialNo ? (
                            // Serial No. (2026-12-03): the quantity is typed, then the list of
                            // this bill's pieces opens (Enter or leaving the box) to tick that
                            // many; S/N shows how many are ticked and opens it again.
                            <div
                              className="flex gap-1"
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter' || q <= 0) return;
                                e.preventDefault();
                                setPicking(l.lineNo);
                              }}
                              onBlur={(e) => {
                                if (e.target.tagName !== 'INPUT') return;
                                const ticked = (sers[l.lineNo] ?? []).length;
                                if (q > 0 && ticked !== q) setPicking(l.lineNo);
                              }}
                            >
                              <NumBox
                                id={`rt-qty-${l.lineNo}`}
                                nav={NAV.qty + i}
                                format={fq}
                                value={qtys[l.lineNo] ?? ''}
                                error={bad}
                                onChange={(v) => {
                                  setQtys((x) => ({ ...x, [l.lineNo]: v }));
                                  // Fewer pieces: the ticks past the new quantity go.
                                  setSers((x) => ({
                                    ...x,
                                    [l.lineNo]: (x[l.lineNo] ?? []).slice(0, Math.floor(num(v))),
                                  }));
                                }}
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                disabled={q <= 0}
                                onClick={() => setPicking(l.lineNo)}
                                title="Serial No."
                                className={`flex h-[34px] shrink-0 cursor-pointer items-center px-1.5 text-[11px] font-semibold disabled:cursor-default disabled:opacity-40 ${
                                  q > 0 && (sers[l.lineNo] ?? []).length === q
                                    ? 'bg-primary text-primary-foreground'
                                    : 'border-[1.5px] border-destructive text-destructive'
                                }`}
                              >
                                S/N {(sers[l.lineNo] ?? []).length}
                              </button>
                            </div>
                          ) : (
                            <NumBox
                              id={`rt-qty-${l.lineNo}`}
                              nav={NAV.qty + i}
                              format={fq}
                              value={qtys[l.lineNo] ?? ''}
                              error={bad}
                              onChange={(v) => setQtys((x) => ({ ...x, [l.lineNo]: v }))}
                            />
                          )}
                        </td>
                        <td className={numCell}>{faIN(l.rate)}</td>
                        <td className={numCell}>{disc > 0 ? f2(disc) : ''}</td>
                        <td className={numCell}>{r ? faIN(r.amount) : ''}</td>
                        <td className={numCell}>{f2(l.sgstP + l.cgstP + l.igstP)}</td>
                        <td className={`${numCell} font-semibold`}>{r ? faIN(r.lineTotal) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <TotalsBar grand={<GrandTotal label="Net Amount" value={faIN(t.net)} inline />}>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Total label="Qty" value={fq(t.qty)} />
                <Total label="Sub Total" value={faIN(t.subTotal)} />
                {/* Only the tax that applies (user's request, 2026-11-13). */}
                {bill?.interState ? (
                  <Total label="IGST" value={faIN(t.igst)} />
                ) : (
                  <>
                    <Total label="SGST" value={faIN(t.sgst)} />
                    <Total label="CGST" value={faIN(t.cgst)} />
                  </>
                )}
                {t.billDisc > 0 && <Total label="Bill Discount" value={faIN(-t.billDisc)} />}
                {t.roundOff !== 0 && <Total label="Round Off" value={fa(t.roundOff)} />}
              </div>
            </TotalsBar>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="page-acts flex flex-none flex-wrap items-center gap-2.5 border-t-[3px] border-double border-foreground pt-2 max-sm:[&>button]:flex-[1_1_40%]">
          <button type="button" onClick={() => setPrintOpen(true)} className={BAR_BTN}>
            <BarIcon of="Print" />
            {rm.noteTitle(kind)} Print
          </button>
          <button type="button" onClick={() => void showAll()} className={BAR_BTN}>
            <BarIcon of="List" />
            Show All Returns
          </button>
          <button type="button" onClick={() => void fresh()} className={BAR_BTN}>
            <BarIcon of="New" />
            New Return
          </button>
          {/* Only on a saved return brought back; there's nothing to cancel on a new one. */}
          {editing && (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setConfirm(true)}
              className={`${BAR_BTN} border-destructive text-destructive`}
            >
              <BarIcon of="Cancel" />
              Cancel Return
            </button>
          )}
          <span className="flex-1 max-sm:hidden" />
          <button
            type="button"
            data-nav={NAV.save}
            onClick={() => void once(save)}
            disabled={saving || !canEdit || shownCancelled}
            className="flex h-11 min-w-[200px] cursor-pointer items-center justify-between gap-4 bg-primary px-[22px] text-[15px] font-semibold text-primary-foreground disabled:cursor-wait disabled:opacity-70 max-sm:order-last max-sm:w-full max-sm:min-w-0"
          >
            <span>{saving ? 'Saving...' : editing === null ? 'Save' : 'Update'}</span>
            <span aria-hidden="true" className="text-xl">
              →
            </span>
          </button>
        </div>
      </TransactionPage>

      <PrintInvoice
        kind={kind}
        open={printOpen}
        defaultNo={editing ?? lastSaved}
        onDone={() => setPrintOpen(false)}
      />
      <ReturnList
        kind={kind}
        title={title}
        party={party}
        open={!!list}
        rows={list ?? []}
        onPick={(r) =>
          void open(r.returnNo).catch((err: unknown) => toast(errorText(err), 'error'))
        }
        onClose={() => setList(null)}
        onDeleted={afterDelete}
      />
      <SerialPickDialog
        open={picking !== null}
        itemName={bill?.lines.find((l) => l.lineNo === picking)?.itemName ?? ''}
        choices={(bill?.lines.find((l) => l.lineNo === picking)?.serials ?? []).map((serial) => ({
          serial,
        }))}
        selected={picking !== null ? (sers[picking] ?? []) : []}
        // As many as the Return Qty typed (never more than is left on the bill).
        max={Math.floor(
          Math.min(
            num(picking !== null ? (qtys[picking] ?? '') : '') || Infinity,
            ((l) => (l ? leftOf(l) : 0))(bill?.lines.find((l) => l.lineNo === picking)),
          ) + 0.0005,
        )}
        onClose={() => setPicking(null)}
        onDone={(list) => {
          if (picking === null) return;
          setSers((x) => ({ ...x, [picking]: list }));
          // Ticks with no quantity typed set it; otherwise the typed quantity stays and Save
          // checks the two agree.
          if (!num(qtys[picking] ?? '')) {
            const at = picking;
            setQtys((x) => ({ ...x, [at]: list.length ? fq(list.length) : '' }));
          }
          setPicking(null);
          const i = bill?.lines.findIndex((l) => l.lineNo === picking) ?? -1;
          focusNav(i >= 0 && i + 1 < (bill?.lines.length ?? 0) ? NAV.qty + i + 1 : NAV.save);
        }}
      />
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Return']}
        text={rm.cancelConfirm(kind, editing ?? returnNo)}
        confirmLabel="Cancel return"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void cancel()}
        busy={saving}
      />
    </>
  );
}

const docOf = (r: ListRow): Doc => ({
  key: r.returnNo,
  no: r.returnNo,
  who: r.partyName,
  amount: r.netAmount,
  cancelled: r.status === 'Cancelled',
});

/** "Show All Returns": every return of the kind, newest first, searchable; cancelled ones stay
 *  listed, struck through. */
function ReturnList({
  kind,
  title,
  party,
  open,
  rows,
  onPick,
  onClose,
  onDeleted,
}: {
  kind: 'PRT' | 'SRT';
  title: string;
  party: string;
  open: boolean;
  rows: ListRow[];
  onPick: (r: ListRow) => void;
  onClose: () => void;
  /** Some were deleted from the list (Food & Dairy, the Admin). */
  onDeleted: (keys: string[]) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) =>
        [r.returnNo, r.againstBillNo, r.partyName].some((x) => x.toLowerCase().includes(needle)),
      )
    : rows;
  const close = () => {
    setQ('');
    onClose();
  };
  const del = useListDelete({
    kind: kind,
    noun: 'return',
    open,
    rows: shown,
    doc: docOf,
    givenTo: kind === 'PRT' ? 'supplier' : 'customer',
    onDeleted,
  });
  const cols =
    'grid grid-cols-[96px_92px_100px_minmax(0,1fr)_54px_104px_84px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_96px] max-sm:gap-2';
  return (
    <Dialog open={open} onClose={close} title={['All', `${title}s`]} className="w-[860px]">
      <span className="absolute right-[26px] top-[30px] font-mono text-xs text-muted-foreground">
        {shown.length} return{shown.length === 1 ? '' : 's'}
      </span>
      <div className="px-[26px] pt-3 max-sm:px-4">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search by return no, bill no or ${party.toLowerCase()}`}
          aria-label="Search"
          className="h-11 w-full field-box px-3 text-base outline-none focus-visible:outline-none"
        />
      </div>
      <DeleteHead del={del}>
        <div
          className={`${cols} mt-3 border-y border-border px-[26px] py-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-sm:px-4`}
        >
          <span className="max-sm:hidden">Return No</span>
          <span className="max-sm:hidden">Date</span>
          <span className="max-sm:hidden">Against</span>
          <span>{party}</span>
          <span className="max-sm:hidden">Items</span>
          <span className="text-right">Net</span>
          <span className="max-sm:hidden" />
        </div>
      </DeleteHead>
      <div className="h-[46vh] overflow-y-auto max-sm:h-auto max-sm:max-h-[50vh]">
        {shown.length === 0 && (
          <p className="m-0 px-[26px] py-8 text-center text-sm text-muted-foreground">
            {rm.noReturns}
          </p>
        )}
        {shown.map((r) => {
          const cancelled = r.status === 'Cancelled';
          const strike = cancelled ? 'text-muted-foreground line-through' : '';
          return (
            <DeleteRow key={r.returnNo} del={del} doc={docOf(r)}>
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  onPick(r);
                }}
                className={`${cols} min-h-11 w-full cursor-pointer items-center border-b border-border px-[26px] text-left text-sm hover:bg-accent max-sm:px-4`}
              >
                <span className={`font-mono text-xs font-semibold max-sm:hidden ${strike}`}>
                  {r.returnNo}
                </span>
                <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
                  {dmy(r.returnDate)}
                </span>
                <span className="font-mono text-xs max-sm:hidden">{r.againstBillNo}</span>
                <span className="truncate">
                  <span className="hidden font-mono text-xs max-sm:inline">{r.returnNo} · </span>
                  {r.partyName || '-'}
                </span>
                <span className="text-muted-foreground max-sm:hidden">{r.itemCount}</span>
                <span className={`text-right font-mono font-semibold ${strike}`}>
                  {fa(r.netAmount)}
                </span>
                <span className="max-sm:hidden">
                  {cancelled && (
                    <span className="block border border-destructive/40 bg-destructive-bg px-1.5 py-0.5 text-center text-[11px] font-semibold text-destructive">
                      Cancelled
                    </span>
                  )}
                </span>
              </button>
            </DeleteRow>
          );
        })}
      </div>
      <ListFooter del={del} onClose={close} />
    </Dialog>
  );
}
