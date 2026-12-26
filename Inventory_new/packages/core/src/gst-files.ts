// The files the GST portal and its offline tools take, for GSTR-1, GSTR-3B and GSTR-9 (owner,
// 2026-12-26; docs/design/GST-REPORTS.md §Files). Short names such as "txval" and "iamt" are the
// portal's own and can't be changed. The government doesn't publish them for everyone: they are as
// its returns API, its tools and other GST software use them, so each file has to be looked over
// on the portal before filing. The figures are the GST Reports' own, by the same rules (gst.ts).

import { B2CL_LIMIT, negateLines, sumTax, type GstBill, type GstNote, type Heads } from './gst.ts';
import type { HsnRow, TaxSums } from './gst.ts';
import type { G9Line, G9Values, G9Col } from './gstr9.ts';
import { round2 } from './round.ts';

/** A bill or a credit note with each line's tax type, which tells exempt from nil rated goods. */
export type FileBill = Omit<GstBill, 'lines'> & { lines: G9Line[] };
export type FileNote = Omit<GstNote, 'lines'> & { lines: G9Line[] };
/** A number given to a bill or a credit note, cancelled ones too. */
export type FileNo = { no: string; cancelled: boolean };

type Month = { gstin: string; companyState: string; from: string; to: string };

export const gstFileMessages = {
  noGstin:
    "Fill in the company's GSTIN in Company Settings first. The portal takes no file without it.",
  period:
    'The portal takes one month at a time (or a full quarter). Choose the month, then export again.',
  noHsn: (n: number, names: string) =>
    `${n} ${n === 1 ? 'item has' : 'items have'} no HSN code: ${names}. Fill it in Stock Item.`,
  badNo: (nos: string) =>
    `The portal takes bill numbers of up to 16 letters, digits, - and /: ${nos}.`,
  noPlace: (rows: string) =>
    `Type these on the portal yourself, as this file has no place for them: ${rows}.`,
};

const day = (iso: string) => iso.split('-').reverse().join('-');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The return's period, "052026": the month the dates are in, or a full quarter's last month.
 *  Null when they are neither. */
export function portalPeriod(from: string, to: string): string | null {
  const [fy, fm, fd] = from.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = to.split('-').map(Number) as [number, number, number];
  if (!(from <= to) || fy !== ty) return null;
  const quarter = fd === 1 && fm % 3 === 1 && tm === fm + 2 && td === lastDay(ty, tm);
  return fm === tm || quarter ? `${String(tm).padStart(2, '0')}${ty}` : null;
}

/** The portal's unit codes (UQC), and the shop's own ways of writing them. */
const UQC = new Set(
  `BAG BAL BDL BKL BOU BOX BTL BUN CAN CBM CCM CMS CTN DOZ DRM GGK GMS GRS GYD KGS KLR KME LTR MLT
   MTR MTS NOS PAC PCS PRS QTL ROL SET SQF SQM SQY TBS TGM THD TON TUB UGS UNT YDS`.split(/\s+/),
);
const UNIT_WORDS: Record<string, string> = {
  PC: 'PCS', PIECE: 'PCS', PIECES: 'PCS', NO: 'NOS', NUMBER: 'NOS', NUMBERS: 'NOS',
  KG: 'KGS', KILOGRAM: 'KGS', KILOGRAMS: 'KGS', GM: 'GMS', GRAM: 'GMS', GRAMS: 'GMS', G: 'GMS',
  L: 'LTR', LT: 'LTR', LTRS: 'LTR', LITRE: 'LTR', LITRES: 'LTR', ML: 'MLT', MTRS: 'MTR', M: 'MTR',
  METRE: 'MTR', METRES: 'MTR', CM: 'CMS', SQFT: 'SQF', SQMT: 'SQM', DZN: 'DOZ', DOZEN: 'DOZ',
  PAIR: 'PRS', PAIRS: 'PRS', PKT: 'PAC', PACK: 'PAC', PACKET: 'PAC', CARTON: 'CTN', BOTTLE: 'BTL',
  BOTTLES: 'BTL', BOXES: 'BOX', BUNDLE: 'BDL', ROLL: 'ROL', QUINTAL: 'QTL', TONNE: 'MTS', UNIT: 'UNT',
}; // prettier-ignore

export function portalUqc(unit: string): string {
  const u = unit.toUpperCase().replace(/[^A-Z]/g, '');
  return UQC.has(u) ? u : (UNIT_WORDS[u] ?? 'OTH');
}

/** A bill has either IGST or CGST + SGST, and the portal wants only the one it has. */
const taxOf = (t: TaxSums, inter: boolean) =>
  inter ? { iamt: t.igst, csamt: 0 } : { camt: t.cgst, samt: t.sgst, csamt: 0 };

const taxed = (lines: G9Line[]) => lines.filter((l) => l.rate > 0);
const free = (lines: G9Line[]) => lines.filter((l) => l.rate <= 0);

/** One row per rate, as the portal lists a bill. */
function rates(lines: G9Line[]): [number, TaxSums][] {
  const by = new Map<number, G9Line[]>();
  for (const l of lines) by.set(l.rate, [...(by.get(l.rate) ?? []), l]);
  return [...by].sort((a, b) => a[0] - b[0]).map(([rate, ls]) => [rate, sumTax(ls)]);
}
const itms = (lines: G9Line[], inter: boolean) =>
  rates(taxed(lines)).map(([rt, t], i) => ({
    num: i + 1,
    itm_det: { txval: t.taxable, rt, ...taxOf(t, inter) },
  }));

/** Puts each under its key, keeping the order they came in. */
function under<T, V>(rows: T[], key: (r: T) => string, value: (r: T) => V): [string, V[]][] {
  const by = new Map<string, V[]>();
  for (const r of rows) by.set(key(r), [...(by.get(key(r)) ?? []), value(r)]);
  return [...by];
}

const isService = (hsn: string) => hsn.startsWith('99');

/** Table 12: goods by HSN code, unit and rate, net of the credit notes. */
function hsnTable(lines: G9Line[]) {
  const rows = under(
    lines,
    (l) => `${l.hsn}|${isService(l.hsn) ? 'NA' : portalUqc(l.unit)}|${l.rate}`,
    (l) => l,
  ).map(([key, ls]) => {
    const [hsn_sc, uqc] = key.split('|') as [string, string];
    const t = sumTax(ls);
    const qty = isService(hsn_sc) ? 0 : ls.reduce((a, l) => a + l.qty, 0);
    return {
      hsn_sc,
      desc: ls[0]!.itemName.slice(0, 30),
      uqc,
      qty: Math.round(qty * 100) / 100,
      rt: ls[0]!.rate,
      txval: t.taxable,
      iamt: t.igst,
      camt: t.cgst,
      samt: t.sgst,
      csamt: 0,
    };
  });
  return rows
    .sort((a, b) => a.hsn_sc.localeCompare(b.hsn_sc) || a.rt - b.rt)
    .map((r, i) => ({ num: i + 1, ...r }));
}

/** Table 13: each run of numbers with the same beginning, from its first to its last. */
function series(nos: FileNo[]) {
  const digits = (no: string) => Number(/(\d+)\D*$/.exec(no)?.[1] ?? 0);
  return under(
    nos,
    (n) => n.no.replace(/\d+(\D*)$/, '#$1'),
    (n) => n,
  ).map(([, list], i) => {
    const sorted = [...list].sort((a, b) => digits(a.no) - digits(b.no));
    const cancel = list.filter((n) => n.cancelled).length;
    return {
      num: i + 1,
      from: sorted[0]!.no,
      to: sorted.at(-1)!.no,
      totnum: list.length,
      cancel,
      net_issue: list.length - cancel,
    };
  });
}

/** Table 8: 0% goods, by who bought them and where, and why there's no tax. */
function nilRated(bills: FileBill[]) {
  const KINDS = ['INTRB2B', 'INTRAB2B', 'INTRB2C', 'INTRAB2C'] as const;
  const sums = new Map<string, { expt_amt: number; nil_amt: number; ngsup_amt: number }>();
  for (const b of bills)
    for (const l of free(b.lines)) {
      const kind = `${b.interState ? 'INTR' : 'INTRA'}${b.gstin.trim() ? 'B2B' : 'B2C'}`;
      const s = sums.get(kind) ?? { expt_amt: 0, nil_amt: 0, ngsup_amt: 0 };
      const at =
        l.regType === 'Exempt' ? 'expt_amt' : l.regType === 'Non GST' ? 'ngsup_amt' : 'nil_amt';
      s[at] = round2(s[at] + l.taxable);
      sums.set(kind, s);
    }
  return KINDS.filter((k) => sums.has(k)).map((k) => ({ sply_ty: k, ...sums.get(k)! }));
}

/** What the portal would send back, said before the file is taken there. */
function problemsOf(bills: FileBill[], notes: FileNote[]): string[] {
  const out: string[] = [];
  const list = (names: string[]) =>
    names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
  const noHsn = [
    ...new Set(
      [...bills, ...notes].flatMap((b) => b.lines.filter((l) => !l.hsn).map((l) => l.itemName)),
    ),
  ];
  if (noHsn.length) out.push(gstFileMessages.noHsn(noHsn.length, list(noHsn)));
  const bad = [...bills, ...notes].map((b) => b.billNo).filter((n) => !/^[\w/-]{1,16}$/.test(n));
  if (bad.length) out.push(gstFileMessages.badNo(list(bad)));
  return out;
}

const minus = (notes: FileNote[]): FileNote[] =>
  notes.map((n) => ({ ...n, lines: negateLines(n.lines) }));
const registered = (b: { gstin: string }) => !!b.gstin.trim();

/** GSTR-1 for the portal, and what it would refuse. The period must be one return's. */
export function gstr1File(
  p: Month & { bills: FileBill[]; notes: FileNote[]; billNos: FileNo[]; noteNos: FileNo[] },
) {
  const posOf = (b: FileBill) => b.stateCode || p.companyState;
  const taxable = p.bills.filter((b) => taxed(b.lines).length);
  const noted = p.notes.filter((n) => taxed(n.lines).length);
  const isLarge = (b: FileBill) => !registered(b) && b.interState && b.value > B2CL_LIMIT;
  const isLargeNote = (n: FileNote) =>
    !registered(n) && n.interState && (n.againstValue ?? 0) > B2CL_LIMIT;

  const b2b = under(taxable.filter(registered), (b) => b.gstin, (b) => ({
    inum: b.billNo,
    idt: day(b.date),
    val: b.value,
    pos: posOf(b),
    rchrg: 'N',
    inv_typ: 'R',
    itms: itms(b.lines, b.interState),
  })).map(([ctin, inv]) => ({ ctin, inv })); // prettier-ignore

  const b2cl = under(taxable.filter(isLarge), posOf, (b) => ({
    inum: b.billNo,
    idt: day(b.date),
    val: b.value,
    itms: itms(b.lines, true),
  })).map(([pos, inv]) => ({ pos, inv }));

  // Every other sale to an unregistered buyer, less what came back, by state and rate.
  const small = [
    ...taxable.filter((b) => !registered(b) && !isLarge(b)),
    ...minus(noted.filter((n) => !registered(n) && !isLargeNote(n))),
  ];
  const b2cs = under(
    small.flatMap((b) => taxed(b.lines).map((l) => ({ l, pos: posOf(b), inter: b.interState }))),
    (r) => `${r.pos}|${r.l.rate}|${r.inter}`,
    (r) => r,
  ).map(([, rows]) => {
    const { pos, inter, l } = rows[0]!;
    const t = sumTax(rows.map((r) => r.l));
    return {
      sply_ty: inter ? 'INTER' : 'INTRA',
      rt: l.rate,
      typ: 'OE',
      pos,
      txval: t.taxable,
      ...taxOf(t, inter),
    };
  });

  const noteHead = (n: FileNote) => ({
    ntty: 'C',
    nt_num: n.billNo,
    nt_dt: day(n.date),
    val: n.value,
    pos: posOf(n),
  });
  const cdnr = under(noted.filter(registered), (n) => n.gstin, (n) => ({
    ...noteHead(n),
    rchrg: 'N',
    inv_typ: 'R',
    itms: itms(n.lines, n.interState),
  })).map(([ctin, nt]) => ({ ctin, nt })); // prettier-ignore
  const cdnur = noted
    .filter(isLargeNote)
    .map((n) => ({ typ: 'B2CL', ...noteHead(n), itms: itms(n.lines, true) }));

  const net = [...p.bills, ...minus(p.notes)];
  const nil = nilRated(net);
  const linesOf = (b: FileBill[]) => b.flatMap((x) => x.lines);
  const docs = [
    { doc_num: 1, docs: series(p.billNos) },
    { doc_num: 5, docs: series(p.noteNos) },
  ].filter((d) => d.docs.length);

  return {
    file: {
      gstin: p.gstin,
      fp: portalPeriod(p.from, p.to) ?? '',
      // A table with nothing in it is left out, as the portal's own tool does.
      ...(b2b.length ? { b2b } : {}),
      ...(b2cl.length ? { b2cl } : {}),
      ...(b2cs.length ? { b2cs } : {}),
      ...(cdnr.length ? { cdnr } : {}),
      ...(cdnur.length ? { cdnur } : {}),
      ...(nil.length ? { nil: { inv: nil } } : {}),
      hsn: {
        hsn_b2b: hsnTable(linesOf(net.filter(registered))),
        hsn_b2c: hsnTable(linesOf(net.filter((b) => !registered(b)))),
      },
      ...(docs.length ? { doc_issue: { doc_det: docs } } : {}),
    },
    problems: problemsOf(p.bills, p.notes),
  };
}

const NO_TAX = { iamt: 0, camt: 0, samt: 0, csamt: 0 };

/** GSTR-3B for the portal. The tax payment (Table 6) is made on the portal itself. */
export function gstr3bFile(p: Month & { bills: FileBill[]; notes: FileNote[]; itc: Heads }) {
  const net = [...p.bills, ...minus(p.notes)];
  const lines = net.flatMap((b) => b.lines);
  const out = sumTax(taxed(lines));
  const nonGst = free(lines).filter((l) => l.regType === 'Non GST');
  const other = free(lines).filter((l) => l.regType !== 'Non GST');
  const unreg = under(
    net.filter((b) => !registered(b) && b.interState && taxed(b.lines).length),
    (b) => b.stateCode || p.companyState,
    (b) => sumTax(taxed(b.lines)),
  )
    .map(([pos, sums]) => ({ pos, t: sumTax(sums) }))
    .map(({ pos, t }) => ({ pos, txval: t.taxable, iamt: t.igst }))
    .sort((a, b) => a.pos.localeCompare(b.pos));
  const itc = { iamt: p.itc.igst, camt: p.itc.cgst, samt: p.itc.sgst, csamt: 0 };
  const none = (ty: string) => ({ ty, ...NO_TAX });
  return {
    gstin: p.gstin,
    ret_period: portalPeriod(p.from, p.to) ?? '',
    inward_sup: {
      isup_details: [
        { ty: 'GST', inter: 0, intra: 0 },
        { ty: 'NONGST', inter: 0, intra: 0 },
      ],
    },
    sup_details: {
      osup_det: { txval: out.taxable, iamt: out.igst, camt: out.cgst, samt: out.sgst, csamt: 0 },
      osup_zero: { txval: 0, iamt: 0, csamt: 0 },
      osup_nil_exmp: { txval: sumTax(other).taxable },
      isup_rev: { txval: 0, ...NO_TAX },
      osup_nongst: { txval: sumTax(nonGst).taxable },
    },
    inter_sup: { unreg_details: unreg, comp_details: [], uin_details: [] },
    itc_elg: {
      itc_avl: [none('IMPG'), none('IMPS'), none('ISRC'), none('ISD'), { ty: 'OTH', ...itc }],
      itc_rev: [none('RUL'), none('OTH')],
      itc_net: itc,
      itc_inelg: [none('RUL'), none('OTH')],
    },
  };
}

/** Rows of the form that came after the portal's names were last seen: 4G1 and 5C1 (FY 2023-24),
 *  6A1, 7A1, 7A2 and 8H1 (FY 2024-25). */
const G9_NO_PLACE = ['4G1', '5C1', '6A1', '7A1', '7A2', '8H1'];

const g9Hsn = (rows: HsnRow[]) =>
  rows
    .filter((r) => r.hsn)
    .map((r) => ({
      hsn_sc: r.hsn,
      uqc: isService(r.hsn) ? 'NA' : portalUqc(r.uqc),
      desc: r.description.slice(0, 30),
      isconcesstional: 'N', // the portal's own spelling
      qty: isService(r.hsn) ? 0 : r.qty,
      txval: r.taxable,
      rt: r.rate,
      iamt: r.igst,
      camt: r.cgst,
      samt: r.sgst,
      csamt: 0,
    }));

/** GSTR-9 for the portal, from the worked-out form (gstr9), and what has to be typed there. */
export function gstr9File(p: {
  gstin: string;
  /** The year's last day. */
  to: string;
  values: G9Values;
  hsnOut: HsnRow[];
  hsnIn: HsnRow[];
}) {
  const at = (id: string, c: G9Col) => p.values[id]?.[c] ?? 0;
  const tax = (id: string) => ({
    iamt: at(id, 'igst'),
    camt: at(id, 'cgst'),
    samt: at(id, 'sgst'),
    csamt: at(id, 'cess'),
  });
  const full = (id: string) => ({ txval: at(id, 'taxable'), ...tax(id) });
  const value = (id: string) => ({ txval: at(id, 'taxable') });
  const igst = (id: string) => ({ iamt: at(id, 'igst'), csamt: at(id, 'cess') });
  const cs = (id: string) => ({ camt: at(id, 'cgst'), samt: at(id, 'sgst') });
  /** Goods, capital goods and services under one row. */
  const split = (id: string) => [
    { itc_typ: 'ip', ...tax(`${id}1`) },
    { itc_typ: 'cg', ...tax(`${id}2`) },
    { itc_typ: 'is', ...tax(`${id}3`) },
  ];
  const paid = (id: string) => ({ txpyble: at(id, 'payable'), txpaid_cash: at(id, 'cash') });
  const extra = (id: string) => ({ txpyble: at(id, 'payable'), txpaid: at(id, 'paid') });
  const demand = (id: string) => ({
    ...tax(id),
    intr: at(id, 'interest'),
    pen: at(id, 'penalty'),
    fee: at(id, 'fee'),
  });
  const other = (id: string, desc: string) =>
    Object.values(tax(id)).some(Boolean) ? [{ desc, ...tax(id) }] : [];
  const zero =
    !at('5N', 'taxable') && !at('4N', 'taxable') && !at('6O', 'cgst') && !at('6O', 'igst');

  const typedElsewhere = G9_NO_PLACE.filter((id) =>
    Object.values(p.values[id] ?? {}).some(Boolean),
  );
  return {
    file: {
      gstin: p.gstin,
      fp: `03${p.to.slice(0, 4)}`,
      isnil: zero ? 'Y' : 'N',
      table4: {
        b2c: full('4A'),
        b2b: full('4B'),
        exp: { txval: at('4C', 'taxable'), ...igst('4C') },
        sez: { txval: at('4D', 'taxable'), ...igst('4D') },
        deemed: full('4E'),
        at: full('4F'),
        rchrg: full('4G'),
        sub_totalAG: full('4H'),
        cr_nt: full('4I'),
        dr_nt: full('4J'),
        amd_pos: full('4K'),
        amd_neg: full('4L'),
        sub_totalIL: full('4M'),
        sup_adv: full('4N'),
      },
      table5: {
        zero_rtd: value('5A'),
        sez: value('5B'),
        rchrg: value('5C'),
        exmt: value('5D'),
        nil: value('5E'),
        non_gst: value('5F'),
        sub_totalAF: value('5G'),
        cr_nt: value('5H'),
        dr_nt: value('5I'),
        amd_pos: value('5J'),
        amd_neg: value('5K'),
        sub_totalHK: value('5L'),
        tover_tax_np: value('5M'),
        total_tover: full('5N'),
      },
      table6: {
        itc_3b: tax('6A'),
        supp_non_rchrg: split('6B'),
        supp_rchrg_unreg: split('6C'),
        supp_rchrg_reg: split('6D'),
        iog: [
          { itc_typ: 'ip', ...igst('6E1') },
          { itc_typ: 'cg', ...igst('6E2') },
        ],
        ios: igst('6F'),
        isd: tax('6G'),
        itc_clmd: tax('6H'),
        sub_totalBH: tax('6I'),
        difference: tax('6J'),
        tran1: cs('6K'),
        tran2: cs('6L'),
        other: tax('6M'),
        sub_totalKM: tax('6N'),
        total_itc_availed: tax('6O'),
      },
      table7: {
        rule37: tax('7A'),
        rule39: tax('7B'),
        rule42: tax('7C'),
        rule43: tax('7D'),
        sec17: tax('7E'),
        revsl_tran1: cs('7F'),
        revsl_tran2: cs('7G'),
        other: other('7H', 'Other reversals'),
        tot_itc_revd: tax('7I'),
        net_itc_aval: tax('7J'),
      },
      table8: {
        itc_2a: tax('8A'),
        itc_tot: tax('8B'),
        itc_inwd_supp: tax('8C'),
        differenceABC: tax('8D'),
        itc_nt_availd: tax('8E'),
        itc_nt_eleg: tax('8F'),
        iog_taxpaid: igst('8G'),
        iog_itc_availd: igst('8H'),
        differenceGH: igst('8I'),
        iog_itc_ntavaild: igst('8J'),
        tot_itc_lapsed: tax('8K'),
      },
      table9: {
        iamt: {
          ...paid('9I'),
          tax_paid_itc_iamt: at('9I', 'itcI'),
          tax_paid_itc_camt: at('9I', 'itcC'),
          tax_paid_itc_samt: at('9I', 'itcS'),
        },
        camt: {
          ...paid('9C'),
          tax_paid_itc_iamt: at('9C', 'itcI'),
          tax_paid_itc_camt: at('9C', 'itcC'),
        },
        samt: {
          ...paid('9S'),
          tax_paid_itc_iamt: at('9S', 'itcI'),
          tax_paid_itc_samt: at('9S', 'itcS'),
        },
        csamt: { ...paid('9X'), tax_paid_itc_csamt: at('9X', 'itcCess') },
        intr: paid('9N'),
        fee: paid('9F'),
        pen: paid('9P'),
        other: paid('9O'),
      },
      table10: {
        dbn_amd: full('10'),
        cdn_amd: full('11'),
        itc_rvsl: tax('12'),
        itc_availd: tax('13'),
      },
      table14: {
        iamt: extra('14I'),
        camt: extra('14C'),
        samt: extra('14S'),
        csamt: extra('14X'),
        intr: extra('14N'),
      },
      table15: {
        rfd_clmd: tax('15A'),
        rfd_sanc: tax('15B'),
        rfd_rejt: tax('15C'),
        rfd_pend: tax('15D'),
        tax_dmnd: demand('15E'),
        tax_paid: demand('15F'),
        dmnd_pend: demand('15G'),
      },
      table16: {
        comp_supp: value('16A'),
        deemed_supp: full('16B'),
        not_returned: full('16C'),
      },
      table17: { items: g9Hsn(p.hsnOut) },
      table18: { items: g9Hsn(p.hsnIn) },
    },
    problems: typedElsewhere.length
      ? [gstFileMessages.noPlace(typedElsewhere.join(', '))]
      : ([] as string[]),
  };
}
