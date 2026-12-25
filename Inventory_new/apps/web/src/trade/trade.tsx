// What makes each industry's pages its own: its name under the logo, its words, pictures and shop
// front. Everything else (menu, dashboard, phone bars, second sign-in page) is one design for all of
// them (owner, 2026-12-26: "Same family"), so an improvement there reaches every industry at once.
// A new industry is a new entry here.

import { industryLabel, type Industry } from '@qi/core';
import type { ComponentType } from 'react';
import {
  JournalArt,
  PartyArt,
  PaymentArt,
  PurchaseArt,
  ReceiptArt,
  SaleArt,
} from '../food/art.tsx';
import { ITEM_ICONS, TYRE_ICONS } from '../food/icons.ts';
import {
  FIGURE_HELP,
  HELP,
  TILE_HELP,
  TYRE_FIGURE_HELP,
  TYRE_HELP,
  TYRE_TILE_HELP,
  foodName,
} from '../food/words.ts';
import { useIndustry } from '../industry.tsx';
import type { QUICK_ACTIONS } from '../screens/main/nav.ts';
import { TyrePartyArt, TyrePurchaseArt, TyreSaleArt } from './tyreArt.tsx';

export type Trade = {
  /** Under the logo. */
  label: string;
  /** What it calls a page; most keep the app's name. */
  pageName: (page: string) => string;
  /** The plain-word line of every section and page. */
  help: Record<string, string>;
  tileHelp: Record<string, string>;
  figureHelp: string[];
  icons: Record<string, string>;
  /** The drawing of each quick action. */
  art: Record<(typeof QUICK_ACTIONS)[number]['label'], ComponentType>;
  /** What is over the shop's door on the second sign-in page. */
  front: 'awning' | 'shutter';
};

const TRADES: Record<Industry, Trade> = {
  food: {
    label: industryLabel('food'),
    pageName: foodName,
    help: HELP,
    tileHelp: TILE_HELP,
    figureHelp: FIGURE_HELP,
    icons: ITEM_ICONS,
    art: {
      'New Sale': SaleArt,
      'New Purchase': PurchaseArt,
      Receipt: ReceiptArt,
      Payment: PaymentArt,
      'Journal Entry': JournalArt,
      'New Party': PartyArt,
    },
    front: 'awning',
  },
  tyre: {
    label: industryLabel('tyre'),
    pageName: (page) => page,
    help: TYRE_HELP,
    tileHelp: TYRE_TILE_HELP,
    figureHelp: TYRE_FIGURE_HELP,
    icons: TYRE_ICONS,
    art: {
      'New Sale': TyreSaleArt,
      'New Purchase': TyrePurchaseArt,
      Receipt: ReceiptArt,
      Payment: PaymentArt,
      'Journal Entry': JournalArt,
      'New Party': TyrePartyArt,
    },
    front: 'shutter',
  },
};

/** The open account's industry, as its pages show it. */
export const useTrade = () => TRADES[useIndustry()];
