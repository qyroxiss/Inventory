// Debit Note and Credit Note in the Food & Dairy look: the note's details in two short rows and
// its entries as a real grid with the room that's left (owner, 2026-12-24). What the page does is
// in screens/vouchers/note.tsx.

import { voucherMessages as vm } from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { inputClass } from '../components/master.tsx';
import { NewLedgerButton } from '../components/NewLedger.tsx';
import { faIN } from '../format.ts';
import { NotePopups, useNote, type Kind } from '../screens/vouchers/note.tsx';
import { AmountBox, DateBox, Select, ledgerOptions } from '../screens/vouchers/shared.tsx';
import { Field, Shown, useNewestInView } from './bill.tsx';
import { Bad, FoodVoucherPage, VoucherBar } from './voucher.tsx';

export function FoodNote({ kind }: { kind: Kind }) {
  const s = useNote(kind);
  const grid = useNewestInView(s?.form.items.length ?? 0);
  if (!s)
    return (
      <FoodVoucherPage tab={kind}>
        <Waiting className="m-auto py-16" />
      </FoodVoucherPage>
    );
  const { debit, word, form, set, setItem, errors, setErrors, inEdit } = s;
  const label = debit ? 'Debit Entries' : 'Credit Entries';
  const setParty = (party: string) => {
    set({ party });
    setErrors((x) => ({ ...x, party: undefined }));
  };

  return (
    <>
      <FoodVoucherPage
        tab={kind}
        editing={inEdit ? form.vchrNo : null}
        cancelled={s.shownCancelled ? form.vchrNo : null}
      >
        <div className="fd-tight flex flex-col gap-2.5">
          <div className="fd-row top">
            <Field id="nt-date" label="Date" required flex="1 1 146px">
              <DateBox
                id="nt-date"
                value={form.date}
                min={s.fyFrom}
                max={s.fyTo}
                onChange={(date) => set({ date })}
              />
            </Field>
            <Field label="Voucher No" flex="1 1 130px">
              <Shown text={form.vchrNo || '—'} className="font-mono font-medium" />
            </Field>
            <Field id="nt-ref" label="Against (Ref)" flex="2 1 240px">
              <input
                id="nt-ref"
                value={form.ref}
                placeholder="Bill / invoice number (optional)"
                autoComplete="off"
                onChange={(e) => set({ ref: e.target.value })}
                className={inputClass()}
              />
            </Field>
          </div>
          <div className="fd-row top">
            <Field id="nt-party" label="Party Account" required flex="1 1 300px">
              <div className="flex gap-1.5">
                <div className="min-w-0 flex-1">
                  <Select
                    id="nt-party"
                    value={form.party}
                    options={ledgerOptions(s.parties, form.party)}
                    placeholder={vm.selectParty}
                    error={errors.party}
                    onChange={setParty}
                  />
                </div>
                <NewLedgerButton tall under={s.under} onCreated={setParty} />
              </div>
              <Bad text={errors.party} />
            </Field>
            <Field id="nt-reason" label="Reason" required flex="1 1 240px">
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
              <Bad text={errors.reason} />
            </Field>
          </div>
        </div>

        <section aria-label={label} className="flex flex-1 flex-col gap-2">
          <h2 className="ledger-label m-0 font-medium text-primary-text">{label}</h2>
          <div ref={grid} className="fd-lines">
            <table className="fd-grid">
              <thead>
                <tr>
                  <th scope="col" className="sno">
                    SNo.
                  </th>
                  <th scope="col">Ledger Account</th>
                  <th scope="col" className="amt">
                    Amount (₹)
                  </th>
                  <th scope="col" className="w-[42px]">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {form.items.map((x, i) => {
                  const e = errors.items[x.key] ?? {};
                  return (
                    <tr key={x.key}>
                      <td className="sno">{i + 1}</td>
                      <td className="acc">
                        <div>
                          <Select
                            label={`Ledger account ${i + 1}`}
                            value={x.ledger}
                            options={ledgerOptions(s.ledgers, x.ledger)}
                            placeholder={vm.selectLedger}
                            error={e.ledger}
                            onChange={(ledger) => setItem(x.key, { ledger })}
                          />
                          <NewLedgerButton
                            tall
                            onCreated={(code) => setItem(x.key, { ledger: code })}
                          />
                        </div>
                        <Bad text={e.ledger} />
                      </td>
                      <td className="amt">
                        <AmountBox
                          label={`Amount ${i + 1}`}
                          value={x.amount}
                          error={e.amount}
                          onChange={(amount) => setItem(x.key, { amount })}
                        />
                        <Bad text={e.amount} />
                      </td>
                      <td className="del">
                        <button
                          type="button"
                          aria-label="Remove item"
                          disabled={form.items.length <= 1}
                          onClick={() => s.removeItem(x.key)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="more">
                  <td colSpan={4}>
                    <button type="button" onClick={s.addItem}>
                      + Add Item
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="fd-foot">
              <span className="count">
                {form.items.length} {form.items.length === 1 ? 'item' : 'items'}
              </span>
              <span>
                Total <b>₹{faIN(s.total)}</b>
              </span>
            </div>
          </div>
        </section>

        <Field id="nt-narration" label="Narration" className="fd-tight">
          <input
            id="nt-narration"
            value={form.narration}
            placeholder="Enter narration..."
            autoComplete="off"
            onChange={(e) => set({ narration: e.target.value })}
            className={inputClass()}
          />
        </Field>

        <VoucherBar
          removeLabel="Cancel Note"
          canRemove={inEdit}
          saveLabel={inEdit ? `Update ${word}` : `Save ${word}`}
          busy={s.busy}
          saveDisabled={s.shownCancelled}
          onView={() => void s.view()}
          onRemove={() => s.setConfirm(true)}
          onPrint={() => s.setPrinting(true)}
          onClear={() => void s.clear()}
          onSave={() => void s.save()}
        />
      </FoodVoucherPage>

      <NotePopups s={s} />
    </>
  );
}
