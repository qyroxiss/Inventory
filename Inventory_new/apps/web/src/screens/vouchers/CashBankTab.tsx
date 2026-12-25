// Receipt and Payment tabs, the usual look. What they do is in cashBank.tsx.

import { BANK_GROUP, CASH_GROUP, voucherMessages as vm } from '@qi/core';
import { Waiting } from '../../components/Logo.tsx';
import { FieldRow, inputClass } from '../../components/master.tsx';
import { NewLedgerButton } from '../../components/NewLedger.tsx';
import { CashBankPopups, useCashBank, type Kind } from './cashBank.tsx';
import {
  AmountBox,
  DateBox,
  ReadBox,
  SectionLabel,
  Select,
  VoucherButtons,
  VoucherPage,
  ledgerOptions,
} from './shared.tsx';

export function CashBankTab({ kind }: { kind: Kind }) {
  const s = useCashBank(kind);
  if (!s)
    return (
      <VoucherPage tab={kind}>
        <Waiting className="m-auto py-16" />
      </VoucherPage>
    );
  const { receipt, word, form, set, setEntry, accounts, errors, busy, inEdit } = s;
  const { entry } = form;

  const chip = (bank: boolean) => {
    const on = form.bank === bank;
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={() => void s.switchType(bank)}
        className={`flex h-11 flex-1 cursor-pointer items-center justify-center border-[1.5px] px-4 text-sm font-semibold sm:flex-none ${
          on ? 'border-foreground bg-foreground text-card' : 'border-border bg-card text-foreground'
        }`}
      >
        {bank ? `Bank ${word}` : `Cash ${word}`}
      </button>
    );
  };

  return (
    <>
      <VoucherPage tab={kind}>
        <div className="flex flex-1 flex-col gap-1">
          <div className="mb-2 flex items-center gap-3">
            <SectionLabel>
              {inEdit ? `Edit ${word}  •  ${form.vchrNo}` : `${word} Voucher`}
            </SectionLabel>
            {inEdit && (
              <span className="bg-accent px-2 py-0.5 text-xs font-semibold text-primary-text">
                {form.bank ? `Bank ${word}` : `Cash ${word}`}
              </span>
            )}
          </div>
          <FieldRow id="cb-type" label="Type" required>
            <div className="flex gap-2.5">
              {chip(false)}
              {chip(true)}
            </div>
          </FieldRow>
          <div className="grid grid-cols-2 gap-x-6 max-md:grid-cols-1">
            <FieldRow id="cb-no" label="Voucher No">
              <ReadBox text={form.vchrNo || '…'} />
            </FieldRow>
            <FieldRow id="cb-date" label="Date" required>
              <DateBox
                id="cb-date"
                value={form.date}
                min={s.fyFrom}
                max={s.fyTo}
                onChange={(date) => set({ date })}
              />
            </FieldRow>
          </div>
          <FieldRow
            id="cb-account"
            label={receipt ? 'Account (Dr)' : 'Account (Cr)'}
            required
            error={errors.account}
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
          </FieldRow>
          <FieldRow
            id="cb-party"
            label={receipt ? 'Received From (Cr)' : 'Paid To (Dr)'}
            required
            error={errors.party}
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
          </FieldRow>
          <FieldRow id="cb-amount" label="Amount (₹)" required error={errors.amount}>
            <AmountBox
              id="cb-amount"
              value={entry.amount}
              error={errors.amount}
              onChange={(amount) => setEntry({ amount })}
            />
          </FieldRow>
          {/* No cheque on a cash receipt or payment (user's request, 2026-11-11): box hidden. */}
          {s.showRef && (
            <FieldRow id="cb-ref" label={receipt ? 'Reference No' : 'Cheque / Ref No'}>
              <input
                id="cb-ref"
                value={form.ref}
                placeholder={
                  receipt
                    ? 'Cheque / NEFT / UTR reference'
                    : 'Cheque number or reference (optional)'
                }
                autoComplete="off"
                onChange={(e) => set({ ref: e.target.value })}
                className={inputClass()}
              />
            </FieldRow>
          )}
          <FieldRow id="cb-narration" label="Narration">
            <textarea
              id="cb-narration"
              rows={2}
              value={entry.narration}
              placeholder="Enter narration..."
              onChange={(e) => setEntry({ narration: e.target.value })}
              className="w-full resize-none field-box px-3 py-2 text-base text-foreground outline-none focus-visible:outline-none"
            />
          </FieldRow>
        </div>
        <div className="mt-3 max-lg:contents">
          <VoucherButtons
            removeLabel="Remove"
            canRemove={inEdit}
            saveLabel={inEdit ? 'Update' : 'Save'}
            busy={busy}
            saveDisabled={s.shownCancelled}
            onView={() => void s.view()}
            onRemove={() => s.setConfirm(true)}
            onPrint={() => s.setPrinting(true)}
            onClear={() => void s.clearForm()}
            onSave={() => void s.save()}
          />
        </div>
      </VoucherPage>

      <CashBankPopups s={s} />
    </>
  );
}
