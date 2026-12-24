// Vercel entry point (the "api" service in /vercel.json). Vercel runs this file as a function
// and needs the Hono app as the default export. Local development still uses src/server.ts.
//
// Environment (set in the Vercel project):
//   DATABASE_URL     Postgres (added by the Neon integration)
//   APP_SECRET       random secret for sessions and the book cookie
//   PUBLIC_URL       optional; defaults to the project's production address
//   TRUSTED_ORIGINS  optional; defaults to the production, branch and deployment addresses
//   OWNER_EMAILS     the software owner's email(s), comma-separated: they open the Owner Panel

import { createAccountAuth } from '@qi/auth';
import { parseOwnerEmails } from '@qi/core';
import { customerFolders, openDatabase } from '@qi/db';
import { Hono } from 'hono';
import { createApp } from './app.ts';

const https = (host: string | undefined) => (host ? `https://${host}` : undefined);

function build() {
  const url = process.env.DATABASE_URL;
  const secret = process.env.APP_SECRET;
  if (!url) throw new Error('DATABASE_URL is not set.');
  if (!secret || secret.length < 32)
    throw new Error('APP_SECRET must be set to 32 or more random characters.');

  const vercelHosts = [
    https(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    https(process.env.VERCEL_BRANCH_URL),
    https(process.env.VERCEL_URL),
  ].filter((o): o is string => !!o);
  const baseURL = process.env.PUBLIC_URL ?? vercelHosts[0] ?? 'http://localhost:3000';
  const trustedOrigins = process.env.TRUSTED_ORIGINS?.split(',') ?? [baseURL, ...vercelHosts];
  // Without it nobody can create customer accounts (public sign-up is closed).
  const ownerEmails = parseOwnerEmails(process.env.OWNER_EMAILS);

  return openDatabase({ url }).then(({ db }) =>
    createApp({
      db,
      folders: customerFolders(db),
      secret,
      ownerEmails,
      trustedOrigins,
      accountAuth: createAccountAuth(db, { secret, baseURL, trustedOrigins, ownerEmails }),
      secureCookies: baseURL.startsWith('https://'),
    }),
  );
}

// Opened on the first request and reused while the function instance stays warm.
let app: ReturnType<typeof build> | undefined;

const entry = new Hono();
entry.all('*', async (c) => {
  app ??= build().catch((e: unknown) => {
    app = undefined;
    throw e;
  });
  return (await app).fetch(c.req.raw);
});

export default entry;
