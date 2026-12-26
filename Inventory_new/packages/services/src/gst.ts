// GST Reports (docs/design/GST-REPORTS.md): the period's Active sale and purchase bills turned
// into GSTR-1, GSTR-3B, the HSN summary, the input tax credit register and the audit checks.

import {
  cleanGstr9,
  CREDITORS_GROUP,
  DEBTORS_GROUP,
  PURCHASE_LEDGERS,
  SALE_LEDGERS,
  gstFileMessages as gf,
  gstMessages as gm,
  gstr1,
  gstr1File,
  gstr3b,
  gstr3bFile,
  gstr9Auto,
  hsnSummary,
  isInterState,
  negateLines,
  partyStateCode,
  placeOfSupply,
  portalPeriod,
  round2,
  sumTax,
  validators,
  type AuditFinding,
  type G9Bill,
  type G9Typed,
  type GstBill,
  type GstLine,
  type GstNote,
} from '@qi/core';
import { and, asc, eq, gte, inArray, lte, schema, sql, type Db } from '@qi/db';
import { UserError } from './errors.ts';
import { groupFamilyCodes } from './groups.ts';

const {
  auditLog,
  books,
  companies,
  gstr9Entries,
  ledgers,
  purchaseLines,
  purchases,
  returnLines,
  returns,
  saleLines,
  sales,
  stockItems,
  voucherLines,
  vouchers,
} = schema;

export type GstContext = { bookId: string; companyStateCode: string };
export type Period = { from: string; to: string };

const line = (r: {
  hsnNo: string | null;
  itemName: string | null;
  unit: string | null;
  qty: string;
  sgstP: string;
  cgstP: string;
  igstP: string;
  amount: string;
  igstA: string;
  cgstA: string;
  sgstA: string;
}): GstLine => ({
  hsn: (r.hsnNo ?? '').trim(),
  itemName: r.itemName ?? '',
  unit: r.unit ?? '',
  qty: Number(r.qty),
  rate: round2(Number(r.sgstP) + Number(r.cgstP) + Number(r.igstP)),
  taxable: Number(r.amount),
  igst: Number(r.igstA),
  cgst: Number(r.cgstA),
  sgst: Number(r.sgstA),
});

/** The period's Active sale bills with their lines. */
async function saleBills(
  db: Db,
  bookId: string,
  p: Period,
): Promise<(GstBill & { itemCodes: string[] })[]> {
  const heads = await db
    .select()
    .from(sales)
    .where(
      and(
        eq(sales.bookId, bookId),
        eq(sales.status, 'Active'),
        gte(sales.billDate, p.from),
        lte(sales.billDate, p.to),
      ),
    )
    .orderBy(asc(sales.billDate), asc(sales.billNo));
  if (!heads.length) return [];
  const rows = await db
    .select()
    .from(saleLines)
    .where(
      inArray(
        saleLines.saleId,
        heads.map((h) => h.id),
      ),
    )
    .orderBy(asc(saleLines.lineNo));
  return heads.map((h) => {
    const mine = rows.filter((r) => r.saleId === h.id);
    const gstin = (h.gstNo ?? '').trim().toUpperCase();
    return {
      billNo: h.billNo,
      date: h.billDate,
      partyName: h.custName ?? '',
      gstin,
      stateCode: partyStateCode(h.stateCode, gstin, h.state),
      interState: h.isInterState,
      value: Number(h.netAmount),
      lines: mine.map(line),
      itemCodes: mine.map((r) => r.itemCode),
    };
  });
}

/** The period's Active purchase bills with their lines and the supplier's GSTIN. */
async function purchaseBills(db: Db, bookId: string, p: Period) {
  const heads = await db
    .select({
      p: purchases,
      name: ledgers.accName,
      gstin: ledgers.gstin,
      state: ledgers.stateCode,
      stateName: ledgers.state,
    })
    .from(purchases)
    .leftJoin(
      ledgers,
      and(eq(ledgers.bookId, purchases.bookId), eq(ledgers.accCode, purchases.suppCode)),
    )
    .where(
      and(
        eq(purchases.bookId, bookId),
        eq(purchases.status, 'Active'),
        gte(purchases.billDate, p.from),
        lte(purchases.billDate, p.to),
      ),
    )
    .orderBy(asc(purchases.billDate), asc(purchases.billNo));
  if (!heads.length) return [];
  const rows = await db
    .select()
    .from(purchaseLines)
    .where(
      inArray(
        purchaseLines.purchaseId,
        heads.map((h) => h.p.id),
      ),
    )
    .orderBy(asc(purchaseLines.lineNo));
  return heads.map(({ p: h, name, gstin, state, stateName }) => {
    const mine = rows.filter((r) => r.purchaseId === h.id);
    const g = (gstin ?? '').trim().toUpperCase();
    return {
      billNo: h.billNo,
      suppInvNo: h.suppInvNo ?? '',
      date: h.billDate,
      partyName: name ?? h.suppCode,
      gstin: g,
      gstinOk: !!g && validators.gstin(g) === null,
      stateCode: partyStateCode(state, g, h.state || stateName),
      interState: h.isInterState,
      value: Number(h.netAmount),
      lines: mine.map(line),
      itemCodes: mine.map((r) => r.itemCode),
    };
  });
}

/** The period's Active returns of a kind as notes: a Sales Return is a credit note issued, a
 *  Purchase Return a debit note (it cuts the input tax taken on the bill). The party's GSTIN and
 *  state come from the bill the goods were returned against. */
async function returnNotes(
  db: Db,
  bookId: string,
  kind: 'PRT' | 'SRT',
  p: Period,
): Promise<(GstNote & { gstinOk: boolean; itemCodes: string[] })[]> {
  const heads = await db
    .select()
    .from(returns)
    .where(
      and(
        eq(returns.bookId, bookId),
        eq(returns.kind, kind),
        eq(returns.status, 'Active'),
        gte(returns.returnDate, p.from),
        lte(returns.returnDate, p.to),
      ),
    )
    .orderBy(asc(returns.returnDate), asc(returns.returnNo));
  if (!heads.length) return [];
  const rows = await db
    .select()
    .from(returnLines)
    .where(
      inArray(
        returnLines.returnId,
        heads.map((h) => h.id),
      ),
    )
    .orderBy(asc(returnLines.lineNo));
  // The party's GSTIN: the sale bill's GST No., or the supplier's ledger.
  const saleGst = new Map<
    string,
    { gstin: string; stateCode: string | null; state: string | null; value: number }
  >();
  if (kind === 'SRT') {
    const nos = [...new Set(heads.map((h) => h.againstBillNo))];
    const ss = await db
      .select({
        billNo: sales.billNo,
        gstNo: sales.gstNo,
        stateCode: sales.stateCode,
        state: sales.state,
        value: sales.netAmount,
      })
      .from(sales)
      .where(and(eq(sales.bookId, bookId), inArray(sales.billNo, nos)));
    for (const s of ss)
      saleGst.set(s.billNo, {
        gstin: s.gstNo ?? '',
        stateCode: s.stateCode,
        state: s.state,
        value: Number(s.value),
      });
  }
  const supp = new Map<string, { gstin: string; stateCode: string | null; state: string | null }>();
  if (kind === 'PRT') {
    const codes = [...new Set(heads.map((h) => h.partyCode ?? ''))].filter(Boolean);
    const ls = codes.length
      ? await db
          .select({
            code: ledgers.accCode,
            gstin: ledgers.gstin,
            stateCode: ledgers.stateCode,
            state: ledgers.state,
          })
          .from(ledgers)
          .where(and(eq(ledgers.bookId, bookId), inArray(ledgers.accCode, codes)))
      : [];
    for (const l of ls)
      supp.set(l.code, { gstin: l.gstin ?? '', stateCode: l.stateCode, state: l.state });
  }
  return heads.map((h) => {
    const who = kind === 'SRT' ? saleGst.get(h.againstBillNo) : supp.get(h.partyCode ?? '');
    const gstin = (who?.gstin ?? '').trim().toUpperCase();
    return {
      billNo: h.returnNo,
      date: h.returnDate,
      partyName: h.partyName ?? '',
      gstin,
      gstinOk: !!gstin && validators.gstin(gstin) === null,
      stateCode: partyStateCode(who?.stateCode, gstin, h.state || who?.state),
      interState: h.isInterState,
      value: Number(h.netAmount),
      againstBillNo: h.againstBillNo,
      againstDate: h.againstBillDate ?? '',
      againstValue: kind === 'SRT' ? saleGst.get(h.againstBillNo)?.value : undefined,
      lines: rows.filter((r) => r.returnId === h.id).map(line),
      itemCodes: rows.filter((r) => r.returnId === h.id).map((r) => r.itemCode),
    };
  }); // prettier-ignore
}

export async function gstr1Report(db: Db, ctx: GstContext, p: Period) {
  return gstr1(
    await saleBills(db, ctx.bookId, p),
    ctx.companyStateCode,
    await returnNotes(db, ctx.bookId, 'SRT', p),
  );
}

/** HSN Summary, net of returns: Sales Returns off the outward side, Purchase Returns off the
 *  inward side. */
export async function hsnReport(db: Db, ctx: GstContext, p: Period & { side: 'out' | 'in' }) {
  const bills =
    p.side === 'out' ? await saleBills(db, ctx.bookId, p) : await purchaseBills(db, ctx.bookId, p);
  const notes = await returnNotes(db, ctx.bookId, p.side === 'out' ? 'SRT' : 'PRT', p);
  return hsnSummary([...bills, ...notes.map((n) => ({ ...n, lines: negateLines(n.lines) }))]);
}

export type ItcRow = {
  billNo: string;
  suppInvNo: string;
  date: string;
  supplier: string;
  gstin: string;
  pos: string;
  eligible: boolean;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  itc: number;
};

/** Input tax credit register: one row per purchase bill; credit is eligible only when the
 *  supplier has a valid GSTIN. A Purchase Return is a row of its own with its figures negative
 *  (the credit it gives back), its "Supplier Bill" naming the bill it was against. */
export async function itcReport(db: Db, ctx: GstContext, p: Period): Promise<ItcRow[]> {
  const bills = (await purchaseBills(db, ctx.bookId, p)).map((b) => {
    const t = sumTax(b.lines);
    return {
      billNo: b.billNo,
      suppInvNo: b.suppInvNo,
      date: b.date,
      supplier: b.partyName,
      gstin: b.gstin,
      pos: placeOfSupply(b.stateCode || ctx.companyStateCode),
      eligible: b.gstinOk,
      ...t,
      itc: round2(t.igst + t.cgst + t.sgst),
    };
  });
  const notes = (await returnNotes(db, ctx.bookId, 'PRT', p)).map((n) => {
    const t = sumTax(negateLines(n.lines));
    return {
      billNo: n.billNo,
      suppInvNo: `Return agst ${n.againstBillNo}`,
      date: n.date,
      supplier: n.partyName,
      gstin: n.gstin,
      pos: placeOfSupply(n.stateCode || ctx.companyStateCode),
      eligible: n.gstinOk,
      ...t,
      itc: round2(t.igst + t.cgst + t.sgst),
    };
  });
  return [...bills, ...notes].sort((a, b) => a.date.localeCompare(b.date));
}

export async function gstr3bReport(db: Db, ctx: GstContext, p: Period) {
  // Outward supplies net of Sales Returns (credit notes); ITC net of Purchase Returns.
  const out = await saleBills(db, ctx.bookId, p);
  const credit = await returnNotes(db, ctx.bookId, 'SRT', p);
  const outLines = [...out.flatMap((b) => b.lines), ...credit.flatMap((n) => negateLines(n.lines))];
  const outward = sumTax(outLines.filter((l) => l.rate > 0));
  const nilExempt = round2(outLines.filter((l) => l.rate <= 0).reduce((a, l) => a + l.taxable, 0));
  const itc = sumTax((await itcReport(db, ctx, p)).filter((r) => r.eligible));
  return gstr3b(outward, nilExempt, { igst: itc.igst, cgst: itc.cgst, sgst: itc.sgst });
}

/** Puts each line's Tax Type (Exempt, Nil Rated, Non GST) on it, from its item. */
async function withTaxTypes(db: Db, bookId: string) {
  const types = new Map(
    (
      await db
        .select({ code: stockItems.partCode, type: stockItems.regType })
        .from(stockItems)
        .where(eq(stockItems.bookId, bookId))
    ).map((i) => [i.code, i.type]),
  );
  return <T extends GstBill & { itemCodes: string[] }>(bills: T[]) =>
    bills.map((b) => ({
      ...b,
      lines: b.lines.map((l, i) => ({ ...l, regType: types.get(b.itemCodes[i]!) })),
    }));
}

// ── The GST portal's own files (2026-12-26) ─────────────────────────────────────

/** Who files, and the month they file for. The portal takes nothing without either. */
async function filing(db: Db, ctx: GstContext, p: Period) {
  const [who] = await db
    .select({ gstin: companies.gstin })
    .from(books)
    .innerJoin(companies, eq(companies.id, books.companyId))
    .where(eq(books.id, ctx.bookId));
  const gstin = (who?.gstin ?? '').trim().toUpperCase();
  if (!gstin) throw new UserError(gf.noGstin);
  if (!portalPeriod(p.from, p.to)) throw new UserError(gf.period);
  const typed = await withTaxTypes(db, ctx.bookId);
  return {
    gstin,
    companyState: ctx.companyStateCode || gstin.slice(0, 2),
    from: p.from,
    to: p.to,
    bills: typed(await saleBills(db, ctx.bookId, p)),
    notes: typed(await returnNotes(db, ctx.bookId, 'SRT', p)),
  };
}

export async function gstr1Portal(db: Db, ctx: GstContext, p: Period) {
  const f = await filing(db, ctx, p);
  // Every number given out in the period: the return counts the cancelled ones too.
  const billNos = await db
    .select({ no: sales.billNo, status: sales.status })
    .from(sales)
    .where(
      and(eq(sales.bookId, ctx.bookId), gte(sales.billDate, p.from), lte(sales.billDate, p.to)),
    );
  const noteNos = await db
    .select({ no: returns.returnNo, status: returns.status })
    .from(returns)
    .where(
      and(
        eq(returns.bookId, ctx.bookId),
        eq(returns.kind, 'SRT'),
        gte(returns.returnDate, p.from),
        lte(returns.returnDate, p.to),
      ),
    );
  const nos = (rows: { no: string; status: string }[]) =>
    rows.map((r) => ({ no: r.no, cancelled: r.status !== 'Active' }));
  return gstr1File({ ...f, billNos: nos(billNos), noteNos: nos(noteNos) });
}

export async function gstr3bPortal(db: Db, ctx: GstContext, p: Period) {
  const f = await filing(db, ctx, p);
  const itc = sumTax((await itcReport(db, ctx, p)).filter((r) => r.eligible));
  return { file: gstr3bFile({ ...f, itc }), problems: [] as string[] };
}

// ── GSTR-9, the annual return (2026-12-25) ──────────────────────────────────────

export type YearContext = GstContext & { fyFrom: string | null; fyTo: string | null };

/** The year's GSTR-9: who files it, the rows its bills fill, what was typed, and the HSN
 *  summaries. The screen works the totals out as figures are typed (core gstr9). */
export async function gstr9Report(db: Db, ctx: YearContext) {
  const [who] = await db
    .select({
      gstin: companies.gstin,
      name: companies.compName,
    })
    .from(books)
    .innerJoin(companies, eq(companies.id, books.companyId))
    .where(eq(books.id, ctx.bookId));
  const [entry] = await db.select().from(gstr9Entries).where(eq(gstr9Entries.bookId, ctx.bookId));
  // A book always has its year; the widest dates stand in only if one is missing.
  const p = { from: ctx.fyFrom ?? '1900-01-01', to: ctx.fyTo ?? '2999-12-31' };
  const sold = await saleBills(db, ctx.bookId, p);
  const back = await returnNotes(db, ctx.bookId, 'SRT', p);
  const itc = sumTax((await itcReport(db, ctx, p)).filter((r) => r.eligible));
  const typed: <T extends GstBill & { itemCodes: string[] }>(bills: T[]) => G9Bill[] =
    await withTaxTypes(db, ctx.bookId);
  return {
    gstin: (who?.gstin ?? '').trim().toUpperCase(),
    name: who?.name ?? '',
    from: p.from,
    to: p.to,
    auto: gstr9Auto(typed(sold), typed(back), itc),
    typed: cleanGstr9(entry?.values),
    savedBy: entry?.modifiedBy ?? '',
    savedAt: entry?.modifiedAt.toISOString() ?? '',
    hsnOut: hsnSummary([...sold, ...back.map((n) => ({ ...n, lines: negateLines(n.lines) }))]),
    hsnIn: await hsnReport(db, ctx, { ...p, side: 'in' }),
  };
}

/** Keeps the year's typed figures; a box cleared on the screen is simply no longer sent. */
export async function saveGstr9(
  db: Db,
  ctx: { bookId: string; userName: string },
  raw: unknown,
): Promise<{ typed: G9Typed }> {
  const values = cleanGstr9(raw);
  const by = { values, modifiedBy: ctx.userName, modifiedAt: new Date() };
  await db.transaction(async (raw2) => {
    const tx = raw2 as unknown as Db;
    await tx
      .insert(gstr9Entries)
      .values({ bookId: ctx.bookId, ...by })
      .onConflictDoUpdate({ target: gstr9Entries.bookId, set: by });
    await tx.insert(auditLog).values({
      bookId: ctx.bookId,
      userName: ctx.userName,
      action: 'UPDATE',
      tableName: 'GSTR-9',
      recordKey: 'Annual return',
      details: `${Object.keys(values).length} typed figure(s)`,
    });
  });
  return { typed: values };
}

/** How much a tax ledger moved in the period (Cr − Dr for output, Dr − Cr for input). */
async function ledgerMoves(db: Db, bookId: string, p: Period, codes: string[]) {
  const rows = await db
    .select({
      code: voucherLines.accCode,
      dr: sql<string>`coalesce(sum(${voucherLines.drAmount}), 0)`,
      cr: sql<string>`coalesce(sum(${voucherLines.crAmount}), 0)`,
    })
    .from(voucherLines)
    .innerJoin(vouchers, eq(vouchers.id, voucherLines.voucherId))
    .where(
      and(
        eq(vouchers.bookId, bookId),
        eq(vouchers.status, 'Active'),
        gte(vouchers.vchrDate, p.from),
        lte(vouchers.vchrDate, p.to),
        inArray(voucherLines.accCode, codes),
      ),
    )
    .groupBy(voucherLines.accCode);
  return new Map(rows.map((r) => [r.code, { dr: Number(r.dr), cr: Number(r.cr) }]));
}

/** GST Audit: what would make the returns wrong, errors first. */
export async function gstAudit(db: Db, ctx: GstContext, p: Period): Promise<AuditFinding[]> {
  const out: AuditFinding[] = [];
  const [company] = await db
    .select({ gstin: companies.gstin, name: companies.compName })
    .from(books)
    .innerJoin(companies, eq(companies.id, books.companyId))
    .where(eq(books.id, ctx.bookId));
  const companyGstin = (company?.gstin ?? '').trim();
  if (!companyGstin)
    out.push({
      level: 'error',
      area: 'Company',
      text: gm.noCompanyGstin,
      ref: company?.name ?? '',
    });
  if (!ctx.companyStateCode)
    out.push({
      level: 'warning',
      area: 'Company',
      text: gm.noCompanyState,
      ref: company?.name ?? '',
    });

  // Party GSTINs (customers and suppliers, and every sub group under them).
  const groups = (await groupFamilyCodes(db, ctx.bookId, [DEBTORS_GROUP, CREDITORS_GROUP])).map(
    (code) => ({ code }),
  );
  if (groups.length) {
    const parties = await db
      .select({ name: ledgers.accName, code: ledgers.accCode, gstin: ledgers.gstin })
      .from(ledgers)
      .where(
        and(
          eq(ledgers.bookId, ctx.bookId),
          inArray(
            ledgers.grpCode,
            groups.map((g) => g.code),
          ),
        ),
      )
      .orderBy(asc(ledgers.accName));
    for (const party of parties) {
      const problem = validators.gstin(party.gstin);
      if ((party.gstin ?? '').trim() && problem)
        out.push({
          level: 'error',
          area: 'Party GSTIN',
          text: gm.badGstin(party.name, problem),
          ref: party.code,
        });
    }
  }

  const sold = await saleBills(db, ctx.bookId, p);
  const bought = await purchaseBills(db, ctx.bookId, p);

  // Bills' own GST numbers, and the CGST + SGST / IGST split against the states.
  for (const b of sold) {
    const problem = b.gstin ? validators.gstin(b.gstin) : null;
    if (problem)
      out.push({
        level: 'error',
        area: 'Sale bill',
        text: gm.badGstin(`${b.billNo} (${b.partyName})`, problem),
        ref: b.billNo,
      });
  }
  if (ctx.companyStateCode)
    for (const b of [...sold, ...bought]) {
      if (!b.stateCode) continue;
      const expected = isInterState(ctx.companyStateCode, b.stateCode);
      if (expected !== b.interState)
        out.push({
          level: 'error',
          area: 'Tax split',
          text: gm.wrongSplit(b.billNo, expected ? 'IGST' : 'CGST + SGST'),
          ref: b.billNo,
        });
    }

  // Input tax from suppliers without a valid GSTIN.
  for (const b of bought) {
    const tax = sumTax(b.lines);
    if (!b.gstinOk && tax.igst + tax.cgst + tax.sgst > 0)
      out.push({
        level: 'warning',
        area: 'Input tax credit',
        text: gm.unregisteredItc(b.billNo, b.partyName),
        ref: b.billNo,
      });
  }

  // Items on the period's bills: HSN code, and 0% on a Taxable item.
  const codes = [...new Set([...sold, ...bought].flatMap((b) => b.itemCodes))];
  if (codes.length) {
    const items = await db
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.bookId, ctx.bookId), inArray(stockItems.partCode, codes)))
      .orderBy(asc(stockItems.partName));
    for (const i of items) {
      if (!(i.hsnNo ?? '').trim())
        out.push({
          level: 'warning',
          area: 'HSN code',
          text: gm.noHsn(i.partName),
          ref: i.partCode,
        });
      const rate = Number(String(i.gstRate ?? '').replace('%', '')) || 0;
      if (i.regType === 'Taxable' && rate <= 0)
        out.push({
          level: 'warning',
          area: 'GST rate',
          text: gm.noRate(i.partName),
          ref: i.partCode,
        });
    }
  }

  // Tax ledgers against the bills (a manual journal to a tax ledger shows here).
  const S = SALE_LEDGERS;
  const P = PURCHASE_LEDGERS;
  const moves = await ledgerMoves(db, ctx.bookId, p, [
    S.outputCgst,
    S.outputSgst,
    S.outputIgst,
    P.inputCgst,
    P.inputSgst,
    P.inputIgst,
  ]);
  const names = new Map(
    (
      await db
        .select({ c: ledgers.accCode, n: ledgers.accName })
        .from(ledgers)
        .where(eq(ledgers.bookId, ctx.bookId))
    ).map((l) => [l.c, l.n]),
  );
  // Net of returns, which post to the same tax ledgers.
  const srt = await returnNotes(db, ctx.bookId, 'SRT', p);
  const prt = await returnNotes(db, ctx.bookId, 'PRT', p);
  const soldTax = sumTax([
    ...sold.flatMap((b) => b.lines),
    ...srt.flatMap((n) => negateLines(n.lines)),
  ]);
  const boughtTax = sumTax([
    ...bought.flatMap((b) => b.lines),
    ...prt.flatMap((n) => negateLines(n.lines)),
  ]);
  const checks: [string, number, 'out' | 'in'][] = [
    [S.outputCgst, soldTax.cgst, 'out'],
    [S.outputSgst, soldTax.sgst, 'out'],
    [S.outputIgst, soldTax.igst, 'out'],
    [P.inputCgst, boughtTax.cgst, 'in'],
    [P.inputSgst, boughtTax.sgst, 'in'],
    [P.inputIgst, boughtTax.igst, 'in'],
  ];
  for (const [code, bills, side] of checks) {
    const m = moves.get(code) ?? { dr: 0, cr: 0 };
    const books = round2(side === 'out' ? m.cr - m.dr : m.dr - m.cr);
    if (Math.abs(books - bills) >= 0.01)
      out.push({
        level: 'warning',
        area: 'Tax ledger',
        text: gm.ledgerMismatch(names.get(code) ?? code, books, bills),
        ref: code,
      });
  }

  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}
