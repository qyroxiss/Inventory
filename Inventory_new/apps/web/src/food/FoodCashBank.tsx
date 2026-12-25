// Receipt and Payment in the Food & Dairy look: Cash or Bank and its account once, then any number
// of entries, each a party with its amount and narration. Add puts the entry in the list under it;
// Save writes them all under one voucher number (owner, 2026-12-24). One entry can be saved
// straight away, without Add. What the page does is in screens/vouchers/cashBank.tsx.

import { BANK_GROUP, CASH_GROUP, parseAmount, voucherMessages as vm } from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { NewLedgerButton } from '../components/NewLedger.tsx';
import { faIN } from '../format.ts';
import { inputClass } from '../components/master.tsx';
import { Chip } from '../screens/transactions/shared.tsx';
import { CashBankPopups, useCashBank, type Kind } from '../screens/vouchers/cashBank.tsx';
import { AmountBox, DateBox, Select, ledgerOptions } from '../screens/vouchers/shared.tsx';
import { Field, LineButton, Shown, useNewestInView } from './bill.tsx';
import { Bad, FoodVoucherPage, VoucherBar } from './voucher.tsx';

export function FoodCashBank({ kind }: { kind: Kind }) {
  const s = useCashBank(kind, { many: true });
  const grid = useNewestInView(s?.form.rows.length ?? 0);
  if (!s)
    return (
      <FoodVoucherPage tab={kind}>
        <Waiting className="m-auto py-16" />
      </FoodVoucherPage>
    );
  const { receipt, word, form, set, setEntry, accounts, errors, inEdit } = s;
  const { entry, rows, line } = form;
  const from = receipt ? 'Received From' : 'Paid To';
  const nameOf = (code: string) => s.ledgers.find((l) => l.accCode === code)?.accName ?? code;

  const type = (bank: boolean) => (
    <button
      type="button"
      role="radio"
      aria-checked={form.bank === bank}
      // A saved voucher keeps its type: each has its own numbers.
      disabled={inEdit && form.bank !== bank}
      onClick={() => void s.switchType(bank)}
      className="fd-pick disabled:cursor-not-allowed disabled:opacity-50"
    >
      {bank ? `Bank ${word}` : `Cash ${word}`}
    </button>
  );

  return (
    <>
      <FoodVoucherPage
        tab={kind}
        editing={inEdit ? form.vchrNo : null}
        cancelled={s.shownCancelled ? form.vchrNo : null}
      >
        <div className="fd-row top">
          <Field label="Type" required flex="2 1 300px">
            <div role="radiogroup" aria-label="Type" className="flex gap-2">
              {type(false)}
              {type(true)}
            </div>
          </Field>
          <Field label="Voucher No" flex="1 1 130px">
            <Shown text={form.vchrNo || '…'} className="font-mono font-medium" />
          </Field>
          <Field id="cb-date" label="Date" required flex="1 1 146px">
            <DateBox
              id="cb-date"
              value={form.date}
              min={s.fyFrom}
              max={s.fyTo}
              onChange={(date) => set({ date })}
            />
          </Field>
        </div>
        <div className="fd-row top">
          <Field
            id="cb-account"
            label={receipt ? 'Account (Dr)' : 'Account (Cr)'}
            required
            flex="2 1 300px"
          >
            <div className="flex gap-1.5">
              <div className="min-w-0 flex-1">
                <Select
                  id="cb-account"
                  value={form.account}
                  options={ledgerOptions(accounts, form.account)}
                  placeholder={accounts.length ? vm.selectAccount : vm.noAccounts(form.bank)}
                  error={errors.account}
                  onChange={s.setAccount}
                />
              </div>
              <NewLedgerButton
                tall
                under={form.bank ? BANK_GROUP : CASH_GROUP}
                onCreated={s.setAccount}
              />
            </div>
            <Bad text={errors.account} />
          </Field>
          {/* No cheque on a cash receipt or payment. */}
          {s.showRef && (
            <Field
              id="cb-ref"
              label={receipt ? 'Reference No' : 'Cheque / Ref No'}
              flex="1.3 1 220px"
            >
              <input
                id="cb-ref"
                value={form.ref}
                placeholder={receipt ? 'Cheque / NEFT / UTR' : 'Cheque or reference'}
                autoComplete="off"
                onChange={(e) => set({ ref: e.target.value })}
                className={inputClass()}
              />
            </Field>
          )}
        </div>

        <section aria-label="Entries" className="flex flex-1 flex-col gap-2.5">
          <div className="fd-entry">
            <div className="fd-row top">
              <Field
                id="cb-party"
                label={receipt ? 'Received From (Cr)' : 'Paid To (Dr)'}
                required
                flex="3 1 260px"
              >
                <div className="flex gap-1.5">
                  <div className="min-w-0 flex-1">
                    <Select
                      id="cb-party"
                      value={entry.party}
                      options={ledgerOptions(s.ledgers, entry.party)}
                      placeholder="Select party / account"
                      error={errors.party}
                      onChange={(party) => setEntry({ party })}
                    />
                  </div>
                  <NewLedgerButton tall onCreated={(code) => setEntry({ party: code })} />
                </div>
                <Bad text={errors.party} />
              </Field>
              <div
                className="flex min-w-0 flex-[1_1_160px]"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  document.getElementById('cb-narration')?.focus();
                }}
              >
                <Field id="cb-amount" label="Amount (₹)" required flex="1">
                  <AmountBox
                    id="cb-amount"
                    value={entry.amount}
                    error={errors.amount}
                    onChange={(amount) => setEntry({ amount })}
                  />
                  <Bad text={errors.amount} />
                </Field>
              </div>
            </div>
            <Field id="cb-narration" label="Narration">
              <textarea
                id="cb-narration"
                rows={2}
                value={entry.narration}
                placeholder="Enter narration..."
                onChange={(e) => setEntry({ narration: e.target.value })}
                // Enter adds the entry; Shift + Enter starts a new line.
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.shiftKey) return;
                  e.preventDefault();
                  s.addEntry();
                }}
                className="field-box w-full resize-none px-3 py-1 text-base text-foreground outline-none focus-visible:outline-none"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              {line !== null && <Chip tone="warn">Editing entry {line + 1}</Chip>}
              <span className="text-sm text-muted-foreground max-md:hidden">
                {line === null
                  ? 'Add as many entries as you need, then Save them together.'
                  : 'Update puts the change in the list below.'}
              </span>
              <button
                type="button"
                onClick={s.addEntry}
                disabled={s.shownCancelled}
                className="fd-btn main ml-auto h-[42px] min-w-[150px] text-base max-sm:w-full"
              >
                {line === null ? '+ Add' : 'Update'}
              </button>
            </div>
          </div>

          <div ref={grid} className="fd-lines">
            <table className="fd-table entries">
              <thead>
                <tr>
                  <th scope="col" className="sno">
                    SNo.
                  </th>
                  <th scope="col">{from}</th>
                  <th scope="col">Narration</th>
                  <th scope="col" className="num">
                    Amount (₹)
                  </th>
                  <th scope="col">
                    <span className="sr-only">Change</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {!rows.length && (
                  <tr className="none">
                    <td colSpan={5}>
                      No entries yet. Choose a party, enter the amount and press Add.
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => (
                  <tr
                    key={i}
                    onClick={() => s.editEntry(i)}
                    className={`cursor-pointer ${line === i ? 'on' : ''}`}
                  >
                    <td className="sno font-mono">{i + 1}</td>
                    <th scope="row" className="name">
                      <b>{nameOf(r.party)}</b>
                    </th>
                    <td className="note" data-label="Narration">
                      {r.narration || '—'}
                    </td>
                    <td className="num" data-label="Amount (₹)">
                      <b>{faIN(parseAmount(r.amount))}</b>
                    </td>
                    <td className="acts">
                      <div>
                        <LineButton i={i} what="entry" word="Edit" sign="✎" run={s.editEntry} />
                        <LineButton
                          i={i}
                          what="entry"
                          word="Remove"
                          sign="✕"
                          run={s.removeEntry}
                          tone="text-destructive"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="fd-foot">
              <span className="count">
                {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
              </span>
              <span>
                Total <b>₹{faIN(s.total)}</b>
              </span>
            </div>
          </div>
        </section>

        <VoucherBar
          removeLabel="Remove"
          canRemove={inEdit}
          saveLabel={inEdit ? 'Update' : 'Save'}
          busy={s.busy}
          saveDisabled={s.shownCancelled}
          onView={() => void s.view()}
          onRemove={() => s.setConfirm(true)}
          onPrint={() => s.setPrinting(true)}
          onClear={() => void s.clearForm()}
          onSave={() => void s.save()}
        />
      </FoodVoucherPage>

      <CashBankPopups s={s} />
    </>
  );
}
