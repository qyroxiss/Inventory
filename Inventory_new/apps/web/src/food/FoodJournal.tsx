// Journal Voucher in the Food & Dairy look: smaller boxes and the entries as a real grid (owner,
// 2026-12-24). What the page does is in screens/vouchers/journal.tsx.

import { voucherMessages as vm } from '@qi/core';
import { Waiting } from '../components/Logo.tsx';
import { inputClass } from '../components/master.tsx';
import { NewLedgerButton } from '../components/NewLedger.tsx';
import { faIN } from '../format.ts';
import { JournalPopups, useJournal, type Line } from '../screens/vouchers/journal.tsx';
import { AmountBox, DateBox, Select, ledgerOptions } from '../screens/vouchers/shared.tsx';
import { Field, Shown, useNewestInView } from './bill.tsx';
import { Bad, FoodVoucherPage, VoucherBar } from './voucher.tsx';

export function FoodJournal() {
  const s = useJournal();
  const grid = useNewestInView(s?.form.lines.length ?? 0);
  if (!s)
    return (
      <FoodVoucherPage tab="journal">
        <Waiting className="m-auto py-16" />
      </FoodVoucherPage>
    );
  const { form, set, setLine, errors, inEdit, totalDr, totalCr, balanced } = s;

  const drCr = (l: Line, debit: boolean) => (
    <button
      type="button"
      aria-pressed={l.debit === debit}
      onClick={() => setLine(l.key, { debit })}
    >
      {debit ? 'Dr' : 'Cr'}
    </button>
  );

  return (
    <>
      <FoodVoucherPage
        tab="journal"
        editing={inEdit ? form.vchrNo : null}
        cancelled={s.shownCancelled ? form.vchrNo : null}
      >
        <div className="fd-row fd-tight">
          <Field id="jv-date" label="Date" required className="w-[170px] max-sm:flex-1">
            <DateBox
              id="jv-date"
              value={form.date}
              min={s.fyFrom}
              max={s.fyTo}
              onChange={(date) => set({ date })}
            />
          </Field>
          <Field label="Voucher No" className="w-[170px] max-sm:flex-1">
            <Shown text={form.vchrNo || '—'} className="font-mono font-medium" />
          </Field>
        </div>

        <section aria-label="Journal Entries" className="flex flex-1 flex-col gap-2">
          <h2 className="ledger-label m-0 font-medium text-primary-text">Journal Entries</h2>
          <div ref={grid} className="fd-lines">
            <table className="fd-grid">
              <thead>
                <tr>
                  <th scope="col" className="sno">
                    SNo.
                  </th>
                  <th scope="col">Ledger Account</th>
                  <th scope="col" className="w-[116px]">
                    Dr / Cr
                  </th>
                  <th scope="col" className="amt">
                    Amount (₹)
                  </th>
                  <th scope="col" className="w-[42px]">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {form.lines.map((l, i) => {
                  const e = errors[l.key] ?? {};
                  return (
                    <tr key={l.key}>
                      <td className="sno">{i + 1}</td>
                      <td className="acc">
                        <div>
                          <Select
                            label={`Ledger account ${i + 1}`}
                            value={l.ledger}
                            options={ledgerOptions(s.ledgers, l.ledger)}
                            placeholder={vm.selectLedger}
                            error={e.ledger}
                            onChange={(ledger) => setLine(l.key, { ledger })}
                          />
                          <NewLedgerButton
                            tall
                            onCreated={(code) => setLine(l.key, { ledger: code })}
                          />
                        </div>
                        <Bad text={e.ledger} />
                      </td>
                      <td className="side">
                        <div role="group" aria-label={`Dr or Cr ${i + 1}`}>
                          {drCr(l, true)}
                          {drCr(l, false)}
                        </div>
                      </td>
                      <td className="amt">
                        <AmountBox
                          label={`Amount ${i + 1}`}
                          value={l.amount}
                          error={e.amount}
                          onChange={(amount) => setLine(l.key, { amount })}
                        />
                        <Bad text={e.amount} />
                      </td>
                      <td className="del">
                        <button
                          type="button"
                          aria-label="Remove entry"
                          disabled={form.lines.length <= 2}
                          onClick={() => s.removeEntry(l.key)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="more">
                  <td colSpan={5}>
                    <button type="button" onClick={s.addEntry}>
                      + Add Entry
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="fd-foot">
              <span className="count">{form.lines.length} entries</span>
              <span>
                Total Dr <b>₹{faIN(totalDr)}</b>
              </span>
              <span>
                Total Cr <b>₹{faIN(totalCr)}</b>
              </span>
              <b className={balanced ? 'text-primary-text' : 'text-destructive'}>
                {balanced ? 'Balanced ✓' : `Diff: ₹${faIN(Math.abs(totalDr - totalCr))}`}
              </b>
            </div>
          </div>
        </section>

        <Field id="jv-narration" label="Narration" className="fd-tight">
          <input
            id="jv-narration"
            value={form.narration}
            placeholder="Enter narration..."
            autoComplete="off"
            onChange={(e) => set({ narration: e.target.value })}
            className={inputClass()}
          />
        </Field>

        <VoucherBar
          removeLabel="Cancel Vchr"
          canRemove={inEdit}
          saveLabel={inEdit ? 'Update Voucher' : 'Save Voucher'}
          busy={s.busy}
          saveDisabled={s.shownCancelled}
          onView={() => void s.view()}
          onRemove={() => s.setConfirm(true)}
          onPrint={() => s.setPrinting(true)}
          onClear={() => void s.clear()}
          onSave={() => void s.save()}
        />
      </FoodVoucherPage>

      <JournalPopups s={s} />
    </>
  );
}
