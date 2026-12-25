// Journal tab, the usual look. What it does is in journal.tsx.

import { voucherMessages as vm } from '@qi/core';
import { Waiting } from '../../components/Logo.tsx';
import { FieldRow, inputClass } from '../../components/master.tsx';
import { NewLedgerButton } from '../../components/NewLedger.tsx';
import { fa } from '../../format.ts';
import { JournalPopups, useJournal, type Line } from './journal.tsx';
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

export function JournalTab() {
  const s = useJournal();
  if (!s)
    return (
      <VoucherPage tab="journal">
        <Waiting className="m-auto py-16" />
      </VoucherPage>
    );
  const { form, set, setLine, errors, busy, inEdit, totalDr, totalCr, balanced, clear, save } = s;

  const drCr = (l: Line, debit: boolean) => (
    <button
      type="button"
      aria-pressed={l.debit === debit}
      onClick={() => setLine(l.key, { debit })}
      className={`flex h-[42px] flex-1 cursor-pointer items-center justify-center border-[1.5px] text-sm font-semibold ${
        l.debit === debit ? 'border-foreground bg-foreground text-card' : 'border-border bg-card'
      }`}
    >
      {debit ? 'Dr' : 'Cr'}
    </button>
  );
  const COLS =
    'grid grid-cols-[minmax(0,1fr)_130px_150px_36px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_96px_36px]';

  return (
    <>
      <VoucherPage tab="journal">
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="grid grid-cols-2 gap-x-6 max-md:grid-cols-1">
            <FieldRow id="jv-date" label="Date" required>
              <DateBox
                id="jv-date"
                value={form.date}
                min={s.fyFrom}
                max={s.fyTo}
                onChange={(date) => set({ date })}
              />
            </FieldRow>
            <FieldRow id="jv-no" label="Voucher No">
              <ReadBox text={form.vchrNo || '—'} />
            </FieldRow>
          </div>
          <div className="mt-2">
            <SectionLabel>Journal Entries</SectionLabel>
          </div>
          <div
            className={`${COLS} border-b-2 border-foreground pb-1.5 pt-2 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground`}
          >
            <span>Ledger Account</span>
            <span className="max-sm:hidden">Dr / Cr</span>
            <span>Amount (₹)</span>
            <span />
          </div>
          <div className="flex max-h-[34vh] min-h-0 flex-col gap-2 overflow-y-auto py-2 max-sm:max-h-none">
            {form.lines.map((l) => {
              const e = errors[l.key] ?? {};
              return (
                <div key={l.key} className={`${COLS} items-start`}>
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-1.5">
                      <div className="min-w-0 flex-1">
                        <Select
                          value={l.ledger}
                          options={ledgerOptions(s.ledgers, l.ledger)}
                          placeholder={vm.selectLedger}
                          error={e.ledger}
                          onChange={(ledger) => setLine(l.key, { ledger })}
                        />
                      </div>
                      <NewLedgerButton
                        tall
                        onCreated={(code) => setLine(l.key, { ledger: code })}
                      />
                    </div>
                    {e.ledger && <span className="text-[13px] text-destructive">{e.ledger}</span>}
                    <div className="hidden gap-1.5 max-sm:flex">
                      {drCr(l, true)}
                      {drCr(l, false)}
                    </div>
                  </div>
                  <div className="flex gap-1.5 max-sm:hidden">
                    {drCr(l, true)}
                    {drCr(l, false)}
                  </div>
                  <div className="flex flex-col gap-1">
                    <AmountBox
                      value={l.amount}
                      error={e.amount}
                      onChange={(amount) => setLine(l.key, { amount })}
                    />
                    {e.amount && <span className="text-[13px] text-destructive">{e.amount}</span>}
                  </div>
                  <button
                    type="button"
                    aria-label="Remove entry"
                    disabled={form.lines.length <= 2}
                    onClick={() => s.removeEntry(l.key)}
                    className="grid h-[42px] cursor-pointer place-items-center text-destructive disabled:cursor-not-allowed disabled:text-ledger-faint"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={s.addEntry}
              className="flex h-11 cursor-pointer items-center border-[1.5px] border-dashed border-foreground px-4 text-sm font-semibold"
            >
              + Add Entry
            </button>
            <span className="flex-1" />
            <div
              className={`flex flex-wrap items-center gap-4 border px-4 py-2 font-mono text-sm ${
                balanced
                  ? 'border-primary-text/40 bg-accent'
                  : 'border-destructive/40 bg-destructive-bg'
              }`}
            >
              <span>
                <span className="text-muted-foreground">Total Dr </span>₹{fa(totalDr)}
              </span>
              <span>
                <span className="text-muted-foreground">Total Cr </span>₹{fa(totalCr)}
              </span>
              <span
                className={`font-semibold ${balanced ? 'text-primary-text' : 'text-destructive'}`}
              >
                {balanced ? 'Balanced ✓' : `Diff: ₹${fa(Math.abs(totalDr - totalCr))}`}
              </span>
            </div>
          </div>
          <div className="mt-1">
            <FieldRow id="jv-narration" label="Narration">
              <input
                id="jv-narration"
                value={form.narration}
                placeholder="Enter narration..."
                autoComplete="off"
                onChange={(e) => set({ narration: e.target.value })}
                className={inputClass()}
              />
            </FieldRow>
          </div>
        </div>
        <div className="mt-3 max-lg:contents">
          <VoucherButtons
            removeLabel="Cancel Vchr"
            canRemove={inEdit}
            saveLabel={inEdit ? 'Update Voucher' : 'Save Voucher'}
            busy={busy}
            saveDisabled={s.shownCancelled}
            onView={() => void s.view()}
            onRemove={() => s.setConfirm(true)}
            onPrint={() => s.setPrinting(true)}
            onClear={() => void clear()}
            onSave={() => void save()}
          />
        </div>
      </VoucherPage>

      <JournalPopups s={s} />
    </>
  );
}
