// Voucher printing (voucher_print.dart): ask for the voucher number, look it up, refuse a
// cancelled one, then show the A4 voucher with a Print button. Receipts and payments follow
// MDA's layout; MDA's "An MDA Softwares" line is left out (unbranded, LOGIC-SPEC §15). Journal,
// Debit Note and Credit Note (MDA had no print for them) list every line (added 2026-11-14).

import { amountInWords, brand } from '@qi/core';
import { useEffect, useRef, useState } from 'react';
import { api, unwrap, type OkBody } from '../../api.ts';
import { Dialog, MessageDialog } from '../../components/Dialog.tsx';
import { fa } from '../../format.ts';

type Printed = NonNullable<
  OkBody<Awaited<ReturnType<typeof api.api.vouchers.print.$get>>>['voucher']
>;
type Kind = 'receipt' | 'payment' | 'journal' | 'debit' | 'credit';

const WORD: Record<Kind, string> = {
  receipt: 'Receipt',
  payment: 'Payment',
  journal: 'Journal',
  debit: 'Debit Note',
  credit: 'Credit Note',
};
const EXAMPLE: Record<Kind, string> = {
  receipt: 'e.g. RCP-001',
  payment: 'e.g. PAY-001',
  journal: 'e.g. JNL-001',
  debit: 'e.g. DRN-001',
  credit: 'e.g. CRN-001',
};

const BTN =
  'flex h-11 cursor-pointer items-center border-[1.5px] border-foreground px-[18px] text-sm font-semibold';
const MAIN =
  'flex h-11 cursor-pointer items-center bg-primary px-[18px] text-sm font-semibold text-primary-foreground';

/** Runs MDA's print flow; `open` starts it with the number currently on screen. */
export function PrintVoucher({
  kind,
  open,
  defaultNo,
  onDone,
}: {
  kind: Kind;
  open: boolean;
  defaultNo: string;
  onDone: () => void;
}) {
  const word = WORD[kind];
  const [no, setNo] = useState(defaultNo);
  const [asking, setAsking] = useState(false);
  const [info, setInfo] = useState<{ title: [string, string]; text: string } | null>(null);
  const [preview, setPreview] = useState<Printed | null>(null);
  const [printing, setPrinting] = useState<Printed | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setNo(defaultNo);
      setAsking(true);
    }
  }, [open, defaultNo]);

  // Print once the sheet is on the page and the preview has closed; then tidy up.
  useEffect(() => {
    if (!printing) return;
    const after = () => setPrinting(null);
    window.addEventListener('afterprint', after, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', after);
    };
  }, [printing]);

  const finish = () => {
    setAsking(false);
    setInfo(null);
    setPreview(null);
    onDone();
  };

  async function look() {
    const n = no.trim();
    setAsking(false);
    if (!n) return finish();
    const { voucher } = await unwrap(api.api.vouchers.print.$get({ query: { no: n, kind } }));
    if (!voucher) {
      setInfo({
        title: ['Not', 'Found'],
        text: `No ${word.toLowerCase()} found with voucher number "${n}".`,
      });
    } else if (voucher.status === 'Cancelled') {
      setInfo({
        title: ['Cancelled', 'Voucher'],
        text: `${word} "${n}" has been cancelled and cannot be printed.`,
      });
    } else {
      setPreview(voucher);
    }
  }

  return (
    <>
      <Dialog open={asking} onClose={finish} title={['Print', word]} className="w-[440px]">
        <form
          className="flex flex-col gap-3 px-[26px] pb-[22px] pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void look();
          }}
        >
          <label htmlFor="print-no" className="text-sm text-muted-foreground">
            Enter the {word.toLowerCase()} (voucher) number to print.
          </label>
          <input
            id="print-no"
            ref={input}
            autoFocus
            value={no}
            onChange={(e) => setNo(e.target.value.toUpperCase())}
            placeholder={EXAMPLE[kind]}
            className="h-11 field-box px-3 font-mono text-base outline-none focus-visible:outline-none"
          />
          <div className="flex justify-end gap-2.5 pt-1">
            <button type="button" onClick={finish} className={BTN}>
              Cancel
            </button>
            <button type="submit" className={MAIN}>
              Preview
            </button>
          </div>
        </form>
      </Dialog>

      <MessageDialog
        open={!!info}
        kind="error"
        title={info?.title ?? ['', '']}
        text={info?.text ?? ''}
        onClose={finish}
      />

      <Dialog
        open={!!preview}
        onClose={finish}
        title={[preview ? sheetTitle(preview) : '', '']}
        className="w-[900px]"
      >
        <div className="max-h-[70vh] overflow-auto bg-neutral-200 p-4">
          {preview && (
            <div className="mx-auto w-[794px] max-w-none origin-top bg-white p-[37px] shadow max-md:w-[640px] max-md:p-6">
              <Sheet v={preview} />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2.5 border-t border-border px-[26px] py-3">
          <button type="button" onClick={finish} className={BTN}>
            Close
          </button>
          <button
            type="button"
            className={MAIN}
            onClick={() => {
              const v = preview;
              finish();
              setPrinting(v);
            }}
          >
            Print
          </button>
        </div>
      </Dialog>

      {printing && (
        <div className="hidden bg-white p-[28pt] text-black print:block">
          <Sheet v={printing} />
        </div>
      )}
    </>
  );
}

const sheetTitle = (v: Printed) =>
  (
    ({
      RCP: 'Cash Receipt',
      BNK: 'Bank Receipt',
      PAY: 'Cash Payment',
      BPAY: 'Bank Payment',
      JNL: 'Journal Voucher',
      DRN: 'Debit Note',
      CRN: 'Credit Note',
    }) as Record<string, string>
  )[v.vchrType] ?? v.vchrType;

const join = (parts: (string | null | undefined)[], sep: string) =>
  parts
    .filter((p) => p && p.trim())
    .map((p) => p!.trim())
    .join(sep);

/** yyyy-MM-dd → dd-MM-yyyy */
const dmy = (iso: string) => iso.split('-').reverse().join('-');

/** dd-MM-yyyy h:mm am/pm */
function stamp() {
  const n = new Date();
  const h = n.getHours() % 12 || 12;
  return `${String(n.getDate()).padStart(2, '0')}-${String(n.getMonth() + 1).padStart(2, '0')}-${n.getFullYear()}  ${h}:${String(n.getMinutes()).padStart(2, '0')} ${n.getHours() < 12 ? 'am' : 'pm'}`;
}

/** The voucher, laid out as MDA's CR.pdf (voucher_print.dart:290-465). */
function Sheet({ v }: { v: Printed }) {
  if (['JNL', 'DRN', 'CRN'].includes(v.vchrType)) return <LinesSheet v={v} />;
  const c = v.company;
  const p = v.party;
  const receipt = v.vchrType === 'RCP' || v.vchrType === 'BNK';
  const compName = (c?.compName ?? '').trim() || 'Company';
  const compAddr = join([c?.add1, c?.add2, c?.city], ',');
  const compState = join([c?.city, c?.state], ',');
  const compContact = join([c?.phone, c?.mobile, c?.email], ',');
  const compTax = join(
    [c?.gstin ? `GSTIN: ${c.gstin}` : null, c?.pan ? `PAN: ${c.pan}` : null],
    '   ',
  );
  const partyAddr = join([p?.add1, p?.add2], ', ');
  const partyCityState = join([p?.city, p?.state, p?.pinCode], ' ');
  const onAccountOf =
    v.narration.trim() ||
    `Amount ${receipt ? 'received' : 'paid'}${v.refNo.trim() ? ` Ag. ${v.refNo.trim()}` : ''}`;
  // Bank vouchers print "By Bank" (MDA printed "By Cash" on bank payments: Q-47).
  const bank = v.vchrType === 'BNK' || v.vchrType === 'BPAY';
  const amountLabel = bank ? 'By Bank' : 'By Cash';
  // Several parties under one number (2026-12-24): a table of them instead of one party's details.
  const entries = v.lines.filter((l) => (receipt ? l.cr : l.dr) > 0);
  const cell = 'border border-neutral-900 px-2 py-1.5';
  const row = (label: string, value: string, strong = false) => (
    <div className="flex gap-2 py-[5px] text-[10.5pt]">
      <span className="w-[150px] flex-none text-[9.5pt] text-neutral-600">{label}</span>
      <span className={strong ? 'font-bold text-blue-700' : ''}>{value}</span>
    </div>
  );
  return (
    <div className="font-sans text-neutral-900">
      <div className="border border-neutral-900">
        <div className="border-b border-neutral-900 px-3 py-2.5">
          <div className="text-[15pt] font-bold uppercase text-blue-700 underline">{compName}</div>
          {compAddr && <div className="text-[9.5pt]">{compAddr}</div>}
          {compState && <div className="text-[9.5pt] uppercase">{compState}</div>}
          {compContact && <div className="text-[9.5pt]">{compContact}</div>}
          {compTax && <div className="text-[9.5pt]">{compTax}</div>}
        </div>
        <div className="border-b border-neutral-900 py-1.5 text-center text-[12pt] font-bold underline">
          {sheetTitle(v)}
        </div>
        <div className="px-3 py-3">
          <div className="flex flex-wrap items-baseline gap-x-[30px] py-[5px] text-[10.5pt]">
            <span className="flex gap-2">
              <span className="w-[150px] text-[9.5pt] text-neutral-600">Voucher No.</span>
              <span className="font-bold">{v.vchrNo}</span>
            </span>
            <span>Date&nbsp;&nbsp;{dmy(v.vchrDate)}</span>
            {v.vchrType === 'BNK' && v.drName && (
              <span>
                <span className="text-[9.5pt] text-neutral-600">Debited in A/c&nbsp;&nbsp;</span>
                {v.drName.toUpperCase()}
              </span>
            )}
            {v.vchrType === 'BPAY' && v.crName && (
              <span>
                <span className="text-[9.5pt] text-neutral-600">Credited in A/c&nbsp;&nbsp;</span>
                {v.crName.toUpperCase()}
              </span>
            )}
          </div>
          {entries.length > 1 ? (
            <>
              <table className="my-2 w-full border-collapse text-[10pt]">
                <thead>
                  <tr className="bg-neutral-100 text-left">
                    <th className={`${cell} w-[46px]`}>SNo.</th>
                    <th className={cell}>{receipt ? 'Received From' : 'Paid To'}</th>
                    <th className={cell}>On Account Of</th>
                    <th className={`${cell} w-[120px] text-right`}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((l, i) => (
                    <tr key={l.lineNo}>
                      <td className={cell}>{i + 1}</td>
                      <td className={`${cell} font-bold`}>
                        {(l.accName ?? l.accCode).toUpperCase()}
                      </td>
                      <td className={cell}>{l.narration}</td>
                      <td className={`${cell} text-right`}>{fa(receipt ? l.cr : l.dr)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className={`${cell} text-right`} colSpan={3}>
                      Total
                    </td>
                    <td className={`${cell} text-right`}>{fa(v.amount)}</td>
                  </tr>
                </tbody>
              </table>
              {row('A Sum Of', amountInWords(v.amount))}
              {row(amountLabel, fa(v.amount))}
              {v.refNo.trim() && row('Reference No.', v.refNo.trim())}
            </>
          ) : (
            <>
              {row(
                receipt ? 'Received On Account Of' : 'Payment Made On Account Of',
                (p?.accName ?? '').toUpperCase(),
                true,
              )}
              {row("Father's Name", '')}
              {partyAddr && row('Address', partyAddr)}
              {partyCityState && row('', `. ${partyCityState}`.toUpperCase())}
              {row('Contact No.', join([p?.mobile, p?.phone], ', '))}
              {row('Email', p?.email ?? '')}
              {row('A Sum Of', amountInWords(v.amount))}
              {row(amountLabel, fa(v.amount))}
              {row('On Account Of', onAccountOf)}
            </>
          )}
        </div>
        <div className="flex items-start border-t border-neutral-900 px-3 pb-3 pt-2.5">
          <span className="flex-1 text-[9pt] text-neutral-600">NOTE :</span>
          <div className="flex flex-col items-end gap-8">
            <span className="text-[10pt] font-bold">For&nbsp;&nbsp;{compName.toUpperCase()}</span>
            <span className="text-[9pt]">(Authorised Signatory)</span>
          </div>
        </div>
      </div>
      <div className="flex justify-between pt-1.5 text-[8pt] text-neutral-600">
        <span>{stamp()}</span>
        <span>Printed by {brand.appName}</span>
      </div>
    </div>
  );
}

/** Journal, Debit Note and Credit Note: the company, the voucher, then every Dr and Cr line. */
function LinesSheet({ v }: { v: Printed }) {
  const c = v.company;
  const compName = (c?.compName ?? '').trim() || 'Company';
  const compAddr = join([c?.add1, c?.add2, c?.city, c?.state], ', ');
  const compTax = join(
    [c?.gstin ? `GSTIN: ${c.gstin}` : null, c?.pan ? `PAN: ${c.pan}` : null],
    '   ',
  );
  const dr = v.lines.reduce((a, l) => a + l.dr, 0);
  const cr = v.lines.reduce((a, l) => a + l.cr, 0);
  const reason = v.lines.find((l) => l.narration)?.narration ?? '';
  const cell = 'border border-neutral-900 px-2 py-1.5';
  return (
    <div className="font-sans text-neutral-900">
      <div className="border border-neutral-900">
        <div className="border-b border-neutral-900 px-3 py-2.5">
          <div className="text-[15pt] font-bold uppercase text-blue-700 underline">{compName}</div>
          {compAddr && <div className="text-[9.5pt]">{compAddr}</div>}
          {compTax && <div className="text-[9.5pt]">{compTax}</div>}
        </div>
        <div className="border-b border-neutral-900 py-1.5 text-center text-[12pt] font-bold underline">
          {sheetTitle(v)}
        </div>
        <div className="flex flex-wrap gap-x-[30px] px-3 py-2.5 text-[10.5pt]">
          <span>
            <span className="text-[9.5pt] text-neutral-600">Voucher No.&nbsp;&nbsp;</span>
            <span className="font-bold">{v.vchrNo}</span>
          </span>
          <span>Date&nbsp;&nbsp;{dmy(v.vchrDate)}</span>
          {v.refNo.trim() && <span>Ref.&nbsp;&nbsp;{v.refNo.trim()}</span>}
          {v.party && (
            <span>
              <span className="text-[9.5pt] text-neutral-600">Party&nbsp;&nbsp;</span>
              <span className="font-bold">{v.party.accName.toUpperCase()}</span>
            </span>
          )}
        </div>
        <div className="px-3 pb-3">
          <table className="w-full border-collapse text-[10pt]">
            <thead>
              <tr className="bg-neutral-100 text-left">
                <th className={cell}>Particulars</th>
                <th className={`${cell} w-[130px] text-right`}>Debit</th>
                <th className={`${cell} w-[130px] text-right`}>Credit</th>
              </tr>
            </thead>
            <tbody>
              {v.lines.map((l) => (
                <tr key={l.lineNo}>
                  <td className={cell}>{l.accName ?? l.accCode}</td>
                  <td className={`${cell} text-right`}>{l.dr ? fa(l.dr) : ''}</td>
                  <td className={`${cell} text-right`}>{l.cr ? fa(l.cr) : ''}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className={`${cell} text-right`}>Total</td>
                <td className={`${cell} text-right`}>{fa(dr)}</td>
                <td className={`${cell} text-right`}>{fa(cr)}</td>
              </tr>
            </tbody>
          </table>
          <div className="pt-2.5 text-[10pt]">
            <span className="text-[9.5pt] text-neutral-600">Amount in words&nbsp;&nbsp;</span>
            {amountInWords(Math.max(dr, cr))}
          </div>
          {v.vchrType !== 'JNL' && reason && (
            <div className="pt-1.5 text-[10pt]">
              <span className="text-[9.5pt] text-neutral-600">Reason&nbsp;&nbsp;</span>
              {reason}
            </div>
          )}
          {v.narration.trim() && (
            <div className="pt-1.5 text-[10pt]">
              <span className="text-[9.5pt] text-neutral-600">Narration&nbsp;&nbsp;</span>
              {v.narration.trim()}
            </div>
          )}
        </div>
        <div className="flex items-start border-t border-neutral-900 px-3 pb-3 pt-2.5">
          <span className="flex-1 text-[9pt] text-neutral-600">Prepared by</span>
          <div className="flex flex-col items-end gap-8">
            <span className="text-[10pt] font-bold">For&nbsp;&nbsp;{compName.toUpperCase()}</span>
            <span className="text-[9pt]">(Authorised Signatory)</span>
          </div>
        </div>
      </div>
      <div className="flex justify-between pt-1.5 text-[8pt] text-neutral-600">
        <span>{stamp()}</span>
        <span>Printed by {brand.appName}</span>
      </div>
    </div>
  );
}
