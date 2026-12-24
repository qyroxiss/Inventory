# Project context: everything decided in the Claude chats

Compiled 2026-12-24 from:

- every saved Claude Code session on this project (7 sessions, 10 Oct – 23 Dec 2026);
- Claude's project memory notes, which cover the first sessions (2–9 Oct): those transcripts are
  no longer on disk.

**Read this first** if you are a new developer or a new Claude session joining the project. The
technical detail lives in the other files under `docs/` of the `qyroxiss/Inventory` code repo (every `docs/…` path below is there); this file explains _why_ things are the
way they are and what the owner has asked for.

> Secrets are **not** in this file or anywhere in the repo. Database passwords, `APP_SECRET`,
> the owner email and login passwords live in the server `.env` files and the owner's password
> manager.

---

## 1. What the product is

**Qyroxis Inventory** is a GST billing, inventory and accounting system (Tally-like) for small
Indian traders. It is a TypeScript rebuild of the company's older Flutter + SQLite app
**MDA-Inventory** (folder `../MDA-Inventory`).

- **Stack:** pnpm + Turborepo monorepo.
  - `apps/web`: React, Vite, shadcn/Tailwind.
  - `apps/api`: Hono on Node.
  - `packages/core`: maths (GST, rounding, discount allocation).
  - `packages/services`: business logic.
  - `packages/db`: Drizzle and Postgres, with PGlite locally.
  - `packages/auth`: better-auth.
  - `packages/print`, `packages/contract`, `packages/ui`.
  - `apps/desktop` and `apps/mobile` are placeholders.
- **Standing tech choices** come from `d:\Qyroxis.ai\qyroxis-technical-playbook.md`: self-hosted
  VPS, Postgres (one database per project), better-auth, shadcn UI, a gate checklist per phase,
  and `docs/decisions.md`.
- **Specs:**
  - `docs/LOGIC-SPEC.md`: business logic ported from MDA.
  - `docs/ARCHITECTURE.md`, `docs/WORKFLOW.md`, `docs/decisions.md`.
  - `docs/design/*.md`: one per screen family.
  - `docs/LAUNCH.md`: launch checklist and security review.

## 2. How the owner wants work done (standing rules)

1. **Approval-gated.** Plan first, explain in plain language, build only after an explicit "go
   ahead", and stop after each step. The owner must be able to explain every part to their
   guide.
2. **No commit or push without explicit consent** for that change. Show the diff, then wait.
3. **The app is an upgrade, not a copy of MDA** (since 11 Nov). Every visible option must really
   work. An MDA quirk that leaves something broken is a bug to fix. Hunt for "never saved",
   "decorative" or "quirk kept" code and fix it.
4. **Wording:** labels, titles and buttons follow MDA's words. Only new features get new wording.
5. **Structure first:** build every screen with honest empty states. Never show made-up figures.
6. **UI rules:**
   - no page scroll while space is unused;
   - Back is a bordered button at the top-left;
   - every screen works on phone and tablet (drawer below 1024 px, one column below 768 px);
   - fields are bordered boxes (`field-box`), never underlines;
   - messages are a centred popup, not a corner toast;
   - the default screen (dashboard) fits one screen with no scrolling.
7. **Ship unbranded:** no MDA or Qyroxis names in the app. Branding comes at the end through one
   config file.
8. **Dates are dd-MM-yyyy everywhere.** Amounts have 2 decimals and quantities 3; the Admin can
   change both in Company Settings.
9. **Language:** the owner often writes in Hinglish; reply in the same style.
10. **Never commit** `Ganga Jute Spinning P Ltd.pdf` (a customer's bill used as a print sample),
    customer invoices, `CREDENTIALS.local.md` or any `.env` file.

## 3. Timeline of what was asked and built

### October 2026: foundation and core screens

- **2 Oct:** plan docs written. Phase 0 (core, db, services, API, web foundation) done.
- **3 Oct:**
  - Login designs went through rounds A1–A6. **A6 was approved**: a company index with search,
    an A–Z bar, and New Company / Manage Years buttons. The user rejected "recently opened".
  - Account sign-in screen S3 "Quiet".
  - Company Creation (M1) and Manage Company Years (M2).
  - Main screen **D1 "Ledger Desk"** with a left sidebar.
  - UI scale set to 0.85.
  - Review link: first a Cloudflare tunnel, then **Vercel + Neon Postgres** (repo pushed to
    `qyroxiss/Inventory`).
- **4 Oct:**
  - Group Master, Sub Group Master and Ledger Creation, with a reusable `SearchSelect`
    type-ahead.
  - Rule: no push without consent.
  - Phone and tablet layout rules after the live site broke on a phone.
- Inventory masters, vouchers, transactions, reports and GST reports followed (see
  `docs/design/`).
- **10–11 Oct:**
  - dd-MM-yyyy dates; printing everywhere.
  - IGST vs CGST + SGST from the company's state and the party's state.
  - Purchase Invoice header: Location moved up; Order/Goods-Rec/Transporter fields moved into an
    **"Other Details…" popup**; a **State box + GST box** beside the party (Purchase and Sales).
  - Reset after save only on the relevant pages; type-ahead suggestions; auto-fill (GSTIN →
    State + PAN, last rates, etc.).
- **25 Oct:**
  - Sales and Purchase invoice printing.
  - **Freight** box after IGST, added to Net with no GST.
  - Disc % ↔ Disc Amount fill each other; Item Code box shows the code only.
  - **4-line Description** per purchase line.
  - Decision: **finish the web version first**, then desktop and then mobile.

### November 2026: completeness, Owner Panel, launch readiness

- **9 Nov:**
  - Purchase State box is read-only (from the supplier); Enter moves to the next field.
  - Name-first or Code-first item entry (a Company Settings choice).
  - Required-field checks; a print page-layout setting (A4/A5/Letter/Legal, portrait or
    landscape).
  - The bill format follows the Ganga Jute sample (Tally-style GST invoice).
  - Sales Invoice "Other Details" (Mobile → GST No.).
  - **Purchase Return and Sales Return** pages.
- **10 Nov:**
  - "New" buttons beside every ledger and item picker open Ledger Creation or Stock Item and
    come back to the same place.
  - Reports split into **Inventory Reports** (Stock Summary, Sales Register, Purchase Register)
    and **Accounting Reports**.
  - Opening Stock and Opening Rate on Stock Item.
- **11 Nov:**
  - **Stock Register** (from/to dates, single/multi/all items, opening and closing,
    ledger-style running balance).
  - Cash payment and receipt hide the Cheque field.
  - Print export to PDF, Word and Excel.
  - The "everything must work" review. The user: "Don't compare it with the MDA… ensure that
    the options we have made here should work."
- **12 Nov:**
  - **WhatsApp share**: the bill PDF goes to the system share sheet, so the user picks WhatsApp,
    then the contact.
  - **Role Permissions:** the Admin chooses which pages each role and user sees.
  - Year-end carry-forward.
  - Multi-ledger **Ledger Statement** (all parties, all ledgers, or chosen ones).
  - **Trial Balance** with opening balance, between dates, and group-wise.
- **13 Nov:**
  - **Owner Panel**: the software owner creates customer accounts; public sign-up is closed;
    the owner is set by the `OWNER_EMAILS` setting; no delete, only block.
  - Bills show only the GST columns that apply (IGST, or CGST + SGST).
  - Sales State read-only.
- **14 Nov:**
  - The user was upset that MDA gaps remained (for example a fake Sales Executive list), so
    almost all quirks were fixed.
  - The owner decided: the bill discount comes off **before** GST; walk-in cash sales may use a
    typed customer name; users are copied to each new year.
- **15 Nov:** launch readiness without real data:
  - a hand-worked sample book test;
  - backup and restore checked;
  - tests on real Postgres;
  - a per-book lock against simultaneous saves;
  - an end-to-end browser test;
  - `/api/health`;
  - a security review (see `docs/LAUNCH.md`).

### Late Nov to early Dec 2026: tyre dealers and Super Admin

- **30 Nov:** "Abhi hume ye software sirf tyre walo ko bechna hai": sold only to tyre dealers for
  now.
- **2 Dec:** built:
  - **Serial No. per piece** (opening stock, purchase, sale pick list, returns, stock journal,
    print), with the Tools switch "Billing by Serial No." (on by default; turning it off needs
    the unsold serials deleted first);
  - **Service items** (billed with GST, never in stock);
  - **Tyre Claim register**: the old bill's number, date and scan; the replacement tyre goes out
    as a linked sale, and the customer pays the claim amount plus a service charge; the
    company's settlement tyre comes into stock;
  - Claim Register and Serial No. Status reports.
- **2 Dec, Super Admin** (an upgrade of the Owner Panel). Owner decisions:
  - only one Super Admin;
  - login-as-customer: yes;
  - plans (Basic/Standard/Premium) with editable limits;
  - expiry closes the login at once;
  - the Super Admin sets how many logins each customer gets;
  - payments are entered by hand, with no gateway.

  Built: activity log, TOTP two-step login, plans, renewals, payments, dashboard, force logout,
  block, archive, backups per company, and a 7-day expiry warning.

- **3 Dec:**
  - The serial entry became **one Serial No. box that opens a popup** (the user's own idea): typed
    boxes on a purchase, a tick list of stock on a sale. The inline boxes were dropped because
    they shrank the item table.
  - Add refuses a line while a serial is missing.
  - Returns show Purchased/Sold and Left.
  - A "Print Serial No." option on the print preview.
  - **Allow Negative Stock** (off by default): Add and Save refuse lines beyond the stock in
    hand.
- **3 Dec, research:** improvement pointers for tyre-dealer software (market research by a
  sub-agent).
- **5 Dec:**
  - Transaction pages made less congested after complaints, using the UI/UX skills.
  - Request: the item table under the entry row shows the **latest line first, with room for at
    least 3 lines**. It was built and is committed with this context file.

### December 2026: move to our own VPS

- **5–7 Dec:** moved from Vercel + Neon to the company's **own VPS** (Ubuntu 24.04, CloudPanel,
  Docker Postgres 17, PM2), at **https://inventory.qyroxis.com** (DNS on GoDaddy).
  - Branch `vps-migration`: the Node server also serves the built website.
  - The data (including the MDA Software and OM Tyres companies) was copied from Neon with
    `pg_dump --data-only`. The empty demo companies were discussed; the user said to keep them.
  - Server details and follow-ups are in the owner's private copy of this file.
- **21 Dec:** the owner said Tauri is installed and the **desktop app will be Tauri** (wrapping
  the web app), replacing the Flutter app. That work was interrupted and not started.

### 21–23 Dec 2026: industry platform and food and dairy

- The owner asked for a version for **eatables / dairy dealers**, then widened it: **one
  platform where the Super Admin creates a customer, picks the industry, and the screens,
  words, fields and business rules change for that trade.** Answer: possible. Plan:
  **feature modules → industry packs → customer profile**, with today's tyre features becoming
  the "Tyre" pack unchanged.
- First prospect: **Shri Durga Enterprises, Purwa, Unnao** (a distributor). Their two purchase
  bills were studied: R.L. Associates (FunFoods packaged food) and Shiva Milk Foods (**MADHURDHAN**
  desi ghee in cartons), both at 5% GST. There are 17 gaps; the top ones are carton ↔ piece,
  Free Qty, Batch/Expiry, MRP, and rate including tax.
- Plans: [INDUSTRY-PLATFORM.md](INDUSTRY-PLATFORM.md), `PLAN.md` and `INVOICE-STUDY.md`.

### 24 Dec 2026: Food & Dairy design

- The owner wants **one login**, with the customer's industry deciding which screens open, and the
  **same options and business logic** as today's app until Shri Durga asks for a change. Design first.
- Four looks were shown and turned down. The approved one uses the Inventory site's own colours and
  fonts, with food and dairy drawings, plain-word lines and a three-step bill. Dashboard and Sales
  Invoice are approved, for computer and phone.
- Everything needed to continue is in [design/food-dairy/README.md](design/food-dairy/README.md).
- The same day the owner said to **start building**: "Keep all the options logic like the inventory
  software with the latest design we have made for the new Inventory." Built in `Inventory_new/` as one
  app with an industry on each customer account. How it is arranged: [README.md](README.md).
- **A folder for every customer** (24 Dec): the owner wants each customer's data cut off from every other
  account's. Separate databases were built first; the owner then chose **one database,
  `qyroxis_inventory`, with a folder inside it named after each company they create**, holding all its
  data. Built and tested on Postgres 17 for every new account, whatever its industry; accounts made
  before stay in the main folder (`public`). The website-serving code from `vps-migration` was brought
  into `Inventory_new/` at the same time. Running it: [docs/VPS.md](docs/VPS.md).

## 4. Where things stand (24 Dec 2026)

| Area                                                                                                                  | Status                                                                                                |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Web app (masters, vouchers, transactions, returns, reports, GST reports, print/export/WhatsApp, roles, years, backup) | Built and on `main`                                                                                   |
| Tyre features (serials, claim, negative-stock check)                                                                  | Built and on `main`                                                                                   |
| Owner Panel / Super Admin                                                                                             | Built and on `main`                                                                                   |
| Hosting                                                                                                               | Live on our VPS from branch `vps-migration` (1 commit ahead of `main`)                                |
| Desktop (Tauri)                                                                                                       | Decided, not started                                                                                  |
| Mobile app                                                                                                            | Not started                                                                                           |
| Industry platform (P1–P8)                                                                                             | Planned; waiting on the owner's 3 decisions                                                           |
| Food & Dairy look                                                                                                     | Built in `Inventory_new/`: frame, menu, Dashboard, Sales Invoice and Purchase Invoice. The other screens work inside the new frame with today's layout. Not on the live site |
| Food & Dairy features                                                                                                  | Planned; waiting on more customer info (their sales bill, item list, how they sell, current software) |

### Open questions for the owner

1. ~~Is the industry set per customer or per company?~~ Per customer (24 Dec).
2. May the customer's Admin switch modules off within what was given?
3. Pricing by industry, or by module?
4. ~~Merge `vps-migration` into `main`?~~ Its code is in `Inventory_new/` since 24 Dec.
5. Is it OK to start P1 (module switches)?

### Open items carried from earlier

- Stock Item barcode, cess and reorder levels are not used on bills yet (quirk Q-20).
- `docs/LAUNCH.md` lists the open low-severity security items.
- Off-box backups (B2/R2) and an uptime monitor on `/api/health` (Uptime Kuma runs on the VPS).
- Pre-launch account clean-up on the live server: see the owner's private copy of this file.

## 5. Running it locally

See [README.md](README.md). The local database is PGlite in `.data/pglite`.

- On Windows, ReadOnly folder attributes used to break PGlite; `packages/db/src/client.ts` now
  clears them.
- Stop the API cleanly with `POST http://127.0.0.1:<port>/__dev/stop`.
- If port 3000 belongs to another program, use `PORT=3001` and `API_PORT=3001`.
- The Owner Panel needs `OWNER_EMAILS` set when starting the API.
