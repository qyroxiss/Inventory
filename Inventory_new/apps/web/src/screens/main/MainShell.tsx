// The main screen's frame — approved design D1 "Ledger Desk" (docs/design/MAIN-SCREEN.md).
// MDA's MainShell (main.dart): the NAVIGATION sidebar on the left, a header with the company,
// FY, Quick find, the user and Logout, the page (dashboard, a section, or a screen), and the
// status bar. Quick find opens on Ctrl K.

import { brand, permissionMessages } from '@qi/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACCESS_KEY, PageAccessProvider, pageOfPath, useAccess } from '../../access.tsx';
import { api, unwrap } from '../../api.ts';
import { ConfirmUpdate, Dialog } from '../../components/Dialog.tsx';
import { Icon } from '../../components/Icon.tsx';
import { BrandLine } from '../../components/Logo.tsx';
import { setDecimals } from '../../format.ts';
import { setPreferences } from '../../prefs.ts';
import { NewLedgerHost } from '../../components/NewLedger.tsx';
import { FoodHeader, FoodSidebar, useMenuHidden } from '../../food/FoodFrame.tsx';
import { PhoneTabs, PhoneTop } from '../../food/phone.tsx';
import { getAccount } from '../../lib/account.ts';
import { useTrade } from '../../trade/trade.tsx';
import { ALL_ITEMS, findSection, slug, type NavItem } from './nav.ts';

export function MainShell() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const trade = useTrade();
  useLayoutEffect(() => {
    // The sizes and drawing colours of the pages inside a book (food/food.css, food/phone.css).
    document.documentElement.classList.add('book');
    return () => document.documentElement.classList.remove('book');
  }, []);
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
  /** The side menu put away on a computer. */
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
  const name = me.data?.userName ?? '';
  const actions = {
    fy,
    onFind: () => setFindOpen(true),
    onYear: () => setYearOpen(true),
    onLogout: () => setLogoutAsk(true),
    onAccount: account.data ? () => void navigate({ to: '/account' }) : undefined,
  };

  return (
    <div
      onClick={(e) => {
        const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
        const newTab = e.ctrlKey || e.metaKey || e.shiftKey || link?.target === '_blank';
        if (link && !newTab && link.origin === location.origin) again(link.pathname);
      }}
      className="flex h-app-screen flex-col lg:min-h-[600px] print:block print:h-auto"
    >
      <div className="flex min-h-0 flex-1 print:block">
        <FoodSidebar
          open={menuOpen}
          onClose={closeMenu}
          hidden={menuHidden}
          company={me.data?.companyName}
          user={name}
          role={me.data?.role}
          {...actions}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col print:block">
          <PhoneTop company={me.data?.companyName} viewOnly={viewOnly} page={main} {...actions} />
          <FoodHeader
            company={me.data?.companyName}
            user={name}
            role={me.data?.role}
            viewOnly={viewOnly}
            menuHidden={menuHidden}
            onHide={() => setMenuHidden(!menuHidden)}
            {...actions}
          />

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

      <PhoneTabs menuOpen={menuOpen} onMenu={() => setMenuOpen((o) => !o)} />
      <footer className="flex h-[30px] flex-none items-center gap-[18px] border-t border-border bg-card px-5 font-mono text-[11px] text-muted-foreground max-lg:hidden print:hidden">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-[7px] rounded-full bg-primary" />
          Ready
        </span>
        <BrandLine />
        <span className="flex-1" />
        {account.data && (
          <button
            type="button"
            title="Your plan, help and password"
            onClick={() => void navigate({ to: '/account' })}
            className="min-w-0 cursor-pointer truncate underline underline-offset-2 hover:text-foreground"
          >
            My Account: {account.data.email}
          </button>
        )}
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
          const screen = slug(trade.pageName(item.label));
          again(`/app/${screen}`);
          void navigate({ to: '/app/$screen', params: { screen } });
        }}
      />
    </div>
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
  // Each screen's plain-word line shows here too, and can be searched ("paid").
  const { help, icons, pageName } = useTrade();
  const needle = q.trim().toLowerCase();
  const hits = ALL_ITEMS.filter(
    (i) =>
      access.view(i.label) &&
      (!needle ||
        pageName(i.label).toLowerCase().includes(needle) ||
        i.section.toLowerCase().includes(needle) ||
        i.group.toLowerCase().includes(needle) ||
        !!help[i.label]?.toLowerCase().includes(needle)),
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
        {/* A phone has no Esc key. */}
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 h-11 flex-none cursor-pointer px-2 text-[15px] font-semibold text-primary-text lg:hidden"
        >
          Close
        </button>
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
            {icons[i.label] && (
              <span className="bx sm:hidden">
                <Icon d={icons[i.label]!} size={20} />
              </span>
            )}
            <span
              className={`name flex items-center gap-2.5 text-[15px] ${i.built ? '' : 'text-muted-foreground'}`}
            >
              {pageName(i.label)}
              <span className="text-sm text-muted-foreground">{help[i.label]}</span>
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
