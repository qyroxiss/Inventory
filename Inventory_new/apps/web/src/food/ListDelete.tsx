// Delete in the lists that "Show All" and "View" open (owner, 2026-12-25), in the Food & Dairy
// look: a bin on every row, tick boxes with Select All, and one warning that says how many and how
// much. The Admin only; for anyone else, and in the other looks, a list is as it always was.
//
// A list uses three pieces around what it already draws:
//   const del = useListDelete({...});   <DeleteHead>, <DeleteRow>, <ListFooter>

import { DELETE_AT_ONCE, sum, type DeleteResult, type DocumentKind } from '@qi/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useIsAdmin } from '../access.tsx';
import { api, unwrap } from '../api.ts';
import { ConfirmDelete, MessageDialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { errorText } from '../screens/vouchers/shared.tsx';
import { fa } from '../format.ts';
import { useIndustry } from '../industry.tsx';

/** One row, as the warning names it. */
export type Doc = {
  /** What the server knows it by: the number, or a voucher's id. */
  key: string;
  no: string;
  who?: string;
  amount: number;
  cancelled: boolean;
};

const BIN = 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5';

/** What is put right along with it. */
const PUTS_RIGHT: Record<DocumentKind, string> = {
  sale: 'stock and accounts are',
  purchase: 'stock and accounts are',
  PRT: 'stock and accounts are',
  SRT: 'stock and accounts are',
  stockJournal: 'stock is',
  voucher: 'accounts are',
  claim: 'stock and accounts are',
};

export type ListDelete = ReturnType<typeof useListDelete<unknown>>;

export function useListDelete<T>({
  kind,
  noun,
  open,
  rows,
  doc,
  givenTo,
  onDeleted,
}: {
  kind: DocumentKind;
  /** What one of them is called: "bill". */
  noun: string;
  open: boolean;
  /** The rows on show (after the search). */
  rows: T[];
  doc: (row: T) => Doc;
  /** Who gets it on paper, so GST wants its number accounted for. */
  givenTo?: 'customer' | 'supplier';
  /** Some are gone: read the list again, and clear the page if it shows one of them. */
  onDeleted: (keys: string[]) => Promise<void>;
}) {
  const on = useIndustry() === 'food' && useIsAdmin();
  const queryClient = useQueryClient();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [asked, setAsked] = useState<Doc[]>([]);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
  // The list opens with nothing ticked.
  useEffect(() => {
    if (open) return;
    setTicked(new Set());
    setSaid('');
  }, [open]);

  const docs = rows.map(doc);
  // Only what can be seen: a row ticked before a search hid it is not deleted unseen.
  const chosen = docs.filter((d) => ticked.has(d.key));
  const count = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  const toggle = (key: string) =>
    setTicked((was) => {
      const now = new Set(was);
      if (!now.delete(key)) now.add(key);
      return now;
    });
  const all = docs.length > 0 && chosen.length === docs.length;
  const toggleAll = () => setTicked(new Set(all ? [] : docs.map((d) => d.key)));

  const go = async () => {
    // From the highest number down, so the numbers at the end are given out again.
    const keys = [...asked]
      .sort((a, b) => b.no.localeCompare(a.no, 'en', { numeric: true }))
      .map((d) => d.key);
    const done: DeleteResult = { deleted: [], refused: [] };
    let failed = '';
    setSaid('');
    setBusy('Deleting…');
    try {
      for (let i = 0; i < keys.length; i += DELETE_AT_ONCE) {
        if (keys.length > DELETE_AT_ONCE) setBusy(`Deleting ${i} of ${keys.length}…`);
        const r = await unwrap(
          api.api.documents.delete.$post({
            json: { kind, keys: keys.slice(i, i + DELETE_AT_ONCE) },
          }),
        );
        done.deleted.push(...r.deleted);
        done.refused.push(...r.refused);
      }
    } catch (err) {
      failed = errorText(err);
    }
    setBusy('');
    setAsked([]);
    if (done.deleted.length) {
      setLeaving(new Set(done.deleted));
      await new Promise((r) => setTimeout(r, 260)); // the rows slide away first
      setTicked(new Set());
      setSaid(`${count(done.deleted.length)} deleted`);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await onDeleted(done.deleted).catch((err: unknown) => (failed ||= errorText(err)));
      setLeaving(new Set());
    }
    const reasons = [...new Set(done.refused.map((r) => r.reason))];
    if (failed || reasons.length)
      setProblem(
        [
          done.deleted.length ? `${count(done.deleted.length)} deleted.` : '',
          reasons.length ? `Not deleted:\n${reasons.map((r) => `•  ${r}`).join('\n')}` : '',
          failed,
        ]
          .filter(Boolean)
          .join('\n\n'),
      );
  };

  const one = asked.length === 1 ? asked[0]! : null;
  const many = asked.length > 1;
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);
  const allCancelled = asked.every((d) => d.cancelled);
  const warning = [
    one
      ? `${Noun} ${one.no}${one.who ? `, ${one.who}` : ''}, ₹${fa(one.amount)}`
      : `${count(asked.length)}, ₹${fa(sum(asked.map((d) => d.amount)))} in total`,
    [
      `${many ? 'They are' : 'It is'} removed from this list and from every report.`,
      kind === 'claim' &&
        (many
          ? 'Any Sale bills they made are deleted too.'
          : 'The Sale bill it made, if any, is deleted too.'),
      // A cancelled one gave its stock and amounts back when it was cancelled.
      !allCancelled && `${many ? 'Their' : 'Its'} ${PUTS_RIGHT[kind]} corrected.`,
      'This can’t be undone.',
    ]
      .filter(Boolean)
      .join(' '),
    givenTo &&
      (allCancelled
        ? `If ${many ? `a ${givenTo} ever had one of these ${noun}s` : `the ${givenTo} ever had this ${noun}`}, keep it here as Cancelled: GST asks for cancelled numbers too.`
        : `If ${many ? `a ${givenTo} already has one of these ${noun}s` : `the ${givenTo} already has this ${noun}`}, open it and use Cancel instead: GST needs its number kept.`),
  ]
    .filter(Boolean)
    .join('\n\n');

  const popups = (
    <>
      <ConfirmDelete
        open={asked.length > 0}
        title={['Delete', many ? `${asked.length} ${Noun}s` : Noun]}
        text={warning}
        confirmLabel={busy || (many ? `Delete ${asked.length}` : 'Delete')}
        cancelLabel="Keep"
        busy={!!busy}
        onCancel={() => !busy && setAsked([])}
        onConfirm={() => void go()}
      />
      <MessageDialog
        open={!!problem}
        kind="error"
        title={['Not', 'Deleted']}
        text={problem}
        onClose={() => setProblem('')}
      />
    </>
  );

  return {
    on,
    docs,
    ticked,
    toggle,
    all,
    some: chosen.length > 0 && !all,
    toggleAll,
    chosen,
    leaving,
    ask: setAsked,
    said,
    popups,
  };
}

function Tick({
  checked,
  mixed = false,
  label,
  onChange,
}: {
  checked: boolean;
  mixed?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <label className="fd-tick">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = mixed;
        }}
        onChange={onChange}
      />
    </label>
  );
}

/** Around the list's column headings. */
export function DeleteHead({ del, children }: { del: ListDelete; children: ReactNode }) {
  if (!del.on || !del.docs.length) return children;
  return (
    <div className="fd-del head">
      <Tick checked={del.all} mixed={del.some} label="Select all" onChange={del.toggleAll} />
      {children}
      <span className="bin" aria-hidden="true">
        Delete
      </span>
    </div>
  );
}

/** Around one row. */
export function DeleteRow({
  del,
  doc,
  children,
}: {
  del: ListDelete;
  doc: Doc;
  children: ReactNode;
}) {
  if (!del.on) return children;
  return (
    <div
      className="fd-del"
      data-ticked={del.ticked.has(doc.key) || undefined}
      data-leaving={del.leaving.has(doc.key) || undefined}
    >
      <Tick
        checked={del.ticked.has(doc.key)}
        label={`Select ${doc.no}`}
        onChange={() => del.toggle(doc.key)}
      />
      {children}
      <button
        type="button"
        className="bin"
        title={`Delete ${doc.no}`}
        aria-label={`Delete ${doc.no}`}
        onClick={() => del.ask([doc])}
      >
        <Icon d={BIN} size={19} />
      </button>
    </div>
  );
}

/** The list's bottom bar: what is ticked and its Delete, then Close. Holds the popups too. */
export function ListFooter({ del, onClose }: { del: ListDelete; onClose: () => void }) {
  const n = del.chosen.length;
  return (
    <div className="flex items-center justify-end gap-2.5 border-t border-border px-[26px] py-3 max-sm:px-4">
      {del.on && (
        <>
          <span role="status" className="mr-auto min-w-0 text-sm text-muted-foreground">
            {n ? (
              <>
                <b className="font-semibold text-foreground">{n} selected</b>
                <span className="font-mono"> · ₹{fa(sum(del.chosen.map((d) => d.amount)))}</span>
              </>
            ) : (
              del.said || (del.docs.length > 1 && 'Tick the ones to delete together.')
            )}
          </span>
          {n > 0 && (
            <button
              type="button"
              onClick={() => del.ask(del.chosen)}
              className="flex h-11 flex-none cursor-pointer items-center gap-2 bg-destructive px-[18px] text-sm font-semibold text-card"
            >
              <Icon d={BIN} size={18} />
              Delete {n}
            </button>
          )}
          {del.popups}
        </>
      )}
      <button
        type="button"
        onClick={onClose}
        className="flex h-11 flex-none cursor-pointer items-center border-[1.5px] border-foreground px-[18px] text-sm font-semibold"
      >
        Close
      </button>
    </div>
  );
}
