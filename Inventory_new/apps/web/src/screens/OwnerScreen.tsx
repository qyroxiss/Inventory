// Owner Panel (added 2026-11-13, at the user's request): the software's owner creates the
// customer accounts, resets their passwords, blocks them and sets how long they work. Only an
// owner email (OWNER_EMAILS on the server) can open it. MDA has no such screen.
//
// Super Admin (2026-12-02): tabs for the Dashboard, Customers, Plans and Payments; a customer
// opens in full (OwnerCustomer.tsx); Activity and two-step login (OwnerTools.tsx).

import { DEFAULT_INDUSTRY, formatDmy, indiaToday, renewedTill, type Industry } from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { ApiError, api, unwrap, type OkBody } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { BackButton } from '../components/BackButton.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { IndustrySelect } from '../components/IndustrySelect.tsx';
import { Heading, InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';
import { CustomerDialog, StatusTag } from './OwnerCustomer.tsx';
import { ActivityDialog, TwoStepDialog } from './OwnerTools.tsx';
import {
  DashboardView,
  PaymentsView,
  PlansView,
  SECTION,
  dateBox,
  limitText,
  rupees,
  usePlans,
} from './OwnerViews.tsx';
import { DateBox } from './vouchers/shared.tsx';

type List = OkBody<Awaited<ReturnType<(typeof api.api.owner.accounts)['$get']>>>;
type Account = List['accounts'][number];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LABEL = 'ledger-label';
const when = (iso: string | null) => (iso ? formatDmy(iso.slice(0, 10)) : '—');

type Tab = 'dashboard' | 'customers' | 'plans' | 'payments';
const TABS: [Tab, string][] = [
  ['dashboard', 'Dashboard'],
  ['customers', 'Customers'],
  ['plans', 'Plans'],
  ['payments', 'Payments'],
];

const errorOf = (e: unknown) =>
  e instanceof ApiError
    ? { message: e.body.message, fields: (e.body.fieldErrors ?? {}) as Record<string, string> }
    : { message: 'Something went wrong. Please try again.', fields: {} as Record<string, string> };

/** Password with Show / Hide inside the box. */
function PasswordField({
  id,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <LabeledField
      id={id}
      label={label}
      type={show ? 'text' : 'password'}
      autoComplete="new-password"
      value={value}
      error={error}
      onChange={(e) => onChange(e.target.value)}
      trailing={
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="flex h-11 cursor-pointer items-center px-1 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}

function NewAccountDialog({
  open,
  min,
  onClose,
}: {
  open: boolean;
  min: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const plans = usePlans().data?.plans ?? [];
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [industry, setIndustry] = useState<Industry>(DEFAULT_INDUSTRY);
  const [planId, setPlanId] = useState<number | null | undefined>(undefined);
  const [validTill, setValidTill] = useState<string | null>(null);
  /** Companies Allowed as typed; null: the plan's, until changed. */
  const [companies, setCompanies] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  // The first plan unless another is picked; Valid Till follows the plan until changed.
  const pid = planId === undefined ? (plans[0]?.id ?? null) : planId;
  const plan = plans.find((p) => p.id === pid);
  const allowed = companies ?? String(plan?.maxCompanies ?? '');
  const till = validTill ?? (plan ? (renewedTill(null, indiaToday(), plan.months) ?? '') : '');

  const close = () => {
    setName('');
    setEmail('');
    setPhone('');
    setPass('');
    setIndustry(DEFAULT_INDUSTRY);
    setPlanId(undefined);
    setValidTill(null);
    setCompanies(null);
    setErrors({});
    setFormErr('');
    onClose();
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!name.trim()) err.name = 'Required';
    if (!email.trim()) err.email = 'Required';
    else if (!EMAIL.test(email.trim())) err.email = 'Invalid email';
    if (!pass) err.password = 'Required';
    else if (pass.length < min) err.password = `At least ${min} characters.`;
    if (allowed.trim() && !/^[1-9]\d{0,3}$/.test(allowed.trim()))
      err.maxCompanies = '1 to 9999, or empty for no limit.';
    setErrors(err);
    setFormErr('');
    if (Object.keys(err).length) return;
    setBusy(true);
    try {
      await unwrap(
        api.api.owner.accounts.$post({
          json: {
            name,
            email,
            password: pass,
            validTill: till || null,
            planId: pid,
            phone,
            industry,
            // Left as the plan has it, the customer follows the plan.
            ...(companies === null
              ? {}
              : { maxCompanies: allowed.trim() ? Number(allowed) : null }),
          },
        }),
      );
      await qc.invalidateQueries({ queryKey: ['owner-accounts'] });
      await qc.invalidateQueries({ queryKey: ['owner-dashboard'] });
      await qc.invalidateQueries({ queryKey: ['owner-plans'] });
      toast(`Account created for ${email.trim().toLowerCase()}`);
      close();
    } catch (x) {
      const { message, fields } = errorOf(x);
      if (Object.keys(fields).length) setErrors(fields);
      else setFormErr(message);
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onClose={close} title={['New', 'Account']} className="w-[600px]">
      <form
        onSubmit={submit}
        noValidate
        className="flex max-h-[86vh] flex-col gap-4 overflow-y-auto px-[26px] pb-[22px] pt-4 max-sm:max-h-[78vh] max-sm:px-4"
      >
        <p className="m-0 text-sm text-muted-foreground">
          Give these details to your customer. They sign in with this email and password, then
          create their company and users.
        </p>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <LabeledField
            id="own-name"
            label="Name"
            autoComplete="off"
            value={name}
            error={errors.name}
            onChange={(e) => setName(e.target.value)}
          />
          <LabeledField
            id="own-phone"
            label="Phone"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <LabeledField
          id="own-email"
          label="Email"
          type="email"
          autoComplete="off"
          placeholder="customer@business.com"
          value={email}
          error={errors.email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-1.5">
            <PasswordField
              id="own-pass"
              label="Password"
              value={pass}
              error={errors.password}
              onChange={setPass}
            />
            {!errors.password && (
              <span className="text-[13px] text-muted-foreground">At least {min} characters.</span>
            )}
          </div>
          <IndustrySelect id="own-industry" value={industry} onChange={setIndustry} />
        </div>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="own-plan" className={LABEL}>
              Plan
            </label>
            <select
              id="own-plan"
              value={pid ?? ''}
              onChange={(e) => {
                setPlanId(e.target.value ? Number(e.target.value) : null);
                setValidTill(null);
                setCompanies(null);
              }}
              className="h-[46px] w-full min-w-0 field-box bg-card px-3 text-lg text-foreground outline-none"
            >
              <option value="">No plan (no limits)</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {rupees(p.price)} / {p.months} mo
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="own-valid" className={LABEL}>
              Valid Till
            </label>
            <DateBox
              id="own-valid"
              value={till}
              placeholder="No limit"
              className={dateBox}
              onChange={(v) => setValidTill(v)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1 max-sm:gap-1.5">
          <LabeledField
            id="own-companies"
            label="Companies Allowed"
            inputMode="numeric"
            autoComplete="off"
            placeholder="No limit"
            value={allowed}
            error={errors.maxCompanies}
            onChange={(e) => setCompanies(e.target.value)}
          />
          <span className="text-[13px] text-muted-foreground sm:pt-[30px]">
            How many companies this customer can create. Leave it empty for no limit.
          </span>
        </div>
        <span className="text-[13px] text-muted-foreground">
          {plan ? `${plan.name}: logins ${limitText(plan.maxLogins)}. ` : ''}
          Leave Valid Till empty for no end date. The payment, and any later change to these limits,
          is in the customer&apos;s Plan &amp; Renewal.
        </span>
        {formErr && (
          <p
            role="alert"
            className="m-0 border border-destructive bg-destructive-bg px-3.5 py-3 text-sm text-destructive"
          >
            {formErr}
          </p>
        )}
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={close} className="justify-center">
            Cancel
          </OutlineButton>
          <InkButton type="submit" disabled={busy} className="justify-center">
            {busy ? 'Creating…' : 'Create Account'}
          </InkButton>
        </div>
      </form>
    </Dialog>
  );
}

/** The Super Admin's own row: only a new password (no end date, no block). */
function OwnerPasswordDialog({
  account: a,
  min,
  onClose,
}: {
  account: Account;
  min: number;
  onClose: () => void;
}) {
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (pass.length < min) return setErr(`At least ${min} characters.`);
    setBusy(true);
    try {
      await unwrap(
        api.api.owner.accounts[':id'].password.$post({
          param: { id: a.id },
          json: { password: pass },
        }),
      );
      toast('Password changed. Sign in again with the new password.');
      onClose();
    } catch (x) {
      toast(errorOf(x).message, 'error');
    }
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={['Owner', 'Account']} className="w-[520px]">
      <div className="flex flex-col gap-4 px-[26px] pb-[22px] pt-3">
        <span className="truncate font-mono text-sm text-muted-foreground">{a.email}</span>
        <PasswordField
          id="own-newpass"
          label="New Password"
          value={pass}
          error={err}
          onChange={(v) => {
            setPass(v);
            setErr('');
          }}
        />
        <span className="text-[13px] text-muted-foreground">
          You are signed out everywhere and sign in with the new password.
        </span>
        <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
          <OutlineButton type="button" onClick={onClose} className="justify-center">
            Close
          </OutlineButton>
          <InkButton
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="justify-center"
          >
            Set Password
          </InkButton>
        </div>
      </div>
    </Dialog>
  );
}

function CustomersView({
  all,
  pending,
  error,
  onOpen,
}: {
  all: Account[];
  pending: boolean;
  error: string;
  onOpen: (id: string) => void;
}) {
  const [find, setFind] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const f = find.trim().toLowerCase();
  const customers = all.filter((a) => !a.owner);
  const rows = all.filter(
    (a) =>
      (showArchived ? a.archived : !a.archived) &&
      (!f ||
        a.name.toLowerCase().includes(f) ||
        a.email.toLowerCase().includes(f) ||
        a.phone.toLowerCase().includes(f)),
  );
  const count = (s: Account['status']) => customers.filter((a) => a.status === s).length;
  const cols =
    'grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_100px_90px_80px_110px_110px_96px] gap-3 max-lg:grid-cols-[minmax(0,1fr)_110px_96px] max-sm:grid-cols-[minmax(0,1fr)_84px]';
  const wide = 'max-lg:hidden';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <input
          aria-label="Search accounts"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Search name, email or phone…"
          className="h-[42px] w-80 min-w-0 field-box px-3 text-[15px] text-foreground outline-none max-sm:w-full"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="size-4"
          />
          Show archived ({count('archived')})
        </label>
        <span className="font-mono text-[13px] text-muted-foreground">
          {customers.length - count('archived')} customer
          {customers.length - count('archived') === 1 ? '' : 's'} · {count('active')} active ·{' '}
          {count('blocked')} blocked · {count('expired')} expired
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`${cols} border-b-2 border-foreground px-2.5 pb-2.5 font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground`}
        >
          <span>Name</span>
          <span className={wide}>Email</span>
          <span className={wide}>Plan</span>
          <span className={`${wide} text-right`}>Companies</span>
          <span className={`${wide} text-right`}>Logins</span>
          <span className={wide}>Last Sign-in</span>
          <span className="max-sm:hidden">Valid Till</span>
          <span>Status</span>
        </div>
        <div role="list" className="min-h-0 flex-1 overflow-y-auto">
          {pending && <Waiting className="px-2.5 py-6" />}
          {error && <p className="m-0 px-2.5 py-6 text-[15px] text-destructive">{error}</p>}
          {!pending && !error && rows.length === 0 && (
            <p className="m-0 px-2.5 py-6 text-[15px] text-muted-foreground">
              {showArchived
                ? 'No archived account.'
                : customers.length
                  ? 'No account matches the search.'
                  : 'No accounts yet. Create one with New Account.'}
            </p>
          )}
          {rows.map((a) => (
            <div key={a.id} role="listitem" className="border-b border-border">
              <button
                type="button"
                onClick={() => onOpen(a.id)}
                className={`${cols} min-h-[52px] w-full cursor-pointer items-center px-2.5 py-1.5 text-left hover:bg-accent`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[15px] font-semibold">{a.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground lg:hidden">
                    {a.email}
                  </span>
                </span>
                <span className={`${wide} truncate font-mono text-sm`}>{a.email}</span>
                <span className={`${wide} truncate text-sm`}>
                  {a.owner ? '' : a.planName || '—'}
                </span>
                <span className={`${wide} text-right font-mono text-sm`}>
                  {a.owner ? a.companies : `${a.companies ?? '?'}/${limitText(a.maxCompanies)}`}
                </span>
                <span className={`${wide} text-right font-mono text-sm`}>
                  {a.owner ? '' : `${a.logins}/${limitText(a.maxLogins)}`}
                </span>
                <span className={`${wide} font-mono text-sm`}>{when(a.lastSignIn)}</span>
                <span className="font-mono text-sm max-sm:hidden">
                  {a.owner ? '' : a.validTill ? formatDmy(a.validTill) : 'No limit'}
                </span>
                <span>
                  <StatusTag a={a} />
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OwnerScreen() {
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['owner-accounts'],
    queryFn: () => unwrap(api.api.owner.accounts.$get()),
  });
  const [tab, setTab] = useState<Tab>('dashboard');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [activity, setActivity] = useState(false);
  const [twoStep, setTwoStep] = useState(false);
  const all = q.data?.accounts ?? [];
  // The Super Admin's own row: whether two-step login is on (2026-12-02).
  const me = all.find((a) => a.owner);
  const min = q.data?.minPasswordLength ?? 8;
  const open = all.find((a) => a.id === openId) ?? null;

  return (
    <div className="flex h-app-screen min-h-[600px] flex-col max-sm:min-h-0">
      <AppHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-12 pb-6 pt-6 max-lg:px-6 max-sm:px-4 max-sm:pt-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <BackButton onClick={() => void navigate({ to: '/' })} />
          <div className="flex min-w-0 flex-1 flex-col gap-1 max-sm:basis-[55%]">
            <span className={SECTION}>SUPER ADMIN</span>
            <Heading as="h1" lead="Owner" tail="Panel" className="text-[38px] max-md:text-[32px]" />
          </div>
          <OutlineButton type="button" onClick={() => setActivity(true)} className="max-sm:flex-1">
            Activity
          </OutlineButton>
          <OutlineButton type="button" onClick={() => setTwoStep(true)} className="max-sm:flex-1">
            Two-Step Login: {me?.twoFactor ? 'On' : 'Off'}
          </OutlineButton>
          <InkButton
            type="button"
            onClick={() => setCreating(true)}
            className="max-sm:w-full max-sm:justify-center"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            New Account
          </InkButton>
        </div>

        <div
          role="tablist"
          className="flex gap-1.5 overflow-x-auto border-b-[3px] border-double border-foreground pb-3"
        >
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`flex h-10 flex-none cursor-pointer items-center border-[1.5px] px-4 text-sm font-semibold ${
                tab === k
                  ? 'border-foreground bg-foreground text-card'
                  : 'border-border bg-card hover:border-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'dashboard' && <DashboardView onOpen={setOpenId} />}
        {tab === 'customers' && (
          <CustomersView
            all={all}
            pending={q.isPending}
            error={q.isError ? q.error.message : ''}
            onOpen={setOpenId}
          />
        )}
        {tab === 'plans' && <PlansView />}
        {tab === 'payments' && <PaymentsView onOpen={setOpenId} />}
      </div>
      <NewAccountDialog open={creating} min={min} onClose={() => setCreating(false)} />
      <ActivityDialog open={activity} onClose={() => setActivity(false)} />
      <TwoStepDialog open={twoStep} enabled={!!me?.twoFactor} onClose={() => setTwoStep(false)} />
      {open?.owner && (
        <OwnerPasswordDialog account={open} min={min} onClose={() => setOpenId(null)} />
      )}
      {open && !open.owner && (
        <CustomerDialog key={open.id} account={open} min={min} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}
