// Barcodes on bills (owner, 2026-12-26: "Bar code sccaner se purchase or sale ki entry ho jay").
// A USB or Bluetooth scanner types the code like a very fast keyboard and presses Enter; a camera
// gives the same text. What a scan does on a bill is in the web's screens/transactions/scan.tsx.

/** The code as it's kept: without the scanner's line end or other control characters. */
export const cleanBarcode = (v: string) =>
  [...v]
    .filter((c) => c > '\u001f' && c !== '\u007f')
    .join('')
    .trim();

/** The same for every way of writing or reading one barcode: small or capital letters, spaces, and
 *  the 0 some scanners put in front of a 12-digit (UPC) code to make it 13 (EAN). */
export const barcodeKey = (v: string) => {
  const k = cleanBarcode(v).replace(/\s+/g, '').toUpperCase();
  return /^0\d{12}$/.test(k) ? k.slice(1) : k;
};

/** Typed text that matches no item and can only be a barcode, not part of a name. */
export const looksLikeBarcode = (v: string) => {
  const t = cleanBarcode(v);
  return /^[^\s]{6,}$/.test(t) && t.replace(/\D/g, '').length * 2 >= t.length;
};

/** The item a scan means: the one with that barcode (an active one first), else the one with that
 *  Item Code, for a shop that prints its own labels. */
export function itemOfScan<T extends { code: string; barcode: string; isActive: boolean }>(
  items: T[],
  scanned: string,
): T | undefined {
  const key = barcodeKey(scanned);
  if (!key) return undefined;
  const has = items.filter((i) => barcodeKey(i.barcode) === key);
  return has.find((i) => i.isActive) ?? has[0] ?? items.find((i) => barcodeKey(i.code) === key);
}

/** The items a search finds: every word typed is in the code or the name, in any order, or it is
 *  the item's whole barcode (a part of one would mix up "100" the size with "100" in a barcode). */
export function findItems<T extends { code: string; name: string; barcode: string }>(
  items: T[],
  typed: string,
): T[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const key = barcodeKey(typed);
  return items.filter((i) => {
    const text = `${i.code} ${i.name}`.toLowerCase();
    return words.every((w) => text.includes(w)) || (!!i.barcode && barcodeKey(i.barcode) === key);
  });
}

/** One key as the scan reader saw it. */
export type ScanStep = {
  /** This key may be the first of a scan. */
  start: boolean;
  /** The whole code, once its Enter or Tab arrives. */
  code: string | null;
};

/** Tells a scanner's keys from a person's: at least `least` of them, then Enter or Tab, on
 *  average within `gap` ms of each other. One of them may be late (a busy computer), but a wait
 *  over `pause` ms starts afresh. Feed it every key with the time it was pressed. */
export function scanReader(
  gap = 50,
  least = 6,
  pause = 250,
): (key: string, at: number) => ScanStep {
  let text = '';
  let first = 0;
  let last = -Infinity;
  return (key, at) => {
    const going = !!text && at - last <= pause;
    // Held for a capital letter.
    if (key === 'Shift') return { start: false, code: null };
    last = at;
    if (key.length === 1) {
      if (!going) first = at;
      text = going ? text + key : key;
      return { start: !going, code: null };
    }
    const ends = going && (key === 'Enter' || key === 'Tab') && text.length >= least;
    const code = ends && at - first <= gap * text.length ? text : null;
    text = '';
    return { start: false, code };
  };
}

/** What the camera saw becomes scans: a code counts once it's read twice running, and again only
 *  after it has been out of view for `away` ms. Give it every frame, null when nothing is read. */
export function cameraReader(away = 1200): (seen: string | null, at: number) => string | null {
  let before: string | null = null;
  /** When each code that counted was last in view. */
  const inView = new Map<string, number>();
  return (seen, at) => {
    const twice = seen !== null && seen === before;
    before = seen;
    if (seen === null) return null;
    const last = inView.get(seen);
    if (last !== undefined && at - last < away) {
      inView.set(seen, at);
      return null;
    }
    if (!twice) return null;
    inView.set(seen, at);
    return seen;
  };
}
