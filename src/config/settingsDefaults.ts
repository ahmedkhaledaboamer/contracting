import type { L } from '../types/domain';
import type { PaymentMilestone } from '../types/records';
import type { PaymentMethod } from '../types/backoffice';

/**
 * Default values of the editable settings (Settings › Approvals, Automation, Service & SLA, Finance & tax and
 * Integrations). The live values are in src/data/settings.ts; screens use these only until the settings load.
 */

/** Default instalments for new quotations: 40% advance, 40% against progress, 20% on final handover. */
export const defaultPaymentSchedule: PaymentMilestone[] = [
  { label: { en: 'Advance payment', ar: 'دفعة مقدمة' }, percent: 40 },
  { label: { en: 'Progress payment', ar: 'دفعة حسب نسبة الإنجاز' }, percent: 40 },
  { label: { en: 'Final handover', ar: 'التسليم النهائي' }, percent: 20 }
];

/** Timings the scheduled checks and the link and quotation engines read. Every value is in days. */
export interface AutomationSettings {
  /** An overdue lead follow-up is escalated to the Sales Manager once it is this many days overdue. */
  followUpEscalationDays: number;
  /** A delayed task is escalated from the Project Manager to the Technical Manager after this many days. */
  taskEscalationDays: number;
  /** Installment reminder this many days before the due date (a reminder also goes on the due day). */
  installmentReminderDaysBefore: number;
  /** After the due date, the reminder repeats every this many days. */
  installmentRepeatEveryDays: number;
  /** Employee document expiry alerts, in days before expiry (largest first); one also goes on expiry. */
  documentExpiryDays: number[];
  /** AMC and warranty expiry reminders, in days before expiry (largest first); one also goes on expiry. */
  contractExpiryDays: number[];
  /** Stock below its minimum raises a draft purchase request (the low-stock alert is always sent). */
  minStockDraftRequest: boolean;
  /** A payment link stays open for this many days. */
  paymentLinkDays: number;
  /** A signing link (and a handover acceptance link) stays open for this many days. */
  signingLinkDays: number;
  /** A purchase up to this total (AED) may skip the RFQ; 0 turns direct purchases off. */
  directPurchaseLimit: number;
  /** PRJ-06: a material request may pass the BOQ by this share before it needs a reason and a higher approval. */
  boqWastePercent: number;
  /** PRC-05: a supplier bill may differ from what was received by this share before it waits for the GM or CEO. */
  billTolerancePercent: number;
  /** PRC-03: how RFQ replies are scored, in percent (together 100). */
  scoreWeightPrice: number;
  scoreWeightLead: number;
  scoreWeightRating: number;
  scoreWeightWarranty: number;
  /** SAL-06: quotations up to this value (AED) with no more discount and no less margin skip the GM; 0 turns it off. */
  autoApproveValue: number;
  autoApproveDiscount: number;
  autoApproveMargin: number;
  /** ROL-05: a request waiting this many working hours for its decision reaches the GM (the CEO when the GM asked). */
  approvalEscalationHours: number;
  /** ROL-05: a ticket this many working hours past its SLA reaches the GM (the Maintenance Manager hears at once). */
  ticketEscalationHours: number;
  /** SAL-02: a credit note above this total (AED, VAT included) is approved by the GM or CEO only; 0 turns it off. */
  creditNoteGmAbove: number;
  /**
   * PRE-02: the margin (%) a cost-plus catalog item without its own margin is priced at. The pricing policy is the
   * client's decision: 0 leaves it unset, and the BOQ's standard line margin applies.
   */
  catalogDefaultMargin: number;
}

export const defaultAutomation: AutomationSettings = {
  followUpEscalationDays: 1,
  taskEscalationDays: 3,
  installmentReminderDaysBefore: 3,
  installmentRepeatEveryDays: 3,
  documentExpiryDays: [30, 15, 7],
  contractExpiryDays: [30, 15, 7],
  minStockDraftRequest: true,
  paymentLinkDays: 7,
  signingLinkDays: 14,
  directPurchaseLimit: 5000,
  boqWastePercent: 0,
  billTolerancePercent: 0,
  scoreWeightPrice: 50,
  scoreWeightLead: 25,
  scoreWeightRating: 15,
  scoreWeightWarranty: 10,
  autoApproveValue: 0,
  autoApproveDiscount: 0,
  autoApproveMargin: 0,
  approvalEscalationHours: 18,
  ticketEscalationHours: 4,
  creditNoteGmAbove: 0,
  catalogDefaultMargin: 0
};

/** MKT-01: what makes a lead good. The weights are points that add up to 100. */
export interface LeadScoringSettings {
  weights: {
    /** Expected value, in full from `highValue` (AED) up. */
    value: number;
    /** Systems asked for, in full from three up. */
    systems: number;
    /** A company (B2B). */
    company: number;
    /** A phone and an email. */
    contact: number;
    /** A next contact is planned and not overdue. */
    followUp: number;
    /** Sales already spoke to the customer. */
    contacted: number;
    /** It became a client with a site survey. */
    survey: number;
  };
  highValue: number;
  /** From this many points a lead is hot; from `warm`, warm; below it, cold. */
  hot: number;
  warm: number;
  /** A new lead is spoken to within this many hours. */
  responseHours: number;
}

export const defaultLeadScoring: LeadScoringSettings = {
  weights: { value: 30, systems: 15, company: 10, contact: 10, followUp: 10, contacted: 15, survey: 10 },
  highValue: 200000,
  hot: 70,
  warm: 40,
  responseHours: 24
};

/** PRJ-01: a phase of a project template. */
export interface TemplatePhase {
  name: L;
  /** Percentage of the work; the template's phases add up to 100. */
  share: number;
  /** Positions of the earlier phases that must finish first, so phases can run side by side. */
  after: number[];
  /** BOQ material is needed by this phase unless the project says otherwise. */
  materials?: boolean;
  /** A milestone at the end of the phase. */
  milestone?: L;
}

/** The phases a new project starts from. Projects already registered keep their own. */
export interface ProjectTemplate {
  id: string;
  name: L;
  phases: TemplatePhase[];
}

export const defaultProjectTemplates: ProjectTemplate[] = [
  {
    id: 'standard',
    name: { en: 'Standard', ar: 'قياسي' },
    phases: [
      {
        name: { en: 'Mobilization', ar: 'التجهيز والتعبئة' },
        share: 8,
        after: [],
        milestone: { en: 'Materials on site', ar: 'وصول المواد للموقع' }
      },
      {
        name: { en: 'Civil & structural works', ar: 'الأعمال المدنية والإنشائية' },
        share: 30,
        after: [0],
        milestone: { en: 'Structure inspected', ar: 'فحص الهيكل الإنشائي' }
      },
      { name: { en: 'MEP works', ar: 'الأعمال الكهروميكانيكية' }, share: 27, after: [1], materials: true },
      {
        name: { en: 'Finishing works', ar: 'أعمال التشطيبات' },
        share: 15,
        after: [2],
        milestone: { en: 'Finishes completed', ar: 'اكتمال التشطيبات' }
      },
      { name: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' }, share: 14, after: [3] },
      {
        name: { en: 'Handover', ar: 'التسليم' },
        share: 6,
        after: [4],
        milestone: { en: 'Client sign-off', ar: 'توقيع العميل' }
      }
    ]
  },
  {
    id: 'fast',
    name: { en: 'Fast track', ar: 'سريع' },
    phases: [
      {
        name: { en: 'Execution', ar: 'التنفيذ' },
        share: 70,
        after: [],
        materials: true,
        milestone: { en: 'Works completed', ar: 'اكتمال الأعمال' }
      },
      { name: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' }, share: 20, after: [0] },
      {
        name: { en: 'Handover', ar: 'التسليم' },
        share: 10,
        after: [1],
        milestone: { en: 'Client sign-off', ar: 'توقيع العميل' }
      }
    ]
  }
];

/** A public holiday in the UAE: no working hours that day, so SLA clocks skip it. */
export interface Holiday {
  /** Calendar day, YYYY-MM-DD. */
  date: string;
  name: L;
}

const h = (date: string, en: string, ar: string): Holiday => ({ date, name: { en, ar } });

/**
 * UAE public holidays for the private sector. Islamic holidays follow the moon and are confirmed by the UAE Cabinet
 * each year, so their dates here are the expected ones and should be checked when announced.
 */
export const defaultHolidays: Holiday[] = [
  h('2026-01-01', "New Year's Day", 'رأس السنة الميلادية'),
  h('2026-03-20', 'Eid Al Fitr', 'عيد الفطر'),
  h('2026-03-21', 'Eid Al Fitr', 'عيد الفطر'),
  h('2026-03-22', 'Eid Al Fitr', 'عيد الفطر'),
  h('2026-05-26', 'Arafat Day', 'يوم عرفة'),
  h('2026-05-27', 'Eid Al Adha', 'عيد الأضحى'),
  h('2026-05-28', 'Eid Al Adha', 'عيد الأضحى'),
  h('2026-05-29', 'Eid Al Adha', 'عيد الأضحى'),
  h('2026-06-16', 'Islamic New Year', 'رأس السنة الهجرية'),
  h('2026-08-25', "Prophet Muhammad's Birthday", 'المولد النبوي الشريف'),
  h('2026-12-01', 'Commemoration Day', 'يوم الشهيد'),
  h('2026-12-02', 'National Day', 'عيد الاتحاد'),
  h('2026-12-03', 'National Day', 'عيد الاتحاد'),
  h('2027-01-01', "New Year's Day", 'رأس السنة الميلادية'),
  h('2027-03-10', 'Eid Al Fitr', 'عيد الفطر'),
  h('2027-03-11', 'Eid Al Fitr', 'عيد الفطر'),
  h('2027-03-12', 'Eid Al Fitr', 'عيد الفطر'),
  h('2027-05-15', 'Arafat Day', 'يوم عرفة'),
  h('2027-05-16', 'Eid Al Adha', 'عيد الأضحى'),
  h('2027-05-17', 'Eid Al Adha', 'عيد الأضحى'),
  h('2027-05-18', 'Eid Al Adha', 'عيد الأضحى'),
  h('2027-06-06', 'Islamic New Year', 'رأس السنة الهجرية'),
  h('2027-08-15', "Prophet Muhammad's Birthday", 'المولد النبوي الشريف'),
  h('2027-12-01', 'Commemoration Day', 'يوم الشهيد'),
  h('2027-12-02', 'National Day', 'عيد الاتحاد'),
  h('2027-12-03', 'National Day', 'عيد الاتحاد')
];

/** UAE working week: Monday to Friday (JavaScript day numbers, Sunday = 0). */
export const UAE_WORKING_DAYS = [1, 2, 3, 4, 5];

/** Payment and receipt options Finance accepts from customers. */
export interface FinanceSettings {
  /** Methods accepted for customer receipts; a method turned off cannot be recorded on a new receipt. */
  paymentMethods: Record<PaymentMethod, boolean>;
  /** Cash and bank accounts (chart of accounts ids) customers pay into. */
  receiptAccountIds: string[];
  /** A progress or final invoice is due this many days after it is issued. */
  invoiceDueDays: number;
  /**
   * UAE-07: financial and tax records are kept until the end of their year plus this many years (5 to 25; 7 by
   * default, the Corporate Tax period). The backend refuses to delete a record inside it.
   */
  retentionYears: number;
  /** Every notification about the accounts (invoices, payments, bills, payroll…) is also emailed to these addresses. */
  alertEmails: string[];
  /** ACC-07 credit control, off until the client decides. */
  creditControl: CreditControlSettings;
}

/** ACC-07: when a customer goes on hold by itself, and the doubtful-debt provision rates. */
export interface CreditControlSettings {
  /** On hold when an invoice is more than this many days overdue (0: off). */
  holdOverdueDays: number;
  /** On hold when what the customer owes passes its credit limit. */
  holdOverLimit: boolean;
  /** Doubtful-debt (ECL) provision: percent of the open balance in each age bucket. */
  eclRates: Record<'cur' | 'b0' | 'b1' | 'b2' | 'b3', number>;
}

export const defaultFinance: FinanceSettings = {
  paymentMethods: { bank: true, card: true, cheque: true, cash: true },
  receiptAccountIds: ['acc-1110', 'acc-1130'],
  invoiceDueDays: 30,
  retentionYears: 7,
  // GEN-01: no real-looking addresses in the source; the client sets them in Settings.
  alertEmails: [],
  creditControl: { holdOverdueDays: 0, holdOverLimit: false, eclRates: { cur: 0, b0: 0, b1: 0, b2: 0, b3: 0 } }
};

/** Outside services Apexaora will connect. The backend makes the real connection once a provider is chosen. */
export type IntegrationId = 'paymentGateway' | 'sms' | 'email' | 'pbx' | 'biometric' | 'eInvoicing';
export const integrationIds: IntegrationId[] = ['paymentGateway', 'sms', 'email', 'pbx', 'biometric', 'eInvoicing'];

/** `unverified`: the details are saved and complete, but there is nothing yet to test them against. */
export type IntegrationStatus = 'notConnected' | 'connected' | 'unverified' | 'error';

export interface IntegrationSettings {
  id: IntegrationId;
  status: IntegrationStatus;
  /** Field values. Secret fields only ever come back masked (for example "••••3f9a"), never as typed. */
  fields: Record<string, string>;
  testedAt?: string;
  lastSyncAt?: string;
  /** Translation key of the last test failure. */
  error?: string;
}

/**
 * Features the approved requirements (handover 2026-12) keep off until the client decides otherwise. Each stays
 * built: Settings › Features turns it on; while it is off the backend refuses its calls (409 "features.off") and the
 * screens hide it. The same list is config/settings.php › features on the backend.
 */
export type FeatureId =
  | 'multiBranch'
  | 'onlineGateway'
  | 'sms'
  | 'biometric'
  | 'maps'
  | 'aiCallReview'
  | 'eInvoiceSubmission'
  | 'bankPaymentFile'
  | 'offlineField'
  | 'digitalMarketing';

export const featureIds: FeatureId[] = [
  'multiBranch',
  'onlineGateway',
  'sms',
  'biometric',
  'maps',
  'aiCallReview',
  'eInvoiceSubmission',
  'bankPaymentFile',
  'offlineField',
  'digitalMarketing'
];

export type FeatureToggles = Record<FeatureId, boolean>;

export const defaultFeatures: FeatureToggles = {
  multiBranch: false,
  onlineGateway: false,
  sms: false,
  biometric: false,
  maps: false,
  aiCallReview: false,
  eInvoiceSubmission: false,
  bankPaymentFile: false,
  offlineField: false,
  /** A contractor's marketing keeps campaigns, lead generation and analytics; the agency-style screens stay off. */
  digitalMarketing: false
};

/** The decisions of the approved requirements that keep each feature off. */
export const featureDecisions: Record<FeatureId, string[]> = {
  multiBranch: ['GEN-02'],
  onlineGateway: ['FIN-12'],
  sms: ['INT-01', 'FIN-10'],
  biometric: ['HR-04'],
  maps: ['HR-06', 'INT-02'],
  aiCallReview: ['ACC-02', 'RPT-01'],
  eInvoiceSubmission: ['ACC-10'],
  bankPaymentFile: ['HR-02'],
  offlineField: ['UX-01'],
  // Not a requirement decision: off because Apexaora is a contractor, not a marketing agency.
  digitalMarketing: []
};

/** The outside provider a feature needs: Settings › Integrations hides it while the feature is off. */
export const integrationFeature: Partial<Record<IntegrationId, FeatureId>> = {
  paymentGateway: 'onlineGateway',
  sms: 'sms',
  biometric: 'biometric',
  eInvoicing: 'eInvoiceSubmission'
};
