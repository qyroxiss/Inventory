// The plain-word line beside a page's heading in the Food & Dairy look ("Receipt: Money you
// received"). The other looks show nothing.

import { useContext } from 'react';
import { PageContext } from '../access.tsx';
import { useIndustry } from '../industry.tsx';
import { findItem, slug } from '../screens/main/nav.ts';
import { HELP } from './words.ts';

/** `title` is the page's heading. A heading several pages share ("Accounting Vouchers") takes the
 *  line of the page that is open. */
export function PageHelp({ title }: { title: string }) {
  const page = useContext(PageContext);
  // No page: a screen outside the open book (sign-in, companies), which every industry shares.
  if (!page) return null;
  return <Line text={HELP[findItem(slug(title))?.label ?? page]} />;
}

function Line({ text }: { text?: string }) {
  if (useIndustry() !== 'food' || !text) return null;
  return <p className="m-0 text-[15px] text-muted-foreground print:hidden">{text}</p>;
}
