// Tyre Claim (2026-12-02, for tyre dealers), after the dealer's paper register: a customer
// brings a tyre that failed (bought here or anywhere: the old bill's number, date and scan are
// kept), the tyre goes to the company, and the customer may take a tyre from stock at once,
// paying the claim amount and a service charge. That is a Sale bill made with the claim, so
// stock, accounts, GST and the bill's print work as for any sale. The claim stays Pending until
// the company settles it: usually with a tyre, which comes into stock (at the item's purchase
// rate, with no ledger entry) and marks the claim Received.

import { ACTIVE, CANCELLED, cleanSerial, gstRateNumber, partyStateCode, round2 } from '@qi/core';
import { and, asc, desc, eq, inArray, schema, sql, type Db } from '@qi/db';
import { UserError } from './errors.ts';
import { lockBook } from './lock.ts';
import {
  cancelSale,
  nextSaleBillNo,
  saleBill,
  saveSale,
  updateSale,
  type SaleInput,
} from './sales.ts';
import { listSaleTypes } from './sale-types.ts';
import { assertSerialsSound, writeSerials } from './serials.ts';
import type { PostingContext } from './vouchers.ts';

const { auditLog, claims, ledgers, serialTrn, stockItems, stockTrn } = schema;

export const PENDING = 'Pending';
export const RECEIVED = 'Received';

export const claimMessages = {
  noRequired: 'Claim No. is required.',
  noUsed: (no: string) => `Claim No. ${no} already exists.`,
  nameRequired: 'Customer name is required.',
  outsideYear: (label: string) => `Claim date is outside the open financial year (${label}).`,
  negative: 'Claim amount and service charge cannot be negative.',
  notFound: 'Claim not found.',
  cancelled: 'This claim is cancelled.',
  received: 'This claim is already received.',
  notReceived: 'This claim has not been received.',
  undoFirst: 'Undo the receipt first.',
  itemRequired: 'Choose the tyre given.',
  serviceRequired: 'Choose the service item for the service charge.',
  creditNeedsLedger: 'A credit bill needs a customer ledger.',
  recvItemRequired: 'Choose the tyre received.',
  recvDateRequired: 'Received date is required.',
  recvBeforeClaim: 'Received date cannot be before the claim date.',
  fileTooBig: 'The bill scan is too large. Use a smaller photo or PDF (up to 1.5 MB).',
  serialRequired: (name: string) => `Enter the serial number of ${name}.`,
};

export type ClaimReplacement = {
  /** The tyre given from stock, and its serial number when it has one. */
  itemCode: string;
  serial?: string;
  location?: string;
  /** The service item the service charge is billed under. */
  serviceItemCode?: string;
  isCash: boolean;
  cashAccount?: string | null;
};

export type ClaimInput = {
  claimNo: string;
  claimDate: string;
  custCode?: string | null;
  custName: string;
  mobile?: string;
  vehicleNo?: string;
  supplier?: string;
  tyreSize?: string;
  serialNo?: string;
  billNo?: string;
  billDate?: string | null;
  /** The old bill's scan as a data: URL; null removes it, left out keeps it. */
  billFile?: string | null;
  billFileName?: string | null;
  adv?: string;
  outDate?: string | null;
  claimAmount: number;
  serviceCharge: number;
  remark?: string;
  /** The tyre given in its place, billed as a Sale; null or left out: none given (yet). */
  replacement?: ClaimReplacement | null;
};

const t = (s?: string | null) => (s ?? '').trim();
const money = (v: number) => round2(v).toFixed(2);
const MAX_FILE = 2_000_000; // characters of the data: URL, about 1.5 MB of file

/** The next claim number: one more than the largest number used (the register's numbering
 *  carries on from the paper one when the first claim is given its number). */
export async function nextClaimNo(db: Db, bookId: string): Promise<string> {
  const rows = await db
    .select({ no: claims.claimNo })
    .from(claims)
    .where(eq(claims.bookId, bookId));
  let max = 0;
  for (const { no } of rows) {
    const v = parseInt(no.replace(/\D/g, ''), 10) || 0;
    if (v > max) max = v;
  }
  return String(max + 1);
}

async function findClaim(db: Db, bookId: string, claimNo: string) {
  const [c] = await db
    .select()
    .from(claims)
    .where(and(eq(claims.bookId, bookId), eq(claims.claimNo, claimNo.trim())));
  return c ?? null;
}

function check(ctx: PostingContext, input: ClaimInput) {
  if (!t(input.claimNo)) throw new UserError(claimMessages.noRequired);
  if (!t(input.custName)) throw new UserError(claimMessages.nameRequired);
  if (ctx.fyFrom && ctx.fyTo && (input.claimDate < ctx.fyFrom || input.claimDate > ctx.fyTo))
    throw new UserError(claimMessages.outsideYear(ctx.financialYearLabel));
  if (input.claimAmount < 0 || input.serviceCharge < 0) throw new UserError(claimMessages.negative);
  if (input.billFile && input.billFile.length > MAX_FILE)
    throw new UserError(claimMessages.fileTooBig);
}

const values = (input: ClaimInput) => ({
  claimDate: input.claimDate,
  custCode: t(input.custCode) || null,
  custName: t(input.custName),
  mobile: t(input.mobile),
  vehicleNo: t(input.vehicleNo).toUpperCase(),
  supplier: t(input.supplier),
  tyreSize: t(input.tyreSize),
  serialNo: cleanSerial(input.serialNo ?? ''),
  billNo: t(input.billNo),
  billDate: input.billDate || null,
  ...(input.billFile === undefined
    ? {}
    : { billFile: input.billFile, billFileName: input.billFile ? t(input.billFileName) : null }),
  adv: t(input.adv),
  outDate: input.outDate || null,
  claimAmount: money(input.claimAmount),
  serviceCharge: money(input.serviceCharge),
  remark: t(input.remark),
});

/** The Sale bill for the tyre given: the claim amount and the service charge are what the
 *  customer pays, GST included, so each line's rate is taken back out of it. */
async function saleFor(
  db: Db,
  ctx: PostingContext & { companyStateCode?: string },
  input: ClaimInput,
  r: ClaimReplacement,
  billNo: string,
): Promise<SaleInput> {
  const codes = [
    r.itemCode,
    ...(input.serviceCharge > 0 && r.serviceItemCode ? [r.serviceItemCode] : []),
  ];
  const items = await db
    .select()
    .from(stockItems)
    .where(and(eq(stockItems.bookId, ctx.bookId), inArray(stockItems.partCode, codes)));
  const tyre = items.find((i) => i.partCode === r.itemCode);
  if (!tyre) throw new UserError(claimMessages.itemRequired);
  if (input.serviceCharge > 0 && !r.serviceItemCode)
    throw new UserError(claimMessages.serviceRequired);
  const service = items.find((i) => i.partCode === r.serviceItemCode);
  if (input.serviceCharge > 0 && !service) throw new UserError(claimMessages.serviceRequired);
  if (!r.isCash && !t(input.custCode)) throw new UserError(claimMessages.creditNeedsLedger);

  // The customer's state decides CGST + SGST or IGST, as on a sale.
  let state = '';
  let stateCode = '';
  let gstNo = '';
  if (t(input.custCode)) {
    const [l] = await db
      .select()
      .from(ledgers)
      .where(and(eq(ledgers.bookId, ctx.bookId), eq(ledgers.accCode, t(input.custCode))));
    if (l) {
      state = l.state ?? '';
      stateCode = partyStateCode(l.stateCode, l.gstin, l.state);
      gstNo = (l.gstin ?? '').trim();
    }
  }
  const home = ctx.companyStateCode ?? '';
  const interState = !!stateCode && !!home && stateCode !== home;
  const line = (item: typeof tyre, amount: number, serials?: string[]) => {
    const gst = gstRateNumber(item.gstRate);
    return {
      itemCode: item.partCode,
      itemName: item.partName,
      hsnNo: item.hsnNo,
      unit: item.unit,
      location: t(r.location) || null,
      qty: 1,
      rate: round2(amount / (1 + gst / 100)),
      disP: 0,
      disA: 0,
      gstRate: gst,
      ...(serials ? { serials } : {}),
    };
  };
  const types = await listSaleTypes(db, ctx.bookId);
  const claimType = types.find((x) => x.name.trim().toLowerCase() === 'claim');
  return {
    billNo,
    billDate: input.claimDate,
    saleType: claimType?.name ?? null,
    isCash: r.isCash,
    custCode: t(input.custCode) || null,
    custName: t(input.custName),
    mobile: t(input.mobile),
    state,
    stateCode: stateCode || null,
    gstNo,
    location: t(r.location),
    billDiscPct: 0,
    billDiscAmt: 0,
    interState,
    cashAccount: r.cashAccount ?? null,
    narration: `Claim ${t(input.claimNo)}${t(input.vehicleNo) ? `, ${t(input.vehicleNo).toUpperCase()}` : ''}`,
    lines: [
      line(tyre, input.claimAmount, r.serial ? [cleanSerial(r.serial)] : undefined),
      ...(service && input.serviceCharge > 0 ? [line(service, input.serviceCharge)] : []),
    ],
  };
}

async function log(db: Db, ctx: PostingContext, action: string, no: string, details: string) {
  await db.insert(auditLog).values({
    bookId: ctx.bookId,
    userName: ctx.userName,
    action,
    tableName: 'Claims',
    recordKey: no,
    details,
  });
}

type Ctx = PostingContext & { companyStateCode?: string };

export async function saveClaim(db: Db, ctx: Ctx, input: ClaimInput) {
  check(ctx, input);
  const claimNo = t(input.claimNo);
  return db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, ctx.bookId);
    if (await findClaim(tx, ctx.bookId, claimNo))
      throw new UserError(claimMessages.noUsed(claimNo));
    let saleBillNo: string | null = null;
    if (input.replacement) {
      const prefix = (await listSaleTypes(tx, ctx.bookId)).find(
        (x) => x.name.trim().toLowerCase() === 'claim',
      )?.prefix;
      const no = await nextSaleBillNo(tx, ctx.bookId, prefix);
      saleBillNo = (await saveSale(tx, ctx, await saleFor(tx, ctx, input, input.replacement, no)))
        .billNo;
    }
    await tx.insert(claims).values({
      bookId: ctx.bookId,
      claimNo,
      ...values(input),
      saleBillNo,
      status: PENDING,
      createdBy: ctx.userName,
    });
    await log(tx, ctx, 'CREATE', claimNo, saleBillNo ? `Sale ${saleBillNo}` : 'No tyre given');
    return { claimNo, saleBillNo };
  });
}

export async function updateClaim(db: Db, ctx: Ctx, input: ClaimInput) {
  check(ctx, input);
  return db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, ctx.bookId);
    const old = await findClaim(tx, ctx.bookId, input.claimNo);
    if (!old) throw new UserError(claimMessages.notFound);
    if (old.status === CANCELLED) throw new UserError(claimMessages.cancelled);
    let saleBillNo = old.saleBillNo;
    // The bill follows the claim: changed, made, or cancelled when the tyre is no longer given.
    const live = saleBillNo ? await saleBill(tx, ctx.bookId, saleBillNo) : null;
    const hasLive = !!live && live.status === ACTIVE;
    if (input.replacement) {
      if (hasLive) {
        await updateSale(tx, ctx, await saleFor(tx, ctx, input, input.replacement, saleBillNo!));
      } else {
        const prefix = (await listSaleTypes(tx, ctx.bookId)).find(
          (x) => x.name.trim().toLowerCase() === 'claim',
        )?.prefix;
        const no = await nextSaleBillNo(tx, ctx.bookId, prefix);
        saleBillNo = (await saveSale(tx, ctx, await saleFor(tx, ctx, input, input.replacement, no)))
          .billNo;
      }
    } else if (hasLive) {
      await cancelSale(tx, ctx, saleBillNo!);
      saleBillNo = null;
    }
    await tx
      .update(claims)
      .set({ ...values(input), saleBillNo, modifiedBy: ctx.userName, modifiedAt: new Date() })
      .where(eq(claims.id, old.id));
    await log(tx, ctx, 'UPDATE', old.claimNo, saleBillNo ? `Sale ${saleBillNo}` : 'No tyre given');
    return { claimNo: old.claimNo, saleBillNo };
  });
}

/** Cancels the claim and its Sale bill. A received claim must be undone first. */
export async function cancelClaim(db: Db, ctx: Ctx, claimNo: string) {
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, ctx.bookId);
    const c = await findClaim(tx, ctx.bookId, claimNo);
    if (!c) throw new UserError(claimMessages.notFound);
    if (c.status === CANCELLED) return;
    if (c.status === RECEIVED) throw new UserError(claimMessages.undoFirst);
    if (c.saleBillNo) await cancelSale(tx, ctx, c.saleBillNo);
    await tx
      .update(claims)
      .set({ status: CANCELLED, modifiedBy: ctx.userName, modifiedAt: new Date() })
      .where(eq(claims.id, c.id));
    await log(tx, ctx, 'CANCEL', c.claimNo, 'Cancelled by user');
  });
}

export type ClaimReceipt = {
  receivedDate: string;
  itemCode: string;
  serial?: string;
  location?: string;
};

/** The company settled the claim with a tyre: it comes into stock at the item's purchase rate
 *  (no ledger entry: nothing was paid for it), with its serial number. */
export async function receiveClaim(db: Db, ctx: Ctx, claimNo: string, r: ClaimReceipt) {
  if (!r.receivedDate) throw new UserError(claimMessages.recvDateRequired);
  if (!r.itemCode) throw new UserError(claimMessages.recvItemRequired);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, ctx.bookId);
    const c = await findClaim(tx, ctx.bookId, claimNo);
    if (!c) throw new UserError(claimMessages.notFound);
    if (c.status === CANCELLED) throw new UserError(claimMessages.cancelled);
    if (c.status === RECEIVED) throw new UserError(claimMessages.received);
    if (r.receivedDate < c.claimDate) throw new UserError(claimMessages.recvBeforeClaim);
    const [item] = await tx
      .select()
      .from(stockItems)
      .where(and(eq(stockItems.bookId, ctx.bookId), eq(stockItems.partCode, r.itemCode)));
    if (!item) throw new UserError(claimMessages.recvItemRequired);
    const serial = cleanSerial(r.serial ?? '');
    const [on] = await tx
      .select({ on: schema.companies.serialBilling })
      .from(schema.books)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.books.companyId))
      .where(eq(schema.books.id, ctx.bookId));
    const needsSerial = (on?.on ?? true) && item.serialNo && !item.isService;
    if (needsSerial && !serial) throw new UserError(claimMessages.serialRequired(item.partName));
    const godown = t(r.location) || null;
    await tx.insert(stockTrn).values({
      bookId: ctx.bookId,
      voucherId: null,
      vchrType: 'CLM',
      vchrNo: c.claimNo,
      trnDate: r.receivedDate,
      partCode: item.partCode,
      godownCode: godown,
      inQty: '1',
      outQty: '0',
      rate: money(Number(item.purRate)),
      value: money(Number(item.purRate)),
      remarks: `Claim ${c.claimNo}`,
    });
    if (needsSerial)
      await writeSerials(
        tx,
        {
          bookId: ctx.bookId,
          voucherId: null,
          kind: 'CLM',
          refNo: c.claimNo,
          date: r.receivedDate,
        },
        [
          {
            lineNo: 1,
            partCode: item.partCode,
            itemName: item.partName,
            godown,
            serial,
            dir: 1,
            isNew: true,
          },
        ],
      );
    await tx
      .update(claims)
      .set({
        status: RECEIVED,
        receivedDate: r.receivedDate,
        recvPartCode: item.partCode,
        recvSerial: needsSerial ? serial : null,
        modifiedBy: ctx.userName,
        modifiedAt: new Date(),
      })
      .where(eq(claims.id, c.id));
    await log(tx, ctx, 'RECEIVE', c.claimNo, `${item.partName}${needsSerial ? ` ${serial}` : ''}`);
  });
}

/** Takes the received tyre back out of stock and makes the claim Pending again; refused once
 *  that tyre has been sold. */
export async function undoReceiveClaim(db: Db, ctx: Ctx, claimNo: string) {
  await db.transaction(async (raw) => {
    const tx = raw as unknown as Db;
    await lockBook(tx, ctx.bookId);
    const c = await findClaim(tx, ctx.bookId, claimNo);
    if (!c) throw new UserError(claimMessages.notFound);
    if (c.status !== RECEIVED) throw new UserError(claimMessages.notReceived);
    await tx
      .delete(stockTrn)
      .where(
        and(
          eq(stockTrn.bookId, ctx.bookId),
          eq(stockTrn.vchrType, 'CLM'),
          eq(stockTrn.vchrNo, c.claimNo),
        ),
      );
    const dropped = await tx
      .delete(serialTrn)
      .where(
        and(
          eq(serialTrn.bookId, ctx.bookId),
          eq(serialTrn.kind, 'CLM'),
          eq(serialTrn.refNo, c.claimNo),
        ),
      )
      .returning({ serial: serialTrn.serialNo });
    await assertSerialsSound(
      tx,
      ctx.bookId,
      dropped.map((d) => d.serial),
    );
    await tx
      .update(claims)
      .set({
        status: PENDING,
        receivedDate: null,
        recvPartCode: null,
        recvSerial: null,
        modifiedBy: ctx.userName,
        modifiedAt: new Date(),
      })
      .where(eq(claims.id, c.id));
    await log(tx, ctx, 'UNDO RECEIVE', c.claimNo, '');
  });
}

// ── Reading ─────────────────────────────────────────────────────────────────────

export type ClaimRow = {
  claimNo: string;
  claimDate: string;
  custCode: string;
  custName: string;
  mobile: string;
  vehicleNo: string;
  supplier: string;
  tyreSize: string;
  serialNo: string;
  billNo: string;
  billDate: string;
  hasFile: boolean;
  billFileName: string;
  adv: string;
  outDate: string;
  claimAmount: number;
  serviceCharge: number;
  total: number;
  saleBillNo: string;
  status: string;
  receivedDate: string;
  recvPartCode: string;
  recvItemName: string;
  recvSerial: string;
  remark: string;
};

/** The register: every claim, newest first, without the scans (see claimFile). */
export async function listClaims(db: Db, bookId: string): Promise<ClaimRow[]> {
  const rows = await db
    .select({
      c: claims,
      hasFile: sql<boolean>`${claims.billFile} is not null and ${claims.billFile} <> ''`,
    })
    .from(claims)
    .where(eq(claims.bookId, bookId))
    .orderBy(desc(claims.claimDate), desc(claims.createdAt));
  const names = new Map(
    (
      await db
        .select({ code: stockItems.partCode, name: stockItems.partName })
        .from(stockItems)
        .where(eq(stockItems.bookId, bookId))
    ).map((r) => [r.code, r.name]),
  );
  return rows.map(({ c, hasFile }) => ({
    claimNo: c.claimNo,
    claimDate: c.claimDate,
    custCode: c.custCode ?? '',
    custName: c.custName,
    mobile: c.mobile ?? '',
    vehicleNo: c.vehicleNo ?? '',
    supplier: c.supplier ?? '',
    tyreSize: c.tyreSize ?? '',
    serialNo: c.serialNo ?? '',
    billNo: c.billNo ?? '',
    billDate: c.billDate ?? '',
    hasFile: !!hasFile,
    billFileName: c.billFileName ?? '',
    adv: c.adv ?? '',
    outDate: c.outDate ?? '',
    claimAmount: Number(c.claimAmount),
    serviceCharge: Number(c.serviceCharge),
    total: round2(Number(c.claimAmount) + Number(c.serviceCharge)),
    saleBillNo: c.saleBillNo ?? '',
    status: c.status,
    receivedDate: c.receivedDate ?? '',
    recvPartCode: c.recvPartCode ?? '',
    recvItemName: c.recvPartCode ? (names.get(c.recvPartCode) ?? c.recvPartCode) : '',
    recvSerial: c.recvSerial ?? '',
    remark: c.remark ?? '',
  }));
}

/** One claim for reopening, with the tyre given on its Sale bill. */
export async function claimDoc(db: Db, bookId: string, claimNo: string) {
  const c = await findClaim(db, bookId, claimNo);
  if (!c) return null;
  const [row] = (await listClaims(db, bookId)).filter((r) => r.claimNo === c.claimNo);
  const bill = c.saleBillNo ? await saleBill(db, bookId, c.saleBillNo) : null;
  const live = bill && bill.status === ACTIVE ? bill : null;
  const tyre = live?.lines[0];
  const service = live?.lines[1];
  return {
    ...row!,
    replacement: live
      ? {
          itemCode: tyre?.itemCode ?? '',
          serial: tyre?.serials[0] ?? '',
          location: live.location,
          serviceItemCode: service?.itemCode ?? '',
          isCash: live.payMode === 'Cash',
          cashAccount: live.cashAccount,
        }
      : null,
  };
}

/** The old bill's scan. */
export async function claimFile(db: Db, bookId: string, claimNo: string) {
  const [c] = await db
    .select({ file: claims.billFile, name: claims.billFileName })
    .from(claims)
    .where(and(eq(claims.bookId, bookId), eq(claims.claimNo, claimNo.trim())));
  return c?.file ? { file: c.file, name: c.name ?? '' } : null;
}

/** For the claim screen: customers come from the sale setup; this adds the service items. */
export async function claimLookups(db: Db, bookId: string) {
  const items = await db
    .select()
    .from(stockItems)
    .where(eq(stockItems.bookId, bookId))
    .orderBy(asc(stockItems.partName));
  return {
    nextNo: await nextClaimNo(db, bookId),
    serviceItems: items
      .filter((i) => i.isService && i.isActive)
      .map((i) => ({ code: i.partCode, name: i.partName })),
  };
}
