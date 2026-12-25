// Super Admin (2026-12-02): the Owner Panel's Dashboard, Plans and Payments tabs.

import { daysLeft, formatDmy, indiaToday } from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError, api, unwrap, type OkBody } from '../api.ts';
import { ConfirmDelete, Dialog } from '../components/Dialog.tsx';
import { InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';
import { DateBox } from './vouchers/shared.tsx';

export const SECTION = 'font-mono text-xs tracking-[0.12em] text-primary-text';
export const rupees = (v: number) =>
  `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 })}`;
export const dmy = (iso: string | null) => (iso ? formatDmy(iso.slice(0, 10)) : '—');
export const limitText = (v: number | null) => (v == null ? 'No limit' : String(v));
export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.body.message : 'Something went wrong. Please try again.';
const fieldsOf = (e: unknown) =>
  (e instanceof ApiError ? (e.body.fieldErrors ?? {}) : {}) as Record<string, string>;

export const dateBox =
  'h-[46px] w-full min-w-0 field-box px-3 text-lg text-foreground outline-none focus-visible:outline-none';
const HEAD =
  'border-b-2 border-foreground px-2.5 pb-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground';

type Dash = OkBody<Awaited<ReturnType<(typeof api.api.owner.dashboard)['$get']>>>;

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'bad' | 'warn' }) {
  return (
    <div
      className={`flex min-w-0 flex-col gap-1 border-[1.5px] px-4 py-3 ${
        tone === 'bad' ? 'border-destructive' : tone === 'warn' ? 'border-primary' : 'border-border'
      }`}
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
        {label}
      </span>
      <span
        className={`truncate text-[26px] font-semibold leading-tight ${tone === 'bad' ? 'text-destructive' : ''}`}
      >
        {value}
      </span>
    </div>
  );
}

/** Step 3: the counts, the money, who needs a renewal soon, and the latest payments. */
export function DashboardView({ onOpen }: { onOpen: (id: string) => void }) {
  const q = useQuery({
    queryKey: ['owner-dashboard'],
    queryFn: () => unwrap(api.api.owner.dashboard.$get()),
  });
  if (q.isPending) return <Waiting className="py-6" />;
  if (q.isError) return <p className="m-0 py-6 text-destructive">{q.error.message}</p>;
  const d: Dash = q.data;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
      <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        <Tile label="Customers" value={String(d.customers)} />
        <Tile label="Active" value={String(d.active)} />
        <Tile
          label="Expiring in 7 days"
          value={String(d.expiringIn7)}
          tone={d.expiringIn7 ? 'warn' : undefined}
        />
        <Tile label="Expired" value={String(d.expired)} tone={d.expired ? 'bad' : undefined} />
        <Tile label="Blocked" value={String(d.blocked)} />
        <Tile label="Archived" value={String(d.archived)} />
        <Tile
          label={`Received this month (${d.paidThisMonth.count})`}
          value={rupees(d.paidThisMonth.total)}
        />
        <Tile
          label={`Received since ${dmy(d.paidThisYear.from)} (${d.paidThisYear.count})`}
          value={rupees(d.paidThisYear.total)}
        />
      </div>
      <div className="grid min-h-0 grid-cols-2 gap-6 max-lg:grid-cols-1">
        <section className="flex min-w-0 flex-col gap-2">
          <span className={SECTION}>RENEWALS DUE IN 30 DAYS</span>
          <div className="grid grid-cols-[minmax(0,1fr)_110px_90px] gap-3 border-b border-foreground px-2.5 pb-2 font-mono text-xs uppercase text-muted-foreground">
            <span>Customer</span>
            <span>Valid Till</span>
            <span className="text-right">Days Left</span>
          </div>
          {d.expiring.length === 0 && (
            <p className="m-0 px-2.5 py-3 text-sm text-muted-foreground">Nobody for now.</p>
          )}
          {d.expiring.map((a) => {
            const n = daysLeft(a.validTill, d.today);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onOpen(a.id)}
                className="grid min-h-[48px] cursor-pointer grid-cols-[minmax(0,1fr)_110px_90px] items-center gap-3 border-b border-border px-2.5 py-1.5 text-left hover:bg-accent"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">{a.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {a.phone || a.email}
                  </span>
                </span>
                <span className="font-mono text-sm">{dmy(a.validTill)}</span>
                <span
                  className={`text-right font-mono text-sm ${n <= 7 ? 'font-semibold text-destructive' : ''}`}
                >
                  {n === 0 ? 'Today' : n}
                </span>
              </button>
            );
          })}
        </section>
        <section className="flex min-w-0 flex-col gap-2">
          <span className={SECTION}>LATEST PAYMENTS</span>
          <div className="grid grid-cols-[100px_minmax(0,1fr)_110px] gap-3 border-b border-foreground px-2.5 pb-2 font-mono text-xs uppercase text-muted-foreground">
            <span>Date</span>
            <span>Customer</span>
            <span className="text-right">Amount</span>
          </div>
          {d.recent.length === 0 && (
            <p className="m-0 px-2.5 py-3 text-sm text-muted-foreground">No payments yet.</p>
          )}
          {d.recent.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={!p.accountId}
              onClick={() => p.accountId && onOpen(p.accountId)}
              className="grid min-h-[44px] cursor-pointer grid-cols-[100px_minmax(0,1fr)_110px] items-center gap-3 border-b border-border px-2.5 text-left hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent"
            >
              <span className="font-mono text-sm">{dmy(p.paidOn)}</span>
              <span className="truncate">
                {p.accountName}
                <span className="text-muted-foreground">
                  {p.accountId ? '' : ' (deleted)'} · {p.mode}
                </span>
              </span>
              <span className="text-right font-mono text-sm">{rupees(p.amount)}</span>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}

// ── Plans ────────────────────────────────────────────────────────────────────────

type Plan = OkBody<Awaited<ReturnType<(typeof api.api.owner.plans)['$get']>>>['plans'][number];

export const usePlans = () =>
  useQuery({ queryKey: ['owner-plans'], queryFn: () => unwrap(api.api.owner.plans.$get()) });

/** A whole number from a box, or null when empty (= no limit). */
const intOrNull = (s: string) => (s.trim() === '' ? null : Math.max(1, Math.floor(Number(s))));

function PlanDialog({ plan, onClose }: { plan: Plan | 'new' | null; onClose: () => void }) {
  const qc = useQueryClient();
  const p = plan && plan !== 'new' ? plan : null;
  const [name, setName] = useState(p?.name ?? '');
  const [months, setMonths] = useState(String(p?.months ?? 12));
  const [price, setPrice] = useState(String(p?.price ?? ''));
  const [maxCompanies, setMaxCompanies] = useState(p?.maxCompanies?.toString() ?? '');
  const [maxLogins, setMaxLogins] = useState(p?.maxLogins?.toString() ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!name.trim()) err.name = 'Required';
    const m = Math.floor(Number(months));
    if (!(m >= 1 && m <= 120)) err.months = '1 to 120';
    const pr = Number(price || 0);
    if (!(pr >= 0)) err.price = 'Invalid amount';
    setErrors(err);
    if (Object.keys(err).length) return;
    const json = {
      name,
      months: m,
      price: pr,
      maxCompanies: intOrNull(maxCompanies),
      maxLogins: intOrNull(maxLogins),
    };
    setBusy(true);
    try {
      if (p)
        await unwrap(
          api.api.owner.plans[':planId'].$put({ param: { planId: String(p.id) }, json }),
        );
      else await unwrap(api.api.owner.plans.$post({ json }));
      await qc.invalidateQueries({ queryKey: ['owner-plans'] });
      toast(p ? 'Plan saved' : 'Plan added');
      onClose();
    } catch (x) {
      const f = fieldsOf(x);
      if (Object.keys(f).length) setErrors(f);
      else toast(errorText(x), 'error');
    }
    setBusy(false);
  }

  return (
    <Dialog
      open={!!plan}
      onClose={onClose}
      title={p ? ['Edit', 'Plan'] : ['New', 'Plan']}
      className="w-[520px]"
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-4 px-[26px] pb-[22px] pt-4">
        <LabeledField
          id="plan-name"
          label="Plan Name"
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <LabeledField
            id="plan-months"
            label="Months"
            inputMode="numeric"
            value={months}
            error={errors.months}
            onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))}
          />
          <LabeledField
            id="plan-price"
            label="Price (₹)"
            inputMode="decimal"
            value={price}
            error={errors.price}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))}
          />
          <LabeledField
            id="plan-companies"
            label="Companies"
            inputMode="numeric"
            placeholder="No limit"
            value={maxCompanies}
            onChange={(e) => setMaxCompanies(e.target.value.replace(/\D/g, ''))}
          />
          <LabeledField
            id="plan-logins"
            label="Logins"
            inputMode="numeric"
            placeholder="No limit"
            value={maxLogins}
            onChange={(e) => setMaxLogins(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        <span className="text-[13px] text-muted-foreground">
          Leave Companies or Logins empty for no limit. Customers already on this plan keep their
          own limits; a change applies when a plan is given.
        </span>
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={onClose} className="justify-center">
            Cancel
          </OutlineButton>
          <InkButton type="submit" disabled={busy} className="justify-center">
            {busy ? 'Saving…' : 'Save'}
          </InkButton>
        </div>
      </form>
    </Dialog>
  );
}

export function PlansView() {
  const qc = useQueryClient();
  const q = usePlans();
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const [del, setDel] = useState<Plan | null>(null);
  const cols =
    'grid grid-cols-[minmax(0,1fr)_90px_120px_110px_90px_100px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_100px]';
  const wide = 'max-sm:hidden';
  const remove = async () => {
    if (!del) return;
    try {
      await unwrap(api.api.owner.plans[':planId'].$delete({ param: { planId: String(del.id) } }));
      await qc.invalidateQueries({ queryKey: ['owner-plans'] });
      toast('Plan deleted');
    } catch (x) {
      toast(errorText(x), 'error');
    }
    setDel(null);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">
          A plan gives a customer their limits and the usual price and period for a renewal.
        </span>
        <InkButton type="button" onClick={() => setEditing('new')} className="max-sm:w-full">
          New Plan
        </InkButton>
      </div>
      <div className={`${cols} ${HEAD}`}>
        <span>Plan</span>
        <span className={`${wide} text-right`}>Months</span>
        <span className="text-right">Price</span>
        <span className={`${wide} text-right`}>Companies</span>
        <span className={`${wide} text-right`}>Logins</span>
        <span className={`${wide} text-right`}>Customers</span>
      </div>
      <div role="list" className="min-h-0 flex-1 overflow-y-auto">
        {q.data?.plans.map((p) => (
          <div
            key={p.id}
            role="listitem"
            className="flex items-center gap-2 border-b border-border pr-1"
          >
            <button
              type="button"
              onClick={() => setEditing(p)}
              className={`${cols} min-h-[52px] flex-1 cursor-pointer items-center px-2.5 text-left hover:bg-accent`}
            >
              <span className="truncate font-semibold">{p.name}</span>
              <span className={`${wide} text-right font-mono text-sm`}>{p.months}</span>
              <span className="text-right font-mono text-sm">{rupees(p.price)}</span>
              <span className={`${wide} text-right font-mono text-sm`}>
                {limitText(p.maxCompanies)}
              </span>
              <span className={`${wide} text-right font-mono text-sm`}>
                {limitText(p.maxLogins)}
              </span>
              <span className={`${wide} text-right font-mono text-sm`}>{p.customers}</span>
            </button>
            <button
              type="button"
              aria-label={`Delete ${p.name}`}
              onClick={() => setDel(p)}
              className="flex h-10 cursor-pointer items-center px-2 text-sm text-destructive"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      <PlanDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? '')}
        plan={editing}
        onClose={() => setEditing(null)}
      />
      <ConfirmDelete
        open={!!del}
        title={['Delete', 'Plan']}
        text={`Delete the plan ${del?.name ?? ''}? A plan given to customers can't be deleted.`}
        onCancel={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

// ── Payments ─────────────────────────────────────────────────────────────────────

const fyStart = (today: string) => {
  const y = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= 4 ? 0 : 1);
  return `${y}-04-01`;
};

export function PaymentsView({ onOpen }: { onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const today = indiaToday();
  const [from, setFrom] = useState(fyStart(today));
  const [to, setTo] = useState(today);
  const [del, setDel] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ['owner-payments', from, to],
    queryFn: () => unwrap(api.api.owner.payments.$get({ query: { from, to } })),
  });
  const rows = q.data?.payments ?? [];
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const cols =
    'grid grid-cols-[100px_minmax(0,1.3fr)_80px_minmax(0,1fr)_110px_110px_64px] gap-3 max-lg:grid-cols-[100px_minmax(0,1fr)_110px_64px]';
  const wide = 'max-lg:hidden';
  const remove = async () => {
    if (del == null) return;
    try {
      await unwrap(
        api.api.owner.payments[':paymentId'].$delete({ param: { paymentId: String(del) } }),
      );
      await qc.invalidateQueries({ queryKey: ['owner-payments'] });
      await qc.invalidateQueries({ queryKey: ['owner-dashboard'] });
      toast('Payment deleted');
    } catch (x) {
      toast(errorText(x), 'error');
    }
    setDel(null);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-44 flex-col gap-1.5 max-sm:flex-1">
          <label htmlFor="pay-from" className="ledger-label">
            From
          </label>
          <DateBox id="pay-from" value={from} className={dateBox} onChange={(v) => setFrom(v)} />
        </div>
        <div className="flex w-44 flex-col gap-1.5 max-sm:flex-1">
          <label htmlFor="pay-to" className="ledger-label">
            To
          </label>
          <DateBox id="pay-to" value={to} className={dateBox} onChange={(v) => setTo(v)} />
        </div>
        <span className="ml-auto font-mono text-[15px] max-sm:ml-0">
          {rows.length} payment{rows.length === 1 ? '' : 's'} · Total{' '}
          <b className="font-semibold">{rupees(total)}</b>
        </span>
      </div>
      <div className={`${cols} ${HEAD}`}>
        <span>Date</span>
        <span>Customer</span>
        <span className={wide}>Mode</span>
        <span className={wide}>Renewal</span>
        <span className={wide}>Reference</span>
        <span className="text-right">Amount</span>
        <span />
      </div>
      <div role="list" className="min-h-0 flex-1 overflow-y-auto">
        {q.isSuccess && rows.length === 0 && (
          <p className="m-0 px-2.5 py-6 text-muted-foreground">No payments in these dates.</p>
        )}
        {rows.map((p) => (
          <div
            key={p.id}
            role="listitem"
            className={`${cols} min-h-[48px] items-center border-b border-border px-2.5`}
          >
            <span className="font-mono text-sm">{dmy(p.paidOn)}</span>
            <button
              type="button"
              disabled={!p.accountId}
              onClick={() => p.accountId && onOpen(p.accountId)}
              className="flex min-w-0 cursor-pointer flex-col text-left hover:underline disabled:cursor-default disabled:no-underline"
            >
              <span className="truncate font-semibold">
                {p.accountName}
                {!p.accountId && (
                  <span className="font-normal text-muted-foreground"> · deleted</span>
                )}
              </span>
              <span className="truncate font-mono text-xs text-muted-foreground lg:hidden">
                {p.mode}
                {p.months ? ` · till ${dmy(p.validTillAfter)}` : ''}
              </span>
            </button>
            <span className={`${wide} text-sm`}>{p.mode}</span>
            <span className={`${wide} truncate text-sm text-muted-foreground`}>
              {p.months
                ? `${p.planName ? `${p.planName}, ` : ''}${p.months} mo → ${dmy(p.validTillAfter)}`
                : 'Payment only'}
            </span>
            <span className={`${wide} truncate font-mono text-xs`}>{p.reference || '—'}</span>
            <span className="text-right font-mono text-sm">{rupees(p.amount)}</span>
            <button
              type="button"
              onClick={() => setDel(p.id)}
              className="h-10 cursor-pointer text-sm text-destructive"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
      <ConfirmDelete
        open={del != null}
        title={['Delete', 'Payment']}
        text="Delete this payment? Valid Till is not changed back; set it by hand if needed."
        onCancel={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
