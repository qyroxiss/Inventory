// GSTR-9, the annual return (docs/design/GST-REPORTS.md §GSTR-9; owner, 2026-12-25). One button
// per part of the form. The year's bills fill what they can; the rest are boxes to type in, kept
// for the year by Save. Every total and difference is worked out as you type (core gstr9).

import {
  G9_COL_LABEL,
  G9_EXEMPT_TURNOVER,
  G9_MAX,
  GSTR9_TABLES,
  g9CanType,
  g9Key,
  gstr9,
  gstr9File,
  gstr9Messages as gm,
  type G9Col,
  type G9Row,
  type G9Table,
  type G9Typed,
  type G9Values,
} from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useCanEdit } from '../../access.tsx';
import { api, unwrap } from '../../api.ts';
import { toast, whenToastClosed } from '../../components/Toast.tsx';
import { fa } from '../../format.ts';
import { ReportPage, amt, useBook } from '../reports/shared.tsx';
import { boxClass, dmy } from '../transactions/shared.tsx';
import { ExportButtons, sheetOf } from './gst-export.tsx';
import { HsnTable, hsnCols } from './GstReports.tsx';
import './gstr9.css';

/** Where each part's figures come from, in plain words. */
const HELP: Record<string, string> = {
  '4': 'Filled from your sales and sales returns. Type the other rows only if you had such sales.',
  '5': 'Filled from sales of items at 0% GST. Type the other rows only if you had such sales.',
  '6': 'Filled from purchases whose supplier has a GSTIN. If your GSTR-3B returns took a different total, type it in 6A.',
  '7': 'Type only the credit you gave back, or could not take.',
  '8': 'Copy 8A from the GST portal (GSTR-9, Table 8A). Row D shows the credit that does not match.',
  '9': "Tax payable is filled from your sales. Copy the paid amounts from the year's GSTR-3B returns.",
  '10': "Only for this year's bills corrected in next year's returns, filed up to 30 November.",
  '14': 'Filled from 10 and 11. Type what you paid.',
  '15': 'This part may be left blank.',
  '17': 'Sales by HSN code, less returns.',
  '18': 'Purchases by HSN code. This part may be left blank.',
};

const TABS = [
  ...GSTR9_TABLES.map((t) => ({ key: t.key, no: t.no, tab: t.tab })),
  { key: '17', no: '17', tab: 'HSN Sales' },
  { key: '18', no: '18', tab: 'HSN Purchases' },
];

/** "1,250.50" → 1250.5; null when it isn't an amount. */
const read = (s: string) => {
  const t = s.replace(/[,\s]/g, '');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
};
const problem = (s: string) => {
  if (!s.trim()) return '';
  const n = read(s);
  return n === null ? gm.badNumber : Math.abs(n) > G9_MAX ? gm.tooBig : '';
};
const asText = (typed: G9Typed) =>
  Object.fromEntries(Object.entries(typed).map(([k, n]) => [k, fa(n)]));

export function Gstr9Screen() {
  const canEdit = useCanEdit();
  const book = useBook();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['gst', 'gstr9'],
    queryFn: () => unwrap(api.api.gst.gstr9.$get()),
  });
  const r = q.data;
  const [tab, setTab] = useState('4');
  /** What is in the boxes; one left out, or blank, is not typed. */
  const [boxes, setBoxes] = useState<Record<string, string> | null>(null);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (r && !changed) setBoxes(asText(r.typed));
  }, [r]);

  const typed = useMemo(() => {
    const out: G9Typed = {};
    for (const [k, s] of Object.entries(boxes ?? {})) {
      const n = read(s);
      if (n !== null) out[k] = n;
    }
    return out;
  }, [boxes]);
  const v = useMemo(() => (r ? gstr9(r.auto as G9Values, typed) : null), [r, typed]);

  if (!r || !v || !boxes)
    return (
      <ReportPage section="gst-reports" title={['GSTR-9', '']} subtitle="" filters={null}>
        {null}
      </ReportPage>
    );

  const set = (key: string, s: string) => {
    setBoxes({ ...boxes, [key]: s });
    setChanged(true);
  };
  /** Every box is an amount; if not, it opens the one that isn't and says so. */
  const allRead = () => {
    const bad = Object.entries(boxes).find(([, s]) => problem(s));
    if (!bad) return true;
    const [key, s] = bad;
    const t = GSTR9_TABLES.find((x) =>
      x.rows.some((row) => x.cols.some((c) => g9Key(row.id, c) === key)),
    );
    if (t) setTab(t.key);
    toast(problem(s), 'error');
    whenToastClosed(() => document.getElementById(`g9-${key}`)?.focus());
    return false;
  };
  const save = async () => {
    if (!allRead()) return;
    setBusy(true);
    try {
      await unwrap(api.api.gst.gstr9.$put({ json: { values: typed } }));
      setChanged(false);
      await queryClient.invalidateQueries({ queryKey: ['gst', 'gstr9'] });
      toast(gm.saved);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const table = GSTR9_TABLES.find((t) => t.key === tab);
  const turnover = v['5N']?.taxable ?? 0;
  const off = Object.values(v['6J'] ?? {}).some((n) => n !== 0);
  const due = `31-12-${r.to.slice(0, 4)}`;
  const saved = r.savedAt
    ? `Saved ${dmy(r.savedAt.slice(0, 10))}${r.savedBy ? ` by ${r.savedBy}` : ''}`
    : '';
  return (
    <ReportPage
      section="gst-reports"
      title={['GSTR-9', '']}
      subtitle={`Annual return · ${dmy(r.from)} to ${dmy(r.to)}`}
      actions={
        <ExportButtons
          title="GSTR-9"
          period={r}
          json={() =>
            allRead()
              ? gstr9File({
                  gstin: r.gstin,
                  to: r.to,
                  values: v,
                  hsnOut: r.hsnOut,
                  hsnIn: r.hsnIn,
                })
              : null
          }
          sheets={() =>
            allRead()
              ? [
                  ...GSTR9_TABLES.map((t) => ({
                    name: `Table ${t.no}`,
                    head: ['No.', 'Details', ...t.cols.map((c) => G9_COL_LABEL[c])],
                    nums: [false, false, ...t.cols.map(() => true)],
                    rows: t.rows.map((row) => [
                      numberOf(row),
                      row.label,
                      ...t.cols.map((c) => v[row.id]?.[c] ?? ''),
                    ]),
                  })),
                  sheetOf('Table 17 HSN Sales', hsnCols(r.hsnOut), r.hsnOut),
                  sheetOf('Table 18 HSN Purchases', hsnCols(r.hsnIn), r.hsnIn),
                ]
              : null
          }
        />
      }
      filters={
        <>
          <div
            role="tablist"
            aria-label="Parts of GSTR-9"
            className="flex flex-wrap gap-1.5 max-md:hidden"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`flex h-9 cursor-pointer items-center gap-1.5 border-[1.5px] px-2.5 text-sm font-semibold ${
                  tab === t.key
                    ? 'border-foreground bg-foreground text-card'
                    : 'border-border bg-card hover:border-foreground'
                }`}
              >
                <span className="font-mono text-xs opacity-75">{t.no}</span>
                {t.tab}
              </button>
            ))}
          </div>
          {/* On a phone the eleven parts are one list to choose from. */}
          <label className="flex w-full flex-col gap-0.5 text-[13px] font-semibold text-muted-foreground md:hidden">
            Part of the form
            <select
              value={tab}
              onChange={(e) => setTab(e.target.value)}
              className={`${boxClass()} cursor-pointer`}
            >
              {TABS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.no} {t.tab}
                </option>
              ))}
            </select>
          </label>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2 print:hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="m-0 text-[15px] font-bold">
            {table?.title ?? (tab === '17' ? 'HSN summary of sales' : 'HSN summary of purchases')}
          </h2>
          <span className="text-[13.5px] text-muted-foreground">{HELP[tab]}</span>
          <span className="flex-1" />
          <span
            role="status"
            className={`font-mono text-xs ${changed ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
          >
            {changed ? 'Not saved yet' : saved}
          </span>
          {canEdit && (
            <button
              type="button"
              disabled={busy || !changed}
              onClick={() => void save()}
              className="h-9 cursor-pointer bg-primary px-6 text-[15px] font-semibold text-primary-foreground disabled:cursor-default disabled:opacity-55 max-md:h-11"
            >
              Save
            </button>
          )}
        </div>
        {tab === '6' && off && (
          <p className="m-0 border-l-[3px] border-destructive bg-destructive-bg px-3 py-1.5 text-[13.5px]">
            Row 6J should be nil. The credit in 6B to 6H does not add up to 6A less 6A1.
          </p>
        )}
        {table ? (
          <FormTable
            key={table.key}
            t={table}
            v={v}
            auto={r.auto as G9Values}
            boxes={boxes}
            set={set}
            canEdit={canEdit}
          />
        ) : (
          <HsnTable rows={tab === '17' ? r.hsnOut : r.hsnIn} />
        )}
        <p className="m-0 text-[13px] text-muted-foreground">
          Turnover of the year: <b className="font-mono text-foreground">₹{amt(turnover)}</b>. This
          return is compulsory above ₹{amt(G9_EXEMPT_TURNOVER).replace(/\.0+$/, '')}. File it on the
          GST portal by {due}, after your accountant has checked it.
        </p>
      </div>
      <Printed v={v} name={r.name} gstin={r.gstin} year={book?.yearName ?? ''}>
        <HsnTable rows={r.hsnOut} />
        <HsnTable rows={r.hsnIn} />
      </Printed>
    </ReportPage>
  );
}

/** The form's own number: none on the lines under a heading, "9" and "14" on every line there. */
const numberOf = (row: G9Row) => (row.sub ? '' : row.id.replace(/^(9|14)[A-Z]$/, '$1'));

const LEFT_OUT =
  'bg-[repeating-linear-gradient(135deg,transparent_0_5px,var(--border)_5px_6px)] opacity-60';

function FormTable({
  t,
  v,
  auto,
  boxes,
  set,
  canEdit,
}: {
  t: G9Table;
  v: G9Values;
  auto: G9Values;
  boxes: Record<string, string>;
  set: (key: string, s: string) => void;
  canEdit: boolean;
}) {
  /** What a box that fills itself shows until it is typed over. */
  const filled = useMemo(() => {
    const bare = { ...boxes };
    for (const row of t.rows)
      if (row.kind === 'edit') for (const c of t.cols) delete bare[g9Key(row.id, c)];
    const typed: G9Typed = {};
    for (const [k, s] of Object.entries(bare)) {
      const n = read(s);
      if (n !== null) typed[k] = n;
    }
    return gstr9(auto, typed);
  }, [boxes, auto, t]);
  const wrap = useRef<HTMLDivElement>(null);
  /** Enter goes to the next box, as on the bills. */
  const next = (from: HTMLInputElement) => {
    const all = [...(wrap.current?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    all[all.indexOf(from) + 1]?.focus();
  };
  return (
    <div
      ref={wrap}
      className="min-h-[120px] flex-1 overflow-auto border border-border bg-card max-md:flex-none"
    >
      <table className="g9" style={{ '--g9-cols': t.cols.length } as CSSProperties}>
        <thead>
          <tr>
            <th className="no">No.</th>
            <th className="part">Particulars</th>
            {t.cols.map((c) => (
              <th key={c} className="num">
                {G9_COL_LABEL[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((row) => (
            <tr key={row.id} className={row.kind}>
              <td className="no">{numberOf(row)}</td>
              <th scope="row" className={`part ${row.sub ? 'sub' : ''}`} data-no={numberOf(row)}>
                {row.label}
              </th>
              {row.kind === 'head' ? (
                <td colSpan={t.cols.length} />
              ) : (
                t.cols.map((c) => (
                  <Cell
                    key={c}
                    t={t}
                    row={row}
                    c={c}
                    n={v[row.id]?.[c] ?? 0}
                    own={filled[row.id]?.[c] ?? 0}
                    text={boxes[g9Key(row.id, c)]}
                    set={set}
                    canEdit={canEdit}
                    next={next}
                  />
                ))
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  t,
  row,
  c,
  n,
  own,
  text = '',
  set,
  canEdit,
  next,
}: {
  t: G9Table;
  row: G9Row;
  c: G9Col;
  n: number;
  own: number;
  text?: string;
  set: (key: string, s: string) => void;
  canEdit: boolean;
  next: (from: HTMLInputElement) => void;
}) {
  if (row.not?.includes(c)) return <td className={LEFT_OUT} aria-label="Not in the form" />;
  if (!g9CanType(t, row, c))
    return <td className={`num ${row.nil && n !== 0 ? 'text-destructive' : ''}`}>{amt(n)}</td>;
  const key = g9Key(row.id, c);
  const wrong = problem(text);
  // In 9 and 14 only the tax payable fills itself; what was paid is always typed.
  const fills = row.kind === 'edit' && ((t.key !== '9' && t.key !== '14') || c === 'payable');
  return (
    <td className="box">
      <input
        id={`g9-${key}`}
        aria-label={`${row.id} ${row.label}, ${G9_COL_LABEL[c]}`}
        aria-invalid={!!wrong}
        title={wrong || undefined}
        inputMode="decimal"
        autoComplete="off"
        readOnly={!canEdit}
        value={text}
        placeholder={fills ? amt(own) : '0.00'}
        className={fills ? 'filled' : ''}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => set(key, e.target.value)}
        onBlur={() => {
          const typed = read(text);
          if (typed !== null && !wrong && fa(typed) !== text) set(key, fa(typed));
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          next(e.currentTarget);
        }}
      />
    </td>
  );
}

/** The whole form on paper, every part one after another. */
function Printed({
  v,
  name,
  gstin,
  year,
  children: [sales, purchases],
}: {
  v: G9Values;
  name: string;
  gstin: string;
  year: string;
  children: [ReactNode, ReactNode];
}) {
  const heading = (no: string, title: string) => (
    <h2 className="m-0 break-after-avoid pb-1 pt-3 text-[10pt] font-bold">
      {no}. {title}
    </h2>
  );
  return (
    <div className="hidden print:block">
      <p className="m-0 pb-1 text-[9pt]">
        GSTIN <b>{gstin || '—'}</b> &nbsp;·&nbsp; Legal name <b>{name}</b> &nbsp;·&nbsp; Financial
        year <b>{year}</b>. For checking; file the return on the GST portal.
      </p>
      {GSTR9_TABLES.map((t) => (
        <section key={t.key}>
          {heading(t.no, t.title)}
          <table className="g9">
            <thead>
              <tr>
                <th className="no">No.</th>
                <th className="part">Particulars</th>
                {t.cols.map((c) => (
                  <th key={c} className="num">
                    {G9_COL_LABEL[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((row) => (
                <tr key={row.id} className={row.kind}>
                  <td className="no">{numberOf(row)}</td>
                  <th
                    scope="row"
                    className={`part ${row.sub ? 'sub' : ''}`}
                    data-no={numberOf(row)}
                  >
                    {row.label}
                  </th>
                  {row.kind === 'head' ? (
                    <td colSpan={t.cols.length} />
                  ) : (
                    t.cols.map((c) => (
                      <td key={c} className="num">
                        {row.not?.includes(c) ? '' : amt(v[row.id]?.[c] ?? 0)}
                      </td>
                    ))
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      {heading('17', 'HSN summary of sales')}
      {sales}
      {heading('18', 'HSN summary of purchases')}
      {purchases}
    </div>
  );
}
