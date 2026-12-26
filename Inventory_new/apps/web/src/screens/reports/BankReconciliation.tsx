// Bank Reconciliation (Reports › Accounting Reports; owner, 2026-12-26; beyond MDA). Every entry of
// a bank account gets the date it shows in the bank's own statement. What has no such date yet
// explains why the books and the bank differ. The rules are in packages/services/src/
// bank-reconciliation.ts; the figures follow each date as it is typed.

import { bankBalances, bankMessages as bm, drCr, inBankBy } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useCanEdit } from '../../access.tsx';
import { api, unwrap, type OkBody } from '../../api.ts';
import { Waiting } from '../../components/Logo.tsx';
import { toast } from '../../components/Toast.tsx';
import { boxClass, dmy } from '../transactions/shared.tsx';
import { DateBox, errorText } from '../vouchers/shared.tsx';
import { PeriodFilters, periodLine, usePeriod } from './LedgerReports.tsx';
import { ReportPage, ReportTable, amt, type Col } from './shared.tsx';
import './bank.css';

type Statement = NonNullable<
  OkBody<Awaited<ReturnType<(typeof api.api.reports)['bank-reconciliation']['$get']>>>['statement']
>;
type Row = Statement['rows'][number];

const keyOf = (r: Row) => `${r.type}|${r.no}|${r.last ? 1 : 0}`;
/** "1,250.50 " → 1250.5; null when it isn't an amount. */
const amount = (s: string) => {
  const t = s.replace(/[,\s]/g, '');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
};

export function BankReconciliationScreen() {
  const canEdit = useCanEdit();
  const queryClient = useQueryClient();
  const [p, setP] = usePeriod();
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(false);
  /** Bank dates typed and not saved yet, for each account. */
  const [typed, setTyped] = useState<Record<string, Record<string, string | null>>>({});
  /** The balance on the bank's own statement, to compare with. Not kept. */
  const [says, setSays] = useState('');
  const [busy, setBusy] = useState(false);
  const banks = useQuery({
    queryKey: ['bank-accounts'],
    queryFn: () => unwrap(api.api.reports['bank-accounts'].$get()),
  });
  const acc = picked || banks.data?.[0]?.code || '';
  const q = useQuery({
    queryKey: ['report', 'bank-reconciliation', acc, p],
    enabled: !!acc && !!p && p.from <= p.to,
    queryFn: () => unwrap(api.api.reports['bank-reconciliation'].$get({ query: { acc, ...p! } })),
  });
  const s = q.data?.statement ?? null;
  const mine = typed[acc] ?? {};
  const changed = Object.keys(mine).length;

  if (!p || !banks.data)
    return (
      <ReportPage title={['Bank', 'Reconciliation']} subtitle="" filters={null}>
        {null}
      </ReportPage>
    );
  if (!banks.data.length)
    return (
      <ReportPage title={['Bank', 'Reconciliation']} subtitle="" filters={null} print={false}>
        <p className="m-0 py-10 text-center text-[15px] text-muted-foreground">{bm.noBank}</p>
      </ReportPage>
    );

  const dateOf = (r: Row) => (keyOf(r) in mine ? mine[keyOf(r)]! : r.bankDate);
  const type = (dates: Record<string, string | null>) =>
    setTyped((t) => ({ ...t, [acc]: { ...t[acc], ...dates } }));
  const all = s?.rows ?? [];
  const now = bankBalances(
    s?.book ?? 0,
    all.map((r) => ({ ...r, bankDate: dateOf(r) })),
    p.to,
  );
  const waiting = all.filter((r) => !inBankBy({ bankDate: dateOf(r) }, p.to));
  // One just given a date stays in sight until it is saved.
  const rows = open ? all.filter((r) => waiting.includes(r) || keyOf(r) in mine) : all;
  const blank = all.filter((r) => !dateOf(r));
  const bankSays = amount(says);
  const off = bankSays === null ? null : Math.round((bankSays - now.bank) * 100) / 100;

  const save = async () => {
    setBusy(true);
    try {
      const dates = all
        .filter((r) => keyOf(r) in mine)
        .map((r) => ({ type: r.type, no: r.no, last: r.last, date: mine[keyOf(r)]! }));
      const { saved } = await unwrap(
        api.api.reports['bank-reconciliation'].$put({ json: { acc, dates } }),
      );
      await queryClient.invalidateQueries({ queryKey: ['report', 'bank-reconciliation'] });
      setTyped((t) => ({ ...t, [acc]: {} }));
      toast(bm.saved(saved));
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(false);
  };

  const cols: Col<Row>[] = [
    { head: 'Date', w: '92px', cell: (r) => dmy(r.date) },
    { head: 'Voucher No', w: '104px', wide: true, cell: (r) => r.no },
    { head: 'Type', w: '104px', wide: true, cell: (r) => r.typeName },
    {
      head: 'Particulars',
      w: 'minmax(130px,1fr)',
      cell: (r) => r.particulars,
      total: 'Total',
    },
    { head: 'Cheque / Ref.', w: '110px', wide: true, cell: (r) => r.refNo },
    {
      head: 'Received',
      w: '112px',
      num: true,
      main: true,
      cell: (r) => (r.dr ? amt(r.dr) : ''),
      total: amt(rows.reduce((a, r) => a + r.dr, 0)),
    },
    {
      head: 'Paid',
      w: '112px',
      num: true,
      main: true,
      cell: (r) => (r.cr ? amt(r.cr) : ''),
      total: amt(rows.reduce((a, r) => a + r.cr, 0)),
    },
    {
      head: 'Bank Date',
      w: '164px',
      cell: (r) => (
        <>
          <span className="hidden print:inline">{dateOf(r) ? dmy(dateOf(r)!) : ''}</span>
          {canEdit ? (
            <span className="bank-date block print:hidden" onClick={(e) => e.stopPropagation()}>
              <DateBox
                value={dateOf(r) ?? ''}
                placeholder="Not in bank"
                format={dmy}
                className={`${boxClass()} ${dateOf(r) ? '' : 'waiting'}`}
                onChange={(iso) => type({ [keyOf(r)]: iso || null })}
              />
            </span>
          ) : (
            <span className="print:hidden">{dateOf(r) ? dmy(dateOf(r)!) : 'Not in bank'}</span>
          )}
        </>
      ),
    },
  ];

  const label = 'flex flex-col gap-0.5 text-[13px] font-semibold text-muted-foreground';
  const bankName = banks.data.find((b) => b.code === acc)?.name ?? '';
  return (
    <ReportPage
      title={['Bank', 'Reconciliation']}
      subtitle={`${bankName} · ${periodLine(p)}`}
      filters={
        <>
          <label htmlFor="rp-bank" className={`${label} w-64 max-sm:w-full`}>
            Bank account
            <select
              id="rp-bank"
              value={acc}
              onChange={(e) => {
                setPicked(e.target.value);
                setSays('');
              }}
              className={`${boxClass()} cursor-pointer`}
            >
              {banks.data.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <PeriodFilters p={p} set={setP} />
          <div role="group" aria-label="Entries to show" className="flex gap-1.5">
            {(
              [
                [false, `All entries (${all.length})`],
                [true, `Not in bank (${waiting.length})`],
              ] as const
            ).map(([on, text]) => (
              <button
                key={text}
                type="button"
                aria-pressed={open === on}
                onClick={() => setOpen(on)}
                className={`flex h-9 cursor-pointer items-center border-[1.5px] px-3 text-sm font-semibold ${
                  open === on
                    ? 'border-foreground bg-foreground text-card'
                    : 'border-border bg-card hover:border-foreground'
                }`}
              >
                {text}
              </button>
            ))}
          </div>
          {canEdit && (
            <div className="ml-auto flex items-center gap-2.5 max-sm:w-full">
              {changed > 0 && (
                <span
                  role="status"
                  className="font-mono text-xs font-semibold text-destructive max-sm:hidden"
                >
                  {changed} not saved yet
                </span>
              )}
              <button
                type="button"
                disabled={!blank.length}
                title="Puts each entry's own date as its Bank Date. Change the ones that differ."
                onClick={() => type(Object.fromEntries(blank.map((r) => [keyOf(r), r.date])))}
                className="h-9 cursor-pointer border-[1.5px] border-foreground px-3 text-sm font-semibold hover:bg-accent disabled:cursor-default disabled:opacity-50 max-md:h-11 max-sm:flex-1"
              >
                Fill Same Dates
              </button>
              <button
                type="button"
                disabled={!changed || busy}
                onClick={() => void save()}
                className="h-9 cursor-pointer bg-primary px-6 text-[15px] font-semibold text-primary-foreground disabled:cursor-default disabled:opacity-55 max-md:h-11"
              >
                Save
              </button>
            </div>
          )}
        </>
      }
    >
      {s ? (
        <>
          <dl className="bank-sum">
            <div>
              <dt>Balance in your books</dt>
              <dd>{drCr(now.book, amt)}</dd>
            </div>
            <div>
              <dt>Received, not in bank yet</dt>
              <dd>− {amt(now.notInBankDr)}</dd>
            </div>
            <div>
              <dt>Paid, not in bank yet</dt>
              <dd>+ {amt(now.notInBankCr)}</dd>
            </div>
            <div className="end">
              <dt>The bank should show</dt>
              <dd>{drCr(now.bank, amt)}</dd>
            </div>
            <div className="says print:hidden">
              <dt>
                <label htmlFor="rp-says">Bank statement shows</label>
              </dt>
              <dd>
                <input
                  id="rp-says"
                  value={says}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Type to compare"
                  onChange={(e) => setSays(e.target.value)}
                  className={boxClass()}
                />
                {off !== null && (
                  <span role="status" className={off ? 'off' : 'ok'}>
                    {off ? `Differs by ${amt(Math.abs(off))}` : '✓ Matches'}
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <div
            className="bank-table flex min-h-0 flex-1 flex-col"
            // Enter goes from one Bank Date to the next.
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.defaultPrevented) return;
              const at = e.target as HTMLElement;
              if (!at.closest('.bank-date')) return;
              e.preventDefault();
              const boxes = [
                ...e.currentTarget.querySelectorAll<HTMLInputElement>(
                  '.bank-date input:not([type=date])',
                ),
              ].filter((b) => b.offsetParent);
              boxes[boxes.indexOf(at as HTMLInputElement) + 1]?.focus();
            }}
          >
            <ReportTable
              cols={cols}
              rows={rows}
              rowKey={keyOf}
              empty={open ? 'Everything is in the bank.' : 'No entries in this period'}
              minWidth={950}
              rowClass={(r) => (r.last ? 'text-muted-foreground' : '')}
            />
          </div>
        </>
      ) : (
        q.isLoading && <Waiting className="justify-center py-10" />
      )}
    </ReportPage>
  );
}
