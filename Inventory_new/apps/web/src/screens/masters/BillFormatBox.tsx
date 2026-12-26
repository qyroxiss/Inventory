// The box beside Under Group for a supplier (owner, 2026-12-26): one of the supplier's bills is
// given here once, the app shows how it reads it, and Purchase can then take the items out of the
// next bills by itself (Select Invoice). Only what each column holds is kept, never the file.

import {
  BILL_FIELDS,
  billFormatMessages as fm,
  cleanBillFormat,
  figureOnBill,
  purcLine,
  purcTotals,
  readSupplierBill,
  type BillField,
  type BillFormat,
  type BillWord,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, unwrap } from '../../api.ts';
import { BillFileButton } from '../../components/BillFile.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { toast } from '../../components/Toast.tsx';
import { faIN, fq } from '../../format.ts';
import { billPages } from '../../lib/bill-file.ts';

type Format = { fileName: string; columns: BillFormat };

/** A ledger's bill format while the ledger is open: the saved one, or a change to it that is saved
 *  together with the ledger. */
export function useBillFormat(accCode: string | null) {
  const queryClient = useQueryClient();
  const saved = useQuery({
    queryKey: ['bill-format', accCode],
    enabled: !!accCode,
    queryFn: () =>
      unwrap(
        api.api.ledgers[':accCode']['bill-format'].$get({ param: { accCode: accCode ?? '' } }),
      ),
  });
  /** Undefined: not touched. Null: taken off. */
  const [change, setChange] = useState<Format | null | undefined>(undefined);
  return {
    format: change === undefined ? (saved.data?.format ?? null) : change,
    change: setChange,
    reset: () => setChange(undefined),
    /** After the ledger itself is saved. `supplier`: it is still under Sundry Creditors. */
    save: async (code: string, supplier: boolean) => {
      const to = supplier ? change : saved.data?.format ? null : undefined;
      if (to === undefined) return;
      const at = api.api.ledgers[':accCode']['bill-format'];
      const param = { accCode: code };
      if (to) await unwrap(at.$put({ param, json: to }));
      else if (saved.data?.format) await unwrap(at.$delete({ param }));
      await queryClient.invalidateQueries({ queryKey: ['bill-format', code] });
    },
  };
}
type LedgerFormat = ReturnType<typeof useBillFormat>;

export function BillFormatBox({ of, canEdit }: { of: LedgerFormat; canEdit: boolean }) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ fileName: string; pages: BillWord[][] | null } | null>(null);
  const { format } = of;

  const read = async (file: File) => {
    setBusy(true);
    try {
      setOpen({ fileName: file.name, pages: await billPages(file) });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
    setBusy(false);
  };

  return (
    <>
      {format ? (
        <button
          type="button"
          onClick={() => setOpen({ fileName: format.fileName, pages: null })}
          title={`Read from ${format.fileName}. Click to see or change it.`}
          className="flex h-[42px] flex-none cursor-pointer items-center gap-2 whitespace-nowrap border-[1.5px] border-primary bg-accent px-3 text-[15px] font-semibold text-primary-text max-sm:h-12"
        >
          <span aria-hidden="true">✓</span> Purchase Bill
        </button>
      ) : (
        <BillFileButton
          onFile={(f) => void read(f)}
          busy={busy}
          disabled={!canEdit}
          title="Choose one of this supplier's bills (PDF or Excel), or drop it here"
          className="h-[42px] max-sm:h-12"
        >
          Purchase Bill
        </BillFileButton>
      )}
      {open && (
        <FormatWindow
          key={open.fileName + (open.pages ? 'new' : '')}
          fileName={open.fileName}
          pages={open.pages}
          saved={format}
          canEdit={canEdit}
          busy={busy}
          onFile={(f) => void read(f)}
          onClose={() => setOpen(null)}
          onUse={(columns) => {
            of.change({ fileName: open.fileName, columns });
            setOpen(null);
          }}
          onRemove={() => {
            of.change(null);
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

const LABEL = Object.fromEntries(BILL_FIELDS) as Record<BillField, string>;
const BTN =
  'flex h-12 cursor-pointer items-center border-[1.5px] px-5 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-60';

function FormatWindow({
  fileName,
  pages,
  saved,
  canEdit,
  busy,
  onFile,
  onClose,
  onUse,
  onRemove,
}: {
  fileName: string;
  /** Null when only the saved format is shown: the file itself wasn't kept. */
  pages: BillWord[][] | null;
  saved: Format | null;
  canEdit: boolean;
  busy: boolean;
  onFile: (file: File) => void;
  onClose: () => void;
  onUse: (columns: BillFormat) => void;
  onRemove: () => void;
}) {
  // What was chosen for this supplier before is the start for its next sample too.
  const [chosen, setChosen] = useState<BillFormat>(saved?.columns ?? {});
  const reading = useMemo(() => (pages ? readSupplierBill(pages, chosen) : null), [pages, chosen]);
  const columns =
    reading?.columns ??
    Object.entries(chosen).map(([key, field]) => ({ key, heading: key, field, samples: [] }));
  const now = Object.fromEntries(columns.map((c) => [c.key, c.field]));
  const lines = reading?.lines ?? [];
  const enough = cleanBillFormat(now) !== null;
  // Read right, as it mostly is: Enter keeps it.
  const use = useRef<HTMLButtonElement>(null);
  useEffect(() => use.current?.focus(), []);

  /** A thing is in one column only, so it leaves the column it was in. */
  const choose = (key: string, field: BillField) =>
    setChosen(
      Object.fromEntries(
        columns.map((c) => [
          c.key,
          c.key === key ? field : field && c.field === field ? '' : c.field,
        ]),
      ),
    );

  const total = purcTotals(
    lines.map((l) =>
      purcLine({
        itemCode: l.name,
        itemName: l.name,
        qty: l.qty,
        rate: l.rate,
        disP: l.discPct,
        disA: l.discPct > 0 ? 0 : l.discAmt,
        gstRate: l.withGst ? 0 : (l.gst ?? 0),
        interState: false,
      }),
    ),
    0,
    { roundOff: 0 },
  ).total;
  const agrees = !!reading && !!lines.length && figureOnBill(reading, total);

  return (
    <Dialog open onClose={onClose} title={['Purchase', 'Bill']} className="w-[1260px]">
      <div className="flex flex-col gap-3.5 px-[26px] pb-[22px] pt-2 max-sm:px-4">
        <p className="m-0 text-[15px] leading-snug">
          {!pages ? (
            <>
              This is how bills like <b className="font-semibold">{fileName}</b> are read. Choose
              another bill if the supplier&rsquo;s format has changed.
            </>
          ) : columns.length ? (
            <>
              <b className="font-semibold">
                {lines.length} item{lines.length === 1 ? '' : 's'} read from {fileName}.
              </b>{' '}
              Check what each column is, and change it above the column if it is wrong.
            </>
          ) : (
            <>
              No list of items was found in <b className="font-semibold">{fileName}</b>. Choose a
              bill that shows each item with its quantity and rate.
            </>
          )}
        </p>

        {columns.length > 0 && (
          <div className="overflow-x-auto border-[1.5px] border-foreground/30">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      className={`${c.field === 'name' ? 'min-w-[190px]' : c.field ? 'min-w-[124px]' : 'min-w-[108px] max-sm:min-w-[128px]'} border-r border-foreground/15 p-1.5 align-top font-normal last:border-r-0 ${c.field ? 'bg-accent' : ''}`}
                    >
                      <select
                        aria-label={`What the column ${c.heading || 'without a heading'} is`}
                        value={c.field}
                        disabled={!canEdit}
                        onChange={(e) => choose(c.key, e.target.value as BillField)}
                        className={`field-box h-9 w-full px-1.5 text-[14px] text-foreground max-sm:h-11 ${c.field ? 'font-semibold' : ''}`}
                      >
                        {BILL_FIELDS.map(([f]) => (
                          <option key={f} value={f} className="bg-card text-foreground">
                            {LABEL[f]}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1.5 block font-mono text-[12.5px] uppercase text-muted-foreground">
                        {c.heading || '—'}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              {pages && (
                <tbody>
                  {[0, 1, 2]
                    .filter((k) => columns.some((c) => c.samples[k]))
                    .map((k) => (
                      <tr key={k} className="border-t border-foreground/15">
                        {columns.map((c) => (
                          <td
                            key={c.key}
                            className={`max-w-[230px] truncate border-r border-foreground/15 px-2 py-1.5 last:border-r-0 ${c.field ? '' : 'text-muted-foreground/70'}`}
                            title={c.samples[k]}
                          >
                            {c.samples[k]}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              )}
            </table>
          </div>
        )}

        {lines.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold">Purchase will get</span>
            <ul className="m-0 flex list-none flex-col p-0 text-[14.5px]">
              {lines.slice(0, 3).map((l, i) => (
                <li
                  key={i}
                  className="flex flex-wrap items-baseline gap-x-4 border-b border-foreground/12 py-1"
                >
                  <span className="min-w-[180px] flex-1">{l.name}</span>
                  <span className="font-mono text-[13.5px]">
                    {fq(l.qty)} × {faIN(l.rate)}
                    {l.discPct > 0 && ` − ${l.discPct}%`}
                    {l.discPct <= 0 && l.discAmt > 0 && ` − ${faIN(l.discAmt)}`}
                    {l.gst !== null && ` + ${l.gst}% GST`}
                  </span>
                  <span className="w-[104px] text-right font-mono text-[13.5px] font-semibold">
                    {faIN(l.amount)}
                  </span>
                </li>
              ))}
            </ul>
            <span className="text-[14.5px]">
              {lines.length > 3 && `and ${lines.length - 3} more. `}
              {agrees ? (
                <b className="font-semibold text-primary-text">
                  ✓ Total {faIN(total)}, the same as on the bill.
                </b>
              ) : (
                <span className="text-amber-700 dark:text-amber-400">
                  Total {faIN(total)}. This isn&rsquo;t printed on the bill, so check the columns.
                </span>
              )}
            </span>
          </div>
        )}
        {pages && columns.length > 0 && !enough && (
          <p role="alert" className="m-0 text-[14.5px] text-destructive">
            {fm.missing}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <BillFileButton
              onFile={onFile}
              busy={busy}
              title="Choose another bill of this supplier, or drop it here"
              className="h-12"
            >
              Choose Another Bill
            </BillFileButton>
          )}
          {canEdit && saved && !pages && (
            <button
              type="button"
              onClick={onRemove}
              className={`${BTN} border-destructive text-destructive`}
            >
              Remove
            </button>
          )}
          <span className="flex-1 max-sm:hidden" />
          <button
            type="button"
            onClick={onClose}
            className={`${BTN} border-foreground max-sm:flex-1 max-sm:justify-center`}
          >
            {pages || canEdit ? 'Cancel' : 'Close'}
          </button>
          {canEdit && (
            <button
              ref={use}
              type="button"
              disabled={!enough || (!!pages && !lines.length)}
              onClick={() => onUse(now)}
              className={`${BTN} border-primary bg-primary text-primary-foreground max-sm:w-full max-sm:justify-center`}
            >
              Use This Format
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
