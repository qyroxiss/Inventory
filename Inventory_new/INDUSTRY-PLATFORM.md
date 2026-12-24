# One platform, every industry

Status: **plan only, waiting for approval** (2026-12-21). No code has been written.

**The goal:** one inventory software. The Super Admin creates a customer, chooses the customer's
industry, and that customer sees screens, words, fields, reports and business rules made for
their trade. Tyre dealers, dairy dealers and later other trades all run on the same software,
the same server and the same Owner Panel.

**Is it possible?** Yes. The app already does this in a small way: Tools › Company Settings ›
"Billing by Serial No." turns the whole tyre serial-number flow on or off. This plan makes that
idea the rule for every feature and puts the control in the Super Admin's hands.

---

## 1. The idea in one picture

```
 Feature Modules          Industry Packs                 Customer
 (built once, in code)    (presets, set in Owner Panel)  (what they actually get)
 ────────────────────     ───────────────────────────    ─────────────────────────
 Serial No. ─────────┐
 Batch & Expiry ─────┤    TYRE  = Serial + Claim + …  ─►  Sharma Tyres (Tyre pack)
 Claim Register ─────┤
 Two Units ──────────┼─►  FOOD & DAIRY = Batch +      ─►  Gupta Dairy (Food & Dairy
 Crates / Cans ──────┤       Two Units + Crates +           pack + Barcode turned on
 Routes / Salesman ──┤       Routes + Schemes + …           by Super Admin)
 Schemes / Free Qty ─┤
 Rate Lists ─────────┤    GENERAL TRADING = none of  ─►  any other shop
 Barcode ────────────┘       the extras
```

- **Feature Module:** one piece of business logic, built and tested once, for example Batch &
  Expiry with FEFO picking, expiry reports and write-off.
- **Industry Pack:** a saved preset saying which modules are on, what things are called, which
  default masters and GST rates a new company starts with, which bill print layout and which
  dashboard tiles it uses.
- **Customer profile:** the pack chosen for that customer, plus any switches the Super Admin
  changes for that customer only.

**One module serves many industries.** That is what makes this worth doing:

| Module | Used by |
|---|---|
| Serial No. | Tyres, mobiles (IMEI), electronics, appliances, batteries |
| Batch & Expiry | Dairy, food/FMCG, pharma, cosmetics, agro chemicals |
| Claim Register | Tyres (warranty), dairy (expiry/leakage), batteries, electronics |
| Two Units | Dairy (crate/pcs), FMCG (case/pcs), hardware (box/pcs), cement (bag/ton) |
| Routes / Salesman | Dairy, FMCG distributors, beverages |
| Size / Colour variants | Garments, footwear (later) |

Once Serial No. and Batch & Expiry exist, a new industry such as Pharma or Mobile shop is mostly
**set up in the Owner Panel, not programmed**.

---

## 2. What the Super Admin controls

### 2.1 Owner Panel › new tab **Industries**
- A list of packs (Tyre, Food & Dairy, General Trading, …): create, copy, edit.
- For each pack:
  - **Modules:** on/off switches (Serial No., Batch & Expiry, Claim, Crates, Routes, …).
  - **Words:** e.g. "Serial No." → "Tyre No.", "Party" → "Retailer", "Claim" → "Company Claim".
    The standard MDA wording stays the default; a pack changes only what that trade calls
    differently.
  - **Extra fields:** fields without programming, on Stock Item / Ledger / Bill. Tyre: Size,
    Ply, Pattern. Dairy: FSSAI Licence No., Shelf Life (days). Pharma: Drug Licence No.,
    Schedule. They are saved, searchable, and can be printed.
  - **Starting masters:** units (Crate, Can, Kg, Ltr, Pcs), stock groups (Milk, Curd, Ghee…),
    ledgers (Damage / Expiry Loss, Crate Deposit), default GST rate per group.
  - **Print layout:** which columns the bill shows (Batch/Expiry, MRP, Serial No., Free Qty).
  - **Menu and dashboard:** which screens and tiles appear (Near Expiry tile for dairy, Pending
    Claims tile for tyres).

### 2.2 Owner Panel › customer window › new section **Industry & Features**
- Choose the customer's pack.
- Turn single modules on or off **for that customer only** (e.g. this dairy also wants
  Barcode).
- See which modules the customer actually uses.

### 2.3 What the customer's own Admin can do
Inside what the Super Admin allowed, the customer's Admin can switch a module off in Tools ›
Company Settings, as "Billing by Serial No." works today. They can **never** turn on something
the Super Admin did not give.

---

## 3. Rules that keep it safe

1. **Server-side, not just hidden buttons.** When a module is off, the server also refuses its
   requests. Hiding a menu is not enough.
2. **Turning off never deletes data.** If a module is switched off, its data stays and comes
   back when it is switched on, like the Serial No. rule today.
3. **One database design for all.** Every module's tables exist for everyone and stay empty
   where unused. Since 24 Dec 2026 each new **customer** has their own folder in the database with that
   same design, and one update still reaches all of them ([docs/VPS.md](docs/VPS.md)).
4. **Pack changes flow to customers.** If the Super Admin improves the Dairy pack, every dairy
   customer gets it, except the switches set for that customer alone.
5. **Changing a customer's industry** after they have entered data is allowed only by the Super
   Admin, with a warning listing what will be hidden.
6. **Existing tyre customers see no change.** Today's behaviour becomes the "Tyre" pack exactly.

## 4. What it can and cannot do (honest limits)

- **Can be set up without programming:** which features, the words, extra fields, starting
  masters, print columns, menus and dashboard tiles.
- **Needs programming once:** new *business logic* that no module has yet, e.g. FEFO expiry
  picking, crate balances, a pharma Schedule H register. After it is built it becomes a module
  and every pack can use it.
- So each new industry is **mostly configuration plus at most a few new modules**, and gets
  faster with every industry added.

---

## 5. Order of work (one step at a time, each approved before starting)

| Step | Work | Customer-visible result |
|---|---|---|
| P1 | **Module switches in the core**: one list of modules; the server and screens read the switches; today's tyre features move behind them | Nothing changes for tyre customers. This is the foundation. |
| P2 | **Packs + Industries tab** in the Owner Panel; packs "Tyre" and "General Trading"; pack chosen on the customer | Super Admin can create a customer as Tyre or General |
| P3 | **Per-customer switches** in the customer window + customer Admin switch-off in Tools | Exact form for each customer |
| P4 | **Words** (pack renames labels) | Screens speak the customer's trade |
| P5 | **Extra fields** on Item / Ledger / Bill, with print | Trade details without code changes |
| P6 | **Starting masters + print columns + dashboard tiles** per pack | New company is ready for the trade on day one |
| P7 | **Food & Dairy pack**: build its modules from [PLAN.md](PLAN.md) §2 (Batch & Expiry first) | First new industry goes live |
| P8+ | Further industries (Pharma, Mobile/Electronics, FMCG, Hardware …) as customers come | Mostly configuration |

P1–P3 give the Super Admin full control. P4–P6 make each industry feel made for that trade.

---

## 6. Decisions needed from you

1. **Industry per customer or per company?** Recommended: per **customer** by default, with the
   Super Admin able to set a different one for a single company (a customer who owns a tyre shop
   *and* a dairy).
2. **May the customer's Admin switch modules off** within what was given (recommended), or only
   the Super Admin?
3. **Different prices per industry or per module?** For example Dairy Premium includes Routes and
   Crates; Basic does not. The current plans (Basic/Standard/Premium) could carry module limits.
4. **Start with P1** (the foundation) once this is approved?

When you share the dairy invoices and registers, they go into the Food & Dairy pack (P7): its
words, extra fields, print columns and starting masters.
