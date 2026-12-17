import type { RoleId } from '../../types/domain';
import { historySpecs } from './history';
import { historyEntities, type HistoryEntity } from './history/spec';

/*
 * Legacy data migration (proposal p.35: "Legacy files / Import templates — Preview / Dedupe / Reject report").
 * The System Administrator uploads a template (CSV or .xlsx), previews it, downloads the reject report and applies.
 * Opening balances take a second step: the Accountant approves before the opening journal entry is posted.
 */

export type ImportEntity =
  | 'customers'
  | 'suppliers'
  | 'inventory'
  | 'employees'
  | 'projects'
  | 'installments'
  | 'accounts'
  | 'openingBalances'
  | 'trialBalance'
  | 'invoices'
  | 'bills'
  | 'openStock'
  | 'fixedAssets'
  | 'partners'
  | 'campaigns'
  | 'amcContracts'
  | 'serviceTickets'
  | 'vehicles'
  | 'leaveBalances'
  | 'payrollHistory'
  | 'catalogPrices'
  | 'budgets'
  | 'departments'
  | 'jobTitles'
  | HistoryEntity;
export const importEntities: ImportEntity[] = [
  'customers',
  'suppliers',
  'inventory',
  'employees',
  'projects',
  'installments',
  'accounts',
  'openingBalances',
  'trialBalance',
  'invoices',
  'bills',
  'openStock',
  'fixedAssets',
  'partners',
  'campaigns',
  'amcContracts',
  'serviceTickets',
  'vehicles',
  'leaveBalances',
  'payrollHistory',
  'catalogPrices',
  'budgets',
  'departments',
  'jobTitles',
  ...historyEntities
];

/** Created or updated by code, email or phone; whoever is not the System Administrator only adds them. */
export const masterImportEntities: ImportEntity[] = ['customers', 'suppliers', 'inventory', 'employees'];

/** Template field → the column of the uploaded file it is read from. */
export type ImportMapping = Partial<Record<string, string>>;

export interface ExistingImportRecord {
  code?: string;
  email?: string;
  phone?: string;
}

export interface ImportRowResult {
  row: number;
  values: Record<string, string>;
  /** `matched`: a trial balance line that agrees with the ledger; nothing to apply. */
  action: 'create' | 'update' | 'rejected' | 'matched';
  duplicateBy?: 'code' | 'email' | 'phone';
  errors: string[];
}

export interface ImportDryRun {
  /** Set by the API: apply re-reads the preview it checked, so a changed preview cannot be applied. */
  id?: string;
  entity: ImportEntity;
  rows: ImportRowResult[];
  toCreate: number;
  toUpdate: number;
  rejected: number;
  /** Problems with the whole file, such as opening balances that do not balance. Nothing applies while any remain. */
  fileErrors?: string[];
  /** Opening balances only: the totals of the accepted rows. */
  totals?: { debit: number; credit: number };
}

export const canImportLegacyData = (role: RoleId) => role === 'systemAdmin';
/**
 * The CEO and the GM import into any table, as its department head does (they only add records too); not past
 * payslips, which they do not read either (salaries stay with HR and Accounts).
 */
const EXEC_IMPORTERS: RoleId[] = ['ceo', 'gm'];
const execImports = (role: RoleId, entity: ImportEntity) =>
  EXEC_IMPORTERS.includes(role) && entity !== 'payrollHistory';
/**
 * Besides the System Administrator, the CEO and the GM: the head of the department that keeps a table imports into it
 * from its page. They only add records; a row that is already on file is refused instead of overwriting it.
 */
export const tableImportRoles: Record<ImportEntity, RoleId[]> = {
  customers: ['salesManager'],
  suppliers: ['procurementManager', 'procurementOfficer'],
  inventory: ['procurementManager', 'procurementOfficer'],
  employees: ['hrManager'],
  // The books' own registers go to the Accountant: they post nothing (their amounts are in the opening balances), and
  // opening balances still wait for another Accountant's approval (approveOpeningBalances refuses one's own).
  projects: ['projectManager'],
  installments: ['accountant'],
  accounts: ['accountant'],
  trialBalance: ['accountant'],
  openingBalances: ['accountant'],
  invoices: ['accountant'],
  bills: ['accountant'],
  fixedAssets: ['accountant'],
  openStock: ['procurementManager'],
  // The head of the department that keeps the records.
  partners: ['salesManager'],
  campaigns: ['marketingManager'],
  amcContracts: ['maintenanceManager'],
  serviceTickets: ['maintenanceManager'],
  vehicles: ['hrManager'],
  leaveBalances: ['hrManager'],
  payrollHistory: ['hrManager'],
  // PRE-02: Pre-Sales keeps the reference prices; its price list updates them (priceListRows.ts).
  catalogPrices: ['presalesEngineer'],
  // ACC-01: the Accountant prepares the P&L budget; the GM or CEO approve it on the budget screen.
  budgets: ['accountant'],
  // ROL-02: HR keeps the organisation structure (hr/orgEngine.ts).
  departments: ['hrManager'],
  jobTitles: ['hrManager'],
  ...(Object.fromEntries(Object.entries(historySpecs).map(([entity, spec]) => [entity, spec.roles])) as Record<
    HistoryEntity,
    RoleId[]
  >)
};
export const canImportEntity = (role: RoleId, entity: ImportEntity) =>
  canImportLegacyData(role) || execImports(role, entity) || (tableImportRoles[entity]?.includes(role) ?? false);
/** The Accountant approves an opening-balance import before it is posted to the books. */
export const canApproveOpeningBalances = (role: RoleId) => role === 'accountant';

/** The columns of each template, in order. Dates are yyyy-mm-dd; amounts are AED without separators. */
export const importTemplates: Record<ImportEntity, string[]> = {
  customers: ['code', 'name', 'email', 'phone'],
  suppliers: ['code', 'name', 'email', 'phone'],
  inventory: ['code', 'name', 'model'],
  employees: ['code', 'name', 'email', 'phone'],
  projects: [
    'code',
    'name',
    'client',
    'type',
    'city',
    'startDate',
    'targetDate',
    'contractValue',
    'status',
    'budgetBaseline'
  ],
  openingBalances: ['accountCode', 'debit', 'credit', 'asOfDate'],
  invoices: ['number', 'client', 'project', 'issueDate', 'dueDate', 'amount', 'vatTreatment', 'amountPaid'],
  installments: ['project', 'label', 'percent'],
  accounts: ['code', 'name', 'nameAr', 'type', 'parent', 'heading', 'mapTo'],
  trialBalance: ['accountCode', 'debit', 'credit', 'asOfDate'],
  bills: ['number', 'supplier', 'project', 'issueDate', 'dueDate', 'amount', 'vatTreatment', 'amountPaid'],
  openStock: ['sku', 'warehouse', 'quantity', 'unitCost'],
  fixedAssets: ['code', 'name', 'category', 'cost', 'residualValue', 'usefulLifeMonths', 'startDate', 'accumulated'],
  partners: ['code', 'name', 'nameAr', 'partnerType', 'contact', 'phone', 'city', 'specialty', 'status'],
  campaigns: [
    'code',
    'name',
    'nameAr',
    'channel',
    'status',
    'budget',
    'spent',
    'impressions',
    'clicks',
    'startDate',
    'endDate'
  ],
  amcContracts: [
    'code',
    'client',
    'project',
    'siteAddress',
    'coverage',
    'startDate',
    'endDate',
    'value',
    'visitsPerYear',
    'responseHours',
    'partsIncluded'
  ],
  serviceTickets: [
    'code',
    'client',
    'project',
    'ticketKind',
    'system',
    'subject',
    'priority',
    'openedAt',
    'resolvedAt',
    'technician',
    'csat'
  ],
  vehicles: ['code', 'name', 'serial', 'plate', 'licenceExpiry', 'insuranceExpiry', 'mileage', 'purchaseDate'],
  leaveBalances: ['employee', 'leaveType', 'days'],
  payrollHistory: [
    'employeeCode',
    'month',
    'basic',
    'allowances',
    'overtime',
    'deductions',
    'net',
    'paidDate',
    'paymentMethod',
    'reference'
  ],
  catalogPrices: [
    'code',
    'brand',
    'name',
    'nameAr',
    'system',
    'unitCost',
    'referencePrice',
    'sellingPrice',
    'pricingMode',
    'marginPercent',
    'installCost',
    'programmingCost',
    'effectiveDate',
    'note'
  ],
  // ACC-01 (accounting/budgets.ts): twelve months, or one annual amount split evenly.
  budgets: [
    'fiscalYear',
    'accountCode',
    'costCentre',
    'annual',
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
    'note'
  ],
  // ROL-02 (hr/orgEngine.ts): a top department names the base department whose permissions it follows.
  departments: ['code', 'name', 'nameAr', 'parent', 'accessDept', 'head'],
  jobTitles: ['code', 'name', 'nameAr', 'department', 'grade'],
  ...(Object.fromEntries(Object.entries(historySpecs).map(([entity, spec]) => [entity, spec.template])) as Record<
    HistoryEntity,
    string[]
  >)
};

/** Fields a row cannot do without. */
export const requiredImportFields: Record<ImportEntity, string[]> = {
  customers: ['code', 'name'],
  suppliers: ['code', 'name'],
  inventory: ['code', 'name', 'model'],
  employees: ['code', 'name'],
  projects: ['code', 'name', 'client', 'type', 'city', 'startDate', 'targetDate', 'contractValue', 'status'],
  openingBalances: ['accountCode', 'asOfDate'],
  invoices: ['number', 'client', 'project', 'issueDate', 'dueDate', 'amount', 'vatTreatment'],
  installments: ['project', 'label', 'percent'],
  accounts: ['code'],
  trialBalance: ['accountCode', 'asOfDate'],
  bills: ['number', 'supplier', 'issueDate', 'dueDate', 'amount', 'vatTreatment'],
  openStock: ['sku', 'warehouse', 'quantity'],
  fixedAssets: ['code', 'name', 'category', 'cost', 'usefulLifeMonths', 'startDate'],
  partners: ['code', 'name', 'partnerType', 'contact', 'phone', 'city'],
  campaigns: ['code', 'name', 'channel', 'budget', 'startDate', 'endDate'],
  amcContracts: ['code', 'client', 'startDate', 'endDate', 'value', 'visitsPerYear', 'responseHours'],
  serviceTickets: ['code', 'client', 'system', 'subject', 'openedAt', 'resolvedAt'],
  vehicles: ['code', 'name', 'serial'],
  leaveBalances: ['employee', 'leaveType', 'days'],
  payrollHistory: ['employeeCode', 'month', 'basic', 'net', 'paidDate', 'paymentMethod'],
  catalogPrices: ['code'],
  budgets: ['fiscalYear', 'accountCode'],
  departments: ['code', 'name'],
  jobTitles: ['code', 'name'],
  ...(Object.fromEntries(Object.entries(historySpecs).map(([entity, spec]) => [entity, spec.required])) as Record<
    HistoryEntity,
    string[]
  >)
};

/** One example row per template, shown in the editor and written into the downloaded template. */
export const importExamples: Record<ImportEntity, string[][]> = {
  customers: [['CUS-901', 'Legacy Customer', 'legacy.customer@example.com', '+971501112233']],
  suppliers: [['SUP-901', 'Legacy Supplier', 'legacy.supplier@example.com', '+971501112244']],
  inventory: [['SKU-9001', 'Legacy exhaust fan 150 mm', 'EF-150']],
  employees: [['EMP-901', 'Legacy Employee', 'legacy.employee@example.com', '+971501112255']],
  projects: [
    [
      'PRJ-L-001',
      'Villa renovation and extension (legacy)',
      'CUS-002',
      'fitout',
      'dubai',
      '2026-01-10',
      '2026-12-20',
      '480000',
      'execution',
      '360000'
    ]
  ],
  openingBalances: [
    ['1110', '250000', '0', '2026-11-01'],
    ['3100', '0', '250000', '2026-11-01']
  ],
  invoices: [['INV-L-0001', 'CUS-002', 'PRJ-L-001', '2026-09-01', '2026-10-01', '105000', 'standard', '50000']],
  installments: [
    ['PRJ-L-001', 'Advance', '50'],
    ['PRJ-L-001', 'Handover', '50']
  ],
  accounts: [
    ['9000', 'Owner equity (legacy)', 'حقوق الملكية', 'equity', '', 'yes', ''],
    ['9010', 'Owner drawings', 'مسحوبات المالك', 'equity', '9000', '', ''],
    ['BNK-1', 'Main bank', '', '', '', '', '1110']
  ],
  trialBalance: [
    ['1110', '250000', '0', '2026-11-01'],
    ['3100', '0', '250000', '2026-11-01']
  ],
  bills: [['SI-0001', 'Legacy Supplier', '', '2026-09-01', '2026-10-01', '10500', 'standard', '0']],
  openStock: [['SKU-9001', 'wh-dubai', '12', '80.50']],
  fixedAssets: [['FA-L-01', 'Van', 'vehicle', '60000', '0', '60', '2026-11-01', '24000']],
  partners: [
    [
      'CON-L-01',
      'Legacy Fitout LLC',
      '',
      'contractor',
      'Sam Example',
      '+971501112266',
      'dubai',
      'finishes;joinery',
      'active'
    ]
  ],
  campaigns: [
    [
      'MKT-L-01',
      'Spring expo (legacy)',
      '',
      'Exhibition',
      'completed',
      '50000',
      '48000',
      '120000',
      '800',
      '2025-03-01',
      '2025-03-31'
    ]
  ],
  amcContracts: [
    [
      'AMC-L-01',
      'CUS-002',
      '',
      'Villa 12, Example Street',
      'hvac;plumbing',
      '2026-01-01',
      '2026-12-31',
      '12000',
      '4',
      '24',
      'yes'
    ]
  ],
  serviceTickets: [
    [
      'TKT-L-0001',
      'CUS-002',
      '',
      'ticket',
      'plumbing',
      'Water leak under kitchen sink',
      'medium',
      '2025-05-01',
      '2025-05-03',
      '',
      '5'
    ]
  ],
  vehicles: [
    ['VEH-L-01', 'Pickup (legacy)', 'VIN-EXAMPLE-0001', 'D 10001', '2027-01-31', '2026-12-31', '45000', '2022-03-01']
  ],
  leaveBalances: [
    ['EMP-901', 'annual', '12.5'],
    ['EMP-901', 'sick', '10']
  ],
  payrollHistory: [
    ['EMP-901', '2025-01', '8000', '2000', '500', '300', '10200', '2025-01-28', 'wps', 'WPS-2025-01'],
    ['EMP-901', '2025-02', '8000', '2000', '0', '0', '10000', '2025-02-27', 'bank', 'TRF-2025-02']
  ],
  catalogPrices: [
    [
      'CEM I 42.5N',
      'Al Ain Cement',
      'OPC cement 50 kg (pallet of 60 bags)',
      '',
      'masonry',
      '1080',
      '1200',
      '1290',
      'fixed',
      '',
      '',
      '',
      '2027-01-01',
      'Supplier list 2027'
    ],
    ['WP-EX-1', 'Example', 'Example water pump', '', 'plumbing', '400', '', '', 'costPlus', '30', '', '', '', '']
  ],
  budgets: [
    ['2027', '6200', 'office', '120000', '', '', '', '', '', '', '', '', '', '', '', '', 'Office rent'],
    ['2027', '4900', '', '', '500', '500', '500', '500', '500', '500', '500', '500', '500', '500', '500', '500', '']
  ],
  departments: [
    ['salesB2b', 'B2B Sales', 'مبيعات الشركات', 'sales', '', 'EMP-003'],
    ['facilities', 'Facilities', 'المرافق', '', 'maintenance', '']
  ],
  jobTitles: [['keyAccountManager', 'Key Account Manager', 'مدير حسابات رئيسية', 'salesB2b', 'G7']],
  ...(Object.fromEntries(Object.entries(historySpecs).map(([entity, spec]) => [entity, spec.example])) as Record<
    HistoryEntity,
    string[][]
  >)
};

/** Opening balances waiting for (or decided by) the Accountant. */
export interface OpeningBalanceBatch {
  id: string;
  asOf: string;
  lines: { accountCode: string; debit: number; credit: number }[];
  debit: number;
  credit: number;
  status: 'pendingApproval' | 'posted' | 'rejected';
  submittedBy: string;
  submittedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  /** The opening journal entry, once posted. */
  entryCode?: string;
  reason?: string;
}
