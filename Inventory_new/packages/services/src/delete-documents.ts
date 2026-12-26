// Deletes saved entries for good, from their lists (owner, 2026-12-25; rules in core
// delete-documents.ts). Each entry goes in a transaction of its own, with everything it made: its
// lines, its voucher and postings, its stock and serial numbers. So one that has to stay (a bill
// with a return, a serial number sold since) doesn't hold back the others.

import {
  ACCOUNTING_VOUCHER_TYPES,
  deleteMessages as dm,
  formatDmy,
  isAdminRole,
  type DeleteResult,
  type DocumentKind,
} from '@qi/core';
import { and, eq, inArray, schema, type Db } from '@qi/db';
import { RECEIVED } from './claims.ts';
import { UserError } from './errors.ts';
import { lockBook } from './lock.ts';
import { assertSerialsSound, dropVoucherSerials } from './serials.ts';
import { releaseVoucherNo, type PostingContext } from './vouchers.ts';

const { auditLog, bankDates, claims, ledgers, purchases, returns, sales, stockTrn, vouchers } =
  schema;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** What the Logs page shows of the deleted entry. */
type Gone = { table: string; no: string; details: string };

const rs = (v: string | number) => Number(v).toFixed(2);

/** The voucher with its postings (its lines, bill references and stock go with it). */
async function dropVoucher(db: Db, ctx: PostingContext, voucherId: string | null) {
  if (!voucherId) return;
  await db.delete(stockTrn).where(eq(stockTrn.voucherId, voucherId));
  const serials = await dropVoucherSerials(db, voucherId);
  const [v] = await db
    .delete(vouchers)
    .where(and(eq(vouchers.bookId, ctx.bookId), eq(vouchers.id, voucherId)))
    .returning({ type: vouchers.vchrType, no: vouchers.vchrNo });
  // Refused if any of its serial numbers has been sold or moved since.
  await assertSerialsSound(db, ctx.bookId, serials);
  if (!v) return;
  await releaseVoucherNo(db, ctx.bookId, v.type, v.no);
  // Its number may be used again: a new entry isn't in the bank's statement yet.
  await db
    .delete(bankDates)
    .where(
      and(
        eq(bankDates.bookId, ctx.bookId),
        eq(bankDates.vchrType, v.type),
        eq(bankDates.vchrNo, v.no),
      ),
    );
}

/** A cancelled return counts too: it would be left pointing at a bill that is gone. */
async function assertNoReturn(db: Db, ctx: PostingContext, kind: 'PRT' | 'SRT', billNo: string) {
  const [r] = await db
    .select({ no: returns.returnNo })
    .from(returns)
    .where(
      and(
        eq(returns.bookId, ctx.bookId),
        eq(returns.kind, kind),
        eq(returns.againstBillNo, billNo),
      ),
    )
    .limit(1);
  if (r) throw new UserError(dm.hasReturn(billNo, r.no));
}

async function deleteSale(db: Db, ctx: PostingContext, billNo: string): Promise<Gone | null> {
  const [s] = await db
    .select()
    .from(sales)
    .where(and(eq(sales.bookId, ctx.bookId), eq(sales.billNo, billNo)));
  if (!s) return null;
  await assertNoReturn(db, ctx, 'SRT', s.billNo);
  await db.delete(sales).where(eq(sales.id, s.id));
  await dropVoucher(db, ctx, s.voucherId);
  return {
    table: 'SaleMaster',
    no: s.billNo,
    details: [formatDmy(s.billDate), s.custName, `Net ${rs(s.netAmount)}`]
      .filter(Boolean)
      .join(', '),
  };
}

const remove: Record<
  DocumentKind,
  (db: Db, ctx: PostingContext, key: string) => Promise<Gone | null>
> = {
  async sale(db, ctx, billNo) {
    const [c] = await db
      .select({ no: claims.claimNo })
      .from(claims)
      .where(and(eq(claims.bookId, ctx.bookId), eq(claims.saleBillNo, billNo)))
      .limit(1);
    if (c) throw new UserError(dm.ofClaim(billNo, c.no));
    return deleteSale(db, ctx, billNo);
  },

  async purchase(db, ctx, billNo) {
    const [p] = await db
      .select()
      .from(purchases)
      .where(and(eq(purchases.bookId, ctx.bookId), eq(purchases.billNo, billNo)));
    if (!p) return null;
    await assertNoReturn(db, ctx, 'PRT', p.billNo);
    await db.delete(purchases).where(eq(purchases.id, p.id));
    await dropVoucher(db, ctx, p.voucherId);
    const [supplier] = await db
      .select({ name: ledgers.accName })
      .from(ledgers)
      .where(and(eq(ledgers.bookId, ctx.bookId), eq(ledgers.accCode, p.suppCode)));
    return {
      table: 'PurcMaster',
      no: p.billNo,
      details: [formatDmy(p.billDate), supplier?.name ?? p.suppCode, `Net ${rs(p.netAmount)}`].join(
        ', ',
      ),
    };
  },

  PRT: (db, ctx, no) => deleteReturn(db, ctx, 'PRT', no),
  SRT: (db, ctx, no) => deleteReturn(db, ctx, 'SRT', no),
  stockJournal: (db, ctx, id) => deleteVoucherOf(db, ctx, ['STJ'], id),
  voucher: (db, ctx, id) => deleteVoucherOf(db, ctx, ACCOUNTING_VOUCHER_TYPES, id),

  async claim(db, ctx, claimNo) {
    const [c] = await db
      .select()
      .from(claims)
      .where(and(eq(claims.bookId, ctx.bookId), eq(claims.claimNo, claimNo)));
    if (!c) return null;
    if (c.status === RECEIVED) throw new UserError(dm.claimReceived(c.claimNo));
    await db.delete(claims).where(eq(claims.id, c.id));
    // Its Sale bill was made with it and goes with it.
    if (c.saleBillNo) await deleteSale(db, ctx, c.saleBillNo);
    return {
      table: 'Claims',
      no: c.claimNo,
      details: [formatDmy(c.claimDate), c.custName, c.saleBillNo && `Sale ${c.saleBillNo}`]
        .filter(Boolean)
        .join(', '),
    };
  },
};

async function deleteReturn(
  db: Db,
  ctx: PostingContext,
  kind: 'PRT' | 'SRT',
  returnNo: string,
): Promise<Gone | null> {
  const [r] = await db
    .select()
    .from(returns)
    .where(
      and(eq(returns.bookId, ctx.bookId), eq(returns.kind, kind), eq(returns.returnNo, returnNo)),
    );
  if (!r) return null;
  await db.delete(returns).where(eq(returns.id, r.id));
  await dropVoucher(db, ctx, r.voucherId);
  return {
    table: 'Returns',
    no: r.returnNo,
    details: `${formatDmy(r.returnDate)}, against ${r.againstBillNo}, Net ${rs(r.netAmount)}`,
  };
}

/** An entry that is only a voucher. Another kind's voucher (a bill's) is "not found" here: it goes
 *  with its bill. */
async function deleteVoucherOf(
  db: Db,
  ctx: PostingContext,
  types: string[],
  id: string,
): Promise<Gone | null> {
  if (!UUID.test(id)) return null;
  const [v] = await db
    .select()
    .from(vouchers)
    .where(
      and(eq(vouchers.bookId, ctx.bookId), eq(vouchers.id, id), inArray(vouchers.vchrType, types)),
    );
  if (!v) return null;
  await dropVoucher(db, ctx, v.id);
  return {
    table: 'VchrHdr',
    no: `${v.vchrType}/${v.vchrNo}`,
    details: `${formatDmy(v.vchrDate)}, Net ${rs(v.netAmount)}`,
  };
}

/**
 * Deletes the entries of one kind and says which are gone and which had to stay, with the reason.
 * `keys` are bill, return or claim numbers; vouchers and stock journals go by their id.
 */
export async function deleteDocuments(
  db: Db,
  ctx: PostingContext & { role: string },
  kind: DocumentKind,
  keys: string[],
): Promise<DeleteResult> {
  if (!isAdminRole(ctx.role)) throw new UserError(dm.adminOnly);
  const result: DeleteResult = { deleted: [], refused: [] };
  for (const key of new Set(keys)) {
    try {
      await db.transaction(async (raw) => {
        const tx = raw as unknown as Db;
        await lockBook(tx, ctx.bookId);
        const gone = await remove[kind](tx, ctx, key);
        if (!gone) throw new UserError(dm.notFound);
        await tx.insert(auditLog).values({
          bookId: ctx.bookId,
          userName: ctx.userName,
          action: 'DELETE',
          tableName: gone.table,
          recordKey: gone.no,
          details: gone.details,
        });
      });
      result.deleted.push(key);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      result.refused.push({ key, reason: e.message });
    }
  }
  return result;
}
