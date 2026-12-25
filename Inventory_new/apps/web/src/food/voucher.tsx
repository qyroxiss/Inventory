// The Accounting Vouchers pages in the Food & Dairy look (owner, 2026-12-24): the ruled sheet with
// the open voucher's own name beside Back, and the other vouchers listed at its right, one tap
// away. FoodCashBank.tsx, FoodJournal.tsx and FoodNote.tsx put their boxes in it; what a voucher
// does is in screens/vouchers (cashBank.tsx, journal.tsx, note.tsx), the same for every look.

import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { useAccess, useCanEdit } from '../access.tsx';
import { BarIcon } from '../components/BarIcon.tsx';
import { Icon } from '../components/Icon.tsx';
import { findItem } from '../screens/main/nav.ts';
import { Chip } from '../screens/transactions/shared.tsx';
import { TABS, type TabKey, type VoucherButtons } from '../screens/vouchers/shared.tsx';
import { BACK } from './bill.tsx';
import { HELP } from './words.ts';

const TITLES: Record<TabKey, [string, string]> = {
  receipt: ['Receipt', 'Voucher'],
  payment: ['Payment', 'Voucher'],
  journal: ['Journal', 'Voucher'],
  debit: ['Debit', 'Note'],
  credit: ['Credit', 'Note'],
};

/** The page: Back, which voucher this is, its boxes, and the other vouchers. */
export function FoodVoucherPage({
  tab,
  editing,
  cancelled,
  children,
}: {
  tab: TabKey;
  /** The saved voucher open for changes. */
  editing?: string | null;
  /** A cancelled voucher, open to look at only. */
  cancelled?: string | null;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const access = useAccess();
  const [lead, tail] = TITLES[tab];
  // On a phone the others are a row that slides: the open one is never out of sight.
  const others = useRef<HTMLElement>(null);
  useEffect(() => {
    others.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab]);
  return (
    <section className="fd-sheet print:hidden">
      <span aria-hidden="true" className="fd-margin left-[46px]" />
      <span aria-hidden="true" className="fd-margin left-[50px]" />
      <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-foreground pb-[9px]">
        <button
          type="button"
          onClick={() =>
            void navigate({
              to: '/app/section/$section',
              params: { section: 'accounting-vouchers' },
            })
          }
          className="fd-btn"
        >
          <Icon d={BACK} size={18} width={2.2} />
          Back
        </button>
        <h1 className="m-0 font-serif text-[34px] font-normal leading-none">
          {lead} <span className="italic">{tail}</span>
        </h1>
        {editing && <Chip tone="warn">Editing {editing}</Chip>}
        {cancelled && <Chip tone="warn">{cancelled} is cancelled</Chip>}
        <span className="ml-auto rounded-full border border-primary-text/30 bg-accent px-2.5 py-1 text-[11px] font-semibold text-primary-text max-md:hidden">
          Accounting Voucher
        </span>
      </div>
      <div className="flex flex-1 gap-[26px] max-lg:flex-col max-lg:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
        <nav ref={others} aria-label="Accounting Vouchers" className="fd-others">
          <h2 className="ledger-label m-0 pb-1 font-medium text-primary-text max-lg:hidden">
            Accounting Vouchers
          </h2>
          {TABS.map((t) => {
            const name = findItem(t.slug)!.label;
            // Role Permissions: only the pages this user may open.
            if (!access.view(name)) return null;
            return (
              <Link
                key={t.key}
                to="/app/$screen"
                params={{ screen: t.slug }}
                aria-current={t.key === tab ? 'page' : undefined}
              >
                <span className="min-w-0">
                  <b>{name}</b>
                  <small>{HELP[name]}</small>
                </span>
                <span aria-hidden="true" className="go">
                  →
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
}

/** What's wrong with a box, under it. */
export const Bad = ({ text }: { text?: string }) =>
  text ? <small className="text-[13px] leading-tight text-destructive">{text}</small> : null;

/** View · Remove · Print, then Clear · Save, as VoucherButtons on the usual page. */
export function VoucherBar({
  removeLabel,
  canRemove,
  saveLabel,
  busy,
  saveDisabled,
  onView,
  onRemove,
  onPrint,
  onClear,
  onSave,
}: ComponentProps<typeof VoucherButtons>) {
  // Role Permissions: on a View only page nothing can be saved, changed or cancelled.
  const canEdit = useCanEdit();
  const btn = 'fd-btn h-12 px-5';
  return (
    <div className="page-acts flex flex-none flex-wrap items-center gap-2.5 border-t-4 border-double border-foreground pt-3">
      <button type="button" onClick={onView} className={btn}>
        <BarIcon of="View" />
        View
      </button>
      <button
        type="button"
        onClick={onRemove}
        disabled={!canRemove || !canEdit}
        className={`${btn} danger`}
      >
        <BarIcon of="Remove" />
        {removeLabel}
      </button>
      <button type="button" onClick={onPrint} className={btn}>
        <BarIcon of="Print" />
        Print
      </button>
      <span className="flex-1 max-sm:hidden" />
      <button type="button" onClick={onClear} className={btn}>
        <BarIcon of="Clear" />
        Clear
      </button>
      <button
        type="button"
        onClick={onSave}
        disabled={busy || !canEdit || !!saveDisabled}
        className="fd-btn main h-12 min-w-[200px] justify-between px-5 text-[17px]"
      >
        <span>{saveLabel}</span>
        <span aria-hidden="true" className="text-xl">
          →
        </span>
      </button>
    </div>
  );
}
