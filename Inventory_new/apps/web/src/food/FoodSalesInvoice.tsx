// Sales Invoice in the Food & Dairy look (design/food-dairy). Every box, button and rule is the
// usual screen's: they share screens/transactions/salesBill.tsx, and the boxes keep the same ids.
// Arranged as the owner asked (2026-12-24): Sale Type, Bill No, Date and Cash / Credit on the first
// line, the customer and Other Details on the second; Location (filled with the first godown) and
// Cash / Bank A/c inside Other Details; the quantity on the entry's second line; Tax beside Amount.
// State and GST aren't shown: a customer in the company's own state gets CGST + SGST, any other IGST.
// The bill's discount comes off the Total after GST, which stays as it is (owner, 2026-12-25).

import { CUSTOMER_GROUP, saleMessages as sm } from '@qi/core';
import { useState } from 'react';
import { ScanTools, freshLine } from '../screens/transactions/scan.tsx';
import { Waiting } from '../components/Logo.tsx';
import { NewItemButton, NewLedgerButton } from '../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../components/Serials.tsx';
import { fa, faIN, fq } from '../format.ts';
import {
  SalesPopups,
  useSalesBill,
  type Customer,
  type Item,
  type SaleType,
} from '../screens/transactions/salesBill.tsx';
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
import { SaleArt } from './art.tsx';
import {
  BillLines,
  BillSheet,
  CountButton,
  Field,
  Figure,
  ItemsPart,
  Pick,
  QtyBox,
  SavedPopup,
  Shown,
  TotalPanel,
  type SavedBill,
  BillDiscountBoxes,
} from './bill.tsx';

/** Enter follows these numbers. */
const NAV = {
  saleType: 1,
  billDate: 2,
  customer: 3,
  other: 4,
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

export function FoodSalesInvoice() {
  const [saved, setSaved] = useState<SavedBill | null>(null);
  const s = useSalesBill({
    nav: NAV,
    start: 'customer',
    onSaved: setSaved,
    moreInOther: true,
    discAfterTax: true,
  });
  const page = {
    title: ['Sales', 'Invoice'] as [string, string],
    art: <SaleArt />,
  };
  if (!s)
    return (
      <BillSheet {...page}>
        <Waiting className="m-auto py-16" />
      </BillSheet>
    );
  const { data, setup, h, set, lines, entry, setE, errors, setErrors, editing, totals } = s;

  const lessDiscount: [string, string] | false = totals.billDisc > 0 && [
    'Less Discount',
    `−${faIN(totals.billDisc)}`,
  ];

  const itemBox = (kind: 'code' | 'name', active: boolean) => {
    const label = kind === 'code' ? 'Item Code' : 'Item Name';
    return active ? (
      <Field id="si-item" label={label} required flex="3 1 210px">
        <Lookup<Item>
          id="si-item"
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
      <Field label={label} flex="1 1 116px">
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
              // Discount Amount → the Serial No. box, if any, then Add.
              [NAV.discAmt]: s.serialMode && s.pieces > 0 ? serialNav(NAV.discAmt, 0) : NAV.add,
              [NAV.billDiscAmt]: NAV.save,
            })
          }
        >
          <div className="flex min-w-0 flex-1 flex-col gap-[17px]">
            <div className="flex flex-col gap-2.5">
              <div className="fd-row gap-x-2.5">
                <Field id="si-saleType" label="Sale Type" required flex="1.4 1 130px">
                  <Lookup<SaleType>
                    id="si-saleType"
                    nav={NAV.saleType}
                    value={h.saleType}
                    items={data.saleTypes}
                    hint={data.saleTypes.length ? 'Choose' : sm.noSaleTypesHint}
                    error={errors.saleType}
                    onChange={(t) => void s.onSaleType(t)}
                  />
                </Field>
                <Field label="Bill No" required flex="1 0 112px">
                  <Shown text={h.billNo} className="font-mono font-medium" />
                </Field>
                <Field id="si-billDate" label="Date" required flex="1 0 146px">
                  <DateBox
                    id="si-billDate"
                    data-nav={NAV.billDate}
                    value={h.billDate}
                    min={s.fyFrom}
                    max={s.fyTo}
                    format={dmy}
                    className={boxClass()}
                    onChange={(billDate, how) => {
                      set({ billDate });
                      // Typed + Enter moves on by itself; a calendar pick moves on here.
                      if (how === 'calendar') focusNav(NAV.customer);
                    }}
                  />
                </Field>
                <div role="radiogroup" aria-label="Payment" className="flex flex-[2_1_262px] gap-2">
                  <Pick
                    id="si-cash"
                    label="Cash"
                    help="paid now"
                    on={h.isCash}
                    onPick={() => set({ isCash: true })}
                  />
                  <Pick
                    id="si-credit"
                    label="Credit"
                    help="pay later"
                    on={!h.isCash}
                    onPick={() => set({ isCash: false })}
                  />
                </div>
              </div>

              <div className="fd-row gap-x-2.5">
                <Field id="si-customer" label="Name" required flex="3 1 190px">
                  <Lookup<Customer>
                    id="si-customer"
                    nav={NAV.customer}
                    value={
                      h.customer ??
                      (h.custName ? ({ code: '', name: h.custName } as Customer) : null)
                    }
                    items={data.customers.map((c) => ({ ...c, extra: c.gstNo }))}
                    hint={data.customers.length ? 'Type or tap to choose' : sm.noCustomersHint}
                    error={errors.customer}
                    onChange={s.onCustomer}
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
                </Field>
                {/* A new customer (under Sundry Debtors), picked here once saved. */}
                <span className="fd-new contents">
                  <NewLedgerButton
                    under={CUSTOMER_GROUP}
                    onCreated={(code) =>
                      void setup.refetch().then((r) => {
                        const c = r.data?.customers.find((x) => x.code === code);
                        if (c) s.onCustomer(c);
                      })
                    }
                  />
                </span>
                <CountButton
                  label="Other Details…"
                  count={s.otherCount}
                  nav={NAV.other}
                  onClick={s.openOther}
                  className="h-[42px] flex-[0_0_auto] max-lg:flex-[1_0_100%]"
                />
              </div>
            </div>

            <ItemsPart
              label="Items Detail"
              editing={entry.line}
              byCode={s.byCode}
              onByCode={(c) => {
                s.setByCode(c);
                focusNav(NAV.item);
              }}
              tools={
                <ScanTools scans={s.scans} lines={lines} onEdit={s.editLine} said="max-sm:flex-1" />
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
                    id="si-qty"
                    label="Required Qty"
                    required
                    flex="1 1 155px"
                    className="max-lg:basis-[176px]! max-sm:basis-[196px]!"
                  >
                    <QtyBox
                      id="si-qty"
                      nav={NAV.qty}
                      value={entry.qty}
                      onChange={(qty) => setE({ qty })}
                    />
                  </Field>
                  {/* Beside the Rate, which follows it (Company Settings › Item Entry). Not
                      `si-mrp`: that is Stock Item's box, which opens over this page from New. */}
                  {s.showMrp && (
                    <Field
                      id="si-lineMrp"
                      label="MRP"
                      flex="1 1 84px"
                      className="max-lg:basis-[92px]!"
                    >
                      <NumBox
                        id="si-lineMrp"
                        format={fa}
                        nav={NAV.mrp}
                        value={entry.mrp}
                        onChange={s.onMrp}
                      />
                    </Field>
                  )}
                  <Field id="si-rate" label="Rate" flex="1 1 84px" className="max-lg:basis-[92px]!">
                    <NumBox
                      id="si-rate"
                      format={fa}
                      nav={NAV.rate}
                      value={entry.rate}
                      onChange={(rate) => setE({ rate })}
                    />
                  </Field>
                  {/* Percent and amount are alternatives; the other box follows the one typed. */}
                  <Field id="si-discPct" label="Discount %" flex="0.6 1 70px">
                    <NumBox
                      id="si-discPct"
                      nav={NAV.discPct}
                      value={s.shownPct}
                      onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                    />
                  </Field>
                  <Field id="si-discAmt" label="Discount Amount" flex="0.6 1 108px">
                    <NumBox
                      id="si-discAmt"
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
                    onClick={() => void s.addLine()}
                    className="fd-btn main h-[42px] flex-[0.6_0_76px] px-2 text-base"
                  >
                    {entry.line === null ? 'Add' : 'Update'}
                  </button>
                </div>
                {/* Serial No.: which pieces of a serial-numbered item, from those in stock. */}
                {s.serialMode && (
                  <SerialBoxes
                    id="si-sn"
                    itemName={entry.item?.name}
                    nav={NAV.discAmt}
                    count={s.pieces}
                    values={entry.serials}
                    choices={s.stock}
                    error={s.serialError}
                    onChange={(serials) => setE({ serials })}
                  />
                )}
              </div>
              <BillLines
                lines={lines}
                byCode={s.byCode}
                interState={h.interState}
                hsn
                mrp={s.mrpOfLine}
                qty={s.lineQty}
                notes={(l) => l.serials ?? []}
                selected={entry.line}
                fresh={freshLine(s.scans, lines)}
                empty="No items yet. Scan an item, or choose one above and press Add."
                onEdit={s.editLine}
                onRemove={s.removeLine}
              />
            </ItemsPart>
          </div>

          <TotalPanel
            label="Grand Total Rs."
            alert
            net={faIN(totals.net)}
            figures={[
              ['Qty', fq(totals.qty)],
              totals.itemDisc > 0 && ['Discount On Items', faIN(totals.itemDisc)],
              ['Sub Total', faIN(totals.subTotal)],
              // An older bill's discount came off before the tax, and stays there.
              !h.discAfterTax && lessDiscount,
              h.interState && ['IGST', faIN(totals.igst)],
              !h.interState && ['CGST', faIN(totals.cgst)],
              !h.interState && ['SGST', faIN(totals.sgst)],
              ['Total', faIN(totals.total)],
              h.discAfterTax && lessDiscount,
              ['Round Off', fa(totals.roundOff)],
            ]}
            boxes={
              <>
                <BillDiscountBoxes
                  id="si"
                  nav={[NAV.billDiscPct, NAV.billDiscAmt]}
                  pct={h.billDiscPct}
                  amt={h.billDiscAmt}
                  worked={totals.billDisc}
                  onChange={set}
                />
              </>
            }
            saveNav={NAV.save}
            saveLabel={s.saving ? 'Saving...' : editing === null ? 'Save' : 'Update'}
            saveOff={s.saving || !s.canEdit || s.shownCancelled}
            onSave={() => void s.once(s.save)}
          >
            <button type="button" onClick={() => s.setPrintOpen(true)} className="fd-btn">
              Sale Print
            </button>
            <button type="button" onClick={() => void s.newBill()} className="fd-btn">
              New Bill
            </button>
            <button type="button" onClick={() => void s.showAll()} className="fd-btn">
              Show All Sale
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

      <SalesPopups s={s} />
      <SavedPopup
        bill={saved}
        printLabel="Sale Print"
        onPrint={() => {
          setSaved(null);
          s.setPrintOpen(true);
        }}
        onClose={() => {
          setSaved(null);
          focusNav(NAV.customer);
        }}
      />
    </>
  );
}
