// Screen map, following MDA's flow (docs/LOGIC-SPEC.md §1, §8):
//
//   /signin          account sign-in / sign-up             (web & mobile only — layer 1)
//   /                company & year + book login, side by side (MDA CompanySetupPage + AuthPage — layer 2)
//   /company/new     new company                           (MDA CompanyCreationPage)
//   /years           manage years                          (MDA CompanyYearPage)
//   /app             main screen: dashboard                (MDA MainShell)
//   /app/section/<s> a section's page: its screens as cards (MDA's section page)
//   /app/<screen>    a menu item's screen (placeholder until built)
//
// Guards send you back a step when a session is missing, as MDA's navigation does.

import { QueryClient } from '@tanstack/react-query';
import {
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import { api } from './api.ts';
import { FoodDashboard } from './food/FoodDashboard.tsx';
import { FoodCashBank } from './food/FoodCashBank.tsx';
import { FoodJournal } from './food/FoodJournal.tsx';
import { FoodNote } from './food/FoodNote.tsx';
import { FoodPurchaseInvoice } from './food/FoodPurchaseInvoice.tsx';
import { FoodSalesInvoice } from './food/FoodSalesInvoice.tsx';
import { FoodSection } from './food/FoodSection.tsx';
import { INDUSTRY_KEY, byIndustry } from './industry.tsx';
import { Toaster } from './components/Toast.tsx';
import { AccountNotice } from './components/AccountNotice.tsx';
import { AccountScreen } from './screens/AccountScreen.tsx';
import { MyAccountScreen } from './screens/MyAccountScreen.tsx';
import { OwnerScreen } from './screens/OwnerScreen.tsx';
import { CompanyScreen } from './screens/company/CompanyScreen.tsx';
import { YearsScreen } from './screens/company/YearsScreen.tsx';
import { BooksScreen } from './screens/books/BooksScreen.tsx';
import { MainShell } from './screens/main/MainShell.tsx';
import { ScreenPlaceholder } from './screens/main/ScreenPlaceholder.tsx';
import { GroupMasterScreen } from './screens/masters/GroupMasterScreen.tsx';
import { LedgerCreationScreen } from './screens/masters/LedgerCreationScreen.tsx';
import { SubGroupMasterScreen } from './screens/masters/SubGroupMasterScreen.tsx';
import { MiscMasterScreen } from './screens/masters/MiscMasterScreen.tsx';
import { SaleTypeScreen } from './screens/masters/SaleTypeScreen.tsx';
import { CashBankTab } from './screens/vouchers/CashBankTab.tsx';
import { JournalTab } from './screens/vouchers/JournalTab.tsx';
import { NoteTab } from './screens/vouchers/NoteTab.tsx';
import { PurchaseInvoiceScreen } from './screens/transactions/PurchaseInvoiceScreen.tsx';
import { ReturnScreen } from './screens/transactions/ReturnScreen.tsx';
import { SalesInvoiceScreen } from './screens/transactions/SalesInvoiceScreen.tsx';
import { StockJournalScreen } from './screens/transactions/StockJournalScreen.tsx';
import {
  DayBookScreen,
  SalesRegisterScreen,
  StockSummaryScreen,
} from './screens/reports/ListReports.tsx';
import { BankReconciliationScreen } from './screens/reports/BankReconciliation.tsx';
import { BalanceSheetScreen, ProfitLossScreen } from './screens/reports/Statements.tsx';
import { StockRegisterScreen } from './screens/reports/StockRegister.tsx';
import {
  LedgerStatementScreen,
  OutstandingScreen,
  PurchaseRegisterScreen,
  TrialBalanceScreen,
} from './screens/reports/LedgerReports.tsx';
import {
  BackupScreen,
  CompanySettingsScreen,
  ImportDataScreen,
  LogsScreen,
} from './screens/tools/ToolsScreens.tsx';
import { UserManagementScreen } from './screens/tools/UserManagementScreen.tsx';
import { RolePermissionsScreen } from './screens/tools/RolePermissionsScreen.tsx';
import {
  GstAuditScreen,
  Gstr1Screen,
  Gstr3bScreen,
  HsnSummaryScreen,
  ItcScreen,
} from './screens/gst/GstReports.tsx';
import { Gstr9Screen } from './screens/gst/Gstr9Screen.tsx';
import { StockGroupScreen } from './screens/masters/StockGroupScreen.tsx';
import { StockItemScreen } from './screens/masters/StockItemScreen.tsx';
import { StockSubGroupScreen } from './screens/masters/StockSubGroupScreen.tsx';
import { TyreClaimScreen } from './screens/transactions/TyreClaimScreen.tsx';
import { ClaimRegisterScreen, SerialStatusScreen } from './screens/reports/TyreReports.tsx';

export const queryClient = new QueryClient();

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => (
    <>
      <Outlet />
      <AccountNotice />
      <Toaster />
    </>
  ),
});

/** Layer 1: an account session must exist (always true on desktop, where it is 'local'). */
const requireAccount = async () => {
  const res = await api.api.account.$get();
  if (res.status === 401) throw redirect({ to: '/signin' });
  // The account's industry, in place before any screen draws, so the right look is there at once.
  if (res.ok) queryClient.setQueryData(INDUSTRY_KEY, (await res.json()).industry);
};

/** Layer 2: a book session must exist, and the forced password change must be done (MDA blocks until it is). */
const requireBook = async () => {
  const res = await api.api.book.me.$get();
  if (!res.ok || (await res.json()).mustChangePassword) throw redirect({ to: '/' });
};

const signinRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/signin',
  // Already signed in (or desktop, where there is no account layer): straight to the books.
  beforeLoad: async () => {
    const res = await api.api.account.$get();
    if (res.ok) throw redirect({ to: '/' });
  },
  component: AccountScreen,
});

/** `?company=<id>`: the company to open with (Change Year, Manage Years). */
const companySearch = (s: Record<string, unknown>): { company?: string } =>
  typeof s.company === 'string' && s.company ? { company: s.company } : {};

const booksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: companySearch,
  beforeLoad: requireAccount,
  component: BooksScreen,
});

const newCompanyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/company/new',
  beforeLoad: requireAccount,
  component: CompanyScreen,
});

const yearsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/years',
  validateSearch: companySearch,
  beforeLoad: requireAccount,
  component: YearsScreen,
});

/** Owner Panel (added 2026-11-13): the software owner's accounts; anyone else goes back. */
const ownerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/owner',
  beforeLoad: async () => {
    const res = await api.api.account.$get();
    if (res.status === 401) throw redirect({ to: '/signin' });
    if (!res.ok || !(await res.json()).owner) throw redirect({ to: '/' });
  },
  component: OwnerScreen,
});

/** My Account (added 2026-12-27): the plan, whom to call, and one's own password. */
const myAccountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/account',
  beforeLoad: requireAccount,
  component: MyAccountScreen,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/app',
  beforeLoad: async () => {
    await requireAccount();
    await requireBook();
  },
  component: MainShell,
});

const dashboardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: FoodDashboard,
});

const sectionRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'section/$section',
  component: FoodSection,
});

const groupMasterRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'group-master',
  component: GroupMasterScreen,
});

const subGroupMasterRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'sub-group-master',
  component: SubGroupMasterScreen,
});

const ledgerCreationRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'ledger-creation',
  component: LedgerCreationScreen,
});

const unitMasterRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'unit-master',
  // Same screen as Godown: the key gives each its own fresh form when switching between them.
  component: () => <MiscMasterScreen key="unit" kind="unit" />,
});

const godownRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'godown',
  component: () => <MiscMasterScreen key="godown" kind="godown" />,
});

const salesExecRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'sales-executive',
  component: () => <MiscMasterScreen key="salesExec" kind="salesExec" />,
});

const stockGroupRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'stock-group',
  component: StockGroupScreen,
});

const stockSubGroupRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'stock-sub-group',
  component: StockSubGroupScreen,
});

const stockItemRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'stock-item',
  component: StockItemScreen,
});

const saleTypeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'sale-type',
  component: SaleTypeScreen,
});

// Accounting Vouchers: MDA's one page with five tabs; each tab has the menu item's own address.
const voucherRoute = (path: string, component: () => React.JSX.Element) =>
  createRoute({ getParentRoute: () => appRoute, path, component });
const receiptRoute = voucherRoute(
  'receipt',
  byIndustry(
    () => <CashBankTab key="receipt" kind="receipt" />,
    () => <FoodCashBank key="receipt" kind="receipt" />,
  ),
);
const paymentRoute = voucherRoute(
  'payment',
  byIndustry(
    () => <CashBankTab key="payment" kind="payment" />,
    () => <FoodCashBank key="payment" kind="payment" />,
  ),
);
const journalRoute = voucherRoute('journal-voucher', byIndustry(JournalTab, FoodJournal));
const debitNoteRoute = voucherRoute(
  'debit-note',
  byIndustry(
    () => <NoteTab key="debit" kind="debit" />,
    () => <FoodNote key="debit" kind="debit" />,
  ),
);
const creditNoteRoute = voucherRoute(
  'credit-note',
  byIndustry(
    () => <NoteTab key="credit" kind="credit" />,
    () => <FoodNote key="credit" kind="credit" />,
  ),
);

const purchaseInvoiceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'purchase-invoice',
  component: byIndustry(PurchaseInvoiceScreen, FoodPurchaseInvoice),
});

const salesInvoiceRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'sales-invoice',
  component: byIndustry(SalesInvoiceScreen, FoodSalesInvoice),
});

// Purchase Return / Sales Return (added 2026-11-09): one screen, two kinds.
const purchaseReturnRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'purchase-return',
  component: () => <ReturnScreen key="PRT" kind="PRT" />,
});
const salesReturnRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'sales-return',
  component: () => <ReturnScreen key="SRT" kind="SRT" />,
});

const stockJournalRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'stock-journal',
  component: StockJournalScreen,
});

// Tyre dealers (2026-12-02).
const tyreClaimRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'tyre-claim',
  component: TyreClaimScreen,
});
// The same page by its Food & Dairy name.
const damageClaimRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'damage-claim',
  component: TyreClaimScreen,
});

// Reports: each menu item's own address.
const reportRoute = (path: string, component: () => React.JSX.Element) =>
  createRoute({ getParentRoute: () => appRoute, path, component });
const reportRoutes = [
  reportRoute('stock-summary', StockSummaryScreen),
  reportRoute('stock-register', StockRegisterScreen),
  reportRoute('profit-loss', ProfitLossScreen),
  reportRoute('balance-sheet', BalanceSheetScreen),
  reportRoute('day-book', DayBookScreen),
  reportRoute('sales-register', SalesRegisterScreen),
  reportRoute('trial-balance', TrialBalanceScreen),
  reportRoute('ledger-statement', LedgerStatementScreen),
  reportRoute('bank-reconciliation', BankReconciliationScreen),
  reportRoute('purchase-register', PurchaseRegisterScreen),
  reportRoute('outstanding', OutstandingScreen),
  reportRoute('claim-register', ClaimRegisterScreen),
  reportRoute('serial-no-status', SerialStatusScreen),
  reportRoute('gstr-1', Gstr1Screen),
  reportRoute('gstr-3b', Gstr3bScreen),
  reportRoute('gstr-9', Gstr9Screen),
  reportRoute('gst-audit', GstAuditScreen),
  reportRoute('hsn-summary', HsnSummaryScreen),
  reportRoute('input-tax-credit', ItcScreen),
  reportRoute('backup-data', BackupScreen),
  reportRoute('user-management', UserManagementScreen),
  reportRoute('role-permissions', RolePermissionsScreen),
  reportRoute('company-settings', CompanySettingsScreen),
  reportRoute('import-data', ImportDataScreen),
  reportRoute('logs', LogsScreen),
];

const screenRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '$screen',
  component: ScreenPlaceholder,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    signinRoute,
    booksRoute,
    newCompanyRoute,
    yearsRoute,
    ownerRoute,
    myAccountRoute,
    appRoute.addChildren([
      dashboardRoute,
      sectionRoute,
      groupMasterRoute,
      subGroupMasterRoute,
      ledgerCreationRoute,
      unitMasterRoute,
      godownRoute,
      salesExecRoute,
      stockGroupRoute,
      stockSubGroupRoute,
      stockItemRoute,
      saleTypeRoute,
      receiptRoute,
      paymentRoute,
      journalRoute,
      debitNoteRoute,
      creditNoteRoute,
      purchaseInvoiceRoute,
      salesInvoiceRoute,
      purchaseReturnRoute,
      salesReturnRoute,
      stockJournalRoute,
      tyreClaimRoute,
      damageClaimRoute,
      ...reportRoutes,
      screenRoute,
    ]),
  ]),
  context: { queryClient },
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
