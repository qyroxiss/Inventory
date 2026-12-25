# Logo

The logo in use is under "With the Qyroxis logo" below. The first part is the older green mark, kept for
reference. **The browser tab, bookmarks and a phone's home screen still use it**: the owner asked on
2026-12-25 to "keep the favicon as inventory only", so the Q isn't used there.

## The older mark (now only the browser tab's icon)

**Status:** designed on 2026-10-03, at the owner's request, for later use. The app stays
**unbranded** until the owner says otherwise — nothing here is wired into the site or build.
This is just the asset, ready for when that changes.

It matches the favicon exactly: same mark, same colours, nothing invented beyond that.

|          |                                                                                                                                                            |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mark     | the favicon's ledger-ink stroke + red tally square ([../../apps/web/public/favicon.svg](../../apps/web/public/favicon.svg))                                |
| Wordmark | "Inven*tory.*" — Instrument Serif, second half italic, as already built on the account sign-in screen                                                      |
| Colours  | green `#0c5c3c` (the app's `--primary`), cream `#fbf9f3` (`--card`), red `#c4503c` (`--ledger-margin`), ink `#1c1b18` / `#ece8de` for the two text colours |

## Files

- `logo-horizontal-light.png` — mark + wordmark, side by side, for a cream/white background
- `logo-horizontal-dark.png` — the same, for a dark background
- `logo-horizontal-transparent.png` — the light version with no background fill, to place on anything
- `logo-stacked-light.png` — mark above wordmark, for a square space (social preview, a splash screen)

All are @2x (crisp at normal display size, scale down as needed). The name "Inventory" is still a
placeholder, same as the rest of the app; when the product gets its real name, only the wordmark
changes — the mark stays.

## If this needs to be rebuilt or resized

The wordmark is plain Instrument Serif at 96px (horizontal) or 56px (stacked), 0.85 line height,
-0.01em tracking, second half (after splitting the name in the middle) in italic with a trailing
period — exactly `Wordmark()` in
[apps/web/src/screens/AccountScreen.tsx](../../apps/web/src/screens/AccountScreen.tsx). There's no
separate source file for the lockup; regenerate it from the favicon SVG and that same component's
styling if a different size or format is needed.

## With the Qyroxis logo (in use since 2026-12-25)

The owner's own logo files are in [qyroxis/](qyroxis/): the Q alone and the whole word, each for a light
and a dark background. The site draws them in
[apps/web/src/components/Logo.tsx](../../apps/web/src/components/Logo.tsx), traced from these files.

- **The name is "Q Inventory", everywhere** (owner, 2026-12-25): the logo, the browser tab's words, the bottom bar,
  "Printed by" lines, two-step login, a phone's home screen and messages. `packages/core/src/brand.ts`
  has it as text.
- The logo is in **the site's own heading font**, Instrument Serif: the first word upright, the second in
  italics, as in every page heading ("Sign _In_", "New _Sale_").
- Its Q is Qyroxis's symbol, unchanged. The full stop is that symbol's blue dot.
- **Big, on the sign-in page** (`LogoHero`): the Q above "_Inventory._", with STOCK · SALES · PURCHASE ·
  ACCOUNTS · GST under it. As the page opens, a box, a milk carton and a tyre drop into the Q and its dot
  grows with each, like stock being counted in; the name rises letter by letter, and a drop hops from the
  Q to become the full stop. It takes about two seconds, once, and never holds up signing in. After that
  the dot leans a little towards the pointer.
- **Short, in the menu and the top bars** (`Logo`): the Q leads. In the Food & Dairy menu it stands as tall
  as both lines, "_Inventory._" and FOOD & DAIRY, which start and end together. At that size the letters
  are drawn a hair thicker, so their thin strokes don't fade. The dot drops in and the drop hops when the
  app opens and when the logo is pointed at; when another page opens, the dot only gives a small bob.
- **The waiting sign** (`Waiting`): the Q with its dot bouncing, beside "Loading…". `apps/web/index.html`
  shows a larger one while the app itself is on its way, on a slow connection.
- With animations turned off on the computer or phone, nothing moves and the logo is simply there.
- The blue is Qyroxis's `#004aad`; in dark mode `#2f74e6`, or the small dots would be lost.
- As files, for use elsewhere: `q-inventory-light.svg`, `q-inventory-dark.svg` (big) and
  `q-inventory-short-light.svg`, `q-inventory-short-dark.svg`.
- The icon files (`apps/web/public`: the browser tab, bookmarks and a phone's home screen) are the original
  Inventory mark, not the Q (owner, 2026-12-25).

Turned down by the owner on 2026-12-25, so don't go back to them: "by Qyroxis™" in words; "Qyroxis
Inventory" in full, which took too much room in the menu; the bold
QYROXIS lettering with "Inven*tory.*" (the two didn't blend); and "inventory" in Poppins, the lettering
of QYROXIS (not the website's font, which must not change).
