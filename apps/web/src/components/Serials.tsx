// Serial No. popups (2026-12-02, tyre dealers): typing a piece's serial numbers (opening stock,
// a stock journal's new pieces, a tyre received on a claim) and ticking them from the ones in
// stock (sales, returns, stock journal, claims).

import { cleanSerial } from '@qi/core';
import { useEffect, useMemo, useState } from 'react';
import { Dialog } from './Dialog.tsx';
import { inputClass } from './master.tsx';

const btn =
  'flex h-11 cursor-pointer items-center border-[1.5px] border-foreground px-5 text-[15px] font-semibold disabled:opacity-60';
const btnMain =
  'flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:opacity-60';

/** Typing serial numbers: exactly `count` boxes. Pasting a list into a box fills it and the
 *  ones after it. */
export function SerialEntryDialog({
  open,
  itemName,
  count,
  values,
  readOnly = [],
  onSave,
  onClose,
}: {
  open: boolean;
  itemName: string;
  count: number;
  values: string[];
  /** Serial numbers that can't be changed here (sold since). */
  readOnly?: string[];
  onSave: (serials: string[]) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<string[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setList(Array.from({ length: count }, (_, i) => values[i] ?? ''));
    setError('');
    // Filled once as it opens: the caller's lists are new on every render.
  }, [open]);
  const locked = new Set(readOnly);

  const setAt = (i: number, v: string) => {
    const parts = v
      .split(/[\n,;\t]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    setList((l) => {
      const next = [...l];
      if (parts.length > 1) parts.forEach((p, k) => i + k < next.length && (next[i + k] = p));
      else next[i] = v;
      return next;
    });
    setError('');
  };

  const done = () => {
    const clean = list.map(cleanSerial);
    const blank = clean.findIndex((s) => !s);
    if (blank >= 0) {
      setError(`Enter serial number ${blank + 1}.`);
      document.getElementById(`sn-${blank}`)?.focus();
      return;
    }
    const seen = new Set<string>();
    for (const s of clean) {
      if (seen.has(s)) return setError(`Serial No. ${s} is entered twice.`);
      seen.add(s);
    }
    onSave(clean);
  };

  return (
    <Dialog open={open} onClose={onClose} title={['Serial', 'No.']} className="w-[560px]">
      <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-3">
        <p className="m-0 text-[14px] text-muted-foreground">
          {itemName} · {count} piece{count === 1 ? '' : 's'}, one serial number each. A list can be
          pasted into the first box.
        </p>
        {count === 0 ? (
          <p className="m-0 text-[14px]">Enter the quantity first.</p>
        ) : (
          <div className="grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 max-sm:grid-cols-1">
            {list.map((v, i) => (
              <label key={i} className="flex items-center gap-2">
                <span className="w-7 shrink-0 text-right font-mono text-[12px] text-muted-foreground">
                  {i + 1}
                </span>
                <input
                  id={`sn-${i}`}
                  value={v}
                  autoFocus={i === 0}
                  autoComplete="off"
                  readOnly={locked.has(cleanSerial(v))}
                  onChange={(e) => setAt(i, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const next = document.getElementById(`sn-${i + 1}`);
                    if (next) next.focus();
                    else done();
                  }}
                  className={`${inputClass()} font-mono uppercase read-only:text-muted-foreground`}
                />
              </label>
            ))}
          </div>
        )}
        {error && <p className="m-0 text-[14px] font-semibold text-destructive">{error}</p>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className={btn}>
            Cancel
          </button>
          <button type="button" onClick={done} className={btnMain}>
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export type SerialChoice = { serial: string; note?: string };

/** Ticking serial numbers from those that can go: the quantity follows the ticks. */
export function SerialPickDialog({
  open,
  itemName,
  choices,
  selected,
  max,
  onDone,
  onClose,
}: {
  open: boolean;
  itemName: string;
  choices: SerialChoice[];
  selected: string[];
  /** The most that can be ticked (a return's quantity left), if any. */
  max?: number;
  onDone: (serials: string[]) => void;
  onClose: () => void;
}) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [find, setFind] = useState('');
  useEffect(() => {
    if (!open) return;
    setTicked(new Set(selected));
    setFind('');
  }, [open]);
  // What's already on the line stays listed even though it isn't "in stock" any more.
  const all = useMemo((): SerialChoice[] => {
    const have = new Set(choices.map((c) => c.serial));
    return [...selected.filter((s) => !have.has(s)).map((serial) => ({ serial })), ...choices];
  }, [choices, selected]);
  const shown = all.filter((c) => c.serial.includes(cleanSerial(find)));
  const toggle = (s: string) =>
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(s)) n.delete(s);
      else if (max === undefined || n.size < max) n.add(s);
      return n;
    });

  return (
    <Dialog open={open} onClose={onClose} title={['Serial', 'No.']} className="w-[520px]">
      <div className="flex flex-col gap-3 px-[26px] pb-[22px] pt-3">
        <p className="m-0 text-[14px] text-muted-foreground">
          {itemName} · tick the pieces{max !== undefined ? ` (up to ${max})` : ''}. Sold ones
          aren&apos;t listed.
        </p>
        <input
          value={find}
          autoFocus
          autoComplete="off"
          placeholder="Find serial no."
          onChange={(e) => setFind(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            const exact =
              shown.find((c) => c.serial === cleanSerial(find)) ??
              (shown.length === 1 ? shown[0] : undefined);
            if (exact) {
              toggle(exact.serial);
              setFind('');
            }
          }}
          className={`${inputClass()} font-mono uppercase`}
        />
        <div className="max-h-[45vh] overflow-y-auto border-[1.5px] border-foreground/30">
          {shown.length === 0 ? (
            <p className="m-0 p-3 text-[14px] text-muted-foreground">
              {all.length
                ? 'No serial number matches.'
                : 'No serial numbers in stock for this item.'}
            </p>
          ) : (
            shown.map((c) => (
              <label
                key={c.serial}
                className="flex cursor-pointer items-center gap-3 border-b border-foreground/10 px-3 py-2 last:border-b-0 hover:bg-muted"
              >
                <input
                  type="checkbox"
                  checked={ticked.has(c.serial)}
                  onChange={() => toggle(c.serial)}
                  className="size-4 accent-primary"
                />
                <span className="font-mono text-[14px]">{c.serial}</span>
                {c.note && (
                  <span className="ml-auto text-[12px] text-muted-foreground">{c.note}</span>
                )}
              </label>
            ))
          )}
        </div>
        <div className="flex items-center justify-between gap-2.5">
          <span className="text-[14px] font-semibold">{ticked.size} ticked</span>
          <div className="flex gap-2.5">
            <button type="button" onClick={onClose} className={btn}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onDone(all.map((c) => c.serial).filter((s) => ticked.has(s)))}
              className={btnMain}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
