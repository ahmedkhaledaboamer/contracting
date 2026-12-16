import type { FixedListId, ListItem, StageKind, StageRequirement } from '../types/settings';
import type { L } from '../types/domain';
import { lostReasons, pipelineStages } from './pipelineStages';
import { projectTypeColors, projectTypeIds, projectTypeLabels } from './projectTypes';
import { systems } from './systems';

/**
 * The fixed lists edited in Settings › Fixed lists, in tab order, and what each one allows. Built-in items carry the
 * ids the system stores on records; a list is `extensible` only when its records hold any id (not a fixed set).
 */
export interface FixedListDef {
  id: FixedListId;
  extensible: boolean;
  /** Shows the colour picker. */
  color?: boolean;
  /** Pipeline stages: kind, requirement and probability columns. */
  stage?: boolean;
  /** STR-05: units: the decimal places a stock quantity in it may have. */
  decimals?: boolean;
}

export const fixedListDefs: FixedListDef[] = [
  { id: 'pipelineStages', extensible: false, color: true, stage: true },
  { id: 'leadSources', extensible: true, color: true },
  { id: 'projectTypes', extensible: false, color: true },
  { id: 'systems', extensible: false, color: true },
  { id: 'lossReasons', extensible: true },
  { id: 'delayCauses', extensible: false },
  { id: 'ticketCategories', extensible: true, color: true },
  { id: 'leaveTypes', extensible: false, color: true },
  { id: 'employeeDocTypes', extensible: false },
  { id: 'projectDocTypes', extensible: false },
  { id: 'expenseCategories', extensible: true },
  { id: 'units', extensible: true, decimals: true },
  { id: 'tags', extensible: true, color: true },
  { id: 'costCentres', extensible: true }
];

export const stageKinds: StageKind[] = ['open', 'won', 'lost', 'parked'];
export const stageRequirements: StageRequirement[] = [
  'none',
  'nextStep',
  'survey',
  'approvedBoq',
  'lossReason',
  'signedContract'
];

const item = (id: string, en: string, ar: string, extra: Partial<ListItem> = {}): ListItem => ({
  id,
  label: { en, ar },
  active: true,
  ...extra
});
const builtIn = (id: string, label: L, extra: Partial<ListItem> = {}): ListItem => ({
  id,
  label: { ...label },
  active: true,
  builtIn: true,
  ...extra
});

/** How each built-in stage behaves: the deal workflow (src/features/handoff) depends on these. */
const stageRules: Record<string, Pick<ListItem, 'kind' | 'requires' | 'required'>> = {
  new: { kind: 'open', requires: 'none', required: true },
  contacted: { kind: 'open', requires: 'nextStep' },
  meeting: { kind: 'open', requires: 'nextStep' },
  survey: { kind: 'open', requires: 'nextStep', required: true },
  quotePrep: { kind: 'open', requires: 'survey', required: true },
  quoteSent: { kind: 'open', requires: 'approvedBoq', required: true },
  negotiation: { kind: 'open', requires: 'nextStep' },
  won: { kind: 'won', requires: 'signedContract', required: true },
  lost: { kind: 'lost', requires: 'lossReason', required: true },
  handover: { kind: 'won', requires: 'signedContract', required: true }
};

/** The lists as shipped. Settings starts from a copy of these. */
export function defaultFixedLists(): Record<FixedListId, ListItem[]> {
  return {
    pipelineStages: pipelineStages.map((s) =>
      builtIn(s.id, s.label, { color: s.color, probability: s.probability, ...stageRules[s.id] })
    ),
    leadSources: [
      item('instagram', 'Instagram', 'إنستغرام', { color: '#e1306c' }),
      item('metaAds', 'Meta Ads', 'إعلانات ميتا', { color: '#1877f2' }),
      item('googleAds', 'Google Ads', 'إعلانات جوجل', { color: '#fbbc05' }),
      item('website', 'Website', 'الموقع الإلكتروني', { color: '#0ea5e9' }),
      item('referral', 'Referral', 'إحالة', { color: '#22c55e' }),
      item('walkIn', 'Walk-in', 'زيارة مباشرة', { color: '#a3a3a3' }),
      item('exhibition', 'Exhibition', 'معرض', { color: '#f59e0b' }),
      item('consultant', 'Consultant', 'استشاري', { color: '#8b5cf6' }),
      item('paidSearch', 'Paid search', 'بحث مدفوع', { color: '#f97316' }),
      item('social', 'Social', 'تواصل اجتماعي', { color: '#ec4899' }),
      item('seo', 'SEO', 'محركات البحث', { color: '#14b8a6' }),
      item('paidSocial', 'Paid social', 'سوشيال مدفوع', { color: '#6366f1' })
    ],
    projectTypes: projectTypeIds.map((id) =>
      builtIn(id, projectTypeLabels[id], { color: projectTypeColors[id], required: true })
    ),
    systems: systems.map((s) => builtIn(s.id, s.label, { color: s.color })),
    lossReasons: lostReasons.map((r) => item(r.id, r.label.en, r.label.ar)),
    delayCauses: [
      builtIn('materialShortage', { en: 'Material shortage', ar: 'نقص المواد' }),
      builtIn('supplierDelay', { en: 'Supplier delay', ar: 'تأخر المورد' }),
      builtIn('client', { en: 'Client', ar: 'العميل' }),
      builtIn('siteAccess', { en: 'Access to site', ar: 'الوصول إلى الموقع' }),
      builtIn('designChange', { en: 'Design change', ar: 'تغيير التصميم' }),
      builtIn('manpower', { en: 'Manpower', ar: 'العمالة' }),
      builtIn('consultantApproval', { en: 'Consultant approval', ar: 'اعتماد الاستشاري' }),
      builtIn('permits', { en: 'Authority permits & inspections', ar: 'تصاريح وفحوصات الجهات الحكومية' }),
      builtIn('weather', { en: 'Weather', ar: 'الأحوال الجوية' }),
      builtIn('other', { en: 'Other', ar: 'أخرى' }, { required: true })
    ],
    ticketCategories: [
      item('waterLeak', 'Water leakage / seepage', 'تسرّب مياه / رشح', { color: '#0ea5e9' }),
      item('cracks', 'Cracks in walls or slabs', 'تشققات في الجدران أو الأسقف', { color: '#ef4444' }),
      item('plumbing', 'Plumbing or drainage fault', 'عطل في السباكة أو الصرف', { color: '#2563eb' }),
      item('electrical', 'Electrical fault / no power', 'عطل كهربائي / انقطاع التيار', { color: '#f59e0b' }),
      item('hvac', 'Air conditioning not cooling', 'التكييف لا يبرّد', { color: '#14b8a6' }),
      item('finishes', 'Paint, tiles or ceiling defect', 'عيب في الدهان أو البلاط أو الأسقف', { color: '#ec4899' }),
      item('doorsWindows', 'Door, window or aluminium fault', 'عطل في الأبواب أو النوافذ أو الألمنيوم', {
        color: '#8b5cf6'
      }),
      item('general', 'General inspection request', 'طلب معاينة عامة', { color: '#64748b' })
    ],
    leaveTypes: [
      builtIn('annual', { en: 'Annual', ar: 'سنوية' }, { color: '#22c55e', required: true }),
      builtIn('sick', { en: 'Sick', ar: 'مرضية' }, { color: '#f59e0b', required: true }),
      builtIn('emergency', { en: 'Emergency', ar: 'طارئة' }, { color: '#ef4444' })
    ],
    employeeDocTypes: [
      builtIn('residency', { en: 'Residence visa', ar: 'تأشيرة الإقامة' }, { required: true }),
      builtIn('nationalId', { en: 'Emirates ID', ar: 'الهوية الإماراتية' }, { required: true }),
      builtIn('passport', { en: 'Passport', ar: 'جواز السفر' }, { required: true }),
      builtIn('labourCard', { en: 'Labour card', ar: 'بطاقة العمل' }),
      builtIn('contract', { en: 'Employment contract', ar: 'عقد العمل' }),
      builtIn('offerLetter', { en: 'Employment offer letter', ar: 'عرض العمل' })
    ],
    projectDocTypes: [
      builtIn('contract', { en: 'Contract', ar: 'عقد' }, { required: true }),
      builtIn('drawing', { en: 'Drawing', ar: 'مخطط' }),
      builtIn('shopDrawing', { en: 'Shop drawing', ar: 'مخطط تنفيذي' }),
      builtIn('submittal', { en: 'Submittal', ar: 'مستند اعتماد' }),
      builtIn('methodStatement', { en: 'Method statement', ar: 'بيان طريقة العمل' }),
      builtIn('testReport', { en: 'Test report', ar: 'تقرير اختبار' }),
      builtIn('handover', { en: 'Handover', ar: 'تسليم' }, { required: true }),
      builtIn('photo', { en: 'Photo', ar: 'صورة' }),
      builtIn('other', { en: 'Other', ar: 'أخرى' }, { required: true })
    ],
    expenseCategories: [
      item('fuel', 'Fuel', 'وقود'),
      item('tools', 'Tools', 'أدوات'),
      item('transport', 'Transport', 'انتقالات'),
      item('hospitality', 'Hospitality', 'ضيافة'),
      item('parking', 'Parking & Salik', 'مواقف وسالك'),
      item('consumables', 'Site consumables', 'مستهلكات الموقع'),
      item('equipmentHire', 'Equipment hire', 'إيجار معدات'),
      item('waterElectricity', 'Site water & electricity', 'مياه وكهرباء الموقع'),
      item('permits', 'Permits & authority fees', 'تصاريح ورسوم حكومية'),
      item('printing', 'Printing & stationery', 'طباعة وقرطاسية')
    ],
    units: [
      item('pcs', 'Piece (pcs)', 'قطعة'),
      item('no', 'Number (no.)', 'عدد'),
      item('m', 'Linear metre (m)', 'متر طولي', { decimals: 2 }),
      item('m2', 'Square metre (m²)', 'متر مربع', { decimals: 2 }),
      item('m3', 'Cubic metre (m³)', 'متر مكعب', { decimals: 2 }),
      item('ton', 'Tonne (t)', 'طن', { decimals: 3 }),
      item('kg', 'Kilogram (kg)', 'كيلوجرام', { decimals: 2 }),
      item('bag', 'Bag (50 kg)', 'كيس (50 كجم)'),
      item('ls', 'Lump sum (LS)', 'مقطوعية'),
      item('trip', 'Trip / load', 'نقلة'),
      item('roll', 'Roll', 'لفة'),
      item('box', 'Box', 'علبة'),
      item('set', 'Set', 'طقم'),
      item('lot', 'Lot', 'دفعة'),
      item('hr', 'Hour', 'ساعة'),
      item('day', 'Day', 'يوم')
    ],
    costCentres: [
      item('office', 'Office and administration', 'المكتب والإدارة'),
      item('operations', 'Operations', 'التشغيل'),
      item('plant', 'Plant and equipment', 'المعدات والآليات'),
      item('labourCamp', 'Labour camp', 'سكن العمال'),
      item('maintenance', 'Maintenance', 'الصيانة'),
      item('marketing', 'Marketing', 'التسويق')
    ],
    tags: [
      item('vip', 'VIP', 'كبار العملاء', { color: '#c8962e' }),
      item('villa', 'Villa', 'فيلا', { color: '#22c55e' }),
      item('building', 'Residential building', 'مبنى سكني', { color: '#0ea5e9' }),
      item('commercial', 'Commercial / offices', 'تجاري / مكاتب', { color: '#8b5cf6' }),
      item('warehouse', 'Warehouse / industrial', 'مستودع / صناعي', { color: '#64748b' }),
      item('government', 'Government', 'جهة حكومية', { color: '#2563eb' }),
      item('urgent', 'Urgent', 'عاجل', { color: '#ef4444' }),
      item('repeat', 'Repeat customer', 'عميل متكرر', { color: '#f59e0b' })
    ]
  };
}
