// The plain-word line beside a page's heading ("Receipt: Money you received").

import { useContext } from 'react';
import { PageContext } from '../access.tsx';
import { findItem, slug } from '../screens/main/nav.ts';
import { useTrade } from '../trade/trade.tsx';

/** `title` is the page's heading. A heading several pages share ("Accounting Vouchers") takes the
 *  line of the page that is open. */
export function PageHelp({ title }: { title: string }) {
  const page = useContext(PageContext);
  // No page: a screen outside the open book (sign-in, companies), which every industry shares.
  if (!page) return null;
  return <Line page={findItem(slug(title))?.label ?? page} />;
}

function Line({ page }: { page: string }) {
  const text = useTrade().help[page];
  if (!text) return null;
  return <p className="m-0 text-[15px] text-muted-foreground print:hidden">{text}</p>;
}
