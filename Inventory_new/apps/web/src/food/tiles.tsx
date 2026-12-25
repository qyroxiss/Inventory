// The six quick actions, for the dashboard's tiles and the phone's + New. Their drawings and
// plain-word lines are the industry's (trade/trade.tsx).

import { QUICK_ACTIONS } from '../screens/main/nav.ts';

/** New Sale leads, then the app's own order. */
export const QUICK_TILES = [...QUICK_ACTIONS].sort(
  (a, b) => Number(b.label === 'New Sale') - Number(a.label === 'New Sale'),
);

/** A name with its last word in italics, as the site's headings have. */
export const TileName = ({ text }: { text: string }) => {
  const words = text.split(' ');
  const last = words.pop();
  return (
    <b>
      {words.length ? (
        <>
          {words.join(' ')} <i>{last}</i>
        </>
      ) : (
        last
      )}
    </b>
  );
};
