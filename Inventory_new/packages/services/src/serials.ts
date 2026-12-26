// Serial numbers (2026-12-02, tyre dealers). Each serial-numbered piece has rows in serial_trn,
// as quantities have in stock_trn: +1 in, -1 out; a serial is in stock while they add up to 1.
// Documents write their rows in the same transaction as their stock movement, and drop them when
// cancelled or edited; `assertSerialsSound` then checks that what is left still makes sense (a
// purchase can't be cancelled once a tyre on it has been sold, and so on).

import { cleanSerials, serialLineProblem, serialMessages as sm } from '@qi/core';
import { and, asc, eq, inArray, lte, schema, sql, type Db } from '@qi/db';
import { UserError } from './errors.ts';

const { books, companies, serialTrn, stockItems } = schema;

/** Is Billing by Serial No. on for the company the book belongs to? */
export async function serialBillingOn(db: Db, bookId: string): Promise<boolean> {
  const [r] = await db
    .select({ on: companies.serialBilling })
    .from(books)
    .innerJoin(companies, eq(companies.id, books.companyId))
    .where(eq(books.id, bookId));
  return r?.on ?? true;
}

type ItemFlags = { serial: Set<string>; service: Set<string> };

/** Which of the codes are serial-numbered (only while the setting is on) and which are
 *  services. */
export async function itemFlags(db: Db, bookId: string, codes: string[]): Promise<ItemFlags> {
  const out: ItemFlags = { serial: new Set(), service: new Set() };
  const unique = [...new Set(codes)];
  if (!unique.length) return out;
  const on = await serialBillingOn(db, bookId);
  const rows = await db
    .select({
      code: stockItems.partCode,
      serial: stockItems.serialNo,
      service: stockItems.isService,
    })
    .from(stockItems)
    .where(and(eq(stockItems.bookId, bookId), inArray(stockItems.partCode, unique)));
  for (const r of rows) {
    if (r.service) out.service.add(r.code);
    else if (on && r.serial) out.serial.add(r.code);
  }
  return out;
}

/** Checks every serial-numbered line of a document (whole quantity, that many serial numbers,
 *  none twice) and returns each line's cleaned serial numbers; other lines get none. */
export function checkLineSerials<
  L extends { itemCode: string; itemName: string; qty: number; serials?: string[] | null },
>(lines: L[], flags: ItemFlags): string[][] {
  const seen = new Set<string>();
  return lines.map((l) => {
    if (!flags.serial.has(l.itemCode)) return [];
    const serials = cleanSerials(l.serials);
    const problem = serialLineProblem({ itemName: l.itemName, qty: l.qty, serials }, seen);
    if (problem) throw new UserError(problem);
    return serials;
  });
}

export type SerialDoc = {
  bookId: string;
  voucherId: string | null;
  kind: string;
  refNo: string;
  date: string;
};

export type SerialMove = {
  lineNo: number;
  partCode: string;
  itemName: string;
  godown?: string | null;
  serial: string;
  /** +1 in, -1 out. */
  dir: 1 | -1;
  /** The serial enters the book here (opening stock, purchase, a journal's new piece, claim). */
  isNew?: boolean;
};

type SerialState = {
  balance: number;
  partCode: string;
  godown: string;
  /** The day it last came into stock. */
  inDate: string;
  /** Where it first came in from, and where it last went. */
  newKind: string;
  newRef: string;
  lastOutKind: string;
  lastOutRef: string;
};

/** Where each serial number stands now. */
export async function serialStates(
  db: Db,
  bookId: string,
  serials: string[],
): Promise<Map<string, SerialState>> {
  const out = new Map<string, SerialState>();
  if (!serials.length) return out;
  const rows = await db
    .select()
    .from(serialTrn)
    .where(and(eq(serialTrn.bookId, bookId), inArray(serialTrn.serialNo, [...new Set(serials)])))
    .orderBy(asc(serialTrn.trnDate), asc(serialTrn.id));
  for (const r of rows) {
    const s = out.get(r.serialNo) ?? {
      balance: 0,
      partCode: r.partCode,
      godown: '',
      inDate: r.trnDate,
      newKind: '',
      newRef: '',
      lastOutKind: '',
      lastOutRef: '',
    };
    s.balance += r.dir;
    if (r.dir > 0) {
      s.partCode = r.partCode;
      s.godown = (r.godownCode ?? '').trim();
      s.inDate = r.trnDate;
    } else {
      s.lastOutKind = r.kind;
      s.lastOutRef = r.refNo;
    }
    if (r.isNew) {
      s.newKind = r.kind;
      s.newRef = r.refNo;
    }
    out.set(r.serialNo, s);
  }
  return out;
}

/** Writes a document's serial movements after checking each one:
 *  - a new serial must not be in the book already;
 *  - one going out must be in stock, of that item, in that godown and in before the date;
 *  - a sales return must bring back one sold on `againstBill` (and not back already);
 *  - a purchase return must send back one that came on `againstBill` and is still in stock;
 *  - a stock journal may bring in a serial it takes out (a move between godowns). */
export async function writeSerials(
  db: Db,
  doc: SerialDoc,
  moves: SerialMove[],
  opts: { againstBill?: string } = {},
): Promise<void> {
  if (!moves.length) return;
  const states = await serialStates(
    db,
    doc.bookId,
    moves.map((m) => m.serial),
  );
  const outHere = new Set(moves.filter((m) => m.dir < 0).map((m) => m.serial));
  for (const m of moves) {
    const s = states.get(m.serial);
    const where = (m.godown ?? '').trim();
    if (m.dir > 0 && m.isNew) {
      // Rows without the one that brought it in are a bill being edited: its own serial
      // number, sold since, coming back on it.
      if (s?.newKind) throw new UserError(sm.exists(m.serial));
    } else if (m.dir > 0 && doc.kind === 'SRT') {
      if (
        !s ||
        s.balance !== 0 ||
        s.lastOutKind !== 'SAL' ||
        s.lastOutRef !== opts.againstBill ||
        s.partCode !== m.partCode
      )
        throw new UserError(sm.notOnBill(m.serial, opts.againstBill ?? ''));
    } else if (m.dir > 0) {
      // A journal bringing back in what it takes out: the move between godowns.
      if (!outHere.has(m.serial)) throw new UserError(sm.exists(m.serial));
    } else {
      if (!s || s.balance !== 1) throw new UserError(sm.notInStock(m.serial, m.itemName));
      if (s.partCode !== m.partCode) throw new UserError(sm.otherItem(m.serial, m.itemName));
      if (doc.kind === 'PRT' && (s.newKind !== 'PUR' || s.newRef !== opts.againstBill))
        throw new UserError(sm.notFromBill(m.serial, opts.againstBill ?? ''));
      if (where && s.godown && s.godown !== where)
        throw new UserError(sm.otherGodown(m.serial, where));
      if (s.inDate > doc.date) throw new UserError(sm.afterDate(m.serial));
    }
  }
  await db.insert(serialTrn).values(
    moves.map((m) => ({
      bookId: doc.bookId,
      voucherId: doc.voucherId,
      kind: doc.kind,
      refNo: doc.refNo,
      lineNo: m.lineNo,
      trnDate: doc.date,
      partCode: m.partCode,
      godownCode: (m.godown ?? '').trim() || null,
      serialNo: m.serial,
      dir: m.dir,
      isNew: !!m.isNew,
    })),
  );
}

/** After a document's rows were dropped: every serial they named must still be whole: either
 *  gone entirely, or brought in once and in stock (1) or out (0). Otherwise something later
 *  depends on what was dropped, and the change is refused. */
export async function assertSerialsSound(
  db: Db,
  bookId: string,
  serials: string[],
  message: (serial: string) => string = sm.used,
): Promise<void> {
  if (!serials.length) return;
  const rows = await db
    .select({
      serial: serialTrn.serialNo,
      balance: sql<number>`sum(${serialTrn.dir})::int`,
      news: sql<number>`sum(case when ${serialTrn.isNew} then 1 else 0 end)::int`,
    })
    .from(serialTrn)
    .where(and(eq(serialTrn.bookId, bookId), inArray(serialTrn.serialNo, [...new Set(serials)])))
    .groupBy(serialTrn.serialNo);
  for (const r of rows) {
    const balance = Number(r.balance);
    if (Number(r.news) !== 1 || balance < 0 || balance > 1) throw new UserError(message(r.serial));
  }
}

/** The serial numbers a voucher moved. */
export async function serialsOfVoucher(db: Db, voucherId: string): Promise<string[]> {
  const rows = await db
    .select({ serial: serialTrn.serialNo })
    .from(serialTrn)
    .where(eq(serialTrn.voucherId, voucherId));
  return rows.map((r) => r.serial);
}

/** Drops a voucher's serial rows and returns the serial numbers they named. */
export async function dropVoucherSerials(db: Db, voucherId: string): Promise<string[]> {
  const rows = await db
    .delete(serialTrn)
    .where(eq(serialTrn.voucherId, voucherId))
    .returning({ serial: serialTrn.serialNo });
  return rows.map((r) => r.serial);
}

type SerialRow = typeof serialTrn.$inferSelect;

/** A voucher's serial rows, to put back under its new voucher when an edit is saved while
 *  Billing by Serial No. is off (the edit sends none, but the history stays). */
export async function takeVoucherSerials(db: Db, voucherId: string): Promise<SerialRow[]> {
  return db.select().from(serialTrn).where(eq(serialTrn.voucherId, voucherId));
}
export async function putBackSerials(db: Db, rows: SerialRow[], voucherId: string) {
  if (!rows.length) return;
  await db
    .insert(serialTrn)
    .values(
      rows.map((row) => {
        const { id: _drop, ...r } = row;
        void _drop;
        return { ...r, voucherId };
      }),
    )
    .onConflictDoNothing();
}

export type SerialInStock = {
  serial: string;
  partCode: string;
  godown: string;
  inDate: string;
  /** Where it came from: OP, PUR, STJ, SRT or CLM, and that document's number. */
  inKind: string;
  inRef: string;
};

/** Serial numbers in stock, for the pick list: of one item or all, optionally only those that
 *  can leave from a godown (theirs, or none), oldest first. */
export async function serialsInStock(
  db: Db,
  bookId: string,
  opts: { partCode?: string; serial?: string; godown?: string; asOn?: string } = {},
): Promise<SerialInStock[]> {
  const where = [eq(serialTrn.bookId, bookId)];
  if (opts.partCode) where.push(eq(serialTrn.partCode, opts.partCode));
  if (opts.serial) where.push(eq(serialTrn.serialNo, opts.serial));
  if (opts.asOn) where.push(lte(serialTrn.trnDate, opts.asOn));
  const rows = await db
    .select()
    .from(serialTrn)
    .where(and(...where))
    .orderBy(asc(serialTrn.trnDate), asc(serialTrn.id));
  const by = new Map<string, { bal: number; last: SerialRow }>();
  for (const r of rows) {
    const s = by.get(r.serialNo) ?? { bal: 0, last: r };
    s.bal += r.dir;
    if (r.dir > 0) s.last = r;
    by.set(r.serialNo, s);
  }
  const g = (opts.godown ?? '').trim();
  const out: SerialInStock[] = [];
  for (const [serial, { bal, last }] of by) {
    if (bal !== 1) continue;
    const godown = (last.godownCode ?? '').trim();
    if (g && godown && godown !== g) continue;
    out.push({
      serial,
      partCode: last.partCode,
      godown,
      inDate: last.trnDate,
      inKind: last.kind,
      inRef: last.refNo,
    });
  }
  return out.sort((a, b) => a.inDate.localeCompare(b.inDate) || a.serial.localeCompare(b.serial));
}

/** Serial numbers sold on a bill and not yet back, by the bill's line: what a sales return can
 *  take back. */
export async function serialsOutOnBill(
  db: Db,
  bookId: string,
  billNo: string,
): Promise<Map<number, string[]>> {
  const sold = await db
    .select({ serial: serialTrn.serialNo, lineNo: serialTrn.lineNo })
    .from(serialTrn)
    .where(
      and(
        eq(serialTrn.bookId, bookId),
        eq(serialTrn.kind, 'SAL'),
        eq(serialTrn.refNo, billNo),
        eq(serialTrn.dir, -1),
      ),
    );
  const states = await serialStates(
    db,
    bookId,
    sold.map((s) => s.serial),
  );
  const out = new Map<number, string[]>();
  for (const s of sold) {
    const st = states.get(s.serial);
    if (!st || st.balance !== 0 || st.lastOutKind !== 'SAL' || st.lastOutRef !== billNo) continue;
    out.set(s.lineNo, [...(out.get(s.lineNo) ?? []), s.serial]);
  }
  return out;
}

/** Serial numbers that came on a purchase bill and are still in stock, by the bill's line: what
 *  a purchase return can send back. */
export async function serialsInFromBill(
  db: Db,
  bookId: string,
  billNo: string,
): Promise<Map<number, string[]>> {
  const came = await db
    .select({ serial: serialTrn.serialNo, lineNo: serialTrn.lineNo })
    .from(serialTrn)
    .where(
      and(
        eq(serialTrn.bookId, bookId),
        eq(serialTrn.kind, 'PUR'),
        eq(serialTrn.refNo, billNo),
        eq(serialTrn.isNew, true),
      ),
    );
  const states = await serialStates(
    db,
    bookId,
    came.map((s) => s.serial),
  );
  const out = new Map<number, string[]>();
  for (const s of came) {
    if (states.get(s.serial)?.balance !== 1) continue;
    out.set(s.lineNo, [...(out.get(s.lineNo) ?? []), s.serial]);
  }
  return out;
}

// ── Opening stock ───────────────────────────────────────────────────────────────

/** An item's opening serial numbers. */
export async function openingSerials(db: Db, bookId: string, partCode: string): Promise<string[]> {
  const rows = await db
    .select({ serial: serialTrn.serialNo })
    .from(serialTrn)
    .where(
      and(eq(serialTrn.bookId, bookId), eq(serialTrn.kind, 'OP'), eq(serialTrn.partCode, partCode)),
    )
    .orderBy(asc(serialTrn.id));
  return rows.map((r) => r.serial);
}

/** Replaces an item's opening serial numbers: those taken away must not have moved since, new
 *  ones must not be in the book. */
export async function setOpeningSerials(
  db: Db,
  bookId: string,
  partCode: string,
  itemName: string,
  fyFrom: string,
  serials: string[],
): Promise<void> {
  const before = await openingSerials(db, bookId, partCode);
  const keep = new Set(serials);
  const dropped = before.filter((s) => !keep.has(s));
  if (dropped.length) {
    await db
      .delete(serialTrn)
      .where(
        and(
          eq(serialTrn.bookId, bookId),
          eq(serialTrn.kind, 'OP'),
          eq(serialTrn.partCode, partCode),
          inArray(serialTrn.serialNo, dropped),
        ),
      );
    // Any row left for a dropped serial means it was sold or moved.
    const [left] = await db
      .select({ serial: serialTrn.serialNo })
      .from(serialTrn)
      .where(and(eq(serialTrn.bookId, bookId), inArray(serialTrn.serialNo, dropped)))
      .limit(1);
    if (left) throw new UserError(sm.usedOpening(left.serial));
  }
  const had = new Set(before);
  const added = serials.filter((s) => !had.has(s));
  await writeSerials(
    db,
    { bookId, voucherId: null, kind: 'OP', refNo: partCode, date: fyFrom },
    added.map((serial) => ({ lineNo: 0, partCode, itemName, serial, dir: 1, isNew: true })),
  );
}

/** The new year's opening serial numbers from the year before (carry forward): what was in
 *  stock on its last day, item by item. Ones already there stay; ones no longer in stock go,
 *  unless the new year has moved them. */
export async function carrySerials(
  db: Db,
  fromBookId: string,
  toBookId: string,
  asOn: string,
  fyFrom: string,
): Promise<void> {
  const want = await serialsInStock(db, fromBookId, { asOn });
  const have = await db
    .select({ serial: serialTrn.serialNo, partCode: serialTrn.partCode })
    .from(serialTrn)
    .where(and(eq(serialTrn.bookId, toBookId), eq(serialTrn.kind, 'OP')));
  const wanted = new Set(want.map((w) => w.serial));
  const dropped = have.filter((h) => !wanted.has(h.serial)).map((h) => h.serial);
  for (const serial of dropped) {
    const [moved] = await db
      .select({ id: serialTrn.id })
      .from(serialTrn)
      .where(
        and(
          eq(serialTrn.bookId, toBookId),
          eq(serialTrn.serialNo, serial),
          sql`${serialTrn.kind} <> 'OP'`,
        ),
      )
      .limit(1);
    if (moved) continue;
    await db
      .delete(serialTrn)
      .where(and(eq(serialTrn.bookId, toBookId), eq(serialTrn.serialNo, serial)));
  }
  const present = new Set(
    (
      await db
        .select({ serial: serialTrn.serialNo })
        .from(serialTrn)
        .where(and(eq(serialTrn.bookId, toBookId), eq(serialTrn.isNew, true)))
    ).map((r) => r.serial),
  );
  const add = want.filter((w) => !present.has(w.serial));
  for (let i = 0; i < add.length; i += 400)
    await db.insert(serialTrn).values(
      add.slice(i, i + 400).map((w) => ({
        bookId: toBookId,
        voucherId: null,
        kind: 'OP',
        refNo: w.partCode,
        lineNo: 0,
        trnDate: fyFrom,
        partCode: w.partCode,
        godownCode: w.godown || null,
        serialNo: w.serial,
        dir: 1,
        isNew: true,
      })),
    );
}

// ── Turning the setting off ─────────────────────────────────────────────────────

/** Unsold serial numbers in every year of a company. */
export async function unsoldSerialCount(db: Db, companyId: string): Promise<number> {
  const bookIds = await companyBooks(db, companyId);
  let n = 0;
  for (const b of bookIds) n += (await serialsInStock(db, b)).length;
  return n;
}

/** Deletes every unsold serial number of the company (all their rows); sold ones are kept. */
export async function deleteUnsoldSerials(db: Db, companyId: string): Promise<number> {
  const bookIds = await companyBooks(db, companyId);
  let n = 0;
  for (const b of bookIds) {
    const list = (await serialsInStock(db, b)).map((s) => s.serial);
    for (let i = 0; i < list.length; i += 500) {
      const part = list.slice(i, i + 500);
      await db
        .delete(serialTrn)
        .where(and(eq(serialTrn.bookId, b), inArray(serialTrn.serialNo, part)));
    }
    n += list.length;
  }
  return n;
}

async function companyBooks(db: Db, companyId: string): Promise<string[]> {
  const rows = await db.select({ id: books.id }).from(books).where(eq(books.companyId, companyId));
  return rows.map((r) => r.id);
}

// ── Report ──────────────────────────────────────────────────────────────────────

export type SerialStatusRow = {
  serial: string;
  partCode: string;
  itemName: string;
  status: 'In Stock' | 'Sold' | 'Returned' | 'Moved';
  godown: string;
  inDate: string;
  inKind: string;
  inRef: string;
  outDate: string;
  outKind: string;
  outRef: string;
  /** For a sold one: the customer on the bill. */
  party: string;
};

/** Every serial number of the book with where it came from and where it went. */
export async function serialStatus(db: Db, bookId: string): Promise<SerialStatusRow[]> {
  const rows = await db
    .select()
    .from(serialTrn)
    .where(eq(serialTrn.bookId, bookId))
    .orderBy(asc(serialTrn.trnDate), asc(serialTrn.id));
  const names = new Map(
    (
      await db
        .select({ code: stockItems.partCode, name: stockItems.partName })
        .from(stockItems)
        .where(eq(stockItems.bookId, bookId))
    ).map((r) => [r.code, r.name]),
  );
  const parties = new Map(
    (
      await db
        .select({ billNo: schema.sales.billNo, name: schema.sales.custName })
        .from(schema.sales)
        .where(eq(schema.sales.bookId, bookId))
    ).map((r) => [r.billNo, r.name ?? '']),
  );
  const by = new Map<string, SerialStatusRow & { bal: number }>();
  for (const r of rows) {
    const s =
      by.get(r.serialNo) ??
      ({
        serial: r.serialNo,
        partCode: r.partCode,
        itemName: '',
        status: 'In Stock',
        godown: '',
        inDate: '',
        inKind: '',
        inRef: '',
        outDate: '',
        outKind: '',
        outRef: '',
        party: '',
        bal: 0,
      } as SerialStatusRow & { bal: number });
    s.bal += r.dir;
    if (r.dir > 0) {
      s.partCode = r.partCode;
      s.godown = (r.godownCode ?? '').trim();
      if (r.isNew || !s.inDate) {
        s.inDate = r.trnDate;
        s.inKind = r.kind;
        s.inRef = r.refNo;
      }
    } else {
      s.outDate = r.trnDate;
      s.outKind = r.kind;
      s.outRef = r.refNo;
    }
    by.set(r.serialNo, s);
  }
  const out: SerialStatusRow[] = [];
  for (const { bal, ...s } of by.values()) {
    s.itemName = names.get(s.partCode) ?? s.partCode;
    if (bal >= 1) {
      s.status = 'In Stock';
      // Back after a sales return: the sale stays in the history columns.
    } else {
      s.status = s.outKind === 'SAL' ? 'Sold' : s.outKind === 'PRT' ? 'Returned' : 'Moved';
      if (s.outKind === 'SAL') s.party = parties.get(s.outRef) ?? '';
    }
    if (s.inKind === 'OP') s.inRef = 'Opening';
    out.push(s);
  }
  return out.sort(
    (a, b) => a.itemName.localeCompare(b.itemName) || a.serial.localeCompare(b.serial),
  );
}

/** Where one serial number has been: its rows in order, for a lookup. */
export async function serialHistory(db: Db, bookId: string, serial: string) {
  return db
    .select({
      date: serialTrn.trnDate,
      kind: serialTrn.kind,
      refNo: serialTrn.refNo,
      partCode: serialTrn.partCode,
      dir: serialTrn.dir,
    })
    .from(serialTrn)
    .where(and(eq(serialTrn.bookId, bookId), eq(serialTrn.serialNo, serial)))
    .orderBy(asc(serialTrn.trnDate), asc(serialTrn.id));
}
