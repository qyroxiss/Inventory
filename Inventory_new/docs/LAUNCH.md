# Launch checklist

Status as of 2026-11-15. This file covers what was checked without real customer data, and what must be set up on the live site before customers use it.

## Checked (no real data needed)

| Check | How | Result |
|---|---|---|
| Reports against a hand-worked book | `packages/services/test/sample-book.test.ts`: a month of trading (purchases intra/inter-state, sale with discount, walk-in cash sale, receipt, payment, both returns, journal) worked out by hand first | Stock, P&L, Trial Balance, Balance Sheet, GSTR-3B and Outstanding all match |
| Backup → restore | Same file: the restored company gives identical reports | Pass |
| Real Postgres 16 | Every services and API test run with `QI_TEST_PG_URL` (below) | 197 + 32 pass |
| Many users at once | `packages/services/test/concurrency.test.ts` on Postgres | Pass. It first found 4 faults: lost saves, overselling, raw errors. Fixed by a per-book lock (`services/src/lock.ts`) |
| Whole app in a browser | `tools/e2e` on Postgres: owner sign-up → company → book login → masters → purchase → sale → reports | 10/10 steps, no page errors |
| Health check for a monitor | `GET /api/health` asks the database | 200 `{ok:true}`, or 503 when the database is down |

### Running the tests on Postgres

```sh
docker run -d --name qi-pg-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=qi -p 55432:5432 postgres:16-alpine
# from packages/services, then again from apps/api (use an empty database for apps/api):
QI_TEST_PG_URL=postgres://postgres:test@localhost:55432/qi npx vitest run --fileParallelism=false
```

The services suites share one database, so they must run one file at a time. Give each API test file its own empty database: most of them expect no accounts to exist yet.

On the live server (customer folders, backups, updates) see [VPS.md](VPS.md).

## Security review (2026-11-15)

The review found no route that lets one customer reach another's data. Its findings and what was done:

| Finding | Status |
|---|---|
| The first sign-up with an owner email gets the Owner Panel | Settled on the live site: the owner account exists. On any new deployment, sign the owner up before sharing the address |
| Without `APP_SECRET`, server.ts used a known development secret | Fixed. It refuses to start against a real database without a secret of 32+ characters. vercel.ts does the same |
| A restored backup could hold a hash asking for billions of PBKDF2 rounds | Fixed: refused at once |
| The book cookie's company wasn't checked against the year | Fixed in `liveBookUser` |
| No request size limit | Fixed: 2 MB, or 50 MB for imports |
| Account sign-in rate limit only in production, and per server | Fixed. Always on and kept in the database (`auth_rate_limit`): 3 sign-in tries per 10 s per address |
| Book user names could be guessed from response time | Fixed: unknown names are checked against a dummy hash |
| Changes posted from another site relied only on SameSite cookies | Fixed: a POST, PUT or DELETE to /api/* from a foreign Origin gets 403 |
| A signed-in account can edit or delete its own companies without a book role | By design: the account login is the customer's own, and staff work through book users |
| The book cookie never expires; a password reset doesn't end the user's open sessions | Open (low) |
| Backups carry book users' password hashes | Open (low): keep backup files private |
| Secure cookies on a VPS depend on `PUBLIC_URL` being https | Open (low): set `PUBLIC_URL` |

## To set up on the live site (owner)

1. **Environment on Vercel** (Production):
   - `DATABASE_URL`
   - `APP_SECRET`: 32 or more random characters, never the development one
   - `OWNER_EMAILS`

   Redeploy after any change.
2. **Backups.** Two layers:
   - **Neon point-in-time restore.** Check the plan's history window in the Neon console. Do one practice restore into a branch, and confirm the app works against it.
   - **The app's own backup.** Tools → Backup Data downloads a company as a file, and restores it. Ask each customer, or do it yourself, at least monthly.
3. **Monitoring.** Make a free UptimeRobot (or similar) HTTP monitor on `https://<site>/api/health`. It is down when the status isn't 200. Send alerts to your email or phone.
4. **Domain.** Add `inventory.qyroxis.com` in Vercel → Domains, and set the DNS record it shows. Then set `PUBLIC_URL` to that address, and `TRUSTED_ORIGINS` to it if you use more than one address.
5. **First customer.** Owner Panel → New Account. Give them the email and password, and set Valid Till if the plan is time-limited.

## Still open

- **Real MDA data.** Import at least one real customer's MDA files, and check that the Trial Balance matches the old software. This needs a customer's data.
- **Account login rate limit across servers.** The book-login lockout is kept in each server's memory, so on Vercel each instance counts on its own. The account login relies on better-auth's own limits.
- **Not built yet.** Stock Item barcode, cess and reorder levels. The desktop (offline) and mobile apps are later phases.
