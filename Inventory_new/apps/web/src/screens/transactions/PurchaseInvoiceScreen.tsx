// Purchase Invoice (purchase_invoice_page.dart). The bill's header, the "Purchased Item Detail"
// entry row with its grid and totals, and the footer buttons. This file is the usual
// layout; what the bill does, and what was kept or changed from MDA, is in purchaseBill.tsx.

import { SUPPLIER_GROUP, f2, purchaseMessages as pm, type PurcLine } from '@qi/core';
import { BarIcon } from '../../components/BarIcon.tsx';
import { Waiting } from '../../components/Logo.tsx';
import { NewItemButton, NewLedgerButton } from '../../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../../components/Serials.tsx';
import { fa, faIN, fq } from '../../format.ts';
import { DateBox } from '../vouchers/shared.tsx';
import {
  PurchasePopups,
  PurchaseText,
  usePurchaseBill,
  type Godown,
  type Item,
  type Supplier,
} from './purchaseBill.tsx';
import { ScanTools, freshLine } from './scan.tsx';
import {
  BAR_BTN,
  Cell,
  ItemGrid,
  gstCols,
  Total,
  TotalsBar,
  GrandTotal,
  type GridCol,
  Chip,
  Lookup,
  NumBox,
  ReadOnly,
  TransactionPage,
  boxClass,
  dmy,
  enterToNext,
  focusNav,
} from './shared.tsx';

/** Enter follows these numbers (MDA's NumericFocusOrder, with Location now in the header). */
const NAV = {
  billDate: 1,
  supplyWith: 2,
  suppInvNo: 3,
  suppInvDate: 4,
  location: 5,
  supplier: 10,
  other: 11,
  item: 12,
  qty: 13,
  mrp: 14,
  rate: 15,
  discPct: 16,
  discAmt: 17,
  add: 18,
} as const;

export function PurchaseInvoiceScreen() {
  const s = usePurchaseBill({ nav: NAV, start: 'supplyWith' });
  if (!s)
    return (
      <TransactionPage title={['Purchase', 'Invoice']}>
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
    codeFirst,
    errors,
    setErrors,
    editing,
    saving,
    setConfirm,
    setPrintOpen,
    otherCount,
    openOther,
    setDescOpen,
    descCount,
    serialError,
    serialMode,
    pieces,
    itemRefs,
    totals,
    entryLine,
    entryTax,
    shownPct,
    shownAmt,
    onSupplier,
    onItem,
    addLine,
    editLine,
    removeLine,
    newBill,
    save,
    showAll,
  } = s;

  const itemCodeBox = (active: boolean) => (
    <Cell id={active ? 'pi-item' : undefined} label="Item Code" required={active}>
      {active ? (
        <Lookup<Item>
          id="pi-item"
          nav={NAV.item}
          value={entry.item}
          items={itemRefs}
          hint="Type to search by code"
          showCode
          onChange={onItem}
          onBarcode={s.onBarcode}
        />
      ) : (
        <ReadOnly text={entry.item?.code ?? ''} />
      )}
    </Cell>
  );
  const itemNameBox = (active: boolean) => (
    <Cell id={active ? 'pi-item' : undefined} label="Item Name" required={active}>
      {active ? (
        <Lookup<Item>
          id="pi-item"
          nav={NAV.item}
          value={entry.item}
          items={itemRefs}
          hint="Type to search by name"
          onChange={onItem}
          onBarcode={s.onBarcode}
        />
      ) : (
        <ReadOnly text={entry.item?.name ?? ''} />
      )}
    </Cell>
  );

  const chips = <>{editing && <Chip tone="warn">Editing {editing}</Chip>}</>;

  return (
    <>
      <TransactionPage title={['Purchase', 'Invoice']} chips={chips}>
        <div
          className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2.5"
          onKeyDown={(e) =>
            enterToNext(e, {
              // Disc Amount → the Serial No. boxes, if any, then Add.
              [NAV.discAmt]: serialMode && pieces > 0 ? serialNav(NAV.discAmt, 0) : NAV.add,
            })
          }
        >
          {/* ── Header ── */}
          {/* No box round the header: space and the rule below group it (2026-12-05). */}
          <div className="grid grid-cols-6 gap-x-3.5 gap-y-2 max-lg:grid-cols-3 max-md:grid-cols-2">
            <Cell label="Purchase No." required>
              <ReadOnly text={h.billNo} strong />
            </Cell>
            <Cell id="pi-billDate" label="Purchase Date" required>
              <DateBox
                id="pi-billDate"
                data-nav={NAV.billDate}
                value={h.billDate}
                min={fyFrom}
                max={fyTo}
                format={dmy}
                className={boxClass()}
                onChange={(billDate, how) => {
                  set({ billDate });
                  // Typed + Enter moves on by itself; a calendar pick moves on here.
                  if (how === 'calendar') focusNav(NAV.supplyWith);
                }}
              />
            </Cell>
            <Cell id="pi-supplyWith" label="Supply With" required>
              <PurchaseText s={s} id="supplyWith" nav={NAV.supplyWith} hint="Sale / Challan" />
            </Cell>
            <Cell id="pi-suppInvNo" label="No." required>
              <PurchaseText s={s} id="suppInvNo" nav={NAV.suppInvNo} hint="Supplier bill no" />
            </Cell>
            <Cell id="pi-suppInvDate" label="Date">
              {/* A real date box, typed or picked (user's request, 2026-11-09). The supplier's
                  bill can be older than the open year, so no limits here. */}
              <DateBox
                id="pi-suppInvDate"
                data-nav={NAV.suppInvDate}
                value={h.suppInvDate}
                placeholder="dd-mm-yyyy"
                format={dmy}
                className={boxClass()}
                onChange={(suppInvDate, how) => {
                  set({ suppInvDate });
                  if (how === 'calendar') focusNav(NAV.location);
                }}
              />
            </Cell>
            <Cell id="pi-location" label="Location" required>
              {data.godowns.length ? (
                <Lookup<Godown>
                  id="pi-location"
                  nav={NAV.location}
                  value={data.godowns.find((g) => g.name === h.location) ?? null}
                  items={data.godowns}
                  hint="Godown"
                  error={errors.location}
                  onChange={(g) => {
                    set({ location: g.name });
                    setErrors((x) => ({ ...x, location: false }));
                    focusNav(NAV.supplier);
                  }}
                />
              ) : (
                <PurchaseText s={s} id="location" nav={NAV.location} hint="Godown" />
              )}
            </Cell>
            <div className="col-span-6 grid grid-cols-[5fr_3fr_2fr_auto] items-end gap-x-3.5 gap-y-2 max-lg:grid-cols-3 max-lg:col-span-3 max-md:col-span-2 max-md:grid-cols-2">
              <Cell
                id="pi-supplier"
                label="Supplier Name"
                required
                className="max-lg:col-span-3 max-md:col-span-2"
              >
                <div className="flex gap-1.5">
                  <div className="min-w-0 flex-1">
                    <Lookup<Supplier>
                      id="pi-supplier"
                      nav={NAV.supplier}
                      value={h.supplier}
                      items={data.suppliers.map((s) => ({ ...s, extra: s.gstin }))}
                      hint={data.suppliers.length ? 'Type to search supplier' : pm.noSuppliersHint}
                      error={errors.supplier}
                      onChange={onSupplier}
                    />
                  </div>
                  {/* A new supplier (under Sundry Creditors), picked here once saved. */}
                  <NewLedgerButton
                    under={SUPPLIER_GROUP}
                    onCreated={(code) =>
                      void setup.refetch().then((r) => {
                        const s = r.data?.suppliers.find((x) => x.code === code);
                        if (s) onSupplier(s);
                      })
                    }
                  />
                </div>
              </Cell>
              <Cell label="State">
                {/* The supplier's ledger State; change it in Ledger Creation, not on the bill. */}
                <ReadOnly text={h.state} />
              </Cell>
              <Cell label="GST">
                <ReadOnly text={h.interState ? 'IGST' : 'CGST + SGST'} strong />
              </Cell>
              <button
                type="button"
                data-nav={NAV.other}
                onClick={openOther}
                className="flex h-[34px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap border-[1.5px] border-foreground px-3 text-[15px] font-semibold max-md:col-span-2"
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

          {/* ── Purchased Item Detail ── */}
          <div className="flex min-h-0 flex-1 max-lg:flex-none flex-col gap-2 bg-accent/40 px-4 py-2.5 max-md:px-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h2 className="m-0 font-mono text-xs font-medium uppercase tracking-[0.12em] text-primary-text">
                Purchased Item Detail
              </h2>
              <div role="radiogroup" aria-label="Enter item by" className="flex gap-3">
                {(codeFirst() ? (['Code', 'Name'] as const) : (['Name', 'Code'] as const)).map(
                  (k) => {
                    const on = (k === 'Code') === byCode;
                    return (
                      <button
                        key={k}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={-1}
                        onClick={() => {
                          if (on) return;
                          setByCode(k === 'Code');
                          focusNav(NAV.item);
                        }}
                        className={`flex cursor-pointer items-center gap-1.5 text-sm ${on ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-4 place-items-center rounded-full border-[1.5px] ${on ? 'border-primary-text' : 'border-muted-foreground'}`}
                        >
                          {on && <span className="size-2 rounded-full bg-primary-text" />}
                        </span>
                        {k}
                      </button>
                    );
                  },
                )}
              </div>
              <span className="flex-1" />
              <ScanTools
                scans={s.scans}
                lines={lines}
                onEdit={editLine}
                invoice={s.invoice}
                className="h-[30px] max-lg:h-11"
              />
              {entry.line !== null && (
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  Editing line {entry.line + 1}
                </span>
              )}
            </div>

            {/* The box typed in comes first, and the grid below follows the same order: Name |
                Code or Code | Name. The switch starts on Company Settings › Item Entry
                (user's request, 2026-11-09). */}
            <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3.5 max-sm:grid-cols-2">
              {/* On a phone the box typed in takes the whole row (2026-12-03). */}
              <div className="min-w-0 max-sm:col-span-2">
                {byCode ? itemCodeBox(true) : itemNameBox(true)}
              </div>
              {byCode ? itemNameBox(false) : itemCodeBox(false)}
              <div className="flex gap-2.5 max-sm:contents">
                {/* A new stock item (Masters › Stock Item), picked here once saved. */}
                <NewItemButton
                  onCreated={(code) =>
                    void setup.refetch().then((r) => {
                      const it = r.data?.items.find((x) => x.code === code);
                      if (it) onItem(it);
                    })
                  }
                />
                {/* A serial-numbered item has its Serial No. boxes below instead (2026-12-03). */}
                {!serialMode && (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setDescOpen(true)}
                    className="flex h-[34px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap border-[1.5px] border-foreground px-3 text-[15px] font-semibold max-sm:col-span-2"
                  >
                    Description
                    {descCount > 0 && (
                      <span className="bg-primary px-1.5 text-xs text-primary-foreground">
                        {descCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div
              className={`grid items-end gap-3.5 max-lg:grid-cols-3 max-sm:grid-cols-2 ${
                s.showMrp
                  ? 'grid-cols-[repeat(7,minmax(0,1fr))_auto]'
                  : 'grid-cols-[repeat(6,minmax(0,1fr))_auto]'
              }`}
            >
              <Cell id="pi-qty" label="Quantity" required>
                <NumBox
                  id="pi-qty"
                  format={fq}
                  nav={NAV.qty}
                  value={entry.qty}
                  onChange={(qty) => setE({ qty })}
                />
              </Cell>
              {/* Beside the Rate, which follows it (Company Settings › Item Entry). */}
              {s.showMrp && (
                <Cell id="pi-mrp" label="MRP">
                  <NumBox
                    id="pi-mrp"
                    format={fa}
                    nav={NAV.mrp}
                    value={entry.mrp}
                    onChange={s.onMrp}
                  />
                </Cell>
              )}
              <Cell id="pi-rate" label="Rate">
                <NumBox
                  id="pi-rate"
                  format={fa}
                  nav={NAV.rate}
                  value={entry.rate}
                  onChange={(rate) => setE({ rate })}
                />
              </Cell>
              <Cell id="pi-discPct" label="Disc %">
                <NumBox
                  id="pi-discPct"
                  nav={NAV.discPct}
                  value={shownPct}
                  // Percent and amount are alternatives; the other box follows the one typed.
                  onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                />
              </Cell>
              <Cell id="pi-discAmt" label="Disc Amount">
                <NumBox
                  id="pi-discAmt"
                  format={fa}
                  nav={NAV.discAmt}
                  value={shownAmt}
                  onChange={(discAmt) => setE({ discAmt, discBy: 'amt' })}
                />
              </Cell>
              <Cell label="Tax">
                <ReadOnly text={fa(entryTax)} right />
              </Cell>
              <Cell label="Amount">
                <ReadOnly text={fa(entryLine?.lineTotal ?? 0)} right />
              </Cell>
              <div className="flex gap-2 max-lg:col-span-3 max-sm:col-span-2">
                <button
                  type="button"
                  data-nav={NAV.add}
                  onClick={addLine}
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

            {/* Serial No. (2026-12-03): one box per piece as soon as the quantity is typed. */}
            {serialMode && (
              <SerialBoxes
                id="pi-sn"
                itemName={entry.item?.name}
                nav={NAV.discAmt}
                count={pieces}
                values={entry.desc}
                error={serialError}
                onChange={(desc) => setE({ desc })}
              />
            )}

            <ItemGrid
              cols={gstCols(byCode ? COLS_CODE_FIRST : COLS_NAME_FIRST, h.interState).filter(
                (c) => c !== MRP || s.mrpOfLine,
              )}
              qty={s.lineQty}
              lines={lines}
              empty={pm.noLines}
              selected={entry.line}
              fresh={freshLine(s.scans, lines)}
              onEdit={editLine}
              onRemove={removeLine}
            />

            {/* Totals */}
            <TotalsBar grand={<GrandTotal label="Net Amount" value={faIN(totals.net)} inline />}>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Total label="Qty" value={fq(totals.qty)} />
                <Total label="Sub Total" value={faIN(totals.subTotal)} />
                {totals.discount > 0 && <Total label="Discount" value={faIN(totals.discount)} />}
                {h.interState ? (
                  <Total label="IGST" value={faIN(totals.igst)} />
                ) : (
                  <>
                    <Total label="SGST" value={faIN(totals.sgst)} />
                    <Total label="CGST" value={faIN(totals.cgst)} />
                  </>
                )}
                <label className="flex items-center gap-2">
                  <span className="text-[13px] text-muted-foreground">Freight</span>
                  <span className="w-[110px]">
                    <NumBox
                      id="pi-freight"
                      format={fa}
                      value={h.freight}
                      onChange={(freight) => set({ freight })}
                    />
                  </span>
                </label>
                {totals.roundOff !== 0 && <Total label="Round Off" value={fa(totals.roundOff)} />}
              </div>
            </TotalsBar>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className="page-acts flex flex-none flex-wrap items-center gap-2.5 border-t-[3px] border-double border-foreground pt-2 max-sm:[&>button]:flex-[1_1_40%]">
          <button type="button" onClick={() => setPrintOpen(true)} className={BAR_BTN}>
            <BarIcon of="Print" />
            Purchase Print
          </button>
          <button type="button" onClick={() => void showAll()} className={BAR_BTN}>
            <BarIcon of="List" />
            Show All Purchase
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

      <PurchasePopups s={s} />
    </>
  );
}

/** The grid's columns, as MDA's (`_cols`); Item Name takes the spare width. Name and Code swap
 *  places to match the entry boxes (SNo. | Name | Code or SNo. | Code | Name). */
const SNO: GridCol<PurcLine> = { label: 'SNo.', w: '44px', cell: (_, i) => String(i + 1) };
const CODE: GridCol<PurcLine> = { label: 'Code', w: '86px', cell: (l) => l.itemCode };
const NAME: GridCol<PurcLine> = {
  label: 'Item Name',
  w: 'minmax(170px,1fr)',
  // Description lines follow the name.
  cell: (l) => [l.itemName, ...(l.desc ?? []).filter((d) => d.trim())].join('  ·  '),
};
/** Only where the MRP is shown (Company Settings, 2026-12-26). */
const MRP: GridCol<PurcLine> = {
  label: 'MRP',
  w: '92px',
  num: true,
  cell: (l) => (l.mrp ? faIN(l.mrp) : ''),
};
const AMOUNTS: GridCol<PurcLine>[] = [
  // Amounts with Indian grouping (1,41,458.40), as read rather than typed (2026-12-05).
  { label: 'Qty.', w: '80px', num: true, cell: (l) => fq(l.qty) },
  MRP,
  { label: 'Rate', w: '92px', num: true, cell: (l) => faIN(l.rate) },
  { label: 'DisP', w: '62px', num: true, cell: (l) => f2(l.disP) },
  { label: 'DisA', w: '84px', num: true, cell: (l) => faIN(l.disA) },
  { label: 'Amount', w: '112px', num: true, cell: (l) => faIN(l.amount) },
  { label: 'SGSTP', w: '58px', num: true, cell: (l) => f2(l.sgstP) },
  { label: 'SGSTA', w: '96px', num: true, cell: (l) => faIN(l.sgstA) },
  { label: 'CGSTP', w: '58px', num: true, cell: (l) => f2(l.cgstP) },
  { label: 'CGSTA', w: '96px', num: true, cell: (l) => faIN(l.cgstA) },
  { label: 'IGSTP', w: '58px', num: true, cell: (l) => f2(l.igstP) },
  { label: 'IGSTA', w: '96px', num: true, cell: (l) => faIN(l.igstA) },
];
const COLS_NAME_FIRST = [SNO, NAME, CODE, ...AMOUNTS];
const COLS_CODE_FIRST = [SNO, CODE, NAME, ...AMOUNTS];
