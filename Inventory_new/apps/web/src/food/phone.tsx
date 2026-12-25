// The Food & Dairy frame on a phone or tablet (owner, 2026-12-25: "No logo or any icons visible
// anywhere?"): the logo, company and Quick find across the top, and a bar of icons at the thumb,
// with the six quick actions behind its big + New. FoodFrame.tsx has the menu they open and the
// computer's top bar; phone.css has how everything here looks and moves.

import { industryLabel, permissionMessages } from '@qi/core';
import { Link, useLocation } from '@tanstack/react-router';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { useAccess } from '../access.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Icon } from '../components/Icon.tsx';
import { Logo } from '../components/Logo.tsx';
import { useIndustry } from '../industry.tsx';
import { useHere } from '../screens/main/here.ts';
import { ICONS, NAV, slug } from '../screens/main/nav.ts';
import './phone.css';
import { QUICK_TILES, TileName } from './tiles.tsx';
import { TILE_HELP } from './words.ts';

const SEARCH = 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M20 20l-3.9-3.9';
const PLUS = 'M12 5v14M5 12h14';
const MENU = 'M4 7h16M4 12h16M4 17h16';
const CLOSE = 'M6 6l12 12M18 6 6 18';
const DOWN = 'M6 9l6 6 6-6';

/** "FY 2026-2027" as "FY 2026-27": the bar is narrow. */
const shortYear = (fy: string) => fy.replace(/(\d{4})-\d{2}(\d{2})$/, '$1-$2');

/** The menu's own button, wherever it is drawn; the cursor goes back to it when the menu closes. */
export const MENU_BUTTON = 'fd-menu-button';

function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const m = matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => matchMedia(query).matches,
  );
}
/** A phone or tablet: the width below which the menu is not beside the page. */
export const useSmallScreen = () => useMedia('(max-width: 1023px)');
/** A Food & Dairy book on a phone or tablet: reports are cards, so no column is cut off. */
export const useFoodPhone = () => {
  const small = useSmallScreen();
  return useIndustry() === 'food' && small;
};

export function PhoneTop({
  company,
  fy,
  viewOnly,
  page,
  onYear,
  onFind,
}: {
  company?: string;
  fy: string;
  viewOnly: boolean;
  /** What scrolls: the bar leaves while it is read downwards, and is back at the first pull up. */
  page: RefObject<HTMLElement | null>;
  onYear: () => void;
  onFind: () => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    const el = page.current;
    const top = bar.current;
    if (!el || !top) return;
    top.classList.remove('away');
    let last = el.scrollTop;
    const onScroll = () => {
      const y = el.scrollTop;
      if (Math.abs(y - last) < 8) return;
      top.classList.toggle('away', y > last && y > 70);
      last = y;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [page, pathname]);

  return (
    <header ref={bar} className="fd-top lg:hidden print:hidden">
      <Link to="/app" aria-label="Dashboard" className="flex-none">
        <Logo industry={industryLabel('food')} className="h-9" />
      </Link>
      <span className="flex-1" />
      {viewOnly && (
        <span title={permissionMessages.viewOnly} className="fd-viewonly">
          View only
        </span>
      )}
      {company && (
        <button type="button" onClick={onYear} aria-haspopup="dialog" className="fd-company">
          <b>{company}</b>
          <small>
            {shortYear(fy)}
            <Icon d={DOWN} size={12} width={2.4} />
          </small>
        </button>
      )}
      <button type="button" onClick={onFind} aria-label="Quick find" className="fd-find">
        <Icon d={SEARCH} size={21} width={2} />
      </button>
    </header>
  );
}

export function PhoneTabs({ menuOpen, onMenu }: { menuOpen: boolean; onMenu: () => void }) {
  const access = useAccess();
  const { section } = useHere();
  const { pathname } = useLocation();
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [pathname]);

  // Role Permissions: a section none of whose pages this user may open has no place here.
  const opens = (label: string) =>
    label === 'Dashboard'
      ? access.view(label)
      : !!NAV.find((s) => s.label === label)?.groups.some((g) =>
          g.items.some((i) => access.view(i)),
        );
  const actions = QUICK_TILES.filter((a) => access.view(a.screen));
  const page = (label: string, icon: string) =>
    opens(label) && {
      key: label,
      on: !menuOpen && section === label,
      node: (
        <Link
          {...(label === 'Dashboard'
            ? { to: '/app' }
            : { to: '/app/section/$section', params: { section: slug(label) } })}
          aria-current={!menuOpen && section === label ? 'page' : undefined}
        >
          <Icon d={icon} size={23} />
          <span>{label}</span>
        </Link>
      ),
    };
  type Tab = { key: string; on: boolean; node: ReactNode };
  const all: (Tab | false)[] = [
    page('Dashboard', ICONS.dashboard),
    page('Transactions', ICONS.transactions),
    actions.length > 0 && {
      key: 'New',
      on: false,
      node: (
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-haspopup="dialog"
          className="add"
        >
          <span className="plus">
            <Icon d={PLUS} size={27} width={2.3} />
          </span>
          <span>New</span>
        </button>
      ),
    },
    page('Reports', ICONS.reports),
    {
      key: 'Menu',
      // The other sections are found in the menu, so it is the lit one on their pages.
      on: menuOpen || !['Dashboard', 'Transactions', 'Reports'].includes(section ?? ''),
      node: (
        <button id={MENU_BUTTON} type="button" onClick={onMenu} aria-expanded={menuOpen}>
          <Icon d={menuOpen ? CLOSE : MENU} size={23} width={1.9} />
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
        </button>
      ),
    },
  ];
  const tabs = all.filter((t) => t !== false);
  const at = tabs.findIndex((t) => t.on);

  return (
    <>
      <nav
        aria-label="Main pages"
        className="fd-tabs lg:hidden print:hidden"
        style={{ '--n': tabs.length, '--at': Math.max(at, 0) } as CSSProperties}
      >
        <i aria-hidden="true" className={at < 0 ? 'none' : ''} />
        {tabs.map((t) => (
          <div key={t.key} className={t.on ? 'on' : ''}>
            {t.node}
          </div>
        ))}
      </nav>
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title={['Quick', 'Actions']}
        className="w-[560px]"
      >
        <div className="fd-add">
          {actions.map(({ label, screen, Art }, i) => (
            <Link
              key={label}
              to="/app/$screen"
              params={{ screen: slug(screen) }}
              onClick={() => setAdding(false)}
              className={label === 'New Sale' ? 'main' : ''}
              style={{ '--i': i } as CSSProperties}
            >
              <TileName text={label} />
              <small>{TILE_HELP[label]}</small>
              <span className="pic">
                <Art />
              </span>
            </Link>
          ))}
        </div>
        <button type="button" onClick={() => setAdding(false)} className="fd-add-close">
          Cancel
        </button>
      </Dialog>
    </>
  );
}

/** The figure that matters and the one big button, always in view at the foot of a long page. */
export const SaveBar = ({
  label,
  figure,
  alert,
  children,
}: {
  label: string;
  figure: string;
  alert?: boolean;
  children: ReactNode;
}) => (
  <div className="fd-savebar">
    <span className="sum">
      <small className={alert ? 'text-destructive' : ''}>{label}</small>
      <b className={figure.length > 11 ? 'long' : ''}>{figure}</b>
    </span>
    {children}
  </div>
);
