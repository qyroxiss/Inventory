// Opens a supplier's bill (PDF, Excel or CSV) in the browser and hands its words to the reader in
// core/supplier-bill.ts (owner, 2026-12-26). The file never leaves this computer and isn't kept.
// The PDF and Excel readers are big, so they load only when a file is chosen.

import { csvRows, gridPages, sheetCell, type BillWord } from '@qi/core';

/** What the file box offers. */
export const BILL_FILES = '.pdf,.xlsx,.csv';
const MOST_MB = 20;

export const billFileMessages = {
  tooBig: `This file is bigger than ${MOST_MB} MB. Choose the bill's own PDF or Excel file.`,
  notABill: 'Choose a PDF, Excel (.xlsx) or CSV file.',
  oldExcel: 'This is an old Excel file (.xls). Open it in Excel, save it as .xlsx and choose that.',
  photo:
    "A photo can't be read yet. Ask the supplier for the bill's PDF or Excel file and choose that.",
  scan: "This PDF is only a photo of the bill, so there is nothing to read in it. Ask the supplier for the PDF from their billing software, or an Excel file.",
  locked: 'This PDF is locked with a password. Save it without the password and choose it again.',
  damaged: "This file couldn't be opened. It may be damaged; download it again and try once more.",
}; // prettier-ignore

/** Something about the file the person can put right, in plain words. */
export class BillFileError extends Error {}

const kindOf = (file: File) => /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? '';

/** Why this file can't be a bill, before it is opened; null when it can. */
export function billFileProblem(file: File): string | null {
  const kind = kindOf(file);
  if (file.type.startsWith('image/')) return billFileMessages.photo;
  if (kind === 'xls') return billFileMessages.oldExcel;
  if (!['pdf', 'xlsx', 'csv'].includes(kind)) return billFileMessages.notABill;
  return file.size > MOST_MB * 1024 * 1024 ? billFileMessages.tooBig : null;
}

export async function billPages(file: File): Promise<BillWord[][]> {
  const problem = billFileProblem(file);
  if (problem) throw new BillFileError(problem);
  const kind = kindOf(file);
  const bytes = await file.arrayBuffer();
  try {
    if (kind === 'csv') return gridPages([csvRows(new TextDecoder().decode(bytes))]);
    return kind === 'pdf' ? await pdfPages(bytes) : gridPages(await sheets(bytes));
  } catch (err) {
    if (err instanceof BillFileError) throw err;
    if ((err as Error)?.name === 'PasswordException')
      throw new BillFileError(billFileMessages.locked);
    console.error(err);
    throw new BillFileError(billFileMessages.damaged);
  }
}

async function pdfPages(bytes: ArrayBuffer): Promise<BillWord[][]> {
  // The build for older browsers too: a shop's phone or PC may not be the newest.
  const [pdf, { default: Reader }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
  ]);
  const port = new Reader();
  // Its types only know a worker it makes itself.
  const worker = new pdf.PDFWorker({ port } as unknown as { port: null });
  const task = pdf.getDocument({ data: new Uint8Array(bytes), worker, verbosity: 0 });
  try {
    const doc = await task.promise;
    const pages: BillWord[][] = [];
    // A bill of more pages than this isn't one bill.
    for (let p = 1; p <= Math.min(doc.numPages, 40); p++) {
      const page = await doc.getPage(p);
      const view = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      pages.push(
        items.flatMap((i) => {
          if (!('str' in i) || !i.str.trim()) return [];
          const [x, y] = view.convertToViewportPoint(i.transform[4], i.transform[5]);
          return [{ x: x!, y: y!, w: i.width, h: i.height || 8, s: i.str }];
        }),
      );
    }
    if (!pages.some((w) => w.length)) throw new BillFileError(billFileMessages.scan);
    return pages;
  } finally {
    await task.destroy();
    worker.destroy();
    port.terminate();
  }
}

async function sheets(bytes: ArrayBuffer): Promise<string[][][]> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  return book.worksheets
    .filter((s) => s.state === 'visible')
    .map((sheet) => {
      const rows: string[][] = [];
      sheet.eachRow((row) => {
        const cells: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, c) => {
          // A merged cell says its text once, in its first place.
          const again = cell.isMerged && cell.master.address !== cell.address;
          cells[c - 1] = again ? '' : sheetCell(cell.value, cell.numFmt);
        });
        rows.push(Array.from(cells, (s) => s ?? ''));
      });
      return rows;
    });
}
