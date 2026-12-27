// The Owner Panel's Customers tab: every account, found by a search or a filter (2026-12-27: by
// what needs doing, plan and industry), sorted, and as an Excel sheet.

import {
  CUSTOMER_SHOWS,
  INDUSTRY_KEYS,
  balanceText,
  customerIs,
  indiaToday,
  industryLabel,
  rupeesText,
  sortCustomers,
  type CustomerShow,
  type CustomerSort,
} from '@qi/core';
import { useState } from 'react';
import { Waiting } from '../components/Logo.tsx';
import { toast } from '../components/Toast.tsx';
import { download, excelFile } from './gst/gst-export.tsx';
import { StatusTag } from './OwnerCustomer.tsx';
import { ICON, SmallButton, errorText, type Account } from './OwnerParts.tsx';
import { dmy } from './OwnerViews.tsx';

const SHOW: Record<CustomerShow, string> = {
  all: 'All customers',
  active: 'Active',
  week: 'Expiring in 7 days',
  month: 'Expiring in 30 days',
  expired: 'Expired',
  due: 'Balance due',
  trial: 'On trial',
  quiet: 'Not used for 30 days',
  blocked: 'Blocked',
  archived: 'Archived',
};
const SORT: Record<CustomerSort, string> = {
  new: 'Newest first',
  name: 'Name A to Z',
  till: 'Ending soonest',
  due: 'Largest balance',
};

const box =
  'h-[42px] min-w-0 field-box bg-card px-2.5 text-[15px] text-foreground outline-none max-sm:w-full';
/** "1 of 3", or only "1" when there is no limit. */
const used = (n: number | null, max: number | null) =>
  max == null ? String(n ?? '?') : `${n ?? '?'} of ${max}`;
/** The day in India, whatever this computer's clock is set to. */
const day = (iso: string | null) => (iso ? dmy(indiaToday(new Date(iso))) : '—');

async function toExcel(rows: Account[], shown: string) {
  const cols: [string, boolean, (a: Account) => string | number][] = [
    ['Name', false, (a) => a.name],
    ['Email', false, (a) => a.email],
    ['Phone', false, (a) => a.phone],
    ['Industry', false, (a) => industryLabel(a.industry)],
    ['Plan', false, (a) => a.planName],
    ['Status', false, (a) => a.status[0]!.toUpperCase() + a.status.slice(1)],
    ['Trial', false, (a) => (a.trial ? 'Yes' : '')],
    ['Valid Till', false, (a) => (a.validTill ? dmy(a.validTill) : 'No limit')],
    ['Balance Due', true, (a) => a.balance],
    ['Companies', true, (a) => a.companies ?? ''],
    ['Companies Allowed', true, (a) => a.maxCompanies ?? 'No limit'],
    ['Logins', true, (a) => a.logins],
    ['Logins Allowed', true, (a) => a.maxLogins ?? 'No limit'],
    ['Bills', true, (a) => a.bills ?? ''],
    ['Last Bill', false, (a) => (a.lastBill ? day(a.lastBill) : '')],
    ['Last Sign-in', false, (a) => (a.lastSignIn ? day(a.lastSignIn) : '')],
    ['Last Full Backup', false, (a) => (a.lastBackup ? day(a.lastBackup) : '')],
    ['Created', false, (a) => day(a.createdAt)],
  ];
  const today = indiaToday();
  const file = await excelFile('Q Inventory', 'Customers', `${shown}, on ${dmy(today)}`, [
    {
      name: 'Customers',
      head: cols.map(([h]) => h),
      nums: cols.map(([, n]) => n),
      rows: rows.map((a) => cols.map(([, , v]) => v(a))),
    },
  ]);
  download(file, `Customers_${today}.xlsx`);
}

export function CustomersView({
  all,
  pending,
  error,
  show,
  onShow,
  onOpen,
}: {
  all: Account[];
  pending: boolean;
  error: string;
  show: CustomerShow;
  onShow: (s: CustomerShow) => void;
  onOpen: (id: string) => void;
}) {
  const [find, setFind] = useState('');
  const [plan, setPlan] = useState('');
  const [industry, setIndustry] = useState('');
  const [sort, setSort] = useState<CustomerSort>('new');
  const [busy, setBusy] = useState(false);
  const today = indiaToday();
  const f = find.trim().toLowerCase();
  const customers = all.filter((a) => !a.owner);
  const plans = [...new Set(customers.map((a) => a.planName).filter(Boolean))].sort();
  const matches = (a: Account) =>
    !f || [a.name, a.email, a.phone].some((v) => v.toLowerCase().includes(f));
  const rows = sortCustomers(
    customers.filter(
      (a) =>
        customerIs(show, a, today) &&
        (!plan || a.planName === (plan === '-' ? '' : plan)) &&
        (!industry || a.industry === industry) &&
        matches(a),
    ),
    sort,
  );
  // The Super Admin's own account stays at the end of the full list.
  const own = show === 'all' && !plan && !industry ? all.filter((a) => a.owner && matches(a)) : [];
  const owed = rows.reduce((n, a) => n + Math.max(0, a.balance), 0);
  const narrowed = !!(f || plan || industry || show !== 'all');

  const cols =
    'lg:grid lg:grid-cols-[minmax(0,1.5fr)_92px_92px_70px_64px_104px_104px_104px_104px_120px] lg:gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_100px_84px_70px_64px_104px_104px_104px_110px_130px]';
  const wide = 'max-lg:hidden';
  const widest = 'max-xl:hidden';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5 max-sm:grid max-sm:grid-cols-2 max-sm:gap-2">
        <input
          aria-label="Search accounts"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Search name, email or phone…"
          className={`${box} w-72 px-3 max-sm:col-span-2`}
        />
        <select
          aria-label="Show"
          value={show}
          onChange={(e) => onShow(e.target.value as CustomerShow)}
          className={`${box} font-semibold`}
        >
          {CUSTOMER_SHOWS.map((s) => (
            <option key={s} value={s}>
              {SHOW[s]} ({customers.filter((a) => customerIs(s, a, today)).length})
            </option>
          ))}
        </select>
        <select
          aria-label="Plan"
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          className={box}
        >
          <option value="">Every plan</option>
          {plans.map((p) => (
            <option key={p}>{p}</option>
          ))}
          <option value="-">No plan</option>
        </select>
        <select
          aria-label="Industry"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          className={box}
        >
          <option value="">Every industry</option>
          {INDUSTRY_KEYS.map((k) => (
            <option key={k} value={k}>
              {industryLabel(k)}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as CustomerSort)}
          className={box}
        >
          {(Object.keys(SORT) as CustomerSort[]).map((k) => (
            <option key={k} value={k}>
              {SORT[k]}
            </option>
          ))}
        </select>
        <span className="font-mono text-[13px] text-muted-foreground max-sm:self-center">
          {rows.length} customer{rows.length === 1 ? '' : 's'}
          {owed > 0 ? ` · ${rupeesText(owed)} due` : ''}
        </span>
        <SmallButton
          icon={ICON.down}
          disabled={busy || !rows.length}
          onClick={() => {
            setBusy(true);
            toExcel(rows, SHOW[show])
              .then(() => toast('Customers are in your Downloads'))
              .catch((x: unknown) => toast(errorText(x), 'error'))
              .finally(() => setBusy(false));
          }}
          className="h-[42px] sm:ml-auto max-sm:justify-center"
        >
          Excel
        </SmallButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`${cols} border-b-2 border-foreground px-2.5 pb-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-lg:hidden`}
        >
          <span>Name</span>
          <span className={widest}>Email</span>
          <span>Plan</span>
          <span className="text-right">Companies</span>
          <span className="text-right">Logins</span>
          <span className="text-right">Bills</span>
          <span>Last Bill</span>
          <span>Last Sign-in</span>
          <span>Valid Till</span>
          <span className="text-right">Balance</span>
          <span>Status</span>
        </div>
        <div
          role="list"
          className="min-h-0 flex-1 overflow-y-auto max-lg:border-t-2 max-lg:border-foreground"
        >
          {pending && <Waiting className="px-2.5 py-6" />}
          {error && <p className="m-0 px-2.5 py-6 text-[15px] text-destructive">{error}</p>}
          {!pending && !error && rows.length === 0 && (
            <p className="m-0 px-2.5 py-6 text-[15px] text-muted-foreground">
              {narrowed ? 'No customer matches.' : 'No customers yet. Create one with New Account.'}
            </p>
          )}
          {[...rows, ...own].map((a) => (
            <div key={a.id} role="listitem" className="border-b border-border">
              <button
                type="button"
                onClick={() => onOpen(a.id)}
                className={`${cols} min-h-[52px] w-full cursor-pointer items-center px-2.5 py-1.5 text-left hover:bg-accent max-lg:flex max-lg:gap-3 max-lg:py-2.5`}
              >
                <span className="flex min-w-0 flex-col max-lg:flex-1">
                  <span className="truncate text-[15px] font-semibold">{a.name}</span>
                  <span className="truncate font-mono text-xs text-muted-foreground xl:hidden">
                    {a.email}
                  </span>
                  {!a.owner && (
                    <span className="truncate text-[13px] text-muted-foreground lg:hidden">
                      {a.validTill ? `Till ${dmy(a.validTill)}` : 'No end date'}
                      {a.balance > 0 && (
                        <b className="font-semibold text-destructive">
                          {' '}
                          · {balanceText(a.balance)}
                        </b>
                      )}
                    </span>
                  )}
                </span>
                <span className={`${widest} truncate font-mono text-sm`}>{a.email}</span>
                <span className={`${wide} truncate text-sm`}>
                  {a.owner ? '' : a.planName || '—'}
                </span>
                <span className={`${wide} text-right font-mono text-sm`}>
                  {used(a.companies, a.owner ? null : a.maxCompanies)}
                </span>
                <span className={`${wide} text-right font-mono text-sm`}>
                  {a.owner ? '' : used(a.logins, a.maxLogins)}
                </span>
                <span className={`${wide} text-right font-mono text-sm`}>{a.bills ?? '?'}</span>
                <span className={`${wide} font-mono text-sm`}>{day(a.lastBill)}</span>
                <span className={`${wide} font-mono text-sm`}>{day(a.lastSignIn)}</span>
                <span className={`${wide} font-mono text-sm`}>
                  {a.owner ? '' : a.validTill ? dmy(a.validTill) : 'No limit'}
                </span>
                <span
                  className={`${wide} text-right font-mono text-sm ${a.balance > 0 ? 'font-semibold text-destructive' : ''}`}
                >
                  {a.balance ? rupeesText(a.balance) : '—'}
                </span>
                <span className="flex flex-none flex-wrap items-center gap-1 max-lg:flex-col max-lg:items-end">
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
