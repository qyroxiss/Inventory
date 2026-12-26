// The files for the GST portal (owner, 2026-12-26). The names and shapes are the portal's own, as
// its returns API and offline tools use them, so they're spelled out here in full.
import { describe, expect, test } from 'vitest';
import {
  gstr1File,
  gstr3bFile,
  gstr9,
  gstr9File,
  portalPeriod,
  portalUqc,
  type FileBill,
  type FileNote,
} from '../src/index.ts';

const ME = '09ABCDE1234F1ZY';
const BUYER = '09AAACB2894G1ZG';
const OUT = '27AAACB2894G1ZI';
const line = (taxable: number, rate: number, inter = false, more = {}) => ({
  hsn: '0405', itemName: 'Ghee 1 L', unit: 'Pcs', qty: 2, rate, taxable, regType: 'Taxable',
  igst: inter ? (taxable * rate) / 100 : 0,
  cgst: inter ? 0 : (taxable * rate) / 200,
  sgst: inter ? 0 : (taxable * rate) / 200,
  ...more,
}); // prettier-ignore
const bill = (billNo: string, gstin: string, lines: FileBill['lines'], more = {}): FileBill => ({
  billNo, date: '2026-05-03', partyName: 'Buyer', gstin, stateCode: gstin.slice(0, 2),
  interState: false, value: 1050, lines, ...more,
}); // prettier-ignore
const note = (billNo: string, gstin: string, lines: FileBill['lines'], more = {}): FileNote => ({
  ...bill(billNo, gstin, lines), againstBillNo: 'SAL-1', againstDate: '2026-05-01', ...more,
}); // prettier-ignore
const make = (bills: FileBill[], notes: FileNote[] = [], numbers = {}) =>
  gstr1File({
    gstin: ME,
    companyState: '09',
    from: '2026-05-01',
    to: '2026-05-31',
    bills,
    notes,
    billNos: bills.map((b) => ({ no: b.billNo, cancelled: false })),
    noteNos: notes.map((n) => ({ no: n.billNo, cancelled: false })),
    ...numbers,
  });

describe('the return period', () => {
  test('a month, part of one, or a full quarter (its last month)', () => {
    expect(portalPeriod('2026-05-01', '2026-05-31')).toBe('052026');
    expect(portalPeriod('2026-05-04', '2026-05-20')).toBe('052026');
    expect(portalPeriod('2026-10-01', '2026-12-31')).toBe('122026');
    expect(portalPeriod('2027-01-01', '2027-03-31')).toBe('032027');
  });
  test('anything else is not one return', () => {
    expect(portalPeriod('2026-04-01', '2027-03-31')).toBeNull();
    expect(portalPeriod('2026-05-01', '2026-07-31')).toBeNull();
    expect(portalPeriod('2026-04-02', '2026-06-30')).toBeNull();
    expect(portalPeriod('2026-06-01', '2026-05-01')).toBeNull();
  });
});

test("units become the portal's own codes", () => {
  expect(['Pcs', 'Kgs', 'KG', 'ltr', 'Box', 'Dzn', 'Nos', 'CTN'].map(portalUqc)).toEqual([
    'PCS', 'KGS', 'KGS', 'LTR', 'BOX', 'DOZ', 'NOS', 'CTN',
  ]); // prettier-ignore
  expect([portalUqc('Jar'), portalUqc('')]).toEqual(['OTH', 'OTH']);
});

describe('GSTR-1', () => {
  test('a registered buyer: the bill once, with a line per rate', () => {
    const { file } = make([
      bill('SAL-1', BUYER, [line(1000, 5), line(200, 18), line(100, 5)], { value: 1391 }),
    ]);
    expect(file).toMatchObject({ gstin: ME, fp: '052026' });
    expect(file.b2b).toEqual([
      {
        ctin: BUYER,
        inv: [
          {
            inum: 'SAL-1',
            idt: '03-05-2026',
            val: 1391,
            pos: '09',
            rchrg: 'N',
            inv_typ: 'R',
            itms: [
              { num: 1, itm_det: { txval: 1100, rt: 5, camt: 27.5, samt: 27.5, csamt: 0 } },
              { num: 2, itm_det: { txval: 200, rt: 18, camt: 18, samt: 18, csamt: 0 } },
            ],
          },
        ],
      },
    ]);
  });
  test('two bills to one buyer stand together; another state has IGST alone', () => {
    const { file } = make([
      bill('SAL-1', OUT, [line(1000, 5, true)], { interState: true }),
      bill('SAL-2', BUYER, [line(10, 5)]),
      bill('SAL-3', OUT, [line(500, 5, true)], { interState: true }),
    ]);
    expect(file.b2b!.map((b) => [b.ctin, b.inv.length])).toEqual([
      [OUT, 2],
      [BUYER, 1],
    ]);
    expect(file.b2b![0]!.inv[0]!.pos).toBe('27');
    expect(file.b2b![0]!.inv[0]!.itms[0]!.itm_det).toEqual({
      txval: 1000,
      rt: 5,
      iamt: 50,
      csamt: 0,
    });
  });
  test('unregistered: small bills in one row per state and rate, large ones by themselves', () => {
    const big = { interState: true, stateCode: '27', value: 210000 };
    const { file } = make([
      bill('SAL-1', '', [line(100, 5)], { stateCode: '' }),
      bill('SAL-2', '', [line(300, 5)], { stateCode: '09' }),
      bill('SAL-3', '', [line(200, 5, true)], { interState: true, stateCode: '27' }),
      bill('SAL-4', '', [line(200000, 5, true)], big),
    ]);
    expect(file.b2b).toBeUndefined();
    expect(file.b2cs).toEqual([
      { sply_ty: 'INTRA', rt: 5, typ: 'OE', pos: '09', txval: 400, camt: 10, samt: 10, csamt: 0 },
      { sply_ty: 'INTER', rt: 5, typ: 'OE', pos: '27', txval: 200, iamt: 10, csamt: 0 },
    ]);
    expect(file.b2cl).toEqual([
      {
        pos: '27',
        inv: [
          {
            inum: 'SAL-4',
            idt: '03-05-2026',
            val: 210000,
            itms: [{ num: 1, itm_det: { txval: 200000, rt: 5, iamt: 10000, csamt: 0 } }],
          },
        ],
      },
    ]);
  });
  test('credit notes: registered by buyer, and against a large unregistered bill', () => {
    const { file } = make(
      [],
      [
        note('SRT-1', BUYER, [line(100, 5)], { value: 105 }),
        note('SRT-2', '', [line(1000, 5, true)], {
          interState: true,
          stateCode: '27',
          againstValue: 210000,
          value: 1050,
        }),
      ],
    );
    expect(file.cdnr).toEqual([
      {
        ctin: BUYER,
        nt: [
          {
            ntty: 'C',
            nt_num: 'SRT-1',
            nt_dt: '03-05-2026',
            val: 105,
            pos: '09',
            rchrg: 'N',
            inv_typ: 'R',
            itms: [{ num: 1, itm_det: { txval: 100, rt: 5, camt: 2.5, samt: 2.5, csamt: 0 } }],
          },
        ],
      },
    ]);
    expect(file.cdnur).toEqual([
      {
        typ: 'B2CL',
        ntty: 'C',
        nt_num: 'SRT-2',
        nt_dt: '03-05-2026',
        val: 1050,
        pos: '27',
        itms: [{ num: 1, itm_det: { txval: 1000, rt: 5, iamt: 50, csamt: 0 } }],
      },
    ]);
  });
  test('0% goods by who buys and where, as exempt, nil rated or non-GST, less returns', () => {
    const free = (t: number, regType: string) => line(t, 0, false, { regType });
    const { file } = make(
      [
        bill('SAL-1', BUYER, [free(100, 'Exempt'), free(50, 'Nil Rated')]),
        bill('SAL-2', '', [free(30, 'Non GST')], { stateCode: '09' }),
        bill('SAL-3', OUT, [free(70, 'Exempt')], { interState: true }),
      ],
      [note('SRT-1', BUYER, [free(10, 'Exempt')])],
    );
    expect(file.nil).toEqual({
      inv: [
        { sply_ty: 'INTRB2B', expt_amt: 70, nil_amt: 0, ngsup_amt: 0 },
        { sply_ty: 'INTRAB2B', expt_amt: 90, nil_amt: 50, ngsup_amt: 0 },
        { sply_ty: 'INTRAB2C', expt_amt: 0, nil_amt: 0, ngsup_amt: 30 },
      ],
    });
  });
  test('HSN: registered and unregistered buyers apart, less returns; a service has no quantity', () => {
    const { file } = make(
      [
        bill('SAL-1', BUYER, [line(1000, 5), line(1000, 5)]),
        bill('SAL-2', '', [line(300, 5), line(90, 18, false, { hsn: '9965', unit: '' })]),
      ],
      [note('SRT-1', BUYER, [line(500, 5, false, { qty: 1 })])],
    );
    expect(file.hsn.hsn_b2b).toEqual([
      {
        num: 1, hsn_sc: '0405', desc: 'Ghee 1 L', uqc: 'PCS', qty: 3, rt: 5,
        txval: 1500, iamt: 0, camt: 37.5, samt: 37.5, csamt: 0,
      },
    ]); // prettier-ignore
    expect(file.hsn.hsn_b2c).toMatchObject([
      { num: 1, hsn_sc: '0405', qty: 2, txval: 300 },
      { num: 2, hsn_sc: '9965', uqc: 'NA', qty: 0, txval: 90 },
    ]);
  });
  test('documents issued: each series from first to last, with what was cancelled', () => {
    const { file } = make([], [], {
      billNos: [
        { no: 'SAL-10', cancelled: false },
        { no: 'SAL-9', cancelled: true },
        { no: 'SAL-11', cancelled: false },
        { no: 'B/3', cancelled: false },
      ],
      noteNos: [{ no: 'SRT-1', cancelled: false }],
    });
    expect(file.doc_issue).toEqual({
      doc_det: [
        {
          doc_num: 1,
          docs: [
            { num: 1, from: 'SAL-9', to: 'SAL-11', totnum: 3, cancel: 1, net_issue: 2 },
            { num: 2, from: 'B/3', to: 'B/3', totnum: 1, cancel: 0, net_issue: 1 },
          ],
        },
        {
          doc_num: 5,
          docs: [{ num: 1, from: 'SRT-1', to: 'SRT-1', totnum: 1, cancel: 0, net_issue: 1 }],
        },
      ],
    });
  });
  test('says what the portal would refuse', () => {
    const { problems } = make([
      bill('SALE/2026-27/00001', BUYER, [line(100, 5, false, { hsn: '' })]),
      bill('SAL-2', BUYER, [line(100, 5)]),
    ]);
    expect(problems).toEqual([
      '1 item has no HSN code: Ghee 1 L. Fill it in Stock Item.',
      'The portal takes bill numbers of up to 16 letters, digits, - and /: SALE/2026-27/00001.',
    ]);
    expect(make([bill('SAL-2', BUYER, [line(100, 5)])]).problems).toEqual([]);
  });
});

test('GSTR-3B: sales, 3.2 for unregistered buyers in other states, and the credit', () => {
  const file = gstr3bFile({
    gstin: ME,
    companyState: '09',
    from: '2026-05-01',
    to: '2026-05-31',
    bills: [
      bill('SAL-1', BUYER, [line(1000, 5), line(40, 0)]),
      bill('SAL-2', '', [line(200, 5, true)], { interState: true, stateCode: '27' }),
      bill('SAL-3', OUT, [line(500, 5, true)], { interState: true }),
      bill('SAL-4', '', [line(60, 0, false, { regType: 'Non GST' })]),
    ],
    notes: [note('SRT-1', '', [line(50, 5, true)], { interState: true, stateCode: '27' })],
    itc: { igst: 5, cgst: 7, sgst: 7 },
  });
  expect(file).toMatchObject({ gstin: ME, ret_period: '052026' });
  expect(file.sup_details).toEqual({
    osup_det: { txval: 1650, iamt: 32.5, camt: 25, samt: 25, csamt: 0 },
    osup_zero: { txval: 0, iamt: 0, csamt: 0 },
    osup_nil_exmp: { txval: 40 },
    isup_rev: { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 },
    osup_nongst: { txval: 60 },
  });
  expect(file.inter_sup).toEqual({
    unreg_details: [{ pos: '27', txval: 150, iamt: 7.5 }],
    comp_details: [],
    uin_details: [],
  });
  expect(file.itc_elg.itc_avl.at(-1)).toEqual({ ty: 'OTH', iamt: 5, camt: 7, samt: 7, csamt: 0 });
  expect(file.itc_elg.itc_net).toEqual({ iamt: 5, camt: 7, samt: 7, csamt: 0 });
  expect(file.inward_sup.isup_details).toHaveLength(2);
});

describe('GSTR-9', () => {
  const G = (typed: Record<string, number>) =>
    gstr9File({
      gstin: ME,
      to: '2027-03-31',
      values: gstr9(
        {
          '4A': { taxable: 300, cgst: 7.5, sgst: 7.5, igst: 0 },
          '4B': { taxable: 1000, cgst: 25, sgst: 25, igst: 0 },
          '4I': { taxable: 100, cgst: 2.5, sgst: 2.5, igst: 0 },
          '5D': { taxable: 40 },
          '6A': { cgst: 9, sgst: 9, igst: 0 },
          '6B1': { cgst: 9, sgst: 9, igst: 0 },
        },
        typed,
      ),
      hsnOut: [
        {
          hsn: '0405', description: 'Ghee', uqc: 'Pcs', qty: 3, rate: 5, total: 1260,
          taxable: 1200, igst: 0, cgst: 30, sgst: 30,
        },
      ],
      hsnIn: [],
    }); // prettier-ignore
  test('the year, the sales and the credit under their own names', () => {
    const { file } = G({ '8A.cgst': 12, '9C.cash': 21 });
    expect(file).toMatchObject({ gstin: ME, fp: '032027', isnil: 'N' });
    expect(file.table4.b2c).toEqual({ txval: 300, iamt: 0, camt: 7.5, samt: 7.5, csamt: 0 });
    expect(file.table4.sup_adv).toEqual({ txval: 1200, iamt: 0, camt: 30, samt: 30, csamt: 0 });
    expect(file.table5.exmt).toEqual({ txval: 40 });
    expect(file.table5.total_tover.txval).toBe(1240);
    expect(file.table6.supp_non_rchrg[0]).toEqual({
      itc_typ: 'ip', iamt: 0, camt: 9, samt: 9, csamt: 0,
    }); // prettier-ignore
    expect(file.table8.itc_2a.camt).toBe(12);
    expect(file.table9.camt).toEqual({
      txpyble: 30,
      txpaid_cash: 21,
      tax_paid_itc_iamt: 0,
      tax_paid_itc_camt: 0,
    });
    expect(file.table17.items[0]).toMatchObject({ hsn_sc: '0405', uqc: 'PCS', qty: 3, rt: 5 });
    expect(file.table18.items).toEqual([]);
  });
  test('the rows whose names the portal has not published are named, not guessed', () => {
    expect(G({}).problems).toEqual([]);
    const { file, problems } = G({ '6A1.cgst': 5, '7A2.sgst': 2, '7H.cgst': 1 });
    expect(problems).toEqual([
      'Type these on the portal yourself, as this file has no place for them: 6A1, 7A2.',
    ]);
    expect(file.table7.other).toEqual([
      { desc: 'Other reversals', iamt: 0, camt: 1, samt: 0, csamt: 0 },
    ]);
    // The total still counts them, as on the screen.
    expect(file.table7.tot_itc_revd).toEqual({ iamt: 0, camt: 1, samt: 2, csamt: 0 });
  });
  test('a year without a sale is a nil return', () => {
    const { file } = gstr9File({
      gstin: ME,
      to: '2027-03-31',
      values: gstr9({}, {}),
      hsnOut: [],
      hsnIn: [],
    });
    expect(file.isnil).toBe('Y');
  });
});
