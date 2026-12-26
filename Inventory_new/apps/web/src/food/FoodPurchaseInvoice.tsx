// Purchase Invoice in the Food & Dairy look, on the same pattern as its Sales Invoice. Every box,
// button and rule is the usual screen's: they share screens/transactions/purchaseBill.tsx, and the
// boxes keep the same ids.
// Arranged as the owner asked (2026-12-24): Purchase No. and Purchase Date on the first line, the
// supplier and Other Details on the second; Supply With, No., Date and Location inside Other
// Details, where Save opens it at an empty compulsory one; Location is filled with the first
// godown and can be left blank; the quantity is on the entry's second line. State and GST aren't
// shown, as on the sale: a supplier in the company's own state is CGST + SGST, any other IGST.
// The right-hand box takes a discount on the whole bill (off its Total, after GST) above Freight,
// and a Round Off that fills itself until the supplier's own is typed (owner, 2026-12-25).

import { SUPPLIER_GROUP, purchaseMessages as pm } from '@qi/core';
import { useState } from 'react';
import { ScanTools, freshLine } from '../screens/transactions/scan.tsx';
import { Waiting } from '../components/Logo.tsx';
import { NewItemButton, NewLedgerButton } from '../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../components/Serials.tsx';
import { fa, faIN, fq } from '../format.ts';
import {
  PurchasePopups,
  usePurchaseBill,
  type Item,
  type Supplier,
} from '../screens/transactions/purchaseBill.tsx';
import {
  Chip,
  Lookup,
  NumBox,
  boxClass,
  dmy,
  enterToNext,
  focusNav,
} from '../screens/transactions/shared.tsx';
import { DateBox } from '../screens/vouchers/shared.tsx';
import { PurchaseArt } from './art.tsx';
import {
  BESIDE_LABEL,
  BillLines,
  BillSheet,
  CountButton,
  Field,
  Figure,
  ItemsPart,
  QtyBox,
  RoundOffBox,
  SavedPopup,
  Shown,
  TotalPanel,
  type SavedBill,
  BillDiscountBoxes,
} from './bill.tsx';

/** Enter follows these numbers. */
const NAV = {
  billDate: 1,
  supplier: 2,
  other: 3,
  item: 12,
  qty: 13,
  mrp: 14,
  rate: 15,
  discPct: 16,
  discAmt: 17,
  add: 18,
  billDiscPct: 19,
  billDiscAmt: 20,
  freight: 21,
  roundOff: 22,
  save: 23,
} as const;

export function FoodPurchaseInvoice() {
  const [saved, setSaved] = useState<SavedBill | null>(null);
  const s = usePurchaseBill({
    nav: NAV,
    start: 'supplier',
    onSaved: setSaved,
    moreInOther: true,
    wholeBill: true,
  });
  const page = {
    title: ['Purchase', 'Invoice'] as [string, string],
    art: <PurchaseArt />,
  };
  if (!s)
    return (
      <BillSheet {...page}>
        <Waiting className="m-auto py-16" />
      </BillSheet>
    );
  const { data, setup, h, set, lines, entry, setE, errors, editing, totals } = s;

  const itemBox = (kind: 'code' | 'name', active: boolean) => {
    const label = kind === 'code' ? 'Item Code' : 'Item Name';
    return active ? (
      <Field id="pi-item" label={label} required flex="3 1 180px">
        <Lookup<Item>
          id="pi-item"
          nav={NAV.item}
          value={entry.item}
          items={s.itemRefs}
          hint="Type, tap or scan"
          showCode={kind === 'code'}
          onChange={s.onItem}
          onBarcode={s.onBarcode}
        />
      </Field>
    ) : (
      <Field label={label} flex="1 1 90px">
        <Shown text={(kind === 'code' ? entry.item?.code : entry.item?.name) ?? ''} />
      </Field>
    );
  };

  return (
    <>
      <BillSheet {...page} chip={editing && <Chip tone="warn">Editing {editing}</Chip>}>
        <div
          className="flex flex-1 gap-[26px] max-lg:flex-col max-lg:gap-5"
          onKeyDown={(e) =>
            enterToNext(e, {
              // Disc Amount → the Serial No. box, if any, then Add.
              [NAV.discAmt]: s.serialMode && s.pieces > 0 ? serialNav(NAV.discAmt, 0) : NAV.add,
            })
          }
        >
          <div className="flex min-w-0 flex-1 flex-col gap-[17px]">
            <div className="flex flex-col gap-2.5">
              <div className="fd-row gap-x-2.5">
                <Field label="Purchase No." required flex="1 0 130px">
                  <Shown text={h.billNo} className="font-mono font-medium" />
                </Field>
                <Field id="pi-billDate" label="Purchase Date" required flex="1 0 146px">
                  <DateBox
                    id="pi-billDate"
                    data-nav={NAV.billDate}
                    value={h.billDate}
                    min={s.fyFrom}
                    max={s.fyTo}
                    format={dmy}
                    className={boxClass()}
                    onChange={(billDate, how) => {
                      set({ billDate });
                      // Typed + Enter moves on by itself; a calendar pick moves on here.
                      if (how === 'calendar') focusNav(NAV.supplier);
                    }}
                  />
                </Field>
              </div>

              <div className="fd-row gap-x-2.5">
                <Field id="pi-supplier" label="Supplier Name" required flex="3 1 220px">
                  <Lookup<Supplier>
                    id="pi-supplier"
                    nav={NAV.supplier}
                    value={h.supplier}
                    items={data.suppliers.map((x) => ({ ...x, extra: x.gstin }))}
                    hint={data.suppliers.length ? 'Type or tap to choose' : pm.noSuppliersHint}
                    error={errors.supplier}
                    onChange={s.onSupplier}
                  />
                </Field>
                {/* A new supplier (under Sundry Creditors), picked here once saved. */}
                <span className="fd-new contents">
                  <NewLedgerButton
                    under={SUPPLIER_GROUP}
                    onCreated={(code) =>
                      void setup.refetch().then((r) => {
                        const x = r.data?.suppliers.find((y) => y.code === code);
                        if (x) s.onSupplier(x);
                      })
                    }
                  />
                </span>
                {/* Supply With and No. (compulsory), Date, Location, then the order's details. */}
                <CountButton
                  label="Other Details…"
                  count={s.otherCount}
                  nav={NAV.other}
                  onClick={s.openOther}
                  required={!h.supplyWith.trim() || !h.suppInvNo.trim()}
                  error={errors.supplyWith || errors.suppInvNo}
                  className="h-[42px] flex-[0_0_auto] max-lg:flex-[1_0_100%]"
                />
              </div>
            </div>

            <ItemsPart
              label="Purchased Item Detail"
              editing={entry.line}
              byCode={s.byCode}
              onByCode={(c) => {
                s.setByCode(c);
                focusNav(NAV.item);
              }}
              tools={
                <ScanTools
                  scans={s.scans}
                  lines={lines}
                  onEdit={s.editLine}
                  invoice={s.invoice}
                  said={BESIDE_LABEL}
                />
              }
            >
              <div className="fd-entry">
                <div className="fd-row">
                  {/* The box typed in comes first; Company Settings › Item Entry says which. */}
                  {itemBox(s.byCode ? 'code' : 'name', true)}
                  {itemBox(s.byCode ? 'name' : 'code', false)}
                  {/* A new stock item (Masters › Stock Item), picked here once saved. */}
                  <span className="fd-new contents">
                    <NewItemButton
                      onCreated={(code) =>
                        void setup.refetch().then((r) => {
                          const it = r.data?.items.find((x) => x.code === code);
                          if (it) s.onItem(it);
                        })
                      }
                    />
                  </span>
                  {/* A serial-numbered item has its Serial No. box below instead. */}
                  {!s.serialMode && (
                    <CountButton
                      label="Description"
                      count={s.descCount}
                      onClick={() => s.setDescOpen(true)}
                      className="h-[42px] px-3"
                    />
                  )}
                  {/* Only while a line is open for editing. */}
                  {entry.line !== null && (
                    <button
                      type="button"
                      onClick={() => entry.line !== null && s.removeLine(entry.line)}
                      className="fd-btn danger h-[42px] px-3"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="fd-row fd-nums">
                  <Field
                    id="pi-qty"
                    label="Quantity"
                    required
                    flex="1 1 155px"
                    className="max-lg:basis-[176px]! max-sm:basis-[196px]!"
                  >
                    <QtyBox
                      id="pi-qty"
                      nav={NAV.qty}
                      value={entry.qty}
                      onChange={(qty) => setE({ qty })}
                    />
                  </Field>
                  {/* Beside the Rate, which follows it (Company Settings › Item Entry). */}
                  {s.showMrp && (
                    <Field id="pi-mrp" label="MRP" flex="1 1 84px" className="max-lg:basis-[92px]!">
                      <NumBox
                        id="pi-mrp"
                        format={fa}
                        nav={NAV.mrp}
                        value={entry.mrp}
                        onChange={s.onMrp}
                      />
                    </Field>
                  )}
                  <Field id="pi-rate" label="Rate" flex="1 1 84px" className="max-lg:basis-[92px]!">
                    <NumBox
                      id="pi-rate"
                      format={fa}
                      nav={NAV.rate}
                      value={entry.rate}
                      onChange={(rate) => setE({ rate })}
                    />
                  </Field>
                  {/* Percent and amount are alternatives; the other box follows the one typed. */}
                  <Field id="pi-discPct" label="Disc %" flex="0.6 1 58px">
                    <NumBox
                      id="pi-discPct"
                      nav={NAV.discPct}
                      value={s.shownPct}
                      onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                    />
                  </Field>
                  <Field id="pi-discAmt" label="Disc Amount" flex="0.6 1 86px">
                    <NumBox
                      id="pi-discAmt"
                      format={fa}
                      nav={NAV.discAmt}
                      value={s.shownAmt}
                      onChange={(discAmt) => setE({ discAmt, discBy: 'amt' })}
                    />
                  </Field>
                  <Field label="Tax" flex="1 1 86px">
                    <Figure text={fa(s.entryTax)} />
                  </Field>
                  <Field label="Amount" flex="1.1 1 96px">
                    <Figure text={fa(s.entryLine?.lineTotal ?? 0)} />
                  </Field>
                  <button
                    type="button"
                    data-nav={NAV.add}
                    onClick={s.addLine}
                    className="fd-btn main h-[42px] flex-[0.6_0_76px] px-2 text-base"
                  >
                    {entry.line === null ? 'Add' : 'Update'}
                  </button>
                </div>
                {/* Serial No.: one number for each piece of a serial-numbered item. */}
                {s.serialMode && (
                  <SerialBoxes
                    id="pi-sn"
                    itemName={entry.item?.name}
                    nav={NAV.discAmt}
                    count={s.pieces}
                    values={entry.desc}
                    error={s.serialError}
                    onChange={(desc) => setE({ desc })}
                  />
                )}
              </div>
              <BillLines
                lines={lines}
                byCode={s.byCode}
                interState={h.interState}
                mrp={s.mrpOfLine}
                qty={s.lineQty}
                notes={(l) => (l.desc ?? []).filter((d) => d.trim())}
                selected={entry.line}
                fresh={freshLine(s.scans, lines)}
                empty="No items yet. Choose an item above and press Add."
                onEdit={s.editLine}
                onRemove={s.removeLine}
              />
            </ItemsPart>
          </div>

          <TotalPanel
            label="Net Amount"
            net={faIN(totals.net)}
            figures={[
              ['Qty', fq(totals.qty)],
              totals.discount > 0 && ['Discount On Items', faIN(totals.discount)],
              ['Sub Total', faIN(totals.subTotal)],
              h.interState && ['IGST', faIN(totals.igst)],
              !h.interState && ['SGST', faIN(totals.sgst)],
              !h.interState && ['CGST', faIN(totals.cgst)],
              ['Total', faIN(totals.total)],
              totals.billDisc > 0 && ['Less Discount', `−${faIN(totals.billDisc)}`],
            ]}
            boxes={
              <>
                <BillDiscountBoxes
                  id="pi"
                  nav={[NAV.billDiscPct, NAV.billDiscAmt]}
                  pct={h.billDiscPct}
                  amt={h.billDiscAmt}
                  worked={totals.billDisc}
                  onChange={set}
                />
                <Field id="pi-freight" label="Freight" flex="1 1 90px">
                  <NumBox
                    id="pi-freight"
                    format={fa}
                    nav={NAV.freight}
                    value={h.freight}
                    onChange={(freight) => set({ freight })}
                  />
                </Field>
                <Field id="pi-roundOff" label="Round Off" flex="1 1 90px">
                  <RoundOffBox
                    id="pi-roundOff"
                    nav={NAV.roundOff}
                    value={totals.roundOff}
                    typed={s.typedRound !== null}
                    onChange={s.setRoundOff}
                  />
                </Field>
              </>
            }
            saveNav={NAV.save}
            saveLabel={s.saving ? 'Saving...' : editing === null ? 'Save' : 'Update'}
            saveOff={s.saving || !s.canEdit || s.shownCancelled}
            onSave={() => void s.once(s.save)}
          >
            <button type="button" onClick={() => s.setPrintOpen(true)} className="fd-btn">
              Purchase Print
            </button>
            <button type="button" onClick={() => void s.newBill()} className="fd-btn">
              New Bill
            </button>
            <button type="button" onClick={() => void s.showAll()} className="fd-btn">
              Show All Purchase
            </button>
            {/* Only on a saved bill brought back; there's nothing to cancel on a new one. */}
            {editing && (
              <button
                type="button"
                disabled={!s.canEdit}
                onClick={() => s.setConfirm(true)}
                className="fd-btn danger"
              >
                Cancel Bill
              </button>
            )}
          </TotalPanel>
        </div>
      </BillSheet>

      <PurchasePopups s={s} />
      <SavedPopup
        bill={saved}
        printLabel="Purchase Print"
        onPrint={() => {
          setSaved(null);
          s.setPrintOpen(true);
        }}
        onClose={() => {
          setSaved(null);
          focusNav(NAV.supplier);
        }}
      />
    </>
  );
}
