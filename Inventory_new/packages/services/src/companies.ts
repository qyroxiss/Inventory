// Company registry. Port of the save path in MDA-Inventory lib/company_creation_page.dart:220-263
// and the list in lib/company_setup_page.dart:43-44; update and delete from the same page.

import {
  companyCode,
  companyFieldErrors,
  companyMessages,
  companyStatutory,
  serialMessages,
} from '@qi/core';
import { and, asc, eq, schema, type Db } from '@qi/db';
import { UserError, assertNoFieldErrors } from './errors.ts';
import { unsoldSerialCount } from './serials.ts';

const { companies } = schema;

export type Company = typeof companies.$inferSelect;

export type CompanyInput = {
  compName: string;
  mailName?: string;
  add1?: string;
  state?: string;
  country?: string;
  pinCode?: string;
  phone?: string;
  mobile?: string;
  fax?: string;
  email?: string;
  website?: string;
  gstin?: string;
  pan?: string;
  cin?: string;
  bankName?: string;
  bankBranch?: string;
  bankAcNo?: string;
  bankIfsc?: string;
  finYrFrom?: string;
  booksFrom?: string;
};

const t = (v: string | undefined) => (v ?? '').trim();

/** Companies of an account, ordered by name (company_setup_page.dart:43). */
export const listCompanies = (db: Db, accountId: string): Promise<Company[]> =>
  db
    .select()
    .from(companies)
    .where(eq(companies.accountId, accountId))
    .orderBy(asc(companies.compName));

export async function getCompany(
  db: Db,
  accountId: string,
  companyId: string,
): Promise<Company | null> {
  const [row] = await db
    .select()
    .from(companies)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, companyId)));
  return row ?? null;
}

/** The company's decimal places: Qty 0-3 and Rate/Amount 0-2 (defaults 3 and 2). */
export type Decimals = { qty: number; amount: number };

export async function companyDecimals(db: Db, companyId: string): Promise<Decimals> {
  const [row] = await db
    .select({ qty: companies.qtyDecimals, amount: companies.amountDecimals })
    .from(companies)
    .where(eq(companies.id, companyId));
  return row ?? { qty: 3, amount: 2 };
}

export async function setCompanyDecimals(
  db: Db,
  companyId: string,
  d: Decimals,
): Promise<Decimals> {
  const qty = Math.min(3, Math.max(0, Math.trunc(d.qty)));
  const amount = Math.min(2, Math.max(0, Math.trunc(d.amount)));
  await db
    .update(companies)
    .set({ qtyDecimals: qty, amountDecimals: amount })
    .where(eq(companies.id, companyId));
  return { qty, amount };
}

/** Company Settings › Item Entry (which of Item Name / Item Code comes first on Purchase and
 *  Sales) and Print Layout (paper size and orientation for every print). */
export type Preferences = {
  itemEntry: 'name' | 'code';
  /** Billing by Serial No. (2026-12-02); left out, it stays as it is. */
  serialBilling?: boolean;
  /** Allow Negative Stock (2026-12-03); left out, it stays as it is. */
  allowNegativeStock?: boolean;
  /** Show MRP in Purchase Invoice (2026-12-26); left out, it stays as it is. */
  purchaseMrp?: boolean;
  /** Show MRP in Sales Invoice (2026-12-27); left out, it stays as it is. */
  salesMrp?: boolean;
  paperSize: 'A4' | 'A5' | 'Letter' | 'Legal';
  paperOrientation: 'portrait' | 'landscape';
};
const PAPERS = ['A4', 'A5', 'Letter', 'Legal'] as const;

export async function companyPreferences(db: Db, companyId: string): Promise<Preferences> {
  const [row] = await db
    .select({
      itemEntry: companies.itemEntry,
      paperSize: companies.paperSize,
      paperOrientation: companies.paperOrientation,
      serialBilling: companies.serialBilling,
      allowNegativeStock: companies.allowNegativeStock,
      purchaseMrp: companies.purchaseMrp,
      salesMrp: companies.salesMrp,
    })
    .from(companies)
    .where(eq(companies.id, companyId));
  return {
    itemEntry: row?.itemEntry === 'code' ? 'code' : 'name',
    paperSize: PAPERS.find((p) => p === row?.paperSize) ?? 'A4',
    paperOrientation: row?.paperOrientation === 'landscape' ? 'landscape' : 'portrait',
    serialBilling: row?.serialBilling ?? true,
    allowNegativeStock: row?.allowNegativeStock ?? false,
    purchaseMrp: row?.purchaseMrp ?? false,
    salesMrp: row?.salesMrp ?? false,
  };
}

export async function setCompanyPreferences(
  db: Db,
  companyId: string,
  p: Preferences,
): Promise<Preferences> {
  // Turning Billing by Serial No. off needs the unsold serial numbers deleted first; sold ones
  // stay on their bills.
  if (p.serialBilling === false) {
    const unsold = await unsoldSerialCount(db, companyId);
    if (unsold > 0) throw new UserError(serialMessages.turnOffFirst(unsold));
  }
  await db
    .update(companies)
    .set({
      itemEntry: p.itemEntry,
      paperSize: p.paperSize,
      paperOrientation: p.paperOrientation,
      ...(p.serialBilling === undefined ? {} : { serialBilling: p.serialBilling }),
      ...(p.allowNegativeStock === undefined ? {} : { allowNegativeStock: p.allowNegativeStock }),
      ...(p.purchaseMrp === undefined ? {} : { purchaseMrp: p.purchaseMrp }),
      ...(p.salesMrp === undefined ? {} : { salesMrp: p.salesMrp }),
    })
    .where(eq(companies.id, companyId));
  return companyPreferences(db, companyId);
}

export async function createCompany(
  db: Db,
  accountId: string,
  input: CompanyInput,
  nowMs = Date.now(),
): Promise<Company> {
  const values = formValues(input);
  const [row] = await db
    .insert(companies)
    .values({ accountId, compCode: companyCode(values.compName, nowMs), ...values })
    .returning();
  return row!;
}

/** Update: every form field is written back, as MDA does (company_creation_page.dart:265-288). */
export async function updateCompany(
  db: Db,
  accountId: string,
  companyId: string,
  input: CompanyInput,
): Promise<Company> {
  const values = formValues(input);
  const [row] = await db
    .update(companies)
    .set(values)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, companyId)))
    .returning();
  if (!row) throw new UserError(companyMessages.noneFound);
  return row;
}

/**
 * Delete: the company and its year records go; its books are kept, as MDA leaves the year
 * .db files on disk (company_creation_page.dart:345-352).
 */
export async function deleteCompany(db: Db, accountId: string, companyId: string): Promise<void> {
  // financial_years rows go with the company (ON DELETE CASCADE); books have no foreign key.
  await db
    .delete(companies)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, companyId)));
}

/** The values MDA saves from the form; validation first (Name required, the rest if entered). */
function formValues(input: CompanyInput) {
  assertNoFieldErrors(companyFieldErrors({ ...input, name: input.compName }));
  const name = t(input.compName);
  const statutory = companyStatutory(input);
  return {
    compName: name,
    mailName: t(input.mailName),
    add1: t(input.add1),
    state: input.state ?? 'Not Applicable',
    country: input.country ?? 'India',
    pinCode: t(input.pinCode),
    phone: t(input.phone),
    mobile: t(input.mobile),
    fax: t(input.fax),
    email: t(input.email),
    website: t(input.website),
    gstin: statutory.gstin,
    stateCode: statutory.stateCode,
    pan: statutory.pan,
    cin: statutory.cin,
    bankName: t(input.bankName),
    bankBranch: t(input.bankBranch),
    bankAcNo: t(input.bankAcNo),
    bankIfsc: statutory.bankIfsc,
    finYrFrom: input.finYrFrom === undefined ? '1-Apr-26' : t(input.finYrFrom),
    booksFrom: input.booksFrom === undefined ? '1-Apr-26' : t(input.booksFrom),
  };
}
