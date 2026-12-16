import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  Outlet,
  type RouteComponent
} from '@tanstack/react-router';
import { PageCrash } from '../components/ui/PageCrash';
import { AppShell } from '../components/layout/AppShell';
import { RoutePending } from '../components/layout/RoutePending';
import { AppSplash } from '../components/layout/AppSplash';
import { restoreSession } from '../features/auth/session';
import { store } from '../store';
import { authenticatedTargetFor, loginTargetFor } from '../features/auth/guard';
import {
  parseInvoicesSearch,
  parseJournalSearch,
  parseApprovalsSearch,
  parseProjectDetailSearch,
  parseLeaveSearch,
  parsePaymentsSearch,
  parseStockItemSearch,
  parseLeadsSearch,
  parsePipelineSearch,
  parseProjectsSearch,
  parseLaborSearch,
  parsePurchaseOrdersSearch,
  parsePurchaseRequestsSearch,
  parseTasksSearch,
  parseQuotationsSearch,
  parseBoqSearch,
  parsePresalesReportsSearch,
  parseServiceReportsSearch,
  parsePreventiveSearch,
  parseServiceLookupSearch,
  parseShortageSearch,
  parseHrReportsSearch,
  parsePayrollSearch,
  parseSupplierDelaysSearch,
  parseSurveysSearch,
  parseTechnicalReportsSearch,
  parseTicketsSearch,
  type SearchInput
} from './drilldownSearch';

import { contractingPages } from '../features/contracting/pages';
import { sitePages } from '../features/site/pages';

const lazyPage = <T extends Record<string, unknown>, K extends keyof T>(load: () => Promise<T>, name: K) =>
  lazyRouteComponent(load, name);

const HomePage = lazyPage(() => import('../features/home/routes/HomePage'), 'HomePage');
const WorkflowPage = lazyPage(() => import('../features/workflow/routes/WorkflowPage'), 'WorkflowPage');
const PipelinePage = lazyPage(() => import('../features/sales/routes/PipelinePage'), 'PipelinePage');
const ClientsPage = lazyPage(() => import('../features/clients/routes/ClientsPage'), 'ClientsPage');
const ClientDetailPage = lazyPage(() => import('../features/clients/routes/ClientDetailPage'), 'ClientDetailPage');
const BoqBuilderPage = lazyPage(() => import('../features/presales/routes/BoqBuilderPage'), 'BoqBuilderPage');
const LeadsPage = lazyPage(() => import('../features/sales/routes/LeadsPage'), 'LeadsPage');
const QuotationsPage = lazyPage(() => import('../features/sales/routes/QuotationsPage'), 'QuotationsPage');
const ContractsPage = lazyPage(() => import('../features/sales/routes/ContractsPage'), 'ContractsPage');
const PartnersPage = lazyPage(() => import('../features/sales/routes/PartnersPage'), 'PartnersPage');
const FollowUpsPage = lazyPage(() => import('../features/sales/routes/FollowUpsPage'), 'FollowUpsPage');
const SalesEngineersPage = lazyPage(() => import('../features/sales/routes/SalesTeamPages'), 'SalesEngineersPage');
const SalesTargetsPage = lazyPage(() => import('../features/sales/routes/SalesTeamPages'), 'SalesTargetsPage');
const SalesReportsPage = lazyPage(() => import('../features/sales/routes/SalesReportsPage'), 'SalesReportsPage');
const CampaignsPage = lazyPage(() => import('../features/marketing/routes/CampaignsPage'), 'CampaignsPage');
const ContentCalendarPage = lazyPage(
  () => import('../features/marketing/routes/MarketingPages'),
  'ContentCalendarPage'
);
const DesignRequestsPage = lazyPage(() => import('../features/marketing/routes/MarketingPages'), 'DesignRequestsPage');
const LeadGenerationPage = lazyPage(() => import('../features/marketing/routes/MarketingPages'), 'LeadGenerationPage');
const MarketingAnalyticsPage = lazyPage(
  () => import('../features/marketing/routes/MarketingPages'),
  'MarketingAnalyticsPage'
);
const WebsiteSeoPage = lazyPage(() => import('../features/marketing/routes/MarketingPages'), 'WebsiteSeoPage');
const IntegrationsPage = lazyPage(() => import('../features/marketing/routes/IntegrationsPage'), 'IntegrationsPage');
const SiteSurveysPage = lazyPage(() => import('../features/presales/routes/SiteSurveysPage'), 'SiteSurveysPage');
const BoqListPage = lazyPage(() => import('../features/presales/routes/PresalesPages'), 'BoqListPage');
const CostEstimationPage = lazyPage(() => import('../features/presales/routes/PresalesPages'), 'CostEstimationPage');
const MaterialsPage = lazyPage(() => import('../features/presales/routes/PresalesPages'), 'MaterialsPage');
const ItemLinksPage = lazyPage(() => import('../features/presales/routes/ItemLinksPage'), 'ItemLinksPage');
const SubmittalsPage = lazyPage(() => import('../features/presales/routes/PresalesPages'), 'SubmittalsPage');
const ApprovalsPage = lazyPage(() => import('../features/workspace/routes/ApprovalsPage'), 'ApprovalsPage');
const CalendarPage = lazyPage(() => import('../features/workspace/routes/CalendarPage'), 'CalendarPage');
const ProjectsPage = lazyPage(() => import('../features/projects/routes/ProjectsPage'), 'ProjectsPage');
const ProjectDetailPage = lazyPage(() => import('../features/projects/routes/ProjectDetailPage'), 'ProjectDetailPage');
const ProjectRegisterPage = lazyPage(
  () => import('../features/projects/routes/ProjectRegisterPage'),
  'ProjectRegisterPage'
);
const BudgetPage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'BudgetPage');
const CoordinationPage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'CoordinationPage');
const HandoverPage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'HandoverPage');
const ProgressPage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'ProgressPage');
const ProjectsDashboard = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'ProjectsDashboard');
const ResourcesPage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'ResourcesPage');
const SchedulePage = lazyPage(() => import('../features/projects/routes/ProjectOpsPages'), 'SchedulePage');
const MaterialRequestsPage = lazyPage(
  () => import('../features/technical/routes/TechnicalPages'),
  'MaterialRequestsPage'
);
const SheetsPage = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'SheetsPage');
const SiteReportsPage = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'SiteReportsPage');
const TasksPage = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'TasksPage');
const LaborHoursPage = lazyPage(() => import('../features/projects/routes/LaborHoursPage'), 'LaborHoursPage');
const FixedAssetsPage = lazyPage(() => import('../features/accounting/routes/FixedAssetsPage'), 'FixedAssetsPage');
const TeamPage = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'TeamPage');
const TechnicalDashboard = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'TechnicalDashboard');
const TestingPage = lazyPage(() => import('../features/technical/routes/TechnicalPages'), 'TestingPage');
const FieldPage = lazyPage(() => import('../features/technical/routes/FieldPage'), 'FieldPage');
const DeliveriesPage = lazyPage(() => import('../features/procurement/routes/ProcurementPages'), 'DeliveriesPage');
const MaterialApprovalPage = lazyPage(
  () => import('../features/procurement/routes/ProcurementPages'),
  'MaterialApprovalPage'
);
const ProcurementDashboard = lazyPage(
  () => import('../features/procurement/routes/ProcurementPages'),
  'ProcurementDashboard'
);
const PurchaseOrdersPage = lazyPage(
  () => import('../features/procurement/routes/ProcurementPages'),
  'PurchaseOrdersPage'
);
const PurchaseRequestsPage = lazyPage(
  () => import('../features/procurement/routes/ProcurementPages'),
  'PurchaseRequestsPage'
);
const RfqsPage = lazyPage(() => import('../features/procurement/routes/ProcurementPages'), 'RfqsPage');
const SuppliersPage = lazyPage(() => import('../features/procurement/routes/ProcurementPages'), 'SuppliersPage');
const BudgetControlPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'BudgetControlPage');
const InvoicesPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'InvoicesPage');
const PayablesPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'PayablesPage');
const PaymentsPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'PaymentsPage');
const PayrollPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'PayrollPage');
const PettyCashPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'PettyCashPage');
const AdvancesPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'AdvancesPage');
const MyExpensesPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'MyExpensesPage');
const ProjectCostingPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'ProjectCostingPage');
const ReceivablesPage = lazyPage(() => import('../features/finance/routes/FinancePages'), 'ReceivablesPage');
const FinancialDashboard = lazyPage(() => import('../features/finance/routes/FinanceReports'), 'FinancialDashboard');
const FinancialReportsPage = lazyPage(
  () => import('../features/finance/routes/FinanceReports'),
  'FinancialReportsPage'
);
const AmcPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'AmcPage');
const AssignmentPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'AssignmentPage');
const ComplaintsPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'ComplaintsPage');
const CorrectivePage = lazyPage(() => import('../features/service/routes/ServicePages'), 'CorrectivePage');
const PerformancePage = lazyPage(() => import('../features/service/routes/ServicePages'), 'PerformancePage');
const PreventivePage = lazyPage(() => import('../features/service/routes/ServicePages'), 'PreventivePage');
const RequestsPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'RequestsPage');
const ServiceFieldPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'ServiceFieldPage');
const TicketsPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'TicketsPage');
const WarrantyPage = lazyPage(() => import('../features/service/routes/ServicePages'), 'WarrantyPage');
const PresalesReportsPage = lazyPage(
  () => import('../features/presales/routes/PresalesReportsPage'),
  'PresalesReportsPage'
);
const TechnicalReportsPage = lazyPage(
  () => import('../features/technical/routes/TechnicalReportsPage'),
  'TechnicalReportsPage'
);
const ServiceReportsPage = lazyPage(
  () => import('../features/service/routes/ServiceReportsPage'),
  'ServiceReportsPage'
);
const SupplierDelaysPage = lazyPage(
  () => import('../features/procurement/routes/SupplierDelaysPage'),
  'SupplierDelaysPage'
);
const HrReportsPage = lazyPage(() => import('../features/hr/routes/HrReportsPage'), 'HrReportsPage');
const ShortageReportPage = lazyPage(
  () => import('../features/procurement/routes/ShortageReportPage'),
  'ShortageReportPage'
);
const CallReviewPage = lazyPage(() => import('../features/ai/routes/CallReviewPage'), 'CallReviewPage');
const AssistantPage = lazyPage(() => import('../features/ai/routes/AssistantPage'), 'AssistantPage');
const AssetsPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'AssetsPage');
const AttendancePage = lazyPage(() => import('../features/hr/routes/HrPages'), 'AttendancePage');
const ContractsHrPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'ContractsHrPage');
const DocumentsHrPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'DocumentsHrPage');
const EmployeeProfilePage = lazyPage(() => import('../features/hr/routes/HrPages'), 'EmployeeProfilePage');
const EmployeesPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'EmployeesPage');
const EvaluationsPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'EvaluationsPage');
const TimePage = lazyPage(() => import('../features/hr/routes/TimePage'), 'TimePage');
const TimeRulesPage = lazyPage(() => import('../features/hr/routes/TimeRulesPage'), 'TimeRulesPage');
const FleetPage = lazyPage(() => import('../features/hr/routes/FleetPage'), 'FleetPage');
const LeavePage = lazyPage(() => import('../features/hr/routes/HrPages'), 'LeavePage');
const RecruitmentPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'RecruitmentPage');
const HrPayPage = lazyPage(() => import('../features/hr/routes/PayPage'), 'PayPage');
const MyPayPage = lazyPage(() => import('../features/hr/routes/MyPayPage'), 'MyPayPage');
const SalariesPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'SalariesPage');
const TrainingPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'TrainingPage');
const OrganisationPage = lazyPage(() => import('../features/hr/routes/HrPages'), 'OrganisationPage');
const ChartOfAccountsPage = lazyPage(
  () => import('../features/accounting/routes/ChartOfAccountsPage'),
  'ChartOfAccountsPage'
);
const JournalPage = lazyPage(() => import('../features/accounting/routes/JournalPage'), 'JournalPage');
const LedgerPage = lazyPage(() => import('../features/accounting/routes/ReportPages'), 'LedgerPage');
const TrialBalancePage = lazyPage(() => import('../features/accounting/routes/ReportPages'), 'TrialBalancePage');
const StatementsPage = lazyPage(() => import('../features/accounting/routes/ReportPages'), 'StatementsPage');
const VatPage = lazyPage(() => import('../features/accounting/routes/ReportPages'), 'VatPage');
const CorporateTaxPage = lazyPage(() => import('../features/accounting/routes/ReportPages'), 'CorporateTaxPage');
const BankReconciliationPage = lazyPage(
  () => import('../features/accounting/routes/BankReconciliationPage'),
  'BankReconciliationPage'
);
const MyDayPage = lazyPage(() => import('../features/workspace/routes/MyDayPage'), 'MyDayPage');
const ScanPage = lazyPage(() => import('../features/workspace/routes/ScanPage'), 'ScanPage');
const ReportSchedulesPage = lazyPage(
  () => import('../features/insights/routes/ReportSchedulesPage'),
  'ReportSchedulesPage'
);
const AuditLogPage = lazyPage(() => import('../features/insights/routes/InsightsPages'), 'AuditLogPage');
const CompanyPerformancePage = lazyPage(
  () => import('../features/insights/routes/InsightsPages'),
  'CompanyPerformancePage'
);
const ReportBuilderPage = lazyPage(() => import('../features/insights/routes/InsightsPages'), 'ReportBuilderPage');
const SettingsPage = lazyPage(() => import('../features/settings/SettingsPage'), 'SettingsPage');
const AllocationsPage = lazyPage(() => import('../features/store/routes/StorePages'), 'AllocationsPage');
const InventoryPage = lazyPage(() => import('../features/store/routes/StorePages'), 'InventoryPage');
const InventoryReportsPage = lazyPage(() => import('../features/store/routes/StorePages'), 'InventoryReportsPage');
const StockAlertsPage = lazyPage(() => import('../features/store/routes/StorePages'), 'StockAlertsPage');
const StockInPage = lazyPage(() => import('../features/store/routes/StorePages'), 'StockInPage');
const StockOutPage = lazyPage(() => import('../features/store/routes/StorePages'), 'StockOutPage');
const ForbiddenPage = lazyPage(() => import('../features/system/routes/ForbiddenPage'), 'ForbiddenPage');
const SignPage = lazyPage(() => import('../features/portal/routes/SignPage'), 'SignPage');
const PayPage = lazyPage(() => import('../features/portal/routes/PayPage'), 'PayPage');
const InvoicePage = lazyPage(() => import('../features/portal/routes/InvoicePage'), 'InvoicePage');
const HandoverSignPage = lazyPage(() => import('../features/portal/routes/HandoverSignPage'), 'HandoverSignPage');
const VerifyInvoicePage = lazyPage(() => import('../features/portal/routes/VerifyInvoicePage'), 'VerifyInvoicePage');
const NotFoundPage = lazyPage(() => import('../features/system/routes/NotFoundPage'), 'NotFoundPage');
const LoginPage = lazyPage(() => import('../features/auth/routes/AuthPages'), 'LoginPage');
const ForgotPasswordPage = lazyPage(() => import('../features/auth/routes/AuthPages'), 'ForgotPasswordPage');
const ResetPasswordPage = lazyPage(() => import('../features/auth/routes/AuthPages'), 'ResetPasswordPage');

const rootRoute = createRootRoute({
  component: () => <Outlet />,
  notFoundComponent: NotFoundPage
});

async function requireSession(location: { href: string }) {
  await restoreSession();
  const target = loginTargetFor(store.getState().auth.status, location.href);
  if (target) throw redirect(target);
}

const shellRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'shell',
  beforeLoad: ({ location }) => requireSession(location),
  component: AppShell,
  // The whole frame is loading (a refresh): show the branded splash, not page placeholders without a layout.
  pendingComponent: AppSplash,
  pendingMs: 0
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined
  }),
  beforeLoad: async ({ search }) => {
    await restoreSession();
    const target = authenticatedTargetFor(store.getState().auth.status, search.redirect);
    if (target) throw redirect({ to: target });
  },
  component: LoginPage,
  pendingComponent: AppSplash,
  pendingMs: 0
});
const forgotRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: ForgotPasswordPage,
  pendingComponent: AppSplash,
  pendingMs: 0
});
const resetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password/$token',
  component: ResetPasswordPage,
  pendingComponent: AppSplash,
  pendingMs: 0
});

/*
 * Customer pages hang off the root, not the shell: no AppShell, no sidebar, no RouteGuard and no staff session.
 * They use their own API client, and nothing on them links into the internal app.
 */
const publicPage = (path: string, component: Parameters<typeof createRoute>[0]['component']) =>
  createRoute({ getParentRoute: () => rootRoute, path, component, pendingComponent: AppSplash, pendingMs: 0 });

export const publicRoutes = [
  publicPage('/sign/$token', SignPage),
  publicPage('/pay/$token', PayPage),
  publicPage('/handover/$token', HandoverSignPage),
  publicPage('/invoice/$token', InvoicePage),
  // The check behind a tax invoice's QR code (?t= carries its token).
  publicPage('/verify/invoice/$code', VerifyInvoicePage)
];

const homeRoute = createRoute({ getParentRoute: () => shellRoute, path: '/', component: HomePage });
const workflowRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/workflow',
  validateSearch: (search: Record<string, unknown>): { case?: string } => ({
    case: typeof search.case === 'string' ? search.case : undefined
  }),
  component: WorkflowPage
});
const pipelineRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/sales/pipeline',
  validateSearch: parsePipelineSearch,
  component: PipelinePage
});
const clientsRoute = createRoute({ getParentRoute: () => shellRoute, path: '/clients', component: ClientsPage });
const clientRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/clients/$clientId',
  component: ClientDetailPage
});
const boqListRoute = createRoute({ getParentRoute: () => shellRoute, path: '/presales/boq', component: BoqListPage });
const boqRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/presales/boq/$code',
  validateSearch: parseBoqSearch,
  component: BoqBuilderPage
});
const page = (path: string, component: RouteComponent) =>
  createRoute({ getParentRoute: () => shellRoute, path, component });
/** A list or report page that reads drill-down filters from the URL (see lib/drilldownSearch.ts). */
const searchPage = <S extends object>(path: string, component: RouteComponent, validateSearch: (s: SearchInput) => S) =>
  createRoute({ getParentRoute: () => shellRoute, path, component, validateSearch });
const phase1Routes = [
  searchPage('/approvals', ApprovalsPage, parseApprovalsSearch),
  page('/calendar', CalendarPage),
  page('/my-day', MyDayPage),
  page('/my-pay', MyPayPage),
  page('/my-expenses', MyExpensesPage),
  page('/scan', ScanPage),
  page('/scheduled-reports', ReportSchedulesPage),
  searchPage('/sales/leads', LeadsPage, parseLeadsSearch),
  searchPage('/sales/quotations', QuotationsPage, parseQuotationsSearch),
  page('/sales/contracts', ContractsPage),
  page('/sales/partners', PartnersPage),
  page('/sales/follow-ups', FollowUpsPage),
  page('/sales/targets', SalesTargetsPage),
  page('/sales/engineers', SalesEngineersPage),
  page('/sales/reports', SalesReportsPage),
  page('/marketing/campaigns', CampaignsPage),
  page('/marketing/content', ContentCalendarPage),
  page('/marketing/lead-generation', LeadGenerationPage),
  page('/marketing/design-requests', DesignRequestsPage),
  page('/marketing/website-seo', WebsiteSeoPage),
  page('/marketing/analytics', MarketingAnalyticsPage),
  page('/marketing/integrations', IntegrationsPage),
  searchPage('/presales/surveys', SiteSurveysPage, parseSurveysSearch),
  page('/presales/submittals', SubmittalsPage),
  page('/presales/cost-estimation', CostEstimationPage),
  page('/presales/materials', MaterialsPage),
  page('/presales/item-links', ItemLinksPage),
  searchPage('/presales/reports', PresalesReportsPage, parsePresalesReportsSearch)
];

const projectRegisterRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/projects/new',
  validateSearch: (search: Record<string, unknown>): { handoff?: string } => ({
    handoff: typeof search.handoff === 'string' ? search.handoff : undefined
  }),
  component: ProjectRegisterPage
});
const materialRequestsRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/technical/material-requests',
  validateSearch: (search: Record<string, unknown>): { project?: string } => ({
    project: typeof search.project === 'string' ? search.project : undefined
  }),
  component: MaterialRequestsPage
});
const phase2Routes = [
  projectRegisterRoute,
  materialRequestsRoute,
  searchPage('/projects', ProjectsPage, parseProjectsSearch),
  page('/projects/dashboard', ProjectsDashboard),
  page('/projects/schedule', SchedulePage),
  page('/projects/resources', ResourcesPage),
  page('/projects/budget', BudgetPage),
  page('/projects/progress', ProgressPage),
  page('/projects/coordination', CoordinationPage),
  page('/projects/handover', HandoverPage),
  searchPage('/projects/labour', LaborHoursPage, parseLaborSearch),
  searchPage('/projects/$projectId', ProjectDetailPage, parseProjectDetailSearch),
  page('/technical/dashboard', TechnicalDashboard),
  page('/technical/team', TeamPage),
  page('/technical/sheets', SheetsPage),
  searchPage('/technical/tasks', TasksPage, parseTasksSearch),
  page('/technical/site-reports', SiteReportsPage),
  page('/technical/testing', TestingPage),
  page('/technical/field', FieldPage),
  searchPage('/technical/reports', TechnicalReportsPage, parseTechnicalReportsSearch),
  page('/procurement/dashboard', ProcurementDashboard),
  searchPage('/procurement/requests', PurchaseRequestsPage, parsePurchaseRequestsSearch),
  searchPage('/procurement/shortages', ShortageReportPage, parseShortageSearch),
  searchPage('/procurement/supplier-delays', SupplierDelaysPage, parseSupplierDelaysSearch),
  page('/procurement/suppliers', SuppliersPage),
  page('/procurement/rfqs', RfqsPage),
  searchPage('/procurement/orders', PurchaseOrdersPage, parsePurchaseOrdersSearch),
  page('/procurement/deliveries', DeliveriesPage),
  page('/procurement/material-approval', MaterialApprovalPage),
  searchPage('/store/inventory', InventoryPage, parseStockItemSearch),
  page('/store/stock-in', StockInPage),
  page('/store/stock-out', StockOutPage),
  page('/store/allocations', AllocationsPage),
  searchPage('/store/alerts', StockAlertsPage, parseStockItemSearch),
  page('/store/reports', InventoryReportsPage),
  // The Contracting and Site Operations modules register their own screens.
  ...contractingPages.map(([path, component]) => page(path, component)),
  ...sitePages.map(([path, component]) => page(path, component))
];

/** The read-only CEO / GM AI assistant; `q` pre-fills a question ("Ask why"), `project` is "this project". */
const assistantRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/insights/assistant',
  validateSearch: (search: Record<string, unknown>): { q?: string; project?: string } => ({
    q: typeof search.q === 'string' ? search.q : undefined,
    project: typeof search.project === 'string' ? search.project : undefined
  }),
  component: AssistantPage
});

const phase3Routes = [
  assistantRoute,
  page('/finance/dashboard', FinancialDashboard),
  searchPage('/finance/invoices', InvoicesPage, parseInvoicesSearch),
  searchPage('/finance/receivables', ReceivablesPage, parseInvoicesSearch),
  page('/finance/payables', PayablesPage),
  searchPage('/finance/payments', PaymentsPage, parsePaymentsSearch),
  page('/finance/petty-cash', PettyCashPage),
  page('/finance/advances', AdvancesPage),
  searchPage('/finance/payroll', PayrollPage, parsePayrollSearch),
  page('/finance/chart-of-accounts', ChartOfAccountsPage),
  searchPage('/finance/journal', JournalPage, parseJournalSearch),
  page('/finance/ledger', LedgerPage),
  page('/finance/trial-balance', TrialBalancePage),
  page('/finance/balance-sheet', StatementsPage),
  page('/finance/bank-reconciliation', BankReconciliationPage),
  page('/finance/vat', VatPage),
  page('/finance/corporate-tax', CorporateTaxPage),
  page('/finance/fixed-assets', FixedAssetsPage),
  page('/finance/costing', ProjectCostingPage),
  page('/finance/budget', BudgetControlPage),
  page('/finance/reports', FinancialReportsPage),
  searchPage('/service/tickets', TicketsPage, parseTicketsSearch),
  page('/service/ai-call-review', CallReviewPage),
  page('/service/complaints', ComplaintsPage),
  page('/service/requests', RequestsPage),
  page('/service/corrective', CorrectivePage),
  page('/service/assignment', AssignmentPage),
  page('/service/performance', PerformancePage),
  searchPage('/service/reports', ServiceReportsPage, parseServiceReportsSearch),
  searchPage('/service/amc', AmcPage, parseServiceLookupSearch),
  searchPage('/service/preventive', PreventivePage, parsePreventiveSearch),
  searchPage('/service/warranty', WarrantyPage, parseServiceLookupSearch),
  page('/service/field', ServiceFieldPage),
  page('/hr/employees', EmployeesPage),
  page('/hr/employees/$employeeId', EmployeeProfilePage),
  page('/hr/recruitment', RecruitmentPage),
  page('/hr/attendance', AttendancePage),
  page('/hr/time', TimePage),
  page('/hr/time-rules', TimeRulesPage),
  page('/hr/fleet', FleetPage),
  searchPage('/hr/leave', LeavePage, parseLeaveSearch),
  page('/hr/contracts', ContractsHrPage),
  page('/hr/salaries', SalariesPage),
  page('/hr/pay', HrPayPage),
  page('/hr/evaluations', EvaluationsPage),
  page('/hr/documents', DocumentsHrPage),
  page('/hr/training', TrainingPage),
  page('/hr/organisation', OrganisationPage),
  page('/hr/assets', AssetsPage),
  searchPage('/hr/reports', HrReportsPage, parseHrReportsSearch),
  page('/insights/company', CompanyPerformancePage),
  page('/insights/builder', ReportBuilderPage),
  page('/insights/audit', AuditLogPage),
  page('/insights/settings', SettingsPage),
  // Each settings section has its own address, e.g. /insights/settings/targets.
  page('/insights/settings/$section', SettingsPage)
];
const forbiddenRoute = createRoute({
  getParentRoute: () => shellRoute,
  path: '/forbidden',
  component: ForbiddenPage
});

/** Exported for the route sweep test, which mounts every page on its own router. */
export const routeTree = rootRoute.addChildren([
  loginRoute,
  forgotRoute,
  resetRoute,
  ...publicRoutes,
  shellRoute.addChildren([
    homeRoute,
    workflowRoute,
    pipelineRoute,
    clientsRoute,
    clientRoute,
    boqListRoute,
    boqRoute,
    ...phase1Routes,
    ...phase2Routes,
    ...phase3Routes,
    forbiddenRoute
  ])
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  // Page changes inside the frame: placeholders only if loading takes a moment, so fast pages never flicker.
  defaultPendingComponent: RoutePending,
  defaultErrorComponent: PageCrash,
  defaultPendingMs: 200,
  defaultPendingMinMs: 300,
  scrollRestoration: true
});
