# What the two sample invoices tell us

Studied 2026-12-21. The two bills (kept by the owner, not in this repository):
- `SRI DURGA 21ASDInvoice.PDF`: **R.L. Associates, Kanpur → Shri Durga Enterprises**, bill A001074,
  21-12-2026. 20 lines of packaged food (FunFoods cakes, brownies, spreads, mayonnaise, pasta
  sauce, waffles), all **GST 5%**, ₹31,549. Credit sale.
- `Shri Durga Enterprises UNNAO_SF_26-27_02876.pdf`: **Shiva Milk Foods, Ghaziabad → Shri Durga
  Enterprises**, bill SF/26-27/02876, 19-12-2026. **MADHURDHAN Desi Ghee** jars (1 L, 500 ml,
  200 ml, 100 ml) in cartons, **GST 5%**, with e-Invoice (IRN, QR) and e-Way Bill, ₹33,476 after
  an advance of ₹8,200.

**Who the customer is:** **Shri Durga Enterprises, Purwa, Unnao (UP)**, a distributor. Both bills
are **purchases** for them: they buy in cartons from the company or super-stockist and sell to
retailers in pieces.

> The brand on the bill is **MADHURDHAN** (Shiva Milk Foods), not "Madhusudan". The plan files
> use the name on the bill from now on.

---

## 1. Already in the software (no work needed)

| On the sample bills | In our app |
|---|---|
| CGST + SGST (same state, UP 09) / IGST | Yes, decided by state |
| HSN per line + HSN/SAC tax summary on print | Yes |
| Bill layout of Shiva Milk Foods (Tally style: Consignee/Buyer, Despatch, Rate Incl. of Tax, amount in words, tax in words, signatory) | Yes, our Sales print is the same style |
| Supplier invoice no./date, Order No./Date, Transporter, Narration | Yes (Purchase › Other Details) |
| Discount %, Round off, Freight | Yes |
| Bank details on the bill | Yes, from Company Creation |
| Credit / Cash | Yes |
| 3-decimal quantities | Yes in the database |
| MRP and Alt. Unit + Conversion on the Stock Item | **Saved on the item but not used on bills yet** |

## 2. Gaps the sample bills show (to build)

Ordered by how much the distributor needs them every day.

| # | Gap | Seen on | What to build |
|---|---|---|---|
| 1 | **Carton ↔ piece** | Ghee "1 CTN (16 PCS)", bought in CTN, sold to shops in jars | Alt. Unit on bills: buy in CTN, sell in PCS or CTN, stock shown as "5 CTN 7 PCS". The conversion is already on the item. |
| 2 | **FREE qty column** | R.L. bill: QTY / FREE | Free pieces go into stock at zero cost on purchase and out at zero value on sale; printed in their own column |
| 3 | **Batch + Expiry columns** | R.L. bill: EXP. / BATCH (N6039, N6014) | Batch & Expiry module (PLAN.md §2.1 #1). Optional per line, because the supplier often leaves it blank |
| 4 | **MRP printed per line** | R.L. bill | MRP column on bill entry and print, filled from the item |
| 5 | **Rate including tax** | Shiva: ₹7,968 incl. → ₹7,588.57 taxable | A "Rate (Incl. Tax)" box that works back to the taxable rate, so the user can type the price list as given |
| 6 | **Weight per line** | Shiva: (14.400 kgs) under each line | Weight per unit on the item; total kg printed (also needed for the e-Way Bill) |
| 7 | **GST-rate summary** | R.L.: table by GST 5/12/18/28 with Scheme, Discount | Rate-wise tax summary on print (we have HSN-wise; add rate-wise as a print option) |
| 8 | **Scheme discount** | R.L.: SCHEME column | Scheme amount per line or bill, kept apart from normal discount (feeds the company scheme claim) |
| 9 | **Advance adjusted on the bill** | Shiva: "Less: ADVANCE RECEIVED (−) 8,200" | Pick an advance already received from the party; the bill shows it deducted and the balance due |
| 10 | **Previous / Current balance on the bill** | Shiva: "Current Balance ₹33,476 Dr" | Print option: party's previous balance and balance after this bill |
| 11 | **Free gift / POP items** | Shiva: "POP ITEM (GIFT) Calender-12, Pad-6…" | Zero-value line, no GST, optional stock tracking |
| 12 | **Despatch details** | Vehicle No., L.R. No./Date, Despatch Through, Destination, Cases | Add Vehicle No., L.R. No./Date, Destination, No. of Cases to Other Details and print |
| 13 | **Salesman on the bill** | Shiva: "Sales Man Name & Mobile No." | The Sales Executive master exists; pick it on the bill and print it |
| 14 | **Due Date + Terms** | R.L.: Due Date, "24% interest", terms list | Credit days on the party → Due Date on bill; Terms & Conditions text in Company settings, printed |
| 15 | **FSSAI No.** | Both bills, under the company | FSSAI No. on Company and on party Ledger; printed |
| 16 | **Shipped vs Billed qty** | Shiva: Shipped / Billed | Low priority: only matters when short delivery is billed in full |
| 17 | **e-Invoice (IRN + QR) and e-Way Bill** | Shiva | Needed only above the government turnover limit. Shri Durga as a *seller* may not need it. **Later:** store the IRN / e-Way Bill no. typed in, then JSON export |

## 3. What this changes in the plan

- Items 1–6 confirm **PLAN.md §2.1** and move **Alt. Unit (carton ↔ piece)** and **Free Qty** to
  the top: every line on both bills needs them.
- Items 7–15 are mostly **print and bill-header fields**. In the platform plan they become
  **Extra fields + print columns of the Food & Dairy pack** (INDUSTRY-PLATFORM.md P5/P6), not
  separate programming.
- Both bills are **5% GST** on packaged food and ghee. GST stays editable per item; no rate is
  hard-coded.

## 4. Still needed from the customer

These bills show only what Shri Durga **buys**. To design their own sales side we need:
1. **A bill Shri Durga gives to its retailers** (their sales invoice), from their current software if any.
2. **Their item list**: brands (FunFoods, Madhurdhan, others?), cartons and pieces per carton.
3. **How they sell**: van/route to shops? Cash or credit? Do retailers return expired goods?
4. **Schemes from the companies**: how they are given and claimed.
5. **Which software they use now** (Tally, Marg, Busy?), so their old data can be brought in.
6. Any **registers** they keep on paper or Excel (crates, claims, collection).
