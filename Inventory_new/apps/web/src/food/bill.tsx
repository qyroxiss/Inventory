// The pieces of a Food & Dairy bill (design/food-dairy): the ruled sheet, big choices, − / +
// quantity, the items, the total panel and the "Bill saved" popup. FoodSalesInvoice.tsx and
// FoodPurchaseInvoice.tsx put them together; what a bill does is in
// screens/transactions/salesBill.tsx and purchaseBill.tsx.
// The step numbers, their questions and the line beside the heading went, and the items got their
// full table with every column of the usual screen (owner, 2026-12-24).

import { f2 } from '@qi/core';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { SaveBar, useSmallScreen } from './phone.tsx';
import { fa, faIN, fq } from '../format.ts';
import { preferences } from '../prefs.ts';
import { Chip, NumBox, QtyCell, intoView, type LineQty } from '../screens/transactions/shared.tsx';

export const BACK = 'M19 12H5M11 18l-6-6 6-6';
const TICK = 'M5 12.5l4.5 4.5L19 7.5';

/** The ruled page: Back, the heading, then the bill. */
export function BillSheet({
  title,
  art,
  chip,
  children,
}: {
  title: [string, string];
  art: ReactNode;
  /** "Editing SB-0042". */
  chip?: ReactNode;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <section className="fd-sheet print:hidden">
      <span aria-hidden="true" className="fd-margin left-[46px]" />
      <span aria-hidden="true" className="fd-margin left-[50px]" />
      <div className="relative flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-foreground pb-[9px]">
        <button
          type="button"
          onClick={() =>
            void navigate({ to: '/app/section/$section', params: { section: 'transactions' } })
          }
          className="fd-btn"
        >
          <Icon d={BACK} size={18} width={2.2} />
          Back
        </button>
        <h1 className="m-0 font-serif text-[34px] font-normal leading-none">
          {title[0]} <span className="italic">{title[1]}</span>
        </h1>
        {chip}
        <span className="ml-auto pr-[124px] text-sm text-muted-foreground max-lg:hidden pointer-coarse:invisible">
          Enter moves to the next field
        </span>
        <span className="absolute bottom-0 right-1.5 w-[100px] max-lg:hidden">{art}</span>
      </div>
      {children}
    </section>
  );
}

/** On a phone the last scan sits beside the part's label, with Scan and the switch below them. */
export const BESIDE_LABEL = 'max-sm:-order-2 max-sm:flex-1 max-sm:justify-end';

/** The items part of the bill: its label, what's being edited and the Name / Code switch, then the
 *  entry boxes and the table. */
export function ItemsPart({
  label,
  editing,
  byCode,
  onByCode,
  tools,
  children,
}: {
  label: string;
  /** The line open for editing. */
  editing: number | null;
  byCode: boolean;
  onByCode: (byCode: boolean) => void;
  /** The Scan button. */
  tools?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="flex flex-1 flex-col gap-2">
      <div className="flex min-h-8.5 flex-none flex-wrap items-center gap-x-3.5 gap-y-1">
        <h2 className="ledger-label m-0 font-medium text-primary-text max-sm:-order-3">{label}</h2>
        {editing !== null && (
          <span className="flex max-sm:-order-3">
            <Chip tone="warn">Editing line {editing + 1}</Chip>
          </span>
        )}
        <span className="hidden basis-full max-sm:-order-1 max-sm:block" />
        <span className="ml-auto flex min-w-0 items-center gap-2.5 max-sm:contents">
          {tools}
          <EntryBy byCode={byCode} onChange={onByCode} />
        </span>
      </div>
      {children}
    </section>
  );
}

/** A label over its box. `flex` says how it shares its row ("3 1 190px"). */
export function Field({
  id,
  label,
  required,
  flex,
  className = '',
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  flex?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-[3px] ${className}`} style={flex ? { flex } : {}}>
      <label htmlFor={id} className="fd-label">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      {children}
    </div>
  );
}

/** A box that only shows something (Bill No, Amount, the other of Item Code / Item Name). */
export const Shown = ({ text, className = '' }: { text: string; className?: string }) => (
  <div className={`fd-ro ${className}`}>
    <span className="truncate">{text}</span>
  </div>
);

/** A figure the bill works out (Tax, Amount). A long one is drawn smaller, never cut off. */
export const Figure = ({ text }: { text: string }) => (
  <div className="fd-ro fd-figure" style={{ '--n': text.length } as CSSProperties}>
    <span>{text}</span>
  </div>
);

/** One of two big choices, with what it means beside it ("Cash  paid now"). */
export function Pick({
  id,
  label,
  help,
  on,
  onPick,
}: {
  id: string;
  label: string;
  help: string;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-labelledby={id}
      aria-describedby={`${id}-help`}
      tabIndex={-1}
      onClick={onPick}
      className="fd-pick"
    >
      <span>
        <span id={id}>{label}</span>{' '}
        <span id={`${id}-help`} className="text-sm font-normal">
          {help}
        </span>
      </span>
    </button>
  );
}

/** Name or Code: which box the item is typed in, the Company Settings choice first. */
function EntryBy({ byCode, onChange }: { byCode: boolean; onChange: (byCode: boolean) => void }) {
  const kinds = preferences().itemEntry === 'code' ? ['Code', 'Name'] : ['Name', 'Code'];
  return (
    <div role="radiogroup" aria-label="Enter item by" className="ml-auto flex flex-none">
      {kinds.map((k) => {
        const on = (k === 'Code') === byCode;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={-1}
            onClick={() => !on && onChange(k === 'Code')}
            className="fd-pick small"
          >
            {k}
          </button>
        );
      })}
    </div>
  );
}

/** The quantity, typed or stepped with − and +. */
export function QtyBox({
  id,
  nav,
  value,
  onChange,
}: {
  id: string;
  nav: number;
  value: string;
  onChange: (qty: string) => void;
}) {
  const step = (by: number) => onChange(fq(Math.max(0, (Number(value) || 0) + by)));
  const side =
    'fd-btn h-[42px] w-[30px] flex-none p-0 text-[23px] font-normal max-lg:w-9 max-sm:w-11';
  return (
    <div className="flex gap-1">
      <button
        type="button"
        tabIndex={-1}
        aria-label="One less"
        onClick={() => step(-1)}
        className={side}
      >
        −
      </button>
      <NumBox id={id} format={fq} nav={nav} value={value} onChange={onChange} />
      <button
        type="button"
        tabIndex={-1}
        aria-label="One more"
        onClick={() => step(1)}
        className={side}
      >
        +
      </button>
    </div>
  );
}

/** "Other Details…" with how many of its boxes are filled, and Description on a purchase. */
export const CountButton = ({
  label,
  count,
  nav,
  onClick,
  required,
  error,
  className = '',
}: {
  label: string;
  count: number;
  nav?: number;
  onClick: () => void;
  /** A compulsory box inside is still empty. */
  required?: boolean;
  /** Save is waiting for one of them. */
  error?: boolean;
  className?: string;
}) => (
  <button
    type="button"
    data-nav={nav}
    tabIndex={nav ? undefined : -1}
    onClick={onClick}
    className={`fd-btn ${error ? 'danger' : ''} ${className}`}
  >
    <span>
      {label}
      {required && <span className="text-destructive"> *</span>}
    </span>
    {count > 0 && (
      <span className="bg-primary px-1.5 text-xs text-primary-foreground">{count}</span>
    )}
  </button>
);

/** ✎ or ✕ at the end of a table's row; on a phone's card, the word. */
export const LineButton = ({
  i,
  what = 'line',
  word,
  sign,
  run,
  tone = '',
}: {
  i: number;
  /** What a row is called: "Edit line 1", "Remove entry 2". */
  what?: string;
  word: string;
  sign: string;
  run: (i: number) => void;
  tone?: string;
}) => (
  <button
    type="button"
    tabIndex={-1}
    title={`${word} ${what}`}
    aria-label={`${word} ${what} ${i + 1}`}
    onClick={(e) => {
      e.stopPropagation();
      run(i);
    }}
    className={`fd-act ${tone}`}
  >
    <span aria-hidden="true" className="sign">
      {sign}
    </span>
    <span className="word">{word}</span>
  </button>
);

type Line = {
  itemCode: string;
  itemName: string;
  hsnNo?: string | null;
  qty: number;
  rate: number;
  disP: number;
  disA: number;
  amount: number;
  sgstP: number;
  sgstA: number;
  cgstP: number;
  cgstA: number;
  igstP: number;
  igstA: number;
  lineTotal: number;
};

type Col<T> = {
  label: string;
  num?: boolean;
  /** Its own column only where the table is wide enough; else it's with another one: the code and
   *  the HSN under the name, a percent under its amount (.fd-table in food.css). */
  wide?: boolean;
  /** Left out where the table is too narrow for every column. */
  spare?: boolean;
  /** The line's full amount: a row of its own on a phone's card. */
  grand?: boolean;
  cell: (line: T, index: number) => ReactNode;
};

/** A grid of lines that scrolls inside itself: the line just added is brought into view. */
export function useNewestInView(lines: number) {
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef(lines);
  useEffect(() => {
    const g = grid.current;
    if (g && lines === before.current + 1) g.scrollTop = g.scrollHeight;
    before.current = lines;
  }, [lines]);
  return grid;
}

/** The bill's items: a table with every column of the usual screen, or cards on a phone. It is
 *  always there, its headings too, so it's clear where the items go. Tap one to change it. Only
 *  the tax that applies has columns. */
const mrpText = (v: number) => (v > 0 ? faIN(v) : '');

export function BillLines<T extends Line>({
  lines,
  byCode,
  interState,
  hsn,
  mrp,
  notes,
  selected,
  fresh,
  empty,
  qty,
  onEdit,
  onRemove,
}: {
  lines: T[];
  /** The code leads and the name follows, as the entry boxes do. */
  byCode: boolean;
  interState: boolean;
  /** An HSN Code column, as on the usual Sales Invoice. */
  hsn?: boolean;
  /** Each line's MRP, on a Purchase that shows it (Company Settings). */
  mrp?: (line: T) => number;
  /** Serial numbers or description lines, after the item. */
  notes: (line: T) => string[];
  selected: number | null;
  /** The line a scan has just added to. */
  fresh?: { line: number; id: number } | null;
  empty: string;
  /** The Qty. column can be typed in. */
  qty?: LineQty<T>;
  onEdit: (i: number) => void;
  onRemove: (i: number) => void;
}) {
  const under = (pct: number) => <small className="tuck">{f2(pct)}%</small>;
  const tax = (label: string, pct: (l: T) => number, amount: (l: T) => number): Col<T>[] => [
    { label: `${label} %`, num: true, wide: true, cell: (l) => f2(pct(l)) },
    {
      label,
      num: true,
      cell: (l) => (
        <>
          {faIN(amount(l))} {under(pct(l))}
        </>
      ),
    },
  ];
  const cols: Col<T>[] = [
    {
      label: byCode ? 'Item Name' : 'Item Code',
      wide: true,
      cell: (l) => (byCode ? l.itemName : l.itemCode),
    },
    {
      label: 'Qty.',
      num: true,
      cell: (l, i) =>
        qty?.can(l) ? <QtyCell {...qty.of(l)} onQty={(n) => qty.set(i, n)} /> : <b>{fq(l.qty)}</b>,
    },
    ...(mrp
      ? [{ label: 'MRP', num: true, wide: true, cell: (l: T) => mrpText(mrp(l)) } as Col<T>]
      : []),
    {
      label: 'Rate',
      num: true,
      cell: (l) => (
        <>
          {faIN(l.rate)} {!!mrp?.(l) && <small className="tuck">MRP {mrpText(mrp(l))}</small>}
        </>
      ),
    },
    { label: 'Disc %', num: true, wide: true, cell: (l) => f2(l.disP) },
    {
      label: 'Disc Amt',
      num: true,
      cell: (l) => (
        <>
          {faIN(l.disA)} {l.disP > 0 && under(l.disP)}
        </>
      ),
    },
    // Before tax. The first to go where the columns don't all fit; Total Amt always shows.
    { label: 'Amount', num: true, spare: true, cell: (l) => faIN(l.amount) },
    ...(interState
      ? tax(
          'IGST',
          (l) => l.igstP,
          (l) => l.igstA,
        )
      : [
          ...tax(
            'SGST',
            (l) => l.sgstP,
            (l) => l.sgstA,
          ),
          ...tax(
            'CGST',
            (l) => l.cgstP,
            (l) => l.cgstA,
          ),
        ]),
    { label: 'Total Amt', num: true, grand: true, cell: (l) => <b>{faIN(l.lineTotal)}</b> },
    ...(hsn ? [{ label: 'HSN Code', wide: true, cell: (l: T) => l.hsnNo } as Col<T>] : []),
  ];
  const grid = useNewestInView(lines.length);
  const cls = (c: Col<T>) =>
    `${c.num ? 'num' : ''} ${c.wide ? 'wide' : ''} ${c.spare ? 'spare' : ''} ${c.grand ? 'grand' : ''}`;
  return (
    <div ref={grid} className="fd-lines">
      <table className="fd-table">
        <thead>
          <tr>
            <th scope="col" className="sno">
              SNo.
            </th>
            <th scope="col">{byCode ? 'Item Code' : 'Item Name'}</th>
            {cols.map((c) => (
              <th key={c.label} scope="col" className={cls(c)}>
                {c.label}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {!lines.length && (
            <tr className="none">
              <td colSpan={cols.length + 3}>{empty}</td>
            </tr>
          )}
          {lines.map((l, i) => (
            <tr
              key={fresh?.line === i ? `scan-${fresh.id}` : i}
              ref={fresh?.line === i ? intoView : undefined}
              onClick={() => onEdit(i)}
              className={`cursor-pointer ${fresh?.line === i ? 'scan-fresh' : ''} ${selected === i ? 'on' : ''}`}
            >
              <td className="sno font-mono">{i + 1}</td>
              <th scope="row" className="name">
                <b>{byCode ? l.itemCode : l.itemName}</b>
                <small className="tuck">
                  {byCode ? l.itemName : l.itemCode}
                  {l.hsnNo && `, HSN ${l.hsnNo}`}
                </small>
                {notes(l).length > 0 && <small>{notes(l).join('  ·  ')}</small>}
              </th>
              {cols.map((c) => (
                <td key={c.label} className={cls(c)} data-label={c.label}>
                  {c.cell(l, i)}
                </td>
              ))}
              <td className="acts">
                <div>
                  <LineButton i={i} word="Edit" sign="✎" run={onEdit} />
                  <LineButton i={i} word="Remove" sign="✕" run={onRemove} tone="text-destructive" />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The bill's big figure, the smaller ones, then Save and the other buttons. */
export function TotalPanel({
  label,
  net,
  alert,
  figures,
  boxes,
  saveNav,
  saveLabel,
  saveOff,
  onSave,
  children,
}: {
  label: string;
  net: string;
  /** MDA shows "Grand Total Rs." in red. */
  alert?: boolean;
  /** Each smaller figure; one that doesn't apply is left out. */
  figures: ([string, string] | false)[];
  /** Boxes typed in here: the bill discount, the freight. */
  boxes: ReactNode;
  saveNav?: number;
  saveLabel: string;
  saveOff: boolean;
  onSave: () => void;
  /** The other buttons, two to a row where they fit. */
  children: ReactNode;
}) {
  // On a phone the total and Save stay at the foot of the page, however long the bill is.
  const small = useSmallScreen();
  const save = (
    <button
      type="button"
      data-nav={saveNav}
      onClick={onSave}
      disabled={saveOff}
      className="fd-btn main h-[60px] justify-between px-5 text-[19px]"
    >
      <span>{saveLabel}</span>
      <span aria-hidden="true" className="text-2xl">
        →
      </span>
    </button>
  );
  return (
    <>
      <aside aria-label="Bill total" className="w-[268px] flex-none max-lg:w-auto">
        <div className="fd-total">
          <div className="border-b-4 border-double border-foreground pb-[9px]">
            <span className={`font-semibold ${alert ? 'text-destructive' : ''}`}>{label}</span>
            <div
              // A crore and more still fits the panel.
              className={`font-mono font-semibold leading-[1.15] tracking-[-0.03em] ${net.length > 14 ? 'text-[24px]' : net.length > 12 ? 'text-[27px]' : net.length > 10 ? 'text-[31px]' : 'text-4xl'}`}
            >
              {net}
            </div>
          </div>
          <dl className="m-0">
            {figures.map(
              (f) =>
                f && (
                  <div
                    key={f[0]}
                    className="flex items-baseline justify-between gap-3 border-b border-border py-1.5"
                  >
                    <dt className="text-[15px] text-muted-foreground">{f[0]}</dt>
                    <dd className="m-0 font-mono text-[15.5px] font-medium">{f[1]}</dd>
                  </div>
                ),
            )}
          </dl>
          <div className="fd-small flex flex-wrap gap-x-2.5 gap-y-2">{boxes}</div>
          {!small && save}
          <div className="flex flex-wrap gap-2 [&>button]:grow [&>button]:px-2">{children}</div>
        </div>
      </aside>
      {small && (
        <SaveBar label={label} figure={net} alert={alert}>
          {save}
        </SaveBar>
      )}
    </>
  );
}

/**
 * The discount on the whole bill, as a % of its Total or as an amount. With a %, Discount Amount
 * shows what it comes to (owner, 2026-12-25); an amount typed there takes the %'s place.
 */
export function BillDiscountBoxes({
  id,
  nav,
  pct,
  amt,
  worked,
  onChange,
}: {
  /** The bill's own prefix: `si` or `pi`. */
  id: string;
  nav: [pct: number, amt: number];
  pct: string;
  amt: string;
  /** The discount as the bill works it out. */
  worked: number;
  onChange: (patch: { billDiscPct?: string; billDiscAmt?: string }) => void;
}) {
  const byPct = Number(pct) > 0;
  return (
    <>
      <Field id={`${id}-billDiscPct`} label="% On" flex="1 1 76px">
        <NumBox
          id={`${id}-billDiscPct`}
          nav={nav[0]}
          value={pct}
          onChange={(v) =>
            onChange(Number(v) > 0 ? { billDiscPct: v, billDiscAmt: fa(0) } : { billDiscPct: v })
          }
        />
      </Field>
      <Field id={`${id}-billDiscAmt`} label="Discount Amount" flex="1.5 1 116px">
        <NumBox
          id={`${id}-billDiscAmt`}
          format={fa}
          nav={nav[1]}
          value={byPct ? fa(worked) : amt}
          onChange={(v) => onChange({ billDiscAmt: v, billDiscPct: '0.00' })}
        />
      </Field>
    </>
  );
}

/** The Round Off box: it shows the figure that takes the bill to a whole rupee until another is
 *  typed, up or down (± turns it round, for a phone's number keys). Emptied, it fills itself again. */
export function RoundOffBox({
  id,
  nav,
  value,
  typed,
  onChange,
}: {
  id: string;
  nav?: number;
  value: number;
  typed: boolean;
  onChange: (v: number | null) => void;
}) {
  /** The text while it's being typed; the figure itself otherwise. */
  const [text, setText] = useState<string | null>(null);
  const read = (t: string) => (/\d/.test(t) ? Math.round(Number(t) * 100) / 100 || 0 : null);
  return (
    <span className="field-box flex h-[42px] w-full items-center">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Change the round off between plus and minus"
        title="Plus or minus"
        disabled={value === 0}
        onClick={() => {
          setText(null);
          onChange(-value);
        }}
        className="h-full w-7 flex-none cursor-pointer border-0 border-r border-border bg-transparent font-mono text-base text-muted-foreground disabled:cursor-default disabled:opacity-40"
      >
        ±
      </button>
      <input
        id={id}
        data-nav={nav}
        value={text ?? fa(value)}
        inputMode="decimal"
        autoComplete="off"
        title={
          typed
            ? 'Empty this box to round off by itself again'
            : 'Fills by itself; type to change it'
        }
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/[^0-9.-]/g, '').replace(/(?!^)-/g, '');
          setText(t);
          if (!Number.isNaN(Number(t)) || !/\d/.test(t)) onChange(read(t));
        }}
        onBlur={() => setText(null)}
        className="h-full w-full min-w-0 border-0 bg-transparent px-1.5 text-right font-mono text-inherit outline-none"
      />
    </span>
  );
}

export type SavedBill = { billNo: string; name: string; net: number; isNew: boolean };

/** After Save: which bill, for whom and how much, with what people do next. */
export function SavedPopup({
  bill,
  printLabel,
  onPrint,
  onClose,
}: {
  bill: SavedBill | null;
  printLabel: string;
  onPrint: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={!!bill}
      onClose={onClose}
      title={['Bill', bill?.isNew === false ? 'updated' : 'saved']}
      scanCloses
      className="w-[440px] border-primary-text!"
    >
      {bill && (
        <div className="flex flex-col gap-4 px-[26px] pb-6 pt-3">
          <p role="status" className="m-0 flex items-center gap-3 text-base">
            <span
              aria-hidden="true"
              className="grid size-9 flex-none place-items-center rounded-full bg-primary text-primary-foreground"
            >
              <Icon d={TICK} size={22} width={2.6} />
            </span>
            <span>
              <span className="font-mono">{bill.billNo}</span> for{' '}
              <b className="font-semibold">{bill.name}</b>
            </span>
          </p>
          <p className="m-0 border-b-4 border-t-2 border-double border-foreground py-2.5 font-mono text-[32px] font-semibold leading-tight [border-top-style:solid]">
            ₹{faIN(bill.net)}
          </p>
          <div className="flex gap-2.5">
            <button type="button" onClick={onPrint} className="fd-btn h-[52px] flex-1 text-base">
              {printLabel}
            </button>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="fd-btn main h-[52px] flex-1 text-base"
            >
              New Bill
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
