// Sales Invoice in the Food & Dairy look (approved design, 2026-12-24: design/food-dairy): the
// bill as three questions, "Who is buying? What are they buying? Check and save". Every box,
// button and rule is the usual screen's: they share screens/transactions/salesBill.tsx, and the
// boxes keep the same ids. Only the order differs: the customer first, then the bill's details.

import { CUSTOMER_GROUP, round2, saleMessages as sm } from '@qi/core';
import { useState } from 'react';
import { NewItemButton, NewLedgerButton } from '../components/NewLedger.tsx';
import { SerialBoxes, serialNav } from '../components/Serials.tsx';
import { fa, faIN, fq } from '../format.ts';
import {
  STATE_NAMES,
  SaleText,
  SalesPopups,
  num,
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
  EntryBy,
  Fact,
  Field,
  Pick,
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
  customer: 1,
  saleType: 2,
  billDate: 3,
  location: 4,
  other: 6,
  item: 11,
  qty: 12,
  rate: 13,
  discPct: 14,
  discAmt: 15,
  add: 16,
  billDiscPct: 17,
  billDiscAmt: 18,
  save: 19,
} as const;

export function FoodSalesInvoice() {
  const [saved, setSaved] = useState<SavedBill | null>(null);
  const s = useSalesBill({ nav: NAV, start: 'customer', onSaved: setSaved });
  const page = {
    title: ['Sales', 'Invoice'] as [string, string],
    help: TILE_HELP['New Sale']!,
    art: <SaleArt />,
  };
  if (!s) return <BillSheet {...page} />;
  const { data, setup, h, set, lines, entry, setE, errors, setErrors, editing, totals } = s;

  const itemBox = (kind: 'code' | 'name', active: boolean) => {
    const label = kind === 'code' ? 'Item Code' : 'Item Name';
    return active ? (
      <Field id="si-item" label={label} required flex="3 1 210px">
        <Lookup<Item>
          id="si-item"
          nav={NAV.item}
          value={entry.item}
          items={s.itemRefs}
          hint="Type or tap to choose"
          showCode={kind === 'code'}
          onChange={s.onItem}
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
            <Step
              no={1}
              title={['Who is', 'buying?']}
              aside={
                <div className="ml-auto flex flex-wrap items-center gap-x-[22px] gap-y-0.5">
                  {/* A picked customer's State comes from the ledger; change it in Ledger
                      Creation. For a walk-in customer it is chosen here. */}
                  {h.customer ? (
                    <Fact label="State" value={h.state || '—'} />
                  ) : (
                    <span className="flex items-center gap-2">
                      <label htmlFor="si-state" className="fd-label">
                        State
                      </label>
                      <select
                        id="si-state"
                        value={h.state}
                        onChange={(e) => s.applyState(e.target.value)}
                        className="h-[30px] w-[132px] border border-border bg-card px-1.5 text-[14.5px] font-medium"
                      >
                        <option value="">Own state</option>
                        {STATE_NAMES.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                  <Fact label="GST" value={h.interState ? 'IGST' : 'CGST + SGST'} />
                </div>
              }
            >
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
                <div role="radiogroup" aria-label="Payment" className="flex flex-[2_1_270px] gap-2">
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

              <div className="fd-row fd-small gap-x-2.5">
                <Field id="si-saleType" label="Sale Type" required flex="1 1 104px">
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
                <Field label="Bill No" required flex="1 0 96px">
                  <Shown text={h.billNo} className="font-mono font-medium" />
                </Field>
                <Field id="si-billDate" label="Date" required flex="1 0 134px">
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
                      if (how === 'calendar') focusNav(NAV.location);
                    }}
                  />
                </Field>
                <Field id="si-location" label="Location" flex="1 1 100px">
                  {data.godowns.length ? (
                    <Lookup<{ code: string; name: string }>
                      id="si-location"
                      nav={NAV.location}
                      value={data.godowns.find((g) => g.name === h.location) ?? null}
                      items={data.godowns}
                      hint="Godown"
                      onChange={(g) => {
                        set({ location: g.name });
                        focusNav(NAV.other);
                      }}
                    />
                  ) : (
                    <SaleText s={s} id="location" nav={NAV.location} />
                  )}
                </Field>
                {h.isCash && (
                  <Field id="si-cashAccount" label="Cash / Bank A/c" flex="1 1 100px">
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
                  </Field>
                )}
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
              title={['What are they', 'buying?']}
              className="flex-1"
              aside={
                <>
                  <span className="ledger-label text-primary-text max-lg:hidden">Items Detail</span>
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
                  <Field
                    id="si-qty"
                    label="Required Qty"
                    required
                    flex="1 1 176px"
                    className="lg:max-w-[200px]"
                  >
                    <QtyBox
                      id="si-qty"
                      nav={NAV.qty}
                      value={entry.qty}
                      onChange={(qty) => setE({ qty })}
                    />
                  </Field>
                </div>
                <div className="fd-row">
                  <Field id="si-rate" label="Rate" flex="1 1 84px">
                    <NumBox
                      id="si-rate"
                      format={fa}
                      nav={NAV.rate}
                      value={entry.rate}
                      onChange={(rate) => setE({ rate })}
                    />
                  </Field>
                  {/* Percent and amount are alternatives; the other box follows the one typed. */}
                  <Field id="si-discPct" label="Discount %" flex="1 1 84px">
                    <NumBox
                      id="si-discPct"
                      nav={NAV.discPct}
                      value={s.shownPct}
                      onChange={(discPct) => setE({ discPct, discBy: 'pct' })}
                    />
                  </Field>
                  <Field id="si-discAmt" label="Discount Amount" flex="1 1 118px">
                    <NumBox
                      id="si-discAmt"
                      format={fa}
                      nav={NAV.discAmt}
                      value={s.shownAmt}
                      onChange={(discAmt) => setE({ discAmt, discBy: 'amt' })}
                    />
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
                    onClick={() => void s.addLine()}
                    className="fd-btn main h-[42px] flex-[2_0_150px] text-base"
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
                notes={(l) => l.serials ?? []}
                selected={entry.line}
                empty="No items yet. Choose an item above and press Add."
                onEdit={s.editLine}
                onRemove={s.removeLine}
              />
            </Step>
          </div>

          <TotalPanel
            label="Grand Total Rs."
            alert
            net={faIN(totals.net)}
            figures={[
              ['Qty', fq(totals.qty)],
              ['Sub Total', faIN(totals.subTotal)],
              // The bill discount comes off before tax.
              totals.billDisc > 0 && ['Less Discount', faIN(totals.billDisc)],
              h.interState && ['IGST', faIN(totals.igst)],
              !h.interState && ['CGST', faIN(totals.cgst)],
              !h.interState && ['SGST', faIN(totals.sgst)],
              totals.itemDisc > 0 && ['Discount On Items', faIN(totals.itemDisc)],
              [
                'Total',
                faIN(
                  round2(
                    totals.subTotal - totals.billDisc + totals.cgst + totals.sgst + totals.igst,
                  ),
                ),
              ],
              ['Round Off', fa(totals.roundOff)],
            ]}
            boxes={
              <>
                <Field id="si-billDiscPct" label="% On" flex="1 1 76px">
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
                </Field>
                <Field id="si-billDiscAmt" label="Discount Amount" flex="1.5 1 116px">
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
                </Field>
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
