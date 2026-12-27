// The Owner Panel's money (step 3, 2026-12-02; the owner's second round, 2026-12-27): the Payments
// tab, and what can be done with one payment wherever it is listed: a receipt to print or send,
// a correction, or deleting it (with Valid Till going back when it was the last renewal).

import {
  PAYMENT_MODES,
  amountInWords,
  balanceText,
  indiaToday,
  receiptMessage,
  receiptNo,
  rupeesText,
} from '@qi/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, unwrap, type OkBody } from '../api.ts';
import { Dialog } from '../components/Dialog.tsx';
import { InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { Waiting } from '../components/Logo.tsx';
import { toast } from '../components/Toast.tsx';
import { Icon } from '../components/Icon.tsx';
import { download, excelFile } from './gst/gst-export.tsx';
import {
  ICON,
  Notice,
  ShareDialog,
  SmallButton,
  errorText,
  fieldsOf,
  supportFrom,
  useOwnerRun,
  useOwnerSettings,
  type Account,
  type OwnerSettings,
  type Share,
} from './OwnerParts.tsx';
import { HEAD, dateBox, dmy, rupees, selectBox, typedMoney } from './OwnerViews.tsx';
import { DateBox } from './vouchers/shared.tsx';

export type Payment = OkBody<
  Awaited<ReturnType<(typeof api.api.owner.payments)['$get']>>
>['payments'][number];

/** What the money was for: "Standard, 12 months, till 26-12-2027". */
const paidFor = (p: Payment) =>
  p.months
    ? `${p.planName ? `${p.planName}, ` : ''}${p.months} month${p.months === 1 ? '' : 's'}, till ${p.validTillAfter ? dmy(p.validTillAfter) : 'no limit'}`
    : 'Payment only';

// ── The receipt ───────────────────────────────────────────────────────────────────

function Receipt({
  p,
  s,
  address,
  gstin,
}: {
  p: Payment;
  s?: OwnerSettings;
  address: string;
  gstin: string;
}) {
  const from = s?.businessName || s?.supportName || 'Q Inventory';
  const row = (label: string, value: ReactNode, strong = false) => (
    <div
      className={`flex items-baseline justify-between gap-6 border-b border-[#d8d3c6] py-2 ${strong ? 'text-[17px] font-semibold' : 'text-[15px]'}`}
    >
      <span className={strong ? '' : 'text-[#5b5b55]'}>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
  return (
    <div className="flex flex-col gap-5 bg-white p-7 font-sans text-[#161614] max-sm:p-4 print:p-0">
      <div className="flex items-start justify-between gap-6 border-b-2 border-[#161614] pb-4">
        <div className="min-w-0">
          <div className="font-serif text-[28px] leading-tight">{from}</div>
          {s?.businessAddress && (
            <div className="whitespace-pre-line text-[13px] leading-[1.45]">
              {s.businessAddress}
            </div>
          )}
          {s?.businessGstin && <div className="text-[13px]">GSTIN: {s.businessGstin}</div>}
          {s?.supportPhone && <div className="text-[13px]">Phone: {s.supportPhone}</div>}
        </div>
        <div className="flex-none text-right">
          <div className="font-serif text-[26px] italic leading-tight">Receipt</div>
          <div className="font-mono text-[13px]">{receiptNo(p.id)}</div>
          <div className="font-mono text-[13px]">{dmy(p.paidOn)}</div>
        </div>
      </div>
      <div className="text-[15px] leading-[1.55]">
        Received with thanks from <b className="font-semibold">{p.accountName}</b>
        {address && <div className="text-[13px] text-[#5b5b55]">{address}</div>}
        {gstin && <div className="text-[13px] text-[#5b5b55]">GSTIN: {gstin}</div>}
      </div>
      <div className="flex flex-col">
        {row('Amount received', rupees(p.amount), true)}
        {row('In words', amountInWords(p.amount))}
        {row('Paid by', [p.mode, p.reference].filter(Boolean).join(' · '))}
        {row(
          'For',
          p.months
            ? `Q Inventory${p.planName ? `, ${p.planName} plan` : ''}, ${p.months} month${p.months === 1 ? '' : 's'}`
            : 'Q Inventory, on account',
        )}
        {p.months > 0 && p.validTillAfter && row('Account valid till', dmy(p.validTillAfter))}
        {p.charged > 0 && p.charged !== p.amount && row('Price', rupees(p.charged))}
        {p.balanceAfter !== 0 && row('Balance', balanceText(p.balanceAfter))}
      </div>
      <div className="flex items-end justify-between gap-6 pt-6 text-[13px]">
        <span className="text-[#5b5b55]">This is a receipt, not a tax invoice.</span>
        <span className="flex-none text-right">For {from}</span>
      </div>
    </div>
  );
}

function ReceiptDialog({
  p,
  customer,
  onSend,
  onClose,
}: {
  p: Payment;
  customer?: Account;
  onSend: (s: Share) => void;
  onClose: () => void;
}) {
  const settings = useOwnerSettings().data?.settings;
  const details = useQuery({
    queryKey: ['owner-customer', p.accountId],
    queryFn: () => unwrap(api.api.owner.accounts[':id'].$get({ param: { id: p.accountId! } })),
    enabled: !!p.accountId,
  });
  const [printing, setPrinting] = useState(false);
  // As the bills print: only the sheet shows while it does (styles.css `printing-sheet`).
  useEffect(() => {
    if (!printing) return;
    document.body.classList.add('printing-sheet');
    const after = () => setPrinting(false);
    window.addEventListener('afterprint', after, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', after);
      document.body.classList.remove('printing-sheet');
    };
  }, [printing]);
  const sheet = (
    <Receipt
      p={p}
      s={settings}
      address={details.data?.profile.address ?? ''}
      gstin={details.data?.profile.gstin ?? ''}
    />
  );
  return (
    <Dialog open onClose={onClose} title={['Payment', 'Receipt']} className="w-[640px]">
      <div className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto px-[26px] pb-[22px] pt-3 max-sm:px-4">
        <div className="border border-border">{sheet}</div>
        {settings && !settings.businessName && (
          <Notice>
            Add your business name, address and GSTIN in Settings and they come at the top.
          </Notice>
        )}
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={onClose} className="justify-center">
            Close
          </OutlineButton>
          <OutlineButton
            type="button"
            onClick={() =>
              onSend({
                title: ['Send', 'Receipt'],
                to: p.accountName,
                phone: customer?.phone ?? '',
                hint: 'To send the receipt itself, choose Print, then Save as PDF.',
                make: (lang) =>
                  receiptMessage(
                    {
                      id: p.id,
                      customer: p.accountName,
                      paidOn: p.paidOn,
                      amount: p.amount,
                      mode: p.mode,
                      validTill: p.months ? p.validTillAfter : null,
                      balance: p.balanceAfter,
                      support: supportFrom(settings),
                    },
                    lang,
                  ),
              })
            }
            className="justify-center"
          >
            <Icon d={ICON.chat} />
            Send on WhatsApp
          </OutlineButton>
          <InkButton
            type="button"
            disabled={details.isLoading}
            onClick={() => setPrinting(true)}
            className="justify-center"
          >
            <Icon d={ICON.print} />
            Print
          </InkButton>
        </div>
      </div>
      {printing &&
        createPortal(<div className="print-sheet hidden print:block">{sheet}</div>, document.body)}
    </Dialog>
  );
}

// ── Putting a payment right ───────────────────────────────────────────────────────

function EditPayment({ p, onClose }: { p: Payment; onClose: () => void }) {
  const { busy, run } = useOwnerRun();
  const [v, setV] = useState({
    charged: String(p.charged),
    amount: String(p.amount),
    mode: p.mode,
    paidOn: p.paidOn,
    reference: p.reference,
    note: p.note,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set =
    (k: keyof typeof v, clean = (s: string) => s) =>
    (e: { target: { value: string } }) =>
      setV((x) => ({ ...x, [k]: clean(e.target.value) }));
  const priced = p.months > 0 || p.charged > 0;
  const save = async () => {
    setErrors({});
    const ok = await run(async () => {
      try {
        await unwrap(
          api.api.owner.payments[':paymentId'].$put({
            param: { paymentId: String(p.id) },
            json: {
              ...v,
              mode: v.mode as (typeof PAYMENT_MODES)[number],
              charged: Number(v.charged) || 0,
              amount: Number(v.amount) || 0,
            },
          }),
        );
      } catch (x) {
        setErrors(fieldsOf(x));
        throw x;
      }
    }, 'Payment saved');
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} title={['Edit', 'Payment']} className="w-[600px]">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto px-[26px] pb-[22px] pt-3 max-sm:px-4"
      >
        <span className="text-[15px]">
          <b className="font-semibold">{p.accountName}</b>
          <span className="text-muted-foreground"> · {paidFor(p)}</span>
        </span>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          {priced && (
            <LabeledField
              id="ep-charged"
              label="Price (₹)"
              inputMode="decimal"
              value={v.charged}
              error={errors.charged}
              onChange={set('charged', typedMoney)}
            />
          )}
          <LabeledField
            id="ep-amount"
            label="Received (₹)"
            inputMode="decimal"
            value={v.amount}
            error={errors.amount}
            onChange={set('amount', typedMoney)}
          />
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="ep-mode" className="ledger-label">
              Mode
            </label>
            <select id="ep-mode" value={v.mode} onChange={set('mode')} className={selectBox}>
              {PAYMENT_MODES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="ep-date" className="ledger-label">
              Date
            </label>
            <DateBox
              id="ep-date"
              value={v.paidOn}
              className={dateBox}
              onChange={(d) => setV((x) => ({ ...x, paidOn: d }))}
            />
          </div>
          <LabeledField
            id="ep-ref"
            label="Reference"
            value={v.reference}
            onChange={set('reference')}
          />
          <LabeledField id="ep-note" label="Note" value={v.note} onChange={set('note')} />
        </div>
        <Notice>
          Only the money is changed. The months and Valid Till stay as they are; to change the end
          date, open the customer&apos;s Account tab.
        </Notice>
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={onClose} className="justify-center">
            Cancel
          </OutlineButton>
          <InkButton type="submit" disabled={busy || !v.paidOn} className="justify-center">
            Save Payment
          </InkButton>
        </div>
      </form>
    </Dialog>
  );
}

function DeletePayment({ p, onClose }: { p: Payment; onClose: () => void }) {
  const { busy, run } = useOwnerRun();
  const [undo, setUndo] = useState(p.canUndo);
  const till = (d: string | null) => (d ? dmy(d) : 'no limit');
  const remove = async () => {
    const ok = await run(
      () =>
        unwrap(
          api.api.owner.payments[':paymentId'].$delete({
            param: { paymentId: String(p.id) },
            query: undo ? { undo: '1' } : {},
          } as { param: { paymentId: string } }),
        ),
      undo ? `Payment deleted. Valid till ${till(p.validTillBefore)}` : 'Payment deleted',
    );
    if (ok) onClose();
  };
  return (
    <Dialog open onClose={onClose} title={['Delete', 'Payment']} alert className="w-[520px]">
      <div className="flex flex-col gap-4 px-[26px] pb-[26px] pt-3.5 max-sm:px-4">
        <p className="m-0 text-[15px] leading-[1.55]">
          Delete the payment of <b className="font-semibold">{rupees(p.amount)}</b> from{' '}
          <b className="font-semibold">{p.accountName}</b> on {dmy(p.paidOn)}? It leaves your totals
          and their balance.
        </p>
        {p.canUndo ? (
          <label className="flex cursor-pointer items-start gap-3 border border-border p-3 text-[15px] leading-[1.5]">
            <input
              type="checkbox"
              checked={undo}
              onChange={(e) => setUndo(e.target.checked)}
              className="mt-1 size-4 flex-none"
            />
            <span>
              Also take Valid Till back from <b>{till(p.validTillAfter)}</b> to{' '}
              <b>{till(p.validTillBefore)}</b>
              {p.validTillBefore && p.validTillBefore < indiaToday() && (
                <span className="text-destructive"> (their account stops working at once)</span>
              )}
            </span>
          </label>
        ) : (
          p.months > 0 &&
          p.accountId && (
            <Notice>
              Valid Till has been changed since this renewal, so it stays as it is. Set it by hand
              in the customer&apos;s Account tab if needed.
            </Notice>
          )
        )}
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" autoFocus onClick={onClose} className="justify-center">
            Keep Payment
          </OutlineButton>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className="flex h-12 cursor-pointer items-center justify-center bg-destructive px-5 text-[15px] font-semibold text-card disabled:opacity-70"
          >
            Delete Payment
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/** The three buttons of a payment, and the dialogs they open. */
export function usePaymentActions(accounts: Account[]) {
  const [open, setOpen] = useState<{ what: 'receipt' | 'edit' | 'delete'; p: Payment } | null>(
    null,
  );
  const [share, setShare] = useState<Share | null>(null);
  const close = () => setOpen(null);
  return {
    receipt: (p: Payment) => setOpen({ what: 'receipt', p }),
    buttons: (p: Payment) => (
      <span className="flex flex-none justify-end gap-1.5 max-lg:flex-wrap max-lg:justify-start">
        <SmallButton icon={ICON.receipt} onClick={() => setOpen({ what: 'receipt', p })}>
          Receipt
        </SmallButton>
        <SmallButton icon={ICON.pencil} onClick={() => setOpen({ what: 'edit', p })}>
          Edit
        </SmallButton>
        <SmallButton
          icon={ICON.bin}
          tone="bad"
          aria-label={`Delete the payment of ${dmy(p.paidOn)}`}
          onClick={() => setOpen({ what: 'delete', p })}
        >
          <span className="lg:hidden">Delete</span>
        </SmallButton>
      </span>
    ),
    dialogs: (
      <>
        {open?.what === 'receipt' && (
          <ReceiptDialog
            p={open.p}
            customer={accounts.find((a) => a.id === open.p.accountId)}
            onSend={setShare}
            onClose={close}
          />
        )}
        {open?.what === 'edit' && <EditPayment p={open.p} onClose={close} />}
        {open?.what === 'delete' && <DeletePayment p={open.p} onClose={close} />}
        {share && <ShareDialog share={share} onClose={() => setShare(null)} />}
      </>
    ),
  };
}

/** One customer's payments, in their Plan & Renewal tab. */
export function PaymentLines({ payments, accounts }: { payments: Payment[]; accounts: Account[] }) {
  const act = usePaymentActions(accounts);
  return (
    <>
      {payments.map((p) => (
        <div
          key={p.id}
          className="flex items-center gap-3 border-b border-border py-2 text-sm max-lg:flex-col max-lg:items-stretch max-lg:gap-1.5 max-lg:py-2.5"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="min-w-0 truncate max-sm:whitespace-normal">
              <span className="font-mono">{dmy(p.paidOn)}</span> · {p.mode}
              {p.reference ? ` · ${p.reference}` : ''}
            </span>
            <span className="min-w-0 truncate text-[13px] text-muted-foreground max-sm:whitespace-normal">
              {paidFor(p)}
              {p.note ? ` · ${p.note}` : ''}
            </span>
          </span>
          <span className="flex flex-none flex-col text-right font-mono max-lg:flex-row max-lg:justify-between max-lg:text-left">
            <span className="font-semibold">{rupees(p.amount)}</span>
            {(p.charged !== p.amount || p.balanceAfter !== 0) && (
              <span
                className={`text-xs ${p.balanceAfter > 0 ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {p.charged !== p.amount && p.charged > 0 ? `of ${rupees(p.charged)} · ` : ''}
                {balanceText(p.balanceAfter)}
              </span>
            )}
          </span>
          {act.buttons(p)}
        </div>
      ))}
      {act.dialogs}
    </>
  );
}

// ── The Payments tab ──────────────────────────────────────────────────────────────

const fyStart = (today: string) => {
  const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= 4 ? 0 : 1);
  return `${y}-04-01`;
};

async function toExcel(rows: Payment[], from: string, to: string) {
  const cols: [string, boolean, (p: Payment) => string | number][] = [
    ['Receipt No.', false, (p) => receiptNo(p.id)],
    ['Date', false, (p) => dmy(p.paidOn)],
    ['Customer', false, (p) => `${p.accountName}${p.accountId ? '' : ' (deleted)'}`],
    ['Email', false, (p) => p.accountEmail],
    ['For', false, paidFor],
    ['Mode', false, (p) => p.mode],
    ['Reference', false, (p) => p.reference],
    ['Note', false, (p) => p.note],
    ['Price', true, (p) => p.charged],
    ['Received', true, (p) => p.amount],
    ['Balance After', true, (p) => p.balanceAfter],
  ];
  const sum = (f: (p: Payment) => number) =>
    Math.round(rows.reduce((n, p) => n + f(p), 0) * 100) / 100;
  const file = await excelFile('Q Inventory', 'Payments', `${dmy(from)} to ${dmy(to)}`, [
    {
      name: 'Payments',
      head: cols.map(([h]) => h),
      nums: cols.map(([, n]) => n),
      rows: [
        ...rows.map((p) => cols.map(([, , f]) => f(p))),
        cols.map(([h], i) =>
          i === 0
            ? 'Total'
            : h === 'Price'
              ? sum((p) => p.charged)
              : h === 'Received'
                ? sum((p) => p.amount)
                : '',
        ),
      ],
    },
  ]);
  download(file, `Payments_${from}_to_${to}.xlsx`);
}

export function PaymentsView({
  accounts,
  onOpen,
}: {
  accounts: Account[];
  onOpen: (id: string) => void;
}) {
  const today = indiaToday();
  const [from, setFrom] = useState(fyStart(today));
  const [to, setTo] = useState(today);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const act = usePaymentActions(accounts);
  const q = useQuery({
    queryKey: ['owner-payments', from, to],
    queryFn: () => unwrap(api.api.owner.payments.$get({ query: { from, to } })),
    placeholderData: (was) => was,
  });
  const f = find.trim().toLowerCase();
  const rows = (q.data?.payments ?? []).filter(
    (p) =>
      !f ||
      [p.accountName, p.accountEmail, p.mode, p.reference, p.note, receiptNo(p.id)].some((v) =>
        v.toLowerCase().includes(f),
      ),
  );
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const cols =
    'lg:grid lg:grid-cols-[96px_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1fr)_96px_100px_104px_218px] lg:gap-3';
  const wide = 'max-lg:hidden';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3 max-sm:gap-2.5">
        <div className="flex w-44 flex-col gap-1.5 max-sm:w-full">
          <label htmlFor="pay-from" className="ledger-label">
            From
          </label>
          <DateBox id="pay-from" value={from} className={dateBox} onChange={(v) => setFrom(v)} />
        </div>
        <div className="flex w-44 flex-col gap-1.5 max-sm:w-full">
          <label htmlFor="pay-to" className="ledger-label">
            To
          </label>
          <DateBox id="pay-to" value={to} className={dateBox} onChange={(v) => setTo(v)} />
        </div>
        <input
          aria-label="Search payments"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Search customer or reference…"
          className="h-[46px] w-64 min-w-0 field-box px-3 text-[15px] text-foreground outline-none max-sm:w-full"
        />
        <span className="ml-auto self-center font-mono text-[15px] max-sm:ml-0 max-sm:flex-1">
          {rows.length} payment{rows.length === 1 ? '' : 's'} · Total{' '}
          <b className="font-semibold">{rupeesText(total)}</b>
        </span>
        <SmallButton
          icon={ICON.down}
          disabled={busy || !rows.length}
          onClick={() => {
            setBusy(true);
            toExcel(rows, from, to)
              .then(() => toast('Payments are in your Downloads'))
              .catch((x: unknown) => toast(errorText(x), 'error'))
              .finally(() => setBusy(false));
          }}
          className="h-[46px]"
        >
          Excel
        </SmallButton>
      </div>
      <div className={`${cols} ${HEAD} max-lg:hidden`}>
        <span>Date</span>
        <span>Customer</span>
        <span>For</span>
        <span>Paid by</span>
        <span className="text-right">Price</span>
        <span className="text-right">Received</span>
        <span className="text-right">Balance</span>
        <span />
      </div>
      <div
        role="list"
        className="min-h-0 flex-1 overflow-y-auto max-lg:border-t-2 max-lg:border-foreground"
      >
        {q.isPending && <Waiting className="px-2.5 py-6" />}
        {q.isError && <p className="m-0 px-2.5 py-6 text-destructive">{q.error.message}</p>}
        {q.isSuccess && rows.length === 0 && (
          <p className="m-0 px-2.5 py-6 text-muted-foreground">
            {f ? 'No payment matches the search.' : 'No payments in these dates.'}
          </p>
        )}
        {rows.map((p) => (
          <div
            key={p.id}
            role="listitem"
            className={`${cols} items-center border-b border-border px-2.5 py-1.5 max-lg:flex max-lg:flex-col max-lg:items-stretch max-lg:gap-2 max-lg:py-3`}
          >
            <span className={`${wide} font-mono text-sm`}>{dmy(p.paidOn)}</span>
            <span className="flex min-w-0 items-baseline justify-between gap-3">
              <button
                type="button"
                disabled={!p.accountId}
                onClick={() => p.accountId && onOpen(p.accountId)}
                className="min-w-0 cursor-pointer text-left hover:underline disabled:cursor-default disabled:no-underline lg:truncate"
              >
                <span className="font-semibold">
                  {p.accountName}
                  {!p.accountId && (
                    <span className="font-normal text-muted-foreground"> · deleted</span>
                  )}
                </span>
              </button>
              <b className="flex-none font-mono text-[15px] font-semibold lg:hidden">
                {rupees(p.amount)}
              </b>
            </span>
            <span className="text-[13px] leading-[1.45] text-muted-foreground lg:hidden">
              <span className="font-mono">{dmy(p.paidOn)}</span> · {p.mode}
              {p.reference ? ` · ${p.reference}` : ''}
              <br />
              {paidFor(p)}
              {p.balanceAfter > 0 && (
                <b className="font-semibold text-destructive"> · {balanceText(p.balanceAfter)}</b>
              )}
            </span>
            <span className={`${wide} truncate text-sm text-muted-foreground`} title={paidFor(p)}>
              {paidFor(p)}
            </span>
            <span className={`${wide} truncate text-sm`} title={p.reference}>
              {p.mode}
              {p.reference && (
                <span className="font-mono text-xs text-muted-foreground"> · {p.reference}</span>
              )}
            </span>
            <span className={`${wide} text-right font-mono text-sm`}>
              {p.charged ? rupees(p.charged) : '—'}
            </span>
            <span className={`${wide} text-right font-mono text-sm font-semibold`}>
              {rupees(p.amount)}
            </span>
            <span
              className={`${wide} text-right font-mono text-sm ${p.balanceAfter > 0 ? 'text-destructive' : ''}`}
            >
              {p.balanceAfter ? rupees(p.balanceAfter) : '—'}
            </span>
            {act.buttons(p)}
          </div>
        ))}
      </div>
      {act.dialogs}
    </div>
  );
}
