// Shared pieces of the Transactions screens (purchase_invoice_page.dart, sale_invoice_page.dart):
// the page, MDA's compact label-above fields, number boxes that select their text on focus, the
// type-to-search lookup with its "..." picker, and Enter moving through the fields in MDA's order.

import { useNavigate } from '@tanstack/react-router';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { BackButton } from '../../components/BackButton.tsx';
import { whenToastClosed } from '../../components/Toast.tsx';
import { Heading } from '../../components/ledger.tsx';
import { faIN, fq } from '../../format.ts';
import { preferences } from '../../prefs.ts';

/** A field box on these screens: the bordered box, a little tighter than on the masters so a
 *  whole bill fits one laptop screen, as MDA's does. */
export const boxClass = (error?: boolean) =>
  `h-[34px] w-full min-w-0 field-box px-2.5 text-[15px] text-foreground outline-none focus-visible:outline-none ${error ? 'field-error' : ''}`;

/** The ruled page: Back (to Transactions), the heading, MDA's chips, then the bill. */
export function TransactionPage({
  title,
  chips,
  children,
}: {
  title: [string, string];
  chips?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <section className="ledger-paper relative flex min-h-full flex-col gap-2 border border-border pb-3 pl-[76px] pr-8 pt-3 print:hidden max-md:px-4 max-md:pb-6 max-md:pt-4">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-[46px] w-px bg-ledger-margin max-md:hidden"
      />
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-[50px] w-px bg-ledger-margin max-md:hidden"
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-foreground pb-2 max-md:gap-x-3">
        <BackButton
          onClick={() =>
            void navigate({ to: '/app/section/$section', params: { section: 'transactions' } })
          }
        />
        <Heading
          as="h1"
          lead={title[0]}
          tail={title[1]}
          className="text-[30px] max-md:text-[28px]"
        />
        {chips}
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground pointer-coarse:hidden">
          Enter moves to the next field
        </span>
      </div>
      {children}
    </section>
  );
}

/** One of MDA's small coloured chips in the title bar. */
export const Chip = ({
  tone,
  children,
}: {
  tone: 'warn' | 'ok' | 'violet';
  children: ReactNode;
}) => (
  <span
    className={`border px-2 py-1 text-xs font-semibold ${
      tone === 'warn'
        ? 'border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
        : tone === 'violet'
          ? 'border-violet-600/40 bg-violet-500/10 text-violet-700 dark:text-violet-300'
          : 'border-primary-text/30 bg-accent text-primary-text'
    }`}
  >
    {children}
  </span>
);

/** A label above its field (`_field`); mandatory ones carry the red star. */
export function Cell({
  id,
  label,
  required,
  className,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className ?? ''}`}>
      {/* 14px: with the app's 0.85 zoom that is 12px on screen, the smallest a label should be
          (2026-12-05, "the bill pages look congested"). */}
      <label htmlFor={id} className="truncate text-[14px] font-medium text-muted-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      {children}
    </div>
  );
}

/** A read-only box (Purchase No., Tax, Amount, the other of Item Code / Item Name). */
export const ReadOnly = ({
  text,
  strong,
  right,
}: {
  text: string;
  strong?: boolean;
  right?: boolean;
}) => (
  <div
    className={`flex h-[34px] min-w-0 items-center border border-border bg-muted/50 px-2.5 text-[15px] ${
      strong ? 'font-mono font-bold' : ''
    } ${right ? 'justify-end font-mono' : ''}`}
  >
    <span className="truncate">{text}</span>
  </div>
);

/** A number box: digits and '.' only, right-aligned, its text selected on focus so typing
 *  replaces it, as in MDA. */
export function NumBox({
  id,
  nav,
  value,
  onChange,
  format,
  error,
}: {
  id: string;
  nav?: number;
  value: string;
  onChange: (v: string) => void;
  /** Tidies the figure on leaving the box: `fq` for a quantity, `fa` for a rate or amount. */
  format?: (v: number) => string;
  /** Red, as a box that needs fixing. */
  error?: boolean;
}) {
  return (
    <input
      id={id}
      data-nav={nav}
      value={value}
      inputMode="decimal"
      autoComplete="off"
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        if (!format) return;
        const tidy = format(Number(e.target.value) || 0);
        if (tidy !== e.target.value) onChange(tidy);
      }}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
      aria-invalid={error || undefined}
      className={`${boxClass(error)} text-right font-mono`}
    />
  );
}

/** Focuses the field with MDA's order number `n` (deferred a frame, as `_advanceTo`). A field
 *  that isn't drawn yet (the page still loading) is waited for, a few frames at most. */
export const focusNav = (n: number, tries = 10) =>
  requestAnimationFrame(() =>
    // A message popup holds the focus; the cursor moves once it's closed.
    whenToastClosed(() => {
      const el = document.querySelector<HTMLElement>(`[data-nav="${n}"]`);
      if (el) el.focus();
      else if (tries > 0) focusNav(n, tries - 1);
    }),
  );

/**
 * Enter moves to the next field in MDA's order (each field's `data-nav`), on the form's own
 * boxes only. A box that handles Enter itself (a date opening its calendar, a lookup taking the
 * highlighted match) marks the event handled and nothing moves. `after` overrides the next stop
 * for a field (Narration → Item, Disc Amt → Add).
 */
export function enterToNext(e: KeyboardEvent<HTMLElement>, after: Record<number, number> = {}) {
  if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey) return;
  const t = e.target as HTMLElement;
  if (t.tagName !== 'INPUT') return;
  const from = Number(t.dataset.nav);
  if (!from) return;
  e.preventDefault();
  if (after[from]) return focusNav(after[from]);
  const order = [...document.querySelectorAll<HTMLElement>('[data-nav]')]
    .filter((el) => !(el as HTMLInputElement).disabled)
    .map((el) => Number(el.dataset.nav))
    .filter((n) => n > from)
    .sort((a, b) => a - b);
  if (order.length) focusNav(order[0]!);
}

export type Ref = { code: string; name: string; extra?: string | null };

/** Records matching the typed text (code or name, anywhere), those starting with it first. */
function matchesOf<T extends Ref>(items: T[], needle: string): T[] {
  if (!needle) return items;
  const hit = items.filter(
    (o) => o.code.toLowerCase().includes(needle) || o.name.toLowerCase().includes(needle),
  );
  const starts = (o: T) =>
    o.code.toLowerCase().startsWith(needle) || o.name.toLowerCase().startsWith(needle);
  return [...hit.filter(starts), ...hit.filter((o) => !starts(o))];
}

/** The text with the typed part in bold, so it's clear why a record matched. */
function Mark({ text, needle }: { text: string; needle: string }) {
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-primary/15 font-semibold text-foreground">
        {text.slice(at, at + needle.length)}
      </mark>
      {text.slice(at + needle.length)}
    </>
  );
}

/**
 * MDA's `_combo`: type any part of the code or name and the matches drop down (nothing shows
 * until something is typed); ↑ ↓ move, Enter or a click picks. Leaving the box shows the chosen
 * record again — typed text that wasn't picked is dropped. A click in the box or ↓ opens the full
 * list (the "..." picker was removed at the user's request, 2026-10-25).
 */
export function Lookup<T extends Ref>({
  id,
  nav,
  value,
  items,
  hint,
  showCode,
  error,
  onChange,
  onFreeText,
  onBarcode,
}: {
  id: string;
  nav?: number;
  value: T | null;
  items: T[];
  hint: string;
  /** Takes typed text that matches nothing (a walk-in customer's name, 2026-11-14). */
  onFreeText?: (text: string) => void;
  /** Offered the typed text on Enter, with how many records match it; true when it was a barcode
   *  and has been dealt with (2026-12-26). */
  onBarcode?: (text: string, matches: number) => boolean;
  /** Item Code entry: the box reads the code alone; the name has its own box beside it. MDA's
   *  "CODE  -  Name" was changed at the user's request (2026-10-25). */
  showCode?: boolean;
  error?: boolean;
  onChange: (v: T) => void;
}) {
  const label = (o: T) => (showCode ? o.code : o.name);
  const shown = value ? label(value) : '';
  const [text, setText] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  /** The whole list, opened by a click in the box or ↓ (not by Enter arriving here). */
  const [browse, setBrowse] = useState(false);

  const q = (text ?? '').trim().toLowerCase();
  const matches =
    browse && (!q || q === shown.toLowerCase())
      ? items
      : text === null || !q || q === shown.toLowerCase()
        ? []
        : matchesOf(items, q);

  /** The list is wider than a narrow box; near the right edge of the screen it opens leftwards
   *  (anchored to the box's right side) so it never runs off the screen. */
  const boxRef = useRef<HTMLDivElement>(null);
  const [toLeft, setToLeft] = useState(false);
  const open = matches.length > 0;
  useLayoutEffect(() => {
    if (!open || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    const listWidth = Math.min(Math.max(r.width, 380), window.innerWidth - 32);
    setToLeft(r.left + listWidth > window.innerWidth - 16 && r.right - listWidth >= 16);
  }, [open]);

  const pick = (o: T) => {
    setText(null);
    setBrowse(false);
    onChange(o);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && !matches.length && items.length) {
      e.preventDefault();
      setBrowse(true);
      setHi(0);
    } else if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && text?.trim() && onBarcode?.(text.trim(), matches.length)) {
      e.preventDefault();
      setText(null);
      setBrowse(false);
    } else if (e.key === 'Enter' && matches.length) {
      // Enter takes the highlighted match; the screen then moves on.
      e.preventDefault();
      pick(matches[hi] ?? matches[0]!);
    } else if (e.key === 'Enter' && onFreeText && text !== null && text.trim()) {
      // Nothing matches: the typed text is taken as it is.
      onFreeText(text.trim());
      setText(null);
      setBrowse(false);
    } else if (e.key === 'Escape' && (text !== null || browse)) {
      e.preventDefault();
      setText(null);
      setBrowse(false);
    }
  };

  return (
    <div className="flex min-w-0 gap-1.5">
      <div ref={boxRef} className="relative min-w-0 flex-1">
        <input
          id={id}
          data-nav={nav}
          value={text ?? shown}
          placeholder={hint}
          autoComplete="off"
          onChange={(e) => {
            setText(e.target.value);
            setHi(0);
          }}
          onMouseDown={() => {
            setBrowse((b) => !b);
            setHi(0);
          }}
          onBlur={() => {
            if (onFreeText && text !== null && text.trim() && text.trim() !== shown)
              onFreeText(text.trim());
            setText(null);
            setBrowse(false);
          }}
          onKeyDown={onKeyDown}
          className={boxClass(error)}
        />
        {matches.length > 0 && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            className={`absolute ${toLeft ? 'right-0' : 'left-0'} top-full z-20 max-h-60 w-[max(100%,380px)] max-w-[calc(100vw-32px)] overflow-y-auto border border-border bg-card shadow-lg`}
          >
            {matches.map((o, i) => (
              <button
                key={o.code}
                type="button"
                tabIndex={-1}
                ref={(el) => {
                  if (i === hi) el?.scrollIntoView({ block: 'nearest' });
                }}
                onClick={() => pick(o)}
                className={`flex w-full gap-3 px-2.5 py-2 text-left text-sm hover:bg-accent ${i === hi ? 'bg-accent' : ''}`}
              >
                <span className="w-[74px] flex-none truncate font-mono text-xs leading-5 text-muted-foreground">
                  <Mark text={o.code} needle={q} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  <Mark text={o.name} needle={q} />
                </span>
                {o.extra && (
                  <span className="flex-none text-xs leading-5 text-muted-foreground">
                    {o.extra}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Location as a drop-down, for a screen that keeps it inside Other Details. One on an old bill
 *  stays listed even if its godown is gone. */
export const GodownSelect = ({
  id,
  value,
  godowns,
  onChange,
}: {
  id: string;
  value: string;
  godowns: { code: string; name: string }[];
  onChange: (name: string) => void;
}) => (
  <select
    id={id}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className={`${boxClass()} cursor-pointer`}
  >
    <option value="">None</option>
    {value && !godowns.some((g) => g.name === value) && <option value={value}>{value}</option>}
    {godowns.map((g) => (
      <option key={g.code} value={g.name}>
        {g.name}
      </option>
    ))}
  </select>
);

/** dd-MM-yyyy, the one date format shown across the software. */
export const dmy = (iso: string) => {
  // Only yyyy-MM-dd is turned round; anything else (a date typed as text before the box was a
  // date box, e.g. "22-10-2026") is shown as it was entered.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};

export const BAR_BTN =
  'flex h-11 cursor-pointer items-center justify-center border-[1.5px] border-foreground px-4 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-40';

/** One figure on a totals line ("Sub Total 1,049.99"). */
export const Total = ({ label, value }: { label: string; value: string }) => (
  <span className="flex items-baseline gap-2">
    <span className="text-[13px] text-muted-foreground">{label}</span>
    <span className="font-mono text-[15px] font-semibold">{value}</span>
  </span>
);

/** The bill's one big figure (Net Amount / Grand Total Rs.), set apart on the right of the
 *  totals so it's found at a glance (2026-12-05). */
export const GrandTotal = ({
  label,
  value,
  alert,
  inline,
}: {
  label: string;
  value: string;
  /** MDA shows "Grand Total Rs." in red. */
  alert?: boolean;
  /** Label beside the figure, for a one-line totals band. */
  inline?: boolean;
}) => (
  <div
    className={`flex flex-none justify-center border-l border-border pl-6 ${inline ? 'flex-row items-center gap-3' : 'flex-col items-end gap-0.5'} max-sm:flex-row max-sm:items-center max-sm:justify-between max-sm:border-l-0 max-sm:border-t max-sm:pl-0 max-sm:pt-2`}
  >
    <span
      className={`text-[13px] font-semibold ${alert ? 'text-destructive' : 'text-muted-foreground'}`}
    >
      {label}
    </span>
    <span className="font-mono text-[26px] font-bold leading-none tracking-tight">{value}</span>
  </div>
);

/** The totals band under the grid: the smaller figures (and any boxes) on the left, the
 *  big one on the right. A rule above it instead of another box (2026-12-05). */
export const TotalsBar = ({ children, grand }: { children: ReactNode; grand: ReactNode }) => (
  <div className="flex items-stretch gap-6 border-t border-border pt-2.5 max-sm:flex-col max-sm:gap-2">
    <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">{children}</div>
    {grand}
  </div>
);

export type GridCol<T> = {
  label: string;
  /** CSS grid track. */
  w: string;
  num?: boolean;
  cell: (line: T, index: number) => ReactNode;
};

/** The columns with each line's MRP under its Rate, where the company shows it. A column of its
 *  own pushed Edit and Remove out of sight on a laptop (2026-12-27); the tax columns give the
 *  Rate the room it needs. */
export const withMrp = <T,>(cols: GridCol<T>[], mrp?: (line: T) => number): GridCol<T>[] =>
  !mrp
    ? cols
    : cols.map((c) => {
        if (c.label === 'SGST' || c.label === 'CGST') return { ...c, w: '92px' };
        if (c.label === 'DisP') return { ...c, w: '60px' };
        if (c.label !== 'Rate') return c;
        const cell = (l: T, i: number) => (
          <>
            {c.cell(l, i)}
            {mrp(l) > 0 && (
              <small className="block text-[11px] leading-[1.1] text-muted-foreground">
                MRP {faIN(mrp(l))}
              </small>
            )}
          </>
        );
        return { ...c, w: '102px', cell };
      });

/** Changing a quantity in the table itself (owner, 2026-12-26), as a scanned item comes with 1. */
export type LineQty<T> = {
  of: (line: T) => { name: string; qty: number };
  /** Not a serial-numbered item's: its quantity is its serial numbers. */
  can: (line: T) => boolean;
  set: (i: number, qty: number) => void;
};

/** Enter, or leaving the box, takes the new quantity; Esc or an empty box keeps the old one. */
export function QtyCell({
  name,
  qty,
  onQty,
}: {
  name: string;
  qty: number;
  onQty: (qty: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const keep = useRef(false);
  // A scan has added to this line meanwhile: what the box held is old.
  useEffect(() => setText(null), [qty]);
  return (
    <input
      value={text ?? fq(qty)}
      aria-label={`Quantity of ${name}`}
      title="Type to change the quantity"
      inputMode="decimal"
      autoComplete="off"
      className="qty-cell"
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, ''))}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        keep.current = e.key === 'Escape';
        e.currentTarget.blur();
      }}
      onBlur={() => {
        const n = Math.round(Number(text) * 1000) / 1000;
        if (text !== null && !keep.current && n > 0 && n !== qty) onQty(n);
        keep.current = false;
        setText(null);
      }}
    />
  );
}

/** Only the tax that applies (user's request, 2026-11-13): IGST columns on an inter-state bill,
 *  else SGST and CGST. */
export const gstCols = <T,>(cols: GridCol<T>[], inter: boolean) =>
  cols.filter((c) => (inter ? !/^[SC]GST/.test(c.label) : !/^IGST/.test(c.label)));

/** Brings a line into view inside its own table, without moving the page. */
export const intoView = (row: HTMLElement | null) => {
  const box = row?.closest<HTMLElement>('.fd-lines, .item-grid');
  if (!row || !box) return;
  const [r, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
  if (r.top < b.top + 34 || r.bottom > b.bottom) box.scrollTop += r.top - b.top - b.height / 2;
};

/** The item grid under the entry row: tap a row to edit it, ✎ and ✕ on each. It fills the
 *  space left and scrolls on its own, sideways too on narrow screens; the page doesn't. */
export function ItemGrid<T>({
  cols,
  lines,
  empty,
  selected,
  minWidth = 1110,
  fresh,
  qty,
  onEdit,
  onRemove,
}: {
  cols: GridCol<T>[];
  lines: T[];
  empty: string;
  selected: number | null;
  minWidth?: number;
  /** The line a scan has just added to. */
  fresh?: { line: number; id: number } | null;
  /** The Qty. column can be typed in. */
  qty?: LineQty<T>;
  onEdit: (i: number) => void;
  onRemove: (i: number) => void;
}) {
  const tracks = { gridTemplateColumns: [...cols.map((c) => c.w), '64px'].join(' ') };
  return (
    <div className="item-grid flex min-h-[56px] flex-1 flex-col overflow-auto border border-border/70 bg-card max-lg:min-h-[180px] max-lg:flex-none">
      <div style={{ minWidth }}>
        <div
          style={tracks}
          className="sticky top-0 grid border-b border-border bg-muted text-[13px] font-medium text-muted-foreground"
        >
          {cols.map((c, i) => (
            <span key={i} className={`truncate px-2 py-[7px] ${c.num ? 'text-right' : ''}`}>
              {c.label}
            </span>
          ))}
          <span />
        </div>
        {lines.map((l, i) => (
          <div
            key={fresh?.line === i ? `scan-${fresh.id}` : i}
            ref={fresh?.line === i ? intoView : undefined}
            style={tracks}
            onClick={() => onEdit(i)}
            className={`${fresh?.line === i ? 'scan-fresh' : ''} grid cursor-pointer items-center border-b border-border/50 text-[14px] even:bg-muted/30 hover:bg-accent ${selected === i ? 'bg-accent!' : ''}`}
          >
            {cols.map((c, k) =>
              qty && c.label === 'Qty.' && qty.can(l) ? (
                <span key={k} className="px-1">
                  <QtyCell {...qty.of(l)} onQty={(n) => qty.set(i, n)} />
                </span>
              ) : (
                <span
                  key={k}
                  className={`truncate px-2 py-[7px] ${c.num ? 'text-right font-mono' : ''}`}
                >
                  {c.cell(l, i)}
                </span>
              ),
            )}
            <span className="flex justify-center gap-1">
              <button
                type="button"
                tabIndex={-1}
                title="Edit line"
                aria-label={`Edit line ${i + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(i);
                }}
                className="grid size-7 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
              >
                ✎
              </button>
              <button
                type="button"
                tabIndex={-1}
                title="Remove line"
                aria-label={`Remove line ${i + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(i);
                }}
                className="grid size-7 cursor-pointer place-items-center text-destructive"
              >
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>
      {/* Outside the wide rows, so it stays centred in what's visible. */}
      {lines.length === 0 && (
        <p className="sticky left-0 m-0 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}

/** The Code / Name switch beside an item panel's title: which box the item is typed in. */
export function EntryBySwitch({
  byCode,
  onChange,
}: {
  byCode: boolean;
  onChange: (byCode: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Enter item by" className="flex gap-3">
      {/* Listed in the order Company Settings › Item Entry puts first. */}
      {(preferences().itemEntry === 'code'
        ? (['Code', 'Name'] as const)
        : (['Name', 'Code'] as const)
      ).map((k) => {
        const on = (k === 'Code') === byCode;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={-1}
            onClick={() => !on && onChange(k === 'Code')}
            className={`flex cursor-pointer items-center gap-1.5 text-sm ${on ? 'font-semibold text-primary-text' : 'text-muted-foreground'}`}
          >
            <span
              aria-hidden="true"
              className={`grid size-4 place-items-center rounded-full border-[1.5px] ${on ? 'border-primary-text' : 'border-muted-foreground'}`}
            >
              {on && <span className="size-2 rounded-full bg-primary-text" />}
            </span>
            {k}
          </button>
        );
      })}
    </div>
  );
}

/** Runs a save at most once at a time: a second press (or Enter) while the first is still
 *  going does nothing. State updates are too slow for this; a ref isn't (added 2026-11-12). */
export function useOnce() {
  const running = useRef(false);
  return async (fn: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    try {
      await fn();
    } finally {
      running.current = false;
    }
  };
}
