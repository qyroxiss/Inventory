// My Account (2026-12-27): what a customer has (plan, end date, companies and logins used), whom to
// call, and changing one's own password. Every login has it, the Super Admin too.

import { daysLeft, indiaToday, industryLabel, whatsappLink } from '@qi/core';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, unwrap } from '../api.ts';
import { AppHeader } from '../components/AppHeader.tsx';
import { BackButton } from '../components/BackButton.tsx';
import { Icon } from '../components/Icon.tsx';
import { Heading, InkButton, LabeledField } from '../components/ledger.tsx';
import { Waiting } from '../components/Logo.tsx';
import { toast } from '../components/Toast.tsx';
import { AccountError, accountMessages, changePassword } from '../lib/account.ts';
import { ICON } from './OwnerParts.tsx';
import { SECTION, dmy, limitText } from './OwnerViews.tsx';

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-3.5 border border-border bg-card p-6 max-sm:p-4">
    <span className={SECTION}>{title}</span>
    {children}
  </section>
);
const Row = ({ label, bad, children }: { label: string; bad?: boolean; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-5 border-t border-border pt-2.5">
    <span className="flex-none text-[15px] text-muted-foreground">{label}</span>
    <b
      className={`min-w-0 break-words text-right text-[15px] font-semibold ${bad ? 'text-destructive' : ''}`}
    >
      {children}
    </b>
  </div>
);

/** A number to call and a chat to open; also on the sign-in page. */
export function SupportLinks({
  support: s,
  message = '',
}: {
  support: { name: string; phone: string };
  message?: string;
}) {
  const cls =
    'flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap border-[1.5px] border-foreground px-4 text-sm font-semibold';
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[15px] leading-[1.4]">
        {s.name && <b className="font-semibold">{s.name} </b>}
        <span className="whitespace-nowrap font-mono text-sm">{s.phone}</span>
      </span>
      <span className="flex gap-2.5">
        <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`} className={cls}>
          <Icon d={ICON.phone} size={17} />
          Call
        </a>
        <a
          href={whatsappLink(s.phone, message)}
          target="_blank"
          rel="noreferrer"
          className={`${cls} bg-foreground text-card`}
        >
          <Icon d={ICON.chat} size={17} />
          WhatsApp
        </a>
      </span>
    </div>
  );
}

function PasswordCard({ min }: { min: number }) {
  const [now, setNow] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!now) err.now = accountMessages.required;
    if (next.length < min) err.next = `At least ${min} characters.`;
    else if (next === now) err.next = 'This is your present password.';
    if (again !== next) err.again = accountMessages.mismatch;
    setErrors(err);
    if (Object.keys(err).length) return;
    setBusy(true);
    try {
      await changePassword(now, next);
      setNow('');
      setNext('');
      setAgain('');
      toast('Password changed. Other devices are signed out.');
    } catch (x) {
      const m = x instanceof AccountError ? x : new AccountError(accountMessages.failed);
      setErrors({ [m.field === 'password' ? 'next' : 'now']: m.message });
    }
    setBusy(false);
  };
  const box = (
    id: string,
    label: string,
    key: string,
    value: string,
    set: (v: string) => void,
    auto: string,
  ) => (
    <LabeledField
      id={id}
      label={label}
      type={show ? 'text' : 'password'}
      autoComplete={auto}
      value={value}
      error={errors[key]}
      onChange={(e) => {
        set(e.target.value);
        setErrors((x) => ({ ...x, [key]: '' }));
      }}
    />
  );
  return (
    <Card title="CHANGE PASSWORD">
      <form onSubmit={(e) => void save(e)} noValidate className="flex flex-col gap-3.5">
        {box('my-now', 'Present Password', 'now', now, setNow, 'current-password')}
        <div className="grid grid-cols-2 gap-3.5 max-sm:grid-cols-1">
          {box('my-next', 'New Password', 'next', next, setNext, 'new-password')}
          {box('my-again', 'New Password Again', 'again', again, setAgain, 'new-password')}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
              className="size-[18px] accent-primary"
            />
            Show passwords
          </label>
          <InkButton type="submit" disabled={busy} className="justify-center max-sm:w-full">
            Change Password
          </InkButton>
        </div>
      </form>
    </Card>
  );
}

export function MyAccountScreen() {
  const navigate = useNavigate();
  const router = useRouter();
  const q = useQuery({
    queryKey: ['my-account'],
    queryFn: () => unwrap(api.api['my-account'].$get()),
    staleTime: 0,
  });
  const d = q.data;
  const left = d?.validTill ? daysLeft(d.validTill, indiaToday()) : null;
  const of = (n: number | null, max: number | null) =>
    n == null ? '—' : max == null ? `${n} (no limit)` : `${n} of ${limitText(max)}`;
  return (
    <div className="flex h-app-screen min-h-[600px] flex-col max-sm:min-h-0">
      <AppHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-12 pb-6 pt-6 max-lg:px-6 max-sm:px-4 max-sm:pt-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <BackButton
            onClick={() =>
              window.history.length > 1 ? router.history.back() : void navigate({ to: '/' })
            }
          />
          <Heading as="h1" lead="My" tail="Account" className="text-[38px] max-md:text-[32px]" />
        </div>
        {q.isPending && <Waiting />}
        {q.isError && <p className="m-0 text-destructive">{q.error.message}</p>}
        {d && (
          <div className="grid max-w-[1100px] grid-cols-2 items-start gap-5 max-lg:grid-cols-1">
            <Card title={d.owner && !d.viewing ? 'SUPER ADMIN' : 'YOUR ACCOUNT'}>
              <Row label="Name">{d.name}</Row>
              <Row label="Email">
                <span className="break-all font-mono text-sm">{d.email}</span>
              </Row>
              {(!d.owner || d.viewing) && (
                <>
                  {!d.main && <Row label="Login of">{d.customer}</Row>}
                  <Row label="Business type">{industryLabel(d.industry)}</Row>
                  <Row label="Plan">
                    {d.planName || '—'}
                    {d.trial ? ' (trial)' : ''}
                  </Row>
                  <Row label="Valid till" bad={left != null && left <= 7}>
                    {d.validTill ? dmy(d.validTill) : 'No end date'}
                    {left != null &&
                      left >= 0 &&
                      left <= 30 &&
                      ` (${left === 0 ? 'last day today' : `${left} day${left === 1 ? '' : 's'} left`})`}
                  </Row>
                  <Row label="Companies">{of(d.companies, d.maxCompanies)}</Row>
                  <Row label="Logins">{of(d.logins, d.maxLogins)}</Row>
                </>
              )}
            </Card>
            <div className="flex min-w-0 flex-col gap-5">
              {d.support && (!d.owner || d.viewing) && (
                <Card title="HELP">
                  <span className="text-[15px] leading-[1.5]">
                    To renew, to add a company or a login, or for any question:
                  </span>
                  <SupportLinks
                    support={d.support}
                    message={`Hello, this is ${d.customer} (${d.email}).`}
                  />
                </Card>
              )}
              {d.viewing ? (
                <p className="m-0 text-sm text-muted-foreground">
                  You are viewing as this customer. Their password is changed in the Owner Panel,
                  under Logins.
                </p>
              ) : (
                <PasswordCard min={d.minPasswordLength} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
