// A report on a phone or tablet in a Food & Dairy book (owner, 2026-12-25): each row is a card, so no figure
// is cut off at the side. The name and the figure that matters come first, the date and numbers
// under them, the other figures below; "All details" shows every column. The totals stay at the foot.
// The printout is still the table (shared.tsx).

import { useState, type ReactNode } from 'react';
import type { Col } from './shared.tsx';

/** These say what they are without a label. */
const PLAIN = /^(Date|When|Voucher|Voucher No|Bill No|Bill Date|Code|Type|Mode|User|Action)$/;
/** Figures shown before "All details". */
const SOME = 3;

const blank = (v: ReactNode) => v === '' || v === null || v === undefined || v === false;
const nothing = (v: ReactNode) =>
  blank(v) || (typeof v === 'string' && /^(—|-?0(\.0+)?%?)$/.test(v.trim()));

/** The name of a row: its widest text column. */
const nameOf = <T,>(cols: Col<T>[]) =>
  cols.find((c) => !c.num && c.w.startsWith('minmax(')) ?? cols.find((c) => !c.num) ?? cols[0]!;
/** The figures that matter: those marked, or the last one. */
const mainOf = <T,>(cols: Col<T>[]) => {
  const marked = cols.filter((c) => c.main);
  return marked.length ? marked : cols.filter((c) => c.num).slice(-1);
};

const Pairs = ({ of }: { of: [head: string, value: ReactNode, text?: boolean][] }) => (
  <dl className="rp-pairs">
    {of.map(([head, value, text]) => (
      // A long value (a GSTIN, a remark) takes the room of two.
      <div key={head} className={text && String(value).length > 13 ? 'long' : ''}>
        <dt>{head}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

function RowCard<T>({
  cols,
  row,
  onOpen,
  className,
}: {
  cols: Col<T>[];
  row: T;
  onOpen?: () => void;
  className: string;
}) {
  const [all, setAll] = useState(false);
  const name = nameOf(cols);
  const leads = mainOf(cols);
  // Of a debit and a credit, the one that has a figure.
  const main = leads.find((c) => !nothing(c.cell(row))) ?? leads.find((c) => !blank(c.cell(row)));
  const rest = cols.filter((c) => c !== name && c !== main);
  const plain = rest.filter((c) => PLAIN.test(c.head) && !nothing(c.cell(row)));
  const others = rest.filter((c) => !plain.includes(c) && !blank(c.cell(row)));
  const filled = others.filter((c) => !nothing(c.cell(row)));
  // A row of nothing but zeros still says so.
  const first = (filled.length || main ? filled : others).slice(0, SOME);
  const more = others.length > first.length;
  const pairs = (list: Col<T>[]) =>
    list.map((c): [string, ReactNode, boolean] => [c.head, c.cell(row), !c.num]);
  const title = name.cell(row);
  return (
    <li className={`rp-card ${onOpen ? 'cursor-pointer' : ''} ${className}`} onClick={onOpen}>
      <div className="top">
        <b>{blank(title) ? '—' : title}</b>
        {main && (
          <span className="fig">
            {main.cell(row)}
            <small>{main.head}</small>
          </span>
        )}
      </div>
      {(plain.length > 0 || more) && (
        <div className="mid">
          <p>
            {plain.map((c) => (
              <span key={c.head}>{c.cell(row)}</span>
            ))}
          </p>
          {more && (
            <button
              type="button"
              aria-expanded={all}
              onClick={(e) => {
                e.stopPropagation();
                setAll(!all);
              }}
            >
              {all ? 'Less' : 'All details'}
            </button>
          )}
        </div>
      )}
      <Pairs of={pairs(all ? others : first)} />
    </li>
  );
}

export function ReportCards<T>({
  cols,
  rows,
  rowKey,
  empty,
  muted,
  onRow,
  fullRow,
  rowClass,
}: {
  cols: Col<T>[];
  rows: T[];
  rowKey: (r: T) => string;
  empty: string;
  muted?: (r: T) => boolean;
  onRow?: (r: T) => void;
  fullRow?: (r: T) => ReactNode | null;
  rowClass?: (r: T) => string;
}) {
  const [all, setAll] = useState(false);
  const figures = cols.filter((c) => c.num && !blank(c.total));
  const main = mainOf(cols).filter((c) => figures.includes(c));
  const others = figures.filter((c) => !main.includes(c));
  return (
    <div className="rp-cards print:hidden">
      {rows.length === 0 && <p className="none">{empty}</p>}
      <ul>
        {rows.map((r) => {
          const full = fullRow?.(r);
          if (full != null)
            return (
              <li key={rowKey(r)} className="rp-head">
                {full}
              </li>
            );
          return (
            <RowCard
              key={rowKey(r)}
              cols={cols}
              row={r}
              onOpen={onRow ? () => onRow(r) : undefined}
              className={`${muted?.(r) ? 'text-muted-foreground line-through' : ''} ${rowClass?.(r) ?? ''}`}
            />
          );
        })}
      </ul>
      {figures.length > 0 && rows.length > 0 && (
        <div className="rp-total">
          {all && <Pairs of={others.map((c) => [c.head, c.total])} />}
          <div className="top">
            <span className="name">
              <b>Total</b>
              {others.length > 0 && (
                <button type="button" aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? 'Less' : 'All totals'}
                </button>
              )}
            </span>
            {main.map((c) => (
              <span key={c.head} className="fig">
                {c.total}
                <small>{c.head}</small>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
