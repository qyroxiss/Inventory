// The main screen's frame — approved design D1 "Ledger Desk" (docs/design/MAIN-SCREEN.md).
// MDA's MainShell (main.dart): the NAVIGATION sidebar on the left, a header with the company,
// FY, Quick find, the user and Logout, the page (dashboard, a section, or a screen), and the
// status bar. Quick find opens on Ctrl K.

import { brand, permissionMessages } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACCESS_KEY, PageAccessProvider, pageOfPath, useAccess } from '../../access.tsx';
import { api, unwrap } from '../../api.ts';
import { ConfirmUpdate, Dialog } from '../../components/Dialog.tsx';
import { Icon } from '../../components/Icon.tsx';
import { BrandLine, Logo } from '../../components/Logo.tsx';
import { setDecimals } from '../../format.ts';
import { setPreferences } from '../../prefs.ts';
import { NewLedgerHost } from '../../components/NewLedger.tsx';
import { FoodHeader, FoodSidebar, useMenuHidden } from '../../food/FoodFrame.tsx';
import { ITEM_ICONS } from '../../food/icons.ts';
import { PhoneTabs, PhoneTop } from '../../food/phone.tsx';
import { HELP, foodName } from '../../food/words.ts';
import { useIndustry } from '../../industry.tsx';
import { getAccount } from '../../lib/account.ts';
import { setTheme, useTheme } from '../../lib/theme.ts';
import { useHere } from './here.ts';
import { ALL_ITEMS, NAV, SECTION_ICONS, findItem, findSection, slug, type NavItem } from './nav.ts';

export function MainShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const theme = useTheme();
  // The customer's industry picks the frame (menu and top bar); everything it does is the same.
  const food = useIndustry() === 'food';
  useLayoutEffect(() => {
    // Food & Dairy's sizes and drawing colours (food/food.css).
    document.documentElement.classList.toggle('food', food);
    return () => document.documentElement.classList.remove('food');
  }, [food]);
  const me = useQuery({
    queryKey: ['book-me'],
    queryFn: () => unwrap(api.api.book.me.$get()),
    gcTime: 0,
  });
  const account = useQuery({ queryKey: ['account'], queryFn: getAccount });
  // The company's decimal places, in place before any page draws a figure.
  const decimals = useQuery({
    queryKey: ['decimals'],
    queryFn: () => unwrap(api.api.settings.decimals.$get()),
  });
  if (decimals.data) setDecimals(decimals.data);
  // Item entry order and print page layout, likewise in place first.
  const prefs = useQuery({
    queryKey: ['preferences'],
    queryFn: () => unwrap(api.api.settings.preferences.$get()),
  });
  if (prefs.data) setPreferences(prefs.data);
  const [findOpen, setFindOpen] = useState(false);
  // Phones and tablets: the sidebar is a drawer behind ☰, closed again once a page opens.
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  /** Food & Dairy: the side menu put away on a computer. */
  const [menuHidden, setMenuHidden] = useMenuHidden();
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setMenuOpen(false), [pathname]);
  // Nothing typed is kept once a page is left, and opening the page you are already on starts it
  // again, empty (owner, 2026-12-25). Another page always starts fresh by itself.
  const [opened, setOpened] = useState(0);
  // The page still on screen: for a moment it's the old one, after another page has been picked.
  const shown = useRouterState({ select: (s) => s.resolvedLocation?.pathname });
  const again = (to: string) => {
    if (to === pathname || to === shown) setOpened((n) => n + 1);
  };
  // Role Permissions: the page on screen, and whether this user may open or change it.
  const access = useAccess();
  const page = pageOfPath(pathname);
  const sectionSlug = /^\/app\/section\/([^/]+)/.exec(pathname)?.[1];
  const sectionShown = (() => {
    const sec = sectionSlug ? findSection(sectionSlug) : null;
    return !sec || sec.groups.some((g) => g.items.some((l) => access.view(l)));
  })();
  const allowed = (page ? access.view(page) : true) && sectionShown;
  const viewOnly = !!page && allowed && !access.edit(page);
  // Signed in with the Dashboard hidden: open the first page this user may use instead.
  useEffect(() => {
    if (!access.ready || page !== 'Dashboard' || access.view('Dashboard')) return;
    const first = ALL_ITEMS.find((i) => access.view(i.label));
    if (first) void navigate({ to: '/app/$screen', params: { screen: first.slug }, replace: true });
  }, [access, page, navigate]);
  // A change made by the Admin shows on the next page change.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ACCESS_KEY });
  }, [pathname, queryClient]);

  // Ctrl K (⌘K on a Mac) opens Quick find from anywhere on the main screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [logoutAsk, setLogoutAsk] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);

  /** Close the open book: MDA's Logout, and the first step of changing year. */
  const closeBook = async () => {
    await api.api.book.logout.$post().catch(() => undefined);
    // Everything read from this book goes (ledgers, items, reports…), so the next book never
    // shows its figures; only the company list, the account and its industry stay (fixed
    // 2026-11-12).
    queryClient.removeQueries({
      predicate: (q) => !['book-index', 'account', 'industry'].includes(String(q.queryKey[0])),
    });
  };
  /** MDA's Logout: close the books and go back to Company & Year Setup. Asks first (added). */
  const logout = async () => {
    await closeBook();
    await navigate({ to: '/' });
  };
  /** Added: open another year of this company, or manage its years, from inside the app. */
  const leaveFor = async (to: '/' | '/years') => {
    const company = me.data?.companyId;
    await closeBook();
    await navigate({ to, search: company ? { company } : {} });
  };

  const fy = me.data ? `FY ${me.data.yearName}` : '';
  const next = theme === 'dark' ? 'light' : 'dark';
  const name = me.data?.userName ?? '';
  const actions = {
    fy,
    onFind: () => setFindOpen(true),
    onYear: () => setYearOpen(true),
    onLogout: () => setLogoutAsk(true),
  };

  return (
    <div
      onClick={(e) => {
        const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        const newTab = e.ctrlKey || e.metaKey || e.shiftKey || link?.target === '_blank';
        if (link && !newTab && link.origin === location.origin) again(link.pathname);
      }}
      className={`flex h-app-screen flex-col print:block print:h-auto ${food ? 'lg:min-h-[600px]' : 'min-h-[600px]'}`}
    >
      <div className="flex min-h-0 flex-1 print:block">
        {food ? (
          <FoodSidebar
            open={menuOpen}
            onClose={closeMenu}
            hidden={menuHidden}
            company={me.data?.companyName}
            user={name}
            role={me.data?.role}
            {...actions}
          />
        ) : (
          <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        )}
        {menuOpen && !food && (
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          />
        )}

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col print:block">
          {food && (
            <PhoneTop company={me.data?.companyName} viewOnly={viewOnly} page={main} {...actions} />
          )}
          {food ? (
            <FoodHeader
              company={me.data?.companyName}
              user={name}
              role={me.data?.role}
              viewOnly={viewOnly}
              menuHidden={menuHidden}
              onHide={() => setMenuHidden(!menuHidden)}
              {...actions}
            />
          ) : (
            <header className="flex h-16 flex-none items-center gap-4 border-b border-border pl-9 pr-8 print:hidden max-lg:gap-2.5 max-lg:px-4 max-sm:px-3">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
                aria-expanded={menuOpen}
                className="grid size-11 flex-none cursor-pointer place-items-center border-[1.5px] border-foreground lg:hidden"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
              <div className="flex min-w-0 items-baseline gap-3.5 max-md:flex-col max-md:gap-1">
                <span className="truncate font-serif text-[26px] leading-none max-md:max-w-full max-md:text-[20px]">
                  {me.data?.companyName}
                </span>
                {fy && (
                  <button
                    type="button"
                    onClick={() => setYearOpen(true)}
                    title="Change Year"
                    aria-haspopup="dialog"
                    className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-foreground px-2.5 py-1 font-mono text-xs hover:bg-accent max-md:border-0 max-md:p-0 max-md:text-[11px] max-md:text-muted-foreground max-md:underline max-md:underline-offset-2"
                  >
                    {fy}
                    <span aria-hidden="true" className="text-[9px]">
                      ▼
                    </span>
                  </button>
                )}
              </div>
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
                onClick={() => setFindOpen(true)}
                aria-label="Quick find"
                className="flex h-10 w-[300px] flex-none cursor-pointer items-center gap-2.5 border border-border bg-card pl-3 pr-2 text-sm text-muted-foreground max-lg:size-11 max-lg:justify-center max-lg:p-0"
              >
                <SearchIcon size={15} />
                <span className="flex-1 text-left max-lg:hidden">Quick find...</span>
                <kbd className="border border-border px-1.5 py-0.5 font-mono text-[11px] text-foreground max-lg:hidden">
                  Ctrl K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setTheme(next)}
                aria-label={`Switch to ${next} theme`}
                className="flex h-10 cursor-pointer items-center rounded-full border border-border px-3.5 text-[13px] text-muted-foreground max-md:hidden"
              >
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
              {me.data && (
                <div className="flex items-center gap-2.5 pl-1.5 max-md:hidden">
                  <span
                    aria-hidden="true"
                    className="grid size-9 place-items-center bg-foreground font-serif text-xl text-card"
                  >
                    {name.charAt(0).toUpperCase() || 'A'}
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-sm font-semibold">{name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {me.data.role}
                    </span>
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setYearOpen(true)}
                className="flex h-10 flex-none cursor-pointer items-center border-[1.5px] border-border px-4 text-sm font-semibold max-xl:hidden"
              >
                Change Year
              </button>
              <button
                type="button"
                onClick={() => setLogoutAsk(true)}
                title="Sign Out"
                className="flex h-10 flex-none cursor-pointer items-center border-[1.5px] border-foreground px-4 text-sm font-semibold max-lg:h-11 max-sm:px-3"
              >
                Logout
              </button>
            </header>
          )}

          {/* Pages never shrink below their content ([&>*]:shrink-0): a page taller than the
              window (long forms on a phone) scrolls here instead of spilling past its paper. */}
          <main
            ref={main}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto px-8 py-5 print:block print:overflow-visible print:p-0 max-lg:px-4 max-lg:py-4 max-sm:px-2 max-sm:py-2 [&>*]:shrink-0"
          >
            {(decimals.data || decimals.isError) && (prefs.data || prefs.isError) && (
              // "+ New" beside a ledger box opens Ledger Creation over the page, keeping it.
              <PageAccessProvider page={page}>
                <NewLedgerHost>{allowed ? <Outlet key={opened} /> : <NoAccess />}</NewLedgerHost>
              </PageAccessProvider>
            )}
          </main>
        </div>
      </div>

      {food && <PhoneTabs menuOpen={menuOpen} onMenu={() => setMenuOpen((o) => !o)} />}
      <footer
        className={`flex h-[30px] flex-none items-center gap-[18px] border-t border-border bg-card px-5 font-mono text-[11px] text-muted-foreground print:hidden ${food ? 'max-lg:hidden' : ''}`}
      >
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-[7px] rounded-full bg-primary" />
          Ready
        </span>
        <BrandLine />
        <span className="flex-1" />
        {account.data && <span className="truncate max-md:hidden">{account.data.email}</span>}
        <span>
          {fy}&nbsp;&nbsp;·&nbsp;&nbsp;v{brand.version}
        </span>
      </footer>

      <ConfirmUpdate
        open={logoutAsk}
        title={['Log', 'out']}
        text={`Log out of ${me.data?.companyName ?? 'this company'}${fy ? ` (${fy})` : ''}?\nYou'll go back to Company & Year Setup.`}
        confirmLabel="Logout"
        onCancel={() => setLogoutAsk(false)}
        onConfirm={() => {
          setLogoutAsk(false);
          void logout();
        }}
      />
      <Dialog
        open={yearOpen}
        onClose={() => setYearOpen(false)}
        title={['Financial', 'Year']}
        className="w-[520px]"
      >
        <div className="flex flex-col gap-[18px] px-[26px] pb-[26px] pt-[18px]">
          <p className="m-0 text-[15px] leading-[1.55]">
            You're in <strong>{fy}</strong> of {me.data?.companyName}. The open year is closed
            first.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={() => void leaveFor('/')}
              className="flex min-h-12 cursor-pointer flex-col items-start justify-center bg-primary px-5 py-2 text-left text-primary-foreground"
            >
              <span className="text-[15px] font-semibold">Change Year</span>
              <span className="text-[13px] opacity-85">Open another year of this company</span>
            </button>
            <button
              type="button"
              onClick={() => void leaveFor('/years')}
              className="flex min-h-12 cursor-pointer flex-col items-start justify-center border-[1.5px] border-foreground px-5 py-2 text-left"
            >
              <span className="text-[15px] font-semibold">Manage Years</span>
              <span className="text-[13px] text-muted-foreground">
                Add a new year or delete one
              </span>
            </button>
            <button
              type="button"
              onClick={() => setYearOpen(false)}
              className="flex h-11 cursor-pointer items-center justify-center text-sm font-semibold underline underline-offset-4"
            >
              Cancel
            </button>
          </div>
        </div>
      </Dialog>
      <QuickFind
        open={findOpen}
        onClose={() => setFindOpen(false)}
        onOpen={(item) => {
          setFindOpen(false);
          const screen = food ? slug(foodName(item.label)) : item.slug;
          again(`/app/${screen}`);
          void navigate({ to: '/app/$screen', params: { screen } });
        }}
      />
    </div>
  );
}

/**
 * MDA's NAVIGATION sidebar on ruled paper. The section you are in is highlighted and opens
 * its items underneath; MDA's own placeholders carry "Not built yet".
 */
function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { screenSlug, section: here } = useHere();
  const access = useAccess();

  return (
    <nav
      aria-label="Navigation"
      // Tapping any link closes the drawer, even one to the page already open.
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) onClose();
      }}
      className={`relative flex min-h-0 flex-[0_0_272px] flex-col border-r border-border bg-card bg-[repeating-linear-gradient(to_bottom,transparent_0_39px,var(--ledger-ruled)_39px_40px)] print:hidden max-lg:fixed max-lg:top-0 max-lg:bottom-[var(--notice-h,0px)] max-lg:left-0 max-lg:z-40 max-lg:w-[288px] max-lg:max-w-[85vw] max-lg:shadow-2xl max-lg:transition-transform ${
        open ? '' : 'max-lg:invisible max-lg:-translate-x-full'
      }`}
    >
      <div aria-hidden="true" className="absolute inset-y-0 left-11 w-px bg-ledger-margin" />
      <div aria-hidden="true" className="absolute inset-y-0 left-12 w-px bg-ledger-margin" />
      <div className="relative flex h-16 flex-none items-center border-b border-border pl-16 pr-5 max-lg:pr-3">
        <span className="flex-1">
          <Logo className="h-[27px]" />
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="grid size-11 cursor-pointer place-items-center border-[1.5px] border-foreground lg:hidden"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <span className="pb-2 pl-16 pr-5 pt-5 font-mono text-[11px] tracking-[0.14em] text-muted-foreground">
        NAVIGATION
      </span>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {NAV.map((s, i) => {
          // Role Permissions: only the pages this user may open, and sections that have any.
          const groups = s.groups
            .map((g) => ({ ...g, items: g.items.filter((l) => access.view(l)) }))
            .filter((g) => g.items.length);
          if (i === 0 ? !access.view('Dashboard') : !groups.length) return null;
          const on = s.label === here;
          const row = `grid min-h-11 w-full grid-cols-[26px_22px_minmax(0,1fr)] items-center gap-3 pl-3 pr-4 text-[15px] ${
            on ? 'bg-accent font-semibold' : ''
          }`;
          const inner = (
            <>
              <span
                className={`text-right font-mono text-[11px] ${on ? 'text-primary-text' : 'text-muted-foreground'}`}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className={on ? 'text-primary-text' : ''}
              >
                <path d={SECTION_ICONS[i]} />
              </svg>
              <span className="truncate">{s.label}</span>
            </>
          );
          return (
            <div key={s.label} className="flex flex-col">
              {i === 0 ? (
                // exact: otherwise the router counts every /app/... page as Dashboard's own and
                // marks it current for screen readers too.
                <Link
                  to="/app"
                  activeOptions={{ exact: true }}
                  aria-current={on ? 'page' : undefined}
                  className={row}
                >
                  {inner}
                </Link>
              ) : (
                <Link
                  to="/app/section/$section"
                  params={{ section: slug(s.label) }}
                  aria-current={on ? 'page' : undefined}
                  className={row}
                >
                  {inner}
                </Link>
              )}
              {on && groups.length > 0 && (
                <div className="flex flex-col pb-2.5 pt-0.5">
                  {groups.map((g) => (
                    <div key={g.label || s.label} className="flex flex-col">
                      {g.label && (
                        <span className="pb-1 pl-[98px] pr-4 pt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                          {g.label}
                        </span>
                      )}
                      {g.items.map((label) => {
                        const item = findItem(slug(label))!;
                        const active = screenSlug === item.slug;
                        return (
                          <Link
                            key={label}
                            to="/app/$screen"
                            params={{ screen: item.slug }}
                            aria-current={active ? 'page' : undefined}
                            className={`flex min-h-[34px] items-center justify-between gap-2 pl-[98px] pr-4 text-sm hover:underline hover:underline-offset-4 ${
                              item.built ? '' : 'text-muted-foreground'
                            } ${active ? 'font-semibold' : ''}`}
                          >
                            <span className="truncate">{label}</span>
                            {!item.built && <NotBuiltTag />}
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}

export const NotBuiltTag = () => (
  <span className="whitespace-nowrap border border-border px-[5px] py-px font-mono text-[9px] text-muted-foreground">
    Not built yet
  </span>
);

const SearchIcon = ({ size }: { size: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

/** Quick find: type to find any screen; ↑↓ to move, Enter to open, Esc to close. */
function QuickFind({
  open,
  onClose,
  onOpen,
}: {
  open: boolean;
  onClose: () => void;
  onOpen: (item: NavItem) => void;
}) {
  const [q, setQ] = useState('');
  const [hit, setHit] = useState(0);
  useEffect(() => {
    if (open) {
      setQ('');
      setHit(0);
    }
  }, [open]);

  const access = useAccess();
  // Food & Dairy: each screen's plain-word line shows here too, and can be searched ("paid").
  const food = useIndustry() === 'food';
  const nameOf = (i: NavItem) => (food ? foodName(i.label) : i.label);
  const needle = q.trim().toLowerCase();
  const hits = ALL_ITEMS.filter(
    (i) =>
      access.view(i.label) &&
      (!needle ||
        nameOf(i).toLowerCase().includes(needle) ||
        i.section.toLowerCase().includes(needle) ||
        i.group.toLowerCase().includes(needle) ||
        (food && !!HELP[i.label]?.toLowerCase().includes(needle))),
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={['Quick', 'find']}
      className="quick-find w-[640px]"
    >
      <div className="mt-3 flex items-center gap-3 border-y-2 border-foreground px-[26px]">
        <SearchIcon size={18} />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setHit(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHit((h) => Math.min(h + 1, hits.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHit((h) => Math.max(h - 1, 0));
            } else if (e.key === 'Enter' && hits[hit]) {
              e.preventDefault();
              onOpen(hits[hit]);
            }
          }}
          placeholder="Quick find..."
          aria-label="Quick find"
          autoComplete="off"
          className="h-14 min-w-0 flex-1 border-0 bg-transparent text-lg outline-none focus-visible:outline-none"
        />
        {food && (
          // A phone has no Esc key.
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 h-11 flex-none cursor-pointer px-2 text-[15px] font-semibold text-primary-text lg:hidden"
          >
            Close
          </button>
        )}
      </div>
      <div className="max-h-[50vh] overflow-y-auto">
        {hits.map((i, k) => (
          <button
            key={i.slug}
            type="button"
            onClick={() => onOpen(i)}
            onMouseEnter={() => setHit(k)}
            className={`hit flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-3 border-b border-border px-[26px] text-left ${
              k === hit ? 'bg-accent' : ''
            }`}
          >
            {food && ITEM_ICONS[i.label] && (
              <span className="bx sm:hidden">
                <Icon d={ITEM_ICONS[i.label]!} size={20} />
              </span>
            )}
            <span
              className={`name flex items-center gap-2.5 text-[15px] ${i.built ? '' : 'text-muted-foreground'}`}
            >
              {nameOf(i)}
              {food && <span className="text-sm text-muted-foreground">{HELP[i.label]}</span>}
              {!i.built && <NotBuiltTag />}
            </span>
            <span className="path font-mono text-[11px] text-muted-foreground">
              {i.section}
              {i.group && ` › ${i.group}`}
            </span>
          </button>
        ))}
        {hits.length === 0 && (
          <p className="m-0 px-[26px] py-4 text-sm text-muted-foreground">Nothing matches “{q}”.</p>
        )}
      </div>
      <div className="px-[26px] py-2.5 font-mono text-[11px] text-muted-foreground pointer-coarse:hidden">
        ↑↓ Navigate&nbsp;&nbsp;•&nbsp;&nbsp;Enter Open&nbsp;&nbsp;•&nbsp;&nbsp;Esc Close
      </div>
    </Dialog>
  );
}

/** In place of a page this user may not open (Role Permissions). */
function NoAccess() {
  return (
    <section className="ledger-paper flex min-h-full flex-col items-center justify-center gap-3 border border-border px-6 py-16 text-center">
      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
        Role Permissions
      </span>
      <p className="m-0 max-w-[420px] font-serif text-2xl">{permissionMessages.noAccess}</p>
      <p className="m-0 text-sm text-muted-foreground">Ask your Admin if you need it.</p>
    </section>
  );
}
