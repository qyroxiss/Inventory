# End-to-end walk-through

A real browser goes through the whole app on a **fresh** database:
1. The owner signs up.
2. A company is created, which also creates its current year.
3. Book login as admin/admin, then the forced password change.
4. Ledgers, a stock item and a sale type are created.
5. A purchase and a credit sale with 10 % off before tax are saved.
6. The Trial Balance must agree, and Outstanding must show the sale.
7. Tyre dealer features (`tyre-steps.mjs`):
   - A tyre with Serial No. and its opening serial numbers, and a Service item.
   - A purchase whose description lines are the serial numbers.
   - A sale that ticks one serial number.
   - A tyre claim that gives a tyre from stock and receives the company's tyre.
   - Claim Register, Serial No. Status, and the Company Settings tab.
8. Super Admin (`owner-steps.mjs`):
   - Settings: the support contact, a notice and the receipt's heading.
   - A customer account, with its sign-in ready to send, and Activity.
   - A renewal paid in part, the balance that stays due, and the reminder for it.
   - A higher login limit, an extra login and a changed email.
   - Login as customer, where a company is made, and Exit.
   - The customer's side on a phone: help, the notice, My Account and a new password.
   - Payments: a printed receipt, an edit, a delete, and both Excel files.
   - A full backup, a company deleted by name, and the account deleted by name.
   - Two-step login turned on, and signing in with its code.

Before the Super Admin part, `scan-steps.mjs` works like a barcode scanner: a barcode on a stock item, the
search in the item list, a sale and a purchase made by scanning, a new barcode that is asked about once, and the next bill started
by its first scan.

Then `bill-steps.mjs` does the owner's list of 26 Dec 2026: a made-up supplier's bill, printed to a PDF by the
browser itself, is kept with the ledger and read into a purchase (new names asked once); a quantity is typed
in the table; Sale Rate comes from the MRP; MRP shows beside Rate on Purchase and, by its own
choice, on Sales; every GST page gives its JSON and Excel file; and a bank account is reconciled.

With `E2E_LOOK=food` the owner first creates a **Food & Dairy** customer, who signs in on the same page.
Steps 2–7 then run as that customer on the Food & Dairy look, followed by `food-steps.mjs` (its bills,
vouchers and lists), `scan-steps.mjs` and `bill-steps.mjs` instead of step 8.

Both looks go through `frame-steps.mjs`: the shop on the second sign-in page, the Dashboard, the menu,
Quick find and the phone design. On the Tyre look it also checks that Save is in view on every bill and
voucher on a phone.

The steps are in `steps.mjs`, `frame-steps.mjs`, `tyre-steps.mjs`, `food-steps.mjs`, `scan-steps.mjs` and `owner-steps.mjs`. Each prints `ok N` or `not ok N` and stops on the first failure, leaving a screenshot in `shots/`.

## Run it

You need Docker, and Playwright's Chromium under `%LOCALAPPDATA%\ms-playwright`. Otherwise, set `CHROME_PATH` to a Chrome executable.

```sh
# 1. A throwaway Postgres
docker run -d --name qi-pg-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=qi_e2e -p 55432:5432 postgres:16-alpine

# 2. The API against it (from apps/api)
DATABASE_URL=postgres://postgres:test@localhost:55432/qi_e2e OWNER_EMAILS=e2e@example.com \
  PORT=3002 TRUSTED_ORIGINS=http://localhost:5174 APP_SECRET=<any 32+ chars> npx tsx src/server.ts

# 3. The web app (from apps/web)
API_PORT=3002 npx vite --port 5174 --strictPort

# 4. The walk-through (from tools/e2e)
npm install
node flow.mjs
E2E_LOOK=food node flow.mjs   # the Food & Dairy look; needs a fresh database too
```

Without Docker, leave out step 1 and start the API with `PGLITE_DIR=<an empty folder>` in place of
`DATABASE_URL`. Use a new empty folder for each run.

To run it again, start from an empty database:

```sh
docker exec qi-pg-test psql -U postgres -c "drop database qi_e2e with (force);" -c "create database qi_e2e;"
```

Then restart the API, so it applies the migrations.
