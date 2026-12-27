# Qyroxis Inventory — Business Logic Spec (ported from MDA-Inventory)

This is the **source of truth for porting.** Every rule here was read out of `../MDA-Inventory/lib` (schema v12, as of Oct 2026). File references like `sale_service.dart:174` point into that folder.

When the new code and this spec disagree, the spec wins. When this spec and the Dart code disagree, the Dart code wins.

**Owner rule (2026-10-02):** port the behaviour exactly, including the quirks listed in [§14](#14-quirk-register--all-kept-as-is). Only the look, the platform and the branding ([§15](#15-branding)) change.

---

## 1. Module inventory

| Section | Item | MDA status | Parity phase |
|---|---|---|---|
| Dashboard | KPIs, 7-day chart, recent transactions, quick actions | Built | 5 |
| Masters › Accounting | Group, Sub Group, Ledger | Built | 5 |
| Masters › Inventory | Stock Group, Stock Sub Group, Stock Item, Godown, Unit, Sale Type | Built | 5 |
| Accounting Vouchers | Receipt (Cash/Bank), Payment (Cash/Bank), Journal, Debit Note, Credit Note | Built | 5 |
| Transactions | Purchase Invoice, Sales Invoice | Built | 5 |
| Transactions | Stock Journal | Placeholder in MDA; built in this rebuild at the owner's request (docs/design/TRANSACTIONS.md) | 9 |
| Reports | Stock Summary, P&L, Balance Sheet, Day Book, Sales Register | Placeholder in MDA; built in this rebuild (docs/design/REPORTS.md) | 6 |
| GST Reports | GSTR-1, GSTR-3B, GST Audit, HSN Summary, ITC | Placeholder in MDA; built in this rebuild (docs/design/GST-REPORTS.md) | 6 |
| Tools | User Management | Built | 3/5 |
| Tools | Backup, Company Settings, Import, Logs | Placeholder in MDA; built in this rebuild (docs/design/TOOLS.md) | 6 |
| Setup | Company create/edit, Financial Year manage, Login | Built | 5 |

**Notes on what is missing in MDA:**
- **There is no Contra voucher.** The `PRT` (Purchase Return), `SRT` (Sales Return) and `STJ` (Stock Journal) series are seeded, but nothing uses them.
  - *Rebuild (2026-11-09):* Purchase Return (`PRT`) and Sales Return (`SRT`) are built, at the user's request. A return is always against one bill; each line goes back up to what is left (billed less earlier returns) at the bill's rate, discount and GST split. PRT: Dr supplier, Cr Purchase Return (PUR003) + input tax, stock out. SRT: Dr Sales Return (SAL003) + output tax, Cr customer (or the sale's Cash ledger) and Discount Allowed for the bill-discount share, stock in. An `Agst` bill reference reduces the party's outstanding. Printed as Debit Note / Credit Note; GSTR-1 lists credit notes to registered buyers (CDNR) and nets unregistered ones off B2CS; HSN, GSTR-3B, ITC and the GST audit are net of returns. Tables `returns` / `return_lines` (migration 0012).
- The five `.bak` files in `_unused_legacy_pages/` are dead code and should be ignored.

---

## 2. Data model mapping

| MDA table | New table | Notes |
|---|---|---|
| Registry `CompanyMaster` | `companies` | Fields: CompName, MailName, Add1-2, City, State, StateCode, Country, PinCode, Phone, Mobile, Fax, Email, Website, GSTIN, PAN, CIN, BankName/Branch/AcNo/Ifsc, FinYrFrom, BooksFrom |
| Registry `Company_Year` | `financial_years` | YearCode (`2627`), YearName (`2026-2027`), FromDate, ToDate |
| `[User]` (per year file) | `book_users` | **Kept per book** (company + year), as in MDA (Q-03): UserCode, UserName (unique per book), Password (pbkdf2 format, same algorithm), Role, IsActive, MustChangePwd. |
| `Maacct2` (groups **and** sub groups) | `account_groups` | GrpCode, GrpName (unique per book), GrpType (Assets/Liabilities/Expenses/Income), ParentGrp (`'Parent'` = top level, else the parent code), IsLedger, SortOrder, Clr |
| `Maacct1` | — | **Unused by MDA.** Drop it. |
| `Maacct` | `ledgers` | AccCode, AccName (unique), GrpCode, OpBal, DrCr, Add1, Add2, City, State, StateCode, PinCode, Phone, Mobile, Email, GSTIN, PAN, CreditDays, CreditLimit, IsActive |
| `Misc_Master` type `Unit` | `units` | code `UNnnn`; name = Misc_Name; long name = Misc_Pname |
| `Misc_Master` type `Godown` | `godowns` | `GDnnn` |
| `Misc_Master` type `StockGroup` | `stock_groups` | `SGnnnn`; gst_rate = Misc_Gen1 (text); hsn = Misc_Gen2 |
| `Misc_Master` type `StockSubGroup` | `stock_sub_groups` | `SSGnnnn`; parent = Misc_Pname (stock group code) |
| `Misc_Master` type `SaleType` | `sale_types` | `STnnn`; name; prefix (Misc_Pname); sale_by (Misc_Sname) |
| `Misc_Master` type `City` | `cities` | `CTnnnn`; self-learning list |
| `Part_Master` | `stock_items` | PartCode (user-typed, immutable), PartName (unique), PrintName, SubGrpCode, Unit, AltUnit, ConvFactor, RegType, GstRate (text such as `"18%"`; parse by stripping `%`), CessRate, HsnNo, PurRate, SaleRate, Mrp, OpQty, OpValue, Reorder/Min/MaxLevel, Barcode, IsActive |
| `VchrHdr` | `vouchers` | `UNIQUE (book, VchrType, VchrNo)`; Status `Active`/`Cancelled`; Created/Modified/Cancelled By/At |
| `VchrAcct` | `voucher_ledger_lines` | The double entry: ΣDr must equal ΣCr |
| `VchrItem` | `voucher_item_lines` | |
| `StockTrn` | `stock_movements` | Stock in hand = OpQty + Σ(InQty − OutQty) |
| `BillRef` | `bill_refs` | RefType: `New` / `Against` / `On Account` / `Advance` |
| `TaxMaster`, `HsnMaster`, `StateMaster`, `VchrSeries` | `tax_rates`, `hsn_codes`, `states`, `voucher_series` | |
| `AuditLog` | `audit_log` | |
| `PurcMaster` / `PurcDetail` | `purchases` / `purchase_lines` | Joined on BillNo |
| `SaleMaster` / `SaleDetail` | `sales` / `sale_lines` | Customer address block is **copied** onto the bill so a reprint shows the details as they were |
| `Trvchr` | — | Legacy flat summary row: write-only, and no report reads it. **Do not port.** The importer reads it only to recover pre-v10 vouchers. |
| Year-file `CompanyMaster`, `Comp_Year` | — | Dead duplicates. Drop them. |

---

## 3. Seeds (run on every new book)

Port these verbatim from `db_service.dart:827-1019`.

- **Groups (28):**
  - Top level (`ParentGrp='Parent'`):
    - A001 Current Assets, A008 Fixed Assets, A009 Investments, A010 Misc. Expenses (ASSET)
    - L001 Branch / Divisions, L002 Capital Account, L003 Reserves & Surplus, L004 Current Liabilities, L008 Loans (Liability), L012 Suspense A/c
    - E001 Direct Expenses, E002 Indirect Expenses, E003 Purchase Accounts
    - I001 Direct Incomes, I002 Indirect Incomes, I003 Sales Accounts
  - Sub groups:
    - Under A001: A002 Bank Accounts, A003 Cash-in-Hand, A004 Deposits (Asset), A005 Loans & Advances (Asset), A006 Stock-in-Hand, A007 Sundry Debtors
    - Under L004: L005 Duties & Taxes, L006 Provisions, L007 Sundry Creditors
    - Under L008: L009 Bank OD A/c, L010 Secured Loans, L011 Unsecured Loans
  - All with IsLedger `No`, Clr `1`.
- **System ledgers:**

  | Code | Name | Group |
  |---|---|---|
  | TAX001 | Input CGST | L005 |
  | TAX002 | Input SGST | L005 |
  | TAX003 | Input IGST | L005 |
  | TAX004 | Output CGST | L005 |
  | TAX005 | Output SGST | L005 |
  | TAX006 | Output IGST | L005 |
  | TAX007 | Round Off | E002 |
  | SAL001 | Sales A/c | I003 |
  | PUR001 | Purchase A/c | E003 |

  - DrCr is `Cr` when the group code starts with `I`, otherwise `Dr`.
  - A ledger is seeded only when its group exists.
- **Created on demand** (`_ensureLedgers`):
  - Ledgers: SAL002 Discount Allowed (E002, Dr); CASH001 Cash (A003, Dr), created when a cash sale finds no A003 ledger.
  - Missing parent groups L005, I003, E002, E003 and A003 are created too.
- **Units (18):** UN001 Nos/Numbers, UN002 Pcs/Pieces, UN003 Kgs/Kilograms, UN004 Gms/Grams, UN005 Ltr/Litres, UN006 Ml/Millilitres, UN007 Mtr/Metres, UN008 Cm/Centimetres, UN009 Sqft/Square Feet, UN010 Sqmt/Square Metres, UN011 Box, UN012 Dzn/Dozen, UN013 Pair, UN014 Set, UN015 Bag, UN016 Bndl/Bundle, UN017 Roll, UN018 Sheet.
- **Tax rates:** GST00 (0% Exempt / Nil rated), GST03 3%, GST05 5%, GST12 12%, GST18 18%, GST28 28%. Cess 0.
- **States:** GST codes 01–38 (there is no 25 or 28), plus 97 Other Territory. The full list is at `db_service.dart:876-890`.
- **Voucher series** (width 3, LastNo 0):

  | Code | Name | Prefix |
  |---|---|---|
  | RCP | Cash Receipt | `RCP-` |
  | BNK | Bank Receipt | `BNK-` |
  | PAY | Cash Payment | `PAY-` |
  | BPAY | Bank Payment | `BPAY-` |
  | JNL | Journal Voucher | `JNL-` |
  | DRN | Debit Note | `DRN-` |
  | CRN | Credit Note | `CRN-` |
  | PUR | Purchase Invoice | `PUR-` |
  | SAL | Sales Invoice | `SAL-` |
  | PRT | Purchase Return | `PRT-` |
  | SRT | Sales Return | `SRT-` |
  | STJ | Stock Journal | `STJ-` |

  Plus PURBILL `PB-` (width 4) and SALEBILL `SB-` (width 4).
- **Admin user:** `admin` / `admin`, Role Admin, `MustChangePwd = 1`. It is seeded into every new book, as in MDA.

---

## 4. Code and number generation

### 4.1 Master codes (`code_gen.dart:13-61`)
`next = prefix + pad(max(numeric suffix of existing codes LIKE prefix%) + 1, width)`.
- Take the text after the prefix and strip non-digits.
- Codes that don't parse count as 0, so hand-entered odd codes never break generation.

| Master | Prefix | Width | Scope |
|---|---|---|---|
| Group | First letter of GrpType (A/L/E/I) | 3 | All groups (not filtered by type) |
| Sub Group | `SG` | 4 | account_groups |
| Ledger | `AC` | 4 | ledgers |
| Godown | `GD` | 3 | godowns |
| Unit | `UN` | 3 | units (first new one is UN019) |
| Stock Group | `SG` | 4 | stock_groups |
| Stock Sub Group | `SSG` | 4 | stock_sub_groups |
| Sale Type | `ST` | 3 | sale_types |
| City | `CT` | 4 | cities |
| Stock Item | — | — | **Typed by the user**, unique, immutable after save |

New behaviour: generate the code **inside** the insert transaction. MDA generated it outside the transaction, which is a race under multiple users.

### 4.2 Voucher numbers (`code_gen.dart:66-106`)
- `next = prefix + pad(max(series.LastNo, max suffix in vouchers of that type) + 1, width)`.
- Commit: `LastNo = used` if higher, in the same transaction.

### 4.3 Bill numbers
- **Purchase:** prefix and width come from `PURBILL` (default `PB-`, 4). `next = max(LastNo, max suffix in purchases.BillNo LIKE prefix%) + 1`.
- **Sale:**
  1. **Choose the prefix.** Use the sale type's `billPrefix` (prefix trimmed, with `-` added if missing). If the type has no prefix, use the `SALEBILL` prefix (default `SB-`).
  2. **Width** always comes from `SALEBILL` (default 4).
  3. **Floor:** the `LastNo` floor applies only when the prefix is the series prefix.
  4. **Example:** prefix `CS` gives `CS-0001`.
- Each prefix counts separately.
- When the sale type changes on a **new** bill, the bill is renumbered. An existing bill keeps its number.
- On top of the bill number, every sale or purchase save also takes a `SAL-nnn` / `PUR-nnn` **voucher** number.

---

## 5. GST and line maths (`posting_service.dart:100-140`)

```
round2(v)      = sign(v) * round(|v| * 100) / 100      // halves away from zero, as Dart does
isInterState(c, p) = c.trim() && p.trim() && c.trim() != p.trim()   // either unknown → intra-state

gross     = round2(qty * rate)
discount  = discPct > 0 ? round2(gross * discPct / 100) : round2(discAmt)
taxable   = round2(gross - discount)
cess      = round2(taxable * cessRate / 100)            // always 0 today; sale/purchase never pass cessRate
igst      = inter ? round2(taxable * gstRate / 100) : 0
cgst      = inter ? 0 : round2(taxable * gstRate / 200)
sgst      = cgst                                        // always equal (see below)
lineTotal = round2(taxable + cgst + sgst + igst + cess)
roundOff(net) = round2(roundHalfAwayFromZero(net) - net)
```

**Changed in the rebuild (2026-12-24, at the owner's request):** CGST and SGST are each worked out at half the rate, so they are always equal. MDA halved the rounded total and SGST took the odd paisa (6.82 and 6.81). Bills saved before this keep their figures until they are updated.

**Stored line values** (`SaleLine.compute` / `PurcLine.compute`):
- `half = round2(gstRate / 2)`
- `sgstP = cgstP = inter ? 0 : half`
- `igstP = inter ? gstRate : 0`
- `disA` is stored as the computed amount when disP > 0
- `amount = taxable`

**Where the state codes come from:**
- **Company:** `companies.StateCode`. If that is empty, the first 2 characters of the GSTIN. If both are empty, `''`.
- **Party:** `ledgers.StateCode`. If that is empty, the first 2 characters of the ledger's GSTIN.
- **Changed in the rebuild (2026-10-10, at the user's request):** for both sides, the **State** field decides first (its name is matched to the GST code, e.g. Uttar Pradesh → 09). Only when the State is blank or "Not Applicable" does the stored code, then the GSTIN, apply. This retires Q-09: a party without a GSTIN now gets IGST when its State differs from the company's (`partyStateCode` in packages/core/src/purchases.ts).

**Tax-inclusive rates are not supported.** All rates are tax-exclusive.

### 5.1 Sale totals (`SaleTotals.of`, `sale_service.dart:174-203`)
```
subTotal = Σamount;  sgst = Σsgst;  cgst = Σcgst;  igst = Σigst     (each round2)
gross     = round2(subTotal + sgst + cgst + igst)
billDisc  = billDiscPct > 0 ? round2(gross * billDiscPct/100) : round2(billDiscAmt)   // % wins
afterDisc = round2(gross - billDisc)
roundOff  = roundOff(afterDisc)
net       = round2(afterDisc + roundOff)
itemDisc  = Σ disA (display only);  qty = Σ qty
```
- The bill discount is applied **after tax**. It does not reduce taxable value; it is posted to Discount Allowed.
- On screen, "Total" = `round2(subTotal + cgst + sgst + igst)`.

**The rebuild has both ways** (`saleTotals` in packages/core/src/sales.ts; `sales.discAfterTax` says which one a bill uses):
- **Food & Dairy, new bills:** off the Total, after tax, as MDA does. GST stays on the full value (owner's decision, 2026-12-25).
- **The usual look, new bills:** before tax, shared over the lines (Q-28, the owner's earlier decision).
- **A saved bill keeps the way it was made**, whichever look opens it, and so does a return made against it. Bills imported from MDA are after tax.

### 5.2 Purchase totals (`PurcTotals.of`)
- `gross = round2(subTotal + sgst + cgst + igst)`
- `roundOff = roundOff(gross)`
- `net = round2(gross + roundOff)`
- `discount = Σ disA` (display only)
- **There is no bill-level discount.**

**Added in the rebuild (2026-12-25, at the owner's request), on the Food & Dairy bill** (`purcTotals` in packages/core/src/purchases.ts):
- `billDisc` = % of gross, or the amount typed; the % wins. It comes off after tax, so the input credit stays as billed.
- `roundOff` is worked out on `gross - billDisc + freight`. It can be typed to match the supplier's own bill, up to ₹10 either way. Changing an item, the discount or the freight makes it automatic again.
- `net = round2(gross - billDisc + freight + roundOff)`

### 5.3 Recompute triggers
Changing the party (customer or supplier) recomputes **every line** with:
- the item master's current GST rate
- the new inter-state flag
- the line's disc%; when disP > 0, disA is cleared and recomputed

---

## 6. Posting rules (the journal each document creates)

Lines under 0.005 are skipped. ΣDr must equal ΣCr within 0.005, or the save fails with "… does not balance. Difference: x.xx".

### 6.1 Sale (`sale_service.dart:476-619`)
| Ledger | Dr | Cr |
|---|---|---|
| Customer (credit sale) / first A003 ledger by code (cash sale; creates CASH001 if none) | net | |
| SAL002 Discount Allowed | billDisc | |
| SAL001 Sales A/c | | subTotal |
| TAX006 Output IGST (inter-state) **or** TAX004 + TAX005 Output CGST/SGST | | igst / cgst, sgst |
| TAX007 Round Off | if roundOff < 0 → −roundOff | if roundOff > 0 |

**The voucher header** (type `SAL`):
- RefNo = BillNo
- Narration = narration, or `Sale <billNo>`
- PlaceOfSupply = customer stateCode
- OtherChrg = −billDisc

**Item lines:** GstRate = sgstP + cgstP + igstP; GodownCode = location.

**Stock:** OutQty = qty; VchrNo = BillNo; Value = taxable.

**BillRef:** written only for a **credit** sale with a customer code: RefType `New`, Amount = net.

**Stock guard:** before posting, quantities are summed per item. For each item: in hand = OpQty + Σ(In − Out) across **all godowns**. If needed > in hand + 0.0001, the save fails with: `Not enough stock for <name>: x.xx needed, y.yy in hand.` On update, the bill's own movement is removed first.

### 6.2 Purchase (`purchase_service.dart:506-645`)
| Ledger | Dr | Cr |
|---|---|---|
| PUR001 Purchase A/c | subTotal | |
| TAX003 Input IGST **or** TAX001 + TAX002 Input CGST/SGST | taxes | |
| TAX007 Round Off | if > 0 | if < 0 (abs) |
| PUR004 Discount Received (rebuild, 2026-12-25; made when first needed) | | billDisc |
| Supplier | | net |

**The voucher header** (type `PUR`): RefNo = BillNo; RefDate = SuppInvDate.

**Stock:** InQty = qty; GodownCode = the line's location.

**BillRef:** always written for the supplier: `New`, Amount = net.

There is **no stock check**.

### 6.3 Receipt (RCP cash / BNK bank)
- Dr the Cash (A003) or Bank (A002) ledger, Cr the party, for the amount.
- partyCode = party.
- BillRef: party, billNo = VchrNo, `On Account`, amount.

### 6.4 Payment (PAY cash / BPAY bank)
- Dr the party, Cr the Cash/Bank ledger.
- partyCode = party.
- BillRef: party, VchrNo, `On Account`, amount.

**Several parties under one number** (added 24 Dec 2026 at the owner's request, Food & Dairy look; not in MDA):
- One Cash/Bank line for the total, then one party line and one `On Account` BillRef for each entry.
- partyCode = the first party. Each party line keeps its own narration; the voucher's narration joins them.
- Lists and the Day Book show the first party "+ N more". Each party's statement shows its own narration.
- Print has a table of the parties. Cancel covers all of them.
- The usual look opens such a voucher to view, print or cancel, not to change, because it has room for one.

### 6.5 Journal (JNL)
- Free Dr/Cr lines, at least 2. Balanced means |ΣDr − ΣCr| < 0.001 on screen; the server uses 0.005.
- No party, no BillRef.

### 6.6 Debit Note (DRN)
- Dr the party (L007 creditors) for the total, with narration = reason. Cr each entry ledger for its amount.
- BillRef: party, VchrNo, `New`, total.
- Reasons: Purchase Return, Price Difference, Short Supply, Damaged Goods, Other.
- No GST and no stock effect.

### 6.7 Credit Note (CRN)
- Dr each entry ledger. Cr the party (A007 debtors) for the total, with narration = reason.
- BillRef: `New`.
- Reasons: Sales Return, Price Difference, Excess Supply, Discount Given, Other.
- No GST and no stock effect.

### 6.8 Edit and cancel
- **Update a voucher:** delete the old ledger, item, stock and BillRef lines and write new ones. The voucher number and identity stay the same. Not allowed on a cancelled voucher.
- **Update a sale or purchase:** in MDA, the old voucher is deleted and a new one posted with a **new** SAL/PUR number. The bill number is kept. See §14 Q-07.
- **Cancel:**
  - Status → `Cancelled`, and CancelledBy/At are stamped.
  - **Stock movements are deleted.**
  - Ledger lines and BillRefs are kept.
  - Every balance and report counts `Status = 'Active'` vouchers only.
  - The confirmation text says the bill "stays in the books marked Cancelled for audit".
  - A cancelled document opens read-only.
- **Delete (2026-12-26, owner; beyond MDA):** `POST /api/documents/delete`, `{kind, keys}`, up to 100 at a time.
  Rules in core `delete-documents.ts`, work in services `delete-documents.ts`.
  - The Admin of the book only (403 for anyone else). The Food & Dairy lists offer it; the usual look's don't.
  - The entry goes with everything it made: lines, voucher and postings, bill references, stock, serial numbers.
    A cancelled one can be deleted too.
  - Each entry is a transaction of its own, so one that has to stay doesn't hold back the others. The answer
    lists what was deleted and, for the rest, why not.
  - Refused: a bill with a return (delete the return first; a cancelled one counts), a Sale bill made by a claim
    (delete the claim, and its bill goes with it), a claim already received (undo the receipt first), and
    anything whose serial numbers were used since. Quantities are not checked, the same as Cancel.
  - Numbers: a deleted latest number is given out again; a gap in the middle stays. The screens send the
    highest number first.
  - Logs keeps a `DELETE` line: who, when, the number, its date, party and amount.

### 6.9 Balances
- **`stockInHand(item[, godown])`** = OpQty + Σ(In − Out).
- **`ledgerBalance(acc)`** = ±OpBal (Cr is negative) + Σ(Dr − Cr) over active vouchers. The result is signed: positive means Dr.

---

## 7. Masters

These rules apply to all classic masters unless a master says otherwise.

**Rules common to all masters:**
- Names are trimmed.
- Duplicate checks are **case-sensitive**; City is the only exception. See §14 Q-15.
- Update asks for confirmation first: `Update record "<name>"?`
- Remove asks for confirmation: `… "<name>"?\nThis cannot be undone.`
- After any save, the form clears and focus returns to the first field.
- Success messages are green toasts; errors are red.

| Master | Fields (required = *) | Rules |
|---|---|---|
| **Group** | Name*, Type* (Liabilities/Expenses/Assets/Income), Group Ledger (Yes/No, default No) | Always top level (`ParentGrp='Parent'`). The duplicate check runs across all groups and sub groups: `Name is Already Exists..`. Seeded top-level groups are protected from delete: `This record will be not deleted`. |
| **Sub Group** | Name*, Under* (top-level groups only) | GrpType is inherited from the parent at creation. Duplicate: `Error: Sub Group "<name>" may already exist.` |
| **Ledger** | Name*, Address, City* (open list, self-learning), State* (36-entry list), Country, Pincode* (`^[1-9][0-9]{5}$`), Mobile, Email, PAN, Aadhar, Under Group* (any group or sub group), Sales Exec, Reg. Type (Regular/Composition/Unregistered/Consumer/Overseas), GSTIN, Opening Balance, Dr/Cr (default Dr) | Code `AC0001`… Duplicate: `Name is Already Exists..`. **Delete is blocked if the ledger is used**: `"<name>" is used in <n> voucher line(s) and cannot be removed. Mark it inactive instead.` The label reads "Opening balance (on 1-Apr-YY)". |
| **Godown** | Name* | Duplicate per type: `Godown Name Already Exists..` |
| **Unit** | Name* | `Unit Name Already Exists..`; Misc_Pname = long name |
| **Stock Group** | Name*, GST Rate (text), HSN | Stored only. Nothing cascades down to items. |
| **Stock Sub Group** | Name*, Under* (stock group) | |
| **Stock Item** | Code*, Name*, Print Name, Under Sub Group, Unit, Tax Type (Taxable/Non GST/Nil Rated/Exempt), GST Rate (from the start, and gone only for Non GST, Nil Rated and Exempt; a rate picked first makes the item Taxable; owner, 2026-12-27: 0, 0.25, 1.5, 3, 5, 6, 9, 12, 18, 28 %), HSN | The code cannot change. Duplicates: `Item Code "<code>" already exists.` / `Item Name is Already Exists..`. Changing Tax Type away from Taxable clears GST Rate. |
| **Sale Type** | Sale Name*, Prefix (`[A-Za-z0-9\-/]`, max 6, uppercased), Sale By* (Counter/Challan/Invoice/Delivery/Direct/Online, or free text) | Duplicate: `Sale Type "<name>" already exists.` Delete is blocked when used on bills: `"<name>" is used on <n> bill(s) and cannot be removed`. Uses an inline list, not a View dialog. |
| **City** | (implicit) | `addIfNew`: a case-insensitive match returns the stored spelling, so "pune" typed against "Pune" gives "Pune". |

**Party lists used by vouchers:**

| Screen | Ledgers listed |
|---|---|
| Sale customer | GrpCode `A007` or a group whose ParentGrp is `A007`; active only; ordered by name |
| Purchase supplier | Same, with `L007` |
| Receipt/Payment cash or bank account | Exact `A003` / `A002` |
| Receipt/Payment party | All ledgers |
| Debit Note party | Exact `L007` (falls back to all ledgers) |
| Credit Note party | Exact `A007` (falls back to all ledgers) |

---

## 8. Users, roles and auth

**Login:**
- Username plus password. Only active users can log in.
- Error messages: `Invalid username or password` / `Login failed. Please try again.`
- "Remember me" stores the **username only**.

**Forced password change:** shown when `must_change_password` is set.
- At least 6 characters, must not be `admin`, and the confirmation must match.
- The dialog cannot be dismissed. Cancelling gives `Password change is required to continue.`

**User management (Admin only):**
- Creating a user needs a password of at least 4 characters plus confirmation.
- A blank password on update keeps the current password.
- You cannot delete yourself.
- You cannot delete the last active Admin.
- Every change is written to the audit log.

**Role matrix.** In MDA this is **displayed on the User Management screen only and not enforced** (Q-12).

**Role Permissions (beyond MDA, added 2026-11-12).** This rebuild enforces page access (`@qi/core` permissions.ts, `@qi/services` permissions.ts, `apps/api` access.ts):
- **Levels.** The Admin sets every page, per role, to Hidden, View only or Full.
- **Roles.** The Admin can add, rename and delete roles. MDA's four can't be renamed or deleted, and a role in use can't be deleted.
- **Per-user changes.** One user's pages can differ from their role. Only the differences are stored.
- **Starting values.** MDA's four roles start from the grid below. Any other role, MDA's "User" included, starts as a Manager. The Dashboard starts open to all.
- **Fixed rules.**
  - Admin always has full use of everything.
  - User Management and Role Permissions are for Admins only.
- **Enforcement.** The server checks every call against the user's current settings, read live from the database:
  - a Hidden page's lists, bills, prints and reports are refused;
  - on a View only page, saves, changes and cancels are refused;
  - shared lookups (master lists, settings) stay open.

| Feature | Admin | Manager | Operator | Viewer |
|---|---|---|---|---|
| Masters | ✓ | ✓ | – | – |
| Vouchers | ✓ | ✓ | ✓ | – |
| Transactions | ✓ | ✓ | ✓ | – |
| Reports | ✓ | ✓ | – | ✓ |
| GST Reports | ✓ | ✓ | – | ✓ |
| Tools & Settings | ✓ | – | – | – |
| User Management | ✓ | – | – | – |

**Legacy password format:** `pbkdf2$<iter>$<saltB64>$<hashB64>`, PBKDF2-HMAC-SHA256, 20000 iterations, 32-byte key. Anything without the prefix is legacy plain text. Verify both formats in the importer path.

---

## 9. Validation messages (verbatim)

Keep these exact strings. Users of the desktop app already know them.

**Posting gate:**
- `Voucher type is missing.`
- `Voucher date is outside the open financial year (<label>).`
- `A voucher needs at least one ledger line.`
- `Every line must have a ledger selected.`
- `Amounts cannot be negative.`
- `A line cannot be both debit and credit (<code>).`
- `Voucher amount cannot be zero.`
- `Debit and credit do not match. Difference: x.xx`
- `Voucher number "X" is already used. Save again to take the next free number.`
- `Voucher not found.`
- `A cancelled voucher cannot be edited.`

**Sale:**
- `Bill No. is required.`
- `Customer name is required.`
- `A credit sale must be booked against a customer ledger.`
- `Bill date is outside the open financial year (…).`
- `Add at least one item.`
- `Every line must have an item.`
- `Quantity must be more than zero for X.`
- `Rate cannot be negative for X.`
- `Discount is more than the value of X.`
- `Bill value cannot be zero or negative.`
- `Bill No. "X" already exists. Save again to take the next free number.`
- `Sale does not balance. Difference: …`
- `A credit sale needs a customer ledger.`
- `Sale not found.`
- `A cancelled sale cannot be edited.`
- Page-level: `Select an item first`, `Required Qty must be more than zero`, `Sale type is required`, `Customer is required`, `No sale types found. Create them under Masters > Inventory Masters > Sale Type.`

**Purchase:**
- `Purchase No. is required.`
- `Select a supplier.`
- `Purchase date is outside the open financial year (…).`
- The line rules are the same as for sale.
- `Purchase value cannot be zero.`
- `Purchase No. "X" already exists. …`
- `Purchase does not balance. …`
- Page-level: `Select the supplier first - it decides CGST/SGST vs IGST`, `Quantity must be more than zero`, `No supplier ledgers found. Create them under Masters > Ledger Creation with the group "Sundry Creditors".`

**Vouchers:**
- `Select account`, `Select party`, `Required`, `Enter valid amount`
- `No cash/bank accounts — create ledger first`
- `Not balanced. Difference: ₹x`
- `Select reason`, `Select ledger`

**Statutory field formats:**
- `GSTIN must be 15 characters`
- `Invalid GSTIN format` (`^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$`)
- `Invalid GSTIN check digit` (mod-36: the factor alternates 1/2; `sum += p/36 + p%36`; check digit = `chars[(36 − sum%36) % 36]`)
- `PAN must look like AAAAA9999A`
- `HSN/SAC must be 4 to 8 digits`
- `Enter a 10 digit mobile number` (`^[6-9][0-9]{9}$`)
- `Enter a valid email address`
- `PIN code must be 6 digits`

---

## 10. Keyboard and entry behaviour

The redesign changes how things **look**, not how fast data entry feels. These behaviours are part of the product.

**Field navigation:**
- **Enter moves to the next field** on every form. Enter on the focused Save/Update button runs it.
- In multi-line Address boxes, Shift+Enter inserts a new line.
- Remove and Cancel are **not** reachable by Enter, to prevent accidents. Sale Type is the exception.
- On the invoice forms:
  - Enter on a date field opens the picker.
  - Picking from a lookup auto-advances.
  - Number boxes select all on focus and accept `[0-9.]` only.
- **Focus order:** follow the original screen's order.
  - **Sale:** Sale Type → Date → Location → Customer → Area → City → Address → State → Mobile → GST No → Item → Qty → Rate → Disc% → Disc Amt → Add → Bill Disc% → Bill Disc Amt → Save. The page opens on Sale Type. Picking a customer jumps to Area; picking an item jumps to Qty; Add returns to Item.
  - **Purchase:** Purchase Date → Supply With (initial focus) → Supp Inv No → Supp Inv Date → Order No → Order Date → Order Type → Goods Rec No → Rec Date → Supplier → Transporter → Narration → Item → Qty → Rate → Disc% → Disc Amt → Add → Save → … → Location last (Q-35).
  - **Ledger:** Name → Address → City → State → Country → Pincode → Mobile → Email → PAN → Aadhar → Under Group → Sales Exec → Reg Type → GSTIN → Opening Balance → Save.

**View lists:**
- ↓/↑ move the selection. The first ↓ selects row 0 and the first ↑ selects the last row.
- Enter loads the selected row; double-click also loads.
- Esc closes.
- Stock Item's list has a search box (2026-12-26, the owner's request): by code or name, words in any order, or a
  whole barcode. Typing selects the first row found, so Enter opens it.

**`LookupBox` commit rules** (from `_SearchDD`). When the field loses focus:
1. **Empty text:** the value becomes null.
2. **Exact match** (case-insensitive): that item is chosen, with the stored spelling.
3. **Exactly one substring match:** that item is chosen.
4. **Open list** (City): the typed text is accepted and saved as a new entry.
5. **Otherwise:** the text reverts to the last valid choice.

Invoice item and party lookups show nothing until you type, and match by "contains" on code or name.

**New keyboard features:** a working Ctrl+K command palette (open any screen or record), Alt+S Save, Alt+N New, Alt+V View, and Esc to close any dialog.

---

### 10.1 Barcodes (2026-12-26, the owner's request; not in MDA)

- **One barcode per item** (`stock_items.barcode`), on Stock Item after MRP. No two items can be
  given the same one, ignoring case.
- **A scanner is a fast keyboard.** `scanReader` (`packages/core/src/barcode.ts`) tells it from a person by
  speed: at least 6 characters, at most 50 ms each on average, then Enter. It works from any box on the page and
  leaves nothing behind in the box the cursor was in. Typing the number in the item box and pressing Enter does
  the same.
- **On a sale or purchase** a scan adds one of the item at the rate the item box would give. The same item again
  makes its last line one more, at the rate and discount that line has. If something is missing (no rate, a
  Serial No.), the item waits in the entry boxes and the line above them says what to do. A purchase needs its
  supplier first, as it always did.
- **No Scan button on the bills** (owner, 2026-12-27): scanning is all it takes. So a phone's camera can't add
  items there; a Bluetooth scanner can.
- **Which item:** the one with that barcode, an active one first (an MDA import can bring twins), else the one with
  that Item Code, for a shop that prints its own labels.
- **A tyre's Serial No. can be scanned too.** On a sale it adds that piece, with its item. On a purchase, serials
  scanned while an item with Serial No. is in the entry boxes are its new pieces.
- **An unknown barcode** asks "Which item is this?" once and keeps it on the item. That needs the right to use
  Stock Item; without it the item is added to the bill, but the barcode isn't kept.
- **The camera** (the Scan button beside Barcode on Stock Item, and only there) reads the barcode on the device
  itself: no picture is sent anywhere. Browsers allow it only on https or localhost.
- Returns, vouchers and Stock Journal have no scanning.
- **Quantity in the table** (2026-12-26, owner): on both bills the Qty. of a line can be typed over in the table
  itself. Enter or leaving the box keeps it; Esc, nothing or 0 leaves the old one. A sale checks the stock first.
  A line with Serial Nos. is still changed in the entry boxes, as its numbers go with the quantity.

### 10.2 A supplier's bill read into a purchase (2026-12-26, owner; not in MDA)

- **The sample.** In Ledger Creation a ledger under Sundry Creditors, or a sub group of it, has a **Purchase Bill**
  button beside Under Group. It takes one of that supplier's bills (PDF, Excel .xlsx or CSV), shows what it read
  each column as, and the owner can change any of them. The format is saved with the ledger
  (`supplier_formats`), and removed when the ledger leaves Sundry Creditors.
- **Select Invoice.** On a purchase, choosing a supplier with a saved format brings this button. A scanner goes on
  working beside it. The chosen bill's items go into the table with quantity, rate, discount, GST and MRP, and
  its number and date into the supplier's own No. and Date.
- **Nothing is sent or kept.** The file is read in the browser. Only the columns, the file's name and which of our
  items the supplier's names mean are stored.
- **New names** are asked about once, all in one window: a new Stock Item (HSN, unit, GST, MRP and purchase rate from
  the bill) or one of ours. Making items needs the right to use Stock Item. The answer is kept with the supplier.
- **The bill's GST is used**, also where Stock Item has another rate; a bill that shows none gets the item's.
- **Please Check** lists what doesn't agree: the total isn't printed on the bill, another GSTIN, another GST rate, lines
  with no price or quantity (free goods), and charges or an advance at the foot. Those are never added silently.
- **How it reads** (`packages/core/src/supplier-bill.ts`): from the headings, from what stands under them, and from
  the sums themselves (quantity × rate less discount is the amount). A PDF gives close columns as one piece of text
  ("20079990 24") and a long name as lines above and below its figures. So a page is read twice, word by word and in
  the pieces as they come, and the reading that agrees with the bill's own total is taken.
  `packages/core/test/made-up-bills.txt` holds the layouts it is tested on: add a new one there when a supplier's bill
  isn't read (made up, never the supplier's own).
- **Not yet:** a photo or a scanned PDF. It says so in plain words.

### 10.3 MRP and the rate (2026-12-26, owner; not in MDA)

- **Rate = MRP less its GST** (`mrpLessGst`): MRP ÷ (1 + GST Rate), by the item's own GST Rate, so that the rate with
  GST on top is the MRP again. 118 at 18% is 100.
- **Stock Item:** Sale Rate fills itself when MRP, GST Rate or Tax Type changes. It can still be typed over, and
  opening an old item changes nothing.
- **Purchase:** when an Admin ticks **Show MRP in Purchase Invoice** (Company Settings › Item Entry), an MRP box comes
  beside Rate. A new MRP works the Rate out again. It stays on that bill (`purchase_lines.mrp`); Stock Item keeps its own.
- **Sales (2026-12-27, owner):** the same, by its own tick, **Show MRP in Sales Invoice** (`companies.sales_mrp`,
  `sale_lines.mrp`). An item brings its MRP and its Sale Rate; without a Sale Rate, the Rate is its MRP less GST, typed
  or scanned. The printed bill doesn't show the MRP.

## 11. Company and financial year

**Company:**
- Name is required. GSTIN and PAN are optional, but validated if entered. Mobile, email and PIN are not validated (Q-10).
- Code = `'C'` + the first 6 alphanumerics of the name (uppercase) + `'_'` + epoch milliseconds.
- StateCode = the first 2 characters of the GSTIN. It is not cross-checked against the State dropdown.
- Fin. Year From and Books From are free text (default `1-Apr-26`) and are not used to open a book.
- Bank details are printed on invoices.
- Delete removes the company and its year rows.

**Financial year:**
- YearName must match `^\d{4}-\d{4}$`.
- YearCode is the last two digits of each half, so `2026-2027` gives `2627`.
- From and To dates are required, picked within 2000–2100. They are not otherwise checked (Q-06).
- `UNIQUE(company, YearCode)` → `Year … already exists for this company`.
- Creating a year creates and seeds its book (§3).

**Year-end carry-forward (beyond MDA, added 2026-11-12; `@qi/services` carry-forward.ts).**
- **When it runs.** "Copy from previous year" is ticked by default when the company has a year ending before the new one starts. It applies only when the year's book is new.
- **What it copies:**
  - all masters (groups, ledgers, misc lists, stock items);
  - users and Role Permissions;
  - voucher numbering, with numbers restarting at 1.
- **Openings,** as on the previous year's last day, by the Balance Sheet's own rules:
  - Assets and Liabilities ledgers open with their closing balance.
  - Income and Expenses ledgers open at nil.
  - The year's net profit (Cr) or loss (Dr) is added to the **Profit & Loss A/c** ledger, which is made under Reserves & Surplus (L003) if missing.
  - Stock items open with closing quantity, and value = quantity × MDA's stock rate (0 when quantity ≤ 0).
- **Not carried:** unpaid bills one by one; each party opens with one total.
- **Refresh Opening Balances** (Company Settings, Admin only, logged):
  - re-runs the openings from the previous year;
  - changes only ledgers and items that exist in both years;
  - replaces any hand-typed openings.

**Creating a company** does not create a year (Q-05).

**FY guard:**
- Date pickers are limited to `fyFrom..fyTo`.
- The default date is today, or `fyFrom` if today falls outside the year.
- Services reject dates outside the year.
- Exception: the purchase Order Date is not limited.

---

## 12. Dashboard (`dashboard_service.dart`)

| KPI | Formula |
|---|---|
| Stock value | For each active item: (OpQty + Σ(In−Out)) × rate, where rate = PurRate if above 0, else SaleRate. Opening = OpValue if above 0, else OpQty × rate. Trend = % change versus opening, or the signed ₹ movement if opening is 0. **Web app:** when both rates are 0, the last purchase price is used (owner's choice, 2026-10-07; REPORTS.md). |
| Today's sales | Σ NetAmount of active `sales` for today. Trend versus yesterday. A 7-day series (today is the 7th day) feeds the bar chart. |
| Cash balance | Σ ±OpBal of ledgers directly in A003 + Σ(Dr−Cr) on active vouchers for those ledgers. Trend = today's movement. |
| Pending bills | BillRef `New` rows are bills raised; all other RefTypes are settlements, summed per party and applied to bills **oldest first**. A bill is open if more than 0.005 remains unpaid. It is overdue if BillDate + ledger CreditDays is before today. |
| Recent transactions | The 5 newest active vouchers. Party = the ledger, falling back to the sale CustName, then the purchase supplier. Direction comes from the kind map (SAL, RCP, BNK, JNL, DRN, PRT, STJ count as inflow). Time label: "Just now / Nm ago / Nh ago / Yesterday / N days ago / dd-mm-yyyy". |

**Quick actions:** New Purchase, New Sale, Receipt, Payment, Journal Entry, New Party.

**Formatting:** Indian grouping (`18,42,350`); compact form K / L / Cr. The greeting depends on the hour: before 12 morning, before 17 afternoon, otherwise evening.

---

## 13. Printing

**Receipt / Payment voucher** (`voucher_print.dart:292-462`). A4 page, 28 pt margin, one bordered box.

1. **Company block:**
   - Name in upper case, bold, underlined
   - Address and City/State
   - Phone, Mobile, Email
   - `GSTIN: … PAN: …`
2. **Title:** Cash Receipt, Bank Receipt, Cash Payment or Bank Payment.
3. **Body:**
   - Voucher No., Date (`dd-MM-yyyy`)
   - For bank receipts only: "Debited in A/c <BANK>"
   - Party label: "Received On Account Of" or "Payment Made On Account Of"
   - Party details: name, Father's Name, address, contact, email
   - "A Sum Of" followed by the amount in words
   - "By Cash/Bank" and the amount
   - "On Account Of" followed by the narration, or `Amount received|paid[ Ag. <RefNo>]`
4. **Footer:** "For <COMPANY>" and "(Authorised Signatory)". Below the box: a timestamp. MDA's "An MDA Softwares" line is **left out** (§15).
5. **Errors:** printing a cancelled voucher is refused: `… has been cancelled and cannot be printed.`

**Amount in words:**
- Format: `Rupees <words>[ and <paise> Paise] Only`.
- Units: Crore (recursive), Lakh, Thousand, Hundred.
- Paise = round((amount − floor) × 100).

**New templates** (MDA had placeholders): GST tax invoice for sales, Journal/DN/CN vouchers, and master lists.

---

## 14. Quirk register — all kept as is

**Owner decision (2026-10-02):** everything in MDA was kept deliberately, so **every behaviour below is ported exactly as it is.** Nothing changes unless the owner asks for it. When a change is requested, update the row here and the code in the same PR.

The register stays as a map of non-obvious behaviours, so no one "fixes" them by accident.

**Superseded (2026-11-14, user's request: "every option must work"; the app is an upgrade of MDA).** The rows below now describe what MDA did. These are **fixed**; the code comments name each one:

- **Masters:** Q-10 (ledger GSTIN, PAN and email checked; company email and PIN), Q-11 (ledger Country, Aadhar, Sales Executive and Reg. Type saved; Sales Executive has its own master), Q-15 (duplicate names ignore case), Q-16/Q-17/Q-18 (user-made groups can be updated and removed, built-in ones renamed only; nothing with sub groups or ledgers under it is removed; a moved sub group takes its new parent's type), Q-19 (Stock Item units come from Unit Master), Q-33 (a new item takes its stock group's GST and HSN), Q-34 (the opening-balance date is the open year's), Q-37/Q-38/Q-39/Q-40/Q-41/Q-42 (no duplicate on Update; a unit keeps its long name; nothing in use is removed; items and ledgers can be made inactive).
- **Vouchers:** Q-13/Q-43 (Update writes the bill reference again), Q-14/Q-46 (a note's reason comes back), Q-23/Q-47 (bank vouchers print "By Bank"), Q-24 (inactive ledgers aren't offered), Q-26 (sub groups at any depth are included). Journal, Debit Note and Credit Note print.
- **Bills:** Q-07 (Update keeps the voucher number), Q-08 (a series can start from a chosen number), Q-22 (missing Sale Type or Name is said, not only shown red), Q-27 (stock is checked as on the bill date and in the bill's godown), Q-28 (the bill discount comes off **before** tax and is shared over the lines, so GST is on the discounted value; owner's decision. Since 2026-12-25 a new Food & Dairy bill takes it off **after** tax instead, §5.1), Q-30 (a cash sale picks its Cash or Bank account), Q-49 (a blank purchase narration posts as "Purchase <bill no>"), Q-51 (a cash sale can be to a walk-in customer), Q-52 (the sale's Location is a godown and applies to every line), Q-53 (a reopened bill keeps its customer). Sales Invoice has a Narration. The invoice prints the Mailing Name, Website and items' Print Names.
- **Dashboard and tools:** Q-02 (a new user starts as Viewer), Q-03 (a new year gets the company's users and roles; owner's decision), Q-04 (five wrong passwords lock the user name for 15 minutes), Q-05 (a new company gets the current year), Q-06 (year dates in order, matching the name, not overlapping), Q-31 (cash balance includes sub groups), Q-32 (journals show neither in nor out), Q-36 ("View all" opens the Day Book), Q-54 (the last active Admin can't be demoted or switched off; you can't change your own role).
- **Already fixed earlier:** Q-01, Q-09, Q-12, Q-21/Q-44, Q-25, Q-29, Q-35, Q-45, Q-48, Q-50.
- **Still open:** Q-20 in part (cess and reorder levels are not on the Stock Item form; barcode has been since 2026-12-26, §10.1).


**How the few platform differences are handled.** Where a behaviour physically cannot exist on the web, we use the closest equivalent:
- **Q-01:** `exit(0)` closes the app on desktop; in a browser, Back returns to the login screen.
- **Q-02:** a Flutter debug assertion has no browser equivalent. The New User form opens with role `User` preselected, which is the value Flutter would have stored.

| # | MDA behaviour (ported as is) |
|---|---|
| Q-01 | Back on Manage Years / Company select exits the app |
| Q-02 | New User role defaults to `User`, which is not in the role list |
| Q-03 | Users are stored per company-year book; a new year starts with only `admin`/`admin` (forced password change) |
| Q-04 | No login lockout |
| Q-05 | Creating a company does not create a year; one must be added in Manage Years before anyone can log in |
| Q-06 | FY dates are not checked (From < To, overlaps, match with the name) |
| Q-07 | Editing a sale or purchase deletes its voucher and reposts it with a new SAL/PUR voucher number; the bill number is kept |
| Q-08 | `SALEBILL`/`PURBILL.LastNo` are never updated; bill numbering runs on the highest existing number + 1 |
| Q-09 | The ledger form never sets StateCode; the party state falls back to the GSTIN prefix, or to "unknown", which counts as intra-state. **Retired 2026-10-10:** the State field now decides first (§ "Where the state codes come from") |
| Q-10 | Company mobile/email/PIN and ledger GSTIN/PAN/mobile are not validated |
| Q-11 | Ledger Country, Aadhar, Sales Exec and Reg. Type are shown but not saved |
| Q-12 | The role matrix is shown in User Management but not enforced; only User Management itself checks for Admin |
| Q-13 | Updating a Receipt, Payment, DN or CN removes its BillRef |
| Q-14 | DN/CN reason is not restored on load |
| Q-15 | Duplicate-name checks are case-sensitive (City is the exception) |
| Q-16 | Group: Update/Remove are disabled for top-level groups by mouse, but Enter on the Update button still updates |
| Q-17 | Only Ledger and Sale Type check usage before delete; elsewhere a delete either fails on the foreign key with no message or leaves orphans |
| Q-18 | Re-parenting a sub group keeps its old GrpType |
| Q-19 | The Stock Item unit list is hard-coded and differs from the Unit Master |
| Q-20 | The Stock Item form doesn't show rates, opening stock, MRP, barcode, cess or levels |
| Q-21 | The preview number is passed to save; after a clash it is not refreshed, so the user must press New/Clear |
| Q-22 | Sale form validation text is hidden (font size 0); only the red border shows |
| Q-23 | The bank payment PDF says "By Cash" |
| Q-24 | Receipt/Payment party lists include inactive ledgers |
| Q-25 | Editing the State text on a sale does not change the GST split; only the ledger's state does |
| Q-26 | Customer/supplier lists go one level below A007/L007 only; cash, bank and note lists use an exact group match |
| Q-27 | The sale stock check covers all godowns |
| Q-28 | Bill discount is applied after tax and posted to Discount Allowed |
| Q-29 | Cancel keeps ledger lines and BillRefs; reports filter on Status |
| Q-30 | A cash sale posts to the first A003 ledger by code |
| Q-31 | Cash balance counts only ledgers directly in A003 |
| Q-32 | Journal shows as an inflow on the dashboard |
| Q-33 | Stock Group GST/HSN are stored but not used as item defaults |
| Q-34 | The ledger opening-balance label uses today's date, not the open FY |
| Q-35 | Purchase line Location comes last in the Tab order (reachable by mouse or by picking) |
| Q-36 | Dashboard "View all →" (Recent Transactions) looks like a link but opens nothing; shown as plain text |
| Q-37 | Unit Master's and Godown's Update has no duplicate-name check, so two can share a name; its "This Name Already Exists" never appears |
| Q-38 | Unit Master's and Godown's Save and Update write the name into Misc_Pname too, so updating a seeded unit replaces its long name ("Numbers" becomes "Nos") |
| Q-39 | Unit Master's and Godown's Remove doesn't check whether a stock item or purchase uses it |
| Q-40 | Stock Group's Remove doesn't check whether a stock sub group sits under it |
| Q-41 | Stock Sub Group's Remove doesn't check whether a stock item uses it |
| Q-42 | Stock Item's Remove doesn't check purchases, sales or stock |
| Q-43 | Updating a receipt, payment or note rewrites its ledger lines but writes no bill reference, so its reference is dropped |
| Q-44 | After "Voucher number … is already used. Save again to take the next free number." the screen still shows the same number, so saving again fails the same way until Clear |
| Q-45 | A cancelled voucher opens with its details and the Save button; saving it tries its old number and is refused as already used |
| Q-46 | Reopening a debit or credit note doesn't bring its reason back; it has to be chosen again to update |
| Q-47 | A bank payment prints "By Cash" (receipts print "By Cash/Bank") |
| Q-48 | The Receipt and Payment lists show the date as stored (yyyy-MM-dd); the Journal and note lists show dd/MM/yyyy. **Retired 2026-10-25:** every list shows dd-MM-yyyy |
| Q-49 | A purchase saved with an empty Narration posts an empty voucher narration; MDA's fallback "Purchase <bill no>" never applies, because the box always sends text |
| Q-50 | A cancelled purchase opens with its details and the Save button; saving it tries its own bill number and is refused as already existing (a cancelled sale does the same) |
| Q-51 | A sale's customer can only be picked from Sundry Debtors; there's no walk-in name, even on a cash sale |
| Q-52 | A sale's line Location is the header Location at the moment the line is added; changing the header later doesn't move existing lines |
| Q-53 | Reopening a sale whose customer is no longer listed (inactive or removed) clears the customer link; updating it then saves it without one, and a credit sale is refused |
| Q-54 | User Management's Update has no last-Admin or duplicate check of its own: an Admin can demote or deactivate themselves, and a clashing name shows the database error |

## 15. Branding

**Owner decision (2026-10-02): the product ships unbranded until the build is complete.**
- No company or product name appears on screens or printouts. That means no "An MDA Softwares" footer and no "MDA Inventory" in the status bar.
- Every product-facing name, logo and footer line comes from one config file, `packages/core/src/brand.ts`. All its values are empty or neutral for now: the app title is plain "Inventory", and printouts have no footer line.
- Branding is added at the end by filling in that one file.
- The *customer's* company details (their name, GSTIN, bank) still print on their invoices. That is their data, not our branding.

## Review fixes (2026-11-12)

A full review of the code found the issues below. Each fix has a test in `packages/services/test/review-fixes.test.ts`, `apps/api/test/security.test.ts`, `packages/core/test/gst.test.ts` or `packages/core/test/stock-valuation.test.ts`.

**Security**
- **Live sign-in check.** Every request checks the book cookie against the database. A deleted or deactivated user, or a deleted year or company, is signed out at once. Role and name always come from the database, never from the cookie.
- **Forced password change** is enforced by the server, not only the screen.
- **Backups** are for Admins only, because they hold every user's login.
- **Accounting Vouchers** can only save, change or cancel the seven accounting types: RCP, BNK, PAY, BPAY, JNL, DRN and CRN. The voucher behind a bill, a return or a stock journal can't be changed from there.

**Posting**
- **Ledger codes must exist.** A code that isn't a ledger of the book is refused, for voucher lines, the customer and the supplier.
- **No negative amounts.** Negative discounts, GST rates, bill discount and freight are refused.
- **Voucher numbers with digits in the prefix** count from the number after the prefix. For example, `R26-001` is 1.
- **Returns in parts.** The return that completes a bill gives back what's left of the bill's net, so parts never credit more than the bill. The round-off takes the difference.
- **Editing a bill that has returns** must keep, on each returned line:
  - the same rate, discount and GST rate;
  - the same party and inter-state setting.

**Reports**
- **Trial Balance** shows opening stock as its own Debit row, as Tally does.
- **Trial Balance between dates, group wise** (2026-11-12, user request): From / To dates. Opening Balance = each ledger's balance the day before From (its own opening balance when From is the year's start); Debit and Credit = Active voucher lines between the dates; Closing Dr / Cr = balance on To, so Opening + Debit − Credit = Closing. Ledger wise lists ledgers; Group wise sums them by top-level group (closing netted to one side); clicking a group opens its ledgers. A Group filter limits either view to one group.
- **Credit and Debit Notes in Outstanding and the dashboard:** a note that lowers a party's dues settles their bills. That is a Credit Note to a customer, or a Debit Note to a supplier. Otherwise the note raises a bill of its own. MDA counted every note as a new bill.
- **Dashboard pending bills** ignore post-dated entries, as Outstanding does.
- **FIFO and Average valuation.** Units sold before the stock arrived are a shortfall, which the next stock in fills first.

**GST**
- **GSTR-3B set-off.** Leftover IGST credit goes first to whatever CGST or SGST their own credit can't pay (rule 88A).
- **GSTR-1.** A return to an unregistered buyer against a B2CL bill goes to CDNUR, not off B2CS.
- **HSN quantities** keep 3 decimals.

## Owner Panel (2026-11-13)

Added at the user's request; MDA has none. The software's owner manages every account.

- **Who is the owner:** the server setting `OWNER_EMAILS` (comma-separated). Only a signed-in account with one of those emails sees the **Owner Panel** button (company screen) and can call `/api/owner/*`; anyone else gets 403 "Only the software owner can open this page."
- **Sign-up is closed.** A browser sign-up is refused ("New accounts are created by your software provider.") unless the email is an owner email. The sign-in screen shows Create Account only while no owner account exists yet (`GET /api/setup`).
- **New Account:** Name, Email, Password (at least 8 characters), optional Valid Till. The email must be new ("An account with this email already exists.").
- **Reset Password:** sets a new password and signs the account out everywhere.
- **Block / Unblock:** a blocked account can't sign in ("This account is blocked. Please contact your software provider.") and is signed out at once. Its companies and data are kept.
- **Delete Account (2026-12-26, owner):** in the customer's Account tab, for good. The customer's name has to be
  typed. Their logins, companies and every entry go: a customer with a folder loses the folder, an older one their
  rows in the main folder, all in one transaction. Payments received from them stay in Payments and in the totals,
  under the name they had, marked deleted (`owner_payment.account_name`, `account_email`). Activity records it.
- **Companies Allowed (2026-12-26, owner):** on New Account, filled in from the plan and free to change; empty is no
  limit. Changed, it is kept as this customer's own limit; left alone, the customer follows the plan. Later
  changes are in Plan & Renewal, as before.
- **Valid Till:** the last day the account works, checked against today's date in India. After it the account is shut out on its next click and at sign-in ("This account expired on dd-mm-yyyy. Please contact your software provider to renew it."). A later date, or No Limit, renews it.
- The owner's own account can't be blocked or given an end date.
- The list shows Name, Email, Companies, Created, Last Sign-in, Valid Till and Status (Active / Blocked / Expired / Owner), with a search by name or email.

### The whole panel again (2026-12-27, owner: "complete this whole")

The panel has six tabs: Dashboard, Customers, Plans, Payments, Activity and Settings.

- **Price, received and balance.** A renewal keeps its price (`owner_payment.charged`) beside the money received. A
  customer's balance is every price less every amount received: more than 0 is due, less than 0 is paid in
  advance. "Payment only" records money with no renewal. Payments made before this date have a price equal to the
  amount, so nobody starts with a balance.
- **Messages.** Send Reminder, Login Details and a receipt open a window with the text in English or Hinglish
  (`packages/core/src/owner-share.ts`). It can be changed, copied or opened in WhatsApp; the owner presses Send there.
  Nothing is sent by the app itself. A password is in the text only right after it is set: it is never stored.
- **Payments** can be edited (the money, the mode, the date, the reference and the note, never the months), printed
  as a receipt `R-0001` (the payment's own number; it says it is not a tax invoice), exported to Excel, and
  deleted. Deleting a renewal offers to take Valid Till back, only while Valid Till is still what that renewal gave.
- **Customers:** search, filters (expired, ending soon, balance due, on trial, blocked, archived…), plan, industry and
  sort, an Excel export, and for each customer the number of bills and the last bill's date.
- **Trial** is a label on the customer: it limits nothing by itself. New Account with Free trial gives 15 days; the
  first renewal takes the label off.
- **A login's email** can be changed; the password stays the same and nobody is signed out.
- **Backup Everything** gives one zip with a backup file of each company, and its date is kept. **Delete** on a
  company needs its name typed. Both are in the customer's Companies tab, and their **History** tab lists what was
  done from the panel.
- **Settings** (one row, `owner_settings`): the support name and mobile (shown on the sign-in page to anyone, in My
  Account and under every message), a notice to all customers with an optional last day, the business name, address,
  GSTIN and UPI ID for receipts and reminders, and which version of the website and server is running.
- **Forgotten password.** The sign-in page has no "Forgot password?" and the server has no public way to reset one
  (owner, 2026-12-27: "they have to contact us", for security). The page shows only the support contact; the owner
  sets the new password in the customer's Logins tab. The owner's own is reset on the server (docs/VPS.md).
- **My Account** (`/account`, every login): the plan, Valid Till, companies and logins used, the support contact, and a
  new password with the present one. Other devices are signed out.
- **Last Sign-in** is kept on the login itself (`auth_user.last_sign_in`), so signing out no longer clears it.
- Not built: switching features on or off for a customer or a plan (INDUSTRY-PLATFORM.md §6 needs the owner's three
  decisions first).
