// Purchase Invoice in the Food & Dairy look, on the same pattern as its Sales Invoice: "Who are
// you buying from? What did you buy? Check and save". Every box, button and rule is the usual
// screen's: they share screens/transactions/purchaseBill.tsx, and the boxes keep the same ids.
// Only the order differs: the supplier and what's on the supplier's own bill come first.

import { SUPPLIER_GROUP, purchaseMessages as pm } from '@qi/core';
import { useState } from 'react';
import { NewItemButton, NewLedgerButton } from '../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../components/Serials.tsx';
import { fa, faIN, fq } from '../format.ts';
import {
  PurchasePopups,
  PurchaseText,
  usePurchaseBill,
  type Godown,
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
  BillLines,
  BillSheet,
  CountButton,
  EntryBy,
  Fact,
  Field,
  QtyBox,
  SavedPopup,
  Shown,
  Step,
  TotalPanel,
  type SavedBill,
} from './bill.tsx';
import { TILE_HELP } from './words.ts';

/** Enter follows these numbers. */
const NAV = {
  supplier: 1,
  supplyWith: 2,
  suppInvNo: 3,
  suppInvDate: 4,
  billDate: 5,
  location: 6,
  other: 11,
  item: 13,
  qty: 14,
  rate: 15,
  discPct: 16,
  discAmt: 17,
  add: 18,
} as const;

export function FoodPurchaseInvoice() {
  const [saved, setSaved] = useState<SavedBill | null>(null);
  const s = usePurchaseBill({ nav: NAV, start: 'supplier', onSaved: setSaved });
  const page = {
    title: ['Purchase', 'Invoice'] as [string, string],
    help: TILE_HELP['New Purchase']!,
    art: <PurchaseArt />,
  };
  if (!s) return <BillSheet {...page} />;
  const { data, setup, h, set, lines, entry, setE, errors, setErrors, editing, totals } = s;

  const itemBox = (kind: 'code' | 'name', active: boolean) => {
    const label = kind === 'code' ? 'Item Code' : 'Item Name';
    return active ? (
      <Field id="pi-item" label={label} required flex="3 1 180px">
        <Lookup<Item>
          id="pi-item"
          nav={NAV.item}
          value={entry.item}
          items={s.itemRefs}
          hint="Type or tap to choose"
          showCode={kind === 'code'}
          onChange={s.onItem}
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
            <Step
              no={1}
              title={['Who are you', 'buying from?']}
              aside={
                <div className="ml-auto flex flex-wrap gap-x-[22px] gap-y-0.5">
                  {/* The supplier's ledger State; change it in Ledger Creation. */}
                  <Fact label="State" value={h.state || '—'} />
                  <Fact label="GST" value={h.interState ? 'IGST' : 'CGST + SGST'} />
                </div>
              }
            >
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
                <Field id="pi-supplyWith" label="Supply With" required flex="1 1 120px">
                  <PurchaseText s={s} id="supplyWith" nav={NAV.supplyWith} hint="Sale / Challan" />
                </Field>
                <Field id="pi-suppInvNo" label="No." required flex="1 1 130px">
                  <PurchaseText s={s} id="suppInvNo" nav={NAV.suppInvNo} hint="Supplier bill no" />
                </Field>
              </div>

              <div className="fd-row fd-small gap-x-2.5">
                <Field id="pi-suppInvDate" label="Date" flex="1 0 134px">
                  {/* The supplier's bill can be older than the open year, so no limits here. */}
                  <DateBox
                    id="pi-suppInvDate"
                    data-nav={NAV.suppInvDate}
                    value={h.suppInvDate}
                    placeholder="dd-mm-yyyy"
                    format={dmy}
                    className={boxClass()}
                    onChange={(suppInvDate, how) => {
                      set({ suppInvDate });
                      if (how === 'calendar') focusNav(NAV.billDate);
                    }}
                  />
                </Field>
                <Field label="Purchase No." required flex="1 0 96px">
                  <Shown text={h.billNo} className="font-mono font-medium" />
                </Field>
                <Field id="pi-billDate" label="Purchase Date" required flex="1 0 134px">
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
                      if (how === 'calendar') focusNav(NAV.location);
                    }}
                  />
                </Field>
                <Field id="pi-location" label="Location" required flex="1 1 118px">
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
                        focusNav(NAV.other);
                      }}
                    />
                  ) : (
                    <PurchaseText s={s} id="location" nav={NAV.location} hint="Godown" />
                  )}
                </Field>
                <CountButton
                  label="Other Details…"
                  count={s.otherCount}
                  nav={NAV.other}
                  onClick={s.openOther}
                  className="h-[38px] px-3 text-sm max-lg:h-11 max-lg:flex-[1_0_100%]"
                />
              </div>
            </Step>

            <Step
              no={2}
              title={['What did you', 'buy?']}
              className="flex-1"
              aside={
                <>
                  <span className="ledger-label text-primary-text max-lg:hidden">
                    Purchased Item Detail
                  </span>
                  {entry.line !== null && <Chip tone="warn">Editing line {entry.line + 1}</Chip>}
                  <EntryBy
                    byCode={s.byCode}
                    onChange={(c) => {
                      s.setByCode(c);
                      focusNav(NAV.item);
                    }}
                  />
                </>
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
                  <Field
                    id="pi-qty"
                    label="Quantity"
                    required
                    flex="1 1 176px"
                    className="lg:max-w-[200px]"
                  >
                    <QtyBox
                      id="pi-qty"
                      nav={NAV.qty}
                      value={entry.qty}
                      onChange={(qty) => setE({ qty })}
                    />
                  </Field>
                </div>
                <div className="fd-row">
                  <Field id="pi-rate" label="Rate" flex="1 1 84px">
                    <NumBox
                      id="pi-rate"
                      format={fa}
                      nav={NAV.rate}
                      value={entry.rate}
                      onChange={(rate) => setE({ rate })}
                    />
                  </Field>
                  {/* Percent and amount are alternatives; the other box follows the one typed. */}
                  <Field id="pi-discPct" label="Disc %" flex="1 1 70px">
                    <NumBox
                      id="pi-discPct"
                      nav={NAV.discPct}
                      value={s.shownPct}
                      onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                    />
                  </Field>
                  <Field id="pi-discAmt" label="Disc Amount" flex="1 1 90px">
                    <NumBox
                      id="pi-discAmt"
                      format={fa}
                      nav={NAV.discAmt}
                      value={s.shownAmt}
                      onChange={(discAmt) => setE({ discAmt, discBy: 'amt' })}
                    />
                  </Field>
                  <Field label="Tax" flex="1 1 80px">
                    <Shown text={fa(s.entryTax)} className="justify-end font-mono" />
                  </Field>
                  <Field label="Amount" flex="1 1 92px">
                    <Shown
                      text={fa(s.entryLine?.lineTotal ?? 0)}
                      className="justify-end font-mono"
                    />
                  </Field>
                  <button
                    type="button"
                    data-nav={NAV.add}
                    onClick={s.addLine}
                    className="fd-btn main h-[42px] flex-[2_0_120px] text-base"
                  >
                    {entry.line === null ? 'Add' : 'Update'}
                  </button>
                  {/* Only while a line is open for editing. */}
                  {entry.line !== null && (
                    <button
                      type="button"
                      onClick={() => entry.line !== null && s.removeLine(entry.line)}
                      className="fd-btn danger h-[42px] flex-[1_0_96px]"
                    >
                      Remove
                    </button>
                  )}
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
                notes={(l) => (l.desc ?? []).filter((d) => d.trim())}
                selected={entry.line}
                empty="No items yet. Choose an item above and press Add."
                onEdit={s.editLine}
                onRemove={s.removeLine}
              />
            </Step>
          </div>

          <TotalPanel
            label="Net Amount"
            net={faIN(totals.net)}
            figures={[
              ['Qty', fq(totals.qty)],
              ['Sub Total', faIN(totals.subTotal)],
              totals.discount > 0 && ['Discount', faIN(totals.discount)],
              h.interState && ['IGST', faIN(totals.igst)],
              !h.interState && ['SGST', faIN(totals.sgst)],
              !h.interState && ['CGST', faIN(totals.cgst)],
              totals.roundOff !== 0 && ['Round Off', fa(totals.roundOff)],
            ]}
            boxes={
              <Field id="pi-freight" label="Freight" flex="1 1 100%">
                <NumBox
                  id="pi-freight"
                  format={fa}
                  value={h.freight}
                  onChange={(freight) => set({ freight })}
                />
              </Field>
            }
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
