# GST Reports

**Status:** built 2026-10-07. MDA lists GSTR-1, GSTR-3B, GST Audit, HSN Summary and Input Tax
Credit, but shows "Not built yet" for each. They're built here from the posted sale and
purchase bills, following the GST return formats.

- **Code:**
  - `packages/core/src/gst.ts`: state codes, GSTR-1 grouping, the GSTR-3B set-off, the HSN
    roll-up and the audit wording.
  - `packages/services/src/gst.ts`: the queries and the audit checks.
  - `apps/web/src/screens/gst/GstReports.tsx`.
  - GSTR-9: `packages/core/src/gstr9.ts` and `apps/web/src/screens/gst/Gstr9Screen.tsx`.
- **API:** `/api/gst/gstr1`, `/gstr3b`, `/hsn?side=out|in`, `/itc` and `/audit`, each taking
  `?from&to`. GSTR-9 has `GET` and `PUT /api/gst/gstr9`, always for the open year.
- **Addresses:** `/app/gstr-1`, `/app/gstr-3b`, `/app/gst-audit`, `/app/hsn-summary`,
  `/app/input-tax-credit`, `/app/gstr-9`.

## Shared rules

- **Bills counted:** only Active bills; cancelled ones are left out. Credit and debit notes
  carry no GST in MDA, so they don't appear.
- **Period:** it opens on the current month of the open year. **Month** picks any month of the
  year, and From/To set any period inside it.
- **Rate:** a line's rate is its combined rate (CGST % + SGST %, or IGST %).
- **Place of supply:**
  - It's the buyer's state: the bill's stored state code, else the first two digits of the
    bill's GSTIN.
  - When neither is known, it's the company's own state.
  - It's shown as "27-Maharashtra".
- **Print:** every report prints like the other reports.

## GSTR-1 (outward supplies)

- **Headline figures:** B2B invoices, B2C Large, B2C Small, Taxable, IGST, CGST, SGST, Nil /
  exempt.
- **Sections** (one shown at a time):
  - **B2B:** bills whose GST No is filled in, one row per invoice and rate. Columns: GSTIN,
    Party, Invoice, Date, Value, Place of Supply, Rate, Taxable, IGST, CGST, SGST.
  - **B2C Large:** no GSTIN, inter-state, and bill value above ₹1,00,000. That limit has applied
    since 1 Aug 2024; it was ₹2,50,000 before. One row per invoice and rate.
  - **B2C Small:** every other unregistered bill, summed by place of supply and rate, marked
    Inter or Intra.
  - **HSN:** the outward HSN summary.
- **0% lines** count as nil rated or exempt, not in the tables above.

## GSTR-3B (summary return)

- **3.1 Outward supplies:**
  - (a) taxable outward supplies (Taxable, IGST, CGST, SGST);
  - (c) nil rated and exempted.
- **4 Eligible ITC:** (A)(5) all other ITC, from purchases from suppliers with a valid GSTIN.
- **6.1 Payment of tax:** tax payable, paid through ITC, payable in cash, and ITC carried
  forward.
- **Set-off order (sec. 49, rule 88A):**
  - IGST credit pays IGST first, then CGST, then SGST.
  - CGST credit pays CGST, then IGST.
  - SGST credit pays SGST, then IGST.
  - CGST credit never pays SGST, and SGST credit never pays CGST.

## HSN Summary

- Lines grouped by HSN code and rate.
- **Columns:** HSN, Description (the first item name seen), UQC (the unit), Qty, Rate, Taxable,
  IGST, CGST, SGST, Total.
- **Outward (sales)** or **Inward (purchases)**. Items with no HSN show "—".

## Input Tax Credit

- One row per purchase bill: Date, Bill No, Supplier's invoice no, Supplier, GSTIN, Taxable,
  IGST, CGST, SGST, ITC, Status.
- **Status:** "Eligible" when the supplier has a valid GSTIN, otherwise "No GSTIN".
- The totals count eligible credit only.

## GST Audit (errors first)

- **Company:**
  - No GSTIN: an error.
  - No state, so every supply is treated as intra-state: a warning.
- **Party GSTIN:** a customer or supplier (and groups directly under them) whose GSTIN fails the
  format or check digit (the same check as Ledger Creation). An error.
- **Sale bill:** a bill's own GST No that fails the check. An error.
- **Tax split:** a bill billed as CGST + SGST when the states say IGST, or the other way round.
  Checked only when both states are known. An error.
- **Input tax credit:** tax taken on a purchase from a supplier with no valid GSTIN. A warning.
- **HSN code:** an item on the period's bills with no HSN. A warning.
- **GST rate:** a Taxable item billed at 0%. A warning.
- **Tax ledger:** an Output or Input CGST/SGST/IGST ledger whose movement in the period differs
  from the bills' tax, for example after a manual journal to a tax ledger. A warning.
- With nothing found: "No problems found for this period."

## GSTR-9 (annual return)

Added 2026-12-25 at the owner's request, in both looks. It prepares the return for checking; filing is
done on the GST portal.

- **Form:** Tables 4 to 18 with the rows of Notification 13/2025-Central Tax (17-09-2025): 6A1, 6A2,
  7A1, 7A2, 8H1 and Table 9's new columns; 8B counts 6B alone. Notification 05/2026-Central Tax
  (26-10-2026) carries the relaxations on from FY 2025-26. The government changes this form often:
  check for a newer notification each year.
- **Period:** the open financial year, always whole.
- **Filled from the bills:**
  - 4A sales without a GSTIN, less their returns; 4B sales with one; 4I returns from them.
  - 5D, 5E and 5F: untaxed sales, by the item's Registration Type (Exempted, Nil Rated, Non-GST); 5H their
    returns.
  - 6A and 6B (Inputs): credit from purchases whose supplier has a valid GSTIN, as in Input Tax Credit.
  - 17 and 18: the outward and inward HSN summaries. 17 has the returns taken off.
- **Typed:** everything the bills can't say, such as 8A (GSTR-2B), imports, reversals and tax paid in
  cash. 6A, 9, 13 and 14 start with the app's figure and can be typed over. Kept per year in
  `gstr9_entries`, included in backups.
- **Worked out:** every sub-total, total and difference, by the same code on the screen and in the tests.
  6J is warned about when it isn't nil.
- **Turnover:** 5N is shown with the ₹2 crore exemption and the due date (31 December after the year).
- **Permission:** its own page in Role Permissions. Until an Admin sets it, it is never more open than
  GSTR-3B. A Viewer can look but not save.
- **Print:** the whole form, on A4.

## Files (2026-12-26, owner)

Every GST page has **Export to JSON** and **Export to Excel**, each its own file, named with the report, the company
and the dates.

- **JSON of GSTR-1, GSTR-3B and GSTR-9:** the shape the GST portal's returns and offline tools use
  (`packages/core/src/gst-files.ts`). The government doesn't publish that shape for everyone; ours follows how its
  returns API and other GST software use it. **Look each file over on the portal or its offline tool before filing.**
- **JSON of GST Audit, HSN Summary and Input Tax Credit:** these are the shop's own reports with no government file,
  so theirs is the page's own rows.
- **Excel:** the page as it is on the screen, a sheet for each of its tables.
- **Needs:** the company's GSTIN, and for GSTR-1 and GSTR-3B one month or a full quarter. The page says so.
- **Before Filing** lists what has to be put right first: items with no HSN, bill numbers the portal won't take, and
  GSTR-9 rows the file has no place for, which are typed on the portal.
- **Tested:** `packages/core/test/gst-files.test.ts` and `packages/services/test/gst-files.test.ts`.

## Checked

- **GSTR-9:** `packages/core/test/gstr9.test.ts`, `packages/services/test/whole-bill-discount.test.ts` and
  `apps/api/test/permissions.test.ts`; the browser walk-through types a figure, saves and opens it again.
- **Core** (`packages/core/test/gst.test.ts`): the B2B / B2C Large / B2C Small / nil split, and
  the set-off order in both directions.
- **Service** (`packages/services/test/gst.test.ts`), on a hand-checked month:
  - The Karnataka buyer is B2B with IGST 135; the walk-in sale is B2C Small with CGST and SGST
    27 each.
  - ITC: 360 eligible, 60 not.
  - GSTR-3B: everything is paid through ITC, and 18 CGST and 153 SGST are carried forward.
  - Purchase HSN summary.
  - The audit's findings, including a journal to Output CGST.
- **Browser:** every screen, the GSTR-1 sections, the HSN Inward switch and the month picker. No
  page scroll at 1280×720 and 768×1024; phones scroll.
