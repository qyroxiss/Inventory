// Every product-facing name, logo and print footer comes from here.
// The product shipped unbranded at first (docs/decisions.md D-17); since 2026-12-25 it is "Q Inventory",
// the Q being Qyroxis's symbol (apps/web/src/components/Logo.tsx, which draws the name as letters).
// Customers' own company details are data, not branding.
export const brand = {
  appName: 'Q Inventory',
  /** Shown in the status bar, as MDA's "v1.0.0". */
  version: '1.0.0',
  logoUrl: null as string | null,
  printFooter: null as string | null,
};
