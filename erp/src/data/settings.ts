import type { Country, L } from '../types/domain';
import type { AppSettings } from '../types/settings';
import type { SequenceId } from '../types/sequences';
import type { PaymentMilestone } from '../types/records';
import { formatCode, type CodeFormat } from '../utils/recordCodes';
import {
  defaultAutomation,
  defaultLeadScoring,
  defaultProjectTemplates,
  defaultFeatures,
  defaultFinance,
  defaultHolidays,
  defaultPaymentSchedule,
  integrationIds,
  UAE_WORKING_DAYS,
  type AutomationSettings,
  type LeadScoringSettings,
  type ProjectTemplate,
  type FeatureId,
  type FeatureToggles,
  type FinanceSettings,
  type IntegrationSettings
} from '../config/settingsDefaults';

export type { AppSettings, AutomationSettings, FinanceSettings, IntegrationSettings, LeadScoringSettings };

export const appSettings: AppSettings = {
  allowMixedProjects: false,
  businessHours: { start: 8, end: 17, weekdays: [...UAE_WORKING_DAYS] },
  slaHours: { critical: 1, high: 4, medium: 9, low: 9 },
  holidays: structuredClone(defaultHolidays),
  amcVisitsPerYear: 4
};

/** The days (YYYY-MM-DD) SLA clocks skip besides the weekend. */
export const holidayDates = (settings: Pick<AppSettings, 'holidays'> = appSettings): string[] =>
  settings.holidays.map((x) => x.date);

/** Default instalments of a new quotation (Settings › Approvals). Always totals 100%. */
export const paymentSchedule: PaymentMilestone[] = structuredClone(defaultPaymentSchedule);

/** Reminder, escalation and link timings (Settings › Automation). */
export const automationSettings: AutomationSettings = structuredClone(defaultAutomation);

/** Lead scoring weights, grades and response time. */
export const leadScoring: LeadScoringSettings = structuredClone(defaultLeadScoring);

/** The phases new projects start from (Settings › Automation). */
export const projectTemplates: ProjectTemplate[] = structuredClone(defaultProjectTemplates);

/** Accepted payment methods, receipt accounts and invoice terms (Settings › Finance & tax). */
export const financeSettings: FinanceSettings = structuredClone(defaultFinance);

/** Settings › Features: all off until the client decides (config/settingsDefaults.ts › defaultFeatures). */
export const featureToggles: FeatureToggles = { ...defaultFeatures };

/** Whether a feature is on, for the mock API (the screens read it with useFeature). */
export const featureOn = (id: FeatureId): boolean => featureToggles[id];

/** Integrations (Settings › Integrations). Secrets are kept masked; the backend holds the real keys. */
export const integrationSettings: IntegrationSettings[] = integrationIds.map((id) => ({
  id,
  status: 'notConnected',
  fields: {}
}));

/* ---------- Document numbering ---------- */

type SequenceSpec = readonly [prefix: string, en: string, ar: string, width?: number, yearly?: boolean];

/**
 * Every numbered record type, in the order Settings › Numbering lists them. Codes follow the approved proposal:
 * PREFIX-NNN (CUS-001, SV-001, PO-018…), PREFIX-YYYY-NNN for opportunities and projects (OP-2026-001), and per year
 * for accounting documents, which are numbered by financial year (INV-2026-001, JV-2026-001).
 */
const specs = {
  campaign: ['MKT', 'Campaigns', 'الحملات'],
  contentPost: ['CP', 'Content posts', 'منشورات المحتوى'],
  designRequest: ['DR', 'Design requests', 'طلبات التصميم'],
  lead: ['LD', 'Leads', 'العملاء المحتملون'],
  customer: ['CUS', 'Customers', 'العملاء'],
  opportunity: ['OP', 'Opportunities', 'الفرص البيعية', 3, true],
  followUp: ['FU', 'Follow-ups', 'المتابعات'],
  contractor: ['CON', 'Contractors', 'المقاولون'],
  consultant: ['CSL', 'Consultants', 'الاستشاريون'],
  submittal: ['SB', 'Submittals', 'التقديمات الفنية'],
  workflowCase: ['WF', 'Workflow cases', 'مسارات العمل'],
  survey: ['SV', 'Site surveys', 'معاينات الموقع'],
  boq: ['BOQ', 'Bills of quantities', 'جداول الكميات'],
  quotation: ['QT', 'Quotations', 'عروض الأسعار'],
  quotationApproval: ['QA', 'Quotation approvals', 'اعتمادات عروض الأسعار'],
  scheduleChange: ['PSC', 'Payment schedule changes', 'تعديلات جداول السداد'],
  contract: ['CTR', 'Contracts', 'العقود'],
  project: ['PRJ', 'Projects', 'المشاريع', 3, true],
  task: ['TASK', 'Tasks', 'المهام'],
  siteReport: ['SR', 'Site reports', 'تقارير الموقع'],
  progressReport: ['PGR', 'Progress reports', 'تقارير التقدم'],
  projectIssue: ['PIS', 'Project issues', 'مشكلات المشاريع'],
  risk: ['RSK', 'Project risks', 'مخاطر المشاريع'],
  variation: ['VAR', 'Variations', 'أوامر التغيير'],
  laborCost: ['LAB', 'Labour cost entries', 'قيود تكلفة العمالة'],
  testChecklist: ['TC', 'Testing checklists', 'قوائم الاختبار'],
  qcChecklist: ['QC', 'QC inspections', 'فحوصات الجودة'],
  snag: ['SNG', 'Snags', 'الملاحظات'],
  handover: ['HC', 'Handover certificates', 'شهادات التسليم'],
  materialRequest: ['MR', 'Material requests', 'طلبات المواد'],
  purchaseRequest: ['PR', 'Purchase requests', 'طلبات الشراء'],
  rfq: ['RFQ', 'Requests for quotation', 'طلبات عروض الأسعار من الموردين'],
  purchaseOrder: ['PO', 'Purchase orders', 'أوامر الشراء'],
  supplier: ['SUP', 'Suppliers', 'الموردون', 2],
  goodsReceipt: ['GRN', 'Goods receipts', 'إيصالات الاستلام'],
  stockIssue: ['ISS', 'Stock issues', 'صرف المخزون'],
  stockReturn: ['RET', 'Stock returns', 'مرتجعات المخزون'],
  supplierReturn: ['SRN', 'Supplier returns', 'مرتجعات الموردين'],
  stockTransfer: ['TR', 'Stock transfers', 'تحويلات المخزون'],
  stockAdjustment: ['ADJ', 'Stock counts', 'جرد المخزون'],
  stockCount: ['CNT', 'Count sessions', 'جلسات الجرد'],
  stockMovement: ['MV', 'Stock movements', 'حركات المخزون'],
  invoice: ['INV', 'Invoices', 'الفواتير', 3, true],
  proforma: ['PRO', 'Proforma invoices', 'الفواتير المبدئية', 3, true],
  invoiceDraft: ['DRF', 'Invoice drafts', 'مسودات الفواتير', 3, true],
  receiptVoucher: ['RV', 'Receipt vouchers', 'سندات القبض', 3, true],
  refundVoucher: ['RFV', 'Refund vouchers', 'سندات رد المبالغ', 3, true],
  payment: ['PAY', 'Payments', 'المدفوعات'],
  creditNote: ['CN', 'Credit notes', 'الإشعارات الدائنة', 3, true],
  debitNote: ['DN', 'Debit notes', 'الإشعارات المدينة', 3, true],
  bill: ['AP', 'Supplier bills', 'فواتير الموردين', 3, true],
  journal: ['JV', 'Journal entries', 'قيود اليومية', 3, true],
  autoJournal: ['AJ', 'Automatic journal entries', 'القيود الآلية', 3, true],
  pettyCash: ['PC', 'Petty cash expenses', 'مصروفات النثرية'],
  pettyCashTopUp: ['PCT', 'Petty cash top-ups', 'تغذية النثرية'],
  cashAdvance: ['ADV', 'Cash advances', 'العهد والسلف النقدية'],
  expenseClaim: ['EXP', 'Expense claims', 'مطالبات المصروفات'],
  bankStatement: ['BST', 'Bank statements', 'كشوف الحساب البنكية'],
  bankTransfer: ['BTR', 'Bank transfers', 'تحويلات بنكية'],
  ticket: ['TKT', 'Service tickets', 'تذاكر الخدمة'],
  amc: ['AMC', 'AMC contracts', 'عقود الصيانة'],
  preventiveVisit: ['PV', 'Preventive visits', 'الزيارات الوقائية'],
  warrantyClaim: ['WC', 'Warranty claims', 'مطالبات الضمان'],
  employee: ['EMP', 'Employees', 'الموظفون'],
  leave: ['LR', 'Leave requests', 'طلبات الإجازة'],
  asset: ['AST', 'Assets', 'الأصول'],
  event: ['EV', 'Calendar events', 'أحداث التقويم'],
  hrLetter: ['HRL', 'HR letters', 'خطابات الموارد البشرية', 3, true],
  paymentCertificate: ['IPC', 'Payment certificates', 'المستخلصات'],
  subcontractor: ['SBC', 'Subcontractors', 'مقاولو الباطن'],
  subcontract: ['SCT', 'Subcontract agreements', 'عقود مقاولي الباطن'],
  subcontractCertificate: ['SPC', 'Subcontractor certificates', 'مستخلصات مقاولي الباطن'],
  guarantee: ['LG', 'Letters of guarantee', 'خطابات الضمان'],
  equipment: ['EQP', 'Equipment and plant', 'المعدات والآليات'],
  equipmentLog: ['EQL', 'Equipment logs', 'سجلات تشغيل المعدات'],
  dailyReport: ['DSR', 'Daily site reports', 'التقارير اليومية للموقع'],
  hseIncident: ['INC', 'HSE incidents', 'حوادث السلامة'],
  toolboxTalk: ['TBT', 'Toolbox talks', 'محاضرات السلامة'],
  permitToWork: ['PTW', 'Permits to work', 'تصاريح العمل'],
  inspectionRequest: ['IR', 'Inspection requests', 'طلبات الفحص والاستلام'],
  ncr: ['NCR', 'Non-conformance reports', 'تقارير عدم المطابقة']
} as const satisfies Record<SequenceId, SequenceSpec>;

export type { SequenceId };

export interface Sequence extends CodeFormat {
  id: SequenceId;
  label: L;
  /** The last number issued (this year's, for a sequence numbered per year). */
  last: number;
  /** SRF-04: numbers of the current series that no record carries (the backend's gap report). */
  gaps?: number[];
}

/** Numbering used for every new record; Settings › Numbering edits the prefixes. */
export const sequences: Sequence[] = (Object.entries(specs) as [SequenceId, SequenceSpec][]).map(
  ([id, [prefix, en, ar, width = 3, yearly = false]]) => ({ id, label: { en, ar }, prefix, width, yearly, last: 0 })
);

/**
 * The connected case study (src/mocks/caseStudy.ts) carries the proposal's own codes. They are kept free: seeded and
 * new records skip them, and the case study issues them with `withCodes`.
 */
const caseStudyCodes = {
  customer: ['CUS-001'],
  opportunity: ['OP-2026-001'],
  survey: ['SV-001'],
  boq: ['BOQ-001'],
  quotation: ['QT-001'],
  contract: ['CTR-001'],
  payment: ['PAY-001', 'PAY-002', 'PAY-003'],
  project: ['PRJ-2026-001'],
  ticket: ['TKT-001'],
  campaign: ['MKT-004'],
  materialRequest: ['MR-004', 'MR-005'],
  purchaseOrder: ['PO-018'],
  supplier: ['SUP-06'],
  stockIssue: ['ISS-010'],
  handover: ['HC-001']
} as const satisfies Partial<Record<SequenceId, readonly string[]>>;

const reserved = new Set<string>(Object.values(caseStudyCodes).flat());
const issued = new Map<string, number>();
const pinned = new Map<SequenceId, string>();

const sequenceOf = (id: SequenceId): Sequence => {
  const s = sequences.find((x) => x.id === id);
  if (!s) throw new Error(`Unknown sequence ${id}`);
  return s;
};

/**
 * The next code of a sequence: its current prefix, then the year for a sequence numbered per year (`year`, default
 * this year), then the running number padded to the sequence's width. Codes kept for the case study are skipped.
 */
export function nextCode(id: SequenceId, options: { year?: number } = {}): string {
  const s = sequenceOf(id);
  const pin = pinned.get(id);
  if (pin) {
    pinned.delete(id);
    return pin;
  }
  const thisYear = new Date().getFullYear();
  const year = s.yearly || s.monthly ? (options.year ?? thisYear) : undefined;
  const month = s.monthly ? new Date().getMonth() + 1 : undefined;
  const key = `${id}:${year ?? ''}${month ? `-${month}` : ''}`;
  let n = issued.get(key) ?? 0;
  let code: string;
  do {
    n += 1;
    code = formatCode(s, n, year, month);
  } while (reserved.has(code));
  issued.set(key, n);
  if (year === undefined || year === thisYear) s.last = n;
  return code;
}

/** Runs `step` so that the next code of each named sequence is exactly the one given (a code kept for it). */
export function withCodes<T>(codes: Partial<Record<SequenceId, string>>, step: () => T): T {
  const entries = Object.entries(codes) as [SequenceId, string][];
  entries.forEach(([id, code]) => pinned.set(id, code));
  try {
    const result = step();
    const unused = entries.filter(([id]) => pinned.has(id)).map(([, code]) => code);
    if (unused.length) throw new Error(`Codes not issued: ${unused.join(', ')}`);
    return result;
  } finally {
    entries.forEach(([id]) => pinned.delete(id));
  }
}

export interface SequencePatch {
  id: string;
  prefix?: string;
  width?: number;
  yearly?: boolean;
  monthly?: boolean;
}

/**
 * Changes how a sequence prints its next codes (Settings › Finance & tax › Document numbering). The running number
 * carries on, so a code is never issued twice: switching yearly reset on or off continues that format's own counter.
 */
export function updateSequence({ id, prefix, width, yearly, monthly }: SequencePatch): Sequence {
  const s = sequenceOf(id as SequenceId);
  if (prefix !== undefined) {
    const next = prefix.trim().toUpperCase();
    if (!/^[A-Z]{1,6}$/.test(next)) throw new Error('settings.finance.numbering.badPrefix');
    if (sequences.some((x) => x.id !== s.id && x.prefix === next))
      throw new Error('settings.finance.numbering.prefixTaken');
    s.prefix = next;
  }
  if (width !== undefined) {
    if (!Number.isInteger(width) || width < 2 || width > 6) throw new Error('settings.finance.numbering.badWidth');
    s.width = width;
  }
  if (yearly !== undefined && yearly !== s.yearly) {
    s.yearly = yearly;
    s.last = issued.get(`${s.id}:${yearly ? new Date().getFullYear() : ''}`) ?? 0;
  }
  if (monthly !== undefined && monthly !== Boolean(s.monthly)) {
    s.monthly = monthly;
    const d = new Date();
    s.last =
      issued.get(`${s.id}:${monthly ? `${d.getFullYear()}-${d.getMonth() + 1}` : s.yearly ? d.getFullYear() : ''}`) ??
      0;
  }
  return s;
}

export interface TaxRate {
  country: Country;
  label: L;
  rate: number;
}

export const taxRates: TaxRate[] = [
  { country: 'AE', label: { en: 'UAE VAT', ar: 'ضريبة القيمة المضافة – الإمارات' }, rate: 5 }
];
