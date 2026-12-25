// The View lists of the Accounting Vouchers screen (accounting_vouchers_page.dart:722-1032 and
// 2436-2585). Cancelled vouchers stay listed, struck through or marked; picking one loads it.

import { formatDmy, voucherMessages, withMore } from '@qi/core';
import { useState } from 'react';
import { Dialog } from '../../components/Dialog.tsx';
import {
  DeleteHead,
  DeleteRow,
  ListFooter,
  useListDelete,
  type Doc,
} from '../../food/ListDelete.tsx';
import type { VoucherRow } from './shared.tsx';
import { fa } from '../../format.ts';

/** Receipt / Payment Vouchers: a Cash · Bank · All filter, then the vouchers newest first. */
export function CashBankList({
  kind,
  open,
  rows,
  onPick,
  onClose,
  onDeleted,
}: {
  kind: 'receipt' | 'payment';
  open: boolean;
  rows: VoucherRow[];
  onPick: (row: VoucherRow) => void;
  onClose: () => void;
  /** Some were deleted from the list (Food & Dairy, the Admin). */
  onDeleted: (keys: string[]) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'Cash' | 'Bank' | 'All'>('All');
  const receipt = kind === 'receipt';
  const bankType = receipt ? 'BNK' : 'BPAY';
  const cashType = receipt ? 'RCP' : 'PAY';
  const shown = rows.filter((r) =>
    filter === 'Cash'
      ? r.vchrType === cashType
      : filter === 'Bank'
        ? r.vchrType === bankType
        : true,
  );
  const cols =
    'grid grid-cols-[96px_96px_56px_minmax(0,1fr)_minmax(0,1fr)_104px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_96px] max-sm:gap-2';
  const docOf = (r: VoucherRow): Doc => ({
    key: r.id,
    no: r.vchrNo,
    who: withMore((receipt ? r.crName : r.drName) ?? '', r.more),
    amount: r.netAmount,
    cancelled: r.status === 'Cancelled',
  });
  const del = useListDelete({
    kind: 'voucher',
    noun: 'voucher',
    open,
    rows: shown,
    doc: docOf,
    onDeleted,
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={receipt ? ['Receipt', 'Vouchers'] : ['Payment', 'Vouchers']}
      className="w-[860px]"
    >
      <div
        role="radiogroup"
        aria-label="Show"
        className="absolute right-[26px] top-[26px] flex gap-1 max-sm:static max-sm:mx-4 max-sm:mt-3"
      >
        {(['Cash', 'Bank', 'All'] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`flex h-9 cursor-pointer items-center gap-1.5 px-2.5 text-sm ${filter === f ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}
          >
            <span
              aria-hidden="true"
              className={`grid size-4 place-items-center rounded-full border-[1.5px] ${filter === f ? 'border-primary-text' : 'border-muted-foreground'}`}
            >
              {filter === f && <span className="size-2 rounded-full bg-primary-text" />}
            </span>
            {f}
          </button>
        ))}
      </div>
      <DeleteHead del={del}>
        <div
          className={`${cols} mt-3.5 border-y border-border px-[26px] py-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-sm:px-4`}
        >
          <span className="max-sm:hidden">Voucher No</span>
          <span className="max-sm:hidden">Date</span>
          <span className="max-sm:hidden">Type</span>
          <span>{receipt ? 'Account (Dr)' : 'Account (Cr)'}</span>
          <span className="max-sm:hidden">{receipt ? 'From (Cr)' : 'Paid To (Dr)'}</span>
          <span className="text-right">Amount (₹)</span>
        </div>
      </DeleteHead>
      <div className="max-h-[50vh] overflow-y-auto">
        {shown.length === 0 && (
          <p className="m-0 px-[26px] py-8 text-center text-sm text-muted-foreground">
            {receipt ? voucherMessages.noReceipts(filter) : voucherMessages.noPayments(filter)}
          </p>
        )}
        {shown.map((r) => {
          const bank = r.vchrType === bankType;
          const cancelled = r.status === 'Cancelled';
          const cash = receipt ? r.drName : r.crName;
          const party = receipt ? r.crName : r.drName;
          return (
            <DeleteRow key={r.id} del={del} doc={docOf(r)}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className={`${cols} min-h-11 w-full cursor-pointer items-center border-b border-border px-[26px] text-left text-sm hover:bg-accent max-sm:px-4`}
              >
                <span
                  className={`w-fit px-1.5 py-0.5 font-mono text-xs font-semibold max-sm:hidden ${bank ? 'bg-accent text-primary-text' : 'bg-muted text-foreground'}`}
                >
                  {r.vchrNo}
                </span>
                <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
                  {formatDmy(r.vchrDate)}
                </span>
                <span className="text-muted-foreground max-sm:hidden">
                  {bank ? 'Bank' : 'Cash'}
                </span>
                <span className="truncate">{cash ?? '—'}</span>
                <span className="truncate max-sm:hidden">{withMore(party ?? '—', r.more)}</span>
                <span
                  className={`text-right font-mono font-semibold ${cancelled ? 'text-muted-foreground line-through' : ''}`}
                >
                  ₹{fa(r.netAmount)}
                </span>
              </button>
            </DeleteRow>
          );
        })}
      </div>
      <ListFooter del={del} onClose={onClose} />
    </Dialog>
  );
}

const docOf = (r: VoucherRow): Doc => ({
  key: r.id,
  no: r.vchrNo,
  who: r.partyName || r.narration,
  amount: r.netAmount,
  cancelled: r.status === 'Cancelled',
});

/** Journal Vouchers / Debit Notes / Credit Notes: a search box, then the vouchers newest first. */
export function VoucherList({
  title,
  givenTo,
  open,
  rows,
  onPick,
  onClose,
  onDeleted,
}: {
  title: [string, string];
  /** Who gets the note on paper. */
  givenTo?: 'customer' | 'supplier';
  open: boolean;
  rows: VoucherRow[];
  onPick: (row: VoucherRow) => void;
  onClose: () => void;
  /** Some were deleted from the list (Food & Dairy, the Admin). */
  onDeleted: (keys: string[]) => Promise<void>;
}) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? rows.filter(
        (r) =>
          r.vchrNo.toLowerCase().includes(needle) ||
          (r.partyName ?? '').toLowerCase().includes(needle) ||
          r.narration.toLowerCase().includes(needle) ||
          formatDmy(r.vchrDate).includes(q.trim()) ||
          r.vchrDate.includes(q.trim()),
      )
    : rows;
  const cols =
    'grid grid-cols-[100px_96px_minmax(0,1fr)_110px_84px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_96px] max-sm:gap-2';
  const del = useListDelete({
    kind: 'voucher',
    noun: 'voucher',
    open,
    rows: shown,
    doc: docOf,
    givenTo,
    onDeleted,
  });
  return (
    <Dialog open={open} onClose={onClose} title={title} className="w-[740px]">
      <span className="absolute right-[26px] top-[30px] font-mono text-xs text-muted-foreground">
        {shown.length} voucher{shown.length === 1 ? '' : 's'}
      </span>
      <div className="px-[26px] pt-3 max-sm:px-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by number, party, date or narration"
          aria-label="Search"
          className="h-11 w-full field-box px-3 text-base outline-none focus-visible:outline-none"
        />
      </div>
      <DeleteHead del={del}>
        <div
          className={`${cols} mt-3 border-y border-border px-[26px] py-2.5 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground max-sm:px-4`}
        >
          <span className="max-sm:hidden">Voucher</span>
          <span className="max-sm:hidden">Date</span>
          <span>Party / Narration</span>
          <span className="text-right">Amount</span>
          <span className="max-sm:hidden" />
        </div>
      </DeleteHead>
      <div className="h-[46vh] overflow-y-auto max-sm:h-auto max-sm:max-h-[50vh]">
        {shown.length === 0 && (
          <p className="m-0 px-[26px] py-8 text-center text-sm text-muted-foreground">
            {voucherMessages.noVouchers}
          </p>
        )}
        {shown.map((r) => {
          const cancelled = r.status === 'Cancelled';
          return (
            <DeleteRow key={r.id} del={del} doc={docOf(r)}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className={`${cols} min-h-11 w-full cursor-pointer items-center border-b border-border px-[26px] text-left text-sm hover:bg-accent max-sm:px-4`}
              >
                <span
                  className={`font-mono text-xs font-semibold max-sm:hidden ${cancelled ? 'text-muted-foreground line-through' : ''}`}
                >
                  {r.vchrNo}
                </span>
                <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
                  {formatDmy(r.vchrDate)}
                </span>
                <span className="truncate">{r.partyName || r.narration || '—'}</span>
                <span className="text-right font-mono font-semibold">₹{fa(r.netAmount)}</span>
                <span className="max-sm:hidden">
                  {cancelled && (
                    <span className="block border border-destructive/40 bg-destructive-bg px-1.5 py-0.5 text-center text-[11px] font-semibold text-destructive">
                      Cancelled
                    </span>
                  )}
                </span>
              </button>
            </DeleteRow>
          );
        })}
      </div>
      <ListFooter del={del} onClose={onClose} />
    </Dialog>
  );
}
