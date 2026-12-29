// @qi/contract — request shapes shared by apps/api (validation) and apps/web (forms).
// Only the *shape* is checked here; business rules and their exact messages stay in
// @qi/core so the wording matches MDA everywhere.

import { DELETE_AT_ONCE, DOCUMENT_KINDS } from '@qi/core';
import { z } from 'zod';

const opt = z.string().optional();

export const companyCreate = z.object({
  compName: z.string(),
  mailName: opt,
  add1: opt,
  state: opt,
  country: opt,
  pinCode: opt,
  phone: opt,
  mobile: opt,
  fax: opt,
  email: opt,
  website: opt,
  gstin: opt,
  pan: opt,
  cin: opt,
  bankName: opt,
  bankBranch: opt,
  bankAcNo: opt,
  bankIfsc: opt,
  finYrFrom: opt,
  booksFrom: opt,
});

/** Company Settings › Decimal Places: Qty 0-3, Rate/Amount 0-2. */
export const decimalsSave = z.object({
  qty: z.number().int().min(0).max(3),
  amount: z.number().int().min(0).max(2),
});

/** Purchase Return / Sales Return (added 2026-11-09): which bill lines go back, and how many. */
export const returnKind = z.enum(['PRT', 'SRT']);
export const returnSave = z.object({
  kind: returnKind,
  returnNo: z.string(),
  returnDate: z.string(),
  againstBillNo: z.string(),
  narration: z.string().optional(),
  lines: z.array(
    z.object({
      srcLineNo: z.number().int(),
      qty: z.number(),
      serials: z.array(z.string()).max(10_000).optional(),
    }),
  ),
});

/** Company Settings › Item Entry and Print Layout (added 2026-11-09). */
export const preferencesSave = z.object({
  itemEntry: z.enum(['name', 'code']),
  paperSize: z.enum(['A4', 'A5', 'Letter', 'Legal']),
  paperOrientation: z.enum(['portrait', 'landscape']),
  serialBilling: z.boolean().optional(),
  allowNegativeStock: z.boolean().optional(),
  purchaseMrp: z.boolean().optional(),
  salesMrp: z.boolean().optional(),
});

/** The Add check (2026-12-03): the bill's lines of the item being added, with that line. */
export const stockCheck = z.object({
  lines: z
    .array(
      z.object({
        itemCode: z.string(),
        itemName: z.string(),
        qty: z.number(),
        location: z.string().nullable().optional(),
      }),
    )
    .max(500),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  saleBillNo: z.string().optional(),
  voucherId: z.string().uuid().optional(),
});

export const yearCreate = z.object({
  yearName: z.string(),
  /** dd/MM/yyyy as MDA's date picker writes it, or ISO yyyy-MM-dd. */
  fromDate: z.string(),
  toDate: z.string(),
  /** Copy masters and opening balances from the year before (services carry-forward.ts). */
  copyFromPrevious: z.boolean().optional(),
});

export const bookLogin = z.object({
  yearId: z.string().uuid(),
  username: z.string(),
  password: z.string(),
});

export const changePassword = z.object({
  newPassword: z.string(),
  confirmPassword: z.string(),
});

export const groupCreate = z.object({
  name: z.string(),
  type: z.enum(['Liabilities', 'Expenses', 'Assets', 'Income']).optional(),
  isLedger: z.enum(['Yes', 'No']).optional(),
});

export const subGroupCreate = z.object({
  name: z.string(),
  under: z.string().optional(),
});

/** Ledger Creation. Country, Aadhar, Sales Executive (its master code) and Reg. Type are saved
 *  too (MDA showed them but never saved them), and a ledger can be made inactive. */
export const ledgerCreate = z.object({
  name: z.string(),
  address: opt,
  city: opt,
  state: opt,
  pincode: opt,
  mobile: opt,
  email: opt,
  pan: opt,
  under: opt,
  gstin: opt,
  openingBalance: opt,
  drCr: z.enum(['Dr', 'Cr']).optional(),
  country: opt,
  aadhar: opt,
  salesExec: opt,
  regType: opt,
  isActive: z.boolean().optional(),
});

/** Unit Master, Godown and Sales Executive (name; Sales Executive also a mobile number). */
export const miscMasterSave = z.object({ name: z.string(), mobile: opt });

/** Stock Group: GST Rate and HSN No. are free text, as MDA stores them. */
export const stockGroupSave = z.object({ name: z.string(), gstRate: opt, hsn: opt });

/** Stock Sub Group: `under` is the Stock Group's code. */
export const stockSubGroupSave = z.object({ name: z.string(), under: opt });

export const saleTypeSave = z.object({ name: z.string(), prefix: opt, saleBy: opt });

/** Stock Item: `code` is ignored on update (it can't change once saved). */
export const stockItemSave = z.object({
  code: z.string(),
  name: z.string(),
  printName: opt,
  subGrpCode: opt,
  unit: opt,
  regType: opt,
  gstRate: opt,
  hsn: opt,
  barcode: opt,
  purRate: opt,
  saleRate: opt,
  /** Opening Stock, Opening Rate and MRP (2026-11-10). */
  opQty: opt,
  opRate: opt,
  mrp: opt,
  isActive: z.boolean().optional(),
  /** Serial No. and Service (2026-12-02), and the opening stock's serial numbers. */
  serialNo: z.boolean().optional(),
  isService: z.boolean().optional(),
  opSerials: z.array(z.string()).max(10_000).optional(),
});

/** A barcode scanned on a bill, for the item it belongs to (2026-12-26). */
export const stockItemBarcode = z.object({ barcode: z.string().max(200) });

/** New items off a supplier's bill (2026-12-26); the server gives each its code. */
export const stockItemBatch = z.object({
  items: z
    .array(
      z.object({
        name: z.string(),
        unit: opt,
        regType: opt,
        gstRate: opt,
        hsn: opt,
        purRate: opt,
        mrp: opt,
        isService: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(500),
});

const shortText = z.string().max(300);
/** A supplier's bill format: the sample's name, and what each column of it holds. */
export const billFormatSave = z.object({
  fileName: shortText,
  columns: z.record(shortText, z.string().max(20)),
});
/** The supplier's names for items, as chosen on a Purchase. */
export const billNamesSave = z.object({
  supplier: z.string(),
  names: z.record(shortText, z.string().max(100)),
});

/** Bank dates typed on Bank Reconciliation; null takes one off. */
export const bankDatesSave = z.object({
  acc: z.string(),
  dates: z
    .array(
      z.object({
        type: z.string(),
        no: z.string(),
        /** An entry of the year before. */
        last: z.boolean().optional(),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
      }),
    )
    .max(5000),
});

/** A voucher as the tabs build it (receiptDraft, journalDraft, …). Rules are checked in @qi/core. */
const voucherLine = z.object({
  accCode: z.string(),
  dr: z.number(),
  cr: z.number(),
  narration: z.string().optional(),
});
export const voucherSave = z.object({
  vchrType: z.string(),
  vchrNo: opt,
  /** yyyy-MM-dd */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partyCode: z.string().nullable().optional(),
  refNo: opt,
  narration: opt,
  lines: z.array(voucherLine),
  bills: z
    .array(
      z.object({
        accCode: z.string(),
        billNo: z.string(),
        refType: z.string(),
        amount: z.number(),
      }),
    )
    .optional(),
});
/** Update keeps the number and type; its bill references are written again (MDA dropped them,
 *  so an edited receipt fell out of the party's Outstanding: Q-43, fixed 2026-11-14). */
export const voucherUpdate = voucherSave.omit({ vchrType: true, vchrNo: true });

/** A purchase bill as the screen sends it. Each line's tax is worked out again on the server. */
export const purchaseSave = z.object({
  billNo: z.string(),
  /** yyyy-MM-dd */
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  suppCode: z.string(),
  suppInvNo: opt,
  suppInvDate: opt,
  supplyWith: opt,
  orderNo: opt,
  orderDate: z.string().nullable().optional(),
  orderType: opt,
  goodsRecNo: opt,
  recDate: opt,
  transporter: opt,
  narration: opt,
  state: opt,
  interState: z.boolean(),
  /** The discount on the whole bill, off its Total after GST (2026-12-25). */
  billDiscPct: z.number().optional(),
  billDiscAmt: z.number().optional(),
  freight: z.number().min(0).optional(),
  /** As the supplier's bill has it; left out, the server rounds as it always did. */
  roundOff: z.number().optional(),
  lines: z.array(
    z.object({
      itemCode: z.string(),
      itemName: z.string(),
      hsnNo: z.string().nullable().optional(),
      unit: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
      qty: z.number(),
      rate: z.number(),
      disP: z.number(),
      disA: z.number(),
      gstRate: z.number(),
      /** Up to four lines; a serial-numbered item's serial numbers, one per piece. */
      desc: z.array(z.string()).max(10_000).optional(),
      /** The MRP on this bill, when the company shows it (2026-12-26). */
      mrp: z.number().min(0).optional(),
    }),
  ),
});

const invoiceLine = z.object({
  itemCode: z.string(),
  itemName: z.string(),
  hsnNo: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  qty: z.number(),
  rate: z.number(),
  disP: z.number(),
  disA: z.number(),
  gstRate: z.number(),
  /** A serial-numbered item's serial numbers, one per piece (2026-12-02). */
  serials: z.array(z.string()).max(10_000).optional(),
  /** The MRP on this bill, when the company shows it (2026-12-27). */
  mrp: z.number().min(0).optional(),
});

/** A sale bill as the screen sends it. Each line's tax is worked out again on the server. */
export const saleSave = z.object({
  billNo: z.string(),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  saleType: z.string().nullable().optional(),
  isCash: z.boolean(),
  custCode: z.string().nullable().optional(),
  custName: z.string(),
  address: opt,
  area: opt,
  city: opt,
  state: opt,
  stateCode: z.string().nullable().optional(),
  mobile: opt,
  gstNo: opt,
  location: opt,
  billDiscPct: z.number(),
  billDiscAmt: z.number(),
  /** The bill discount comes off the Total after GST (2026-12-25), not off the value before it. */
  discAfterTax: z.boolean().optional(),
  interState: z.boolean(),
  lines: z.array(invoiceLine),
  /** A cash sale's Cash or Bank ledger (2026-11-14). */
  cashAccount: z.string().nullable().optional(),
  narration: opt,
});

/** GSTR-9's typed boxes, "row.column" → amount (2026-12-25); the server keeps only real ones. */
export const gstr9Save = z.object({ values: z.record(z.string(), z.number()) });

export const stockJournalSave = z.object({
  vchrNo: opt,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  narration: opt,
  lines: z.array(
    z.object({
      side: z.enum(['out', 'in']),
      itemCode: z.string(),
      itemName: z.string(),
      unit: z.string().nullable(),
      godown: z.string().nullable(),
      qty: z.number(),
      rate: z.number(),
      serials: z.array(z.string()).max(10_000).optional(),
    }),
  ),
});

/** Tyre Claim (2026-12-02). */
const dateOrNull = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));
export const claimSave = z.object({
  claimNo: z.string(),
  claimDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  custCode: z.string().nullable().optional(),
  custName: z.string(),
  mobile: opt,
  vehicleNo: opt,
  supplier: opt,
  tyreSize: opt,
  serialNo: opt,
  billNo: opt,
  billDate: dateOrNull,
  billFile: z.string().nullable().optional(),
  billFileName: z.string().nullable().optional(),
  adv: opt,
  outDate: dateOrNull,
  claimAmount: z.number(),
  serviceCharge: z.number(),
  remark: opt,
  replacement: z
    .object({
      itemCode: z.string(),
      serial: opt,
      location: opt,
      serviceItemCode: opt,
      isCash: z.boolean(),
      cashAccount: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export const claimReceipt = z.object({
  claimNo: z.string(),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itemCode: z.string(),
  serial: opt,
  location: opt,
});

/** User Management's form. */
export const bookUserSave = z.object({
  userName: z.string(),
  password: z.string(),
  confirmPassword: opt,
  role: opt,
  isActive: z.boolean(),
});

/** A series' prefix and digits, and optionally the number to start from (2026-11-14). */
export const seriesSave = z.object({
  prefix: z.string(),
  width: z.number().int(),
  startAt: z.number().int().optional(),
});

/** A backup file's contents; its shape is checked when it's restored. */
export const backupRestore = z.record(z.string(), z.unknown());

export const miscListAdd = z.object({
  type: z.string(),
  name: z.string(),
});

export type CompanyCreate = z.infer<typeof companyCreate>;
export type YearCreate = z.infer<typeof yearCreate>;
export type BookLoginInput = z.infer<typeof bookLogin>;
export type ChangePasswordInput = z.infer<typeof changePassword>;
export type GroupCreate = z.infer<typeof groupCreate>;
export type SubGroupCreate = z.infer<typeof subGroupCreate>;
export type LedgerCreate = z.infer<typeof ledgerCreate>;
export type MiscListAdd = z.infer<typeof miscListAdd>;

/** Body of every 422 response. */
export type MdaImportBody = z.infer<typeof mdaImport>;

export type ErrorBody = { message: string; fieldErrors?: Record<string, string> };

/** Import from MDA: rows of MDA's SQLite tables exactly as the browser read them (MDA's own
 *  column names). Mapping and checks are in @qi/services (mda-import.ts). */
const mdaRows = z.array(z.record(z.string(), z.unknown())).optional();
export const mdaImport = z.object({
  companies: z.array(
    z.object({
      company: z.record(z.string(), z.unknown()),
      years: z.array(
        z.object({
          year: z.record(z.string(), z.unknown()),
          book: z
            .object({
              User: mdaRows,
              Maacct2: mdaRows,
              Maacct: mdaRows,
              Misc_Master: mdaRows,
              Part_Master: mdaRows,
              VchrSeries: mdaRows,
              VchrHdr: mdaRows,
              VchrAcct: mdaRows,
              BillRef: mdaRows,
              VchrItem: mdaRows,
              StockTrn: mdaRows,
              PurcMaster: mdaRows,
              PurcDetail: mdaRows,
              SaleMaster: mdaRows,
              SaleDetail: mdaRows,
              AuditLog: mdaRows,
            })
            .nullable(),
        }),
      ),
    }),
  ),
});

// ── Delete from a list (core delete-documents.ts) ────────────────────────────────
/** `keys`: bill, return and claim numbers; ids for vouchers and stock journals. */
export const documentsDelete = z.object({
  kind: z.enum(DOCUMENT_KINDS),
  keys: z.array(z.string().min(1).max(100)).min(1).max(DELETE_AT_ONCE),
});

// ── Role Permissions (core permissions.ts) ──────────────────────────────────────
const pageLevels = z.record(z.string(), z.enum(['hidden', 'view', 'full']));
export const rolePagesSave = z.object({ pages: pageLevels });
export const roleCreate = z.object({ name: z.string(), copyFrom: z.string().optional() });
export const roleRename = z.object({ name: z.string() });
export const userPagesSave = z.object({ pages: pageLevels });
