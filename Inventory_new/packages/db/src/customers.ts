// A folder of its own for every customer, inside the one database (2026-12-24). In Postgres' own
// words a folder is a "schema":
//
//   qyroxis_inventory
//     public                    logins, plans, payments, the owner's activity, and which folder each
//                               customer has (auth_user.folder)
//     shri_durga_enterprises    that customer's companies, years, books and everything in them
//     gupta_tyres               the next customer's
//
// Accounts made before this have no folder: their companies stay in `public`. Every folder has the
// same tables from the same migrations; the ones it doesn't use (logins, plans) stay unused.
//
// A customer's queries name no folder. They run on connections that look in that customer's folder
// and nowhere else, so a table that is missing there is an error, never someone else's data.

import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import { migrationsFolder, postgresPool, type Db } from './client.ts';
import * as schema from './schema.ts';

export type CustomerFolders = {
  /** The customer's folder, its tables up to date. Throws FolderUnavailable, never falls back. */
  open(folder: string): Promise<Db>;
  /** Makes a new folder named after the customer, with every table: all of it or nothing. `undo`
   *  removes it again when the account could not be made. */
  create(customer: string): Promise<{ folder: string; undo: () => Promise<void> }>;
  /** Deletes a customer's folder with everything in it. `also` (the account itself) is done in the
   *  same step: both are gone, or nothing has changed. */
  drop(folder: string, also: (tx: Db) => Promise<void>): Promise<void>;
  /** Brings every folder up to date after a new version. Returns the ones that failed. */
  updateAll(folders: string[]): Promise<{ folder: string; error: unknown }[]>;
  close(): Promise<void>;
};

/** A customer's folder can't be opened; the others are not affected. */
export class FolderUnavailable extends Error {
  readonly folder: string;
  constructor(folder: string, cause: unknown) {
    super(`Folder ${folder} is not available`, { cause });
    this.name = 'FolderUnavailable';
    this.folder = folder;
  }
}

/** 'Shri Durga Enterprises' -> 'shri_durga_enterprises'. */
export function folderName(customer: string): string {
  const words = customer
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 50)
    .replace(/^_+|_+$/g, '');
  // Postgres keeps names starting with pg_ for itself.
  return words.startsWith('pg_') ? `c_${words}` : words || 'customer';
}

/** The name goes into SQL as it is, so nothing but our own form gets through. */
function checked(folder: string) {
  if (!/^[a-z0-9_]{1,63}$/.test(folder) || folder === 'public' || folder.startsWith('pg_'))
    throw new Error(`Not a customer folder: ${folder}`);
  return folder;
}

const codeOf = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code;

/** Applies the migrations a folder doesn't have yet. `tx` must be a transaction. */
async function update(tx: Db, folder: string) {
  await tx.execute(sql.raw(`set local search_path to "${folder}"`));
  // Two servers starting together would otherwise apply the same change twice.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`folder ${folder}`}))`);
  await tx.execute(
    sql`create table if not exists __drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`,
  );
  const done = (await tx.execute(
    sql`select coalesce(max(created_at), 0)::float8 as at from __drizzle_migrations`,
  )) as unknown as { rows: { at: number }[] };
  for (const m of readMigrationFiles({ migrationsFolder })) {
    if (m.folderMillis <= Number(done.rows[0]!.at)) continue;
    // Links between tables are written as "public"."table"; here they must stay in the folder.
    for (const s of m.sql) await tx.execute(sql.raw(s.replaceAll('"public".', '')));
    await tx.execute(
      sql`insert into __drizzle_migrations (hash, created_at) values (${m.hash}, ${m.folderMillis})`,
    );
  }
}

/** PGlite has one connection for everybody, so each query and transaction first picks the folder. */
function inFolder(client: PGlite, folder: string): PGlite {
  const pick = `set local search_path to "${folder}"`;
  const run: PGlite['transaction'] = (job) =>
    client.transaction(async (tx) => {
      await tx.exec(pick);
      return job(tx);
    });
  const scoped: Pick<PGlite, 'query' | 'exec' | 'transaction'> = {
    query: (q, params, options) => run((tx) => tx.query(q, params, options)),
    exec: (q, options) => run((tx) => tx.exec(q, options)),
    transaction: run,
  };
  return scoped as PGlite;
}

export function customerFolders(main: Db): CustomerFolders {
  const client = (main as unknown as { $client: pg.Pool | PGlite }).$client;
  const opened = new Map<string, Promise<{ db: Db; close: () => Promise<void> }>>();

  const upToDate = (folder: string) =>
    main.transaction((tx) => update(tx as unknown as Db, checked(folder)));

  const connect = (folder: string) => {
    if (!(client instanceof pg.Pool))
      return {
        db: drizzlePglite(inFolder(client, folder), { schema }) as unknown as Db,
        close: () => Promise.resolve(),
      };
    const pool = postgresPool({
      ...client.options,
      max: 5,
      options: `-c search_path="${folder}"`,
    });
    return { db: drizzlePg(pool, { schema }) as unknown as Db, close: () => pool.end() };
  };

  /** Closes the connections that look in this folder. */
  const forget = async (folder: string) => {
    const p = opened.get(folder);
    opened.delete(folder);
    await p?.then((o) => o.close()).catch(() => undefined);
  };

  return {
    async open(folder) {
      checked(folder);
      let p = opened.get(folder);
      if (!p) {
        p = upToDate(folder).then(
          () => connect(folder),
          (e: unknown) => {
            opened.delete(folder); // the next request tries again
            throw new FolderUnavailable(folder, e);
          },
        );
        opened.set(folder, p);
      }
      return (await p).db;
    },
    async create(customer) {
      const base = folderName(customer);
      for (let attempt = 1; ; attempt++) {
        const { rows } = (await main.execute(
          sql`select nspname as name from pg_namespace`,
        )) as unknown as { rows: { name: string }[] };
        const taken = new Set(rows.map((r) => r.name));
        let folder = base;
        for (let n = 2; taken.has(folder); n++) folder = `${base}_${n}`;
        checked(folder);
        try {
          await main.transaction(async (tx) => {
            // Without "if not exists": a folder that is already there is never touched.
            await tx.execute(sql.raw(`create schema "${folder}"`));
            await update(tx as unknown as Db, folder);
          });
        } catch (e) {
          // 42P06: another account took the name at the same moment.
          if (codeOf(e) === '42P06' && attempt < 5) continue;
          throw e;
        }
        return {
          folder,
          undo: async () => {
            await forget(folder);
            await main.execute(sql.raw(`drop schema "${folder}" cascade`));
          },
        };
      }
    },
    async drop(folder, also) {
      checked(folder);
      await main.transaction(async (raw) => {
        const tx = raw as unknown as Db;
        // The customer may be in the middle of something: wait for that a little, not for ever.
        await tx.execute(sql`set local lock_timeout = '10s'`);
        await also(tx);
        // "if exists": an account whose folder has gone missing can still be deleted.
        await tx.execute(sql.raw(`drop schema if exists "${folder}" cascade`));
      });
      await forget(folder);
    },
    async updateAll(folders) {
      const failed: { folder: string; error: unknown }[] = [];
      for (const folder of folders)
        try {
          await upToDate(folder);
        } catch (error) {
          failed.push({ folder, error });
        }
      return failed;
    },
    async close() {
      const all = [...opened.values()];
      opened.clear();
      await Promise.allSettled(all.map(async (p) => (await p).close()));
    },
  };
}
