// Stock Item, ported from MDA-Inventory lib/stock_item_page.dart (Part_Master).

// The Unit list is Unit Master's (MDA's page had its own fixed list: Q-19, fixed 2026-11-14).

/** "Tax Type" (stored as RegType). */
export const TAX_TYPES = ['Taxable', 'Non GST', 'Nil Rated', 'Exempt'] as const;
export const TAXABLE = 'Taxable';

/** GST Rate, shown only when the Tax Type is Taxable. The field also takes typed text. */
export const ITEM_GST_RATES = ['0%', '0.25%', '1.5%', '3%', '5%', '6%', '9%', '12%', '18%', '28%'];

export const stockItemMessages = {
  required: 'Required',
  duplicateCode: (code: string) => `Item Code "${code}" already exists.`,
  /** Verbatim, double period and all. Case-sensitive. */
  duplicateName: 'Item Name is Already Exists..',
  /** No code in this one, unlike the other masters (stock_item_page.dart:169). */
  saved: (name: string) => `Stock Item "${name}" saved`,
  updated: (name: string) => `Stock Item "${name}" updated`,
  /** MDA shows this with the error/red colour even though it is a success message. */
  removed: (name: string) => `Stock Item "${name}" removed`,
  /** Added 2026-11-14 (MDA removed it anyway, orphaning its stock and bill lines: Q-42). */
  inUse: (name: string, count: number) =>
    `"${name}" is used in ${count} entry(ies) and cannot be removed. Mark it inactive instead.`,
  updateConfirm: (name: string) => `Update record "${name}"?`,
  deleteConfirm: (name: string) => `Remove "${name}"?\nThis cannot be undone.`,
  noneFound: 'No stock items saved yet.',
  /** Purchase Rate and Sale Rate are added here; MDA's table has them but its form doesn't. */
  invalidRate: 'Enter a valid rate',
  invalidQty: 'Enter a valid quantity',
  /** Barcode (2026-12-26): one barcode is on one item. */
  duplicateBarcode: (name: string) => `This barcode is already on "${name}".`,
  barcodeRequired: 'Scan or type the barcode.',
  notFound: 'This item is no longer in Stock Item.',
  /** Which of several new items a message is about. */
  about: (name: string, text: string) => `${name}: ${text}`,
  inactive: (name: string) => `"${name}" is inactive. Mark it active in Stock Item to use it.`,
};

/** A rate box: blank is 0; otherwise a number of 0 or more with up to 2 decimals. */
export const rateValue = (v: string | undefined): number | null => {
  const s = (v ?? '').trim();
  if (!s) return 0;
  return /^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(s) ? Number(s) : null;
};

/** A quantity box (Opening Stock): blank is 0; otherwise 0 or more with up to 3 decimals. */
export const qtyValue = (v: string | undefined): number | null => {
  const s = (v ?? '').trim();
  if (!s) return 0;
  return /^\d+(\.\d{0,3})?$|^\.\d{1,3}$/.test(s) ? Number(s) : null;
};

export function stockItemFieldErrors(input: {
  code?: string;
  name?: string;
  purRate?: string;
  saleRate?: string;
  opQty?: string;
  opRate?: string;
  mrp?: string;
}) {
  const errors: Record<string, string> = {};
  if (!(input.code ?? '').trim()) errors.code = stockItemMessages.required;
  if (!(input.name ?? '').trim()) errors.name = stockItemMessages.required;
  if (rateValue(input.purRate) === null) errors.purRate = stockItemMessages.invalidRate;
  if (rateValue(input.saleRate) === null) errors.saleRate = stockItemMessages.invalidRate;
  // Opening Stock, Opening Rate and MRP (added at the user's request, 2026-11-10).
  if (qtyValue(input.opQty) === null) errors.opQty = stockItemMessages.invalidQty;
  if (rateValue(input.opRate) === null) errors.opRate = stockItemMessages.invalidRate;
  if (rateValue(input.mrp) === null) errors.mrp = stockItemMessages.invalidRate;
  return errors;
}
