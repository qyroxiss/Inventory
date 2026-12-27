// The frame around every page of an open book, whatever its industry (approved design, 2026-12-24:
// design/food-dairy; Tyre too since 2026-12-26; trade/trade.tsx has what each says and draws): the
// menu with a plain-word line under each name, its sections opening beside it as cards, and the
// top bar. MainShell.tsx holds what they do (Quick find, years, logout, permissions). On a phone or
// tablet the menu is a page of tiles, opened from the bar at the foot (phone.tsx). On a computer the
// top bar's Hide slides the menu away, so the page gets its room, and Menu slides it back (owner,
// 2026-12-24).

import { permissionMessages } from '@qi/core';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useAccess } from '../access.tsx';
import { Icon } from '../components/Icon.tsx';
import { Logo } from '../components/Logo.tsx';
import { setTheme, useTheme } from '../lib/theme.ts';
import { useHere } from '../screens/main/here.ts';
import { NAV, SECTION_ICONS, findItem, slug, type NavGroup } from '../screens/main/nav.ts';
import { useTrade } from '../trade/trade.tsx';
import './food.css';
import { MENU_BUTTON } from './phone.tsx';

const CLOSE = 'M6 6l12 12M18 6 6 18';
const BACK = 'M19 12H5M11 18l-6-6 6-6';
const YEAR = 'M4 5h16v15H4zM4 9.5h16M8 3v4M16 3v4M9 14.7l2 2 4-4';
const MOON = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z';
const SUN =
  'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4';
const PERSON = 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-4 3.2-6.5 7.5-6.5s7.5 2.5 7.5 6.5';
const OUT = 'M14 4H5v16h9M10 12h11M17.5 8.5 21 12l-3.5 3.5';
/** How long a section takes to roll back (.fd-panel.out in food.css). */
const ROLL_UP_MS = 200;
/** A row's place in line, for food.css to bring the rows in one after another. */
const nth = (i: number) => ({ '--i': i }) as CSSProperties;
const SEARCH = 'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M20 20l-3.9-3.9';

const HIDDEN_KEY = 'qi-menu-hidden';
const focusMenuButton = () =>
  requestAnimationFrame(() => document.getElementById(MENU_BUTTON)?.focus());

/** Whether the side menu is put away on a computer; remembered on this device. */
export function useMenuHidden() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDDEN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setHidden(next);
    try {
      if (next) localStorage.setItem(HIDDEN_KEY, '1');
      else localStorage.removeItem(HIDDEN_KEY);
    } catch {
      /* private window: kept until the page is closed */
    }
  };
  return [hidden, set] as const;
}

/** The value; once cleared, still the last one for a moment, so what it draws can leave smoothly. */
function useLinger<T>(value: T | null, ms: number) {
  const [last, setLast] = useState(value);
  useEffect(() => {
    if (value !== null) {
      setLast(value);
      return;
    }
    const t = setTimeout(() => setLast(null), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value ?? last;
}

/** What the top bar's buttons do, wherever they are drawn. */
export type FrameActions = {
  fy: string;
  onFind: () => void;
  onYear: () => void;
  onLogout: () => void;
  /** My Account; none on the desktop app, which has no account. */
  onAccount?: () => void;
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
  const { help, icons, pageName } = useTrade();
  return groups.map((g) => (
    <section key={g.label || label} className="flex flex-col gap-2.5">
      {g.label && <h3 className="ledger-label m-0 font-medium text-primary-text">{g.label}</h3>}
      <div className="fd-cards">
        {g.items.map((name, i) => {
          const item = findItem(slug(name))!;
          return (
            <Link
              key={name}
              to="/app/$screen"
              params={{ screen: slug(pageName(name)) }}
              aria-current={screenSlug === item.slug ? 'page' : undefined}
              className="fd-card"
              style={nth(i)}
            >
              <span className="bx">
                <Icon d={icons[name] ?? icon} size={21} />
              </span>
              <span className="min-w-0">
                <b>{pageName(name)}</b>
                <span className="hp">{help[name]}</span>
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
  hidden,
  company,
  user,
  role,
  fy,
  onFind,
  onYear,
  onLogout,
  onAccount,
}: FrameActions & {
  company?: string;
  user: string;
  role?: string;
  open: boolean;
  onClose: () => void;
  hidden: boolean;
}) {
  const access = useAccess();
  const { label: tradeName, help } = useTrade();
  const here = useHere();
  const theme = useTheme();
  /** The section opened beside the menu. */
  const [shown, setShown] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  // Closing the drawer, or going to another page, closes the section opened in it.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => setShown(null), [open, hidden, pathname]);
  // The rows follow one another only when the menu is brought back, not on every page load.
  const first = useRef(hidden);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (open || hidden !== first.current) setMoved(true);
  }, [open, hidden]);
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
  // On a phone, the menu open over the page: the cursor goes into it, and Escape closes it (a section
  // open in it first).
  useEffect(() => {
    if (open) menu.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open || shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onClose();
      focusMenuButton();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, shown, onClose]);

  // Role Permissions: only the pages this user may open, and sections that have any.
  const sections = NAV.map((s, i) => ({
    label: s.label,
    icon: SECTION_ICONS[i]!,
    no: `0${i + 1}`,
    groups: s.groups
      .map((g) => ({ ...g, items: g.items.filter((l) => access.view(l)) }))
      .filter((g) => g.items.length),
  })).filter((s) => (s.label === 'Dashboard' ? access.view('Dashboard') : s.groups.length));
  const onSectionPage = pathname.startsWith('/app/section/');
  const drawn = useLinger(shown, ROLL_UP_MS);
  const current = sections.find((s) => s.label === drawn);
  /** A drawer button: does its work with the drawer out of the way. */
  const from = (act: () => void) => () => {
    onClose();
    act();
  };

  return (
    <>
      {shown && (
        // A click anywhere else closes the section.
        <div
          aria-hidden="true"
          onClick={() => setShown(null)}
          className="fixed inset-0 z-20 max-lg:hidden print:hidden"
        />
      )}
      <nav
        ref={menu}
        tabIndex={-1}
        aria-label="Navigation"
        // Tapping any page closes the menu, even one already open.
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('a')) return;
          setShown(null);
          onClose();
        }}
        className={`fd-side z-30 flex min-h-0 flex-[0_0_272px] flex-col border-r border-border outline-none print:hidden max-lg:z-40 ${
          open ? 'open' : ''
        } ${hidden ? 'away' : ''} ${moved ? 'moved' : ''}`}
      >
        <span aria-hidden="true" className="fd-margin left-11" />
        <span aria-hidden="true" className="fd-margin left-12" />
        <div className="fd-side-head relative flex min-h-16 flex-none items-center gap-2.5 border-b border-border pl-16 pr-3.5">
          <span className="flex-1">
            <Logo industry={tradeName} className="h-[34px]" />
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              focusMenuButton();
            }}
            className="fd-btn lg:hidden"
          >
            <Icon d={CLOSE} size={17} width={2.2} />
            Close
          </button>
        </div>
        <span className="ledger-label pb-2 pl-16 pr-5 pt-4 max-lg:hidden">Navigation</span>
        <div className="fd-me lg:hidden">
          <span aria-hidden="true" className="who">
            {user.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <b>{company}</b>
            <small>
              {user}
              {role && ` · ${role}`}
            </small>
          </span>
        </div>
        <button type="button" onClick={from(onFind)} className="fd-search lg:hidden">
          <Icon d={SEARCH} size={19} width={2} />
          Quick find...
        </button>
        <div className="fd-rows lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {sections.map((s, i) => {
            const isHere = s.label === here.section;
            // One row at a time: the section opened beside the menu, else the page's own.
            const on = shown ? shown === s.label : isHere;
            const inner = (
              <>
                <span aria-hidden="true" className="no font-mono">
                  {s.no}
                </span>
                <Icon d={s.icon} size={19} />
                <span className="min-w-0">
                  <b>{s.label}</b>
                  <small>{help[s.label]}</small>
                </span>
              </>
            );
            const cls = `fd-nav ${on ? 'on' : ''}`;
            return s.label === 'Dashboard' ? (
              <Link
                key={s.label}
                to="/app"
                activeOptions={{ exact: true }}
                aria-current={isHere ? 'page' : undefined}
                className={cls}
                style={nth(i)}
              >
                {inner}
              </Link>
            ) : (
              <button
                key={s.label}
                type="button"
                aria-expanded={onSectionPage ? undefined : shown === s.label}
                aria-current={isHere ? 'true' : undefined}
                onClick={(e) => {
                  // On a section's page another section takes its place, instead of opening on top
                  // of it (owner, 2026-12-24). Over a bill or any other page it still opens beside
                  // the menu, so what's typed there stays.
                  if (onSectionPage) {
                    onClose();
                    void navigate({
                      to: '/app/section/$section',
                      params: { section: slug(s.label) },
                    });
                    return;
                  }
                  opener.current = e.currentTarget;
                  setShown((x) => (x === s.label ? null : s.label));
                }}
                className={cls}
                style={nth(i)}
              >
                {inner}
              </button>
            );
          })}
          <button type="button" onClick={from(onYear)} className="fd-nav lg:hidden" style={nth(7)}>
            <Icon d={YEAR} size={19} />
            <span className="min-w-0">
              <b>Change Year</b>
              <small>{fy}</small>
            </span>
          </button>
          {onAccount && (
            <button
              type="button"
              onClick={from(onAccount)}
              className="fd-nav lg:hidden"
              style={nth(8)}
            >
              <Icon d={PERSON} size={19} />
              <span className="min-w-0">
                <b>My Account</b>
                <small>Plan, help, password</small>
              </span>
            </button>
          )}
          <div className="fd-last lg:hidden">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="fd-btn light"
            >
              <Icon d={theme === 'dark' ? SUN : MOON} size={18} />
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button type="button" onClick={from(onLogout)} className="fd-btn">
              <Icon d={OUT} size={18} />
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
            className={`fd-panel outline-none ${shown ? '' : 'out'}`}
          >
            <div className="fd-panel-head flex items-end justify-between gap-3 border-b-2 border-foreground pb-3.5">
              <div className="min-w-0">
                <span className="ledger-label">Navigation › {current.label}</span>
                <h2 className="m-0 my-1.5 font-serif text-[42px] font-normal leading-none max-sm:text-[34px]">
                  {current.label}
                </h2>
                <span className="font-mono text-[12.5px] text-muted-foreground">
                  {sectionCount(current.groups)}
                </span>
              </div>
              <button type="button" onClick={() => setShown(null)} className="fd-btn max-lg:hidden">
                <Icon d={CLOSE} size={17} width={2.2} />
                Close
              </button>
              {/* On a phone it's back to the menu's tiles. */}
              <button type="button" onClick={() => setShown(null)} className="fd-btn lg:hidden">
                <Icon d={BACK} size={18} width={2.2} />
                Back
              </button>
            </div>
            {/* A key of its own, so another section's cards come in afresh. */}
            <Fragment key={current.label}>
              <SectionCards groups={current.groups} icon={current.icon} label={current.label} />
            </Fragment>
          </div>
        )}
      </nav>
    </>
  );
}

/** The computer's top bar; a phone or tablet has PhoneTop and PhoneTabs instead. */
export function FoodHeader({
  company,
  user,
  role,
  viewOnly,
  menuHidden,
  onHide,
  fy,
  onFind,
  onYear,
  onLogout,
}: FrameActions & {
  company?: string;
  user: string;
  role?: string;
  viewOnly: boolean;
  menuHidden: boolean;
  /** The side menu away or back, on a computer. */
  onHide: () => void;
}) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <header className="flex min-h-16 flex-none items-center gap-3.5 border-b border-border px-8 max-lg:hidden print:hidden">
      <button
        type="button"
        onClick={onHide}
        aria-expanded={!menuHidden}
        title={menuHidden ? 'Bring the menu back' : 'Hide the menu and give the page more room'}
        className="fd-btn light h-10 w-[98px] flex-none gap-2.5 px-0 text-sm"
      >
        <span aria-hidden="true" className="fd-burger">
          <i />
          <i />
          <i />
        </span>
        {menuHidden ? 'Menu' : 'Hide'}
      </button>
      <span className="min-w-0 truncate font-serif text-[27px] leading-tight">{company}</span>
      {fy && (
        <button
          type="button"
          onClick={onYear}
          title="Change Year"
          aria-haspopup="dialog"
          className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground px-3 py-[5px] font-mono text-[12.5px] hover:bg-accent"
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
        className="fd-btn light h-10 flex-[0_1_230px] pl-3 pr-2 text-sm font-normal text-muted-foreground"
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
        className="fd-btn light h-10 rounded-full bg-transparent text-sm font-normal text-muted-foreground"
      >
        {theme === 'dark' ? 'Light' : 'Dark'}
      </button>
      {user && (
        <span className="flex items-center gap-2.5">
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
      <button type="button" onClick={onLogout} title="Sign Out" className="fd-btn h-10 text-sm">
        Logout
      </button>
    </header>
  );
}
