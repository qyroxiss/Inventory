// The Food & Dairy frame around every page (approved design, 2026-12-24: design/food-dairy): the
// menu with a plain-word line under each name, its sections opening beside it as cards, and the
// top bar. MainShell.tsx holds what they do (Quick find, years, logout, permissions); on a phone
// or tablet the menu is a drawer and the top bar's buttons move into it.

import { brand, industryLabel, permissionMessages } from '@qi/core';
import { Link, useLocation } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useAccess } from '../access.tsx';
import { Icon } from '../components/Icon.tsx';
import { setTheme, useTheme } from '../lib/theme.ts';
import { useHere } from '../screens/main/here.ts';
import { NAV, SECTION_ICONS, findItem, slug, type NavGroup } from '../screens/main/nav.ts';
import './food.css';
import { HELP } from './words.ts';

const CLOSE = 'M6 6l12 12M18 6 6 18';
const MENU = 'M4 7h16M4 12h16M4 17h16';
const SEARCH = 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M20 20l-3.9-3.9';

/** What the top bar's buttons do, wherever they are drawn. */
export type FrameActions = {
  fy: string;
  onFind: () => void;
  onYear: () => void;
  onLogout: () => void;
};

/** A section's screens as cards, each with its plain-word line. */
export function SectionCards({
  groups,
  icon,
  label,
}: {
  groups: NavGroup[];
  icon: string;
  label: string;
}) {
  const { screenSlug } = useHere();
  return groups.map((g) => (
    <section key={g.label || label} className="flex flex-col gap-2.5">
      {g.label && <h3 className="ledger-label m-0 font-medium text-primary-text">{g.label}</h3>}
      <div className="fd-cards">
        {g.items.map((name) => {
          const item = findItem(slug(name))!;
          return (
            <Link
              key={name}
              to="/app/$screen"
              params={{ screen: item.slug }}
              aria-current={screenSlug === item.slug ? 'page' : undefined}
              className="fd-card"
            >
              <span className="bx">
                <Icon d={icon} size={19} />
              </span>
              <span className="min-w-0">
                <b>{name}</b>
                <span className="hp">{HELP[name]}</span>
              </span>
              <span aria-hidden="true" className="go">
                →
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  ));
}

/** "10 entries · 2 categories", as on the app's section pages. */
export const sectionCount = (groups: NavGroup[]) => {
  const n = groups.reduce((sum, g) => sum + g.items.length, 0);
  return groups.some((g) => g.label)
    ? `${n} entries · ${groups.length} categories`
    : `${n} entries`;
};

export function FoodSidebar({
  open,
  onClose,
  fy,
  onFind,
  onYear,
  onLogout,
}: FrameActions & { open: boolean; onClose: () => void }) {
  const access = useAccess();
  const here = useHere();
  const theme = useTheme();
  /** The section opened beside the menu. */
  const [shown, setShown] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Closing the drawer, or going to another page, closes the section opened in it.
  const { pathname } = useLocation();
  useEffect(() => setShown(null), [open, pathname]);
  useEffect(() => {
    if (!shown) return;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShown(null);
      opener.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown]);

  // Role Permissions: only the pages this user may open, and sections that have any.
  const sections = NAV.map((s, i) => ({
    label: s.label,
    icon: SECTION_ICONS[i]!,
    no: `0${i + 1}`,
    groups: s.groups
      .map((g) => ({ ...g, items: g.items.filter((l) => access.view(l)) }))
      .filter((g) => g.items.length),
  })).filter((s) => (s.label === 'Dashboard' ? access.view('Dashboard') : s.groups.length));
  const current = sections.find((s) => s.label === shown);
  const half = Math.ceil(brand.appName.length / 2);
  /** A drawer button: does its work with the drawer out of the way. */
  const from = (act: () => void) => () => {
    onClose();
    act();
  };

  return (
    <>
      {current && (
        // A click anywhere else closes the section.
        <div
          aria-hidden="true"
          onClick={() => setShown(null)}
          className="fixed inset-0 z-20 max-lg:hidden print:hidden"
        />
      )}
      <nav
        aria-label="Navigation"
        // Tapping any page closes the menu, even one already open.
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('a')) return;
          setShown(null);
          onClose();
        }}
        className={`fd-side relative z-30 flex min-h-0 flex-[0_0_272px] flex-col border-r border-border print:hidden max-lg:fixed max-lg:inset-x-0 max-lg:top-0 max-lg:bottom-[var(--notice-h,0px)] max-lg:z-40 max-lg:overflow-y-auto ${
          open ? '' : 'max-lg:hidden'
        }`}
      >
        <span aria-hidden="true" className="fd-margin left-11" />
        <span aria-hidden="true" className="fd-margin left-12" />
        <div className="flex min-h-16 flex-none items-center gap-2.5 border-b border-border pl-16 pr-3.5">
          <span className="flex-1">
            <span className="block font-serif text-[28px] leading-none">
              {brand.appName.slice(0, half)}
              <span className="italic">{brand.appName.slice(half)}.</span>
            </span>
            <span className="mt-[3px] block font-mono text-[11px] uppercase leading-none tracking-[0.1em] text-primary-text">
              {industryLabel('food')}
            </span>
          </span>
          <button type="button" onClick={onClose} className="fd-btn lg:hidden">
            <Icon d={CLOSE} size={17} width={2.2} />
            Close
          </button>
        </div>
        <span className="ledger-label pb-2 pl-16 pr-5 pt-4">Navigation</span>
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {sections.map((s) => {
            const isHere = s.label === here.section;
            const inner = (
              <>
                <span aria-hidden="true" className="no font-mono">
                  {s.no}
                </span>
                <Icon d={s.icon} size={19} />
                <span className="min-w-0">
                  <b>{s.label}</b>
                  <small>{HELP[s.label]}</small>
                </span>
              </>
            );
            const cls = `fd-nav ${isHere || shown === s.label ? 'on' : ''}`;
            return s.label === 'Dashboard' ? (
              <Link
                key={s.label}
                to="/app"
                activeOptions={{ exact: true }}
                aria-current={isHere ? 'page' : undefined}
                className={cls}
              >
                {inner}
              </Link>
            ) : (
              <button
                key={s.label}
                type="button"
                aria-expanded={shown === s.label}
                aria-current={isHere ? 'true' : undefined}
                onClick={(e) => {
                  opener.current = e.currentTarget;
                  setShown((x) => (x === s.label ? null : s.label));
                }}
                className={cls}
              >
                {inner}
              </button>
            );
          })}
          <div className="flex flex-wrap gap-2 py-4 pl-16 pr-3.5 lg:hidden">
            <button type="button" onClick={from(onFind)} className="fd-btn light">
              <Icon d={SEARCH} size={17} width={2} />
              Quick find...
            </button>
            <button type="button" onClick={from(onYear)} className="fd-btn light">
              Change Year{fy && ` (${fy})`}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="fd-btn light"
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button type="button" onClick={from(onLogout)} className="fd-btn">
              Logout
            </button>
          </div>
        </div>

        {current && (
          <div
            ref={panel}
            tabIndex={-1}
            role="region"
            aria-label={current.label}
            className="fd-panel outline-none"
          >
            <div className="flex items-end justify-between gap-3 border-b-2 border-foreground pb-3.5">
              <div className="min-w-0">
                <span className="ledger-label">Navigation › {current.label}</span>
                <h2 className="m-0 my-1.5 font-serif text-[42px] font-normal leading-none max-sm:text-[34px]">
                  {current.label}
                </h2>
                <span className="font-mono text-[12.5px] text-muted-foreground">
                  {sectionCount(current.groups)}
                </span>
              </div>
              <button type="button" onClick={() => setShown(null)} className="fd-btn">
                <Icon d={CLOSE} size={17} width={2.2} />
                Close
              </button>
            </div>
            <SectionCards groups={current.groups} icon={current.icon} label={current.label} />
          </div>
        )}
      </nav>
    </>
  );
}

export function FoodHeader({
  company,
  user,
  role,
  viewOnly,
  menuOpen,
  onMenu,
  fy,
  onFind,
  onYear,
  onLogout,
}: FrameActions & {
  company?: string;
  user: string;
  role?: string;
  viewOnly: boolean;
  menuOpen: boolean;
  onMenu: () => void;
}) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <header className="flex min-h-16 flex-none items-center gap-3.5 border-b border-border px-8 print:hidden max-lg:gap-3 max-lg:px-4 max-lg:py-2.5">
      <button
        type="button"
        onClick={onMenu}
        aria-expanded={menuOpen}
        className="fd-btn px-3 lg:hidden"
      >
        <Icon d={MENU} size={19} width={2} />
        Menu
      </button>
      <span className="min-w-0 truncate font-serif text-[27px] leading-tight max-lg:text-[23px]">
        {company}
      </span>
      {fy && (
        <button
          type="button"
          onClick={onYear}
          title="Change Year"
          aria-haspopup="dialog"
          className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground px-3 py-[5px] font-mono text-[12.5px] hover:bg-accent max-lg:hidden"
        >
          {fy}
          <span aria-hidden="true" className="text-[9px]">
            ▼
          </span>
        </button>
      )}
      {viewOnly && (
        <span
          title={permissionMessages.viewOnly}
          className="flex-none whitespace-nowrap border border-amber-600/50 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200"
        >
          View only
        </span>
      )}
      <span className="flex-1" />
      <button
        type="button"
        onClick={onFind}
        aria-label="Quick find"
        className="fd-btn light h-10 flex-[0_1_230px] pl-3 pr-2 text-sm font-normal text-muted-foreground max-lg:hidden"
      >
        <Icon d={SEARCH} size={16} width={2} />
        <span className="flex-1 truncate text-left">Quick find...</span>
        <kbd className="border border-border px-1.5 py-px font-mono text-[11.5px] text-foreground">
          Ctrl K
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => setTheme(next)}
        aria-label={`Switch to ${next} theme`}
        className="fd-btn light h-10 rounded-full bg-transparent text-sm font-normal text-muted-foreground max-lg:hidden"
      >
        {theme === 'dark' ? 'Light' : 'Dark'}
      </button>
      {user && (
        <span className="flex items-center gap-2.5 max-lg:hidden">
          <span
            aria-hidden="true"
            className="grid size-[38px] place-items-center bg-foreground font-serif text-[21px] text-card"
          >
            {user.charAt(0).toUpperCase()}
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-[14.5px] font-semibold">{user}</span>
            <span className="font-mono text-xs text-muted-foreground">{role}</span>
          </span>
        </span>
      )}
      <button type="button" onClick={onYear} className="fd-btn light h-10 text-sm max-xl:hidden">
        Change Year
      </button>
      <button
        type="button"
        onClick={onLogout}
        title="Sign Out"
        className="fd-btn h-10 text-sm max-lg:hidden"
      >
        Logout
      </button>
    </header>
  );
}
