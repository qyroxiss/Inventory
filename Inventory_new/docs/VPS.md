# The live server (VPS): customer folders, updates and backups

The app and Postgres 17 (in Docker) run on the same VPS. `POSTGRES_CONTAINER` and `APP_DB_USER` below stand
for the real names, which are in the owner's private copy of this file. Never put a password or the `.env`
file in this file or in a chat.

## Which data is where

Everything is in the one database `qyroxis_inventory`. Inside it every customer has a folder (Postgres
calls it a **schema**), named after the name given in **Owner Panel → New Account**:

```
qyroxis_inventory
├── public                    logins, plans, payments, Activity; and the companies of customers
│                             made before 24-12-2026
├── shri_durga_enterprises    that customer's companies, years, bills, stock, ledgers, users, logs
└── gupta_tyres               the next customer's
```

- The folder is made by the app with the account. If it can't be made, no account is made. The server
  needs no extra setting for this.
- Names use small letters, digits and `_`. A second customer with the same name gets `_2`. Renaming a
  customer later doesn't rename the folder. The Owner Panel shows it: open the customer, then
  **Companies**.
- A customer with several companies has them all in the one folder.
- Every folder has the same tables. The login and plan tables (`auth_…`, `owner_…`) in a customer's folder
  are not used; the real ones are in `public`.
- When the app starts it brings every folder up to date. One that fails is written to the log, and only
  that customer is affected: they see "data can not be opened right now".
- Archiving a customer keeps their folder. **Delete Account** in the Owner Panel removes it for good, with
  everything in it; only a backup brings it back. The app also removes an empty folder it has just made for an
  account that then failed.

To see the folders, use pgAdmin (`qyroxis_inventory` → Schemas), or:

```bash
sudo docker exec POSTGRES_CONTAINER psql -U postgres -d qyroxis_inventory -c '\dn'
sudo docker exec POSTGRES_CONTAINER psql -U postgres -d qyroxis_inventory -c 'select comp_name from shri_durga_enterprises.companies'
```

## Back up

One backup of `qyroxis_inventory` has every customer in it. Take one before every update, and keep copies
off this server too:

```bash
umask 077; mkdir -p ~/inventory-backups
sudo docker exec POSTGRES_CONTAINER pg_dump -U postgres -Fc qyroxis_inventory > ~/inventory-backups/$(date +%F-%H%M).dump
ls -lh ~/inventory-backups
```

## Restore one customer, leaving the others alone

The folder in use is renamed and kept until you have checked the result; the backup's copy takes its place.

```bash
C=shri_durga_enterprises                             # the customer's folder
FILE=~/inventory-backups/2026-12-24-2300.dump
sudo docker exec POSTGRES_CONTAINER psql -U postgres -d qyroxis_inventory -c "alter schema $C rename to ${C}_before_restore" -c "create schema $C authorization APP_DB_USER"
sudo docker exec -i POSTGRES_CONTAINER pg_restore -U postgres --no-owner --role=APP_DB_USER -n $C -d qyroxis_inventory < "$FILE"
sudo docker exec POSTGRES_CONTAINER psql -U postgres -d qyroxis_inventory -c "select comp_name from $C.companies"
```

The last line must list the customer's companies. If it doesn't, the restore did not work: stop, and don't
restart the app. (Only `pg_restore` gets `-i`: with it, the other commands would swallow the lines pasted
after them.)

Then restart the app, which brings the restored folder up to date.

## Update the app

`ecosystem.config.cjs` (PM2) and `.env.example` are in this folder; the real `.env` sits next to them on the
server. The app now lives in the `Inventory_new/` folder of the repository, so on the first update:

1. Back up (above).
2. Get the new version, and copy the server's `.env` into `Inventory_new/`.
3. In that `.env`, change `WEB_DIST` to the new folder's `apps/web/dist`.
4. In `Inventory_new/`: `pnpm install --frozen-lockfile`, then `pnpm --filter @qi/web build`.
5. Start it with PM2 from `Inventory_new/`, then check `/api/health` and the start of the log.
6. Create a test customer, see its folder appear, and archive it.

The server's exact commands (site user, PM2 process) are still to be confirmed on the server.

## The owner's password is forgotten

It can only be reset on the server. The sign-in page has no "Forgot password?" on purpose (owner, 2026-12-27).

## Is the update live?

Owner Panel › Settings › Version shows the version of the website and of the server. They must be the same: if
the server's is older, the app was not restarted; if the website's is older, it was not built.

## Limits

Each customer in use holds up to 5 connections, closed again after 10 seconds without work. Postgres
allows 100 in all by default. Dozens of customers are fine. Before there
are more than about 100, raise `max_connections` and `max_locks_per_transaction` (a backup locks every
table of every folder at once).
