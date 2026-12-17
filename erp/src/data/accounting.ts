import type {
  Account,
  AccountingAuditEntry,
  AccountingPeriod,
  AccountingSettings,
  AccountType,
  BankStatement,
  JournalEntry,
  NormalBalance,
  SystemAccountKey,
  AccountUsage
} from '../types/accounting';
import { sellers } from '../config/company';

type Seed = [
  code: string,
  en: string,
  ar: string,
  parent: string | null,
  key?: SystemAccountKey,
  normal?: NormalBalance
];

const typeOf = (code: string): AccountType =>
  (({ '1': 'asset', '2': 'liability', '3': 'equity', '4': 'revenue' }) as Record<string, AccountType>)[code[0]] ??
  'expense';

/** Chart of accounts of a UAE building and fit-out contractor. Headers group; only leaf accounts take postings. */
const seeds: Seed[] = [
  ['1000', 'Assets', 'الأصول', null],
  ['1100', 'Cash and bank', 'النقدية والبنوك', '1000'],
  ['1110', 'Bank – main account (AED)', 'البنك – الحساب الرئيسي (د.إ)', '1100', 'bank'],
  ['1120', 'Petty cash', 'العهد النقدية', '1100', 'pettyCash'],
  ['1130', 'Cash on hand', 'النقدية بالصندوق', '1100', 'cashOnHand'],
  ['1200', 'Receivables', 'الذمم المدينة', '1000'],
  ['1210', 'Accounts receivable – customers', 'ذمم العملاء', '1200', 'receivables'],
  ['1220', 'Retentions receivable', 'محتجزات لدى العملاء', '1200', 'retentionReceivable'],
  ['1290', 'Allowance for doubtful debts', 'مخصص الديون المشكوك في تحصيلها', '1200', 'doubtfulAllowance', 'credit'],
  ['1300', 'Inventory', 'المخزون', '1000'],
  ['1310', 'Inventory – construction materials', 'مخزون مواد البناء والتشطيب', '1300', 'inventory'],
  ['1400', 'Other current assets', 'أصول متداولة أخرى', '1000'],
  ['1410', 'VAT input (recoverable) 5%', 'ضريبة المدخلات القابلة للاسترداد 5%', '1400', 'vatInput'],
  ['1420', 'Prepayments and supplier advances', 'مصروفات مقدمة ودفعات للموردين', '1400'],
  ['1430', 'Employee loans and advances', 'سلف وقروض الموظفين', '1400', 'employeeLoans'],
  ['1435', 'Employee cash advances', 'عهد وسلف نقدية للموظفين', '1400', 'employeeAdvances'],
  ['1500', 'Fixed assets', 'الأصول الثابتة', '1000'],
  ['1510', 'Plant, machinery and tools', 'المعدات والآليات والعدد', '1500', 'fixedAssets'],
  ['1520', 'Vehicles', 'السيارات', '1500', 'vehicles'],
  [
    '1530',
    'Furniture, IT and office equipment',
    'الأثاث وأجهزة تقنية المعلومات والمعدات المكتبية',
    '1500',
    'officeEquipment'
  ],
  ['1590', 'Accumulated depreciation', 'مجمع الإهلاك', '1500', 'accumulatedDepreciation', 'credit'],

  ['2000', 'Liabilities', 'الالتزامات', null],
  ['2100', 'Payables', 'الذمم الدائنة', '2000'],
  ['2110', 'Accounts payable – suppliers', 'ذمم الموردين', '2100', 'payables'],
  ['2120', 'Accrued expenses', 'مصروفات مستحقة', '2100'],
  ['2130', 'Goods received, not invoiced', 'بضاعة مستلمة لم تُفوتر', '2100', 'grni'],
  ['2200', 'Taxes', 'الضرائب', '2000'],
  ['2210', 'VAT output 5%', 'ضريبة المخرجات 5%', '2200', 'vatOutput'],
  ['2220', 'VAT payable to FTA', 'ضريبة القيمة المضافة المستحقة للهيئة', '2200'],
  ['2230', 'Corporate tax payable', 'ضريبة الشركات المستحقة', '2200'],
  ['2300', 'Payroll liabilities', 'التزامات الرواتب', '2000'],
  ['2310', 'Salaries payable', 'رواتب مستحقة', '2300', 'salariesPayable'],
  ['2320', 'End-of-service provision', 'مخصص نهاية الخدمة', '2300'],
  ['2400', 'Contract balances', 'أرصدة العقود', '2000'],
  ['2410', 'Contract liabilities (billed in advance)', 'التزامات العقود (فواتير مقدمة)', '2400', 'contractLiabilities'],
  ['2420', 'Customer advances', 'دفعات مقدمة من العملاء', '2400', 'customerAdvances'],
  ['2430', 'Unidentified bank receipts', 'إيداعات بنكية غير معروفة المصدر', '2400', 'suspense'],
  ['2440', 'Deferred revenue – maintenance contracts', 'إيراد مؤجل – عقود الصيانة', '2400', 'deferredRevenue'],

  ['3000', 'Equity', 'حقوق الملكية', null],
  ['3100', 'Share capital', 'رأس المال', '3000', 'shareCapital'],
  ['3200', 'Retained earnings', 'الأرباح المحتجزة', '3000', 'retainedEarnings'],

  ['4000', 'Revenue', 'الإيرادات', null],
  ['4100', 'Contract revenue – building construction', 'إيرادات عقود إنشاء المباني', '4000', 'revenueConstruction'],
  ['4110', 'Contract revenue – fit-out and renovation', 'إيرادات عقود التشطيبات والترميم', '4000', 'revenueFitout'],
  [
    '4120',
    'Contract revenue – infrastructure and site works',
    'إيرادات عقود البنية التحتية وأعمال الموقع',
    '4000',
    'revenueInfrastructure'
  ],
  ['4200', 'Maintenance contract and service revenue', 'إيرادات عقود الصيانة والخدمات', '4000', 'revenueService'],
  ['4900', 'Other income', 'إيرادات أخرى', '4000', 'otherIncome'],
  ['4910', 'Stock count gains', 'أرباح فروقات الجرد', '4000', 'stockGain'],
  ['4920', 'Gain on disposal of fixed assets', 'أرباح استبعاد الأصول الثابتة', '4000', 'assetDisposalGain'],

  ['5000', 'Cost of sales', 'تكلفة المبيعات', null],
  ['5100', 'Project materials cost', 'تكلفة مواد المشاريع', '5000', 'projectMaterials'],
  ['5200', 'Project labour cost', 'تكلفة عمالة المشاريع', '5000', 'projectLabor'],
  ['5300', 'Subcontractors', 'مقاولو الباطن', '5000'],
  ['5400', 'Project site expenses', 'مصروفات المواقع', '5000', 'projectSiteExpenses'],

  ['6000', 'Operating expenses', 'المصروفات التشغيلية', null],
  ['6100', 'Salaries and wages', 'الرواتب والأجور', '6000', 'salaries'],
  ['6200', 'Rent', 'الإيجار', '6000'],
  ['6300', 'Fuel and transport', 'الوقود والانتقالات', '6000', 'transport'],
  ['6400', 'Tools and consumables', 'العدد والمستهلكات', '6000', 'tools'],
  ['6500', 'Hospitality', 'الضيافة', '6000', 'hospitality'],
  ['6510', 'Client entertainment', 'ضيافة وترفيه العملاء', '6000'],
  ['6600', 'Marketing', 'التسويق', '6000'],
  ['6700', 'Depreciation expense', 'مصروف الإهلاك', '6000', 'depreciation'],
  ['6800', 'Bank charges', 'العمولات البنكية', '6000', 'bankCharges'],
  ['6900', 'General and administrative', 'مصروفات عمومية وإدارية', '6000', 'generalExpenses'],
  ['6950', 'Stock count losses and shrinkage', 'خسائر فروقات الجرد والعجز', '6000', 'stockLoss'],
  ['6960', 'Loss on disposal of fixed assets', 'خسائر استبعاد الأصول الثابتة', '6000', 'assetDisposalLoss'],
  ['6970', 'Bad debts written off', 'ديون معدومة مشطوبة', '6000', 'badDebts'],
  ['6975', 'Doubtful debts provision expense', 'مصروف مخصص الديون المشكوك فيها', '6000', 'doubtfulDebts'],
  ['6980', 'Exchange differences (realised)', 'فروقات أسعار الصرف المحققة', '6000', 'fxDifferences'],
  ['6990', 'Fines and penalties', 'الغرامات والجزاءات', '6000'],
  ['6995', 'Donations and gifts', 'التبرعات والهدايا', '6000'],
  ['6999', 'Corporate tax expense', 'مصروف ضريبة الشركات', '6000']
];

/** UAE-02: the share of these expense accounts that is not deductible for Corporate Tax (the Accountant can change it). */
const ctDisallowed: Record<string, number> = { '6510': 50, '6990': 100, '6995': 100, '6999': 100 };

/** T-38: how the accounts no automatic posting uses are used, or why they stay unused (the Accountant can change it). */
export const defaultUsage: Record<string, AccountUsage> = {
  '1420': {
    kind: 'manual',
    reason:
      'Supplier advances and prepaid rent or insurance are booked by journal; supplier payments today go against bills.'
  },
  '2120': { kind: 'manual', reason: 'Month-end accruals are booked by journal and reversed the next month.' },
  '2220': {
    kind: 'manual',
    reason: 'At the VAT return, output less input VAT is moved here by journal and cleared when the FTA is paid.'
  },
  '2230': { kind: 'manual', reason: 'Booked by journal at year end from the Corporate Tax computation (UAE-02).' },
  '2320': {
    kind: 'manual',
    reason: 'The end-of-service provision is booked by journal; final settlements pay end of service through payroll.'
  },
  '5300': {
    kind: 'unused',
    reason: 'No subcontracting is recorded yet: subcontractor invoices are entered as project site expenses.'
  },
  '6200': {
    kind: 'manual',
    reason: 'Rent is entered as a journal or a hand-entered bill the Accountant reclassifies.'
  },
  '6510': {
    kind: 'manual',
    reason: 'Client entertainment is reclassified by journal from hospitality (50% non-deductible for Corporate Tax).'
  },
  '6600': {
    kind: 'manual',
    reason: 'Marketing is entered as a journal or a hand-entered bill the Accountant reclassifies.'
  },
  '6990': {
    kind: 'manual',
    reason: 'Fines the company bears are booked by journal (vehicle fines borne by an employee go through payroll).'
  },
  '6995': { kind: 'manual', reason: 'Donations and gifts are booked by journal (non-deductible for Corporate Tax).' },
  '6999': { kind: 'manual', reason: 'Booked by journal at year end from the Corporate Tax computation (UAE-02).' }
};

const headers = new Set(seeds.map((s) => s[3]).filter(Boolean));

export const accounts: Account[] = seeds.map(([code, en, ar, parent, systemKey, normal]) => {
  const type = typeOf(code);
  return {
    id: `acc-${code}`,
    code,
    name: { en, ar },
    type,
    normal: normal ?? (type === 'asset' || type === 'expense' ? 'debit' : 'credit'),
    parentId: parent ? `acc-${parent}` : undefined,
    isHeader: headers.has(code),
    active: true,
    systemKey,
    ...(type === 'expense' && code.startsWith('5') ? { statement: 'costOfSales' as const } : {}),
    ...(ctDisallowed[code] ? { ctDisallowedPercent: ctDisallowed[code] } : {}),
    ...(!systemKey && defaultUsage[code] ? { usage: { ...defaultUsage[code] } } : {})
  };
});

export const journalEntries: JournalEntry[] = [];
export const accountingPeriods: AccountingPeriod[] = [];
export const bankStatements: BankStatement[] = [];
export const accountingAudit: AccountingAuditEntry[] = [];

export const accountingSettings: AccountingSettings = {
  // The UAE TRN printed on tax invoices; editable by the Accountant on the VAT page.
  trn: sellers.AE.vatNumber,
  revenuePolicy: 'progress',
  // The default until the Accountant confirms it (ACC-03).
  amcPolicy: 'term',
  functionalCurrency: 'AED',
  vatRate: 5
};
