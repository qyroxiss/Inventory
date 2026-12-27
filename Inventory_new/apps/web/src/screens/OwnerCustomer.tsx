// Super Admin (2026-12-02): one customer in full. Profile; plan, limits, renewal and payments;
// logins; companies (with a backup); and the account's support tools: Valid Till, password,
// login as customer, force logout, block and archive. Every change is recorded in Activity.

import {
  PAYMENT_MODES,
  balanceText,
  indiaToday,
  industryLabel,
  loginMessage,
  ownerMessages,
  renewedTill,
  suggestPassword,
} from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { api, unwrap, type OkBody } from '../api.ts';
import { ConfirmDelete, ConfirmUpdate, Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { IndustrySelect } from '../components/IndustrySelect.tsx';
import { InkButton, LabeledField, OutlineButton } from '../components/ledger.tsx';
import { toast } from '../components/Toast.tsx';
import { download } from './gst/gst-export.tsx';
import { useReminder } from './OwnerDashboard.tsx';
import {
  ICON,
  ShareDialog,
  SmallButton,
  TypedDelete,
  errorText,
  supportFrom,
  useOwnerRun,
  useOwnerSettings,
  type Account,
  type Share,
} from './OwnerParts.tsx';
import { PaymentLines } from './OwnerPayments.tsx';
import { ActivityRows } from './OwnerTools.tsx';
import {
  SECTION,
  dateBox,
  dmy,
  limitText,
  rupees,
  selectBox,
  typedMoney,
  usePlans,
} from './OwnerViews.tsx';
import { DateBox } from './vouchers/shared.tsx';

type Details = OkBody<Awaited<ReturnType<(typeof api.api.owner.accounts)[':id']['$get']>>>;

type Tab = 'profile' | 'renew' | 'logins' | 'companies' | 'history' | 'account';
const TABS: [Tab, string][] = [
  ['profile', 'Profile'],
  ['renew', 'Plan & Renewal'],
  ['logins', 'Logins'],
  ['companies', 'Companies'],
  ['history', 'History'],
  ['account', 'Account'],
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const dangerBtn =
  'flex h-12 cursor-pointer items-center justify-center border-[1.5px] border-destructive bg-card px-5 text-[15px] font-semibold text-destructive disabled:opacity-60';

export const STATUS: Record<Account['status'], { text: string; cls: string }> = {
  active: { text: 'Active', cls: 'border-primary text-primary-text' },
  blocked: { text: 'Blocked', cls: 'border-destructive text-destructive' },
  expired: { text: 'Expired', cls: 'border-destructive text-destructive' },
  archived: { text: 'Archived', cls: 'border-border text-muted-foreground' },
};

export function StatusTag({ a }: { a: Pick<Account, 'owner' | 'status' | 'trial'> }) {
  const s = a.owner
    ? { text: 'Owner', cls: 'border-foreground text-foreground' }
    : STATUS[a.status];
  const tag = (text: string, cls: string) => (
    <span
      className={`inline-flex h-6 items-center border px-2 font-mono text-[11px] uppercase tracking-[0.08em] ${cls}`}
    >
      {text}
    </span>
  );
  return (
    <>
      {tag(s.text, s.cls)}
      {a.trial && !a.owner && tag('Trial', 'border-foreground bg-accent text-foreground')}
    </>
  );
}

/** The message with a customer's sign-in, made while its password is still known. */
export function useLoginShare() {
  const support = supportFrom(useOwnerSettings().data?.settings);
  return (v: {
    customer: string;
    phone: string;
    email: string;
    password: string;
    done: string;
  }): Share => ({
    done: v.done,
    title: ['Login', 'Details'],
    to: v.customer,
    phone: v.phone,
    hint: 'The password is shown only now, so send it before closing.',
    make: (lang) => loginMessage({ ...v, url: location.origin, support }, lang),
  });
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="ledger-label">
        {label}
      </label>
      {children}
    </div>
  );
}

/** One action row: what it does on the left, the button on the right. */
function ActionRow({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 border-b border-border py-3 max-sm:flex-col max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{text}</span>
      </div>
      {children}
    </div>
  );
}

export function CustomerDialog({
  account: a,
  min,
  onClose,
}: {
  account: Account;
  min: number;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('profile');
  const d = useQuery({
    queryKey: ['owner-customer', a.id],
    queryFn: () => unwrap(api.api.owner.accounts[':id'].$get({ param: { id: a.id } })),
  });
  const { busy, run } = useOwnerRun();
  const [share, setShare] = useState<Share | null>(null);
  const props = { a, d: d.data, busy, run, min, onShare: setShare };

  return (
    <Dialog open onClose={onClose} title={['Customer', 'Account']} className="w-[900px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-[26px] pb-3 pt-2 max-sm:px-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-lg font-semibold">{a.name}</span>
          <span className="truncate font-mono text-sm text-muted-foreground">{a.email}</span>
        </div>
        <span className="font-mono text-[13px] text-muted-foreground">
          {industryLabel(a.industry)} · {a.planName || 'No plan'} · Valid till{' '}
          <span className="whitespace-nowrap">{a.validTill ? dmy(a.validTill) : 'no limit'}</span>
          {a.balance !== 0 && (
            <b className={`font-semibold ${a.balance > 0 ? 'text-destructive' : ''}`}>
              {' '}
              · {balanceText(a.balance)}
            </b>
          )}
        </span>
        <span className="flex gap-1.5">
          <StatusTag a={a} />
        </span>
      </div>
      <div
        role="tablist"
        className="flex gap-1.5 overflow-x-auto border-b border-border px-[26px] py-2.5 max-sm:grid max-sm:grid-cols-3 max-sm:px-4"
      >
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`flex h-10 flex-none cursor-pointer items-center justify-center whitespace-nowrap border-[1.5px] px-4 text-sm font-semibold max-sm:px-1 max-sm:text-[13px] ${
              tab === k
                ? 'border-foreground bg-foreground text-card'
                : 'border-border bg-card hover:border-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="h-[66vh] overflow-y-auto px-[26px] py-4 max-sm:h-[62vh] max-sm:px-4">
        {d.isPending && <Waiting />}
        {d.isError && <p className="m-0 text-destructive">{d.error.message}</p>}
        {d.data && tab === 'profile' && <ProfileTab key={a.id} {...props} d={d.data} />}
        {d.data && tab === 'renew' && <RenewTab {...props} d={d.data} />}
        {d.data && tab === 'logins' && <LoginsTab {...props} d={d.data} />}
        {d.data && tab === 'companies' && <CompaniesTab {...props} d={d.data} />}
        {d.data && tab === 'history' && <HistoryTab d={d.data} />}
        {d.data && tab === 'account' && (
          <AccountTab
            {...props}
            d={d.data}
            onClose={onClose}
            onCompanies={() => setTab('companies')}
          />
        )}
      </div>
      <div className="flex justify-end border-t border-border px-[26px] py-3 max-sm:px-4">
        <OutlineButton type="button" onClick={onClose} className="justify-center max-sm:w-full">
          Close
        </OutlineButton>
      </div>
      {share && <ShareDialog share={share} onClose={() => setShare(null)} />}
    </Dialog>
  );
}

/** What was done to this customer from the Owner Panel (2026-12-27). */
function HistoryTab({ d }: { d: Details }) {
  return (
    <div className="flex flex-col gap-3">
      <span className={SECTION}>HISTORY · WHAT WAS DONE FROM THE OWNER PANEL</span>
      {d.history.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">Nothing recorded yet.</p>
      ) : (
        <div role="list">
          <ActivityRows rows={d.history} whose={false} />
        </div>
      )}
    </div>
  );
}

type TabProps = {
  a: Account;
  d: Details;
  busy: boolean;
  min: number;
  run: (action: () => Promise<unknown>, done: string) => Promise<boolean>;
  /** Opens a message for the customer, ready to send. */
  onShare: (s: Share) => void;
};

function ProfileTab({ a, d, busy, run }: TabProps) {
  const saved = { ...d.profile, industry: d.industry };
  const [p, setP] = useState(saved);
  const set = (k: keyof typeof p) => (e: { target: { value: string } }) =>
    setP((x) => ({ ...x, [k]: e.target.value }));
  const changed = JSON.stringify(p) !== JSON.stringify(saved);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <LabeledField id="cp-name" label="Name" value={p.name} onChange={set('name')} />
        <LabeledField
          id="cp-phone"
          label="Phone"
          inputMode="tel"
          value={p.phone}
          onChange={set('phone')}
        />
        <LabeledField id="cp-gstin" label="GSTIN" value={p.gstin} onChange={set('gstin')} />
        <LabeledField id="cp-address" label="Address" value={p.address} onChange={set('address')} />
      </div>
      <IndustrySelect
        id="cp-industry"
        value={p.industry}
        onChange={(industry) => setP((x) => ({ ...x, industry }))}
      />
      <Field label="Notes" htmlFor="cp-notes">
        <textarea
          id="cp-notes"
          rows={4}
          value={p.notes}
          onChange={set('notes')}
          className="w-full field-box px-3 py-2 text-[15px] text-foreground outline-none"
        />
      </Field>
      <div className="flex justify-end">
        <InkButton
          type="button"
          disabled={busy || !changed || !p.name.trim()}
          onClick={() =>
            void run(
              () =>
                unwrap(
                  api.api.owner.accounts[':id'].profile.$put({ param: { id: a.id }, json: p }),
                ),
              'Profile saved',
            )
          }
          className="justify-center max-sm:w-full"
        >
          Save Profile
        </InkButton>
      </div>
    </div>
  );
}

function RenewTab({ a, d, busy, run, onShare }: TabProps) {
  const plans = usePlans().data?.plans ?? [];
  const reminder = useReminder();
  const current = plans.find((p) => p.id === d.planId);
  const today = indiaToday();
  /** A renewal moves Valid Till on; "payment only" is money against what was due. */
  const [only, setOnly] = useState(false);
  const [planId, setPlanId] = useState<number | null>(d.planId);
  const plan = plans.find((p) => p.id === planId);
  const [months, setMonths] = useState<string | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  const [amount, setAmount] = useState<string | null>(null);
  const [mode, setMode] = useState<(typeof PAYMENT_MODES)[number]>('UPI');
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  // Months and Price follow the plan, and Received follows the Price, until typed over.
  const m = only ? '0' : (months ?? String(plan?.months ?? 12));
  const cost = only ? '0' : (price ?? String(plan?.price ?? ''));
  const got = amount ?? (only ? (a.balance > 0 ? String(a.balance) : '') : cost);
  const newTill = renewedTill(a.validTill, today, Number(m) || 0);
  const left = Math.round((a.balance + (Number(cost) || 0) - (Number(got) || 0)) * 100) / 100;
  const [maxC, setMaxC] = useState(d.limits.maxCompanies?.toString() ?? '');
  const [maxL, setMaxL] = useState(d.limits.maxLogins?.toString() ?? '');
  const num = (s: string) => (s.trim() === '' ? null : Math.max(1, Math.floor(Number(s))));
  const limitsChanged = num(maxC) !== d.limits.maxCompanies || num(maxL) !== d.limits.maxLogins;
  const clear = () => {
    setMonths(null);
    setPrice(null);
    setAmount(null);
  };

  const renew = async () => {
    const ok = await run(
      () =>
        unwrap(
          api.api.owner.accounts[':id'].renew.$post({
            param: { id: a.id },
            json: {
              planId: only ? d.planId : planId,
              months: Math.max(0, Math.floor(Number(m) || 0)),
              charged: Number(cost) || 0,
              amount: Number(got) || 0,
              mode,
              paidOn,
              reference,
              note,
            },
          }),
        ),
      only ? 'Payment recorded' : `Renewed till ${dmy(newTill)}`,
    );
    if (ok) {
      setReference('');
      setNote('');
      clear();
      setOnly(false);
    }
  };
  const kind = (value: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={only === value}
      onClick={() => {
        setOnly(value);
        clear();
      }}
      className={`h-10 flex-1 cursor-pointer whitespace-nowrap px-4 text-sm font-semibold ${only === value ? 'bg-foreground text-card' : ''}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <span className={`${SECTION} flex-1`}>RENEW / RECORD PAYMENT</span>
          {(a.validTill || a.balance > 0) && (
            <SmallButton icon={ICON.chat} onClick={() => onShare(reminder(a))} className="h-10">
              Send Reminder
            </SmallButton>
          )}
          <div
            role="group"
            aria-label="What to record"
            className="flex border border-foreground max-sm:w-full"
          >
            {kind(false, 'Renewal')}
            {kind(true, 'Payment only')}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {!only && (
            <>
              <Field label="Plan" htmlFor="rn-plan">
                <select
                  id="rn-plan"
                  value={planId ?? ''}
                  onChange={(e) => {
                    setPlanId(e.target.value ? Number(e.target.value) : null);
                    clear();
                  }}
                  className={selectBox}
                >
                  <option value="">No plan</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {rupees(p.price)} / {p.months} mo
                    </option>
                  ))}
                </select>
              </Field>
              <LabeledField
                id="rn-months"
                label="Months"
                inputMode="numeric"
                value={m}
                onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))}
              />
              <LabeledField
                id="rn-price"
                label="Price (₹)"
                inputMode="decimal"
                value={cost}
                onChange={(e) => setPrice(typedMoney(e.target.value))}
              />
            </>
          )}
          <LabeledField
            id="rn-amount"
            label="Received (₹)"
            inputMode="decimal"
            value={got}
            onChange={(e) => setAmount(typedMoney(e.target.value))}
          />
          <Field label="Mode" htmlFor="rn-mode">
            <select
              id="rn-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
              className={selectBox}
            >
              {PAYMENT_MODES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Date" htmlFor="rn-date">
            <DateBox
              id="rn-date"
              value={paidOn}
              className={dateBox}
              onChange={(v) => setPaidOn(v)}
            />
          </Field>
          <LabeledField
            id="rn-ref"
            label="Reference"
            placeholder="UTR / cheque no."
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
          <div className={only ? 'col-span-full' : ''}>
            <LabeledField
              id="rn-note"
              label="Note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1 text-sm leading-[1.55] text-muted-foreground max-sm:basis-full">
            {only || Number(m) === 0 ? (
              'Only the payment is recorded; Valid Till stays as it is.'
            ) : (
              <>
                Valid Till moves from <b>{a.validTill ? dmy(a.validTill) : 'no limit'}</b> to{' '}
                <b>{dmy(newTill)}</b>.
                {plan && plan.id !== d.planId
                  ? ` The ${plan.name} plan's limits replace the current ones.`
                  : ''}
              </>
            )}{' '}
            {left !== 0 && (
              <b className={left > 0 ? 'text-destructive' : ''}>
                {left > 0 ? `${rupees(left)} stays due.` : `${rupees(-left)} is in advance.`}
              </b>
            )}
            {left === 0 && a.balance !== 0 && 'Nothing stays due.'}
          </span>
          <InkButton
            type="button"
            disabled={busy || !paidOn || (only && !(Number(got) > 0))}
            onClick={() => void renew()}
            className="justify-center max-sm:w-full"
          >
            {only ? 'Record Payment' : 'Renew'}
          </InkButton>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <span className={SECTION}>
          LIMITS {current ? `(PLAN: ${current.name.toUpperCase()})` : ''}
        </span>
        <div className="flex items-end gap-3 max-sm:flex-col max-sm:items-stretch">
          <div className="grid flex-1 grid-cols-2 gap-3">
            <LabeledField
              id="lim-companies"
              label={d.folderOpen ? `Companies (using ${d.companies.length})` : 'Companies'}
              inputMode="numeric"
              placeholder="No limit"
              value={maxC}
              onChange={(e) => setMaxC(e.target.value.replace(/\D/g, ''))}
            />
            <LabeledField
              id="lim-logins"
              label={`Logins (using ${d.logins.length})`}
              inputMode="numeric"
              placeholder="No limit"
              value={maxL}
              onChange={(e) => setMaxL(e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <OutlineButton
            type="button"
            disabled={busy || !limitsChanged}
            onClick={() =>
              void run(
                () =>
                  unwrap(
                    api.api.owner.accounts[':id'].limits.$put({
                      param: { id: a.id },
                      json: { maxCompanies: num(maxC), maxLogins: num(maxL) },
                    }),
                  ),
                'Limits saved',
              )
            }
            className="justify-center disabled:cursor-default disabled:opacity-50"
          >
            Save Limits
          </OutlineButton>
        </div>
        <span className="text-[13px] text-muted-foreground">
          Empty = no limit. Lowering a limit doesn&apos;t remove anything; only new companies or
          logins are refused.
        </span>
      </section>

      <section className="flex flex-col gap-2">
        <span className={SECTION}>PAYMENTS</span>
        {d.payments.length === 0 && (
          <p className="m-0 text-sm text-muted-foreground">No payments recorded yet.</p>
        )}
        <PaymentLines payments={d.payments} accounts={[a]} />
      </section>
    </div>
  );
}

function LoginsTab({ a, d, busy, run, min, onShare }: TabProps) {
  const loginShare = useLoginShare();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** The login being changed, and what of it. */
  const [edit, setEdit] = useState<{ id: string; what: 'password' | 'email' } | null>(null);
  const [newPass, setNewPass] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const open = (id: string, what: 'password' | 'email', was: string) => {
    setEdit(edit?.id === id && edit.what === what ? null : { id, what });
    setNewPass(suggestPassword());
    setNewEmail(was);
  };
  const [remove, setRemove] = useState<{ id: string; email: string } | null>(null);
  const max = d.limits.maxLogins;
  const full = max != null && d.logins.length >= max;

  const add = async () => {
    const err: Record<string, string> = {};
    if (!name.trim()) err.name = 'Required';
    if (!EMAIL.test(email.trim())) err.email = 'Invalid email';
    if (pass.length < min) err.password = `At least ${min} characters.`;
    setErrors(err);
    if (Object.keys(err).length) return;
    const ok = await run(
      () =>
        unwrap(
          api.api.owner.accounts[':id'].logins.$post({
            param: { id: a.id },
            json: { name, email, password: pass },
          }),
        ),
      // Said in the window that opens next.
      '',
    );
    if (ok) {
      onShare(
        loginShare({
          customer: name.trim(),
          phone: a.phone,
          email: email.trim().toLowerCase(),
          password: pass,
          done: `Login added for ${email.trim().toLowerCase()}`,
        }),
      );
      setName('');
      setEmail('');
      setPass('');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <span className={SECTION}>
          LOGINS · {d.logins.length} OF {limitText(max).toUpperCase()}
        </span>
        <p className="m-0 text-sm text-muted-foreground">
          Every login opens this customer&apos;s companies. Blocking, expiry and archive of the
          account apply to all of them.
        </p>
        {d.logins.map((l) => (
          <div key={l.id} className="flex flex-col gap-2 border-b border-border py-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex min-w-0 flex-1 flex-col max-sm:basis-full">
                <span className="truncate font-semibold">
                  {l.name}
                  {l.main && (
                    <span className="ml-2 font-mono text-[11px] uppercase text-muted-foreground">
                      Main
                    </span>
                  )}
                  {l.blocked && (
                    <span className="ml-2 font-mono text-[11px] uppercase text-destructive">
                      Blocked
                    </span>
                  )}
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">
                  {l.email} · last sign-in {dmy(l.lastSignIn)}
                </span>
              </div>
              <OutlineButton
                type="button"
                onClick={() => open(l.id, 'password', l.email)}
                className="h-10 text-sm"
              >
                Set Password
              </OutlineButton>
              <OutlineButton
                type="button"
                onClick={() => open(l.id, 'email', l.email)}
                className="h-10 text-sm"
              >
                Change Email
              </OutlineButton>
              {!l.main && (
                <>
                  <OutlineButton
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          unwrap(
                            api.api.owner.accounts[':id'].block.$post({
                              param: { id: l.id },
                              json: { blocked: !l.blocked },
                            }),
                          ),
                        l.blocked ? `${l.email} is unblocked` : `${l.email} is blocked`,
                      )
                    }
                    className="h-10 text-sm"
                  >
                    {l.blocked ? 'Unblock' : 'Block'}
                  </OutlineButton>
                  <button
                    type="button"
                    onClick={() => setRemove({ id: l.id, email: l.email })}
                    className="h-10 cursor-pointer px-2 text-sm text-destructive"
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
            {edit?.id === l.id && edit.what === 'email' && (
              <div className="flex items-end gap-2.5 max-sm:flex-col max-sm:items-stretch">
                <div className="flex-1">
                  <LabeledField
                    id={`le-${l.id}`}
                    label="New email for signing in"
                    type="email"
                    autoComplete="off"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                </div>
                <InkButton
                  type="button"
                  disabled={
                    busy ||
                    !EMAIL.test(newEmail.trim()) ||
                    newEmail.trim().toLowerCase() === l.email
                  }
                  onClick={async () => {
                    const ok = await run(
                      () =>
                        unwrap(
                          api.api.owner.accounts[':id'].logins[':loginId'].email.$put({
                            param: { id: a.id, loginId: l.id },
                            json: { email: newEmail.trim() },
                          }),
                        ),
                      `They sign in with ${newEmail.trim().toLowerCase()} now. The password is the same.`,
                    );
                    if (ok) setEdit(null);
                  }}
                  className="justify-center disabled:cursor-default disabled:opacity-50"
                >
                  Save Email
                </InkButton>
              </div>
            )}
            {edit?.id === l.id && edit.what === 'password' && (
              <div className="flex items-end gap-2.5 max-sm:flex-col max-sm:items-stretch">
                <div className="flex-1">
                  <LabeledField
                    id={`lp-${l.id}`}
                    label={`New password (at least ${min} characters)`}
                    type="text"
                    autoComplete="off"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                  />
                </div>
                <InkButton
                  type="button"
                  disabled={busy || newPass.length < min}
                  onClick={async () => {
                    const ok = await run(
                      () =>
                        unwrap(
                          api.api.owner.accounts[':id'].password.$post({
                            param: { id: l.id },
                            json: { password: newPass },
                          }),
                        ),
                      '',
                    );
                    if (!ok) return;
                    setEdit(null);
                    onShare(
                      loginShare({
                        customer: l.name,
                        phone: a.phone,
                        email: l.email,
                        password: newPass,
                        done: `Password changed for ${l.email}`,
                      }),
                    );
                  }}
                  className="justify-center"
                >
                  Save
                </InkButton>
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <span className={SECTION}>ADD LOGIN</span>
        {full ? (
          <p className="m-0 text-sm text-muted-foreground">
            All {max} logins of this customer are used. Raise the limit in Plan &amp; Renewal to add
            one.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
              <LabeledField
                id="nl-name"
                label="Name"
                autoComplete="off"
                value={name}
                error={errors.name}
                onChange={(e) => setName(e.target.value)}
              />
              <LabeledField
                id="nl-email"
                label="Email"
                type="email"
                autoComplete="off"
                value={email}
                error={errors.email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <LabeledField
                id="nl-pass"
                label="Password"
                type="text"
                autoComplete="off"
                value={pass}
                error={errors.password}
                onChange={(e) => setPass(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 max-sm:flex-col-reverse max-sm:items-stretch">
              <SmallButton
                icon={ICON.key}
                onClick={() => setPass(suggestPassword())}
                className="h-12 justify-center"
              >
                Suggest Password
              </SmallButton>
              <InkButton
                type="button"
                disabled={busy}
                onClick={() => void add()}
                className="justify-center max-sm:w-full"
              >
                Add Login
              </InkButton>
            </div>
          </>
        )}
      </section>
      <ConfirmDelete
        open={!!remove}
        title={['Remove', 'Login']}
        text={`Remove the login ${remove?.email ?? ''}? It is signed out and can't sign in again. The customer's data is kept.`}
        confirmLabel="Remove"
        onCancel={() => setRemove(null)}
        onConfirm={() => {
          const r = remove!;
          setRemove(null);
          void run(
            () =>
              unwrap(
                api.api.owner.accounts[':id'].logins[':loginId'].$delete({
                  param: { id: a.id, loginId: r.id },
                }),
              ),
            `Login ${r.email} removed`,
          );
        }}
      />
    </div>
  );
}

const fileName = (company: string) =>
  `${company.replace(/[^\w-]+/g, '_') || 'Company'}_backup_${indiaToday()}.json`;

function CompaniesTab({ a, d, busy, run }: TabProps) {
  const [remove, setRemove] = useState<{ id: string; name: string } | null>(null);
  const backup = (companyId: string) =>
    run(async () => {
      const r = await unwrap(
        api.api.owner.accounts[':id'].companies[':companyId'].backup.$get({
          param: { id: a.id, companyId },
        }),
      );
      download(
        new Blob([JSON.stringify(r.backup)], { type: 'application/json' }),
        fileName(r.summary.companyName),
      );
    }, 'Backup downloaded');
  /** One zip; each file in it restores on its own, as a single backup does. */
  const backupAll = () =>
    run(async () => {
      const { companies } = await unwrap(
        api.api.owner.accounts[':id'].backup.$get({ param: { id: a.id } }),
      );
      const { strToU8, zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      companies.forEach((c, i) => {
        const name = fileName(c.name);
        files[files[name] ? `${i + 1}_${name}` : name] = strToU8(JSON.stringify(c.backup));
      });
      download(
        new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
        fileName(a.name).replace(/\.json$/, '.zip'),
      );
    }, 'Full backup downloaded');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1">
        <span className="flex min-w-0 flex-1 flex-col gap-1 max-sm:basis-full">
          <span className={SECTION}>
            COMPANIES{d.folderOpen ? ` · ${d.companies.length}` : ''} OF{' '}
            {limitText(d.limits.maxCompanies).toUpperCase()}
          </span>
          <span className="text-sm text-muted-foreground">
            {a.lastBackup
              ? `Last full backup from here: ${dmy(indiaToday(new Date(a.lastBackup)))}`
              : 'No full backup taken from here yet.'}
          </span>
        </span>
        {d.companies.length > 0 && (
          <InkButton
            type="button"
            disabled={busy}
            onClick={() => void backupAll()}
            className="justify-center max-sm:w-full"
          >
            <Icon d={ICON.down} />
            Backup Everything
          </InkButton>
        )}
      </div>
      {!d.folderOpen && (
        <p className="m-0 text-sm text-destructive">{ownerMessages.dataUnavailable}</p>
      )}
      {d.folderOpen && d.companies.length === 0 && (
        <p className="m-0 text-sm text-muted-foreground">No company made yet.</p>
      )}
      {d.companies.map((c) => (
        <div
          key={c.id}
          className="flex items-center gap-2.5 border-b border-border py-2.5 max-sm:flex-wrap"
        >
          <div className="flex min-w-0 flex-1 flex-col max-sm:basis-full">
            <span className="truncate font-semibold">{c.name}</span>
            <span className="truncate font-mono text-xs text-muted-foreground">
              {[c.city, c.years.length ? `Years: ${c.years.join(', ')}` : 'No year']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          <SmallButton
            icon={ICON.down}
            disabled={busy}
            onClick={() => void backup(c.id)}
            className="max-sm:flex-1 max-sm:justify-center"
          >
            Backup
          </SmallButton>
          <SmallButton
            icon={ICON.bin}
            tone="bad"
            disabled={busy}
            onClick={() => setRemove(c)}
            className="max-sm:flex-1 max-sm:justify-center"
          >
            Delete
          </SmallButton>
        </div>
      ))}
      <p className="m-0 pt-2 text-[13px] text-muted-foreground">
        Each backup is the same file as Tools › Backup Data; the customer can restore it from New
        Company › Restore. Backup Everything puts one file for each company in a zip.
      </p>
      <p className="m-0 text-[13px] text-muted-foreground">
        {d.folder ? (
          <>
            This customer&apos;s data is in its own folder in the database:{' '}
            <span className="break-all font-mono">{d.folder}</span>
          </>
        ) : (
          'This customer’s data is in the main folder (an account made before customers had their own).'
        )}
      </p>
      {remove && (
        <TypedDelete
          id="own-delete-company"
          title={['Delete', 'Company']}
          name={remove.name}
          label="Type the company’s name to delete"
          keep="Keep Company"
          onCancel={() => setRemove(null)}
          onDelete={async (typed) => {
            await unwrap(
              api.api.owner.accounts[':id'].companies[':companyId'].delete.$post({
                param: { id: a.id, companyId: remove.id },
                json: { name: typed },
              }),
            );
            setRemove(null);
            await run(() => Promise.resolve(), `${remove.name} is deleted`);
          }}
        >
          <p className="m-0 text-[15px] leading-[1.55]">
            <b className="font-semibold">{remove.name}</b> is deleted for good, with every year,
            bill, item, party and account in it. This can’t be undone. {a.name}&apos;s login and
            other companies stay.
          </p>
          <p className="m-0 text-sm text-muted-foreground">
            They may ask for it later.{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => void backup(remove.id)}
              className="cursor-pointer font-semibold text-primary-text underline"
            >
              Download its Backup first
            </button>
          </p>
        </TypedDelete>
      )}
    </div>
  );
}

/** Deleting a customer for good (owner, 2026-12-26): what goes and what stays, and the name typed
 *  to be sure it is the right one. */
function DeleteAccountDialog({
  a,
  d,
  onCancel,
  onCompanies,
  onDeleted,
}: {
  a: Account;
  d: Details;
  onCancel: () => void;
  onCompanies: () => void;
  onDeleted: () => void;
}) {
  const n = d.companies.length;
  const made = n ? ` (${d.companies.map((c) => c.name).join(', ')})` : '';
  return (
    <TypedDelete
      id="own-delete-name"
      title={['Delete', 'Account']}
      name={a.name}
      label="Type the customer’s name to delete"
      keep="Keep Account"
      onCancel={onCancel}
      onDelete={async (name) => {
        await unwrap(
          api.api.owner.accounts[':id'].delete.$post({ param: { id: a.id }, json: { name } }),
        );
        onDeleted();
      }}
    >
      <p className="m-0 text-[15px] leading-[1.55]">
        <b className="font-semibold">{a.name}</b> is deleted for good. This can’t be undone.
      </p>
      <ul className="m-0 flex list-none flex-col gap-1.5 border-l-[3px] border-destructive p-0 pl-3.5 text-[15px] leading-[1.5]">
        <li>
          <b className="font-semibold">Goes:</b> their login and any extra logins,{' '}
          {n ? `${n} compan${n === 1 ? 'y' : 'ies'}${made}` : 'their companies'}, and every bill,
          item, party and account in {n === 1 ? 'it' : 'them'}.
        </li>
        <li>
          <b className="font-semibold">Stays:</b> the payments you received from them, in Payments
          and in your totals.
        </li>
      </ul>
      {n > 0 && (
        <p className="m-0 text-sm text-muted-foreground">
          They may ask for their data later.{' '}
          <button
            type="button"
            onClick={() => {
              onCancel();
              onCompanies();
            }}
            className="cursor-pointer font-semibold text-primary-text underline"
          >
            Download a Backup first
          </button>
        </p>
      )}
    </TypedDelete>
  );
}

function AccountTab({
  a,
  d,
  busy,
  run,
  onClose,
  onCompanies,
}: TabProps & { onClose: () => void; onCompanies: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [till, setTill] = useState(a.validTill ?? '');
  const [ask, setAsk] = useState<null | 'block' | 'archive' | 'logout' | 'view'>(null);
  const [deleting, setDeleting] = useState(false);
  const param = { param: { id: a.id } };

  const view = async () => {
    try {
      await unwrap(api.api.owner.accounts[':id'].view.$post(param));
      qc.clear();
      onClose();
      await navigate({ to: '/' });
    } catch (x) {
      toast(errorText(x), 'error');
    }
  };

  const confirm = {
    block: {
      title: ['Block', 'Account'] as [string, string],
      text: `Block ${a.email}? All its logins are signed out at once and can't sign in until you unblock it.`,
      label: 'Block',
      go: () =>
        run(
          () =>
            unwrap(
              api.api.owner.accounts[':id'].block.$post({ ...param, json: { blocked: true } }),
            ),
          `${a.email} is blocked`,
        ),
    },
    archive: {
      title: ['Archive', 'Account'] as [string, string],
      text: `Archive ${a.name}? It leaves the customer list, every login is signed out and can't sign in. The data is kept; Restore brings it back.`,
      label: 'Archive',
      go: () =>
        run(
          () =>
            unwrap(
              api.api.owner.accounts[':id'].archive.$post({ ...param, json: { archived: true } }),
            ),
          `${a.name} is archived`,
        ),
    },
    logout: {
      title: ['Force', 'Logout'] as [string, string],
      text: `Sign every login of ${a.name} out now? They can sign in again straight away.`,
      label: 'Logout',
      go: () =>
        run(
          () => unwrap(api.api.owner.accounts[':id'].logout.$post(param)),
          `${a.name} is signed out everywhere`,
        ),
    },
    view: {
      title: ['Login as', 'Customer'] as [string, string],
      text: `Open ${a.name}'s companies as they see them? A year opens as its Admin without the password. This is recorded in Activity; use Exit at the bottom to come back.`,
      label: 'Open',
      go: view,
    },
  };
  const c = ask ? confirm[ask] : null;

  return (
    <div className="flex flex-col">
      <ActionRow
        title="Login as Customer"
        text="See their companies to help them; a year opens as its Admin."
      >
        <InkButton
          type="button"
          disabled={busy || a.archived}
          onClick={() => setAsk('view')}
          className="justify-center"
        >
          Login as Customer
        </InkButton>
      </ActionRow>
      <div className="flex flex-col gap-2 border-b border-border py-3">
        <span className="font-semibold">Valid Till</span>
        <div className="flex items-end gap-2.5 max-sm:flex-col max-sm:items-stretch">
          <div className="flex-1">
            <DateBox
              id="own-till"
              value={till}
              placeholder="No limit"
              className={dateBox}
              onChange={(v) => setTill(v)}
              aria-label="Valid Till"
            />
          </div>
          <OutlineButton
            type="button"
            disabled={busy || till === (a.validTill ?? '')}
            onClick={() =>
              void run(
                () =>
                  unwrap(
                    api.api.owner.accounts[':id']['valid-till'].$post({
                      ...param,
                      json: { validTill: till || null },
                    }),
                  ),
                till ? `Valid till ${dmy(till)}` : 'End date removed',
              )
            }
            className="justify-center disabled:cursor-default disabled:opacity-50"
          >
            Save Date
          </OutlineButton>
          {a.validTill && (
            <OutlineButton
              type="button"
              disabled={busy}
              onClick={() => {
                setTill('');
                void run(
                  () =>
                    unwrap(
                      api.api.owner.accounts[':id']['valid-till'].$post({
                        ...param,
                        json: { validTill: null },
                      }),
                    ),
                  'End date removed',
                );
              }}
              className="justify-center"
            >
              No Limit
            </OutlineButton>
          )}
        </div>
        <span className="text-[13px] text-muted-foreground">
          The account stops working the day after this date. To renew with a payment use Plan &amp;
          Renewal.
        </span>
      </div>
      <ActionRow
        title={a.trial ? 'On Trial' : 'Trial'}
        text={
          a.trial
            ? 'Marked as trying the software out. Their first renewal ends the trial by itself.'
            : 'Mark this customer as trying the software out. Nothing is limited; it shows in your lists.'
        }
      >
        <OutlineButton
          type="button"
          disabled={busy}
          onClick={() =>
            void run(
              () =>
                unwrap(
                  api.api.owner.accounts[':id'].trial.$post({
                    ...param,
                    json: { trial: !a.trial },
                  }),
                ),
              a.trial ? 'No longer on trial' : 'Marked as on trial',
            )
          }
          className="justify-center"
        >
          {a.trial ? 'End Trial' : 'Mark as Trial'}
        </OutlineButton>
      </ActionRow>
      <ActionRow title="Force Logout" text="Signs every login out now; they can sign in again.">
        <OutlineButton
          type="button"
          disabled={busy}
          onClick={() => setAsk('logout')}
          className="justify-center"
        >
          Force Logout
        </OutlineButton>
      </ActionRow>
      <ActionRow
        title={a.blocked ? 'Unblock' : 'Block'}
        text={
          a.blocked
            ? 'This account can not sign in. Its companies and data are kept.'
            : 'Stops every login from signing in. Its companies and data are kept.'
        }
      >
        {a.blocked ? (
          <InkButton
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  unwrap(
                    api.api.owner.accounts[':id'].block.$post({
                      ...param,
                      json: { blocked: false },
                    }),
                  ),
                `${a.email} is unblocked`,
              )
            }
            className="justify-center"
          >
            Unblock
          </InkButton>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAsk('block')}
            className={dangerBtn}
          >
            Block
          </button>
        )}
      </ActionRow>
      <ActionRow
        title={a.archived ? 'Restore' : 'Archive'}
        text={
          a.archived
            ? 'Archived: out of the list and unable to sign in. Restore brings it back.'
            : 'For a customer who has left: out of the list, unable to sign in, data kept.'
        }
      >
        {a.archived ? (
          <InkButton
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  unwrap(
                    api.api.owner.accounts[':id'].archive.$post({
                      ...param,
                      json: { archived: false },
                    }),
                  ),
                `${a.name} is restored`,
              )
            }
            className="justify-center"
          >
            Restore
          </InkButton>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setAsk('archive')}
            className={dangerBtn}
          >
            Archive
          </button>
        )}
      </ActionRow>
      <ActionRow
        title="Delete"
        text="For good: their logins, companies and every bill. To keep the data, use Archive."
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => setDeleting(true)}
          className="flex h-12 cursor-pointer items-center justify-center bg-destructive px-5 text-[15px] font-semibold text-card disabled:opacity-60"
        >
          Delete Account
        </button>
      </ActionRow>
      {deleting && (
        <DeleteAccountDialog
          a={a}
          d={d}
          onCancel={() => setDeleting(false)}
          onCompanies={onCompanies}
          onDeleted={() => {
            // This customer's own details are gone too, so only the lists are read again.
            onClose();
            qc.removeQueries({ queryKey: ['owner-customer', a.id] });
            for (const k of ['accounts', 'dashboard', 'plans', 'payments', 'log'])
              void qc.invalidateQueries({ queryKey: [`owner-${k}`] });
            toast(`${a.name} is deleted`);
          }}
        />
      )}
      <ConfirmUpdate
        open={!!c}
        title={c?.title ?? ['', '']}
        text={c?.text ?? ''}
        confirmLabel={c?.label ?? 'OK'}
        onCancel={() => setAsk(null)}
        onConfirm={() => {
          const go = c?.go;
          setAsk(null);
          void go?.();
        }}
      />
    </div>
  );
}
