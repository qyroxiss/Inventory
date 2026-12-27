// Stock Item — MDA's "Stock Item" page (stock_item_page.dart). Fields two to a line, in MDA's
// order: Item Code | Item Name, Print Name | Under Sub Group, Unit | Tax Type, then GST Rate |
// HSN No. when the Tax Type is Taxable, or HSN No. alone, then Purchase Rate | Sale Rate (added
// here: MDA's table has them but its form doesn't). Enter moves through them in that order and
// on to Save Item (or Update). The code can't be changed once saved.
// Barcode (2026-12-26): typed, or scanned from anywhere on the page. One barcode is on one item.
// Logic and quirks: packages/services/src/stock-items.ts.

import {
  ITEM_GST_RATES,
  TAXABLE,
  TAX_TYPES,
  findItems,
  barcodeKey,
  gstRateNumber,
  mrpLessGst,
  qtyValue,
  rateValue,
  stockItemMessages as msg,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type KeyboardEvent } from 'react';
import { ApiError, api, unwrap, type OkBody } from '../../api.ts';
import { ConfirmDelete, ConfirmUpdate, MessageDialog } from '../../components/Dialog.tsx';
import {
  ActionBar,
  FieldRow,
  FormBlock,
  MasterPage,
  PrintList,
  RecordList,
  inputClass,
  type Column,
} from '../../components/master.tsx';
import { ScanButton, ScanDialog, scanSound, useScanner } from '../../components/Scan.tsx';
import { SearchSelect } from '../../components/SearchSelect.tsx';
import { SerialEntryDialog } from '../../components/Serials.tsx';
import { fa } from '../../format.ts';

type Item = OkBody<Awaited<ReturnType<(typeof api.api)['stock-items']['$get']>>>[number];
type Form = {
  code: string;
  name: string;
  printName: string;
  subGrpCode: string;
  unit: string;
  regType: string;
  gstRate: string;
  hsn: string;
  purRate: string;
  saleRate: string;
  /** Opening Stock, Opening Rate and MRP (user's request, 2026-11-10). */
  opQty: string;
  opRate: string;
  mrp: string;
  /** What a scanner reads on the item (2026-12-26). */
  barcode: string;
  /** Inactive items stay in old bills and reports but can't be picked on new ones. */
  isActive: boolean;
  /** Serial No. and Service (2026-12-02), and the opening stock's serial numbers. */
  serialNo: boolean;
  isService: boolean;
  opSerials: string[];
};
type Errors = Partial<
  Record<'code' | 'name' | 'purRate' | 'saleRate' | 'opQty' | 'opRate' | 'mrp' | 'barcode', string>
>;
type Message = { kind: 'ok' | 'error'; title: [string, string]; text: string };

const EMPTY: Form = {
  code: '',
  name: '',
  printName: '',
  subGrpCode: '',
  unit: '',
  regType: '',
  gstRate: '',
  hsn: '',
  purRate: '',
  saleRate: '',
  opQty: '',
  opRate: '',
  mrp: '',
  barcode: '',
  isActive: true,
  serialNo: false,
  isService: false,
  opSerials: [],
};
const TITLE = 'Stock Item';
const asOptions = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));
/** A saved rate as shown in its box and the lists: blank for 0. */
const rateText = (v: number) => (v > 0 ? fa(v) : '');

const viewColumns: Column<Item>[] = [
  { head: 'Code', width: '75px', cell: (i) => i.code, mono: true },
  { head: 'Item Name', width: 'minmax(0,1.6fr)', cell: (i) => i.name },
  { head: 'Sub Group', width: 'minmax(0,1fr)', cell: (i) => i.subGrpName, wide: true },
  { head: 'Unit', width: '55px', cell: (i) => i.unit },
  { head: 'GST Rate', width: '70px', cell: (i) => i.gstRate, wide: true },
  { head: 'HSN No.', width: '80px', cell: (i) => i.hsn, wide: true },
  { head: 'Barcode', width: '125px', cell: (i) => i.barcode, mono: true, wide: true },
];
const printColumns: Column<Item>[] = [
  { head: 'Code', width: '', cell: (i) => i.code },
  { head: 'Item Name', width: '', cell: (i) => i.name },
  { head: 'Print Name', width: '', cell: (i) => i.printName },
  { head: 'Sub Group', width: '', cell: (i) => i.subGrpName },
  { head: 'Unit', width: '', cell: (i) => i.unit },
  { head: 'Reg Type', width: '', cell: (i) => i.regType },
  { head: 'GST Rate', width: '', cell: (i) => i.gstRate },
  { head: 'HSN No.', width: '', cell: (i) => i.hsn },
  { head: 'Purchase Rate', width: '', cell: (i) => rateText(i.purRate) },
  { head: 'Sale Rate', width: '', cell: (i) => rateText(i.saleRate) },
];

/** The Sale Rate an MRP gives: the MRP less the item's own GST Rate (owner, 2026-12-26). */
const rateFromMrp = (f: Form) =>
  rateText(mrpLessGst(rateValue(f.mrp) ?? 0, f.regType === TAXABLE ? gstRateNumber(f.gstRate) : 0));
/** After a change to the MRP or the GST: the Sale Rate follows. It can still be typed over, and an
 *  old item's saved rate stays until one of them changes. */
const followMrp = (before: Form, after: Form): Form => {
  if (
    before.mrp === after.mrp &&
    before.gstRate === after.gstRate &&
    before.regType === after.regType
  )
    return after;
  const rate = rateFromMrp(after);
  if (rate) return { ...after, saleRate: rate };
  return before.saleRate && before.saleRate === rateFromMrp(before)
    ? { ...after, saleRate: '' }
    : after;
};

const focusId = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);
const FIELD_IDS = {
  code: 'si-code',
  name: 'si-name',
  purRate: 'si-pur',
  saleRate: 'si-sale',
  opQty: 'si-opqty',
  opRate: 'si-oprate',
  mrp: 'si-mrp',
  barcode: 'si-barcode',
};
const CHECKED = [
  'code',
  'name',
  'opQty',
  'opRate',
  'saleRate',
  'purRate',
  'mrp',
  'barcode',
] as const;

/** Opened from a "+ New" beside an item box (2026-11-10): Back returns to that page, and a saved
 *  item is handed back to it (after its "saved" message is closed). */
export type EmbeddedItem = {
  onBack: () => void;
  onCreated: (code: string) => void;
  /** The barcode just scanned there, which no item has yet. */
  barcode?: string;
};

export function StockItemScreen({ embedded }: { embedded?: EmbeddedItem } = {}) {
  const queryClient = useQueryClient();
  const items = useQuery({
    queryKey: ['stock-items'],
    queryFn: () => unwrap(api.api['stock-items'].$get()),
  });
  const subGroups = useQuery({
    queryKey: ['stock-sub-groups'],
    queryFn: () => unwrap(api.api['stock-sub-groups'].$get()),
  });
  const subGroupOptions = (subGroups.data ?? []).map((g) => ({ value: g.code, label: g.name }));
  // Units come from Unit Master (MDA had its own fixed list here that didn't match it: Q-19).
  const units = useQuery({
    queryKey: ['misc-master', 'unit'],
    queryFn: () => unwrap(api.api['misc-masters'][':kind'].$get({ param: { kind: 'unit' } })),
  });
  const stockGroups = useQuery({
    queryKey: ['stock-groups'],
    queryFn: () => unwrap(api.api['stock-groups'].$get()),
  });
  /** A sub group's Stock Group GST Rate and HSN, to fill a blank item (was Q-33). */
  const groupDefaults = (subGrpCode: string) => {
    const under = (subGroups.data ?? []).find((g) => g.code === subGrpCode)?.under;
    return (stockGroups.data ?? []).find((g) => g.code === under);
  };

  const [form, setForm] = useState<Form>({ ...EMPTY, barcode: embedded?.barcode ?? '' });
  const [errors, setErrors] = useState<Errors>({});
  const [editing, setEditing] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [updateConfirm, setUpdateConfirm] = useState(false);
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [serialsOpen, setSerialsOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  // Billing by Serial No. (Company Settings): when off, items take no serial numbers.
  const prefs = useQuery({
    queryKey: ['preferences'],
    queryFn: () => unwrap(api.api.settings.preferences.$get()),
  });
  const serialBilling = prefs.data?.serialBilling ?? true;
  const usesSerials = serialBilling && form.serialNo && !form.isService;
  const opPieces = Math.max(0, Math.round(qtyValue(form.opQty) ?? 0));
  /** The item just saved, handed back to the calling page when its message is closed. */
  const created = useRef<string | null>(null);

  const actionRef = useRef<HTMLButtonElement>(null);
  const taxable = form.regType === TAXABLE;
  // There from the start (owner, 2026-12-27: on a new item it seemed to be gone); only goods without
  // GST have none.
  const gstBox = taxable || !form.regType;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['stock-items'] });
  const set = (patch: Partial<Form>) => setForm((f) => followMrp(f, { ...f, ...patch }));
  /** Another item that has this barcode already. */
  const barcodeTaken = (barcode: string) => {
    const key = barcodeKey(barcode);
    const other =
      key &&
      items.data?.find((i) => i.barcode && barcodeKey(i.barcode) === key && i.code !== form.code);
    return other ? msg.duplicateBarcode(other.name) : undefined;
  };
  const scanned = (barcode: string) => {
    const taken = barcodeTaken(barcode);
    set({ barcode });
    setErrors((x) => ({ ...x, barcode: taken }));
    scanSound(!taken);
  };
  useScanner(scanned, () => !!document.getElementById('si-barcode')?.offsetParent);

  /** Enter moves to the next field, as MDA's onSubmitted does. */
  const enterTo = (next: string | (() => void)) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (typeof next === 'string') focusId(next);
    else next();
  };
  const toAction = () => actionRef.current?.focus();

  const clearForm = () => {
    setForm(EMPTY);
    setErrors({});
    setEditing(null);
    focusId('si-code');
  };

  const validate = () => {
    const e: Errors = {};
    if (!form.code.trim()) e.code = msg.required;
    if (!form.name.trim()) e.name = msg.required;
    if (rateValue(form.purRate) === null) e.purRate = msg.invalidRate;
    if (rateValue(form.saleRate) === null) e.saleRate = msg.invalidRate;
    if (qtyValue(form.opQty) === null) e.opQty = msg.invalidQty;
    if (rateValue(form.opRate) === null) e.opRate = msg.invalidRate;
    if (rateValue(form.mrp) === null) e.mrp = msg.invalidRate;
    const taken = barcodeTaken(form.barcode);
    if (taken) e.barcode = taken;
    if (usesSerials && !e.opQty) {
      const q = qtyValue(form.opQty) ?? 0;
      if (!Number.isInteger(q)) e.opQty = 'Opening Stock must be a whole number of pieces.';
      else if (form.opSerials.length !== q)
        e.opQty = `Enter ${q} serial number${q === 1 ? '' : 's'} (Serial No. button).`;
    }
    setErrors(e);
    const first = CHECKED.find((k) => e[k]);
    if (first) focusId(FIELD_IDS[first]);
    return !first;
  };

  const failed = (err: unknown) => {
    const fe = err instanceof ApiError && err.status === 422 ? err.body.fieldErrors : undefined;
    const first = fe && CHECKED.find((k) => fe[k]);
    if (fe && first) {
      setErrors(Object.fromEntries(CHECKED.map((k) => [k, fe[k]])));
      focusId(FIELD_IDS[first]);
    } else {
      setMessage({
        kind: 'error',
        title: [TITLE, 'Error'],
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  /** The serial numbers go only while the item takes them; otherwise they're left alone. */
  const payload = () => {
    const { opSerials, ...rest } = form;
    return usesSerials ? { ...rest, opSerials } : rest;
  };

  async function save() {
    if (!validate()) return;
    setBusy(true);
    try {
      const i = await unwrap(api.api['stock-items'].$post({ json: payload() }));
      await refresh();
      if (embedded) created.current = i.code;
      setMessage({ kind: 'ok', title: [TITLE, 'Saved'], text: msg.saved(i.name) });
      clearForm();
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  async function doUpdate() {
    if (!editing) return;
    setBusy(true);
    try {
      const i = await unwrap(
        api.api['stock-items'][':code'].$put({ param: { code: editing.code }, json: payload() }),
      );
      await refresh();
      setMessage({ kind: 'ok', title: [TITLE, 'Updated'], text: msg.updated(i.name) });
      clearForm();
    } catch (err) {
      failed(err);
    }
    setUpdateConfirm(false);
    setBusy(false);
  }

  async function doRemove() {
    if (!editing) return;
    setBusy(true);
    try {
      await unwrap(api.api['stock-items'][':code'].$delete({ param: { code: editing.code } }));
      await refresh();
      // MDA shows this success in its error colour (stock_item_page.dart:232).
      setMessage({ kind: 'error', title: [TITLE, 'Removed'], text: msg.removed(editing.name) });
      clearForm();
    } catch (err) {
      failed(err);
    }
    setRemoveConfirm(false);
    setBusy(false);
  }

  const pick = (i: Item) => {
    setListOpen(false);
    setEditing(i);
    setErrors({});
    setForm({
      code: i.code,
      name: i.name,
      printName: i.printName,
      subGrpCode: i.subGrpCode,
      unit: i.unit,
      regType: i.regType,
      gstRate: i.gstRate,
      hsn: i.hsn,
      purRate: rateText(i.purRate),
      saleRate: rateText(i.saleRate),
      opQty: i.opQty > 0 ? String(i.opQty) : '',
      opRate: rateText(i.opRate),
      mrp: rateText(i.mrp),
      barcode: i.barcode,
      isActive: i.isActive,
      serialNo: i.serialNo,
      isService: i.isService,
      opSerials: [],
    });
    focusId('si-code');
    if (i.serialNo)
      void unwrap(api.api['stock-items'][':code'].serials.$get({ param: { code: i.code } })).then(
        (r) => setForm((f) => (f.code === i.code ? { ...f, opSerials: r.serials } : f)),
      );
  };

  const hsnField = (
    <FieldRow id="si-hsn" label="HSN No.">
      <input
        id="si-hsn"
        value={form.hsn}
        placeholder="HSN / SAC code"
        autoComplete="off"
        onChange={(e) => set({ hsn: e.target.value })}
        onKeyDown={enterTo('si-opqty')}
        className={inputClass()}
      />
    </FieldRow>
  );

  const rateField = (
    key: 'purRate' | 'saleRate' | 'opQty' | 'opRate' | 'mrp',
    label: string,
    placeholder: string,
    next: string | (() => void),
  ) => (
    <FieldRow id={FIELD_IDS[key]} label={label} error={errors[key]}>
      <div className="relative">
        <input
          id={FIELD_IDS[key]}
          value={form[key]}
          placeholder={placeholder}
          inputMode="decimal"
          autoComplete="off"
          onChange={(e) => {
            set({ [key]: e.target.value });
            setErrors((x) => ({ ...x, [key]: undefined }));
          }}
          onKeyDown={enterTo(next)}
          className={`${inputClass(errors[key])} text-right font-mono`}
        />
        {/* Where the figure came from, so it isn't a surprise. */}
        {key === 'saleRate' && form.saleRate && form.saleRate === rateFromMrp(form) && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[13px] text-muted-foreground">
            {taxable && form.gstRate
              ? `MRP less ${gstRateNumber(form.gstRate)}% GST`
              : 'Same as MRP'}
          </span>
        )}
      </div>
    </FieldRow>
  );

  return (
    <>
      <MasterPage crumb={TITLE} title={['Stock', 'Item']} onBack={embedded?.onBack}>
        <FormBlock heading="STOCK ITEM DETAILS" pairs>
          <FieldRow id="si-code" label="Item Code" required error={errors.code}>
            <input
              id="si-code"
              value={form.code}
              placeholder="Unique item code"
              autoComplete="off"
              autoFocus
              readOnly={!!editing}
              onChange={(e) => {
                set({ code: e.target.value });
                setErrors((x) => ({ ...x, code: undefined }));
              }}
              onKeyDown={enterTo('si-name')}
              className={`${inputClass(errors.code)} read-only:text-muted-foreground`}
            />
          </FieldRow>
          <FieldRow id="si-name" label="Item Name" required error={errors.name}>
            <input
              id="si-name"
              value={form.name}
              placeholder="Item name"
              autoComplete="off"
              onChange={(e) => {
                set({ name: e.target.value });
                setErrors((x) => ({ ...x, name: undefined }));
              }}
              onKeyDown={enterTo('si-print')}
              className={inputClass(errors.name)}
            />
          </FieldRow>
          <FieldRow id="si-print" label="Print Name">
            <input
              id="si-print"
              value={form.printName}
              placeholder="Name to print on bills"
              autoComplete="off"
              onChange={(e) => set({ printName: e.target.value })}
              onKeyDown={enterTo('si-subgrp')}
              className={inputClass()}
            />
          </FieldRow>
          <FieldRow id="si-subgrp" label="Under Sub Group">
            <SearchSelect
              id="si-subgrp"
              value={form.subGrpCode}
              options={subGroupOptions}
              placeholder="Select sub group…"
              onCommit={(code) =>
                setForm((f) => {
                  const g = groupDefaults(code);
                  const gst = !f.gstRate && g?.gstRate ? g.gstRate : '';
                  return followMrp(f, {
                    ...f,
                    subGrpCode: code,
                    ...(gst ? { gstRate: gst, regType: f.regType || TAXABLE } : {}),
                    ...(!f.hsn && g?.hsn ? { hsn: g.hsn } : {}),
                  });
                })
              }
              onNext={() => focusId('si-unit')}
            />
          </FieldRow>
          <FieldRow id="si-unit" label="Unit">
            <SearchSelect
              id="si-unit"
              value={form.unit}
              options={asOptions((units.data ?? []).map((u) => u.name))}
              placeholder="Select unit…"
              freeText
              onCommit={(unit) => set({ unit })}
              onNext={() => focusId('si-tax')}
            />
          </FieldRow>
          <FieldRow id="si-tax" label="Tax Type">
            <SearchSelect
              id="si-tax"
              value={form.regType}
              options={asOptions(TAX_TYPES)}
              placeholder="Select tax type…"
              // Away from Taxable, the GST Rate is cleared (stock_item_page.dart:592-596).
              onCommit={(regType) =>
                set(regType === TAXABLE ? { regType } : { regType, gstRate: '' })
              }
              // Once the pick has been drawn: goods without GST have no GST Rate box.
              onNext={() =>
                setTimeout(
                  () => document.querySelector<HTMLElement>('#si-gst, #si-hsn')?.focus(),
                  0,
                )
              }
            />
          </FieldRow>
          {gstBox && (
            <FieldRow id="si-gst" label="GST Rate">
              <SearchSelect
                id="si-gst"
                value={form.gstRate}
                options={asOptions(ITEM_GST_RATES)}
                placeholder="Select GST rate…"
                freeText
                // A rate makes it taxable.
                onCommit={(gstRate) => set(gstRate ? { gstRate, regType: TAXABLE } : { gstRate })}
                onNext={() => focusId('si-hsn')}
              />
            </FieldRow>
          )}
          {hsnField}
          {/* Opening Stock | Opening Rate over Sale Rate | Purchase Rate, then MRP (user's
              request, 2026-11-10). Opening Stock always starts a new row. */}
          <div className="col-start-1">
            {rateField('opQty', 'Opening Stock', '0.000', 'si-oprate')}
          </div>
          {rateField('opRate', 'Opening Rate', '0.00', 'si-sale')}
          {rateField('saleRate', 'Sale Rate', '0.00', 'si-pur')}
          {rateField('purRate', 'Purchase Rate', '0.00', 'si-mrp')}
          {rateField('mrp', 'MRP', '0.00', 'si-barcode')}
          {/* Enter moves to Save Item, or to Update while an item is open (MDA). */}
          <FieldRow id="si-barcode" label="Barcode" error={errors.barcode}>
            <div className="flex gap-2">
              <input
                id="si-barcode"
                value={form.barcode}
                placeholder="Scan or type"
                autoComplete="off"
                onChange={(e) => {
                  set({ barcode: e.target.value });
                  setErrors((x) => ({ ...x, barcode: undefined }));
                }}
                onKeyDown={enterTo(toAction)}
                className={`${inputClass(errors.barcode)} min-w-0 font-mono placeholder:font-sans`}
              />
              <ScanButton onClick={() => setScanOpen(true)} className="h-[42px]" />
            </div>
          </FieldRow>
          <FieldRow id="si-status" label="Status">
            <select
              id="si-status"
              value={form.isActive ? 'Active' : 'Inactive'}
              onChange={(e) => set({ isActive: e.target.value === 'Active' })}
              className={inputClass()}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </FieldRow>
          {/* Tyres carry a serial number each; a service (fitting, claim service charge) is
              billed but never in stock (2026-12-02). */}
          <FieldRow id="si-serial" label="Serial No.">
            <div className="flex h-[42px] items-center gap-3 max-sm:h-12">
              <label className="flex cursor-pointer items-center gap-2 text-[15px]">
                <input
                  id="si-serial"
                  type="checkbox"
                  checked={form.serialNo && !form.isService}
                  disabled={form.isService}
                  onChange={(e) => set({ serialNo: e.target.checked })}
                  className="size-4 accent-primary"
                />
                Yes
              </label>
              {usesSerials && (
                <button
                  type="button"
                  onClick={() => setSerialsOpen(true)}
                  className={`ml-auto h-10 whitespace-nowrap border-[1.5px] px-3 text-[14px] font-semibold ${
                    form.opSerials.length === opPieces
                      ? 'border-foreground'
                      : 'border-destructive text-destructive'
                  }`}
                >
                  Opening Serials {form.opSerials.length}/{opPieces}
                </button>
              )}
            </div>
            {!serialBilling && form.serialNo && (
              <p className="m-0 mt-1 text-[12px] text-muted-foreground">
                Billing by Serial No. is off in Company Settings.
              </p>
            )}
          </FieldRow>
          <FieldRow id="si-service" label="Service">
            <label className="flex h-[42px] cursor-pointer items-center gap-2 text-[15px] max-sm:h-12">
              <input
                id="si-service"
                type="checkbox"
                checked={form.isService}
                onChange={(e) =>
                  set(
                    e.target.checked
                      ? { isService: true, serialNo: false, opQty: '', opRate: '' }
                      : { isService: false },
                  )
                }
                className="size-4 accent-primary"
              />
              Service, not kept in stock
            </label>
          </FieldRow>
        </FormBlock>
        <ActionBar
          wide
          editing={!!editing}
          busy={busy}
          saveLabel="Save Item"
          actionRef={actionRef}
          onView={() => setListOpen(true)}
          onCancel={clearForm}
          onSave={() => void save()}
          onUpdate={() => validate() && setUpdateConfirm(true)}
          onRemove={() => setRemoveConfirm(true)}
        />
      </MasterPage>

      <RecordList
        title={['Stock', 'Item']}
        search={{ placeholder: 'Search by code or name', find: findItems }}
        noneFound={msg.noneFound}
        hint="↑ ↓ navigate  •  Enter select  •  Double-click row  •  Esc close"
        open={listOpen}
        rows={items.data ?? []}
        rowKey={(i) => i.code}
        columns={viewColumns}
        onPick={pick}
        onClose={() => setListOpen(false)}
      />
      <ConfirmUpdate
        open={updateConfirm}
        title={['Update', TITLE]}
        text={msg.updateConfirm(form.name.trim())}
        onCancel={() => setUpdateConfirm(false)}
        onConfirm={doUpdate}
        busy={busy}
      />
      <ConfirmDelete
        open={removeConfirm}
        title={['Remove', TITLE]}
        text={msg.deleteConfirm(editing?.name ?? '')}
        confirmLabel="Remove"
        onCancel={() => setRemoveConfirm(false)}
        onConfirm={doRemove}
        busy={busy}
      />
      <PrintList
        title="Stock Item List"
        rows={items.data ?? []}
        rowKey={(i) => i.code}
        columns={printColumns}
      />
      <ScanDialog open={scanOpen} onCode={scanned} onClose={() => setScanOpen(false)} />
      <SerialEntryDialog
        open={serialsOpen}
        itemName={form.name || 'Item'}
        count={opPieces}
        values={form.opSerials}
        onClose={() => setSerialsOpen(false)}
        onSave={(opSerials) => {
          set({ opSerials });
          setErrors((x) => ({ ...x, opQty: undefined }));
          setSerialsOpen(false);
        }}
      />
      <MessageDialog
        open={!!message}
        kind={message?.kind}
        title={message?.title ?? [TITLE, '']}
        text={message?.text ?? ''}
        onClose={() => {
          setMessage(null);
          const code = created.current;
          created.current = null;
          if (embedded && code) embedded.onCreated(code);
        }}
      />
    </>
  );
}
