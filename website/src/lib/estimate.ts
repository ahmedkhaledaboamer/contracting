import type { L } from '@/i18n/config';
import type { Budget, Emirate } from '@/content/options';

/*
 * The instant estimator. PLACEHOLDER RATES: typical UAE rates per m² for early planning, to be replaced with the
 * company's own figures. The result is a range (±10%), never a price.
 */

export type EstimateType = 'villa' | 'building' | 'fitout' | 'infrastructure';
export type Finish = 'standard' | 'premium' | 'luxury';

interface TypeModel {
  label: L;
  areaLabel: L;
  area: { min: number; max: number; step: number; initial: number };
  /** AED per m² by finish level, before VAT. */
  rates: Record<Finish, number>;
  /** Programme in months ≈ k · √area, kept within [min, max]. */
  k: number;
  months: readonly [number, number];
  /** Where the budget goes, in percent (adds up to 100). */
  split: { label: L; share: number }[];
}

const prelims = (share: number) => ({
  label: { en: 'Site set-up & preliminaries', ar: 'تجهيز الموقع والمصاريف العامة' },
  share
});
const mep = (share: number) => ({ label: { en: 'MEP works', ar: 'الأعمال الكهروميكانيكية' }, share });

export const estimateTypes: Record<EstimateType, TypeModel> = {
  villa: {
    label: { en: 'Villa', ar: 'فيلا' },
    areaLabel: { en: 'Built-up area', ar: 'مساحة البناء' },
    area: { min: 150, max: 2000, step: 10, initial: 450 },
    rates: { standard: 1800, premium: 2600, luxury: 4000 },
    k: 0.42,
    months: [8, 20],
    split: [
      { label: { en: 'Substructure & frame', ar: 'الأساسات والهيكل الخرساني' }, share: 38 },
      { label: { en: 'Finishes & joinery', ar: 'التشطيبات والنجارة' }, share: 27 },
      mep(22),
      { label: { en: 'External works & landscaping', ar: 'الأعمال الخارجية والحدائق' }, share: 8 },
      prelims(5)
    ]
  },
  building: {
    label: { en: 'Building', ar: 'مبنى' },
    areaLabel: { en: 'Built-up area', ar: 'مساحة البناء' },
    area: { min: 1000, max: 60000, step: 500, initial: 8000 },
    rates: { standard: 2200, premium: 3100, luxury: 4600 },
    k: 0.19,
    months: [12, 42],
    split: [
      { label: { en: 'Substructure & frame', ar: 'الأساسات والهيكل الخرساني' }, share: 40 },
      mep(24),
      { label: { en: 'Finishes', ar: 'التشطيبات' }, share: 16 },
      { label: { en: 'Façade & envelope', ar: 'الواجهات والغلاف الخارجي' }, share: 14 },
      prelims(6)
    ]
  },
  fitout: {
    label: { en: 'Fit-out', ar: 'تشطيبات' },
    areaLabel: { en: 'Floor area', ar: 'مساحة الأرضيات' },
    area: { min: 100, max: 10000, step: 50, initial: 1200 },
    rates: { standard: 900, premium: 1800, luxury: 3200 },
    k: 0.12,
    months: [2, 14],
    split: [
      { label: { en: 'Joinery & finishes', ar: 'النجارة والتشطيبات' }, share: 30 },
      mep(28),
      { label: { en: 'Partitions & ceilings', ar: 'القواطع والأسقف' }, share: 24 },
      { label: { en: 'Lighting & audio-visual', ar: 'الإضاءة والأنظمة السمعية والبصرية' }, share: 10 },
      prelims(8)
    ]
  },
  infrastructure: {
    label: { en: 'Infrastructure', ar: 'بنية تحتية' },
    areaLabel: { en: 'Site area', ar: 'مساحة الموقع' },
    area: { min: 2000, max: 200000, step: 1000, initial: 25000 },
    rates: { standard: 350, premium: 520, luxury: 780 },
    k: 0.07,
    months: [4, 30],
    split: [
      { label: { en: 'Roads & paving', ar: 'الطرق والرصف' }, share: 30 },
      { label: { en: 'Earthworks', ar: 'أعمال الحفر والردم' }, share: 26 },
      { label: { en: 'Drainage', ar: 'شبكات الصرف' }, share: 22 },
      { label: { en: 'Utility networks', ar: 'شبكات المرافق' }, share: 16 },
      prelims(6)
    ]
  }
};

export const estimateTypeIds = Object.keys(estimateTypes) as EstimateType[];

export const finishes: Record<Finish, L> = {
  standard: { en: 'Standard', ar: 'قياسي' },
  premium: { en: 'Premium', ar: 'مميز' },
  luxury: { en: 'Luxury', ar: 'فاخر' }
};
export const finishIds = Object.keys(finishes) as Finish[];

/** A better finish takes longer to build. */
const finishTime: Record<Finish, number> = { standard: 1, premium: 1.1, luxury: 1.25 };

/** Price level of each emirate against Dubai. */
const emirateFactor: Record<Emirate, number> = {
  dubai: 1,
  abuDhabi: 1.04,
  sharjah: 0.95,
  ajman: 0.92,
  rak: 0.93,
  fujairah: 0.95,
  uaq: 0.9
};

/** The usual UAE payment terms: an advance, monthly certificates, and retention. */
export const paymentPlan: { label: L; note: L; share: number }[] = [
  {
    label: { en: 'Advance payment', ar: 'الدفعة المقدمة' },
    note: { en: 'On signing, against a guarantee', ar: 'عند التوقيع مقابل ضمان' },
    share: 10
  },
  {
    label: { en: 'Monthly certificates', ar: 'المستخلصات الشهرية' },
    note: { en: 'For the work done each month', ar: 'مقابل الأعمال المنفذة كل شهر' },
    share: 80
  },
  {
    label: { en: 'Retention', ar: 'المحتجزات' },
    note: { en: 'Released at handover and after the defects period', ar: 'تُصرف عند التسليم وبعد فترة ضمان العيوب' },
    share: 10
  }
];

export interface EstimateInput {
  type: EstimateType;
  area: number;
  finish: Finish;
  emirate: Emirate;
}

/** Rounds to three significant figures, as an estimate should read. */
const round3 = (value: number) => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(value, 1))) - 2);
  return Math.round(value / step) * step;
};

export function estimate({ type, area, finish, emirate }: EstimateInput) {
  const model = estimateTypes[type];
  const rate = Math.round(model.rates[finish] * emirateFactor[emirate]);
  const total = rate * area;
  const [minMonths, maxMonths] = model.months;
  const months = Math.min(
    maxMonths,
    Math.max(minMonths, Math.round(model.k * Math.sqrt(area) * finishTime[finish]))
  );
  return { rate, total, low: round3(total * 0.9), high: round3(total * 1.1), months };
}

/** The contact form's budget band for an amount. */
export const budgetBand = (amount: number): Budget =>
  amount < 1e6 ? 'under1m' : amount < 5e6 ? '1to5m' : amount < 20e6 ? '5to20m' : 'over20m';

/** The estimator hands its result to the contact form through this window event. */
export const ESTIMATE_EVENT = 'apx:estimate';

export interface EstimateDetail {
  /** Also an enquiry type of the contact form. */
  type: EstimateType;
  emirate: Emirate;
  band: Budget;
  /** A one-line summary for the message field. */
  message: string;
}
