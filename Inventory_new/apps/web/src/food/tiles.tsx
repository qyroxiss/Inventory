// The six quick actions with their drawings: the dashboard's tiles and the phone's + New.

import type { ComponentType } from 'react';
import { QUICK_ACTIONS } from '../screens/main/nav.ts';
import { JournalArt, PartyArt, PaymentArt, PurchaseArt, ReceiptArt, SaleArt } from './art.tsx';

const ART: Record<(typeof QUICK_ACTIONS)[number]['label'], ComponentType> = {
  'New Sale': SaleArt,
  'New Purchase': PurchaseArt,
  Receipt: ReceiptArt,
  Payment: PaymentArt,
  'Journal Entry': JournalArt,
  'New Party': PartyArt,
};

/** New Sale leads, then the app's own order. */
export const QUICK_TILES = [...QUICK_ACTIONS]
  .sort((a, b) => Number(b.label === 'New Sale') - Number(a.label === 'New Sale'))
  .map((a) => ({ ...a, Art: ART[a.label] }));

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
