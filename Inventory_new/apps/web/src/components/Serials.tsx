// Serial No. popups (2026-12-02, tyre dealers): typing a piece's serial numbers (opening stock,
// a stock journal's new pieces, a tyre received on a claim) and ticking them from the ones in
// stock (sales, returns, stock journal, claims).

import { cleanSerial } from '@qi/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  allowBlank = false,
  onSave,
  onClose,
}: {
  open: boolean;
  itemName: string;
  count: number;
  values: string[];
  /** Serial numbers that can't be changed here (sold since). */
  readOnly?: string[];
  /** Done with boxes still empty is fine: the bill's Add asks for the rest. */
  allowBlank?: boolean;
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
    if (blank >= 0 && !allowBlank) {
      setError(`Enter serial number ${blank + 1}.`);
      document.getElementById(`sn-${blank}`)?.focus();
      return;
    }
    const seen = new Set<string>();
    for (const s of clean.filter(Boolean)) {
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
                  autoFocus={
                    i ===
                    Math.max(
                      0,
                      list.findIndex((x) => !cleanSerial(x)),
                    )
                  }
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

/** A 34 px box, as the transaction pages have. */
const smallBox =
  'h-[34px] w-full min-w-0 field-box px-2.5 text-[15px] text-foreground outline-none focus-visible:outline-none';

/** A bill makes a box for every piece, up to this many: a barcode that lands in Quantity must not
 *  ask for millions. */
export const MOST_PIECES = 10_000;

export type SerialChoice = { serial: string; note?: string };

/** The `data-nav` of serial box `i` after the field `base` (Quantity): Enter walks Quantity →
 *  each box → the next field. */
export const serialNav = (base: number, i: number) => Number((base + (i + 1) / 1000).toFixed(3));

/**
 * Serial No. below the entry row (user's request, 2026-12-03): one box showing how many are
 * entered and the first few; Enter or a click opens a popup with one box per piece (a purchase,
 * new pieces) or the serial numbers in stock to tick (`choices`: a sale, pieces going out). The
 * item table keeps its room however many pieces there are.
 */
export function SerialBoxes({
  id,
  nav,
  itemName = '',
  count,
  values,
  choices,
  error,
  onChange,
}: {
  id: string;
  /** Add was pressed with serial numbers missing: the box turns red, and the popup opens as
   *  the cursor comes back to it. */
  error?: boolean;
  /** The `data-nav` of the field before; the box follows it. */
  nav: number;
  itemName?: string;
  count: number;
  values: string[];
  choices?: SerialChoice[];
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const list = Array.from({ length: count }, (_, i) => cleanSerial(values[i] ?? ''));
  const filled = list.filter(Boolean);
  const self = serialNav(nav, 0);
  // Done: on to the next field of the form (Add).
  const next = () =>
    setTimeout(() => {
      [...document.querySelectorAll<HTMLElement>('[data-nav]')]
        .filter((e) => Number(e.dataset.nav) > self)
        .sort((a, b) => Number(a.dataset.nav) - Number(b.dataset.nav))[0]
        ?.focus();
    }, 60);
  const close = (v?: string[]) => {
    setOpen(false);
    if (v) {
      onChange(v);
      next();
    }
  };

  if (count <= 0) return null;
  const full = filled.length === count;
  return (
    <div className="flex shrink-0 items-center gap-2.5 max-sm:flex-wrap">
      <span className="shrink-0 text-[13px] font-semibold text-muted-foreground">
        Serial No.<span className="text-destructive"> *</span>
      </span>
      <button
        type="button"
        id={id}
        data-nav={self}
        onClick={() => setOpen(true)}
        onFocus={() => error && !full && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          // Enter opens the popup until every piece has its number, then moves on.
          e.preventDefault();
          e.stopPropagation();
          if (full) next();
          else setOpen(true);
        }}
        className={`${smallBox} flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left ${error && !full ? 'field-error' : ''}`}
      >
        <span
          className={`shrink-0 px-1.5 text-xs font-semibold ${full ? 'bg-primary text-primary-foreground' : 'bg-destructive text-white'}`}
        >
          {filled.length}/{count}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-[14px]">
          {filled.length ? (
            filled.join(', ')
          ) : (
            <span className="font-sans text-muted-foreground">
              {choices ? 'Click to pick from the stock' : 'Click to enter serial numbers'}
            </span>
          )}
        </span>
        <span aria-hidden className="shrink-0 text-muted-foreground">
          ✎
        </span>
      </button>
      {choices ? (
        <SerialPickDialog
          open={open}
          itemName={itemName}
          choices={choices}
          selected={filled}
          max={count}
          onDone={(v) => close(v)}
          onClose={() => close()}
        />
      ) : (
        <SerialEntryDialog
          open={open}
          itemName={itemName}
          count={count}
          values={list}
          allowBlank
          onSave={(v) => close(v)}
          onClose={() => close()}
        />
      )}
    </div>
  );
}

/** One box of a sale: type part of a serial number or click to see them all; ↑ ↓ and Enter or
 *  a click pick one. Clearing the box frees the piece. */
export function SerialPickBox({
  id,
  nav,
  value,
  choices,
  error,
  onPick,
}: {
  id: string;
  nav?: number;
  value: string;
  choices: SerialChoice[];
  error?: boolean;
  onPick: (serial: string) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  // The list floats over the page, so a box in a scrolling row of boxes does not clip it.
  const ref = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number }>();
  const open = text !== null;
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = ref.current;
      if (!el || !el.offsetHeight) return;
      // The app zooms the page (--ui-scale): the box is measured in screen pixels, the list is
      // placed in the page body's own (a page inside it may have a zoom of its own).
      const z = document.body.getBoundingClientRect().width / document.body.offsetWidth || 1;
      const b = el.getBoundingClientRect();
      const r = { left: b.left / z, top: b.top / z, bottom: b.bottom / z, width: b.width / z };
      const vw = window.innerWidth / z;
      const vh = window.innerHeight / z;
      const up = vh - r.bottom < 232 && r.top > 232;
      setPos({
        left: Math.max(0, Math.min(r.left, vw - Math.max(r.width, 240) - 16)),
        width: r.width,
        ...(up ? { bottom: vh - r.top } : { top: r.bottom }),
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);
  const q = cleanSerial(text ?? '');
  const shown = text === null ? [] : choices.filter((c) => c.serial.includes(q));
  const pick = (s: string) => {
    setText(null);
    onPick(s);
  };
  return (
    <div className="relative min-w-0 flex-1">
      <input
        ref={ref}
        id={id}
        data-nav={nav}
        value={text ?? value}
        autoComplete="off"
        placeholder="Pick"
        onFocus={() => {
          setText('');
          setHi(0);
        }}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          setHi(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) =>
              Math.max(0, Math.min(shown.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1))),
            );
          } else if (e.key === 'Enter') {
            const c = shown.find((x) => x.serial === q) ?? shown[hi];
            if (c) {
              e.preventDefault();
              pick(c.serial);
            } else if (!q && value) {
              // Enter on a box already picked moves on as usual.
              setText(null);
            } else e.preventDefault();
          } else if (e.key === 'Delete' || (e.key === 'Backspace' && !text && value)) {
            e.preventDefault();
            pick('');
            setText('');
          } else if (e.key === 'Escape') setText(null);
        }}
        className={`${smallBox} font-mono uppercase ${error ? 'field-error' : ''}`}
      />
      {open &&
        pos &&
        // On the page body: a transformed parent would shift a fixed list.
        createPortal(
          <div
            onMouseDown={(e) => e.preventDefault()}
            style={{
              left: pos.left,
              top: pos.top,
              bottom: pos.bottom,
              width: `max(${pos.width}px, 240px)`,
            }}
            className="fixed z-50 max-h-56 max-w-[calc(100vw-32px)] overflow-y-auto border border-border bg-card shadow-lg"
          >
            {shown.length === 0 ? (
              <p className="m-0 px-2.5 py-2 text-[13px] text-muted-foreground">
                {choices.length ? 'No serial number matches.' : 'No serial numbers in stock.'}
              </p>
            ) : (
              shown.map((c, i) => (
                <button
                  key={c.serial}
                  type="button"
                  tabIndex={-1}
                  ref={(el) => {
                    if (i === hi) el?.scrollIntoView({ block: 'nearest' });
                  }}
                  onClick={() => pick(c.serial)}
                  className={`flex w-full items-center gap-3 px-2.5 py-1.5 text-left hover:bg-accent ${i === hi ? 'bg-accent' : ''}`}
                >
                  <span className="font-mono text-[14px]">{c.serial}</span>
                  {c.note && (
                    <span className="ml-auto text-[12px] text-muted-foreground">{c.note}</span>
                  )}
                </button>
              ))
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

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
