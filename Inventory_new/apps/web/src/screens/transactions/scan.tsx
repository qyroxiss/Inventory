// Scanning on a bill (owner, 2026-12-26), shared by Sales and Purchase in both looks. A scan puts
// the item on the bill with quantity 1 at its own rate; the same item again makes it one more.
//   - From a USB or Bluetooth scanner anywhere on the page, the camera (the Scan button), or a
//     barcode typed in the item box.
//   - A barcode no item has is asked about once: the item picked for it keeps it from then on.
//   - Scans wait their turn, each working on the bill as the last one left it.
// What a scanned item does to the bill is in salesBill.tsx and purchaseBill.tsx (`scans.work`).

import { barcodeKey, findItems, looksLikeBarcode } from '@qi/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useAccess } from '../../access.tsx';
import { api, unwrap } from '../../api.ts';
import { Dialog } from '../../components/Dialog.tsx';
import { useNewMaster } from '../../components/NewLedger.tsx';
import { Bars, ScanButton, ScanDialog, scanSound, useScanner } from '../../components/Scan.tsx';
import { toast, whenToastClosed } from '../../components/Toast.tsx';
import { fq } from '../../format.ts';
import { errorText } from '../vouchers/shared.tsx';
import { SelectInvoiceButton } from './invoiceImport.tsx';
import type { Ref } from './shared.tsx';

type ScanItem = Ref & { barcode: string; isActive: boolean };

/** What a scan did. */
export type Scanned = {
  code: string;
  name: string;
  qty: number;
  /** It waits in the entry boxes for this. */
  todo?: string;
  /** The boxes have to be reached: the camera's window closes. */
  atBoxes?: boolean;
};
type Job<I> = { scanned: string } | { item: I };
/** 'unknown': no item has this barcode. Null: a message on the screen says why nothing was added. */
export type ScanResult = Scanned | 'unknown' | null;

export function useScans<I extends ScanItem>(saving: boolean) {
  const [queue, setQueue] = useState<Job<I>[]>([]);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  /** The newest first, each item once. */
  const [done, setDone] = useState<(Scanned & { id: number })[]>([]);
  /** The bill's own part, set on every render so it always sees the bill as it is. */
  const work = useRef<((job: Job<I>) => Promise<ScanResult>) | null>(null);
  const running = useRef(false);
  const id = useRef(0);

  useEffect(() => {
    const job = queue[0];
    if (!job || running.current || saving || unknown !== null || !work.current) return;
    running.current = true;
    work
      .current(job)
      .then((r) => {
        if (r === 'unknown') {
          scanSound(false);
          setUnknown('scanned' in job ? job.scanned : '');
        } else if (r) {
          setDone((d) => [{ ...r, id: ++id.current }, ...d.filter((x) => x.code !== r.code)]);
          if (r.atBoxes) setOpen(false);
        } else scanSound(false);
      })
      .catch((err: unknown) => {
        scanSound(false);
        toast(errorText(err), 'error');
      })
      .finally(() =>
        // The next one waits until a message has been read.
        whenToastClosed(() => {
          running.current = false;
          setQueue((q) => q.slice(1));
        }),
      );
  }, [queue, saving, unknown]);

  const push = (job: Job<I>) => setQueue((q) => [...q, job]);
  return {
    push,
    work,
    unknown,
    setUnknown,
    open,
    setOpen,
    done,
    /** A fresh bill, or another one opened. */
    clear: () => setDone([]),
    /** Enter in the item box: a barcode typed there, or read by a scanner too slow to be told
     *  from typing. False leaves the text to the box. */
    typed: (items: I[], text: string, found: number) => {
      const key = barcodeKey(text);
      const known = items.some((i) => i.barcode && barcodeKey(i.barcode) === key);
      if (!known && (found > 0 || !looksLikeBarcode(text))) return false;
      push({ scanned: text });
      return true;
    },
  };
}
export type Scans<I extends ScanItem> = ReturnType<typeof useScans<I>>;

/** The last line of this item, or -1. */
export const lastLineOf = (lines: { itemCode: string }[], code: string | undefined) =>
  lines.findLastIndex((l) => l.itemCode === code);

/** The line the last scan went to, and a number that changes with every scan. */
export function freshLine(scans: Pick<Scans<ScanItem>, 'done'>, lines: { itemCode: string }[]) {
  const last = scans.done[0];
  return last && !last.todo ? { line: lastLineOf(lines, last.code), id: last.id } : null;
}

/** The Scan button of a bill, with what the last scan added (tap it to change that line). */
export function ScanTools<I extends ScanItem>({
  scans,
  lines,
  onEdit,
  className = 'h-[34px]',
  invoice,
  said = 'max-sm:order-last max-sm:not-empty:basis-full',
}: {
  scans: Scans<I>;
  lines: { itemCode: string; itemName: string; qty: number }[];
  onEdit: (i: number) => void;
  className?: string;
  /** Select Invoice in place of the Scan button (a Purchase whose supplier has a bill format). A
   *  USB scanner still works. */
  invoice?: {
    busy: boolean;
    onFile: (file: File) => void;
    added: { count: number; id: number } | null;
  };
  /** Where the last scan is said on a phone: a line of its own, unless the page has a better place. */
  said?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // Not while the page is hidden under Stock Item or Ledger Creation ("+ New").
  useScanner(
    (code) => scans.push({ scanned: code }),
    () => !!button.current?.offsetParent,
  );
  const last = scans.done[0];
  const at = last && !last.todo ? lastLineOf(lines, last.code) : -1;
  return (
    <>
      <span role="status" className={`flex min-w-0 ${said}`}>
        {invoice?.added && !last ? (
          <span key={`file-${invoice.added.id}`} className="scan-last">
            <span className="truncate">
              {invoice.added.count} item{invoice.added.count === 1 ? '' : 's'} added
            </span>
          </span>
        ) : last?.todo ? (
          <span key={last.id} className="scan-last todo">
            <span className="truncate">
              {last.name}: {last.todo}
            </span>
          </span>
        ) : (
          at >= 0 && (
            <button
              key={last!.id}
              type="button"
              tabIndex={-1}
              title="Change this line"
              onClick={() => onEdit(at)}
              className="scan-last cursor-pointer"
            >
              <span className="truncate">{lines[at]!.itemName}</span>
              <b>× {Number(fq(lines[at]!.qty))}</b>
            </button>
          )
        )}
      </span>
      {invoice ? (
        <SelectInvoiceButton
          ref={button}
          busy={invoice.busy}
          onFile={invoice.onFile}
          className={className}
        />
      ) : (
        <ScanButton ref={button} onClick={() => scans.setOpen(true)} className={className} />
      )}
    </>
  );
}

/** The camera's window, and the question about a barcode no item has. */
export function ScanPopups<I extends ScanItem>({
  scans,
  items,
  refetch,
  note,
}: {
  scans: Scans<I>;
  /** The items a new line can take. */
  items: I[];
  refetch: () => Promise<I[] | undefined>;
  /** What else the number could be, where billing is by Serial No. */
  note?: string;
}) {
  return (
    <>
      <ScanDialog
        open={scans.open}
        onClose={() => scans.setOpen(false)}
        onCode={(scanned) => {
          scanSound(true);
          scans.push({ scanned });
        }}
      >
        {scans.done.length > 0 && (
          <ul className="m-0 flex list-none flex-col border-t border-border p-0">
            {scans.done.slice(0, 3).map((d, i) => (
              <li
                key={d.id}
                className={`flex items-baseline gap-3 border-b border-border px-1 py-2 text-[15px] ${i ? 'text-muted-foreground' : 'scan-fresh font-semibold'}`}
              >
                <span className="min-w-0 flex-1 truncate">{d.name}</span>
                {d.todo ? (
                  <span className="text-[13.5px] text-amber-700 dark:text-amber-400">{d.todo}</span>
                ) : (
                  <span className="font-mono">× {Number(fq(d.qty))}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </ScanDialog>
      <NewBarcode scans={scans} items={items} refetch={refetch} note={note} />
    </>
  );
}

/** "Which item is this?": asked once for each new barcode. */
function NewBarcode<I extends ScanItem>({
  scans,
  items,
  refetch,
  note,
}: Parameters<typeof ScanPopups<I>>[0]) {
  const barcode = scans.unknown;
  const queryClient = useQueryClient();
  const access = useAccess();
  const openNew = useNewMaster();
  const keeps = access.edit('Stock Item');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<I | null>(null);
  const [busy, setBusy] = useState(false);
  const saveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setFind('');
    setPicked(null);
  }, [barcode]);
  const shown = findItems(items, find);
  const pick = (i: I) => {
    setPicked(i);
    setTimeout(() => saveRef.current?.focus(), 0);
  };
  const close = () => scans.setUnknown(null);

  const save = async () => {
    if (!picked || barcode === null || busy) return;
    setBusy(true);
    try {
      let item = picked;
      if (keeps) {
        await unwrap(
          api.api['stock-items'][':code'].barcode.$put({
            param: { code: picked.code },
            json: { barcode },
          }),
        );
        void queryClient.invalidateQueries({ queryKey: ['stock-items'] });
        item = (await refetch())?.find((i) => i.code === picked.code) ?? picked;
      }
      close();
      scans.push({ item });
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(false);
  };

  return (
    <Dialog
      open={barcode !== null}
      onClose={close}
      title={['New', 'Barcode']}
      className="w-[520px]"
    >
      <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-3 max-sm:px-4">
        <div className="flex items-center gap-5 pl-1.5">
          <Bars small />
          <span className="min-w-0 break-all font-mono text-[17px] font-semibold">{barcode}</span>
        </div>
        <p className="m-0 text-[15px] leading-snug">
          <b className="font-semibold">Which item is this?</b>{' '}
          {keeps
            ? 'Choose it once. Next time it adds itself.'
            : 'Choose it to add it to this bill. Only someone who can use Stock Item can save its barcode.'}
          {note && ` ${note}`}
        </p>
        <div className="flex gap-2">
          <input
            value={find}
            autoFocus
            autoComplete="off"
            aria-label="Find the item"
            placeholder="Find the item"
            onChange={(e) => {
              setFind(e.target.value);
              setPicked(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (find.trim() && shown[0]) pick(shown[0]);
            }}
            className="field-box h-11 w-full min-w-0 px-3 text-[16px] text-foreground outline-none focus-visible:outline-none"
          />
          {keeps && access.view('Stock Item') && (
            <button
              type="button"
              onClick={() => {
                const made = barcode ?? '';
                close();
                scans.setOpen(false);
                openNew({
                  kind: 'item',
                  barcode: made,
                  onCreated: (code) =>
                    void refetch().then((all) => {
                      const item = all?.find((i) => i.code === code);
                      if (item) scans.push({ item });
                    }),
                });
              }}
              className="h-11 flex-none cursor-pointer whitespace-nowrap border-[1.5px] border-foreground px-4 text-[15px] font-semibold hover:bg-accent"
            >
              + New Item
            </button>
          )}
        </div>
        <div
          role="listbox"
          aria-label="Items"
          className="h-[min(248px,34vh)] overflow-y-auto border-[1.5px] border-foreground/30"
        >
          {!shown.length && (
            <p className="m-0 p-3 text-[14.5px] text-muted-foreground">
              {items.length ? 'No item matches.' : 'No items yet.'}
            </p>
          )}
          {/* Typing narrows a long list. */}
          {shown.slice(0, 80).map((i) => {
            const on = picked?.code === i.code;
            return (
              <button
                key={i.code}
                type="button"
                role="option"
                aria-selected={on}
                tabIndex={-1}
                onClick={() => pick(i)}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-foreground/10 px-3 py-1.5 text-left text-[15px] ${on ? 'bg-primary text-primary-foreground' : 'bg-transparent hover:bg-accent'}`}
              >
                <span className="min-w-0 flex-1">{i.name}</span>
                <span
                  className={`flex-none font-mono text-[12.5px] ${on ? '' : 'text-muted-foreground'}`}
                >
                  {i.code}
                </span>
              </button>
            );
          })}
        </div>
        {keeps && picked?.barcode && (
          <p role="alert" className="m-0 text-[14.5px] text-amber-700 dark:text-amber-400">
            {picked.name} has the barcode {picked.barcode}. This one will replace it.
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={close}
            className="flex h-12 cursor-pointer items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold hover:bg-accent"
          >
            Cancel
          </button>
          <button
            ref={saveRef}
            type="button"
            onClick={() => void save()}
            disabled={!picked || busy}
            className="flex h-12 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {keeps ? 'Save and Add' : 'Add to Bill'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
