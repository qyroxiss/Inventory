// Tyre Claim (2026-12-02, for tyre dealers), laid out after the dealer's paper register:
//   - The claim: Claim No., Date, the customer (a ledger, or a typed name) with Mobile and
//     Vehicle No.
//   - The old tyre: Tyre Size, Serial No., where it was bought (Supplier), its bill's number and
//     date and a photo or PDF of it, the dealer it came through (Adv) and the day it went out of
//     the showroom to the company.
//   - Claim Amount + Service Charge = what the customer pays.
//   - Tyre Given: a tyre from stock, picked by serial number; saving makes a Sale bill for the
//     claim amount and the service charge (the service item), Cash or Credit.
//   - Receive: the company's tyre comes into stock and the claim is Received; Undo takes it back.
// Logic: packages/services/src/claims.ts.

import { cleanSerial, round2 } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, unwrap, type OkBody } from '../../api.ts';
import { BarIcon } from '../../components/BarIcon.tsx';
import { ConfirmDelete, Dialog } from '../../components/Dialog.tsx';
import { SerialPickBox, type SerialChoice } from '../../components/Serials.tsx';
import { toast } from '../../components/Toast.tsx';
import { fa } from '../../format.ts';
import { DateBox, defaultVoucherDate, errorText } from '../vouchers/shared.tsx';
import {
  DeleteHead,
  DeleteRow,
  ListFooter,
  useListDelete,
  type Doc,
} from '../../food/ListDelete.tsx';
import { useClaimWords } from './claimWords.ts';
import { PrintInvoice } from './print.tsx';
import {
  BAR_BTN,
  Cell,
  Chip,
  Lookup,
  NumBox,
  ReadOnly,
  Total,
  TransactionPage,
  boxClass,
  dmy,
  useOnce,
} from './shared.tsx';
import { useCanEdit } from '../../access.tsx';

type SaleSetup = OkBody<Awaited<ReturnType<typeof api.api.sales.setup.$get>>>;
type Customer = SaleSetup['customers'][number];
type Item = SaleSetup['items'][number];
type ClaimRow = OkBody<Awaited<ReturnType<typeof api.api.claims.$get>>>[number];

type Form = {
  claimNo: string;
  claimDate: string;
  customer: Customer | null;
  custName: string;
  mobile: string;
  vehicleNo: string;
  supplier: string;
  tyreSize: string;
  serialNo: string;
  billNo: string;
  billDate: string;
  /** The old bill's scan: undefined = unchanged, null = removed, else a new data: URL. */
  billFile: string | null | undefined;
  billFileName: string;
  hasFile: boolean;
  adv: string;
  outDate: string;
  claimAmount: string;
  serviceCharge: string;
  remark: string;
  given: boolean;
  item: Item | null;
  serial: string;
  location: string;
  serviceItemCode: string;
  isCash: boolean;
  cashAccount: string;
};

const num = (s: string) => Number(s) || 0;
const MAX_FILE = 1_500_000;

/** A photo is made smaller (longest side 1600 px, JPEG) so it travels quickly; a PDF goes as
 *  it is, up to 1.5 MB. */
async function fileToDataUrl(f: File): Promise<string> {
  const raw = await new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(f);
  });
  if (!f.type.startsWith('image/')) {
    if (f.size > MAX_FILE) throw new Error('The PDF is too large (up to 1.5 MB).');
    return raw;
  }
  const img = await new Promise<HTMLImageElement>((ok, fail) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => fail(new Error('That photo could not be read.'));
    i.src = raw;
  });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/jpeg', 0.72);
  if (out.length > MAX_FILE * 1.37) throw new Error('The photo is too large even when reduced.');
  return out;
}

/** Opens a stored scan in a new tab. */
function openDataUrl(url: string) {
  const [head, body] = url.split(',');
  const type = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'application/octet-stream';
  const bytes = Uint8Array.from(atob(body ?? ''), (ch) => ch.charCodeAt(0));
  window.open(URL.createObjectURL(new Blob([bytes], { type })), '_blank');
}

export function TyreClaimScreen() {
  const w = useClaimWords();
  const canEdit = useCanEdit();
  const once = useOnce();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['book-me'], queryFn: () => unwrap(api.api.book.me.$get()) });
  const sale = useQuery({
    queryKey: ['sale-setup'],
    queryFn: () => unwrap(api.api.sales.setup.$get()),
    staleTime: 0,
  });
  const setup = useQuery({
    queryKey: ['claim-setup'],
    queryFn: () => unwrap(api.api.claims.setup.$get()),
    staleTime: 0,
    gcTime: 0,
  });

  const blank = (claimNo: string): Form => ({
    claimNo,
    claimDate: defaultVoucherDate(me.data?.fyFrom, me.data?.fyTo),
    customer: null,
    custName: '',
    mobile: '',
    vehicleNo: '',
    supplier: '',
    tyreSize: '',
    serialNo: '',
    billNo: '',
    billDate: '',
    billFile: undefined,
    billFileName: '',
    hasFile: false,
    adv: '',
    outDate: '',
    claimAmount: fa(0),
    serviceCharge: fa(0),
    remark: '',
    given: false,
    item: null,
    serial: '',
    location: '',
    serviceItemCode: setup.data?.serviceItems[0]?.code ?? '',
    isCash: true,
    cashAccount: sale.data?.cashAccounts[0]?.code ?? '',
  });

  const [f, setF] = useState<Form | null>(null);
  const [editing, setEditing] = useState<ClaimRow | null>(null);
  const [saleBillNo, setSaleBillNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [list, setList] = useState<ClaimRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  // The tyre given's serial numbers in stock, offered in its Serial No. box (2026-12-03).
  const [stock, setStock] = useState<SerialChoice[]>([]);
  const [receiving, setReceiving] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!setup.data || !sale.data || !me.data || started.current) return;
    started.current = true;
    setF(blank(setup.data.nextNo));
  }, [setup.data, sale.data, me.data]);

  if (!f || !setup.data || !sale.data || !me.data) {
    return <TransactionPage title={w.title}>{null}</TransactionPage>;
  }
  const set = (p: Partial<Form>) => setF((x) => ({ ...x!, ...p }));
  const data = sale.data;
  const serialOn = data.serialBilling;
  const tyres = data.items.filter((i) => i.isActive && !i.isService);
  const total = round2(num(f.claimAmount) + num(f.serviceCharge));
  const status = editing?.status ?? '';
  const locked = status === 'Received' || status === 'Cancelled';

  const fresh = async () => {
    const s = await setup.refetch();
    void sale.refetch();
    setF(blank(s.data?.nextNo ?? ''));
    setEditing(null);
    setSaleBillNo('');
  };

  const loadSerials = async (item: Item | null = f.item, location = f.location) => {
    if (!item) return;
    try {
      const rows = await unwrap(
        api.api.serials['in-stock'].$get({
          query: { item: item.code, ...(location.trim() ? { godown: location.trim() } : {}) },
        }),
      );
      setStock(rows.map((r) => ({ serial: r.serial, note: r.godown })));
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  const save = async () => {
    if (!f.custName.trim()) return toast('Customer name is required.', 'error');
    if (f.given) {
      if (!f.item) return toast(`Choose the ${w.thing} given.`, 'error');
      if (serialOn && f.item.serialNo && !f.serial)
        return toast(`Pick the serial number of the ${w.thing} given.`, 'error');
      if (num(f.serviceCharge) > 0 && !f.serviceItemCode)
        return toast('Make a Service item (Stock Item › Service) for the service charge.', 'error');
      if (!f.isCash && !f.customer) return toast('A credit bill needs a customer ledger.', 'error');
    }
    setSaving(true);
    const json = {
      claimNo: f.claimNo.trim(),
      claimDate: f.claimDate,
      custCode: f.customer?.code ?? null,
      custName: f.custName,
      mobile: f.mobile,
      vehicleNo: f.vehicleNo,
      supplier: f.supplier,
      tyreSize: f.tyreSize,
      serialNo: f.serialNo,
      billNo: f.billNo,
      billDate: f.billDate || null,
      ...(f.billFile === undefined ? {} : { billFile: f.billFile, billFileName: f.billFileName }),
      adv: f.adv,
      outDate: f.outDate || null,
      claimAmount: num(f.claimAmount),
      serviceCharge: num(f.serviceCharge),
      remark: f.remark,
      replacement: f.given
        ? {
            itemCode: f.item!.code,
            serial: f.serial,
            location: f.location,
            serviceItemCode: f.serviceItemCode,
            isCash: f.isCash,
            cashAccount: f.isCash ? f.cashAccount || null : null,
          }
        : null,
    };
    try {
      const r = editing
        ? await unwrap(api.api.claims.$put({ json }))
        : await unwrap(api.api.claims.$post({ json }));
      toast(
        `Claim ${r.claimNo} ${editing ? 'updated' : 'saved'}${r.saleBillNo ? `, Sale bill ${r.saleBillNo}` : ''}`,
      );
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await fresh();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setSaving(false);
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; its number moves up, unless it was typed by hand. */
  const afterDelete = async (gone: string[]) => {
    const rows = await unwrap(api.api.claims.$get());
    setList((was) => (was ? rows : was));
    if (editing && gone.includes(editing.claimNo)) return fresh();
    const given = setup.data.nextNo;
    const next = (await setup.refetch()).data?.nextNo;
    if (!editing && next) setF((x) => (x?.claimNo === given ? { ...x, claimNo: next } : x));
  };

  const open = async (no: string) => {
    setList(null);
    const { claim: c } = await unwrap(api.api.claims.doc.$get({ query: { no } }));
    if (!c) return;
    const r = c.replacement;
    setF({
      claimNo: c.claimNo,
      claimDate: c.claimDate,
      customer: data.customers.find((x) => x.code === c.custCode) ?? null,
      custName: c.custName,
      mobile: c.mobile,
      vehicleNo: c.vehicleNo,
      supplier: c.supplier,
      tyreSize: c.tyreSize,
      serialNo: c.serialNo,
      billNo: c.billNo,
      billDate: c.billDate,
      billFile: undefined,
      billFileName: c.billFileName,
      hasFile: c.hasFile,
      adv: c.adv,
      outDate: c.outDate,
      claimAmount: fa(c.claimAmount),
      serviceCharge: fa(c.serviceCharge),
      remark: c.remark,
      given: !!r,
      item: r ? (data.items.find((i) => i.code === r.itemCode) ?? null) : null,
      serial: r?.serial ?? '',
      location: r?.location ?? '',
      serviceItemCode: r?.serviceItemCode || (setup.data.serviceItems[0]?.code ?? ''),
      isCash: r?.isCash ?? true,
      cashAccount: r?.cashAccount || (data.cashAccounts[0]?.code ?? ''),
    });
    setEditing(c);
    setSaleBillNo(c.saleBillNo);
    if (c.status === 'Cancelled')
      toast(`Claim ${c.claimNo} is cancelled; shown for reference.`, 'error');
  };

  const showFile = async () => {
    if (typeof f.billFile === 'string') return openDataUrl(f.billFile);
    try {
      const r = await unwrap(api.api.claims.file.$get({ query: { no: f.claimNo } }));
      if (r.file) openDataUrl(r.file.file);
    } catch (err) {
      toast(errorText(err), 'error');
    }
  };

  const doCancel = async () => {
    setSaving(true);
    try {
      await unwrap(api.api.claims.cancel.$post({ json: { claimNo: f.claimNo } }));
      toast(`Claim ${f.claimNo} cancelled`);
      await fresh();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setConfirm(false);
    setSaving(false);
  };

  const undoReceive = async () => {
    setSaving(true);
    try {
      await unwrap(api.api.claims['undo-receive'].$post({ json: { claimNo: f.claimNo } }));
      toast(`Claim ${f.claimNo} is Pending again`);
      await open(f.claimNo);
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setSaving(false);
  };

  const text = (
    key:
      'mobile' | 'vehicleNo' | 'supplier' | 'tyreSize' | 'serialNo' | 'billNo' | 'adv' | 'remark',
    upper = false,
  ) => (
    <input
      id={`tc-${key}`}
      value={f[key]}
      autoComplete="off"
      disabled={locked}
      onChange={(e) => set({ [key]: upper ? e.target.value.toUpperCase() : e.target.value })}
      className={`${boxClass()} ${upper ? 'font-mono uppercase' : ''}`}
    />
  );
  const date = (key: 'billDate' | 'outDate') => (
    <DateBox
      id={`tc-${key}`}
      value={f[key]}
      format={dmy}
      placeholder="dd-mm-yyyy"
      className={boxClass()}
      onChange={(d) => set({ [key]: d })}
    />
  );
  // Tinted panels without a border, and more room between fields (2026-12-05, "the bill pages
  // look congested").
  const section = 'flex flex-col gap-2 bg-accent/40 px-4 py-2.5 max-md:px-3';
  const heading = 'm-0 font-mono text-xs font-medium uppercase tracking-[0.12em] text-primary-text';

  return (
    <>
      <TransactionPage
        title={w.title}
        chips={
          <>
            {editing && <Chip tone="warn">Editing {editing.claimNo}</Chip>}
            {status && <Chip tone={status === 'Received' ? 'ok' : 'warn'}>{status}</Chip>}
          </>
        }
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto">
          {/* ── The claim ── */}
          <div className="grid grid-cols-[1fr_minmax(150px,1.2fr)_3fr_2fr_2fr] gap-x-3.5 gap-y-2 max-lg:grid-cols-3 max-md:grid-cols-2">
            <Cell id="tc-no" label="Claim No." required>
              {editing ? (
                <ReadOnly text={f.claimNo} strong />
              ) : (
                <input
                  id="tc-no"
                  value={f.claimNo}
                  autoComplete="off"
                  onChange={(e) => set({ claimNo: e.target.value })}
                  className={`${boxClass()} font-mono font-bold`}
                />
              )}
            </Cell>
            <Cell id="tc-date" label="Date" required>
              <DateBox
                id="tc-date"
                value={f.claimDate}
                min={me.data.fyFrom}
                max={me.data.fyTo}
                format={dmy}
                className={boxClass()}
                onChange={(claimDate) => set({ claimDate })}
              />
            </Cell>
            <Cell id="tc-cust" label="Name" required className="max-md:col-span-2">
              <Lookup<Customer>
                id="tc-cust"
                value={
                  f.customer ?? (f.custName ? ({ code: '', name: f.custName } as Customer) : null)
                }
                items={data.customers.map((c) => ({ ...c, extra: c.mobile }))}
                hint="Customer ledger, or type a name"
                onChange={(c) =>
                  set({ customer: c, custName: c.name, mobile: f.mobile || c.mobile })
                }
                onFreeText={(name) => set({ customer: null, custName: name, isCash: true })}
              />
            </Cell>
            <Cell id="tc-mobile" label="Mobile">
              {text('mobile')}
            </Cell>
            <Cell id="tc-vehicleNo" label="Vehicle No.">
              {text('vehicleNo', true)}
            </Cell>
          </div>

          {/* ── The old tyre ── */}
          <div className={section}>
            <h2 className={heading}>Claimed {w.Thing}</h2>
            <div className="grid grid-cols-4 gap-x-3.5 gap-y-2 max-lg:grid-cols-2">
              <Cell id="tc-tyreSize" label={w.size}>
                {text('tyreSize')}
              </Cell>
              <Cell id="tc-serialNo" label={w.serial}>
                {text('serialNo', true)}
              </Cell>
              <Cell id="tc-supplier" label="Supplier (bought from)">
                {text('supplier')}
              </Cell>
              <Cell id="tc-adv" label="Adv (dealer)">
                {text('adv')}
              </Cell>
              <Cell id="tc-billNo" label="Bill No.">
                {text('billNo')}
              </Cell>
              <Cell id="tc-billDate" label="Bill Date">
                {date('billDate')}
              </Cell>
              <Cell label="Bill Scan">
                <div className="flex gap-1.5">
                  <label className="flex h-[34px] flex-1 cursor-pointer items-center justify-center border-[1.5px] border-foreground px-2 text-[14px] font-semibold">
                    {f.billFile || f.hasFile ? 'Change' : 'Scan / Upload'}
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      capture="environment"
                      className="hidden"
                      disabled={locked}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        void fileToDataUrl(file)
                          .then((url) =>
                            set({ billFile: url, billFileName: file.name, hasFile: true }),
                          )
                          .catch((err: unknown) => toast(errorText(err), 'error'));
                      }}
                    />
                  </label>
                  {(f.billFile || f.hasFile) && (
                    <>
                      <button
                        type="button"
                        onClick={() => void showFile()}
                        className="h-[34px] border-[1.5px] border-foreground px-2 text-[14px] font-semibold"
                      >
                        View
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => set({ billFile: null, billFileName: '', hasFile: false })}
                        aria-label="Remove scan"
                        className="h-[34px] border-[1.5px] border-destructive px-2 text-[14px] font-semibold text-destructive"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </Cell>
              <Cell id="tc-outDate" label="Out of Showroom">
                {date('outDate')}
              </Cell>
            </div>
          </div>

          {/* ── Amounts and the tyre given ── */}
          <div className={section}>
            <div className="flex flex-wrap items-center gap-x-4">
              <h2 className={heading}>Claim Amount &amp; {w.Thing} Given</h2>
              <label className="flex h-[30px] cursor-pointer items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={f.given}
                  disabled={locked}
                  onChange={(e) => set({ given: e.target.checked })}
                  className="size-4 accent-primary"
                />
                {w.Thing} given now (makes a Sale bill)
              </label>
              {saleBillNo && (
                <button
                  type="button"
                  onClick={() => setPrintOpen(true)}
                  className="ml-auto h-[30px] border-[1.5px] border-foreground px-3 text-sm font-semibold"
                >
                  Print Bill {saleBillNo}
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-x-3.5 gap-y-2 max-lg:grid-cols-2">
              <Cell id="tc-claimAmount" label="Claim Amount (incl. GST)">
                <NumBox
                  id="tc-claimAmount"
                  format={fa}
                  value={f.claimAmount}
                  onChange={(claimAmount) => set({ claimAmount })}
                />
              </Cell>
              <Cell id="tc-serviceCharge" label="Service Charge (incl. GST)">
                <NumBox
                  id="tc-serviceCharge"
                  format={fa}
                  value={f.serviceCharge}
                  onChange={(serviceCharge) => set({ serviceCharge })}
                />
              </Cell>
              <Cell label="Total">
                <ReadOnly text={fa(total)} right strong />
              </Cell>
              <Cell id="tc-remark" label="Remark">
                {text('remark')}
              </Cell>
            </div>
            {f.given && (
              <div className="grid grid-cols-[3fr_2fr_2fr_2fr_auto_2fr] items-end gap-x-3.5 gap-y-2 max-lg:grid-cols-2">
                <Cell
                  id="tc-item"
                  label={`${w.Thing} Given`}
                  required
                  className="max-lg:col-span-2"
                >
                  <Lookup<Item>
                    id="tc-item"
                    value={f.item}
                    items={tyres}
                    hint={`Type to search the ${w.thing}`}
                    onChange={(item) => {
                      set({ item, serial: '' });
                      if (serialOn && item.serialNo) {
                        void loadSerials(item);
                        requestAnimationFrame(() => document.getElementById('tc-sn')?.focus());
                      }
                    }}
                  />
                </Cell>
                <Cell label="Serial No.">
                  {serialOn && f.item?.serialNo ? (
                    <SerialPickBox
                      id="tc-sn"
                      value={f.serial}
                      choices={stock}
                      error={!f.serial}
                      onPick={(serial) => set({ serial })}
                    />
                  ) : (
                    <ReadOnly text="—" />
                  )}
                </Cell>
                <Cell id="tc-location" label="Location">
                  {data.godowns.length ? (
                    <select
                      id="tc-location"
                      value={f.location}
                      onChange={(e) => {
                        set({ location: e.target.value, serial: '' });
                        void loadSerials(f.item, e.target.value);
                      }}
                      className={boxClass()}
                    >
                      <option value="">—</option>
                      {data.godowns.map((g) => (
                        <option key={g.code} value={g.name}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <ReadOnly text="—" />
                  )}
                </Cell>
                <Cell id="tc-service" label="Service Item">
                  <select
                    id="tc-service"
                    value={f.serviceItemCode}
                    onChange={(e) => set({ serviceItemCode: e.target.value })}
                    className={boxClass(num(f.serviceCharge) > 0 && !f.serviceItemCode)}
                  >
                    <option value="">
                      {setup.data.serviceItems.length ? '—' : 'None: make one in Stock Item'}
                    </option>
                    {setup.data.serviceItems.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Cell>
                <div
                  role="radiogroup"
                  aria-label="Payment"
                  className="flex h-[34px] items-center gap-3 text-sm"
                >
                  {(['Cash', 'Credit'] as const).map((m) => (
                    <label key={m} className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="radio"
                        checked={f.isCash === (m === 'Cash')}
                        onChange={() => set({ isCash: m === 'Cash' })}
                        className="accent-primary"
                      />
                      {m}
                    </label>
                  ))}
                </div>
                {f.isCash ? (
                  <Cell id="tc-cash" label="Cash / Bank A/c">
                    <select
                      id="tc-cash"
                      value={f.cashAccount}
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
                ) : (
                  <span />
                )}
              </div>
            )}
          </div>

          {/* ── Received from the company ── */}
          {editing?.status === 'Received' && (
            <div className={`${section} flex-row flex-wrap items-center gap-x-5`}>
              <h2 className={heading}>Received</h2>
              <Total label="Date" value={dmy(editing.receivedDate)} />
              <Total label={w.Thing} value={editing.recvItemName} />
              {editing.recvSerial && <Total label="Serial No." value={editing.recvSerial} />}
            </div>
          )}
        </div>

        <div className="page-acts flex flex-none flex-wrap items-center gap-2.5 border-t-[3px] border-double border-foreground pt-2 max-sm:[&>button]:flex-[1_1_40%]">
          <button
            type="button"
            onClick={async () => {
              try {
                setList(await unwrap(api.api.claims.$get()));
              } catch (err) {
                toast(errorText(err), 'error');
              }
            }}
            className={BAR_BTN}
          >
            <BarIcon of="View" />
            View
          </button>
          <button type="button" onClick={() => void fresh()} className={BAR_BTN}>
            <BarIcon of="New" />
            New
          </button>
          {editing?.status === 'Pending' && (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setReceiving(true)}
              className={BAR_BTN}
            >
              <BarIcon of="Receive" />
              Receive
            </button>
          )}
          {editing?.status === 'Received' && (
            <button
              type="button"
              disabled={!canEdit || saving}
              onClick={() => void undoReceive()}
              className={BAR_BTN}
            >
              <BarIcon of="Clear" />
              Undo Receive
            </button>
          )}
          {/* Only on a saved claim brought back; there's nothing to cancel on a new one. */}
          {editing && (
            <button
              type="button"
              disabled={status !== 'Pending' || !canEdit}
              onClick={() => setConfirm(true)}
              className={`${BAR_BTN} border-destructive text-destructive`}
            >
              <BarIcon of="Cancel" />
              Cancel Claim
            </button>
          )}
          <span className="flex-1 max-sm:hidden" />
          <button
            type="button"
            onClick={() => void once(save)}
            disabled={saving || !canEdit || locked}
            className="flex h-11 min-w-[200px] cursor-pointer items-center justify-between gap-4 bg-primary px-[22px] text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60 max-sm:order-last max-sm:w-full max-sm:min-w-0"
          >
            <span>{saving ? 'Saving...' : editing ? 'Update' : 'Save'}</span>
            <span aria-hidden="true" className="text-xl">
              →
            </span>
          </button>
        </div>
      </TransactionPage>

      <ReceiveDialog
        open={receiving}
        claimNo={f.claimNo}
        items={tyres}
        godowns={data.godowns}
        serialOn={serialOn}
        fyFrom={me.data.fyFrom}
        fyTo={me.data.fyTo}
        onClose={() => setReceiving(false)}
        onDone={async () => {
          setReceiving(false);
          await open(f.claimNo);
        }}
      />
      <ClaimList
        open={!!list}
        rows={list ?? []}
        onPick={(r) => void open(r.claimNo)}
        onClose={() => setList(null)}
        onDeleted={afterDelete}
      />
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Claim']}
        text={`Cancel claim ${f.claimNo}?${saleBillNo ? ` Its Sale bill ${saleBillNo} is cancelled too, and the ${w.thing} goes back into stock.` : ''}`}
        confirmLabel="Cancel claim"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void doCancel()}
        busy={saving}
      />
      <PrintInvoice
        kind="sale"
        open={printOpen}
        defaultNo={saleBillNo}
        onDone={() => setPrintOpen(false)}
      />
    </>
  );
}

/** The company sent a tyre: which one, its serial number, and the day. */
function ReceiveDialog({
  open,
  claimNo,
  items,
  godowns,
  serialOn,
  fyFrom,
  fyTo,
  onClose,
  onDone,
}: {
  open: boolean;
  claimNo: string;
  items: Item[];
  godowns: { code: string; name: string }[];
  serialOn: boolean;
  fyFrom: string | null;
  fyTo: string | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const w = useClaimWords();
  const [date, setDate] = useState('');
  const [item, setItem] = useState<Item | null>(null);
  const [serial, setSerial] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setDate(defaultVoucherDate(fyFrom, fyTo));
    setItem(null);
    setSerial('');
    setLocation('');
  }, [open]);
  const go = async () => {
    if (!item) return toast(`Choose the ${w.thing} received.`, 'error');
    setBusy(true);
    try {
      await unwrap(
        api.api.claims.receive.$post({
          json: {
            claimNo,
            receivedDate: date,
            itemCode: item.code,
            serial: cleanSerial(serial),
            location,
          },
        }),
      );
      toast(`Claim ${claimNo} received`);
      await onDone();
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} title={['Receive', 'Claim']} className="w-[560px]">
      <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-3">
        <p className="m-0 text-sm text-muted-foreground">
          The {w.thing} the company sent comes into stock (at its purchase rate) and the claim is
          marked Received.
        </p>
        <div className="grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
          <Cell id="rc-date" label="Received Date" required>
            <DateBox
              id="rc-date"
              value={date}
              min={fyFrom}
              max={fyTo}
              format={dmy}
              className={boxClass()}
              onChange={setDate}
            />
          </Cell>
          <Cell id="rc-location" label="Location">
            {godowns.length ? (
              <select
                id="rc-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={boxClass()}
              >
                <option value="">—</option>
                {godowns.map((g) => (
                  <option key={g.code} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            ) : (
              <ReadOnly text="—" />
            )}
          </Cell>
          <Cell
            id="rc-item"
            label={`${w.Thing} Received`}
            required
            className="col-span-2 max-sm:col-span-1"
          >
            <Lookup<Item>
              id="rc-item"
              value={item}
              items={items}
              hint={`Type to search the ${w.thing}`}
              onChange={setItem}
            />
          </Cell>
          {serialOn && item?.serialNo && (
            <Cell
              id="rc-serial"
              label="Serial No."
              required
              className="col-span-2 max-sm:col-span-1"
            >
              <input
                id="rc-serial"
                value={serial}
                autoComplete="off"
                onChange={(e) => setSerial(e.target.value)}
                className={`${boxClass()} font-mono uppercase`}
              />
            </Cell>
          )}
        </div>
        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void go()}
            className="flex h-11 items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:opacity-60"
          >
            Receive
          </button>
        </div>
      </div>
    </Dialog>
  );
}

const docOf = (r: ClaimRow): Doc => ({
  key: r.claimNo,
  no: r.claimNo,
  who: r.custName,
  amount: r.total,
  cancelled: r.status === 'Cancelled',
});

function ClaimList({
  open,
  rows,
  onPick,
  onClose,
  onDeleted,
}: {
  open: boolean;
  rows: ClaimRow[];
  onPick: (r: ClaimRow) => void;
  onClose: () => void;
  /** Some were deleted from the list (Food & Dairy, the Admin). */
  onDeleted: (keys: string[]) => Promise<void>;
}) {
  const w = useClaimWords();
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      !q ||
      [r.claimNo, r.custName, r.mobile, r.vehicleNo, r.serialNo].some((v) =>
        v.toLowerCase().includes(q),
      ),
  );
  const cols =
    'grid grid-cols-[70px_92px_minmax(0,1fr)_110px_96px_84px] gap-3 max-sm:grid-cols-[60px_minmax(0,1fr)_84px] max-sm:gap-2';
  const del = useListDelete({
    kind: 'claim',
    noun: 'claim',
    open,
    rows: shown,
    doc: docOf,
    onDeleted,
  });
  return (
    <Dialog open={open} onClose={onClose} title={w.list} className="w-[820px]">
      <div className="px-[26px] pt-3 max-sm:px-4">
        <input
          value={find}
          autoFocus
          autoComplete="off"
          placeholder="Find by claim no., name, mobile, vehicle or serial no."
          onChange={(e) => setFind(e.target.value)}
          className={boxClass()}
        />
      </div>
      <DeleteHead del={del}>
        <div
          className={`${cols} mt-3 border-y border-border px-[26px] py-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-sm:px-4`}
        >
          <span>Claim</span>
          <span className="max-sm:hidden">Date</span>
          <span>Name</span>
          <span className="max-sm:hidden">Vehicle</span>
          <span className="max-sm:hidden text-right">Total</span>
          <span>Status</span>
        </div>
      </DeleteHead>
      <div className="h-[46vh] overflow-y-auto max-sm:h-auto max-sm:max-h-[50vh]">
        {shown.length === 0 && (
          <p className="m-0 px-[26px] py-8 text-center text-sm text-muted-foreground">No claims.</p>
        )}
        {shown.map((r) => (
          <DeleteRow key={r.claimNo} del={del} doc={docOf(r)}>
            <button
              type="button"
              onClick={() => onPick(r)}
              className={`${cols} min-h-11 w-full cursor-pointer items-center border-b border-border px-[26px] text-left text-sm hover:bg-accent max-sm:px-4 ${r.status === 'Cancelled' ? 'text-muted-foreground line-through' : ''}`}
            >
              <span className="font-mono text-xs font-semibold">{r.claimNo}</span>
              <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
                {dmy(r.claimDate)}
              </span>
              <span className="truncate">{r.custName}</span>
              <span className="truncate font-mono text-xs max-sm:hidden">{r.vehicleNo}</span>
              <span className="text-right font-mono max-sm:hidden">{fa(r.total)}</span>
              <span
                className={`text-xs font-semibold ${r.status === 'Pending' ? 'text-amber-700 dark:text-amber-400' : ''}`}
              >
                {r.status}
              </span>
            </button>
          </DeleteRow>
        ))}
      </div>
      <ListFooter del={del} onClose={onClose} />
    </Dialog>
  );
}
