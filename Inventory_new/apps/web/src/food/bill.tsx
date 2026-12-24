// The pieces of a Food & Dairy bill (approved design, 2026-12-24: design/food-dairy): the ruled
// sheet, its three numbered steps, big choices, − / + quantity, the items, the total panel and
// the "Bill saved" popup. FoodSalesInvoice.tsx and FoodPurchaseInvoice.tsx put them together;
// what a bill does is in screens/transactions/salesBill.tsx and purchaseBill.tsx.

import { f2 } from '@qi/core';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { faIN, fq } from '../format.ts';
import { preferences } from '../prefs.ts';
import { NumBox } from '../screens/transactions/shared.tsx';

const BACK = 'M19 12H5M11 18l-6-6 6-6';
const TICK = 'M5 12.5l4.5 4.5L19 7.5';

/** The ruled page: Back, the heading with its plain-word line, then the bill. */
export function BillSheet({
  title,
  help,
  art,
  chip,
  children,
}: {
  title: [string, string];
  help: string;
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
        <span className="text-[15px] text-muted-foreground">{help}</span>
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

/** One of the bill's numbered steps ("1  Who is buying?"), its number in the red margin. */
export function Step({
  no,
  title,
  aside,
  className = '',
  children,
}: {
  no: number;
  title: [string, string];
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`relative flex flex-col gap-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
        <span aria-hidden="true" className="fd-no">
          {no}
        </span>
        <h2 className="m-0 font-serif text-[27px] font-normal leading-none">
          {title[0]} <span className="italic">{title[1]}</span>
        </h2>
        {aside}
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

/** A fact beside a step's heading ("State  Uttar Pradesh"). */
export const Fact = ({ label, value }: { label: string; value: string }) => (
  <span className="text-[14.5px]">
    <span className="fd-label">{label}</span>&nbsp; <span className="font-medium">{value}</span>
  </span>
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
export function EntryBy({
  byCode,
  onChange,
}: {
  byCode: boolean;
  onChange: (byCode: boolean) => void;
}) {
  const kinds = preferences().itemEntry === 'code' ? ['Code', 'Name'] : ['Name', 'Code'];
  return (
    <div role="radiogroup" aria-label="Enter item by" className="ml-auto flex">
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
  const side = 'fd-btn h-[42px] w-11 flex-none p-0 text-[23px] font-normal';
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
  className = '',
}: {
  label: string;
  count: number;
  nav?: number;
  onClick: () => void;
  className?: string;
}) => (
  <button
    type="button"
    data-nav={nav}
    tabIndex={nav ? undefined : -1}
    onClick={onClick}
    className={`fd-btn ${className}`}
  >
    {label}
    {count > 0 && (
      <span className="bg-primary px-1.5 text-xs text-primary-foreground">{count}</span>
    )}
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
};

/** The bill's items: a table, or cards on a phone. Tap one to change it. Only the tax that
 *  applies has a column; a discount's or tax's percent sits under its amount. */
export function BillLines<T extends Line>({
  lines,
  byCode,
  interState,
  notes,
  selected,
  empty,
  onEdit,
  onRemove,
}: {
  lines: T[];
  /** The code leads and the name follows, as the entry boxes do. */
  byCode: boolean;
  interState: boolean;
  /** Serial numbers or description lines, after the item. */
  notes: (line: T) => string[];
  selected: number | null;
  empty: string;
  onEdit: (i: number) => void;
  onRemove: (i: number) => void;
}) {
  if (!lines.length)
    return <p className="m-0 p-[18px] text-center text-base text-muted-foreground">{empty}</p>;
  const taxes: { label: string; amount: (l: T) => number; pct: (l: T) => number }[] = interState
    ? [{ label: 'IGST', amount: (l) => l.igstA, pct: (l) => l.igstP }]
    : [
        { label: 'SGST', amount: (l) => l.sgstA, pct: (l) => l.sgstP },
        { label: 'CGST', amount: (l) => l.cgstA, pct: (l) => l.cgstP },
      ];
  return (
    <div className="fd-lines">
      <table className="fd-table">
        <thead>
          <tr>
            <th scope="col" className="sno">
              SNo.
            </th>
            <th scope="col">Item</th>
            {['Qty.', 'Rate', 'Discount', 'Amount', ...taxes.map((t) => t.label)].map((h) => (
              <th key={h} scope="col" className="num">
                {h}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Change</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr
              key={i}
              onClick={() => onEdit(i)}
              className={`cursor-pointer ${selected === i ? 'on' : ''}`}
            >
              <td className="sno font-mono">{i + 1}</td>
              <th scope="row" className="name">
                <b>{byCode ? l.itemCode : l.itemName}</b>
                <small>
                  {byCode ? l.itemName : l.itemCode}
                  {l.hsnNo && `, HSN ${l.hsnNo}`}
                </small>
                {notes(l).length > 0 && <small>{notes(l).join('  ·  ')}</small>}
              </th>
              <td className="num" data-label="Qty.">
                <b>{fq(l.qty)}</b>
              </td>
              <td className="num" data-label="Rate">
                {faIN(l.rate)}
              </td>
              <td className="num" data-label="Discount">
                {faIN(l.disA)}
                {l.disP > 0 && <small>{f2(l.disP)}%</small>}
              </td>
              <td className="num" data-label="Amount">
                <b>{faIN(l.amount)}</b>
              </td>
              {taxes.map((t) => (
                <td key={t.label} className="num" data-label={t.label}>
                  {faIN(t.amount(l))}
                  <small>{f2(t.pct(l))}%</small>
                </td>
              ))}
              <td className="acts">
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Edit line ${i + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(i);
                    }}
                    className="fd-link"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Remove line ${i + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(i);
                    }}
                    className="fd-link text-destructive"
                  >
                    Remove
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Step 3: the bill's big figure, the smaller ones, then Save and the other buttons. */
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
  return (
    <aside aria-label="Bill total" className="w-[268px] flex-none max-lg:w-auto">
      <div className="fd-total">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="font-serif text-[38px] leading-none text-primary-text"
          >
            3
          </span>
          <h2 className="m-0 font-serif text-[27px] font-normal leading-none">
            Check and <span className="italic">save</span>
          </h2>
        </div>
        <div className="border-b-4 border-t-2 border-double border-foreground pb-[9px] pt-2.5 [border-top-style:solid]">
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
        <div className="fd-small flex gap-2.5">{boxes}</div>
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
        <div className="flex flex-wrap gap-2 [&>button]:grow [&>button]:px-2">{children}</div>
      </div>
    </aside>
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
