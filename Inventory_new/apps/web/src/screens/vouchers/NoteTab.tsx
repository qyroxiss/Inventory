// Debit Note and Credit Note tabs, the usual look. What they do is in note.tsx.

import { voucherMessages as vm } from '@qi/core';
import { Waiting } from '../../components/Logo.tsx';
import { FieldRow, inputClass } from '../../components/master.tsx';
import { NewLedgerButton } from '../../components/NewLedger.tsx';
import { fa } from '../../format.ts';
import { NotePopups, useNote, type Kind } from './note.tsx';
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

export function NoteTab({ kind }: { kind: Kind }) {
  const s = useNote(kind);
  if (!s)
    return (
      <VoucherPage tab={kind}>
        <Waiting className="m-auto py-16" />
      </VoucherPage>
    );
  const { debit, word, form, set, setItem, errors, setErrors, busy, inEdit, total, clear, save } =
    s;

  const COLS =
    'grid grid-cols-[minmax(0,1fr)_170px_36px] gap-3 max-sm:grid-cols-[minmax(0,1fr)_120px_36px]';

  return (
    <>
      <VoucherPage tab={kind}>
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          <div className="grid grid-cols-2 gap-x-6 max-md:grid-cols-1">
            <FieldRow id="nt-date" label="Date" required>
              <DateBox
                id="nt-date"
                value={form.date}
                min={s.fyFrom}
                max={s.fyTo}
                onChange={(date) => set({ date })}
              />
            </FieldRow>
            <FieldRow id="nt-no" label="Voucher No">
              <ReadBox text={form.vchrNo || '—'} />
            </FieldRow>
          </div>
          <div className="grid grid-cols-2 gap-x-6 max-lg:grid-cols-1">
            <FieldRow id="nt-party" label="Party Account" required error={errors.party}>
              <div className="flex gap-1.5">
                <div className="min-w-0 flex-1">
                  <Select
                    id="nt-party"
                    value={form.party}
                    options={ledgerOptions(s.parties, form.party)}
                    placeholder={vm.selectParty}
                    error={errors.party}
                    onChange={(party) => {
                      set({ party });
                      setErrors((x) => ({ ...x, party: undefined }));
                    }}
                  />
                </div>
                <NewLedgerButton
                  tall
                  under={s.under}
                  onCreated={(code) => {
                    set({ party: code });
                    setErrors((x) => ({ ...x, party: undefined }));
                  }}
                />
              </div>
            </FieldRow>
            <FieldRow id="nt-reason" label="Reason" required error={errors.reason}>
              <Select
                id="nt-reason"
                value={form.reason}
                options={s.reasons.map((r) => ({ value: r, label: r }))}
                placeholder={vm.selectReason}
                error={errors.reason}
                onChange={(reason) => {
                  set({ reason });
                  setErrors((x) => ({ ...x, reason: undefined }));
                }}
              />
            </FieldRow>
          </div>
          <FieldRow id="nt-ref" label="Against (Ref)">
            <input
              id="nt-ref"
              value={form.ref}
              placeholder="Reference bill / invoice number (optional)"
              autoComplete="off"
              onChange={(e) => set({ ref: e.target.value })}
              className={inputClass()}
            />
          </FieldRow>
          <div className="mt-2">
            <SectionLabel>{debit ? 'Debit Entries' : 'Credit Entries'}</SectionLabel>
          </div>
          <div
            className={`${COLS} border-b-2 border-foreground pb-1.5 pt-2 font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground`}
          >
            <span>Ledger Account</span>
            <span>Amount (₹)</span>
            <span />
          </div>
          <div className="flex max-h-[24vh] min-h-0 flex-col gap-2 overflow-y-auto py-2 max-sm:max-h-none">
            {form.items.map((i) => {
              const e = errors.items[i.key] ?? {};
              return (
                <div key={i.key} className={`${COLS} items-start`}>
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-1.5">
                      <div className="min-w-0 flex-1">
                        <Select
                          value={i.ledger}
                          options={ledgerOptions(s.ledgers, i.ledger)}
                          placeholder={vm.selectLedger}
                          error={e.ledger}
                          onChange={(ledger) => setItem(i.key, { ledger })}
                        />
                      </div>
                      <NewLedgerButton
                        tall
                        onCreated={(code) => setItem(i.key, { ledger: code })}
                      />
                    </div>
                    {e.ledger && <span className="text-[13px] text-destructive">{e.ledger}</span>}
                  </div>
                  <div className="flex flex-col gap-1">
                    <AmountBox
                      value={i.amount}
                      error={e.amount}
                      onChange={(amount) => setItem(i.key, { amount })}
                    />
                    {e.amount && <span className="text-[13px] text-destructive">{e.amount}</span>}
                  </div>
                  <button
                    type="button"
                    aria-label="Remove item"
                    disabled={form.items.length <= 1}
                    onClick={() => s.removeItem(i.key)}
                    className="grid h-[42px] cursor-pointer place-items-center text-destructive disabled:cursor-not-allowed disabled:text-ledger-faint"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={s.addItem}
              className="flex h-11 cursor-pointer items-center border-[1.5px] border-dashed border-foreground px-4 text-sm font-semibold"
            >
              + Add Item
            </button>
            <span className="flex-1" />
            <span className="border border-border bg-card px-4 py-2 font-mono text-sm">
              <span className="text-muted-foreground">Total </span>₹{fa(total)}
            </span>
          </div>
          <div className="mt-1">
            <FieldRow id="nt-narration" label="Narration">
              <input
                id="nt-narration"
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
            removeLabel="Cancel Note"
            canRemove={inEdit}
            saveLabel={inEdit ? `Update ${word}` : `Save ${word}`}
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

      <NotePopups s={s} />
    </>
  );
}
