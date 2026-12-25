// Receipt and Payment's working parts, shared by every look of the page (split out of
// CashBankTab.tsx on 2026-12-24): the voucher being typed, Save, reopening and cancelling, and the
// popups. The layouts are CashBankTab.tsx (the usual one) and food/FoodCashBank.tsx. A change here
// reaches both.
//
// The two are mirror images (accounting_vouchers_page.dart:430-720, 1053-1334):
//   Receipt: Dr the Cash (A003) or Bank (A002) account, Cr "Received From" (any ledger).
//   Payment: Dr "Paid To" (any ledger), Cr the Cash or Bank account.
// Cash/Bank is chosen first (RCP/BNK or PAY/BPAY, each its own number series) and can't be
// switched once a voucher is opened for editing. Remove cancels the voucher (it stays in the
// books, marked). A cancelled voucher opens with its details shown but not for editing.
//
// The Food & Dairy page adds any number of entries (a party, its amount and narration) and saves
// them under one number (owner, 2026-12-24). The usual page has the entry boxes alone, so its
// voucher always has one party.

import {
  BANK_GROUP,
  CASH_GROUP,
  amountProblem,
  cancelConfirm,
  cashBankDraft,
  parseAmount,
  sum,
  voucherMessages as vm,
} from '@qi/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, unwrap } from '../../api.ts';
import { ConfirmDelete, MessageDialog } from '../../components/Dialog.tsx';
import { fa } from '../../format.ts';
import { CashBankList } from './lists.tsx';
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

export type Kind = 'receipt' | 'payment';
/** One party of the voucher (Cr on a receipt, Dr on a payment). */
export type Entry = { party: string; amount: string; narration: string };
type Form = {
  bank: boolean;
  date: string;
  vchrNo: string;
  /** The cash/bank account (Dr on a receipt, Cr on a payment). */
  account: string;
  ref: string;
  /** The entry boxes. */
  entry: Entry;
  /** The entries added so far. */
  rows: Entry[];
  /** The added entry open in the boxes, null for a new one. */
  line: number | null;
  editId: string | null;
};
type Errors = { account?: string; party?: string; amount?: string };

const blankEntry = (): Entry => ({ party: '', amount: '', narration: '' });

/** The voucher's entries as Save would write them: the added ones with what's in the boxes. */
function entriesOf({ rows, line, entry }: Form): Entry[] {
  if (line !== null) return rows.map((r, i) => (i === line ? entry : r));
  const typed = !!(entry.party || entry.amount.trim() || entry.narration.trim());
  return typed || !rows.length ? [...rows, entry] : rows;
}

/** Everything a Receipt or Payment page does apart from its layout; null while it loads. */
export function useCashBank(kind: Kind, { many = false }: { many?: boolean } = {}) {
  const receipt = kind === 'receipt';
  const word = receipt ? 'Receipt' : 'Payment';
  const typeOf = (bank: boolean) => (receipt ? (bank ? 'BNK' : 'RCP') : bank ? 'BPAY' : 'PAY');
  const queryClient = useQueryClient();
  const { me, ledgers, groups, ready } = useVoucherData();

  const blank = (): Form => ({
    bank: false,
    date: defaultVoucherDate(me?.fyFrom, me?.fyTo),
    vchrNo: '',
    account: '',
    ref: '',
    entry: blankEntry(),
    rows: [],
    line: null,
    editId: null,
  });
  const [form, setForm] = useState<Form | null>(null);
  // A cancelled voucher is shown for reference only: no Save until Clear.
  const [shownCancelled, setShownCancelled] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<VoucherRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  // The page always opens fresh, with the next cash number (owner, 2026-12-25).
  useEffect(() => {
    if (!me || form) return;
    void fetchNextNo(typeOf(false)).then((vchrNo) => setForm({ ...blank(), vchrNo }));
  }, [me]);

  if (!ready || !form) return null;

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f!, ...patch }));
  /** Types in an entry box; the box's own complaint goes. */
  const setEntry = (patch: Partial<Entry>) => {
    setForm((f) => ({ ...f!, entry: { ...f!.entry, ...patch } }));
    setErrors((x) => ({
      ...x,
      ...('party' in patch ? { party: undefined } : {}),
      ...('amount' in patch ? { amount: undefined } : {}),
    }));
  };
  const setAccount = (account: string) => {
    set({ account });
    setErrors((x) => ({ ...x, account: undefined }));
  };
  const accounts = ofGroup(ledgers!, form.bank ? BANK_GROUP : CASH_GROUP, groups);
  const inEdit = !!form.editId;
  /** Cash moves no cheque, so a cash receipt or payment has no reference box. */
  const showRef = form.bank;
  const entries = entriesOf(form);

  const clearForm = async () => {
    setShownCancelled(false);
    const vchrNo = await fetchNextNo(typeOf(false));
    setErrors({});
    setForm({ ...blank(), vchrNo });
    setTimeout(() => document.getElementById('cb-date')?.focus(), 0);
  };

  const switchType = async (toBank: boolean) => {
    if (toBank === form.bank || inEdit) return;
    const vchrNo = await fetchNextNo(typeOf(toBank));
    set({ bank: toBank, account: '', vchrNo });
  };

  const entryErrors = (): Errors => {
    const e: Errors = {};
    if (!form.entry.party) e.party = vm.selectParty;
    const a = amountProblem(form.entry.amount, vm.validAmount);
    if (a) e.amount = a;
    return e;
  };

  /** Every check at once, as MDA's form validator shows them. Entries already added were checked
   *  then; the boxes count while they hold one. */
  const validate = () => {
    const e: Errors = entries.includes(form.entry) ? entryErrors() : {};
    if (!form.account) e.account = vm.selectAccount;
    setErrors(e);
    return !e.account && !e.party && !e.amount;
  };

  const focusParty = () => setTimeout(() => document.getElementById('cb-party')?.focus(), 0);
  /** Add, or Update while an added entry is open: what's in the boxes goes to the list. */
  const addEntry = () => {
    const e = entryErrors();
    setErrors(e);
    if (e.party || e.amount) {
      document.getElementById(e.party ? 'cb-party' : 'cb-amount')?.focus();
      return;
    }
    set({ rows: entriesOf(form), entry: blankEntry(), line: null });
    focusParty();
  };
  /** Opens an added entry in the boxes. */
  const editEntry = (i: number) => {
    set({ entry: form.rows[i]!, line: i });
    setErrors({});
    focusParty();
  };
  const removeEntry = (i: number) => {
    const rows = form.rows.filter((_, k) => k !== i);
    // The one open in the boxes goes with them; one further down moves up with its row.
    if (form.line === i) set({ rows, line: null, entry: blankEntry() });
    else set({ rows, line: form.line !== null && form.line > i ? form.line - 1 : form.line });
  };

  const fail = (err: unknown) =>
    setMessage({ kind: 'error', title: [word, 'Error'], text: errorText(err) });

  const save = async () => {
    if (!validate()) return;
    setBusy(true);
    try {
      const d = cashBankDraft(
        receipt,
        form.bank,
        form.account,
        entries.map((r) => ({
          accCode: r.party,
          amount: parseAmount(r.amount),
          narration: r.narration.trim(),
        })),
        form.vchrNo,
      );
      const common = {
        date: form.date,
        partyCode: d.partyCode,
        // A number typed under Bank before switching to Cash isn't saved with it.
        refNo: showRef ? form.ref.trim() : '',
        narration: d.narration,
        lines: d.lines,
      };
      if (inEdit) {
        await unwrap(
          api.api.vouchers[':id'].$put({
            param: { id: form.editId! },
            json: { ...common, bills: d.bills },
          }),
        );
        setMessage({ kind: 'ok', title: [word, 'Updated'], text: vm.updated(word, form.vchrNo) });
      } else {
        await unwrap(
          api.api.vouchers.$post({
            json: { ...common, vchrType: d.vchrType, vchrNo: form.vchrNo, bills: d.bills },
          }),
        );
        setMessage({ kind: 'ok', title: [word, 'Saved'], text: vm.saved(word, form.vchrNo) });
      }
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await clearForm();
    } catch (err) {
      fail(err);
      // The number was taken meanwhile (another user or tab): take the next free one of the same
      // kind, so the message's "Save again" works.
      if (!inEdit && numberTaken(err)) {
        const vchrNo = await fetchNextNo(typeOf(form.bank)).catch(() => '');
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
      await clearForm();
    } catch (err) {
      fail(err);
    }
    setConfirm(false);
    setBusy(false);
  };

  const view = async () => {
    try {
      setList(await fetchList(receipt ? ['RCP', 'BNK'] : ['PAY', 'BPAY']));
    } catch (err) {
      fail(err);
    }
  };

  /** After a Delete in the list: the list again, and a fresh page if it showed one of them. A new
   *  one being typed stays; only its number moves up when the last one is gone. */
  const afterDelete = async (gone: string[]) => {
    const rows = await fetchList(receipt ? ['RCP', 'BNK'] : ['PAY', 'BPAY']);
    const saved = !!form.editId || shownCancelled;
    const shown = saved && list?.some((r) => r.vchrNo === form.vchrNo && gone.includes(r.id));
    setList((was) => (was ? rows : was));
    if (shown) return clearForm();
    if (saved) return;
    const vchrNo = await fetchNextNo(typeOf(form.bank));
    setForm((x) => (x ? { ...x, vchrNo } : x));
  };

  /** Opens a voucher (`_loadRow`): the account must be in the cash/bank list of its type, the
   *  party in all ledgers; a cancelled one opens without its id, so it can't be edited. */
  const open = async (row: VoucherRow) => {
    setList(null);
    const lines = await fetchLines(row.id);
    const bank = row.vchrType === typeOf(true);
    const inList = (code: string | undefined, list: { accCode: string }[]) =>
      code && list.some((l) => l.accCode === code) ? code : '';
    const cash = lines.find((l) => (receipt ? l.dr : l.cr) > 0)?.accCode;
    const parties = lines.filter((l) => (receipt ? l.cr : l.dr) > 0);
    const several = parties.length > 1;
    const cancelled = row.status === 'Cancelled';
    const one: Entry = {
      party: inList(parties[0]?.accCode, ledgers!),
      amount: fa(row.netAmount),
      narration: row.narration,
    };
    // The page with room for one party shows the others' total but can't save it back.
    const tooMany = several && !many;
    setErrors({});
    setShownCancelled(cancelled || tooMany);
    setForm({
      bank,
      date: row.vchrDate,
      vchrNo: row.vchrNo,
      account: inList(cash, ofGroup(ledgers!, bank ? BANK_GROUP : CASH_GROUP, groups)),
      ref: row.refNo,
      // One entry opens in the boxes, ready to change; several open as the list.
      ...(several && many
        ? {
            entry: blankEntry(),
            rows: parties.map((l) => ({
              party: inList(l.accCode, ledgers!),
              amount: fa(receipt ? l.cr : l.dr),
              narration: l.narration ?? '',
            })),
            line: null,
          }
        : { entry: one, rows: [one], line: 0 }),
      editId: cancelled ? null : row.id,
    });
    if (tooMany)
      setMessage({
        kind: 'error',
        title: [word, 'Entries'],
        text: vm.manyParties(word, row.vchrNo, parties.length),
      });
  };

  return {
    kind,
    receipt,
    word,
    fyFrom: me!.fyFrom,
    fyTo: me!.fyTo,
    ledgers: ledgers!,
    accounts,
    form,
    set,
    setEntry,
    setAccount,
    errors,
    busy,
    inEdit,
    shownCancelled,
    showRef,
    /** The entries' total, the one in the boxes included. */
    total: sum(entries.map((r) => parseAmount(r.amount))),
    clearForm,
    switchType,
    addEntry,
    editEntry,
    removeEntry,
    save,
    doCancel,
    view,
    open,
    afterDelete,
    fail,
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
export type CashBank = NonNullable<ReturnType<typeof useCashBank>>;

/** The popups every Receipt or Payment page opens: the list, cancel, print, messages. */
export function CashBankPopups({ s }: { s: CashBank }) {
  const { kind, word, form, busy, open, fail, doCancel, list, setList, confirm, setConfirm } = s;
  const { printing, setPrinting, message, setMessage } = s;
  return (
    <>
      <CashBankList
        kind={kind}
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
      <PrintVoucher
        kind={kind}
        open={printing}
        defaultNo={form.vchrNo}
        onDone={() => setPrinting(false)}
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
