// The plain-word line under every menu section and page of the Food & Dairy look, so nobody has
// to know what "Outstanding" or "GSTR-3B" means to find it (approved design, 2026-12-24:
// design/food-dairy). Names stay the app's own; these lines only explain them.

/** Pages this look calls by a name of its own: a claim here is for spoiled or broken goods, not a
 *  tyre (owner, 2026-12-26). The page itself, its permission included, stays the app's. */
export const PAGE_NAMES: Record<string, string> = {
  'Tyre Claim': 'Damage Claim',
};
export const foodName = (page: string) => PAGE_NAMES[page] ?? page;

export const HELP: Record<string, string> = {
  Dashboard: 'Today at a glance',
  Masters: 'Items, customers, godowns',
  'Accounting Vouchers': 'Money in and out',
  Transactions: 'Sales, purchases, returns',
  Reports: 'How business is doing',
  'GST Reports': 'For your GST returns',
  Tools: 'Settings, users, backup',

  'Group Master': 'Groups for your accounts',
  'Sub Group Master': 'Smaller groups inside a group',
  'Ledger Creation': 'Add a customer or supplier',
  'Sales Executive': 'People who sell for you',
  'Stock Group': 'Main types of goods',
  'Stock Sub Group': 'Smaller types inside a group',
  'Stock Item': 'Add goods you buy and sell',
  Godown: 'Places where you keep stock',
  'Unit Master': 'Pcs, Kg, Box and so on',
  'Sale Type': 'Kinds of sale bills',

  Receipt: 'Money you received',
  Payment: 'Money you paid',
  'Journal Voucher': 'Adjust between two accounts',
  'Debit Note': 'Claim an amount from a supplier',
  'Credit Note': 'Give an amount back to a customer',

  'Purchase Invoice': 'Bill for goods you bought',
  'Sales Invoice': 'Bill for goods you sold',
  'Purchase Return': 'Goods sent back to a supplier',
  'Sales Return': 'Goods a customer gave back',
  'Stock Journal': 'Move or adjust stock',
  'Tyre Claim': 'Claim for damaged or expired goods',

  'Stock Summary': 'Stock you have and its value',
  'Stock Register': 'Every in and out of an item',
  'Sales Register': 'List of all sales',
  'Purchase Register': 'List of all purchases',
  'Claim Register': 'List of all claims',
  'Serial No. Status': 'Find a piece by its number',
  'Profit & Loss': 'What you earned and spent',
  'Balance Sheet': 'What you own and what you owe',
  'Trial Balance': 'Check that accounts match',
  'Day Book': 'Everything done in a day',
  'Ledger Statement': "One party's full account",
  Outstanding: 'Who still has to pay',

  'GSTR-1': 'Sales details for GST',
  'GSTR-3B': 'Monthly GST summary',
  'GSTR-9': 'Yearly GST return',
  'GST Audit': 'Find mistakes before filing',
  'HSN Summary': 'Totals for each HSN code',
  'Input Tax Credit': 'GST you can claim back',

  'Backup Data': 'Save a copy of your data',
  'User Management': 'Add people who can log in',
  'Role Permissions': 'Choose what each person sees',
  'Company Settings': 'Change how the app works',
  'Import Data': 'Bring data from old software',
  Logs: 'See who did what',
};

/** The line under each dashboard tile, by Quick Action name. */
export const TILE_HELP: Record<string, string> = {
  'New Sale': 'Make a bill for a customer',
  'New Purchase': 'Add goods you bought',
  Receipt: 'Money you received',
  Payment: 'Money you paid',
  'Journal Entry': 'Adjust your accounts',
  'New Party': 'Add a customer or supplier',
};

/** The line under each dashboard figure, in the dashboard's order. */
export const FIGURE_HELP = ['Goods in your shop', 'Sold today', 'Not yet paid', 'Cash in hand'];
