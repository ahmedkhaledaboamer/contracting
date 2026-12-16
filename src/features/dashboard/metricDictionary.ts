import type { L } from '../../types/domain';

/**
 * FIN-01 metric dictionary: for every figure the dashboards show, its formula, source records, status filters, date
 * field, currency, VAT treatment, rounding and business owner. This is the single written definition; the code in
 * utils/finance.ts, features/dashboard/calculations.ts and features/backoffice/metrics.ts implements it (and the
 * API's InsightsService mirrors it). `npm run docs:metrics` writes docs/metric-dictionary.md from it.
 */
export interface MetricDefinition {
  id: string;
  name: L;
  formula: string;
  sources: string[];
  statusFilter: string;
  dateField: string;
  currency: string;
  vat: string;
  rounding: string;
  owner: string;
  /** 'planned': defined here, shown on the dashboard in a later phase. */
  state: 'live' | 'planned';
}

const AED = 'AED (company currency)';
const ROUND = 'Stored to 2 decimals; shown rounded to whole AED (compact on cards)';

export const metricDictionary: MetricDefinition[] = [
  {
    id: 'signedSales',
    name: { en: 'Signed sales (contract value)', ar: 'المبيعات الموقعة (قيمة العقود)' },
    formula: 'Sum of contract value of projects whose contract was signed in the period.',
    sources: ['projects', 'contracts'],
    statusFilter: 'Every registered project (a project is registered from a signed contract)',
    dateField: 'Project start date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'invoicedRevenue',
    name: { en: 'Invoiced revenue', ar: 'الإيراد المفوتر' },
    formula: 'Sum of invoice net amounts (after approved credit notes) of invoices issued in the period.',
    sources: ['invoices', 'invoices.creditNotes'],
    statusFilter:
      'Issued only: sent, partial, paid, overdue. Drafts (pendingApproval), rejected and void excluded; credit notes count once approved',
    dateField: 'Invoice issue date',
    currency: AED,
    vat: 'Excluding VAT (output VAT is a liability, not revenue)',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'recognizedRevenue',
    name: { en: 'Recognized revenue', ar: 'الإيراد المعترف به' },
    formula:
      'Contract value × the approved progress made in the period (progress at the period end − progress at its start), per project. Progress at a date: per area, the latest report approved by then, averaged over the areas.',
    sources: ['projects', 'projects.progressSubmissions'],
    statusFilter: 'Projects in scope; approved progress reports only',
    dateField: 'Progress report approval date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager (revenue policy in Settings › Finance)',
    state: 'live'
  },
  {
    id: 'cashReceived',
    name: { en: 'Cash received', ar: 'النقد المحصّل' },
    formula: 'Sum of customer receipts verified by Finance in the period.',
    sources: ['payments (direction in)'],
    statusFilter: 'Verified receipts only; pending, failed and refunded excluded',
    dateField: 'Payment date',
    currency: AED,
    vat: 'Including VAT (cash as received)',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'expenses',
    name: { en: 'Expenses', ar: 'المصروفات' },
    formula: 'Everything posted to the expense accounts in the period, exactly as the profit and loss statement.',
    sources: ['journal entries'],
    statusFilter:
      'Posted entries only. A branch, manager or salesperson view counts only what is posted on its projects',
    dateField: 'Entry date',
    currency: AED,
    vat: 'Excluding recoverable input VAT, the same basis as revenue',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'netProfit',
    name: { en: 'Net profit', ar: 'صافي الربح' },
    formula: 'Revenue − expenses as posted in the books: the net profit of the profit and loss statement.',
    sources: ['journal entries'],
    statusFilter:
      'Posted entries only. A branch, manager or salesperson view counts only what is posted on its projects',
    dateField: 'Entry date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'CEO / GM',
    state: 'live'
  },
  {
    id: 'grossProfit',
    name: { en: 'Gross profit', ar: 'مجمل الربح' },
    formula:
      'Recognized revenue − direct project cost (materials issued to projects + manual site bills charged to a project, net of VAT), for the period.',
    sources: ['projects.progressSubmissions', 'cost_postings', 'bills'],
    statusFilter: 'Approved progress; posted cost postings; manual bills with a project',
    dateField: 'Progress approval date; cost posting date; bill issue date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'CEO / GM',
    state: 'live'
  },
  {
    id: 'openingCash',
    name: { en: 'Opening cash', ar: 'النقد أول الفترة' },
    formula:
      'Balance of the bank and cash accounts in the books before the first day of the period (opening entries included).',
    sources: ['journal_entries', 'journal_lines'],
    statusFilter: 'Posted entries',
    dateField: 'Entry date',
    currency: AED,
    vat: 'Cash as booked',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'cashReceipts',
    name: { en: 'Cash receipts', ar: 'المقبوضات' },
    formula:
      'Debits to the bank and cash accounts in the period; entries that only move cash between own accounts excluded.',
    sources: ['journal_entries', 'journal_lines'],
    statusFilter: 'Posted entries',
    dateField: 'Entry date',
    currency: AED,
    vat: 'Cash as booked',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'cashPayments',
    name: { en: 'Cash payments', ar: 'المدفوعات' },
    formula:
      'Credits to the bank and cash accounts in the period; entries that only move cash between own accounts excluded.',
    sources: ['journal_entries', 'journal_lines'],
    statusFilter: 'Posted entries',
    dateField: 'Entry date',
    currency: AED,
    vat: 'Cash as booked',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'closingCash',
    name: { en: 'Closing cash', ar: 'النقد آخر الفترة' },
    formula: 'Opening cash + receipts − payments.',
    sources: ['journal_entries', 'journal_lines'],
    statusFilter: 'Posted entries',
    dateField: 'Up to today (or the period end)',
    currency: AED,
    vat: 'Cash as booked',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'cashForecast',
    name: { en: 'Cash forecast (30 days)', ar: 'النقد المتوقع (30 يومًا)' },
    formula:
      'Closing cash + open customer balances due in the next 30 days − open supplier balances due by then (overdue included) − one month of payroll.',
    sources: ['journal_lines', 'invoices', 'bills', 'hr_profiles'],
    statusFilter: 'Issued invoices with a balance; bills with a balance',
    dateField: 'Due date within today + 30 days',
    currency: AED,
    vat: 'Including VAT (cash)',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'retentionHeld',
    name: { en: 'Retention held', ar: 'المحتجزات' },
    formula: 'Per open invoice with retention not yet released: min(retention amount, total − paid); summed.',
    sources: ['invoices.retention'],
    statusFilter: 'Issued invoices with an open balance; void, rejected and drafts excluded',
    dateField: 'Retention release date (for the cash forecast)',
    currency: AED,
    vat: 'Including VAT (a share of the invoice total)',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'disputedAr',
    name: { en: 'Disputed receivables', ar: 'المستحقات المعترض عليها' },
    formula: 'Sum of total − paid of open invoices with an open dispute (raised, not settled), and their count.',
    sources: ['invoices.dispute'],
    statusFilter: 'Issued invoices with an open balance and an open dispute',
    dateField: 'Dispute raised date',
    currency: AED,
    vat: 'Including VAT',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'receivablesDue',
    name: { en: 'Receivables not yet due', ar: 'الذمم غير المستحقة بعد' },
    formula:
      'Open balance (total − paid − retention held) of issued invoices whose due date has not passed. Each balance is listed under its collection owner (the client owner).',
    sources: ['invoices', 'clients'],
    statusFilter: 'Issued invoices with a balance; void excluded',
    dateField: 'Due date',
    currency: AED,
    vat: 'Including VAT',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'weightedPipeline',
    name: { en: 'Weighted pipeline', ar: 'خط المبيعات المرجّح' },
    formula: 'Σ open deal value × the probability of its stage (Settings › Fixed lists).',
    sources: ['deals', 'fixed_lists (pipelineStages)'],
    statusFilter: 'Open deals: not won, handed over or lost',
    dateField: 'Today',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'avgDealSize',
    name: { en: 'Average deal size', ar: 'متوسط قيمة الصفقة' },
    formula: 'Contract value signed in the period ÷ number of contracts signed.',
    sources: ['contracts'],
    statusFilter: 'Signed contracts',
    dateField: 'Contract signing date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'salesCycle',
    name: { en: 'Sales cycle', ar: 'مدة دورة البيع' },
    formula: 'Average days from deal creation to contract signing, for contracts signed in the period.',
    sources: ['deals', 'contracts'],
    statusFilter: 'Signed contracts with their deal',
    dateField: 'Contract signing date',
    currency: 'Days',
    vat: 'Not applicable',
    rounding: 'Whole days',
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'grossMargin',
    name: { en: 'Gross margin %', ar: 'هامش الربح الإجمالي %' },
    formula:
      '(Recognized revenue − direct project cost) ÷ recognized revenue × 100, for the period. Zero when nothing was recognized.',
    sources: ['recognizedRevenue', 'cost_postings', 'bills'],
    statusFilter: 'As the inputs',
    dateField: 'As the inputs',
    currency: '%',
    vat: 'Excluding VAT',
    rounding: '1 decimal',
    owner: 'CEO / GM',
    state: 'live'
  },
  {
    id: 'netMargin',
    name: { en: 'Net margin %', ar: 'هامش صافي الربح %' },
    formula: 'Net profit ÷ recognized revenue × 100, for the period. Zero when nothing was recognized.',
    sources: ['netProfit', 'recognizedRevenue'],
    statusFilter: 'As the inputs',
    dateField: 'As the inputs',
    currency: '%',
    vat: 'Excluding VAT',
    rounding: '1 decimal',
    owner: 'CEO / GM',
    state: 'live'
  },
  {
    id: 'receivablesAging',
    name: { en: 'Receivables aging', ar: 'أعمار الذمم المدينة' },
    formula:
      'Open balance (total − paid) of issued invoices by days past due: current (not yet due), 1–30, 31–60, 61–90, 90+.',
    sources: ['invoices'],
    statusFilter: 'Issued invoices with a balance; drafts, rejected and void excluded',
    dateField: 'Due date, counted in calendar days to today',
    currency: AED,
    vat: 'Including VAT (what the customer owes)',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'overdueAr',
    name: { en: 'Overdue receivables', ar: 'المديونيات المتأخرة' },
    formula: 'Open balance of issued invoices past their due date.',
    sources: ['invoices'],
    statusFilter: 'Status overdue; void excluded; approved credit notes already deducted',
    dateField: 'Due date',
    currency: AED,
    vat: 'Including VAT',
    rounding: ROUND,
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'collectionRate',
    name: { en: 'Collection rate %', ar: 'نسبة التحصيل %' },
    formula: 'Amount paid on issued invoices ÷ their total × 100.',
    sources: ['invoices'],
    statusFilter: 'Issued invoices; void excluded',
    dateField: 'All time',
    currency: '%',
    vat: 'Including VAT on both sides',
    rounding: '1 decimal',
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'dso',
    name: { en: 'Days sales outstanding', ar: 'متوسط أيام التحصيل' },
    formula:
      'Closing receivables ÷ invoiced amount for the period × days in the period. Closing receivables: open balance of the invoices issued by the period end. Zero when nothing was invoiced.',
    sources: ['invoices'],
    statusFilter: 'Issued invoices; drafts, rejected and void excluded; approved credit notes and write-offs deducted',
    dateField: 'Invoice issue date; period start to today (or the period end)',
    currency: 'Days',
    vat: 'Receivables incl. VAT ÷ invoiced incl. VAT',
    rounding: 'Whole days',
    owner: 'Accountant / Finance Manager',
    state: 'live'
  },
  {
    id: 'salesAchievement',
    name: { en: 'Sales achievement %', ar: 'نسبة تحقيق المبيعات %' },
    formula:
      'Eligible closed-won value ÷ (monthly sales target × months in the period) × 100. Eligible: a contract signed by the customer, from a quotation Accounts and the GM approved, at its value excluding VAT. A signed contract cannot be cancelled in the system, so none is deducted.',
    sources: ['contracts', 'sales_targets'],
    statusFilter: 'Signed and converted contracts',
    dateField: 'Contract signing date',
    currency: '%',
    vat: 'Excluding VAT',
    rounding: '1 decimal',
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'quoteConversion',
    name: { en: 'Quote conversion % (count)', ar: 'نسبة تحويل العروض % (بالعدد)' },
    formula:
      'Quotations won (contract signed) ÷ quotations sent to customers, both from the quotations created in the period (one cohort; the latest version of each) × 100.',
    sources: ['quotations', 'contracts'],
    statusFilter: 'Sent: approved, submitted or expired, or under contract. Won: contract signed or converted',
    dateField: 'Quotation date',
    currency: '%',
    vat: 'Not applicable',
    rounding: '1 decimal',
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'quoteConversionValue',
    name: { en: 'Quote conversion % (value)', ar: 'نسبة تحويل العروض % (بالقيمة)' },
    formula:
      'Net value of the quotations won ÷ net value of the quotations sent, for the same cohort as the count × 100.',
    sources: ['quotations', 'contracts'],
    statusFilter: 'As quote conversion (count)',
    dateField: 'Quotation date',
    currency: '%',
    vat: 'Excluding VAT',
    rounding: '1 decimal',
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'winRate',
    name: { en: 'Win rate %', ar: 'نسبة الفوز %' },
    formula:
      'Deals closed-won ÷ (closed-won + closed-lost), for deals closed in the period × 100. Won when the contract was signed; lost when the Sales Manager approved closing it (older records without either date: the creation date).',
    sources: ['deals', 'contracts', 'deals.lostRequests'],
    statusFilter: 'Closed deals only (won, handover, lost)',
    dateField: 'Contract signing date; lost-request approval date',
    currency: '%',
    vat: 'Not applicable',
    rounding: '1 decimal',
    owner: 'Sales Manager',
    state: 'live'
  },
  {
    id: 'projectHealth',
    name: { en: 'Projects by health', ar: 'المشاريع حسب الحالة' },
    formula:
      'Count of projects not completed, split by health: approved progress against planned progress (start to planned finish); more than 8 points behind is at risk, more than 18 delayed.',
    sources: ['projects', 'projects.progressSubmissions'],
    statusFilter: 'Open: every status except completed. Completed counted apart',
    dateField: 'Project start and planned finish dates, today',
    currency: 'Count',
    vat: 'Not applicable',
    rounding: 'Whole projects',
    owner: 'Projects Manager',
    state: 'live'
  },
  {
    id: 'delayDays',
    name: { en: 'Delay days', ar: 'أيام التأخير' },
    formula: 'Per open project: max(0, today − planned finish) in days; summed.',
    sources: ['projects'],
    statusFilter: 'Open projects (not completed)',
    dateField: 'Planned finish date (project end date)',
    currency: 'Days',
    vat: 'Not applicable',
    rounding: 'Whole days',
    owner: 'Projects Manager',
    state: 'live'
  },
  {
    id: 'forecastFinish',
    name: { en: 'Forecast finish', ar: 'موعد الانتهاء المتوقع' },
    formula:
      'Start date + elapsed days ÷ approved progress (the pace so far), never before today. Not started: the planned finish. Started with no progress: no forecast.',
    sources: ['projects', 'projects.progressSubmissions'],
    statusFilter: 'Open projects (not completed)',
    dateField: 'Project start date, today',
    currency: 'Date',
    vat: 'Not applicable',
    rounding: 'Whole days',
    owner: 'Projects Manager',
    state: 'live'
  },
  {
    id: 'eac',
    name: { en: 'Forecast cost at completion', ar: 'التكلفة المتوقعة عند الانتهاء' },
    formula:
      'Per cost code (CC-100 materials, CC-200 labour, CC-300 other): actual cost + max(code budget × (1 − approved progress), committed cost on that code); summed. Committed cost: remaining value of approved, undelivered purchase orders (materials).',
    sources: ['projects.budget', 'cost_postings', 'purchase_orders'],
    statusFilter: 'Open projects; approved variations included in the budget',
    dateField: 'To date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Project Manager',
    state: 'live'
  },
  {
    id: 'budgetVariance',
    name: { en: 'Project budget variance', ar: 'انحراف ميزانية المشروع' },
    formula:
      'Actual cost + committed cost − approved budget (baseline + approved variations). Committed: remaining value of approved, undelivered purchase orders. Positive is an overrun.',
    sources: ['projects.budget', 'cost_postings', 'purchase_orders'],
    statusFilter: 'Open projects; approved variations included in the budget',
    dateField: 'To date',
    currency: AED,
    vat: 'Excluding VAT',
    rounding: ROUND,
    owner: 'Project Manager',
    state: 'live'
  },
  {
    id: 'slaCompliance',
    name: { en: 'SLA compliance %', ar: 'نسبة الالتزام بمستوى الخدمة %' },
    formula:
      'Service tickets resolved within SLA ÷ tickets closed in the period × 100. The SLA set per priority is the first-response time: a ticket met it when answered by its SLA due time.',
    sources: ['tickets'],
    statusFilter: 'Resolved or closed tickets',
    dateField: 'Resolution date; SLA due time counted in business hours (Asia/Dubai)',
    currency: '%',
    vat: 'Not applicable',
    rounding: '1 decimal',
    owner: 'Service Manager',
    state: 'live'
  }
];

export const metricById = Object.fromEntries(metricDictionary.map((m) => [m.id, m])) as Record<
  string,
  MetricDefinition
>;

/** docs/metric-dictionary.md */
export function renderMetricDictionary(): string {
  const rows = metricDictionary.map(
    (m) =>
      `## ${m.name.en} · ${m.name.ar}${m.state === 'planned' ? ' _(planned)_' : ''}\n\n` +
      `| | |\n|---|---|\n` +
      [
        ['Formula', m.formula],
        ['Sources', m.sources.join(', ')],
        ['Status filter', m.statusFilter],
        ['Date field', m.dateField],
        ['Currency', m.currency],
        ['VAT', m.vat],
        ['Rounding', m.rounding],
        ['Owner', m.owner]
      ]
        .map(([k, v]) => `| ${k} | ${v.replace(/\|/g, '\\|')} |`)
        .join('\n')
  );
  return `# Metric dictionary (FIN-01)\n\nGenerated from \`src/features/dashboard/metricDictionary.ts\` by \`npm run docs:metrics\`. Do not edit by hand.\n\n${rows.join('\n\n')}`;
}
