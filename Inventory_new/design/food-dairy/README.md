# Food & Dairy design: handover

**Status, 24 Dec 2026:** the look, the Dashboard and the Sales Invoice are approved by the owner
("perfect"), for computer and phone, and **built into the app** in `Inventory_new/`. A customer whose
industry is Food & Dairy sees it after the usual sign-in.

- **Built from the approved drawings:** menu, top bar, Dashboard, Sales Invoice.
- **Built in the same style, not drawn first:** Purchase Invoice (the same three steps) and the section
  pages. The owner hasn't approved these two yet.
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
   Tyre Claim, Claim Register and Serial No. Status are still in the menu.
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
  - long forms split into numbered questions, with the number in the page margin;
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

## Where the design differs from the Tyre look

The options are the same. These are layout choices:

- **Menu:** a section opens a panel with cards and plain-word lines, instead of a separate page.
- **Hiding the menu** (owner's request, 24 Dec 2026, not in the drawings): on a computer, Hide in the top
  bar slides the side menu away and the page takes its room; the same button, now Menu, slides it
  back. The choice is remembered on that computer. First tried as a menu over a dimmed page: the
  owner didn't like that.
- **Movement** (owner: "smooth and flashy along with modern touch"): the menu slides, its rows and a
  section's cards follow one another, and the green runs in from the left on a row. All of it is off
  when the computer or phone asks for less motion.
- **Dashboard:** Quick Actions are picture tiles, New Sale is green, and the date sits on the right.
- **Sales Invoice:**
  - three steps, with the totals in a panel on the right;
  - − and + beside the quantity, and "Edit" / "Remove" as words;
  - State and GST are plain text. For a buyer who isn't a saved customer, State must stay a
    drop-down, as in the app;
  - the table puts code and HSN under the item name, and each percentage under its amount;
  - saving shows a "Bill saved" popup with Sale Print and New Bill.
**Never drawn:** the Other Details, + New, Quick find, Change Year and Logout popups; the Serial No.
boxes; IGST columns; editing or cancelling a saved bill. The app uses its usual popups for these, and
the bill screens fit the rest into the same three steps.

All figures, shops, items and codes in the design are samples. Shri Durga's real items aren't used.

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
