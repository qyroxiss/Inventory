// One book's postings run one at a time (2026-11-15). Without this, two users saving at the
// same moment on Postgres could take the same voucher number (one save then failed) or both
// pass the stock check and sell more than is in hand. Found by the real-Postgres concurrency
// test. The lock lasts until the transaction ends; other books are never held up.

import { sql, type Db } from '@qi/db';

export async function lockBook(tx: Db, bookId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${bookId}))`);
}
