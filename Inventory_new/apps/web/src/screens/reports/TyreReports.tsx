// Tyre dealer reports (2026-12-02):
//   - Claim Register: the paper register's columns, Pending / Received / all, for a period.
//   - Serial No. Status: every serial number, where it came from and where it went.

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap, type OkBody } from '../../api.ts';
import { fa } from '../../format.ts';
import { useClaimWords } from '../transactions/claimWords.ts';
import { boxClass, dmy } from '../transactions/shared.tsx';
import {
  PeriodDate,
  ReportPage,
  ReportTable,
  defaultPeriod,
  useBook,
  type Col,
} from './shared.tsx';

type Claim = OkBody<Awaited<ReturnType<typeof api.api.claims.$get>>>[number];
type Serial = OkBody<Awaited<ReturnType<typeof api.api.serials.status.$get>>>[number];

const Choice = <T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) => (
  <label
    htmlFor={id}
    className="flex w-40 flex-col gap-0.5 text-[13px] font-semibold text-muted-foreground"
  >
    {label}
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={boxClass()}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  </label>
);

const Find = ({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) => (
  <label className="flex min-w-[220px] flex-1 flex-col gap-0.5 text-[13px] font-semibold text-muted-foreground">
    Find
    <input
      value={value}
      autoComplete="off"
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={boxClass()}
    />
  </label>
);

const STATUSES = ['All', 'Pending', 'Received', 'Cancelled'] as const;

export function ClaimRegisterScreen() {
  const w = useClaimWords();
  const book = useBook();
  const [period, setPeriod] = useState(() => defaultPeriod(book?.fyFrom, book?.fyTo));
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('Pending');
  const [find, setFind] = useState('');
  const q = useQuery({ queryKey: ['claims'], queryFn: () => unwrap(api.api.claims.$get()) });
  const f = find.trim().toLowerCase();
  const rows = (q.data ?? [])
    .filter((r) => r.claimDate >= period.from && r.claimDate <= period.to)
    .filter((r) => status === 'All' || r.status === status)
    .filter(
      (r) =>
        !f ||
        [
          r.claimNo,
          r.custName,
          r.mobile,
          r.vehicleNo,
          r.serialNo,
          r.supplier,
          r.adv,
          r.tyreSize,
        ].some((v) => v.toLowerCase().includes(f)),
    )
    .sort(
      (a, b) =>
        a.claimDate.localeCompare(b.claimDate) ||
        a.claimNo.localeCompare(b.claimNo, undefined, { numeric: true }),
    );
  const sum = (k: 'claimAmount' | 'serviceCharge' | 'total') =>
    fa(rows.reduce((a, r) => a + r[k], 0));
  const cols: Col<Claim>[] = [
    { head: 'S.No.', w: '64px', cell: (r) => r.claimNo },
    { head: 'Date', w: '88px', cell: (r) => dmy(r.claimDate) },
    { head: 'Supplier', w: 'minmax(90px,1fr)', wide: true, cell: (r) => r.supplier },
    { head: w.size, w: 'minmax(110px,1.3fr)', cell: (r) => r.tyreSize },
    { head: w.serial, w: '120px', wide: true, cell: (r) => r.serialNo },
    {
      head: 'Name',
      w: 'minmax(120px,1.3fr)',
      cell: (r) => (
        <span className="flex flex-col leading-tight">
          <span className="truncate">{r.custName}</span>
          {r.mobile && (
            <span className="font-mono text-[11px] text-muted-foreground">{r.mobile}</span>
          )}
        </span>
      ),
    },
    {
      head: 'Out Date',
      w: '88px',
      wide: true,
      cell: (r) => (r.outDate ? dmy(r.outDate) : ''),
    },
    {
      head: 'Claim Amount',
      w: '110px',
      num: true,
      cell: (r) => (
        <span className="flex flex-col leading-tight">
          <span>{fa(r.total)}</span>
          {r.serviceCharge > 0 && (
            <span className="text-[11px] text-muted-foreground">
              {fa(r.claimAmount)} + {fa(r.serviceCharge)}
            </span>
          )}
        </span>
      ),
      total: sum('total'),
    },
    { head: 'Recd. Date', w: '88px', cell: (r) => (r.receivedDate ? dmy(r.receivedDate) : '') },
    { head: 'Adv', w: 'minmax(80px,1fr)', wide: true, cell: (r) => r.adv },
    { head: 'Vehicle No.', w: '108px', wide: true, cell: (r) => r.vehicleNo },
    {
      head: 'Remark',
      w: 'minmax(80px,1fr)',
      wide: true,
      cell: (r) => r.remark || (r.status === 'Received' ? 'Received' : ''),
    },
    { head: 'Status', w: '80px', cell: (r) => r.status },
  ];
  return (
    <ReportPage
      title={['Claim', 'Register']}
      subtitle={`From ${dmy(period.from)} to ${dmy(period.to)}  ·  ${status}`}
      filters={
        <>
          <PeriodDate
            id="cr-from"
            label="From"
            value={period.from}
            onChange={(from) => setPeriod((p) => ({ ...p, from }))}
          />
          <PeriodDate
            id="cr-to"
            label="To"
            value={period.to}
            onChange={(to) => setPeriod((p) => ({ ...p, to }))}
          />
          <Choice
            id="cr-status"
            label="Status"
            value={status}
            options={STATUSES}
            onChange={setStatus}
          />
          <Find value={find} onChange={setFind} placeholder="Name, mobile, vehicle, serial no." />
        </>
      }
    >
      <ReportTable
        cols={cols}
        rows={rows}
        rowKey={(r) => r.claimNo}
        empty={q.isLoading ? 'Loading…' : 'No claims in this period.'}
        muted={(r) => r.status === 'Cancelled'}
        minWidth={1080}
      />
    </ReportPage>
  );
}

const SERIAL_STATUSES = ['All', 'In Stock', 'Sold', 'Returned', 'Moved'] as const;
const KIND: Record<string, string> = {
  OP: 'Opening',
  PUR: 'Purchase',
  SAL: 'Sale',
  SRT: 'Sales Return',
  PRT: 'Purchase Return',
  STJ: 'Stock Journal',
  CLM: 'Claim',
};

export function SerialStatusScreen() {
  const [status, setStatus] = useState<(typeof SERIAL_STATUSES)[number]>('In Stock');
  const [find, setFind] = useState('');
  const q = useQuery({
    queryKey: ['serial-status'],
    queryFn: () => unwrap(api.api.serials.status.$get()),
  });
  const f = find.trim().toLowerCase();
  const rows = (q.data ?? [])
    .filter((r) => status === 'All' || r.status === status)
    .filter(
      (r) =>
        !f ||
        [r.serial, r.itemName, r.party, r.inRef, r.outRef].some((v) => v.toLowerCase().includes(f)),
    );
  const doc = (kind: string, ref: string, date: string) =>
    kind
      ? `${KIND[kind] ?? kind}${ref && ref !== 'Opening' ? ` ${ref}` : ''}${date ? `, ${dmy(date)}` : ''}`
      : '';
  const cols: Col<Serial>[] = [
    { head: 'Serial No.', w: '140px', cell: (r) => <span className="font-mono">{r.serial}</span> },
    { head: 'Item', w: 'minmax(140px,1.5fr)', cell: (r) => r.itemName },
    { head: 'Status', w: '84px', cell: (r) => r.status },
    {
      head: 'Godown',
      w: '96px',
      wide: true,
      cell: (r) => (r.status === 'In Stock' ? r.godown : ''),
    },
    {
      head: 'Came In',
      w: 'minmax(140px,1fr)',
      wide: true,
      cell: (r) => doc(r.inKind, r.inRef, r.inDate),
    },
    { head: 'Went Out', w: 'minmax(140px,1fr)', cell: (r) => doc(r.outKind, r.outRef, r.outDate) },
    { head: 'Customer', w: 'minmax(110px,1fr)', wide: true, cell: (r) => r.party },
  ];
  return (
    <ReportPage
      title={['Serial No.', 'Status']}
      subtitle={`${rows.length} serial number${rows.length === 1 ? '' : 's'}  ·  ${status}`}
      filters={
        <>
          <Choice
            id="ss-status"
            label="Status"
            value={status}
            options={SERIAL_STATUSES}
            onChange={setStatus}
          />
          <Find
            value={find}
            onChange={setFind}
            placeholder="Serial no., item, bill no. or customer"
          />
        </>
      }
    >
      <ReportTable
        cols={cols}
        rows={rows}
        rowKey={(r) => r.serial}
        empty={q.isLoading ? 'Loading…' : 'No serial numbers.'}
        minWidth={900}
      />
    </ReportPage>
  );
}
