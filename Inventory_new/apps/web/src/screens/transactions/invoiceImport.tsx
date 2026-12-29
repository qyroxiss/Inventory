// Select Invoice on a Purchase (owner, 2026-12-26). A supplier whose bill format is kept in Ledger
// Creation gets this button: the chosen file is read here in the browser, and its
// items go straight into the table with all their details.
//   - A name we have no item for is asked about once, all of them in one window; the answer is
//     kept with the supplier, so the next bill needn't ask.
//   - Whatever doesn't agree, or wasn't brought in, is said after (core billChecks).
// How a line of the bill becomes one of ours is in core/supplier-import.ts; where it goes on the
// bill is in purchaseBill.tsx (`imports.work`).

import {
  billFormatMessages as fm,
  billNameKey,
  isSac,
  likelyItem,
  matchBillNames,
  readSupplierBill,
  type BillLine,
  type BillReading,
} from '@qi/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type Ref } from 'react';
import { useAccess } from '../../access.tsx';
import { api, unwrap } from '../../api.ts';
import { BillFileButton } from '../../components/BillFile.tsx';
import { ConfirmUpdate, Dialog } from '../../components/Dialog.tsx';
import { SearchSelect } from '../../components/SearchSelect.tsx';
import { scanSound } from '../../components/Scan.tsx';
import { toast } from '../../components/Toast.tsx';
import { faIN, fq } from '../../format.ts';
import { billPages } from '../../lib/bill-file.ts';
import { errorText } from '../vouchers/shared.tsx';

type OurItem = { code: string; name: string; isActive: boolean };
type Read = { supplier: string; reading: BillReading; codes: Record<string, string> };

const NO_ITEMS =
  "No items could be read from this file. If the supplier's bill looks different now, choose it once again in Ledger Creation (Purchase Bill), then try here.";

export function useInvoiceImport<I extends OurItem>() {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<(Read & { ask: BillLine[] }) | null>(null);
  /** Chosen while the bill had items already. */
  const [waiting, setWaiting] = useState<File | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  /** What the last file brought in, said beside the button. */
  const [added, setAdded] = useState<{ count: number; id: number } | null>(null);
  /** The bill's own part, set on every render: puts the lines on it and says what to look at. */
  const work = useRef<((r: Read, items: I[]) => { count: number; checks: string[] }) | null>(null);

  const put = (r: Read, items: I[]) => {
    const done = work.current!(r, items);
    setAsking(null);
    setAdded((a) => ({ count: done.count, id: (a?.id ?? 0) + 1 }));
    setChecks(done.checks);
    scanSound(!done.checks.length);
  };

  return {
    busy,
    asking,
    setAsking,
    waiting,
    setWaiting,
    checks,
    setChecks,
    added,
    work,
    put,
    clear: () => setAdded(null),
    read: async (file: File, supplier: string, items: I[]) => {
      setWaiting(null);
      setBusy(true);
      try {
        const [pages, { format }] = await Promise.all([
          billPages(file),
          unwrap(api.api.ledgers[':accCode']['bill-format'].$get({ param: { accCode: supplier } })),
        ]);
        const reading = readSupplierBill(pages, format?.columns);
        const { codes, ask } = matchBillNames(reading.lines, format?.names ?? {}, items);
        if (!format) toast(fm.noFormat, 'error');
        else if (!reading.lines.length) toast(NO_ITEMS, 'error');
        else if (ask.length) setAsking({ supplier, reading, codes, ask });
        else put({ supplier, reading, codes }, items);
      } catch (err) {
        toast(errorText(err), 'error');
      }
      setBusy(false);
    },
  };
}
export type InvoiceImport<I extends OurItem> = ReturnType<typeof useInvoiceImport<I>>;

export const SelectInvoiceButton = ({
  busy,
  onFile,
  className,
  ref,
}: {
  busy: boolean;
  onFile: (file: File) => void;
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}) => (
  <BillFileButton
    ref={ref}
    busy={busy}
    onFile={onFile}
    title="Choose this supplier's bill (PDF or Excel), or drop it here"
    className={className}
  >
    Select Invoice
  </BillFileButton>
);

/** The question about new names, the one about a bill that has items, and what to look at. */
export function InvoicePopups<I extends OurItem>({
  imports,
  items,
  supplier,
  lines,
  refetch,
}: {
  imports: InvoiceImport<I>;
  items: I[];
  supplier: { code: string; name: string } | null;
  /** How many the bill has already. */
  lines: number;
  refetch: () => Promise<I[] | undefined>;
}) {
  const { asking, waiting, setWaiting, checks, setChecks } = imports;
  return (
    <>
      {asking && (
        <NewNames
          key={asking.reading.billNo + asking.ask.length}
          imports={imports}
          asking={asking}
          items={items}
          supplier={supplier?.name ?? ''}
          refetch={refetch}
        />
      )}
      <ConfirmUpdate
        open={!!waiting}
        title={['Add', 'Items']}
        text={`This purchase already has ${lines} item${lines === 1 ? '' : 's'}. The items of ${waiting?.name ?? ''} will be added below ${lines === 1 ? 'it' : 'them'}.`}
        confirmLabel="Add Items"
        onCancel={() => setWaiting(null)}
        onConfirm={() => supplier && void imports.read(waiting!, supplier.code, items)}
      />
      <Dialog
        open={checks.length > 0}
        onClose={() => setChecks([])}
        title={['Please', 'Check']}
        alert
        className="w-[560px]"
      >
        <div className="flex flex-col gap-4 px-[26px] pb-[24px] pt-3 max-sm:px-4">
          <p className="m-0 text-[15px]">
            {imports.added?.count} item{imports.added?.count === 1 ? ' is' : 's are'} on the bill.
          </p>
          <ul className="m-0 flex max-h-[46vh] list-disc flex-col gap-2 overflow-y-auto pl-5 text-[15px] leading-snug">
            {checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <div className="flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => setChecks([])}
              className="flex h-12 cursor-pointer items-center bg-primary px-6 text-[15px] font-semibold text-primary-foreground"
            >
              OK
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

const NEW = '+';

/** "Which items are these?": every name we don't know, in one go. */
function NewNames<I extends OurItem>({
  imports,
  asking,
  items,
  supplier,
  refetch,
}: {
  imports: InvoiceImport<I>;
  asking: Read & { ask: BillLine[] };
  items: I[];
  supplier: string;
  refetch: () => Promise<I[] | undefined>;
}) {
  const access = useAccess();
  const queryClient = useQueryClient();
  const makes = access.edit('Stock Item');
  const { ask } = asking;
  const [chosen, setChosen] = useState<string[]>(() =>
    ask.map((l) => likelyItem(l.name, items)?.code ?? (makes ? NEW : '')),
  );
  const [offered] = useState(chosen);
  const [busy, setBusy] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  useEffect(() => add.current?.focus(), []);
  const options = items.filter((i) => i.isActive).map((i) => ({ value: i.code, label: i.name }));
  const left = chosen.filter((c) => !c).length;
  const fresh = chosen.filter((c) => c === NEW).length;
  const choose = (i: number, code: string) =>
    setChosen((cs) => cs.map((c, k) => (k === i ? code : c)));

  const save = async () => {
    if (left || busy) return;
    setBusy(true);
    try {
      const news = ask.filter((_, i) => chosen[i] === NEW);
      const made = news.length
        ? await unwrap(
            api.api['stock-items'].batch.$post({
              json: {
                items: news.map((l) => ({
                  name: l.name,
                  unit: l.unit,
                  hsn: l.hsn,
                  gstRate: l.gst === null ? '' : `${l.gst}%`,
                  purRate: l.withGst ? '' : String(l.rate),
                  mrp: l.mrp ? String(l.mrp) : '',
                  isService: isSac(l.hsn),
                })),
              },
            }),
          )
        : [];
      // Made now: a second try after a problem below must not make them again.
      let at = 0;
      const codes = chosen.map((c) => (c === NEW ? made[at++]!.code : c));
      setChosen(codes);
      await unwrap(
        api.api.purchases['bill-names'].$post({
          json: {
            supplier: asking.supplier,
            names: Object.fromEntries(ask.map((l, i) => [l.name, codes[i]!])),
          },
        }),
      );
      if (made.length) void queryClient.invalidateQueries({ queryKey: ['stock-items'] });
      const all = (await refetch()) ?? items;
      imports.put(
        {
          ...asking,
          codes: {
            ...asking.codes,
            ...Object.fromEntries(ask.map((l, i) => [billNameKey(l.name), codes[i]!])),
          },
        },
        all,
      );
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(false);
  };

  return (
    <Dialog
      open
      onClose={() => imports.setAsking(null)}
      title={['New', 'Names']}
      className="w-[860px]"
    >
      <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-2 max-sm:px-4">
        <p className="m-0 text-[15px] leading-snug">
          {supplier} writes {ask.length === 1 ? 'this name' : `these ${ask.length} names`} on the
          bill.{' '}
          <b className="font-semibold">
            {makes ? 'Choose your own item, or keep New Item to make it.' : 'Choose your own item.'}
          </b>{' '}
          It is asked only once.
        </p>
        <ul className="m-0 flex list-none flex-col overflow-y-auto border-y border-foreground/25 p-0 sm:max-h-[50vh]">
          {ask.map((l, i) => {
            const code = chosen[i]!;
            return (
              <li
                key={billNameKey(l.name)}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-x-5 gap-y-1.5 border-b border-foreground/12 py-2 last:border-b-0 max-sm:grid-cols-1"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold leading-snug">{l.name}</div>
                  <div className="font-mono text-[13px] text-muted-foreground">
                    {fq(l.qty)} × {faIN(l.rate)}
                    {l.gst !== null && ` · GST ${l.gst}%`}
                    {l.mrp > 0 && ` · MRP ${faIN(l.mrp)}`}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  {makes && (
                    <button
                      type="button"
                      aria-pressed={code === NEW}
                      onClick={() => choose(i, code === NEW ? '' : NEW)}
                      className={`h-[42px] flex-none cursor-pointer whitespace-nowrap border-[1.5px] px-3 text-[14.5px] font-semibold ${code === NEW ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/40 hover:border-foreground'}`}
                    >
                      + New Item
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <SearchSelect
                      id={`import-item-${i}`}
                      value={code === NEW ? '' : code}
                      options={options}
                      placeholder={makes ? 'or choose your item' : 'Choose your item'}
                      onCommit={(v) => choose(i, v || (makes ? NEW : ''))}
                    />
                    {code && code !== NEW && code === offered[i] && (
                      <span className="text-[13px] text-muted-foreground">
                        Looks like this one. Change it if it isn&rsquo;t.
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <span className="mr-auto text-[14.5px] text-muted-foreground">
            {left
              ? `${left} still to choose`
              : fresh
                ? `${fresh} new item${fresh === 1 ? '' : 's'} will be made in Stock Item`
                : ''}
          </span>
          <button
            type="button"
            onClick={() => imports.setAsking(null)}
            className="flex h-12 cursor-pointer items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold hover:bg-accent"
          >
            Cancel
          </button>
          <button
            ref={add}
            type="button"
            disabled={!!left || busy}
            onClick={() => void save()}
            className="flex h-12 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Adding…' : 'Add to Bill'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
