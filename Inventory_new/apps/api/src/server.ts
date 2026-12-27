// Cloud / local-dev entry point.
//   DATABASE_URL set   -> Postgres (production on the VPS)
//   otherwise          -> PGlite in ./.data/pglite (local development, no install needed)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createAccountAuth } from '@qi/auth';
import { parseOwnerEmails } from '@qi/core';
import { customerFolders, openDatabase } from '@qi/db';
import { accountFolders } from '@qi/services';
import { Hono, type Context } from 'hono';
import { createApp } from './app.ts';

const port = Number(process.env.PORT ?? 3000);
const baseURL = process.env.PUBLIC_URL ?? `http://localhost:${port}`;
// A real database needs a real secret: with the public development one anyone could sign a
// book cookie (security review, 2026-11-15). Local PGlite may still use it.
if (process.env.DATABASE_URL && (process.env.APP_SECRET ?? '').length < 32)
  throw new Error(
    'APP_SECRET must be set to 32 or more random characters when DATABASE_URL is set.',
  );
const secret = process.env.APP_SECRET ?? 'dev-only-secret-change-me-dev-only-secret';
if (!process.env.APP_SECRET)
  console.warn('APP_SECRET not set - using an insecure development secret.');

let dataDir: string | undefined;
if (!process.env.DATABASE_URL) {
  // PGLITE_DIR: another folder, so a browser test can use a throwaway database.
  dataDir =
    process.env.PGLITE_DIR ?? fileURLToPath(new URL('../../../.data/pglite', import.meta.url));
  mkdirSync(dataDir, { recursive: true });
}
const { db, close } = await openDatabase({ url: process.env.DATABASE_URL, dataDir });
// Every new customer gets a folder of its own in it. A new version may bring table changes, so each
// one is brought up to date before the first request; one that fails doesn't stop the others.
const folders = customerFolders(db);
for (const f of await folders.updateAll(await accountFolders(db)))
  console.error(`Customer folder ${f.folder} could not be updated:`, f.error);

// Close the database before exiting. A local PGlite folder left open by a stopped process can't
// be opened again ("Aborted()"), so Ctrl+C and a stop signal shut it down cleanly.
let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  void folders
    .close()
    .then(close)
    .finally(() => process.exit(0));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, shutdown);

// LOCAL_ACCOUNT=1 skips the account layer and runs as account 'local', exactly as the desktop
// app will. For local development only, until the account sign-in screen is built.
const localAccount = process.env.LOCAL_ACCOUNT === '1';
if (localAccount && process.env.DATABASE_URL)
  throw new Error('LOCAL_ACCOUNT is for local development only.');

// The software owner's emails (comma-separated): they alone open the Owner Panel and may sign
// themselves up; every other account is created there.
const ownerEmails = parseOwnerEmails(process.env.OWNER_EMAILS);
if (!localAccount && !ownerEmails.length)
  console.warn('OWNER_EMAILS not set - nobody can open the Owner Panel or create accounts.');

// The commit this server was started from, for the Owner Panel's Settings: after an update the
// site's files are new at once, but the server only once it is restarted.
function commit() {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

const trustedOrigins = (process.env.TRUSTED_ORIGINS ?? 'http://localhost:5173').split(',');
const app = createApp({
  db,
  folders: localAccount ? undefined : folders,
  secret,
  ownerEmails,
  trustedOrigins,
  accountAuth: localAccount
    ? undefined
    : createAccountAuth(db, {
        secret,
        baseURL,
        trustedOrigins,
        ownerEmails,
      }),
  secureCookies: baseURL.startsWith('https://'),
  version: { version: commit(), startedAt: new Date().toISOString() },
});

// On the VPS (CloudPanel Node.js site, 2026-12-06) this one server also sends the website:
// WEB_DIST is the built apps/web/dist. /api goes to the app as before; any other path is a file
// from WEB_DIST, or index.html for an app page such as /sales. On Vercel the platform did this.
const webDist = process.env.WEB_DIST ? resolve(process.env.WEB_DIST) : undefined;
if (webDist && !existsSync(join(webDist, 'index.html')))
  throw new Error(`WEB_DIST has no index.html (${webDist}). Run "pnpm build" first.`);
// Vite puts a content hash in every file name under assets/, so those never change; index.html
// must always be fetched fresh so a new deploy is picked up.
const cacheHeader = (path: string, c: Context) =>
  c.header(
    'Cache-Control',
    /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
  );
const site = webDist
  ? new Hono()
      .all('/api/*', (c) => app.fetch(c.req.raw, c.env))
      .all('/healthz', (c) => app.fetch(c.req.raw, c.env))
      .use('*', serveStatic({ root: webDist, onFound: cacheHeader }))
      .get('*', serveStatic({ root: webDist, path: 'index.html', onFound: cacheHeader }))
  : app;

// Windows can only kill a background process outright, which leaves the PGlite folder unusable.
// So with a local PGlite folder (never with DATABASE_URL), `POST /__dev/stop` from this same
// machine closes the database and exits cleanly.
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
type NodeEnv = { incoming?: { socket?: { remoteAddress?: string } } };
const fetch: typeof site.fetch = dataDir
  ? (req, env, ...rest) => {
      const url = new URL(req.url);
      const local = LOOPBACK.has(
        (env as NodeEnv | undefined)?.incoming?.socket?.remoteAddress ?? '',
      );
      if (req.method === 'POST' && url.pathname === '/__dev/stop' && local) {
        setTimeout(shutdown, 50);
        return new Response('stopping\n');
      }
      return site.fetch(req, env, ...rest);
    }
  : site.fetch;

// HOST=127.0.0.1 on the VPS: only Nginx (CloudPanel) on the same machine can reach the port.
serve({ fetch, port, hostname: process.env.HOST });
console.log(
  `api listening on ${baseURL} (${process.env.DATABASE_URL ? 'Postgres' : `PGlite at ${dataDir}`})` +
    (webDist ? ` - website from ${webDist}` : '') +
    (localAccount ? ' - account layer off (LOCAL_ACCOUNT=1)' : ''),
);
