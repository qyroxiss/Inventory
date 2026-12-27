// Super Admin (2026-12-02): what the Owner Panel's tabs share, and its Plans.

import { formatDmy } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, unwrap, type OkBody } from '../api.ts';
import { ConfirmDelete, Dialog } from '../components/Dialog.tsx';
import { InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';
import { errorText, fieldsOf } from './OwnerParts.tsx';

export const SECTION = 'font-mono text-xs tracking-[0.12em] text-primary-text';
export const rupees = (v: number) =>
  `₹${v.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 })}`;
export const dmy = (iso: string | null) => (iso ? formatDmy(iso.slice(0, 10)) : '—');
/** Digits and one point, as an amount is typed. */
export const typedMoney = (s: string) => s.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
export const limitText = (v: number | null) => (v == null ? 'No limit' : String(v));

export const dateBox =
  'h-[46px] w-full min-w-0 field-box px-3 text-lg text-foreground outline-none focus-visible:outline-none';
export const selectBox =
  'h-[46px] w-full min-w-0 field-box bg-card px-3 text-lg text-foreground outline-none';
export const HEAD =
  'border-b-2 border-foreground px-2.5 pb-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground';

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
      <div className={`${cols} ${HEAD} mr-[66px]`}>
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
              className="flex h-10 w-[58px] flex-none cursor-pointer items-center justify-center text-sm text-destructive"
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
