// The supplier's name for an item and the shop's own (supplier-bill.ts).

const plain = (name: string) =>
  name
    .toUpperCase()
    .replace(/(\d)\s*(GRAMS?|GMS?|G)\b/g, '$1G')
    .replace(/(\d)\s*(LITRES?|LTRS?|LT|L)\b/g, '$1L')
    .replace(/(\d)\s*(KGS?|KILOS?)\b/g, '$1KG')
    .replace(/(\d)\s*(MLS?)\b/g, '$1ML');

/** The same for every way of writing one name: spaces, dots, capitals, "130 g" and "130GM". What a
 *  supplier's names are remembered by. */
export const billNameKey = (name: string) => plain(name).replace(/[^A-Z0-9]+/g, '');

const words = (name: string) =>
  new Set(
    plain(name)
      .split(/[^A-Z0-9.]+/)
      .filter(Boolean),
  );

/** The item a name on a bill most likely means, to offer (never to take without asking). Another
 *  size is another item: "Cake 130 g" is never offered for "Cake 250 g". */
export function likelyItem<T extends { name: string; isActive: boolean }>(
  billName: string,
  items: T[],
): T | undefined {
  const mine = words(billName);
  const sizes = (w: Set<string>) =>
    [...w]
      .filter((x) => /\d/.test(x))
      .sort()
      .join(' ');
  let best: T | undefined;
  let most = 0.6;
  for (const i of items) {
    if (!i.isActive) continue;
    const theirs = words(i.name);
    if (sizes(mine) !== sizes(theirs)) continue;
    const both = [...mine].filter((w) => theirs.has(w)).length;
    const score = both / (mine.size + theirs.size - both);
    if (score >= most && (score > most || !best)) {
      best = i;
      most = score;
    }
  }
  return best;
}
