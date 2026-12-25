// The Debit and Credit Notes' working parts, shared by every look of the page (split out of
// NoteTab.tsx on 2026-12-24, unchanged): the note being typed, its total, Save, reopening and
// cancelling, and the popups. The layouts are NoteTab.tsx (the usual one) and food/FoodNote.tsx.
// A change here reaches both.
//
// The two are mirror images (accounting_vouchers_page.dart:1652-2252):
//   Debit Note:  Dr the party (Sundry Creditors) for the total, with the reason as its narration;
//                Cr each entry ledger.
//   Credit Note: Dr each entry ledger; Cr the party (Sundry Debtors) for the total, with the reason.
// The party list is that group and its sub groups, or every ledger if they have none. Reopening
// a note brings its reason back (MDA didn't: Q-46). No GST or stock effect.

import {
  CN_REASONS,
  CREDITORS_GROUP,
  DEBTORS_GROUP,
  DN_REASONS,
  amountProblem,
  cancelConfirm,
  creditNoteDraft,
  debitNoteDraft,
  parseAmount,
  sumRaw,
  voucherMessages as vm,
} from '@qi/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, unwrap } from '../../api.ts';
import { ConfirmDelete, MessageDialog } from '../../components/Dialog.tsx';
import { fa } from '../../format.ts';
import { VoucherList } from './lists.tsx';
import { PrintVoucher } from './print.tsx';
import {
  defaultVoucherDate,
  errorText,
  fetchLines,
  fetchList,
  fetchNextNo,
  numberTaken,
  ofGroup,
  useVoucherData,
  type Message,
  type VoucherRow,
} from './shared.tsx';

export type Kind = 'debit' | 'credit';
type Item = { key: number; ledger: string; amount: string };
type Form = {
  date: string;
  vchrNo: string;
  party: string;
  ref: string;
  reason: string;
  narration: string;
  items: Item[];
  editId: string | null;
};
type Errors = {
  party?: string;
  reason?: string;
  items: Record<number, { ledger?: string; amount?: string }>;
};

let nextKey = 1;
const item = (ledger = '', amount = ''): Item => ({ key: nextKey++, ledger, amount });

/** Everything a Debit or Credit Note page does apart from its layout; null while it loads. */
export function useNote(kind: Kind) {
  const debit = kind === 'debit';
  const word = debit ? 'Debit Note' : 'Credit Note';
  const type = debit ? 'DRN' : 'CRN';
  const queryClient = useQueryClient();
  const { me, ledgers, groups, ready } = useVoucherData();

  const blank = (vchrNo = ''): Form => ({
    date: defaultVoucherDate(me?.fyFrom, me?.fyTo),
    vchrNo,
    party: '',
    ref: '',
    reason: '',
    narration: '',
    items: [item()],
    editId: null,
  });
  const [form, setForm] = useState<Form | null>(null);
  // A cancelled voucher is shown for reference only: no Save until Clear.
  const [shownCancelled, setShownCancelled] = useState(false);
  const [errors, setErrors] = useState<Errors>({ items: {} });
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<VoucherRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    if (!me || form) return;
    // The page always opens fresh (owner, 2026-12-25).
    void fetchNextNo(type).then((no) => setForm(blank(no)));
  }, [me]);

  if (!ready || !form) return null;

  // A debit note is raised against a supplier, a credit note for a customer; every ledger if
  // that group has none yet.
  const grouped = ofGroup(ledgers!, debit ? CREDITORS_GROUP : DEBTORS_GROUP, groups);
  const parties = grouped.length ? grouped : ledgers!;
  const reasons = debit ? DN_REASONS : CN_REASONS;
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f!, ...patch }));
  const setItem = (key: number, patch: Partial<Item>) =>
    setForm((f) => ({
      ...f!,
      items: f!.items.map((i) => (i.key === key ? { ...i, ...patch } : i)),
    }));
  const inEdit = !!form.editId;
  const total = sumRaw(form.items.map((i) => parseAmount(i.amount)));

  const clear = async () => {
    setShownCancelled(false);
    const no = await fetchNextNo(type);
    setErrors({ items: {} });
    setForm(blank(no));
    setTimeout(() => document.getElementById('nt-date')?.focus(), 0);
  };

  const validate = () => {
    const e: Errors = { items: {} };
    if (!form.party) e.party = vm.selectParty;
    if (!form.reason) e.reason = vm.selectReason;
    for (const i of form.items) {
      const ie: { ledger?: string; amount?: string } = {};
      if (!i.ledger) ie.ledger = vm.selectLedger;
      const a = amountProblem(i.amount, vm.invalid);
      if (a) ie.amount = a;
      if (ie.ledger || ie.amount) e.items[i.key] = ie;
    }
    setErrors(e);
    return !e.party && !e.reason && Object.keys(e.items).length === 0;
  };

  const fail = (err: unknown) =>
    setMessage({ kind: 'error', title: [word, 'Error'], text: errorText(err) });

  const save = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      const entries = form.items.map((i) => ({ accCode: i.ledger, amount: parseAmount(i.amount) }));
      const d = (debit ? debitNoteDraft : creditNoteDraft)(
        form.party,
        form.reason,
        entries,
        form.vchrNo,
      );
      const common = {
        date: form.date,
        partyCode: form.party,
        refNo: form.ref.trim(),
        narration: form.narration.trim(),
        lines: d.lines,
      };
      if (inEdit) {
        await unwrap(
          api.api.vouchers[':id'].$put({
            param: { id: form.editId! },
            json: { ...common, bills: d.bills },
          }),
        );
      } else {
        await unwrap(
          api.api.vouchers.$post({
            json: { ...common, vchrType: type, vchrNo: form.vchrNo, bills: d.bills },
          }),
        );
      }
      setMessage({
        kind: 'ok',
        title: [word, inEdit ? 'Updated' : 'Saved'],
        text: inEdit ? vm.updated(word, form.vchrNo) : vm.saved(word, form.vchrNo),
      });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await clear();
    } catch (err) {
      fail(err);
      // The number was taken meanwhile (another user or tab): take the next free one, so the
      // message's "Save again" works.
      if (!inEdit && numberTaken(err)) {
        const vchrNo = await fetchNextNo(type).catch(() => '');
        if (vchrNo) setForm((f) => (f ? { ...f, vchrNo } : f));
      }
    }
    setBusy(false);
  };

  const doCancel = async () => {
    if (!form.editId) return;
    setBusy(true);
    try {
      await unwrap(api.api.vouchers[':id'].cancel.$post({ param: { id: form.editId } }));
      setMessage({ kind: 'ok', title: [word, 'Cancelled'], text: vm.cancelled(word, form.vchrNo) });
      await clear();
    } catch (err) {
      fail(err);
    }
    setConfirm(false);
    setBusy(false);
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; only its number moves up when the last one is gone. */
  const afterDelete = async (gone: string[]) => {
    const rows = await fetchList([type]);
    const saved = !!form.editId || shownCancelled;
    const shown = saved && list?.some((r) => r.vchrNo === form.vchrNo && gone.includes(r.id));
    setList((was) => (was ? rows : was));
    if (shown) return clear();
    if (saved) return;
    const vchrNo = await fetchNextNo(type);
    setForm((x) => (x ? { ...x, vchrNo } : x));
  };

  /** Opens a note (`_loadVoucher`): its entry lines (the side opposite the party), the party,
   *  ref, narration and the reason (posted on the party's line; MDA lost it: Q-46). */
  const open = async (row: VoucherRow) => {
    setList(null);
    const rows = await fetchLines(row.id);
    const known = (code: string, list: { accCode: string }[]) =>
      list.some((l) => l.accCode === code) ? code : '';
    const items = rows
      .filter((r) => (debit ? r.cr > 0 : r.dr > 0))
      .map((r) => item(known(r.accCode, ledgers!), fa(debit ? r.cr : r.dr)));
    const posted = rows.find((r) => r.accCode === row.partyCode && r.narration)?.narration ?? '';
    const reason = (reasons as readonly string[]).includes(posted) ? posted : '';
    setErrors({ items: {} });
    setShownCancelled(row.status === 'Cancelled');
    setForm({
      date: row.vchrDate,
      vchrNo: row.vchrNo,
      party: known(row.partyCode ?? '', parties),
      ref: row.refNo,
      reason,
      narration: row.narration,
      items: items.length ? items : [item()],
      editId: row.status === 'Cancelled' ? null : row.id,
    });
  };

  const view = async () => {
    try {
      setList(await fetchList([type]));
    } catch (err) {
      fail(err);
    }
  };
  const addItem = () => set({ items: [...form.items, item()] });
  const removeItem = (key: number) => set({ items: form.items.filter((x) => x.key !== key) });

  return {
    debit,
    word,
    /** The group a new party is created under. */
    under: debit ? CREDITORS_GROUP : DEBTORS_GROUP,
    fyFrom: me!.fyFrom,
    fyTo: me!.fyTo,
    ledgers: ledgers!,
    parties,
    reasons,
    form,
    set,
    setItem,
    addItem,
    removeItem,
    errors,
    setErrors,
    busy,
    inEdit,
    shownCancelled,
    total,
    clear,
    save,
    view,
    open,
    afterDelete,
    fail,
    doCancel,
    list,
    setList,
    confirm,
    setConfirm,
    printing,
    setPrinting,
    message,
    setMessage,
  };
}
export type Note = NonNullable<ReturnType<typeof useNote>>;

/** The popups every Debit or Credit Note page opens: print, the list, cancel, messages. */
export function NotePopups({ s }: { s: Note }) {
  const { debit, word, form, busy, open, fail, doCancel, list, setList, confirm, setConfirm } = s;
  const { printing, setPrinting, message, setMessage } = s;
  return (
    <>
      <PrintVoucher
        kind={debit ? 'debit' : 'credit'}
        open={printing}
        defaultNo={form.vchrNo}
        onDone={() => setPrinting(false)}
      />
      <VoucherList
        title={debit ? ['Debit', 'Notes'] : ['Credit', 'Notes']}
        givenTo={debit ? 'supplier' : 'customer'}
        open={!!list}
        rows={list ?? []}
        onPick={(r) => void open(r).catch(fail)}
        onClose={() => setList(null)}
        onDeleted={s.afterDelete}
      />
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Voucher']}
        text={cancelConfirm(`${word.toLowerCase()} ${form.vchrNo}`)}
        confirmLabel="Cancel voucher"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void doCancel()}
        busy={busy}
      />
      <MessageDialog
        open={!!message}
        kind={message?.kind}
        title={message?.title ?? [word, '']}
        text={message?.text ?? ''}
        onClose={() => setMessage(null)}
      />
    </>
  );
}
