import type { DealStage, L } from '../types/domain';

export interface StageDef {
  id: DealStage;
  label: L;
  probability: number;
  color: string;
}

export const pipelineStages: StageDef[] = [
  { id: 'new', label: { en: 'New Lead', ar: 'عميل جديد' }, probability: 10, color: '#94a3b8' },
  { id: 'contacted', label: { en: 'Contacted', ar: 'تم التواصل' }, probability: 20, color: '#60a5fa' },
  { id: 'meeting', label: { en: 'Meeting Scheduled', ar: 'اجتماع مجدول' }, probability: 30, color: '#818cf8' },
  { id: 'survey', label: { en: 'Site Survey', ar: 'معاينة الموقع' }, probability: 40, color: '#a78bfa' },
  { id: 'quotePrep', label: { en: 'Quotation Preparation', ar: 'إعداد عرض السعر' }, probability: 50, color: '#c084fc' },
  { id: 'quoteSent', label: { en: 'Quotation Submitted', ar: 'تم تقديم العرض' }, probability: 60, color: '#f472b6' },
  { id: 'negotiation', label: { en: 'Negotiation', ar: 'التفاوض' }, probability: 75, color: '#fb923c' },
  { id: 'won', label: { en: 'Approved / Won', ar: 'معتمد / مكسوب' }, probability: 100, color: '#22c55e' },
  { id: 'lost', label: { en: 'Lost', ar: 'خسارة' }, probability: 0, color: '#ef4444' },
  {
    id: 'handover',
    label: { en: 'Handover to Site Execution', ar: 'تسليم لفريق التنفيذ' },
    probability: 100,
    color: '#14b8a6'
  }
];

export const stageById = Object.fromEntries(pipelineStages.map((s) => [s.id, s])) as Record<DealStage, StageDef>;

export const lostReasons: { id: string; label: L }[] = [
  { id: 'price', label: { en: 'Price too high', ar: 'السعر مرتفع' } },
  { id: 'competitor', label: { en: 'Went with a competitor', ar: 'اختار منافساً' } },
  { id: 'budget', label: { en: 'Budget cut / on hold', ar: 'تخفيض الميزانية / تأجيل' } },
  { id: 'timing', label: { en: 'Timeline mismatch', ar: 'عدم توافق الجدول الزمني' } },
  { id: 'scope', label: { en: 'Scope changed', ar: 'تغيير نطاق العمل' } },
  { id: 'noResponse', label: { en: 'No response from client', ar: 'لا يوجد رد من العميل' } }
];
