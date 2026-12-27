// Company Settings, Backup Data, Import Data and Logs. MDA shows "Not built yet" for each; they
// follow docs/design/TOOLS.md.

import {
  backupMessages,
  companyFieldErrors,
  logMessages,
  seriesMessages as sm,
  seriesProblem,
} from '@qi/core';
import { Waiting } from '../../components/Logo.tsx';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, unwrap, type OkBody } from '../../api.ts';
import { ConfirmUpdate, MessageDialog } from '../../components/Dialog.tsx';
import { toast } from '../../components/Toast.tsx';
import { setDecimals } from '../../format.ts';
import { setPreferences, type Preferences } from '../../prefs.ts';
import { ImportFromMda } from '../books/ImportFromMda.tsx';
import { BaseCurrency, FormSection, fromRecord } from '../company/CompanyScreen.tsx';
import {
  COLUMNS,
  EMPTY_FORM,
  ERROR_KEY,
  FIELD_ORDER,
  type CompanyForm,
  type FieldKey,
} from '../company/fields.ts';
import {
  CheckFilter,
  PeriodDate,
  ReportPage,
  ReportTable,
  defaultPeriod,
  useBook,
  type Col,
} from '../reports/shared.tsx';
import { boxClass, dmy } from '../transactions/shared.tsx';
import { useCanEdit } from '../../access.tsx';

const BTN =
  'flex h-11 cursor-pointer items-center justify-center border-[1.5px] border-foreground px-4 text-[15px] font-semibold disabled:opacity-50';
const MAIN =
  'flex h-11 min-w-[180px] cursor-pointer items-center justify-between gap-4 bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:opacity-60';

function Tabs<K extends string>({
  value,
  options,
  onChange,
}: {
  value: K;
  options: [K, string][];
  onChange: (k: K) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1.5">
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`flex h-10 cursor-pointer items-center border-[1.5px] px-4 text-sm font-semibold ${
            value === k
              ? 'border-foreground bg-foreground text-card'
              : 'border-border bg-card hover:border-foreground'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// ── Company Settings ───────────────────────────────────────────────────────────

/** Company Settings changes need Full on the page and, as in MDA, an Admin (the server checks
 *  both; the buttons follow, added 2026-11-12). */
function useSettingsEdit() {
  const canEdit = useCanEdit();
  const book = useBook();
  return canEdit && (book?.role ?? '').toLowerCase() === 'admin';
}

export function CompanySettingsScreen() {
  const [tab, setTab] = useState<
    'company' | 'numbering' | 'decimals' | 'entry' | 'print' | 'serial' | 'stock' | 'openings'
  >('company');
  return (
    <ReportPage
      section="tools"
      title={['Company', 'Settings']}
      subtitle="Tools  ›  Company Settings"
      print={false}
      filters={
        <Tabs
          value={tab}
          onChange={setTab}
          options={[
            ['company', 'Company Details'],
            ['numbering', 'Voucher Numbering'],
            ['decimals', 'Decimal Places'],
            ['entry', 'Item Entry'],
            ['print', 'Print Layout'],
            ['serial', 'Serial No.'],
            ['stock', 'Stock'],
            ['openings', 'Opening Balances'],
          ]}
        />
      }
    >
      {tab === 'company' ? (
        <CompanyDetails />
      ) : tab === 'numbering' ? (
        <Numbering />
      ) : tab === 'decimals' ? (
        <DecimalPlaces />
      ) : tab === 'openings' ? (
        <OpeningBalances />
      ) : tab === 'serial' ? (
        <SerialBilling />
      ) : tab === 'stock' ? (
        <NegativeStock />
      ) : (
        <PreferenceForm part={tab} />
      )}
    </ReportPage>
  );
}

/** The open company in Company Creation's own form and checks; Update only. */
function CompanyDetails() {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['settings-company'],
    queryFn: () => unwrap(api.api.settings.company.$get()),
  });
  const [form, setForm] = useState<CompanyForm | null>(null);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [busy, setBusy] = useState(false);
  const refs = useRef<Partial<Record<FieldKey, HTMLElement | null>>>({});
  useEffect(() => {
    if (q.data?.company && !form)
      setForm(fromRecord(q.data.company as Parameters<typeof fromRecord>[0]));
  }, [q.data]);
  if (!form) return null;

  const set = (k: FieldKey, v: string) => {
    setForm((f) => ({ ...f!, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const next = (k: FieldKey) => refs.current[FIELD_ORDER[FIELD_ORDER.indexOf(k) + 1]!]?.focus();

  const update = async () => {
    const raw = companyFieldErrors({ ...form, name: form.compName });
    const e: Partial<Record<FieldKey, string>> = {};
    for (const [k, msg] of Object.entries(raw)) e[ERROR_KEY[k] ?? (k as FieldKey)] = msg;
    setErrors(e);
    const first = FIELD_ORDER.find((k) => e[k]);
    if (first) return refs.current[first]?.focus();
    setBusy(true);
    try {
      const c = await unwrap(api.api.settings.company.$put({ json: form }));
      // One company here, so the form shows what was actually saved (upper-cased GSTIN etc.).
      setForm(fromRecord(c as Parameters<typeof fromRecord>[0]));
      await queryClient.invalidateQueries({ queryKey: ['settings-company'] });
      await queryClient.invalidateQueries({ queryKey: ['book-me'] });
      await queryClient.invalidateQueries({ queryKey: ['book-index'] });
      toast(sm.companyUpdated(c.compName));
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.body.fieldErrors &&
        Object.keys(err.body.fieldErrors).length
      ) {
        const fe: Partial<Record<FieldKey, string>> = {};
        for (const [k, msg] of Object.entries(err.body.fieldErrors))
          fe[ERROR_KEY[k] ?? (k as FieldKey)] = msg;
        setErrors(fe);
      } else
        toast(
          `Error updating company: ${err instanceof Error ? err.message : String(err)}`,
          'error',
        );
    }
    setBusy(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] items-start gap-x-10 gap-y-5">
          {COLUMNS.map((sections, i) => (
            <div key={i} className="flex flex-col gap-4">
              {sections.map((sec) => (
                <FormSection
                  key={sec.title}
                  title={sec.title}
                  fields={sec.fields}
                  form={form ?? EMPTY_FORM}
                  errors={errors}
                  set={set}
                  next={next}
                  refs={refs.current}
                />
              ))}
              {i === COLUMNS.length - 1 && <BaseCurrency />}
            </div>
          ))}
        </div>
      </div>
      <div className="page-acts flex flex-none justify-end border-t-[3px] border-double border-foreground pt-3">
        <button
          type="button"
          disabled={busy || !canChange}
          onClick={() => void update()}
          className={MAIN}
        >
          <span>Update Company</span>
          <span aria-hidden="true" className="text-xl">
            →
          </span>
        </button>
      </div>
    </div>
  );
}

type Series = OkBody<Awaited<ReturnType<typeof api.api.settings.series.$get>>>[number];

/** Every number series: its prefix and digits, editable, with the number it will give next. */
function Numbering() {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['settings-series'],
    queryFn: () => unwrap(api.api.settings.series.$get()),
  });
  const [edits, setEdits] = useState<
    Record<string, { prefix: string; width: string; startAt: string }>
  >({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rows = q.data ?? [];
  const value = (s: Series) =>
    edits[s.vchrType] ?? { prefix: s.prefix, width: String(s.width), startAt: '' };
  const save = async (s: Series) => {
    const v = value(s);
    const problem = seriesProblem(v.prefix, Number(v.width));
    if (problem) return setErrors((e) => ({ ...e, [s.vchrType]: problem }));
    try {
      await unwrap(
        api.api.settings.series[':type'].$put({
          param: { type: s.vchrType },
          json: {
            prefix: v.prefix,
            width: Number(v.width),
            ...(v.startAt ? { startAt: Number(v.startAt) } : {}),
          },
        }),
      );
      const without = <T,>(m: Record<string, T>) => {
        const n = { ...m };
        delete n[s.vchrType];
        return n;
      };
      setEdits(without);
      setErrors(without);
      await queryClient.invalidateQueries({ queryKey: ['settings-series'] });
      toast(sm.saved(s.vchrName));
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };
  const cols: Col<Series>[] = [
    { head: 'Voucher', w: 'minmax(140px,1fr)', cell: (s) => s.vchrName },
    { head: 'Type', w: '80px', wide: true, cell: (s) => s.vchrType },
    {
      head: 'Prefix',
      w: '120px',
      cell: (s) => (
        <input
          aria-label={`${s.vchrName} prefix`}
          value={value(s).prefix}
          maxLength={8}
          onChange={(e) =>
            setEdits((x) => ({
              ...x,
              [s.vchrType]: { ...value(s), prefix: e.target.value.toUpperCase() },
            }))
          }
          className={`${boxClass(!!errors[s.vchrType])} uppercase`}
        />
      ),
    },
    {
      head: 'Digits',
      w: '70px',
      cell: (s) => (
        <input
          aria-label={`${s.vchrName} digits`}
          value={value(s).width}
          inputMode="numeric"
          onChange={(e) =>
            setEdits((x) => ({
              ...x,
              [s.vchrType]: { ...value(s), width: e.target.value.replace(/\D/g, '') },
            }))
          }
          className={`${boxClass(!!errors[s.vchrType])} text-right`}
        />
      ),
    },
    {
      head: 'Next No.',
      w: '120px',
      wide: true,
      cell: (s) => <span className="font-mono">{s.next}</span>,
    },
    {
      // Added 2026-11-14: the number the series goes on from (MDA's counter never moved: Q-08).
      head: 'Start From',
      w: '90px',
      cell: (s) => (
        <input
          aria-label={`${s.vchrName} start from`}
          value={value(s).startAt}
          inputMode="numeric"
          placeholder="—"
          onChange={(e) =>
            setEdits((x) => ({
              ...x,
              [s.vchrType]: { ...value(s), startAt: e.target.value.replace(/\D/g, '') },
            }))
          }
          className={`${boxClass(!!errors[s.vchrType])} text-right`}
        />
      ),
    },
    {
      head: '',
      w: '84px',
      cell: (s) =>
        edits[s.vchrType] ? (
          <button
            type="button"
            onClick={() => void save(s)}
            disabled={!canChange}
            className="h-[34px] w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 bg-primary text-sm font-semibold text-primary-foreground"
          >
            Save
          </button>
        ) : null,
    },
  ];
  const firstError = Object.values(errors)[0];
  return (
    <>
      <ReportTable cols={cols} rows={rows} rowKey={(s) => s.vchrType} empty="" minWidth={640} />
      <p className={`m-0 text-xs ${firstError ? 'text-destructive' : 'text-muted-foreground'}`}>
        {firstError ??
          'A new prefix or digit count applies from the next voucher; numbers already used keep their form. Start From sets the next number (it cannot go below a number already used). Only an Admin can change these.'}
      </p>
    </>
  );
}

// ── Backup Data ────────────────────────────────────────────────────────────────

const TABLE_NAMES: Record<string, string> = {
  bookUsers: 'Users', accountGroups: 'Groups', ledgers: 'Ledgers', miscList: 'Units, godowns, types…',
  stockItems: 'Stock items', voucherSeries: 'Number series', vouchers: 'Vouchers', voucherLines: 'Voucher lines',
  billRefs: 'Bill references', voucherItems: 'Item lines', stockJournalLines: 'Stock journal lines',
  stockTrn: 'Stock movements', purchases: 'Purchase bills', purchaseLines: 'Purchase lines', sales: 'Sale bills',
  saleLines: 'Sale lines', returns: 'Returns', returnLines: 'Return lines', auditLog: 'Log entries',
}; // prettier-ignore

export function BackupScreen() {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<
    OkBody<Awaited<ReturnType<typeof api.api.backup.$get>>>['summary'] | null
  >(null);
  const download = async () => {
    setBusy(true);
    try {
      const r = await unwrap(api.api.backup.$get());
      const name = `${r.summary.companyName.replace(/[^\w-]+/g, '_')}_backup_${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(r.backup)], { type: 'application/json' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      setSummary(r.summary);
      toast(`Backup downloaded: ${name}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
    setBusy(false);
  };
  return (
    <ReportPage
      section="tools"
      title={['Backup', 'Data']}
      subtitle="Tools  ›  Backup Data"
      print={false}
      filters={null}
    >
      <div className="flex max-w-[760px] flex-col gap-3 border border-border bg-card p-4">
        <p className="m-0 text-[15px] leading-relaxed">
          Downloads the whole open company — every financial year, with its masters, vouchers,
          bills, stock and log — as one file. Keep it somewhere safe; <b>Tools › Import Data</b>{' '}
          restores it.
        </p>
        <p className="m-0 text-sm text-muted-foreground">
          The file holds your business data and the users' password hashes (never the passwords
          themselves). Treat it like your books.
        </p>
        <div>
          <button type="button" disabled={busy} onClick={() => void download()} className={MAIN}>
            <span>{busy ? 'Preparing…' : 'Download Backup'}</span>
            <span aria-hidden="true" className="text-xl">
              ↓
            </span>
          </button>
        </div>
      </div>
      {summary && (
        <div className="flex min-h-0 flex-col gap-2 overflow-auto">
          {summary.years.map((y) => (
            <div key={y.yearName} className="border border-border bg-card px-4 py-3">
              <div className="mb-1.5 font-mono text-xs tracking-[0.12em] text-primary-text">
                {summary.companyName.toUpperCase()} · {y.yearName}
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-6 gap-y-1 text-sm">
                {Object.entries(y.records).map(([t, n]) => (
                  <span
                    key={t}
                    className="flex justify-between gap-2 border-b border-dashed border-border"
                  >
                    <span className="text-muted-foreground">{TABLE_NAMES[t] ?? t}</span>
                    <span className="font-mono">{n}</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </ReportPage>
  );
}

// ── Import Data ────────────────────────────────────────────────────────────────

export function ImportDataScreen() {
  // Role Permissions: a restore runs before any book is open, so the server can't check it;
  // on View only the button stays off.
  const canEdit = useCanEdit();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const restore = async (file: File) => {
    setBusy(true);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error(backupMessages.notBackup);
      }
      const r = await unwrap(
        api.api.import.backup.$post({ json: data as Record<string, unknown> }),
      );
      await queryClient.invalidateQueries({ queryKey: ['book-index'] });
      setMessage({ kind: r.restored ? 'ok' : 'error', text: r.message });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : String(err) });
    }
    setBusy(false);
  };
  return (
    <ReportPage
      section="tools"
      title={['Import', 'Data']}
      subtitle="Tools  ›  Import Data"
      print={false}
      filters={null}
    >
      <div className="grid max-w-[980px] grid-cols-2 gap-3 max-md:grid-cols-1">
        <div className="flex flex-col gap-3 border border-border bg-card p-4">
          <h2 className="m-0 font-mono text-xs font-medium tracking-[0.12em] text-primary-text">
            FROM MDA INVENTORY
          </h2>
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Pick MDA-Inventory's data folder (the one with MDA_Registry.db). Its companies, years
            and books come in as they are. A company already in this account is skipped.
          </p>
          <div>
            <ImportFromMda />
          </div>
        </div>
        <div className="flex flex-col gap-3 border border-border bg-card p-4">
          <h2 className="m-0 font-mono text-xs font-medium tracking-[0.12em] text-primary-text">
            FROM A BACKUP FILE
          </h2>
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Pick a file made by <b>Tools › Backup Data</b>. The company comes back with every year.
            If it's still in this account, nothing is restored — delete it first.
          </p>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void restore(f);
            }}
          />
          <div>
            <button
              type="button"
              disabled={busy || !canEdit}
              onClick={() => input.current?.click()}
              className={BTN}
            >
              {busy ? 'Restoring…' : 'Restore from Backup'}
            </button>
          </div>
        </div>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        Imported companies appear on Company &amp; Year Setup; sign out and open them from there.
      </p>
      <MessageDialog
        open={!!message}
        kind={message?.kind}
        title={['Import', 'Data']}
        text={message?.text ?? ''}
        onClose={() => setMessage(null)}
      />
    </ReportPage>
  );
}

// ── Logs ───────────────────────────────────────────────────────────────────────

type LogRow = OkBody<Awaited<ReturnType<typeof api.api.logs.$get>>>[number];

export function LogsScreen() {
  const book = useBook();
  const [p, setP] = useState<{ from: string; to: string } | null>(null);
  const [user, setUser] = useState('');
  const [action, setAction] = useState('');
  const [details, setDetails] = useState(true);
  useEffect(() => {
    if (book && !p) setP(defaultPeriod(book.fyFrom, book.fyTo));
  }, [book]);
  const filters = useQuery({
    queryKey: ['log-filters'],
    queryFn: () => unwrap(api.api.logs.filters.$get()),
  });
  const q = useQuery({
    queryKey: ['logs', p, user, action],
    enabled: !!p && p.from <= p.to,
    queryFn: () =>
      unwrap(
        api.api.logs.$get({
          query: { ...p!, ...(user ? { user } : {}), ...(action ? { action } : {}) },
        }),
      ),
  });
  if (!p)
    return (
      <ReportPage section="tools" title={['Logs', '']} subtitle="" filters={null}>
        {null}
      </ReportPage>
    );
  const when = (iso: string) => {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dmy(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const cols: Col<LogRow>[] = [
    {
      head: 'When',
      w: '130px',
      cell: (r) => <span className="font-mono text-xs">{when(r.logAt)}</span>,
    },
    { head: 'User', w: '100px', wide: true, cell: (r) => r.userName },
    { head: 'Action', w: '84px', cell: (r) => r.action },
    { head: 'Record', w: 'minmax(120px,1fr)', cell: (r) => `${r.tableName} · ${r.recordKey}` },
    ...(details
      ? [{ head: 'Details', w: 'minmax(140px,1.2fr)', wide: true, cell: (r: LogRow) => r.details }]
      : []),
  ];
  const select = (
    id: string,
    labelText: string,
    value: string,
    set: (v: string) => void,
    options: string[],
    all: string,
  ) => (
    <label
      htmlFor={id}
      className="flex w-40 flex-col gap-0.5 text-[13px] font-semibold text-muted-foreground"
    >
      {labelText}
      <select
        id={id}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={`${boxClass()} cursor-pointer`}
      >
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <ReportPage
      section="tools"
      title={['Logs', '']}
      subtitle={`From ${dmy(p.from)} to ${dmy(p.to)}`}
      filters={
        <>
          <PeriodDate
            id="lg-from"
            label="From"
            value={p.from}
            onChange={(from) => setP({ ...p, from })}
          />
          <PeriodDate id="lg-to" label="To" value={p.to} onChange={(to) => setP({ ...p, to })} />
          {select('lg-user', 'User', user, setUser, filters.data?.users ?? [], 'All users')}
          {select(
            'lg-action',
            'Action',
            action,
            setAction,
            filters.data?.actions ?? [],
            'All actions',
          )}
          <CheckFilter label="Details" checked={details} onChange={setDetails} />
        </>
      }
    >
      <ReportTable
        cols={cols}
        rows={q.data ?? []}
        rowKey={(r) => String(r.id)}
        empty={logMessages.none}
        minWidth={720}
      />
    </ReportPage>
  );
}

/** Decimal places for quantities (0-3) and rates/amounts (0-2), for every screen, report and
 *  print of this company. Display only: the maths stays exact to the paisa. Admin only. */
function DecimalPlaces() {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['decimals'],
    queryFn: () => unwrap(api.api.settings.decimals.$get()),
  });
  const [form, setForm] = useState<{ qty: number; amount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data && !form) setForm(q.data);
  }, [q.data]);
  if (!form) return null;

  const sample = (v: number, d: number) =>
    v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const changed = form.qty !== q.data?.qty || form.amount !== q.data?.amount;
  const update = async () => {
    setBusy(true);
    try {
      const saved = await unwrap(api.api.settings.decimals.$put({ json: form }));
      setDecimals(saved);
      setForm(saved);
      await queryClient.invalidateQueries({ queryKey: ['decimals'] });
      toast('Decimal places updated');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
    setBusy(false);
  };
  const field = (
    id: 'qty' | 'amount',
    label: string,
    choices: number[],
    example: (d: number) => string,
  ) => (
    <label htmlFor={`dec-${id}`} className="flex flex-col gap-1">
      <span className="text-sm font-semibold">{label}</span>
      <select
        id={`dec-${id}`}
        value={form[id]}
        onChange={(e) => setForm({ ...form, [id]: Number(e.target.value) })}
        className={boxClass()}
      >
        {choices.map((d) => (
          <option key={d} value={d}>
            {d} ({example(d)})
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="flex max-w-[560px] flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        {field('qty', 'Qty decimals', [0, 1, 2, 3], (d) => sample(10, d))}
        {field('amount', 'Rate / Amount decimals', [0, 1, 2], (d) => sample(1450, d))}
      </div>
      <div>
        <button
          type="button"
          disabled={!changed || busy || !canChange}
          onClick={() => void update()}
          className="flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Updating...' : 'Update'}
        </button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        Applies to every screen, report and printed bill of this company. Only what is shown and
        printed changes; GST, totals and the books are always worked out to the paisa. Only an Admin
        can change these.
      </p>
    </div>
  );
}

/** Item Entry (which of Item Name / Item Code comes first on Purchase and Sales) or Print Layout
 *  (paper size and orientation for every print). One company setting each; Admin only. */
function PreferenceForm({ part }: { part: 'entry' | 'print' }) {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['preferences'],
    queryFn: () => unwrap(api.api.settings.preferences.$get()),
  });
  const [form, setForm] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data && !form) setForm(q.data);
  }, [q.data]);
  if (!form || !q.data) return null;

  const changed =
    part === 'entry'
      ? form.itemEntry !== q.data.itemEntry ||
        !!form.purchaseMrp !== !!q.data.purchaseMrp ||
        !!form.salesMrp !== !!q.data.salesMrp
      : form.paperSize !== q.data.paperSize || form.paperOrientation !== q.data.paperOrientation;
  const update = async () => {
    setBusy(true);
    try {
      // Only this tab's choice is sent changed; the other keeps what is saved.
      const json: Preferences =
        part === 'entry'
          ? {
              ...q.data!,
              itemEntry: form.itemEntry,
              purchaseMrp: !!form.purchaseMrp,
              salesMrp: !!form.salesMrp,
            }
          : { ...q.data!, paperSize: form.paperSize, paperOrientation: form.paperOrientation };
      const saved = await unwrap(api.api.settings.preferences.$put({ json }));
      setPreferences(saved);
      setForm(saved);
      await queryClient.invalidateQueries({ queryKey: ['preferences'] });
      toast(part === 'entry' ? 'Item entry updated' : 'Print layout updated');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
    setBusy(false);
  };
  const select = <K extends 'itemEntry' | 'paperSize' | 'paperOrientation'>(
    id: K,
    label: string,
    choices: [Preferences[K], string][],
  ) => (
    <label htmlFor={`pref-${id}`} className="flex flex-col gap-1">
      <span className="text-sm font-semibold">{label}</span>
      <select
        id={`pref-${id}`}
        value={form[id]}
        onChange={(e) => setForm({ ...form, [id]: e.target.value })}
        className={boxClass()}
      >
        {choices.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="flex max-w-[560px] flex-col gap-4">
      {part === 'entry' ? (
        <>
          {select('itemEntry', 'Item entry by default', [
            ['name', 'Name  (Item Name first, then Item Code)'],
            ['code', 'Code  (Item Code first, then Item Name)'],
          ])}
          <div className="flex flex-col gap-2.5">
            {(
              [
                ['purchaseMrp', 'Show MRP in Purchase Invoice'],
                ['salesMrp', 'Show MRP in Sales Invoice'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={!!form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                  className="size-5 flex-none accent-primary"
                />
                <span className="text-sm font-semibold">{label}</span>
              </label>
            ))}
            <p className="text-sm text-muted-foreground">
              An MRP box comes beside Rate on that page. Type a new MRP and the Rate is worked out
              again, less the item&rsquo;s GST Rate. The new MRP stays on that bill only; Stock Item
              keeps its own.
            </p>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          {select('paperSize', 'Paper size', [
            ['A4', 'A4  (210 × 297 mm)'],
            ['A5', 'A5  (148 × 210 mm)'],
            ['Letter', 'Letter  (8.5 × 11 in)'],
            ['Legal', 'Legal  (8.5 × 14 in)'],
          ])}
          {select('paperOrientation', 'Orientation', [
            ['portrait', 'Portrait'],
            ['landscape', 'Landscape'],
          ])}
        </div>
      )}
      <div>
        <button
          type="button"
          disabled={!changed || busy || !canChange}
          onClick={() => void update()}
          className="flex h-11 cursor-pointer items-center bg-primary px-5 text-[15px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Updating...' : 'Update'}
        </button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        {part === 'entry'
          ? 'Purchase Invoice and Sales Invoice open with this box first and show the grid in the same order (SNo. | Name | Code, or SNo. | Code | Name). The Code / Name switch on the bill still changes it for that bill. Only an Admin can change this.'
          : 'Every print in the software (bills, vouchers, reports, GST reports and masters) uses this paper size and orientation. Only an Admin can change this.'}
      </p>
    </div>
  );
}

/** Allow Negative Stock (user's request, 2026-12-03): when off, nothing goes out beyond the
 *  stock in hand; Sales and Stock Journal say so on Add, and every bill on Save. */
function NegativeStock() {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['preferences'],
    queryFn: () => unwrap(api.api.settings.preferences.$get()),
  });
  const [busy, setBusy] = useState(false);
  // The tick shows at once; the saved setting follows.
  const [pending, setPending] = useState<boolean | null>(null);
  if (!q.data) return null;
  const on = pending ?? q.data.allowNegativeStock ?? false;

  const set = async (allowNegativeStock: boolean) => {
    setBusy(true);
    setPending(allowNegativeStock);
    try {
      const saved = await unwrap(
        api.api.settings.preferences.$put({ json: { ...q.data!, allowNegativeStock } }),
      );
      setPreferences(saved);
      await queryClient.invalidateQueries({ queryKey: ['preferences'] });
      toast(allowNegativeStock ? 'Negative stock is allowed' : 'Negative stock is not allowed');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
    setPending(null);
    setBusy(false);
  };

  return (
    <div className="flex max-w-[620px] flex-col gap-4">
      <label className="flex cursor-pointer items-center gap-3 text-[16px] font-semibold">
        <input
          type="checkbox"
          checked={on}
          disabled={busy || !canChange}
          onChange={(e) => void set(e.target.checked)}
          className="size-5 accent-primary"
        />
        Allow Negative Stock
      </label>
      <p className="m-0 text-sm text-muted-foreground">
        When not ticked, an item can't go out beyond its stock in hand: Sales and Stock Journal say
        so as the line is added (Add), and Sales, Stock Journal and Purchase Return check again on
        Save. When ticked, bills are saved even without stock, and the stock goes below zero.
      </p>
      <p className="m-0 text-xs text-muted-foreground">
        Items with Serial No. are always picked from the pieces in stock, so they never go below
        zero. Only an Admin can change this.
      </p>
    </div>
  );
}

/** Billing by Serial No. (2026-12-02, tyre dealers): one tick for the company. Turning it off
 *  needs the unsold serial numbers deleted first; sold ones always stay on their bills. */
function SerialBilling() {
  const canChange = useSettingsEdit();
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['preferences'],
    queryFn: () => unwrap(api.api.settings.preferences.$get()),
  });
  const unsold = useQuery({
    queryKey: ['serials-unsold'],
    queryFn: () => unwrap(api.api.settings.serials.$get()),
  });
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState('');
  if (!q.data) return null;
  const on = q.data.serialBilling ?? true;
  const count = unsold.data?.unsold ?? 0;

  const set = async (serialBilling: boolean) => {
    setBusy(true);
    try {
      const saved = await unwrap(
        api.api.settings.preferences.$put({ json: { ...q.data!, serialBilling } }),
      );
      setPreferences(saved);
      await queryClient.invalidateQueries({ queryKey: ['preferences'] });
      toast(serialBilling ? 'Billing by Serial No. is on' : 'Billing by Serial No. is off');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };
  const deleteUnsold = async () => {
    setBusy(true);
    try {
      const r = await unwrap(api.api.settings.serials['delete-unsold'].$post());
      await queryClient.invalidateQueries({ queryKey: ['serials-unsold'] });
      toast(`${r.deleted} unsold serial number${r.deleted === 1 ? '' : 's'} deleted`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
    setConfirmDelete(false);
    setBusy(false);
  };

  return (
    <div className="flex max-w-[620px] flex-col gap-4">
      <label className="flex cursor-pointer items-center gap-3 text-[16px] font-semibold">
        <input
          type="checkbox"
          checked={on}
          disabled={busy || !canChange}
          onChange={(e) => void set(e.target.checked)}
          className="size-5 accent-primary"
        />
        Billing by Serial No.
      </label>
      <p className="m-0 text-sm text-muted-foreground">
        When ticked, every item marked Serial No. in Stock Item takes one serial number per piece:
        in Opening Stock, on Purchase (the description lines), Sales, both Returns and Stock
        Journal. A serial number can be entered only once, and a sold one is never offered again.
      </p>
      <div className="flex flex-wrap items-center gap-3 border-[1.5px] border-foreground/30 p-3">
        <span className="text-[15px]">
          Unsold serial numbers in stock: <b className="font-mono">{count}</b>
        </span>
        <button
          type="button"
          disabled={busy || !canChange || count === 0}
          onClick={() => setConfirmDelete(true)}
          className="ml-auto flex h-10 cursor-pointer items-center border-[1.5px] border-destructive px-4 text-[14px] font-semibold text-destructive disabled:cursor-not-allowed disabled:opacity-50"
        >
          Delete unsold serial numbers
        </button>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        To turn it off, delete the unsold serial numbers first. Sold serial numbers are never
        deleted: they stay on their bills. Only an Admin can change this.
      </p>
      <ConfirmUpdate
        open={confirmDelete}
        title={['Delete', 'Serial No.']}
        text={`Delete all ${count} unsold serial numbers of this company, in every year? The stock quantities stay; only the serial numbers go. Sold ones are kept.`}
        confirmLabel="Delete"
        busy={busy}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void deleteUnsold()}
      />
      <MessageDialog
        open={!!message}
        kind="error"
        title={['Serial', 'No.']}
        text={message}
        onClose={() => setMessage('')}
      />
    </div>
  );
}

/** Refresh Opening Balances (added 2026-11-12; services carry-forward.ts): bring this year's
 *  openings forward again from the year before, after entries made late in that year. */
function OpeningBalances() {
  const book = useBook();
  const queryClient = useQueryClient();
  const admin = (book?.role ?? '').toLowerCase() === 'admin';
  const info = useQuery({
    queryKey: ['openings'],
    queryFn: () => unwrap(api.api.settings.openings.$get()),
  });
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const prev = info.data?.previousYear ?? null;

  const run = async () => {
    setBusy(true);
    try {
      const r = await unwrap(api.api.settings['refresh-openings'].$post());
      toast(
        `Opening balances brought forward from ${r.fromYear}: ${r.ledgers} ledgers, ${r.items} items.`,
      );
      await queryClient.invalidateQueries();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
    setAsk(false);
    setBusy(false);
  };

  return (
    <div className="flex max-w-[720px] flex-col gap-3 border border-border bg-card p-4">
      <h2 className="m-0 font-mono text-xs font-medium tracking-[0.12em] text-primary-text">
        OPENING BALANCES
      </h2>
      {info.isLoading ? (
        <Waiting />
      ) : prev ? (
        <>
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Bring this year&apos;s opening balances forward again from <b>{prev}</b>, as on its last
            day. Use it after entries were made or changed in {prev}. Ledgers and stock items in
            both years get last year&apos;s closing balance, quantity and value; last year&apos;s
            profit or loss goes to the Profit &amp; Loss A/c. Opening balances typed by hand in this
            year are replaced.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!admin || busy}
              onClick={() => setAsk(true)}
              className={MAIN}
            >
              <span>Refresh Opening Balances</span>
              <span aria-hidden="true" className="text-xl">
                →
              </span>
            </button>
            {!admin && (
              <span className="text-sm text-muted-foreground">Only an Admin can do this.</span>
            )}
          </div>
        </>
      ) : (
        <p className="m-0 text-sm leading-relaxed text-muted-foreground">
          There is no earlier year to bring opening balances from.
        </p>
      )}
      <ConfirmUpdate
        open={ask}
        title={['Refresh', 'Openings']}
        text={`Replace this year's opening balances with the closing balances of ${prev ?? ''}?`}
        confirmLabel="Refresh"
        busy={busy}
        onCancel={() => setAsk(false)}
        onConfirm={() => void run()}
      />
    </div>
  );
}
