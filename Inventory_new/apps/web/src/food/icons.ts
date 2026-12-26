// A line icon of its own for every page (24×24, stroked, as SECTION_ICONS), so a page is found by
// its picture in the menu and on the section pages (owner, 2026-12-25). Named as in nav.ts.

const PAGE = 'M6 3h9l4 4v14H6zM15 3v4h4';
const SHEET = 'M5 3h14v18H5z';
const BOX = 'M4 10h16v10H4zM4 10l2-4h12l2 4';
const NOTE = 'M3 11h18v9H3zM12 13.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4';
const CALENDAR = 'M4 5h16v15H4zM4 9.5h16M8 3v4M16 3v4';

export const ITEM_ICONS: Record<string, string> = {
  'Group Master': 'M3 5h6l2 2.5h10V19H3zM3 11h18',
  'Sub Group Master': 'M4 4v13h6M4 8h6M10 5h10v6H10zM10 14h10v6H10z',
  'Ledger Creation':
    'M15 19c0-3-2.7-5-6-5s-6 2-6 5M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 8v6M16 11h6',
  'Sales Executive':
    'M12 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M5 20.5c0-4.2 3-6.5 7-6.5s7 2.3 7 6.5M12 14l-1.4 2 1.4 4 1.4-4z',
  'Stock Group': 'M8 3h8v7H8zM3 13h8v7H3zM13 13h8v7h-8zM12 3v2.5M7 13v2.5M17 13v2.5',
  'Stock Sub Group': 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8M8 6l8 4',
  'Stock Item': 'M7 9.5 9 5h6l2 4.5V21H7zM7 9.5h10M9 5V3h6v2M10 13.5h4v4h-4z',
  Godown: 'M3 10l9-6 9 6v10.5H3zM7 20.5V13h10v7.5M7 16.7h10',
  'Unit Master': 'M5 20.5 7 9h10l2 11.5zM12 9a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 12 9M9.5 14.7h5',
  'Sale Type': 'M4 4h8.5l7.5 7.5-8.5 8.5L4 12.5zM8.5 8.5h.01',

  Receipt: `${NOTE}M12 2v6M9 5.2 12 8.2l3-3`,
  Payment: `${NOTE}M12 8.2v-6M9 5.2l3-3 3 3`,
  'Journal Voucher':
    'M12 6c-2-1.4-5-2-8.5-2v14c3.5 0 6.5.6 8.5 2 2-1.4 5-2 8.5-2V4C17 4 14 4.6 12 6zM12 6v14M6.5 8.5h2.5M6.5 12h2.5M15 8.5h2.5M15 12h2.5',
  'Debit Note': `${PAGE}M9.5 14h6`,
  'Credit Note': `${PAGE}M9.5 14h6M12.5 11v6`,

  'Purchase Invoice':
    'M4.5 17H2V6h12v11H8.5M14 10h4l4 4v3h-2.5M15.5 17H14M8.5 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19.5 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  'Sales Invoice':
    'M5 3h14v18l-2.3-1.6L14.3 21 12 19.4 9.7 21l-2.4-1.6L5 21zM9 7h6M9 10h6M9.5 7c4.5 0 4.5 6 0 6l4 3.5',
  'Purchase Return': `${BOX}M9 15h6M12.5 12.5 15 15l-2.5 2.5`,
  'Sales Return': `${BOX}M15 15H9M11.5 12.5 9 15l2.5 2.5`,
  'Stock Journal':
    'M3 13.5h7V20H3zM14 4h7v6.5h-7zM11 6H6.5v4.5M4.5 8.5l2 2 2-2M13 18h4.5v-4.5M15.5 15.5l2-2 2 2',
  // A cracked jar.
  'Tyre Claim': 'M8 3h8v3.5H8zM8 6.5 6 10v11h12V10l-2-3.5M13 6.5l-2.5 4.5 3.5 2.5-3 4 1.5 3.5',

  'Stock Summary': 'M8 4.5H5V21h14V4.5h-3M8 3h8v3.5H8zM8.5 11h7M8.5 14.5h7M8.5 18h4',
  'Stock Register': `${SHEET}M9 3v18M12 9h4M14.3 7.3 16 9l-1.7 1.7M16 15h-4M13.7 13.3 12 15l1.7 1.7`,
  'Sales Register': 'M4 4v16h16M7.5 15l4-4 3 2.5L20 8M16 8h4v4',
  'Purchase Register': 'M3 4h2l2.4 11h10.8L20 7H6.2M9 20h.01M17 20h.01',
  'Claim Register': 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2.2 2.2L15.5 10',
  'Serial No. Status':
    'M4 5v14M7.5 5v14M11 5v8M14 5v5M17 5v5M20.5 5v6M18.5 16.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M17.8 18.3l2.7 2.7',
  'Profit & Loss': 'M7 20V5M3.5 8.5 7 5l3.5 3.5M17 4v15M13.5 15.5 17 19l3.5-3.5',
  'Balance Sheet': 'M3 4.5h18v15H3zM12 4.5v15M3 9h18M6 12.5h3M6 16h3M15 12.5h3M15 16h3',
  'Trial Balance':
    'M12 4v16M8 20h8M5 7h14M5 7l-2.5 6.5h5zM19 7l-2.5 6.5h5zM2.5 13.5a2.5 2.5 0 0 0 5 0M16.5 13.5a2.5 2.5 0 0 0 5 0',
  'Day Book': `${CALENDAR}M8 13h3M8 16.5h7`,
  'Ledger Statement': `${SHEET}M12 10.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8.5 14.5c.3-1.6 1.7-2.3 3.5-2.3s3.2.7 3.5 2.3M8.5 17.7h7`,
  // A bank, and a tick.
  'Bank Reconciliation':
    'M3 9.5 11 4l8 5.5zM5 9.5V17M9 9.5V17M13 9.5V13M3 20h9M14.500 18l2.300 2.300 4.200-4.600',
  Outstanding: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5.5l3.5 2',

  'GSTR-1': `${PAGE}M12.5 17.5v-6M10 14l2.5-2.5L15 14`,
  'GSTR-3B': `${CALENDAR}M9 14.7l2 2 4-4`,
  'GSTR-9': 'M5 3h14v12H5zM9 7h6M9 10.5h6M9 15v6l3-2 3 2v-6',
  'GST Audit':
    'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M20.5 20.5l-5.4-5.4M7.8 10.5l2 2 3.5-3.5',
  'HSN Summary': 'M9 4 7 20M17 4l-2 16M4 9h16M4 15h16',
  'Input Tax Credit':
    'M18 6 6 18M9 7.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0M18.6 16.5a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0',

  'Backup Data': 'M4 4h13l3 3v13H4zM8 4v5h7V4M8 20v-7h8v7',
  'User Management':
    'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 19c0-3 2.5-5 6-5s6 2 6 5M16 5.3a3 3 0 0 1 0 5.5M18 14.3c2 .8 3 2.5 3 4.7',
  'Role Permissions': 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5',
  'Company Settings': 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3M16.5 13h.01M16.5 17h.01',
  'Import Data': 'M12 3v11M8 10.5l4 4 4-4M4 16v5h16v-5',
  Logs: `${SHEET}M8.5 8h.01M11.5 8h4M8.5 12h.01M11.5 12h4M8.5 16h.01M11.5 16h4`,
};

const TYRE =
  'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M15.300 12a3.300 3.300 0 1 1-6.600 0 3.300 3.300 0 0 1 6.600 0M12 3v2.600M12 18.400V21M3 12h2.600M18.400 12H21M5.600 5.600l1.900 1.900M16.500 16.500l1.900 1.900M18.400 5.600l-1.900 1.900M7.500 16.500l-1.900 1.900';
/** Tyre's own pictures, over the ones above. */
export const TYRE_ICONS: Record<string, string> = {
  ...ITEM_ICONS,
  'Stock Item': TYRE,
  // One with a nail in it.
  'Tyre Claim':
    'M19.500 14.500a8.500 8.500 0 1 1-10-10M14 14a3 3 0 1 1-4.500-3.500M12.500 11.500 20 4M17 3.500 20.500 7M7.500 7.500 9 9M5.500 14h2M11 20.500v-2.300M16 19l-1.200-1.800',
};

/** The dashboard's four figures, in its order. */
export const FIGURE_ICONS = [
  ITEM_ICONS['Stock Sub Group']!,
  ITEM_ICONS['Sales Register']!,
  ITEM_ICONS.Outstanding!,
  `${NOTE}M5 8h14M7 5h10`,
];
