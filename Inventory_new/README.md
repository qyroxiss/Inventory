# Qyroxis Inventory: Food & Dairy version

The working software for the industry versions, and the plans behind it. It is the Qyroxis Inventory
app with one addition: **each customer account has an industry**, chosen in the Owner Panel.

- **One sign-in page for everyone.** The customer's industry decides which screens open after it.
- **Tyre** customers see the app exactly as it was. **Food & Dairy** customers see the approved
  Food & Dairy design.
- **Every option and business rule is the same for both**, until a customer asks for a change.

| File | What it is |
|---|---|
| [CHAT-CONTEXT.md](CHAT-CONTEXT.md) | All context from the Claude chats: rules, decisions, timeline and status. Read this first. |
| [design/food-dairy/](design/food-dairy/README.md) | The approved Food & Dairy design, and how the app follows it |
| [INDUSTRY-PLATFORM.md](INDUSTRY-PLATFORM.md) | The platform plan: feature modules → industry packs → customer profile (steps P1–P8) |
| [PLAN.md](PLAN.md) | Food & Dairy pack: features to add when the customer asks |
| [INVOICE-STUDY.md](INVOICE-STUDY.md) | What the two sample supplier bills show, and the gaps against the app |
| `*.pdf` | Sample purchase bills from the first prospect. **Customer documents: never commit them.** |

## How the two looks work

| Part | Where |
|---|---|
| The list of industries | `packages/core/src/industry.ts` |
| The customer's industry (column, Owner Panel, activity log) | `packages/db/migrations/0021_*.sql`, `packages/services/src/owner.ts`, `apps/web/src/components/IndustrySelect.tsx` |
| Which look opens | `apps/web/src/industry.tsx`; `router.tsx` pairs the screens with `byIndustry(usual, food)` |
| What a bill does, **shared by both looks** | `apps/web/src/screens/transactions/salesBill.tsx`, `purchaseBill.tsx`; dashboard figures in `screens/main/useDashboard.ts` |
| What a voucher does, **shared by both looks** | `apps/web/src/screens/vouchers/cashBank.tsx`, `journal.tsx`, `note.tsx` |
| The frame, menu, Dashboard, section pages, phone design and second sign-in page, **shared by both looks** | `apps/web/src/food/` (named after the look it was made for): `FoodFrame.tsx`, `FoodDashboard.tsx`, `FoodSection.tsx`, `ShopFront.tsx`, `phone.tsx`, `food.css`, `phone.css`, `books.css` |
| What is different in it for each industry: name, words, icons, drawings, shop | `apps/web/src/trade/trade.tsx` (`useTrade()`), `trade/tyreArt.tsx`, `food/words.ts`, `food/icons.ts`, `food/art.tsx` |
| Food & Dairy only: its bills, vouchers, Delete in the lists, Damage Claim | `apps/web/src/food/`, `screens/transactions/claimWords.ts` |

A rule changed in the shared files changes both looks. To change something for one industry only, test
`useIndustry()` at that point, and check the same rule on the server.

## The app's own documents

| Doc                                                                    | What it's for                                                                                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)                           | Stack, monorepo layout, layers, tenancy, and how one codebase becomes three products                                                                                  |
| [docs/LOGIC-SPEC.md](docs/LOGIC-SPEC.md)                               | Every business rule ported from MDA-Inventory: GST maths, posting, numbering, masters, messages, keyboard behaviour, and the quirk register (everything ported as is) |
| [docs/WORKFLOW.md](docs/WORKFLOW.md)                                   | Phased build plan (0–9) with gates, the per-feature loop, and dev rules                                                                                               |
| [docs/decisions.md](docs/decisions.md)                                 | Architecture decisions; the ones marked "Proposed" need sign-off                                                                                                      |
| [docs/VPS.md](docs/VPS.md) | The live server: a folder for every customer, backups, restoring one customer, updates |
| [docs/design/AUTH-SCREENS.md](docs/design/AUTH-SCREENS.md)             | The approved login designs (S3, A6) and how to change them                                                                                                            |
| [docs/design/MASTERS-SCREENS.md](docs/design/MASTERS-SCREENS.md)       | The approved New Company and Manage Years designs (M1, M2)                                                                                                            |
| [docs/design/MAIN-SCREEN.md](docs/design/MAIN-SCREEN.md)               | The approved main screen design (D1 · Ledger Desk)                                                                                                                    |
| [docs/design/ACCOUNTING-MASTERS.md](docs/design/ACCOUNTING-MASTERS.md) | Group Master, Sub Group Master and Ledger Creation, built directly from spec, and their quirks (Q-16, Q-18, and more)                                                 |

**Status:** Phase 0 done. All login screens are built from the approved designs:

- account sign-in (S3, web only)
- Company & Year Setup with the book login (A6)
- the forced password change
- New Company (M1) and Manage Years (M2)
- the main screen (D1 · Ledger Desk): sidebar, section pages, Quick find and a one-screen dashboard. Its figures show no activity until the stock, sales and voucher parts are built.
- Masters › Accounting Masters › **Group Master**, **Sub Group Master** and **Ledger Creation**, including the default 28-group seed every new book gets

## Run it locally

Node 22+ is needed; no database install. If `pnpm` isn't installed, write `npx -y pnpm@10.33.0` in its
place. In PowerShell, in this folder; the first time, run `pnpm install`.

```powershell
# The API (http://localhost:3000, data kept in .data/pglite) and the web app together.
# The email is the software owner's.
$env:OWNER_EMAILS='demo@example.com'; pnpm --parallel --filter @qi/api --filter @qi/web dev
```

Wait for the line `api listening on http://localhost:3000`, then open http://localhost:5173. Stop with
Ctrl+C, which closes the database properly. `http proxy error … ECONNREFUSED` means the web app is
running but the API isn't. On a new computer the database is empty, so:

1. **Create Account** with the owner email above. This is offered only until that account exists.
2. Open **Owner Panel → New Account** and choose the customer's **Industry**.
3. Sign out, sign in as that customer, and create a company.
4. Every new financial year starts with **admin / admin**, and the first login asks for a new password.

Every customer made in the Owner Panel gets a folder of its own inside the one database, named after
them ([docs/VPS.md](docs/VPS.md)).

The computer this was built on already has a small sample book in `.data/pglite` (never committed; every
name and figure in it is made up). All its accounts use the password **password1**:

| Sign in as | To see |
|---|---|
| `food@example.com` | The Food & Dairy look. Open Sample Food Agency, then **admin / secret1** |
| `tyre@example.com` | The Tyre look. Open Sample Tyre House, then **admin / secret1** |
| `demo@example.com` | The Owner Panel, where each customer's industry is chosen |

**To work as the desktop app does** (no account sign-in, account `local`): start the API with `$env:LOCAL_ACCOUNT='1'; pnpm --filter @qi/api dev`. This is for local development only; the server refuses it when `DATABASE_URL` is set.

## Share a review link (temporary)

This gives someone outside your computer a public `https://….trycloudflare.com` link to the app. It works only while these three windows stay open and the computer stays on, and the address changes every time.

```powershell
# 1. Build the app and serve the build on port 4173
pnpm --filter @qi/web build
cd apps/web; pnpm exec vite preview

# 2. In a second window: open the tunnel and note the https://….trycloudflare.com address it prints
cloudflared tunnel --no-autoupdate --url http://localhost:4173

# 3. In a third window, from this folder: start the API with that address allowed and a random secret
$env:TRUSTED_ORIGINS = 'http://localhost:5173,http://localhost:4173,https://PASTE-THE-ADDRESS.trycloudflare.com'
$env:APP_SECRET = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))"
$env:OWNER_EMAILS = 'demo@example.com'
pnpm --filter @qi/api dev
```

Nobody can create an account from the link; you create the accounts in the Owner Panel. Share it only with people you trust. The data is your local test data.
