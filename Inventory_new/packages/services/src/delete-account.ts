// The Super Admin deletes a customer for good (owner, 2026-12-26): every login, company and book.
// Payments already received stay in the Payments list and the totals, under the customer's name.
// Archive is the gentler choice (nothing is lost); a backup can be taken first.

import { ownerMessages } from '@qi/core';
import { and, eq, inArray, schema, type CustomerFolders, type Db } from '@qi/db';
import { deleteCompany } from './companies.ts';
import { UserError } from './errors.ts';
import { accountLoginIds, logOwner, mainCustomer } from './owner.ts';

const S = schema;
const { books, companies, financialYears, ownerPayment, user } = schema;

/** What a book holds, in an order the links between the tables allow. Lines go with their bill or
 *  voucher. */
const IN_A_BOOK = [
  S.claims,
  S.gstr9Entries,
  S.supplierFormats,
  S.bankDates,
  S.auditLog,
  S.serialTrn,
  S.stockTrn,
  S.returns,
  S.sales,
  S.purchases,
  S.vouchers,
  S.voucherSeries,
  S.stockItems,
  S.miscList,
  S.ledgers,
  S.accountGroups,
  S.bookUsers,
  S.bookRoles,
] as const;

/** An account from before customers had a folder: its companies are in `public`, among others'. */
async function deleteCompaniesOf(tx: Db, accountId: string) {
  const own = await tx
    .select({ bookId: financialYears.bookId })
    .from(financialYears)
    .innerJoin(companies, eq(companies.id, financialYears.companyId))
    .where(eq(companies.accountId, accountId));
  const ids = own.map((y) => y.bookId);
  if (ids.length)
    for (const table of IN_A_BOOK) await tx.delete(table).where(inArray(table.bookId, ids));
  await tx.delete(companies).where(eq(companies.accountId, accountId)); // its years go with it
  if (ids.length) await tx.delete(books).where(inArray(books.id, ids));
}

const same = (a: string, b: string) => {
  const plain = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return plain(a) === plain(b);
};

/** One company of a customer, deleted by the Super Admin (2026-12-27) as the customer's own Delete
 *  does it. `books` is the customer's folder; the company's name is typed to be sure. */
export async function deleteCustomerCompany(
  books: Db,
  accountId: string,
  companyId: string,
  typedName: string,
): Promise<string> {
  const [c] = await books
    .select({ name: companies.compName })
    .from(companies)
    .where(and(eq(companies.accountId, accountId), eq(companies.id, companyId)));
  if (!c) throw new UserError('Company not found.');
  if (!same(c.name, typedName))
    throw new UserError(ownerMessages.companyNameMismatch, {
      name: ownerMessages.companyNameMismatch,
    });
  await deleteCompany(books, accountId, companyId);
  return c.name;
}

/** `typedName` is the customer's name as the Super Admin typed it: proof that this one is meant. */
export async function deleteAccount(
  db: Db,
  folders: CustomerFolders | undefined,
  owners: string[],
  id: string,
  typedName: string,
  byEmail: string,
): Promise<{ name: string }> {
  const u = await mainCustomer(db, owners, id);
  if (!same(u.name, typedName))
    throw new UserError(ownerMessages.nameMismatch, { name: ownerMessages.nameMismatch });

  const remove = async (tx: Db) => {
    // Written first: the log takes the email from the account.
    await logOwner(
      tx,
      byEmail,
      'Account deleted',
      id,
      `${u.name}${u.folder ? `, folder ${u.folder}` : ''}`,
    );
    await tx
      .update(ownerPayment)
      .set({ accountName: u.name, accountEmail: u.email })
      .where(eq(ownerPayment.accountId, id));
    if (!u.folder) await deleteCompaniesOf(tx, id);
    // Their sessions, passwords and two-step codes go with them.
    await tx.delete(user).where(inArray(user.id, await accountLoginIds(tx, id)));
  };

  try {
    if (!u.folder) await db.transaction((raw) => remove(raw as unknown as Db));
    else if (folders) await folders.drop(u.folder, remove);
    else throw new Error('customer folders are not set up');
  } catch (e) {
    console.error(`Could not delete account ${id}`, e);
    throw new UserError(ownerMessages.deleteFailed);
  }
  return { name: u.name };
}
