// One entry point for both databases. Callers get the same Drizzle `Db` type either way.
//   { url }      -> cloud Postgres (node-postgres pool)
//   { dataDir }  -> desktop / local dev PGlite on disk
//   {}           -> in-memory PGlite (tests)

import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema.ts';

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

export type DbOptions = { url?: string; dataDir?: string };

export function postgresPool(config: pg.PoolConfig) {
  const pool = new pg.Pool(config);
  // An idle connection cut by the server (a Postgres restart) is replaced on the next query;
  // without a listener it would stop the whole app.
  pool.on('error', (e) => console.error('Database connection lost:', e.message));
  return pool;
}

export async function openDatabase(
  opts: DbOptions = {},
): Promise<{ db: Db; close: () => Promise<void> }> {
  // The test suites open an in-memory database; QI_TEST_PG_URL runs them on a real Postgres
  // instead (launch checklist, 2026-11-15). Run those suites one file at a time: they share it.
  if (!opts.url && !opts.dataDir && process.env.QI_TEST_PG_URL)
    opts = { url: process.env.QI_TEST_PG_URL };
  if (opts.url) {
    const pool = postgresPool({ connectionString: opts.url });
    const db = drizzlePg(pool, { schema });
    try {
      await migratePg(db, { migrationsFolder });
    } catch (e) {
      await pool.end();
      throw e;
    }
    return { db: db as unknown as Db, close: () => pool.end() };
  }
  // On Windows PGlite's folders end up with the ReadOnly attribute, which it then reads as mode
  // 444 and can't create files in on the next start ("PGlite failed to initialize", or Aborted()
  // on pg_logical). The data is fine; clearing the attribute on every folder is enough. Found
  // 2026-10-25.
  if (opts.dataDir && process.platform === 'win32' && existsSync(opts.dataDir))
    writableFolders(opts.dataDir);
  const client = new PGlite(opts.dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  return { db: db as unknown as Db, close: () => client.close() };
}

/** Clears the Windows ReadOnly attribute on a folder and every folder inside it. */
function writableFolders(dir: string) {
  chmodSync(dir, 0o755);
  for (const e of readdirSync(dir, { withFileTypes: true }))
    if (e.isDirectory()) writableFolders(join(dir, e.name));
}
