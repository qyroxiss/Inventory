// The Owner Panel's front page (step 3, 2026-12-02; the owner's second round, 2026-12-27): the
// counts, which open their customers; who to renew and who owes, each with a reminder ready to send;
// the latest payments; and what is still to be set up.

import { balanceText, daysLeft, indiaToday, renewalMessage, type CustomerShow } from '@qi/core';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { api, unwrap, type OkBody } from '../api.ts';
import { Waiting } from '../components/Logo.tsx';
import {
  ICON,
  ShareDialog,
  SmallButton,
  supportFrom,
  useOwnerSettings,
  type Account,
  type Share,
} from './OwnerParts.tsx';
import { SECTION, dmy, rupees, usePlans } from './OwnerViews.tsx';

type Dash = OkBody<Awaited<ReturnType<(typeof api.api.owner.dashboard)['$get']>>>;

/** The renewal reminder for a customer, with their plan's price and what they owe already. */
export function useReminder() {
  const plans = usePlans().data?.plans;
  const settings = useOwnerSettings().data?.settings;
  return (a: Account): Share => ({
    title: a.validTill ? ['Renewal', 'Reminder'] : ['Balance', 'Reminder'],
    to: a.name,
    phone: a.phone,
    hint: settings?.supportPhone
      ? undefined
      : 'Add your name and number in Settings and they come at the end by themselves.',
    make: (lang) =>
      renewalMessage(
        {
          customer: a.name,
          validTill: a.validTill,
          today: indiaToday(),
          price: plans?.find((p) => p.name === a.planName)?.price ?? 0,
          balance: a.balance,
          upiId: settings?.upiId ?? '',
          support: supportFrom(settings),
        },
        lang,
      ),
  });
}

function Tile({
  label,
  value,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  tone?: 'bad' | 'warn';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-w-0 cursor-pointer flex-col justify-between gap-1 border-[1.5px] bg-card px-4 py-2.5 text-left transition-colors hover:border-foreground max-sm:px-3 ${
        tone === 'bad' ? 'border-destructive' : tone === 'warn' ? 'border-primary' : 'border-border'
      }`}
    >
      <span className="font-mono text-[11px] uppercase leading-[1.35] tracking-[0.08em] text-muted-foreground">
        {label}
      </span>
      <span
        className={`w-full truncate text-[26px] font-semibold leading-tight max-sm:text-[22px] ${tone === 'bad' ? 'text-destructive' : ''}`}
      >
        {value}
      </span>
    </button>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="m-0 px-2.5 py-3 text-sm text-muted-foreground">{children}</p>
);

/** At most this many in a list here; the rest are one tap away in Customers. */
const SHORT = 6;

function Section({
  title,
  more,
  onMore,
  children,
}: {
  title: string;
  more?: number;
  onMore?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col">
      <span className={`${SECTION} border-b-2 border-foreground pb-2`}>{title}</span>
      {children}
      {!!more && more > 0 && (
        <button
          type="button"
          onClick={onMore}
          className="min-h-11 cursor-pointer self-start px-2.5 text-sm font-semibold text-primary-text underline"
        >
          Show {more} more
        </button>
      )}
    </section>
  );
}

/** One customer to follow up: their name opens them, Remind has the message ready. */
function Follow({
  name,
  under,
  right,
  tone,
  onOpen,
  onRemind,
}: {
  name: string;
  under: string;
  right: string;
  tone?: 'bad';
  onOpen: () => void;
  onRemind?: () => void;
}) {
  return (
    <div className="flex min-h-[52px] items-center gap-2 border-b border-border pr-1">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch px-2.5 py-1.5 text-left hover:bg-accent"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{name}</span>
          <span className="truncate font-mono text-xs text-muted-foreground">{under}</span>
        </span>
        <span
          className={`flex-none text-right font-mono text-sm ${tone === 'bad' ? 'font-semibold text-destructive' : ''}`}
        >
          {right}
        </span>
      </button>
      {onRemind && (
        <SmallButton icon={ICON.chat} onClick={onRemind} aria-label={`Remind ${name}`}>
          Remind
        </SmallButton>
      )}
    </div>
  );
}

const inDays = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`);
const ago = (n: number) => (n === 1 ? 'Yesterday' : `${n} days ago`);

export function DashboardView({
  accounts,
  twoStep,
  onOpen,
  onShow,
  onPayments,
  onSettings,
}: {
  accounts: Account[];
  /** Undefined until it is known. */
  twoStep: boolean | undefined;
  onOpen: (id: string) => void;
  onShow: (show: CustomerShow) => void;
  onPayments: () => void;
  onSettings: () => void;
}) {
  const q = useQuery({
    queryKey: ['owner-dashboard'],
    queryFn: () => unwrap(api.api.owner.dashboard.$get()),
  });
  const settings = useOwnerSettings();
  const reminder = useReminder();
  const [share, setShare] = useState<Share | null>(null);
  if (q.isPending) return <Waiting className="py-6" />;
  if (q.isError) return <p className="m-0 py-6 text-destructive">{q.error.message}</p>;
  const d: Dash = q.data;
  const remind = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    return a && (() => setShare(reminder(a)));
  };
  const todo = [
    settings.data && !settings.data.settings.supportPhone && 'your support number',
    twoStep === false && 'two-step login',
  ].filter((t): t is string => !!t);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-2">
      {todo.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-l-[3px] border-primary bg-card py-2 pl-3.5 pr-2">
          <span className="min-w-0 flex-1 text-sm max-sm:basis-full">
            <b className="font-semibold">Still to set up:</b> {todo.join(', ')}.
          </span>
          <SmallButton icon={ICON.gear} onClick={onSettings}>
            Open Settings
          </SmallButton>
        </div>
      )}
      <div className="grid grid-cols-5 gap-3 max-lg:grid-cols-2 max-sm:gap-2">
        <Tile label="Customers" value={String(d.customers)} onClick={() => onShow('all')} />
        <Tile label="Active" value={String(d.active)} onClick={() => onShow('active')} />
        <Tile
          label="Expiring in 7 days"
          value={String(d.expiringIn7)}
          tone={d.expiringIn7 ? 'warn' : undefined}
          onClick={() => onShow('week')}
        />
        <Tile
          label="Expired"
          value={String(d.expired)}
          tone={d.expired ? 'bad' : undefined}
          onClick={() => onShow('expired')}
        />
        <Tile
          label={`Balance due (${d.due.customers.length})`}
          value={rupees(d.due.total)}
          tone={d.due.total ? 'bad' : undefined}
          onClick={() => onShow('due')}
        />
        <Tile label="On trial" value={String(d.trials)} onClick={() => onShow('trial')} />
        <Tile label="Blocked" value={String(d.blocked)} onClick={() => onShow('blocked')} />
        <Tile label="Archived" value={String(d.archived)} onClick={() => onShow('archived')} />
        <Tile
          label={`Received this month (${d.paidThisMonth.count})`}
          value={rupees(d.paidThisMonth.total)}
          onClick={onPayments}
        />
        <Tile
          label={`Since ${dmy(d.paidThisYear.from)} (${d.paidThisYear.count})`}
          value={rupees(d.paidThisYear.total)}
          onClick={onPayments}
        />
      </div>
      <div className="grid grid-cols-3 gap-x-7 gap-y-5 max-xl:grid-cols-2 max-lg:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-5">
          {d.expiredList.length > 0 && (
            <Section
              title="EXPIRED"
              more={d.expiredList.length - SHORT}
              onMore={() => onShow('expired')}
            >
              {d.expiredList.slice(0, SHORT).map((a) => (
                <Follow
                  key={a.id}
                  name={a.name}
                  under={a.phone || a.email}
                  right={ago(-daysLeft(a.validTill, d.today))}
                  tone="bad"
                  onOpen={() => onOpen(a.id)}
                  onRemind={remind(a.id)}
                />
              ))}
            </Section>
          )}
          <Section
            title="RENEWALS DUE IN 30 DAYS"
            more={d.expiring.length - SHORT}
            onMore={() => onShow('month')}
          >
            {d.expiring.length === 0 && <Empty>Nobody for now.</Empty>}
            {d.expiring.slice(0, SHORT).map((a) => {
              const n = daysLeft(a.validTill, d.today);
              return (
                <Follow
                  key={a.id}
                  name={a.name}
                  under={`${a.phone || a.email} · till ${dmy(a.validTill)}`}
                  right={inDays(n)}
                  tone={n <= 7 ? 'bad' : undefined}
                  onOpen={() => onOpen(a.id)}
                  onRemind={remind(a.id)}
                />
              );
            })}
          </Section>
        </div>
        <Section
          title="BALANCE DUE"
          more={d.due.customers.length - SHORT}
          onMore={() => onShow('due')}
        >
          {d.due.customers.length === 0 && <Empty>Nobody owes anything.</Empty>}
          {d.due.customers.slice(0, SHORT).map((a) => (
            <Follow
              key={a.id}
              name={a.name}
              under={a.phone || a.email}
              right={balanceText(a.balance)}
              onOpen={() => onOpen(a.id)}
              onRemind={remind(a.id)}
            />
          ))}
        </Section>
        <Section title="LATEST PAYMENTS">
          {d.recent.length === 0 && <Empty>No payments yet.</Empty>}
          {d.recent.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={!p.accountId}
              onClick={() => p.accountId && onOpen(p.accountId)}
              className="flex min-h-[44px] cursor-pointer items-center gap-3 border-b border-border px-2.5 text-left hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent"
            >
              <span className="flex-none font-mono text-sm">{dmy(p.paidOn)}</span>
              <span className="min-w-0 flex-1 truncate">
                {p.accountName}
                <span className="text-muted-foreground">
                  {p.accountId ? '' : ' (deleted)'} · {p.mode}
                </span>
              </span>
              <span className="flex-none text-right font-mono text-sm">{rupees(p.amount)}</span>
            </button>
          ))}
        </Section>
      </div>
      {share && <ShareDialog share={share} onClose={() => setShare(null)} />}
    </div>
  );
}
