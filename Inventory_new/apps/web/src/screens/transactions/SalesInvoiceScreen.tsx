// Sales Invoice (sale_invoice_page.dart). The bill header with the sale type, Cash/Credit and
// the customer's address block, the "Items Detail" entry row with its grid, the totals with the
// bill discount, and the footer buttons. This file is the usual layout; what the bill does, and
// what was kept or changed from MDA, is in salesBill.tsx.

import { CUSTOMER_GROUP, f2, round2, saleMessages as sm } from '@qi/core';
import { BarIcon } from '../../components/BarIcon.tsx';
import { Waiting } from '../../components/Logo.tsx';
import { NewItemButton, NewLedgerButton } from '../../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../../components/Serials.tsx';
import { fa, faIN, fq } from '../../format.ts';
import { DateBox } from '../vouchers/shared.tsx';
import {
  STATE_NAMES,
  SaleText,
  SalesPopups,
  num,
  useSalesBill,
  type Customer,
  type Item,
  type SaleLine,
  type SaleType,
} from './salesBill.tsx';
import { ScanTools, freshLine } from './scan.tsx';
import {
  BAR_BTN,
  Cell,
  Chip,
  EntryBySwitch,
  ItemGrid,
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
  withMrp,
  type GridCol,
} from './shared.tsx';

/** MDA's order numbers (NumericFocusOrder); Enter follows them. */
const NAV = {
  saleType: 1,
  billDate: 2,
  location: 3,
  customer: 4,
  other: 6,
  item: 11,
  qty: 12,
  mrp: 13,
  rate: 14,
  discPct: 15,
  discAmt: 16,
  add: 17,
  billDiscPct: 18,
  billDiscAmt: 19,
  save: 20,
} as const;

export function SalesInvoiceScreen() {
  const s = useSalesBill({ nav: NAV, start: 'saleType' });
  if (!s)
    return (
      <TransactionPage title={['Sales', 'Invoice']}>
        <Waiting className="m-auto py-16" />
      </TransactionPage>
    );
  const {
    canEdit,
    once,
    shownCancelled,
    fyFrom,
    fyTo,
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
    setConfirm,
    setPrintOpen,
    otherCount,
    openOther,
    stock,
    serialError,
    serialMode,
    pieces,
    itemRefs,
    totals,
    entryLine,
    shownPct,
    shownAmt,
    applyState,
    onSaleType,
    onCustomer,
    onItem,
    addLine,
    editLine,
    removeLine,
    newBill,
    save,
    showAll,
  } = s;

  const itemBox = (kind: 'code' | 'name', active: boolean) => (
    <Cell
      id={active ? 'si-item' : undefined}
      label={kind === 'code' ? 'Item Code' : 'Item Name'}
      required={active}
    >
      {active ? (
        <Lookup<Item>
          id="si-item"
          nav={NAV.item}
          value={entry.item}
          items={itemRefs}
          hint={kind === 'code' ? 'Type a code, or scan' : 'Type a name, or scan'}
          showCode={kind === 'code'}
          onChange={onItem}
          onBarcode={s.onBarcode}
        />
      ) : (
        <ReadOnly text={(kind === 'code' ? entry.item?.code : entry.item?.name) ?? ''} />
      )}
    </Cell>
  );

  const radio = (label: string, on: boolean, pick: () => void) => (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      tabIndex={-1}
      onClick={pick}
      className={`flex h-[34px] cursor-pointer items-center gap-1.5 text-sm ${on ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}
    >
      <span
        aria-hidden="true"
        className={`grid size-4 place-items-center rounded-full border-[1.5px] ${on ? 'border-primary-text' : 'border-muted-foreground'}`}
      >
        {on && <span className="size-2 rounded-full bg-primary-text" />}
      </span>
      {label}
    </button>
  );

  const chips = <>{editing && <Chip tone="warn">Editing {editing}</Chip>}</>;

  return (
    <>
      <TransactionPage title={['Sales', 'Invoice']} chips={chips}>
        <div
          className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2.5"
          onKeyDown={(e) =>
            enterToNext(e, {
              // Discount Amount → the Serial No. boxes, if any, then Add.
              [NAV.discAmt]: serialMode && pieces > 0 ? serialNav(NAV.discAmt, 0) : NAV.add,
              [NAV.billDiscAmt]: NAV.save,
            })
          }
        >
          {/* ── Header ── */}
          {/* No box round the header: space and the rule below group it (2026-12-05). */}
          <div className="grid grid-cols-[3fr_auto_2fr_2fr_2fr] gap-x-3.5 gap-y-2 max-lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] max-md:grid-cols-2">
            <Cell id="si-saleType" label="Sale Type" required>
              <Lookup<SaleType>
                id="si-saleType"
                nav={NAV.saleType}
                value={h.saleType}
                items={data.saleTypes}
                hint={data.saleTypes.length ? 'Type to search sale type' : sm.noSaleTypesHint}
                error={errors.saleType}
                onChange={(t) => void onSaleType(t)}
              />
            </Cell>
            <div role="radiogroup" aria-label="Payment" className="flex items-end gap-3">
              {radio('Cash', h.isCash, () => set({ isCash: true }))}
              {radio('Credit', !h.isCash, () => set({ isCash: false }))}
            </div>
            <Cell label="Bill No" required>
              <ReadOnly text={h.billNo} strong />
            </Cell>
            <Cell id="si-billDate" label="Date" required>
              <DateBox
                id="si-billDate"
                data-nav={NAV.billDate}
                value={h.billDate}
                min={fyFrom}
                max={fyTo}
                format={dmy}
                className={boxClass()}
                onChange={(billDate, how) => {
                  set({ billDate });
                  // Typed + Enter moves on by itself; a calendar pick moves on here.
                  if (how === 'calendar') focusNav(NAV.location);
                }}
              />
            </Cell>
            <Cell id="si-location" label="Location" className="max-md:col-span-2">
              {data.godowns.length ? (
                <Lookup<{ code: string; name: string }>
                  id="si-location"
                  nav={NAV.location}
                  value={data.godowns.find((g) => g.name === h.location) ?? null}
                  items={data.godowns}
                  hint="Select godown"
                  onChange={(g) => {
                    set({ location: g.name });
                    focusNav(NAV.customer);
                  }}
                />
              ) : (
                <SaleText s={s} id="location" nav={NAV.location} />
              )}
            </Cell>
            <div className="col-span-5 grid grid-cols-[4fr_3fr_2fr_3fr_auto] gap-x-2.5 gap-y-1.5 max-lg:col-span-3 max-md:col-span-2 max-md:grid-cols-2">
              <Cell id="si-customer" label="Name" required className="max-md:col-span-2">
                <div className="flex gap-1.5">
                  <div className="min-w-0 flex-1">
                    <Lookup<Customer>
                      id="si-customer"
                      nav={NAV.customer}
                      value={
                        h.customer ??
                        (h.custName ? ({ code: '', name: h.custName } as Customer) : null)
                      }
                      items={data.customers.map((c) => ({ ...c, extra: c.gstNo }))}
                      hint={data.customers.length ? 'Type to search customer' : sm.noCustomersHint}
                      error={errors.customer}
                      onChange={onCustomer}
                      onFreeText={
                        h.isCash
                          ? (name) => {
                              // A walk-in customer: no ledger, just the name on the bill.
                              set({ customer: null, custName: name });
                              setErrors((x) => ({ ...x, customer: false }));
                            }
                          : undefined
                      }
                    />
                  </div>
                  {/* A new customer (under Sundry Debtors), picked here once saved. */}
                  <NewLedgerButton
                    under={CUSTOMER_GROUP}
                    onCreated={(code) =>
                      void setup.refetch().then((r) => {
                        const c = r.data?.customers.find((x) => x.code === code);
                        if (c) onCustomer(c);
                      })
                    }
                  />
                </div>
              </Cell>
              {/* Read-only (user's request, 2026-11-13): the State is the customer's, from its
                  ledger; change it in Ledger Creation. */}
              <Cell id="si-state" label="State">
                {h.customer ? (
                  <ReadOnly text={h.state || '—'} />
                ) : (
                  <select
                    id="si-state"
                    value={h.state}
                    onChange={(e) => applyState(e.target.value)}
                    className={boxClass()}
                  >
                    <option value="">Own state</option>
                    {STATE_NAMES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </Cell>
              {h.isCash && (
                <Cell id="si-cashAccount" label="Cash / Bank A/c">
                  <select
                    id="si-cashAccount"
                    value={h.cashAccount}
                    onChange={(e) => set({ cashAccount: e.target.value })}
                    className={boxClass()}
                  >
                    {!data.cashAccounts.length && <option value="">Cash</option>}
                    {data.cashAccounts.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </Cell>
              )}
              <Cell label="GST">
                <ReadOnly text={h.interState ? 'IGST' : 'CGST + SGST'} strong />
              </Cell>
              <button
                type="button"
                data-nav={NAV.other}
                onClick={openOther}
                // On a phone it sits beside GST, or takes the row when GST already has a partner.
                className={`flex h-[34px] cursor-pointer items-center justify-center gap-1.5 self-end whitespace-nowrap border-[1.5px] border-foreground px-3 text-[15px] font-semibold ${h.isCash ? '' : 'max-md:col-span-2'}`}
              >
                Other Details…
                {otherCount > 0 && (
                  <span className="bg-primary px-1.5 text-xs text-primary-foreground">
                    {otherCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* ── Items Detail ── */}
          <div className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2 bg-accent/40 px-4 py-2.5 max-md:px-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h2 className="m-0 font-mono text-xs font-medium uppercase tracking-[0.12em] text-primary-text">
                Items Detail
              </h2>
              <EntryBySwitch
                byCode={byCode}
                onChange={(c) => {
                  setByCode(c);
                  focusNav(NAV.item);
                }}
              />
              <span className="flex-1" />
              <ScanTools
                scans={s.scans}
                lines={lines}
                onEdit={editLine}
                className="h-[30px] max-lg:h-11"
              />
              {entry.line !== null && (
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  Editing line {entry.line + 1}
                </span>
              )}
            </div>

            <div
              className={`grid items-end gap-x-3.5 gap-y-2.5 max-lg:grid-cols-3 max-sm:grid-cols-2 ${
                s.showMrp
                  ? 'grid-cols-[repeat(6,minmax(0,1fr))_auto]'
                  : 'grid-cols-[repeat(5,minmax(0,1fr))_auto]'
              }`}
            >
              <div className="col-span-full grid grid-cols-[1fr_1fr_auto] items-end gap-3.5 max-lg:col-span-3 max-sm:col-span-2 max-sm:grid-cols-2">
                {/* The box typed in comes first and the grid follows the same order (Name |
                    Code or Code | Name); the switch starts on Company Settings › Item Entry
                    (user's request, 2026-11-09). */}
                {/* On a phone the box typed in takes the whole row (2026-12-03). */}
                <div className="min-w-0 max-sm:col-span-2">
                  {byCode ? itemBox('code', true) : itemBox('name', true)}
                </div>
                {byCode ? itemBox('name', false) : itemBox('code', false)}
                {/* A new stock item (Masters › Stock Item), picked here once saved. */}
                <div className="flex gap-1.5 max-sm:[&>*]:flex-1">
                  <NewItemButton
                    onCreated={(code) =>
                      void setup.refetch().then((r) => {
                        const it = r.data?.items.find((x) => x.code === code);
                        if (it) onItem(it);
                      })
                    }
                  />
                </div>
              </div>
              <Cell id="si-qty" label="Required Qty" required>
                <NumBox
                  id="si-qty"
                  format={fq}
                  nav={NAV.qty}
                  value={entry.qty}
                  onChange={(qty) => setE({ qty })}
                />
              </Cell>
              {/* Beside the Rate, which follows it (Company Settings › Item Entry). Not `si-mrp`:
                  that is Stock Item's box, which opens over this page from New. */}
              {s.showMrp && (
                <Cell id="si-lineMrp" label="MRP">
                  <NumBox
                    id="si-lineMrp"
                    format={fa}
                    nav={NAV.mrp}
                    value={entry.mrp}
                    onChange={s.onMrp}
                  />
                </Cell>
              )}
              <Cell id="si-rate" label="Rate">
                <NumBox
                  id="si-rate"
                  format={fa}
                  nav={NAV.rate}
                  value={entry.rate}
                  onChange={(rate) => setE({ rate })}
                />
              </Cell>
              <Cell id="si-discPct" label="Discount %">
                <NumBox
                  id="si-discPct"
                  nav={NAV.discPct}
                  value={shownPct}
                  // Percent and amount are alternatives; the other box follows the one typed.
                  onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                />
              </Cell>
              <Cell id="si-discAmt" label="Discount Amount">
                <NumBox
                  id="si-discAmt"
                  format={fa}
                  nav={NAV.discAmt}
                  value={shownAmt}
                  onChange={(discAmt) => setE({ discAmt, discBy: 'amt' })}
                />
              </Cell>
              <Cell label="Amount" className="max-sm:col-span-2">
                <ReadOnly text={fa(entryLine?.lineTotal ?? 0)} right />
              </Cell>
              <div className="flex gap-2 max-lg:col-span-1 max-sm:col-span-2">
                <button
                  type="button"
                  data-nav={NAV.add}
                  onClick={() => void addLine()}
                  className="flex h-[34px] min-w-[96px] flex-1 cursor-pointer items-center justify-center bg-primary px-4 text-[15px] font-semibold text-primary-foreground"
                >
                  {entry.line === null ? 'Add' : 'Update'}
                </button>
                {/* Only while a line is open for editing; a greyed-out button the rest of the
                    time was clutter (2026-12-05). */}
                {entry.line !== null && (
                  <button
                    type="button"
                    onClick={() => entry.line !== null && removeLine(entry.line)}
                    className="flex h-[34px] flex-1 cursor-pointer items-center justify-center border-[1.5px] border-destructive px-4 text-[15px] font-semibold text-destructive"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Serial No. (2026-12-03): one box per piece as soon as the quantity is typed, each
                opening the serial numbers in stock. */}
            {serialMode && (
              <SerialBoxes
                id="si-sn"
                itemName={entry.item?.name}
                nav={NAV.discAmt}
                count={pieces}
                values={entry.serials}
                choices={stock}
                error={serialError}
                onChange={(serials) => setE({ serials })}
              />
            )}

            <ItemGrid
              cols={withMrp(
                gstCols(byCode ? COLS_CODE_FIRST : COLS_NAME_FIRST, h.interState),
                s.mrpOfLine,
              )}
              lines={lines}
              qty={s.lineQty}
              empty={sm.noLines}
              selected={entry.line}
              fresh={freshLine(s.scans, lines)}
              minWidth={1120}
              onEdit={editLine}
              onRemove={removeLine}
            />

            {/* Totals */}
            <TotalsBar
              grand={<GrandTotal label="Grand Total Rs." value={faIN(totals.net)} alert />}
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Total label="Qty" value={fq(totals.qty)} />
                <Total label="Sub Total" value={faIN(totals.subTotal)} />
                {/* The bill discount comes off before tax (2026-11-14). */}
                {totals.billDisc > 0 && (
                  <Total label="Less Discount" value={faIN(totals.billDisc)} />
                )}
                {h.interState ? (
                  <Total label="IGST" value={faIN(totals.igst)} />
                ) : (
                  <>
                    <Total label="CGST" value={faIN(totals.cgst)} />
                    <Total label="SGST" value={faIN(totals.sgst)} />
                  </>
                )}
                {totals.itemDisc > 0 && (
                  <Total label="Discount On Items" value={faIN(totals.itemDisc)} />
                )}
                <Total
                  label="Total"
                  value={faIN(
                    round2(
                      totals.subTotal - totals.billDisc + totals.cgst + totals.sgst + totals.igst,
                    ),
                  )}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label htmlFor="si-billDiscPct" className="text-[13px] text-muted-foreground">
                  % On
                </label>
                <div className="w-24">
                  <NumBox
                    id="si-billDiscPct"
                    nav={NAV.billDiscPct}
                    value={h.billDiscPct}
                    onChange={(billDiscPct) =>
                      set(
                        num(billDiscPct) > 0
                          ? { billDiscPct, billDiscAmt: fa(0) }
                          : { billDiscPct },
                      )
                    }
                  />
                </div>
                <label htmlFor="si-billDiscAmt" className="ml-3 text-[13px] text-muted-foreground">
                  Discount Amount
                </label>
                <div className="w-28">
                  <NumBox
                    id="si-billDiscAmt"
                    format={fa}
                    nav={NAV.billDiscAmt}
                    value={h.billDiscAmt}
                    onChange={(billDiscAmt) =>
                      set(
                        num(billDiscAmt) > 0
                          ? { billDiscAmt, billDiscPct: '0.00' }
                          : { billDiscAmt },
                      )
                    }
                  />
                </div>
                <span className="ml-3">
                  <Total label="Round Off" value={fa(totals.roundOff)} />
                </span>
              </div>
            </TotalsBar>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="page-acts flex flex-none flex-wrap items-center gap-2.5 border-t-[3px] border-double border-foreground pt-2 max-sm:[&>button]:flex-[1_1_40%]">
          <button type="button" onClick={() => setPrintOpen(true)} className={BAR_BTN}>
            <BarIcon of="Print" />
            Sale Print
          </button>
          <button type="button" onClick={() => void showAll()} className={BAR_BTN}>
            <BarIcon of="List" />
            Show All Sale
          </button>
          <button type="button" onClick={() => void newBill()} className={BAR_BTN}>
            <BarIcon of="New" />
            New Bill
          </button>
          {/* Only on a saved bill brought back; there's nothing to cancel on a new one. */}
          {editing && (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setConfirm(true)}
              className={`${BAR_BTN} border-destructive text-destructive`}
            >
              <BarIcon of="Cancel" />
              Cancel Bill
            </button>
          )}
          <span className="flex-1 max-sm:hidden" />
          <button
            type="button"
            data-nav={NAV.save}
            onClick={() => void once(save)}
            disabled={saving || !canEdit || shownCancelled}
            className="flex h-11 min-w-[200px] cursor-pointer items-center justify-between gap-4 bg-primary max-lg:min-w-[130px] px-[22px] text-[15px] font-semibold text-primary-foreground disabled:cursor-wait disabled:opacity-70 max-sm:order-last max-sm:w-full max-sm:min-w-0"
          >
            <span>{saving ? 'Saving...' : editing === null ? 'Save' : 'Update'}</span>
            <span aria-hidden="true" className="text-xl">
              →
            </span>
          </button>
        </div>
      </TransactionPage>

      <SalesPopups s={s} />
    </>
  );
}

/** MDA's grid columns for a sale (`_cols`), HSN Code last; Itm.Name takes the spare width.
 *  Name and Code swap places to match the entry boxes. */
const SNO: GridCol<SaleLine> = { label: 'SNo.', w: '44px', cell: (_, i) => String(i + 1) };
const CODE: GridCol<SaleLine> = { label: 'Itm.Code', w: '80px', cell: (l) => l.itemCode };
const NAME: GridCol<SaleLine> = {
  label: 'Itm.Name',
  w: 'minmax(116px,1fr)',
  // Serial numbers follow the name.
  cell: (l) => [l.itemName, (l.serials ?? []).join(', ')].filter(Boolean).join('  ·  '),
};
const AMOUNTS: GridCol<SaleLine>[] = [
  // Amounts with Indian grouping (1,41,458.40), as read rather than typed (2026-12-05).
  { label: 'Qty.', w: '80px', num: true, cell: (l) => fq(l.qty) },
  { label: 'Rate', w: '92px', num: true, cell: (l) => faIN(l.rate) },
  { label: 'DisP', w: '62px', num: true, cell: (l) => f2(l.disP) },
  { label: 'DisA', w: '84px', num: true, cell: (l) => faIN(l.disA) },
  { label: 'Amount', w: '108px', num: true, cell: (l) => faIN(l.amount) },
  { label: 'SGST%', w: '62px', num: true, cell: (l) => f2(l.sgstP) },
  { label: 'SGST', w: '96px', num: true, cell: (l) => faIN(l.sgstA) },
  { label: 'CGST%', w: '62px', num: true, cell: (l) => f2(l.cgstP) },
  { label: 'CGST', w: '96px', num: true, cell: (l) => faIN(l.cgstA) },
  { label: 'IGST%', w: '62px', num: true, cell: (l) => f2(l.igstP) },
  { label: 'IGST', w: '96px', num: true, cell: (l) => faIN(l.igstA) },
  { label: 'HSN Code', w: '80px', cell: (l) => l.hsnNo ?? '' },
];
const COLS_NAME_FIRST = [SNO, NAME, CODE, ...AMOUNTS];
/** Only the tax that applies (user's request, 2026-11-13): IGST on an inter-state bill, else
 *  SGST and CGST. */
const gstCols = (cols: GridCol<SaleLine>[], inter: boolean) =>
  cols.filter((c) => (inter ? !/^[SC]GST/.test(c.label) : !/^IGST/.test(c.label)));
const COLS_CODE_FIRST = [SNO, CODE, NAME, ...AMOUNTS];
