// Serial numbers (2026-12-02, for tyre dealers). An item marked Serial No. carries one serial
// number per piece while the company's Billing by Serial No. is on: opening stock and purchases
// bring the numbers in, sales and purchase returns take them out, sales returns bring sold ones
// back, a stock journal moves them. A serial number enters a book only once.

/** A serial number as stored: trimmed, inner spaces dropped, upper case. */
export const cleanSerial = (s: string): string => s.replace(/\s+/g, '').toUpperCase();

/** The serial numbers of a line as typed: cleaned, blanks dropped. */
export const cleanSerials = (list: readonly string[] | null | undefined): string[] =>
  (list ?? []).map(cleanSerial).filter(Boolean);

/** Serial numbers kept on a line as text, one per line. */
export const serialsText = (list: readonly string[]): string | null =>
  list.length ? list.join('\n') : null;
export const serialsOf = (text: string | null | undefined): string[] =>
  cleanSerials((text ?? '').split('\n'));

export const serialMessages = {
  title: 'Serial No.',
  wholeQty: (name: string) =>
    `Quantity of ${name} must be a whole number: each piece has its own serial number.`,
  count: (name: string, qty: number, got: number) =>
    `${name}: quantity is ${qty}, so enter ${qty} serial number${qty === 1 ? '' : 's'} (${got} entered).`,
  /** Add pressed with serial boxes empty (2026-12-03). */
  missing: (name: string, blank: number, qty: number) =>
    `Serial No. not entered for ${blank} of ${qty} piece${qty === 1 ? '' : 's'} of ${name}.`,
  repeated: (serial: string) => `Serial No. ${serial} is entered twice.`,
  exists: (serial: string) => `Serial No. ${serial} is already in this year's records.`,
  notInStock: (serial: string, name: string) => `Serial No. ${serial} of ${name} is not in stock.`,
  otherItem: (serial: string, name: string) => `Serial No. ${serial} is not of ${name}.`,
  otherGodown: (serial: string, godown: string) => `Serial No. ${serial} is not in ${godown}.`,
  afterDate: (serial: string) => `Serial No. ${serial} came into stock after this date.`,
  notOnBill: (serial: string, bill: string) =>
    `Serial No. ${serial} was not sold on bill ${bill}, or is back already.`,
  notFromBill: (serial: string, bill: string) =>
    `Serial No. ${serial} did not come on bill ${bill}, or is not in stock.`,
  used: (serial: string) =>
    `Serial No. ${serial} has been sold or moved since. Cancel that entry first.`,
  usedOpening: (serial: string) =>
    `Serial No. ${serial} has been sold or moved, so it can't be taken out of opening stock.`,
  stillInStock: (name: string, n: number) =>
    `${name} has ${n} serial number${n === 1 ? '' : 's'} in stock, so Serial No. can't be turned off for it.`,
  turnOffFirst: (n: number) =>
    `${n} unsold serial number${n === 1 ? ' is' : 's are'} in stock. Delete them first, then turn Billing by Serial No. off.`,
};

type SerialLine = { itemName: string; qty: number; serials: string[] };

/** The problem with a serial-numbered line, if any: a whole quantity with exactly that many
 *  serial numbers, none repeated in the document (`seen` collects them across its lines). */
export function serialLineProblem(l: SerialLine, seen: Set<string>): string | null {
  if (!Number.isInteger(Math.round(l.qty * 1000) / 1000))
    return serialMessages.wholeQty(l.itemName);
  if (l.serials.length !== l.qty) return serialMessages.count(l.itemName, l.qty, l.serials.length);
  for (const s of l.serials) {
    if (seen.has(s)) return serialMessages.repeated(s);
    seen.add(s);
  }
  return null;
}
