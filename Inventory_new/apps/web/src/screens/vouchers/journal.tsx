// The Journal Voucher's working parts, shared by every look of the page (split out of
// JournalTab.tsx on 2026-12-24, unchanged): the voucher being typed, its totals, Save, reopening
// and cancelling, and the popups. The layouts are JournalTab.tsx (the usual one) and
// food/FoodJournal.tsx. A change here reaches both.
//
// Free Dr/Cr lines over any ledger, at least two (accounting_vouchers_page.dart:1335-1651); Add
// Entry adds a Dr line; the running totals show "Balanced ✓" or the difference. Save is refused
// while it doesn't balance. No party, no bill reference. Print shows every line (MDA's Print said
// "arrives with the report module"; built 2026-11-14).

import {
  amountProblem,
  cancelConfirm,
  journalDraft,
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
  useVoucherData,
  type Message,
  type VoucherRow,
} from './shared.tsx';

export type Line = { key: number; ledger: string; debit: boolean; amount: string };
type Form = {
  date: string;
  vchrNo: string;
  narration: string;
  lines: Line[];
  editId: string | null;
};
type LineErrors = Record<number, { ledger?: string; amount?: string }>;

let nextKey = 1;
const line = (debit: boolean, ledger = '', amount = ''): Line => ({
  key: nextKey++,
  ledger,
  debit,
  amount,
});
/** A fresh journal starts with one Dr and one Cr line. */
const twoLines = () => [line(true), line(false)];

/** Everything a Journal Voucher page does apart from its layout; null while it loads. */
export function useJournal() {
  const queryClient = useQueryClient();
  const { me, ledgers, ready } = useVoucherData();

  const blank = (vchrNo = ''): Form => ({
    date: defaultVoucherDate(me?.fyFrom, me?.fyTo),
    vchrNo,
    narration: '',
    lines: twoLines(),
    editId: null,
  });
  const [form, setForm] = useState<Form | null>(null);
  // A cancelled voucher is shown for reference only: no Save until Clear.
  const [shownCancelled, setShownCancelled] = useState(false);
  const [errors, setErrors] = useState<LineErrors>({});
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<VoucherRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    if (!me || form) return;
    // The page always opens fresh (owner, 2026-12-25).
    void fetchNextNo('JNL').then((no) => setForm(blank(no)));
  }, [me]);

  if (!ready || !form) return null;

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f!, ...patch }));
  const setLine = (key: number, patch: Partial<Line>) =>
    setForm((f) => ({
      ...f!,
      lines: f!.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    }));
  const inEdit = !!form.editId;
  const totalDr = sumRaw(form.lines.filter((l) => l.debit).map((l) => parseAmount(l.amount)));
  const totalCr = sumRaw(form.lines.filter((l) => !l.debit).map((l) => parseAmount(l.amount)));
  const balanced = Math.abs(totalDr - totalCr) < 0.001;

  const clear = async () => {
    setShownCancelled(false);
    const no = await fetchNextNo('JNL');
    setErrors({});
    setForm(blank(no));
    setTimeout(() => document.getElementById('jv-date')?.focus(), 0);
  };

  const validate = () => {
    const e: LineErrors = {};
    for (const l of form.lines) {
      const le: { ledger?: string; amount?: string } = {};
      if (!l.ledger) le.ledger = vm.selectLedger;
      const a = amountProblem(l.amount, vm.invalid);
      if (a) le.amount = a;
      if (le.ledger || le.amount) e[l.key] = le;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const fail = (err: unknown) =>
    setMessage({ kind: 'error', title: ['Journal', 'Error'], text: errorText(err) });

  const save = async () => {
    if (!validate()) return;
    if (!balanced) {
      return setMessage({
        kind: 'error',
        title: ['Journal', 'Error'],
        text: vm.notBalanced(fa(Math.abs(totalDr - totalCr))),
      });
    }
    setBusy(true);
    try {
      const d = journalDraft(
        form.lines.map((l) => ({
          accCode: l.ledger,
          debit: l.debit,
          amount: parseAmount(l.amount),
        })),
      );
      const common = { date: form.date, narration: form.narration.trim(), lines: d.lines };
      if (inEdit) {
        await unwrap(api.api.vouchers[':id'].$put({ param: { id: form.editId! }, json: common }));
      } else {
        await unwrap(
          api.api.vouchers.$post({ json: { ...common, vchrType: 'JNL', vchrNo: form.vchrNo } }),
        );
      }
      setMessage({
        kind: 'ok',
        title: ['Journal', inEdit ? 'Updated' : 'Saved'],
        text: inEdit ? vm.updated('Journal', form.vchrNo) : vm.saved('Journal', form.vchrNo),
      });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await clear();
    } catch (err) {
      fail(err);
      // The number was taken meanwhile (another user or tab): take the next free one, so the
      // message's "Save again" works.
      if (!inEdit && numberTaken(err)) {
        const vchrNo = await fetchNextNo('JNL').catch(() => '');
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
      setMessage({
        kind: 'ok',
        title: ['Journal', 'Cancelled'],
        text: vm.cancelled('Journal', form.vchrNo),
      });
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
    const rows = await fetchList(['JNL']);
    const saved = !!form.editId || shownCancelled;
    const shown = saved && list?.some((r) => r.vchrNo === form.vchrNo && gone.includes(r.id));
    setList((was) => (was ? rows : was));
    if (shown) return clear();
    if (saved) return;
    const vchrNo = await fetchNextNo('JNL');
    setForm((x) => (x ? { ...x, vchrNo } : x));
  };

  const open = async (row: VoucherRow) => {
    setList(null);
    const rows = await fetchLines(row.id);
    const known = (code: string) => (ledgers!.some((l) => l.accCode === code) ? code : '');
    const lines = rows.map((r) => line(r.dr > 0, known(r.accCode), fa(r.dr > 0 ? r.dr : r.cr)));
    while (lines.length < 2) lines.push(line(lines.length === 0));
    setErrors({});
    setShownCancelled(row.status === 'Cancelled');
    setForm({
      date: row.vchrDate,
      vchrNo: row.vchrNo,
      narration: row.narration,
      lines,
      editId: row.status === 'Cancelled' ? null : row.id,
    });
  };

  const view = async () => {
    try {
      setList(await fetchList(['JNL']));
    } catch (err) {
      fail(err);
    }
  };
  const addEntry = () => set({ lines: [...form.lines, line(true)] });
  const removeEntry = (key: number) => set({ lines: form.lines.filter((x) => x.key !== key) });

  return {
    fyFrom: me!.fyFrom,
    fyTo: me!.fyTo,
    ledgers: ledgers!,
    form,
    set,
    setLine,
    addEntry,
    removeEntry,
    errors,
    busy,
    inEdit,
    shownCancelled,
    totalDr,
    totalCr,
    balanced,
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
export type Journal = NonNullable<ReturnType<typeof useJournal>>;

/** The popups every Journal Voucher page opens: print, the list, cancel, messages. */
export function JournalPopups({ s }: { s: Journal }) {
  const { form, busy, open, fail, doCancel, list, setList, confirm, setConfirm } = s;
  const { printing, setPrinting, message, setMessage } = s;
  return (
    <>
      <PrintVoucher
        kind="journal"
        open={printing}
        defaultNo={form.vchrNo}
        onDone={() => setPrinting(false)}
      />
      <VoucherList
        title={['Journal', 'Vouchers']}
        open={!!list}
        rows={list ?? []}
        onPick={(r) => void open(r).catch(fail)}
        onClose={() => setList(null)}
        onDeleted={s.afterDelete}
      />
      <ConfirmDelete
        open={confirm}
        title={['Cancel', 'Voucher']}
        text={cancelConfirm(`journal voucher ${form.vchrNo}`)}
        confirmLabel="Cancel voucher"
        cancelLabel="Keep it"
        onCancel={() => setConfirm(false)}
        onConfirm={() => void doCancel()}
        busy={busy}
      />
      <MessageDialog
        open={!!message}
        kind={message?.kind}
        title={message?.title ?? ['Journal', '']}
        text={message?.text ?? ''}
        onClose={() => setMessage(null)}
      />
    </>
  );
}
