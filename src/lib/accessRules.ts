import type { RoleId } from '../types/domain';

/**
 * ROL-01, ROL-04, ROL-06: several roles per person, delegation and approval limits. The backend keeps the same lists
 * in config/access.php.
 */

/**
 * Roles one person never holds together: one of them makes or handles what the other approves, receives or pays.
 * '*' conflicts with every other role.
 */
const ROLE_CONFLICTS: Partial<Record<RoleId, RoleId[] | '*'>> = {
  systemAdmin: '*',
  ceo: '*',
  gm: '*',
  accountant: [
    'procurementOfficer',
    'procurementManager',
    'storekeeper',
    'hrManager',
    'salesManager',
    'salesEngineer',
    'projectManager'
  ],
  procurementOfficer: ['procurementManager', 'storekeeper', 'technicalManager'],
  procurementManager: ['storekeeper'],
  presalesEngineer: ['technicalManager'],
  technicalEngineer: ['technicalManager', 'projectManager'],
  technician: ['technicalManager', 'projectManager'],
  // ROL-02: an external auditor holds no other role.
  externalAuditor: '*'
};

/**
 * Whether lending `role` to someone who holds `held` would join roles that check each other (audit S-9). '*' is about
 * holding a role for good, so only the explicit pairs count here.
 */
export const delegationConflicts = (held: readonly RoleId[], role: RoleId): boolean =>
  Object.entries(ROLE_CONFLICTS).some(
    ([a, others]) =>
      others !== '*' &&
      others.some((b) => (a === role && held.includes(b)) || (b === role && held.includes(a as RoleId)))
  );

/** Whether a set of roles held by one person breaks the separation of duties. */
export const rolesConflict = (held: readonly RoleId[]): boolean =>
  held.some((role) => {
    const others = ROLE_CONFLICTS[role];
    if (!others) return false;
    return others === '*' ? held.length > 1 : others.some((other) => held.includes(other));
  });

export const DELEGATION_AREAS = ['quotations', 'boq', 'purchasing', 'payments', 'invoices', 'service'] as const;
export type DelegationArea = (typeof DELEGATION_AREAS)[number];

/** The longest a delegation lasts. */
export const DELEGATION_MAX_DAYS = 90;

/**
 * What may be delegated: the decisions of an area, the reads and the pages they need, nothing else. Payroll,
 * refunds, write-offs, settings, users and the books are never delegated.
 */
export const AREA_ACCESS: Record<DelegationArea, { decide: string[]; read: string[]; pages: string[] }> = {
  quotations: {
    decide: ['sales.approveQuotations', 'sales.rejectQuotation', 'sales.reviewPaymentSchedule'],
    read: ['sales.listQuotations', 'sales.listApprovals', 'clients.list'],
    pages: ['quotations']
  },
  boq: {
    decide: ['presales.approveBoq', 'presales.rejectBoq'],
    read: ['presales.listBoqs', 'presales.getBoq', 'presales.listSurveys', 'presales.listMaterials', 'clients.list'],
    pages: ['boq']
  },
  purchasing: {
    decide: [
      'procurement.decidePurchaseRequests',
      'procurement.decidePurchaseOrders',
      'procurement.decideOperations',
      'procurement.decideMaterialRequests'
    ],
    read: [
      'procurement.listPurchaseRequests',
      'procurement.listPurchaseOrders',
      'procurement.listMaterialRequests',
      'procurement.listSuppliers',
      'procurement.listRfqs',
      'projects.list'
    ],
    pages: ['purchase-requests', 'purchase-orders']
  },
  payments: {
    decide: [
      'finance.decidePayments',
      'finance.decidePetty',
      'finance.decideAdvances',
      'finance.decideClaims',
      'workspace.decideAdmin'
    ],
    read: [
      'finance.listPayments',
      'finance.listBills',
      'finance.listPetty',
      'finance.listAdvances',
      'finance.listClaims',
      'procurement.listSuppliers'
    ],
    pages: ['payments', 'petty-cash', 'advances']
  },
  invoices: {
    decide: ['finance.decideInvoices', 'workspace.decideAdmin'],
    read: ['finance.listInvoices', 'clients.list', 'projects.list'],
    pages: ['invoices']
  },
  service: {
    decide: ['service.decideTicketQuote', 'service.reviewVisitReport'],
    read: ['service.listTickets', 'service.listPreventive', 'service.listAmc', 'clients.list'],
    pages: ['tickets', 'preventive']
  }
};

/** Whether the delegated areas contain an endpoint. A read every member of staff makes stays open. */
export const areasCover = (areas: readonly DelegationArea[], endpoint: string, openRead: boolean): boolean =>
  openRead || areas.some((a) => AREA_ACCESS[a].decide.includes(endpoint) || AREA_ACCESS[a].read.includes(endpoint));

/** The pages someone acting for another sees: the overview, the approvals and those of the areas. */
export const areasShowPage = (areas: readonly DelegationArea[], page: string | undefined): boolean =>
  page === 'dashboard' ||
  page === 'approvals' ||
  areas.some((a) => Boolean(page) && AREA_ACCESS[a].pages.includes(page!));

/** Settings › Approvals › limits: what each kind of approval is measured by. */
export const LIMIT_KINDS = [
  'quotation',
  'quotationDiscount',
  'purchaseRequest',
  'purchaseOrder',
  'payment',
  'pettyCash',
  'cashAdvance',
  'expenseClaim',
  'invoice',
  'variation',
  'ticketQuote'
] as const;
export type LimitKind = (typeof LIMIT_KINDS)[number];
/** Above the limit only the GM (or the CEO) approves, or only the CEO. */
export type ApprovalLimitSet = Partial<Record<LimitKind, { limit: number; above: 'gm' | 'ceo' }>>;

/* ---------- the delegation this screen acts under ---------- */

let currentAreas: () => readonly DelegationArea[] | null = () => null;

/** Wired once at start-up (lib/api/setup.ts): the areas of the delegation in use, null when there is none. */
export const configureDelegatedAreas = (read: () => readonly DelegationArea[] | null) => {
  currentAreas = read;
};
export const delegatedAreas = () => currentAreas();
