// Export to JSON and Export to Excel on every GST page (owner, 2026-12-26), each its own file.
//   - JSON: GSTR-1, GSTR-3B and GSTR-9 in the shape the GST portal's offline tools use
//     (core/gst-files.ts). GST Audit, HSN Summary and Input Tax Credit are the shop's own reports
//     with no government file, so theirs is the page's own rows.
//   - Excel: the page as it is on the screen, a sheet for each of its tables.

import { useState } from 'react';
import { Dialog } from '../../components/Dialog.tsx';
import { Icon } from '../../components/Icon.tsx';
import { toast } from '../../components/Toast.tsx';
import { errorText } from '../vouchers/shared.tsx';
import { useBook, type Col } from '../reports/shared.tsx';

type Value = string | number;
export type Sheet = {
  name: string;
  head: string[];
  /** A row of one text is a heading across the sheet. */
  rows: Value[][];
  /** Where the figures are, by column. */
  nums: boolean[];
};
type Filed = { file: unknown; problems: string[] };

/** "1,250.00", "18%" or a plain word, as Excel should have it. */
const value = (shown: unknown, num?: boolean): Value => {
  const s = typeof shown === 'string' || typeof shown === 'number' ? String(shown) : '';
  if (!num || !s) return s;
  const n = Number(s.replace(/[,%]/g, ''));
  return Number.isFinite(n) ? n : s;
};

/** A table of the page as a sheet. `text`: what a drawn cell says, by its heading. */
export function sheetOf<T>(
  name: string,
  cols: Col<T>[],
  rows: T[],
  text: Record<string, (r: T) => string> = {},
): Sheet {
  const total = cols.map((c) => value(c.total, c.num));
  return {
    name,
    head: cols.map((c) => c.head),
    nums: cols.map((c) => !!c.num),
    rows: [
      ...rows.map((r) => cols.map((c) => value((text[c.head] ?? c.cell)(r), c.num))),
      ...(rows.length && total.some((t) => t !== '')
        ? [total.map((t, i) => (i === 0 && t === '' ? 'Total' : t))]
        : []),
    ],
  };
}

const plain = (s: string) => s.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function excelFile(company: string, title: string, period: string, sheets: Sheet[]) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const font = { name: 'Arial', size: 10 };
  const bold = { ...font, bold: true };
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), {
      views: [{ state: 'frozen', ySplit: 4 }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    ws.addRow([company]).font = { ...bold, size: 12 };
    ws.addRow([s.name === title ? title : `${title} · ${s.name}`]).font = bold;
    ws.addRow([period]).font = font;
    const head = ws.addRow(s.head);
    head.eachCell({ includeEmpty: true }, (c, i) => {
      c.font = bold;
      c.border = { bottom: { style: 'medium' } };
      c.alignment = { horizontal: s.nums[i - 1] ? 'right' : 'left' };
    });
    s.rows.forEach((r, k) => {
      const row = ws.addRow(r);
      const last = k === s.rows.length - 1 && r[0] === 'Total';
      row.font = last || r.length === 1 ? bold : font;
      row.eachCell((c) => {
        if (typeof c.value === 'number' && !Number.isInteger(c.value)) c.numFmt = '#,##0.00';
        if (last) c.border = { top: { style: 'thin' } };
      });
    });
    ws.columns.forEach((c, i) => {
      const longest = Math.max(
        s.head[i]?.length ?? 0,
        ...s.rows.filter((r) => r.length > 1).map((r) => String(r[i] ?? '').length),
      );
      c.width = Math.min(60, Math.max(10, longest + 3));
    });
  }
  return new Blob([await wb.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

const DOWN = 'M12 4v11M7.5 11l4.5 4.5L16.5 11M5 19.5h14';

export function ExportButtons({
  title,
  period,
  json,
  sheets,
}: {
  /** The report: "GSTR-1". */
  title: string;
  /** Its dates, for the file's name and the Excel's third line. */
  period: { from: string; to: string };
  /** The JSON file, or null when a box on the page has to be put right first (already said). */
  json: () => Filed | Promise<Filed> | null;
  sheets: () => Sheet[] | null;
}) {
  const book = useBook();
  const [busy, setBusy] = useState<'JSON' | 'Excel' | null>(null);
  const [look, setLook] = useState<{ name: string; problems: string[] } | null>(null);
  const company = book?.companyName ?? '';
  const name = (kind: string) =>
    `${plain(title)}_${plain(company)}_${period.from}_to_${period.to}.${kind}`;

  const run = (kind: 'JSON' | 'Excel') => async () => {
    setBusy(kind);
    try {
      if (kind === 'JSON') {
        const made = await json();
        if (made) {
          const body = JSON.stringify(made.file, null, 1);
          download(new Blob([body], { type: 'application/json' }), name('json'));
          if (made.problems.length) setLook({ name: name('json'), problems: made.problems });
          else toast(`${name('json')} is in your Downloads`);
        }
      } else {
        const all = sheets();
        if (all) {
          const [y, m, d] = period.from.split('-');
          const [y2, m2, d2] = period.to.split('-');
          const line = `From ${d}-${m}-${y} to ${d2}-${m2}-${y2}`;
          download(await excelFile(company, title, line, all), name('xlsx'));
          toast(`${name('xlsx')} is in your Downloads`);
        }
      }
    } catch (err) {
      toast(errorText(err), 'error');
    }
    setBusy(null);
  };

  return (
    <div className="report-out flex flex-none gap-2.5 print:hidden">
      {(['JSON', 'Excel'] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          disabled={!!busy}
          onClick={() => void run(kind)()}
          className="flex h-11 cursor-pointer items-center gap-2 border-[1.5px] border-foreground px-3.5 text-[15px] font-semibold hover:bg-accent disabled:cursor-wait disabled:opacity-60 max-md:justify-center max-md:px-2"
        >
          <Icon d={DOWN} size={18} width={1.8} />
          {busy === kind ? 'Making the file…' : `Export to ${kind}`}
        </button>
      ))}
      <Dialog
        open={!!look}
        onClose={() => setLook(null)}
        title={['Before', 'Filing']}
        alert
        className="w-[620px]"
      >
        <div className="flex flex-col gap-4 px-[26px] pb-[24px] pt-3 max-sm:px-4">
          <p className="m-0 text-[15px] leading-snug">
            The file is in your Downloads. Look at these before you upload it to the GST portal:
          </p>
          <ul className="m-0 flex max-h-[46vh] list-disc flex-col gap-2 overflow-y-auto pl-5 text-[15px] leading-snug">
            {look?.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <div className="flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => setLook(null)}
              className="flex h-12 cursor-pointer items-center bg-primary px-6 text-[15px] font-semibold text-primary-foreground"
            >
              OK
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
