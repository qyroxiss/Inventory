# Food & Dairy design: handover

**Status, 24 Dec 2026:** the look, the Dashboard and the Sales Invoice are approved by the owner
("perfect"), for computer and phone, and **built into the app** in `Inventory_new/`. A customer whose
industry is Food & Dairy sees it after the usual sign-in.

- **Built from the approved drawings:** menu, top bar, Dashboard, Sales Invoice.
- **Built in the same style, not drawn first:** Purchase Invoice, the section pages and the five
  Accounting Vouchers pages.
- **Changed since the drawings:** the owner went through the bills and vouchers on the live site and asked
  for changes the same day (see "The bills" and "The vouchers" below). Where the drawings, screenshots or
  `source/` differ from these, the app is right.
- **Still today's layout, inside the new frame:** every other screen, each with its plain-word line.
- **Next:** the owner's comments on the built screens, then Stock Item, one report and the printed bill.

The app's version is `apps/web/src/food/`; how it fits together is in [the main README](../../README.md).

Start by opening [open-in-browser/dashboard.html](open-in-browser/dashboard.html) in a browser: it is
clickable, and New Sale opens the bill. Or look at [screenshots/dashboard.png](screenshots/dashboard.png)
and [screenshots/sales-invoice.png](screenshots/sales-invoice.png).

## What the owner asked for

1. **One login for everyone.** The customer's industry decides which screens open after it.
2. **Same options and business logic as the current app.** Food & Dairy starts as a copy of what the
   app does today. Logic changes only when Shri Durga Enterprises asks for something. That is why
   Claim Register and Serial No. Status are still in the menu, and Tyre Claim is there as Damage Claim.
3. **It must look like part of the Inventory site:** same colours, fonts and shapes. A bright
   multi-colour version was rejected because it "looks totally different".
4. **Modern and eye-catching, and easy for people with very little technical knowledge.**
5. **Not congested.** The last round added space between rows and sections; keep that spacing.

The general working rules (plan first, no commit or push without consent, wording, dates) are in
[CHAT-CONTEXT.md](../../CHAT-CONTEXT.md), section 2.

## The style

- **Colours, light and dark:** the app's own, from `packages/ui/src/styles.css`. Don't add new ones.
  The pictures use only these colours too.
- **Fonts:** Instrument Serif for headings, with the last word in italics ("Sales *Invoice*");
  IBM Plex Sans for text; IBM Plex Mono for figures, codes and small capital labels.
- **Shapes:** square corners, ruled paper, the red double margin line, a 2px ink line under
  headings and a double line under totals.
- **What makes it Food & Dairy:** "FOOD & DAIRY" under the Inventory name, and ink drawings
  (milk carton, ghee jar, delivery truck, shop) that stand on each tile's double line like goods on
  a shelf. Another industry would change the drawings and that label, not the colours.
- **What makes it easy:**
  - a plain-word line under every menu item ("Outstanding: Who still has to pay");
  - no questions or step numbers on the bills: the first version had them and the owner had them removed;
  - one big green button for the main action;
  - words on buttons, not symbols alone;
  - information that can't be edited shown as plain text where possible, not as another box.
- **Size:** 1440 × 860 for a computer, with the normal view fitting without scrolling; 390 wide for
  a phone. Text is 14px or larger, except small captions and secondary figures.

## Files

| Path | What it is |
|---|---|
| `open-in-browser/*.html` | The same screens as normal web pages: double-click to open. Generated. |
| `screens/*.dc.html` | The four finished screens, in the claude.ai Design canvas format. Generated: edit `source/`, not these. |
| `screens/canvas.json` | The layout for putting these four screens on a **new** canvas |
| `screenshots/` | Pictures of every main state |
| `source/screens.mjs` | Theme colours, layout and all screen markup |
| `source/logic.mjs` | What the screens do: menu, item list, totals, Enter key, saving |
| `source/art.mjs` | The drawings |
| `source/content.mjs` | Menu, plain-word lines, icons and sample figures |
| `source/browser.mjs` | Makes the double-click pages from the canvas screens |

## Working on it

From `source/`, with Node 22.18 or newer (nothing to install):

```
node build.mjs            rebuild screens/ and open-in-browser/ from source/
node test.mjs             test the Sales Invoice: add, edit, remove, discounts, Enter key, save
node check-with-app.mjs   compare menu, words and colours with the app's code
node preview.mjs          redraw screenshots/ (needs Chrome or Edge)
```

`check-with-app.mjs` expects the app's code in the `Inventory/` folder beside `Inventory_new/`. If it
is somewhere else, give the path: `node check-with-app.mjs ../path/to/app`. The design was checked
against `qyroxiss/Inventory`, `main` at `0a8a316`.

To add a screen: write its markup in `screens.mjs` with the same `shell()`, add it and its phone
version to the list at the bottom, and link it from the menu in `logic.mjs` (`links`). For the
double-click version, add it to `PAGES` in `build.mjs`.

## Seeing and sharing it

**Everything needed is in this folder. No particular Claude account is required.** The owner continues
this work from a different Claude account, so don't rely on the old account's page or chats.

- **To click through it:** open `open-in-browser/dashboard.html` in any browser. Make the window narrow
  to see the phone version. The fonts load from the internet; without it, similar ones are used.
- **To show new work:** add the screen, run `build.mjs`, and send the owner the page to open. If this
  Claude has the claude.ai Artifacts tools, it can also make a new Design canvas and upload the files
  in `screens/` under `project/`, including `canvas.json`.
- The first canvas, <https://claude.ai/artifact/XzGrWUVSbJYS58mXcA8x1n>, is private to the original
  account. If you are signed in to that account, read the live files before replacing any, send only
  changed ones, and add to its `canvas.json` instead of overwriting it.

## Where the design differs from the original app

The options are the same. These are layout choices. The Tyre look now shares the menu, background,
movement, Dashboard and section pages (see "The Tyre look"); the bills and vouchers are Food & Dairy only.

- **Menu:** a section opens a panel with cards and plain-word lines, instead of a separate page.
- **Background:** `#ebe7dd` inside a company, a touch darker than the drawings' `#f1eee6` (owner's
  request, 24 Dec 2026). It is set in `apps/web/src/food/food.css`; dark mode is unchanged.
- **Hiding the menu** (owner's request, 24 Dec 2026, not in the drawings): on a computer, Hide in the top
  bar slides the side menu away and the page takes its room; the same button, now Menu, slides it
  back. The choice is remembered on that computer. First tried as a menu over a dimmed page: the
  owner didn't like that.
- **Movement** (owner: "smooth and flashy along with modern touch"): the menu slides, its rows and a
  section's cards follow one another, and the green runs in from the left on a row. All of it is off
  when the computer or phone asks for less motion.
- **Dashboard:** Quick Actions are picture tiles, New Sale is green, and the date sits on the right.
- **A section's page:** clicking another section in the menu opens that one in its place, never both.

**The bills** (owner's request, 24 Dec 2026):

- No step numbers, no questions ("Who is buying?") and no plain-word line beside the heading.
- Sales, first line: Sale Type, Bill No, Date, and Cash or Credit. Second line: Name with + New, then
  Other Details. Location, Cash / Bank A/c and a walk-in customer's State are in Other Details.
- Purchase, first line: Purchase No., Purchase Date. Second line: Supplier Name with + New, then Other
  Details. Supply With, No., Date and Location are in Other Details. Supply With and No. stay compulsory: if one is
  empty, Save opens Other Details at that box.
- Location is optional and starts with the first godown in the list.
- State and GST aren't shown. The rule is unchanged: same state as the company, CGST + SGST; another
  state, IGST.
- **Scanning needs no button** (owner, 27 Dec 2026): a USB or Bluetooth scanner works from any box on both bills.
  The Items line says what it last added (on a phone, the line below it). The line it went to flashes
  green, and an unknown barcode asks "Which item is this?" once. The rules are in docs/LOGIC-SPEC.md §10.1.
- On a purchase, **Select Invoice** comes on the Items line when the supplier's bill format is kept in Ledger Creation
  (26 Dec 2026, §10.2). On both bills an **MRP** box comes beside Rate when an Admin has chosen it for that page, with
  the MRP under the Rate in the table (§10.3). The Qty. of a line is a box in the table, to type over.
- The item goes on one line of boxes; Quantity, Rate, discount, Tax and Amount on the next.
- The item table is always there, headings too, with every column of the usual screen. In a narrow space
  the code and HSN go under the name and each percentage under its amount; on a phone, cards.
- After the taxes, Total Amt: the line's full amount. Where the columns don't all fit, Amount (before tax)
  is the one left out, never Total Amt.
- CGST and SGST are always the same figure (the rule is in docs/LOGIC-SPEC.md, section 5).
- The totals stay in a panel on the right, − and + stay beside the quantity, and saving shows a "Bill
  saved" popup with the print button and New Bill.

**The vouchers** (owner's request, 24 Dec 2026):

- The heading is the open voucher's own name. The other vouchers are listed at the right of the page, or
  as tabs above it on a tablet or phone.
- Receipt and Payment: Add, under Narration, puts the entry in the list below; Save writes them all under
  **one voucher number**, so printing or cancelling it covers every party in it. One entry can be saved
  without Add. The usual look opens such a voucher to look at, print or cancel, not to change.
- Journal Voucher, Debit Note and Credit Note: smaller boxes, and the entries are a grid typed in directly.

**Totals, page sizes and the name** (owner's request, 25 Dec 2026):

- Sales Invoice: the discount comes off the **Total**; GST stays on the full value. With a % typed, Discount
  Amount shows what it comes to; an amount typed there takes the %'s place. The same on Purchase.
- Purchase Invoice: the same Discount above Freight, and a Round Off that fills itself and can be typed
  to match the supplier's bill. Changing an item, the discount or the freight makes it automatic again.
- Pages fit without scrolling on a computer. A long bill or report scrolls inside its own grid, with the
  headings staying put; short windows get tighter spacing (the last block of `food.css`).
- Nothing typed is kept once a page is left. Opening the page you're on again starts it empty.
- The product is "Q Inventory" everywhere, and so is its logo: Qyroxis's symbol as the Q, then
  "_Inventory._" in the heading font (../brand/README.md). Never redraw the Q, and never change the website's fonts to suit a logo.
- Reports has GSTR-9 (docs/design/GST-REPORTS.md).

**Delete in the lists** (owner, 26 Dec 2026): in Show All and View, on Sales, Purchase, both returns, Stock
Journal, Damage Claim and the five vouchers.

- The Admin only. A bin on every row; a tick box on every row and one in the headings for all of them, then a
  red Delete at the bottom with how many and how much. Only ticked rows that are on show are deleted.
- One warning before anything goes: what, how much, what is corrected, and to use Cancel instead for a bill
  the customer already has. A bill that has to stay is named with the reason.
- The rows slide away, the page clears if it was showing one of them, and the next number follows.
- Written once, in `ListDelete.tsx`; the lists themselves are the usual look's, which shows none of this.

**Damage Claim** (owner, 26 Dec 2026: "why is there Tyre Claim option in the Food and Dairy version? … rename
it"): the Tyre Claim page under a name that fits, with "item" for "tyre" and "Batch / Serial No."
(`claimWords.ts`, `PAGE_NAMES` in `words.ts`). The page, its boxes, its rules and its permission are the same.

**Phones and tablets** (owner, 25 Dec 2026: "I don't like the mobile version of this website. No logo or
any icons visible anywhere?"). Replaces the phone drawings here. Below 1024 px:

- **Top:** the logo, the company with its year (tap to change it) and Quick find. It slips away while the
  page is read downwards and is back at the first pull up.
  The year is a green tag of its own below the company's name, as "FY 2026-27" (owner: "like they are
  overlapped").
- **The dashboard has room** (owner, 25 Dec 2026: "it is looking congested"): 24 px between its parts, each
  figure a card of its own, the four small actions two across, the day above the greeting. The line "Here's
  what's happening..." is left out on a phone. Below 440 px a figure's picture stands above its name.
- **At the thumb:** Dashboard, Transactions, a green **+ New** with the six quick actions, Reports, Menu.
  Every button has its picture **and** its word. The menu is a page of picture tiles, two across.
- **Every page has its own picture** (`icons.ts`), the same one on its card, in the menu and in Quick find.
  On a computer it shows on the section's cards only.
- **The main button is always in view:** a bill has its total beside Save, a voucher or a master has its
  buttons in one bar, a report has its Total.
- **A report is cards,** two across on a tablet, so nothing is cut off at the side: the name, the figure
  that matters, the date and number, then "All details" for every column. On paper it is still the
  table. A new report marks its main figure with `main: true` on the column.
- Boxes are 44 px high with 16 px letters (an iPhone zooms in on smaller ones). Popups without boxes to
  type in come up from the bottom. Checked at 320, 360, 390, 464 (the owner's phone)
  and 820 px, light and dark.
- The first login page shows the big logo first, in **both** looks; it is the one page they share.
- It is all in `phone.tsx`, `phone.css` and `ReportCards.tsx`, and serves the Tyre look too since 26 Dec.

**The second login page** (owner, 25 Dec 2026: "the second login page still needs improvement"): company,
year, then User Name and Password. The sign-in form is **the customer's own shop**: the company's name on
the signboard, the year on a tag hanging from the awning, and milk, ghee and a bill standing on the Sign In
button like a counter. On a computer a road runs across the foot of the page and a van drives up to the
shop; with four or more companies the list takes the van's place. On a phone the shop comes first, Change
on its sign goes to the companies, and New Company, Manage Years and Import from MDA are picture tiles.

- What it does is unchanged: `BooksScreen.tsx`, `BookIndex.tsx` and `SignInPanel.tsx` serve both looks, with
  one sign-in form. `food/ShopFront.tsx` and `food/books.css` are the shop. The Tyre look has a tyre shop here (below).
- Each company is a card with its number, state and years. The A–Z strip shows from eight companies up.
- The awning unrolls, the tag swings and the van arrives once, as the page or another company opens. A
  wrong password gives the shop a small shake. Nothing moves when the device asks for less motion.

**Never drawn:** the Other Details, + New, Quick find, Change Year and Logout popups; the Serial No.
boxes; IGST columns; editing or cancelling a saved bill. The app uses its usual popups for these.

All figures, shops, items and codes in the design are samples. Shri Durga's real items aren't used.

## The Tyre look

The owner, 26 Dec 2026: "we should also improve the other industry". They chose **same family, tyre
character** (same colours, fonts and layout, with tyre drawings and words) and **only the look**: its bills,
vouchers and lists keep working exactly as they do. So the State and GST boxes, the discount off the Sub
Total, one party per Receipt or Payment, and the name Tyre Claim all stay, and there is no Delete in lists.

It is done in three steps, each shown to the owner before the next:

1. **Menu, Dashboard, phone design, second login page.** Built and pushed 26 Dec.
   The shop has a steel shutter that rolls up once, tyres and a bill on the counter, and a truck of tyres.
2. Sales and Purchase, with serial numbers easier to enter. Not started.
3. Vouchers, lists, Tyre Claim and Serial No. Status. Not started.

- One set of files draws both looks; `apps/web/src/trade/trade.tsx` holds what differs. A change to the frame
  reaches both, so look at both.
- The styles hang on `html.book` (any open company), not on an industry.
- Accounts from before industries existed are Tyre, so they get this look too.

## Questions still open

- How does Shri Durga sell: a salesman and van, or shops calling and walking in?
- Have they agreed to a trial or a date?

## Found in the app's code, for when logic changes start

- Pieces per carton (`altUnit`, `convFactor`) can't be entered on any screen; only the MDA import
  fills them.
- A free item billed at a rate of 0 is still valued at average cost, so 10 bought at ₹100 plus 1 free
  shows ₹1,100 of stock.
- Stock in hand and Stock Summary round quantities to 2 decimals, which matters for loose items
  sold by the kg.
- On both sample supplier bills the app's maths gives the same net amount to the rupee; CGST and SGST
  differ by a few paise.
- "Latest item line first" (5 Dec) isn't on any branch pushed to GitHub.
