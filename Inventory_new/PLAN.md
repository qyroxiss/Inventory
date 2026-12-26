# New Project: Inventory for food and dairy dealers

Status: **plan only, waiting for approval** (2026-12-21). No code has been written.

> **Update 2026-12-21:** the direction is now one platform for all industries; see
> [INDUSTRY-PLATFORM.md](INDUSTRY-PLATFORM.md). This file becomes the content of the
> **Food & Dairy pack** (step P7 there), and question 1 in §6 is settled: one codebase.
>
> **Update 2026-12-21 (sample bills):** see [INVOICE-STUDY.md](INVOICE-STUDY.md). The first
> customer is **Shri Durga Enterprises, Unnao** (a distributor). The ghee brand is **MADHURDHAN**
> (Shiva Milk Foods). Carton ↔ piece and Free Qty are now the top priority.

**Target customers:** distributors of eatables and dairy, starting with **Madhusudan** dealers
(milk, dahi, paneer, ghee, butter, lassi, chaach, sweets). Also kirana wholesalers, biscuit and
snacks distributors, and FMCG stockists.

**Starting point:** the current tyre-dealer app (`Inventory/`). About 80% of it can be used
unchanged: masters, vouchers, GST, bills, reports, Owner Panel, printing, users and years. The
work is in the parts that are specific to the trade.

---

## 1. How to build it: one codebase or a copy?

| Option | What it means | Good | Bad |
|---|---|---|---|
| **A. One codebase, a "Business Type" setting** (recommended) | A company is created as *Tyre* or *Food & Dairy*. Each type turns its own features on: Serial No. + Tyre Claim for tyres; Batch/Expiry + Crates + Schemes for dairy. | Every fix (GST, printing, reports, security) reaches both products at once. One server, one Owner Panel, one login site. | Screens need careful on/off switches. |
| B. Copy `Inventory/` into `New Project/` | Two separate apps from today onward. | Quickest start, with no risk to tyre customers. | Every bug fix has to be made twice. After a few months the copies drift apart and maintenance costs double. |

The recommendation is **A**. The tyre features are already behind a Tools switch (Serial No.), so
the pattern already exists. The `New Project/` folder then holds this plan, the design notes and
the branding, not a second copy of the code.

---

## 2. What changes for a food and dairy dealer

### 2.1 Must have (the trade cannot work without these)

1. **Batch No. + Mfg. Date + Expiry Date** take the place of serial numbers.
   - Enter them on Purchase and Opening Stock, one batch per line (not one per piece).
   - Sales pick the batch that expires first (**FEFO**); the user can change the pick.
   - Bills print the batch and expiry.
   - Reports: **Near Expiry** (e.g. within 3 or 7 days), **Expired Stock**, **Batch-wise Stock**.
   - Expired stock is written off through the Stock Journal, and its value is posted to a
     "Damage / Expiry Loss" ledger.
2. **Two units with conversion.** For example 1 Crate = 12 pouches, 1 Case = 24 cups, or
   1 Tin = 15 kg ghee. The `altUnit`/`convFactor` columns already exist in `stock_items`; they
   need to be shown on the bills ("2 Crate 5 Pcs"), and stock should be shown in both units.
3. **Decimal quantities and weight items.** Paneer, khoa and loose ghee are sold by kg, so
   quantities need 3 decimals. The database already allows this, but the screens must stop
   rounding.
4. **MRP on the bill + rate worked out from MRP.** The rate is MRP less the retailer margin %,
   and it includes GST, so the app works back to the taxable value. `mrp` already exists on the
   item.
5. **GST rates for dairy.** Fresh milk, curd, lassi, buttermilk, paneer and UHT milk are mostly
   **Nil / Exempt**. Ghee, butter, cheese, flavoured milk, ice cream and sweets carry GST. Mixed
   bills (exempt and taxable on the same bill) must split correctly in GSTR-1, which separates
   nil, exempt and non-GST supplies. *Rates change. They stay editable on the item, never
   hard-coded, and must be checked against the current GST notification before launch.*
6. **Market returns: damaged, leaked or expired goods.** Retailers return spoiled packs every
   day. Each return records a reason (Leakage / Expired / Damaged / Short) and does not go back
   into saleable stock.
7. **Company claim register.** This reuses the idea behind **Tyre Claim**. The dealer claims
   from Madhusudan for expired or leaked goods and for scheme amounts. A claim stays **Pending**
   until the company settles it with a credit note or replacement stock. This is the same
   workflow as tyres with different columns.

### 2.2 Should have (what makes it better than Tally or Marg for this trade)

8. **Crate / Can (returnable) register.** Milk moves in crates and cans that belong to the
   company. The app tracks crates given to and received from each retailer, the balance per
   party, and crates owed to the company. This is a big daily problem for dairy dealers, and few
   programs handle it.
9. **Route / Beat and Salesman.** Every retailer belongs to a route. Reports show route-wise
   sales, collection and outstanding. The route is printed on a **loading sheet** (total items
   to load on each van).
10. **Daily standing orders.** A retailer takes the same milk every morning. The app saves a
    standard order and makes the day's bills with one click; the dealer only edits the changes.
11. **Schemes and free goods.** For example "Buy 10 get 1 free". Free quantity is a separate
    column on the bill, takes stock out at zero value, and feeds the company scheme claim.
12. **Rate lists by customer type.** Retailer, Wholesaler, HoReCa (hotels and sweet shops) and
    Institution, each with its own rate. The rate fills in from the party.
13. **Credit limit and daily collection.** The app warns when a retailer crosses the limit. A
    **Collection sheet** per route lists who owes what for the salesman to collect.
14. ~~**Barcode scanning on Sales.**~~ Built on 26 Dec 2026, for sales and purchases in every industry
    (docs/LOGIC-SPEC.md §10.1).
15. **Reorder / low-stock alert.** `reorderLevel` exists and needs a dashboard tile and a report.

### 2.3 Later (after launch)

16. Salesman order-booking on mobile (Phase 8 mobile app), so orders reach the office.
17. Delivery challan to bill (deliver in the morning, bill at the end of the week or month).
18. Monthly bill per milk customer from daily deliveries (milkman-style).
19. E-way bill / e-invoice JSON export (only for dealers above the turnover limit).
20. Cold-storage godown temperature notes and FSSAI licence no. on the bill.

---

## 3. What stays exactly as it is

Masters (Group, Ledger, Stock Group/Item, Godown, Unit), all vouchers, Purchase/Sales/Returns,
Stock Journal, GST reports, Trial Balance, Ledger Statement, Outstanding, printing, PDF/WhatsApp
share, users and roles, years, backup, the Owner Panel (plans, renewals, logins) and hosting.

## 4. What gets hidden for a Food & Dairy company

Serial No. (Tools switch off), Tyre Claim (replaced by Company Claim), Tyre Reports.

---

## 5. Proposed order of work (one step at a time, each approved before starting)

| Step | Work | Depends on |
|---|---|---|
| 0 | **This plan approved** + the decisions in §6 | – |
| 1 | Business Type on Company Creation; tyre features hidden for Food & Dairy; Owner Panel shows the type | 0 |
| 2 | Batch No. / Mfg / Expiry on Purchase, Opening Stock, Sales (FEFO), Returns, print | 1 |
| 3 | Near Expiry / Expired / Batch-wise Stock reports + expiry write-off | 2 |
| 4 | Two units on bills and stock; 3-decimal weight items; MRP and margin rate | 1 |
| 5 | Market Return reasons + Company Claim register (from Tyre Claim) | 2 |
| 6 | Crate / Can register | 1 |
| 7 | Route / Beat / Salesman + Loading Sheet + Collection Sheet | 1 |
| 8 | Schemes / free qty, rate lists by party type, credit limit warning | 4 |
| 9 | Standing daily orders | 7, 8 |
| 10 | Barcode on Sales, reorder alert, dashboard tiles for dairy | 1 |
| 11 | Branding / name, sample dairy company, launch checks | all |

Steps 1–5 make a sellable first version. Steps 6–9 are what make the product stand out.

---

## 6. Decisions needed from you

1. **One codebase with a Business Type (recommended), or a separate copy?**
2. **Product name and branding** for the dairy version (or the same name with a "Food & Dairy" edition).
3. **Which "must have" and "should have" items to keep**: cross out any you don't want.
4. **A real Madhusudan dealer to talk to.** Their paper registers (crate book, claim register,
   route sheet), like the tyre claim register, would set the exact columns.
5. **Expiry pick:** automatic FEFO with the option to change it (recommended), or always manual?
6. **Pricing / plans** in the Owner Panel: same plans as tyres, or separate ones?
