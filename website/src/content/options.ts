import type { L } from '@/i18n/config';

export const emirateIds = ['dubai', 'abuDhabi', 'sharjah', 'ajman', 'rak', 'fujairah', 'uaq'] as const;
export type Emirate = (typeof emirateIds)[number];

export const emirates: Record<Emirate, L> = {
  dubai: { en: 'Dubai', ar: 'دبي' },
  abuDhabi: { en: 'Abu Dhabi', ar: 'أبوظبي' },
  sharjah: { en: 'Sharjah', ar: 'الشارقة' },
  ajman: { en: 'Ajman', ar: 'عجمان' },
  rak: { en: 'Ras Al Khaimah', ar: 'رأس الخيمة' },
  fujairah: { en: 'Fujairah', ar: 'الفجيرة' },
  uaq: { en: 'Umm Al Quwain', ar: 'أم القيوين' }
};

/** What an enquiry is about (the contact form). The first four are the estimator's project types. */
export const enquiryTypeIds = ['villa', 'building', 'fitout', 'infrastructure', 'mep', 'maintenance', 'other'] as const;
export type EnquiryType = (typeof enquiryTypeIds)[number];

export const enquiryTypes: Record<EnquiryType, L> = {
  villa: { en: 'Villa', ar: 'فيلا' },
  building: { en: 'Residential or commercial building', ar: 'مبنى سكني أو تجاري' },
  fitout: { en: 'Fit-out & renovation', ar: 'تشطيبات وترميم' },
  infrastructure: { en: 'Infrastructure & site works', ar: 'بنية تحتية وأعمال موقع' },
  mep: { en: 'MEP works', ar: 'أعمال كهروميكانيكية' },
  maintenance: { en: 'Maintenance & AMC', ar: 'صيانة وعقد سنوي' },
  other: { en: 'Something else', ar: 'أخرى' }
};

/** Budget bands of the contact form. The id is what the CRM receives, whatever the visitor's language. */
export const budgetIds = ['under1m', '1to5m', '5to20m', 'over20m', 'unsure'] as const;
export type Budget = (typeof budgetIds)[number];

export const budgets: Record<Budget, L> = {
  under1m: { en: 'Under AED 1M', ar: 'أقل من مليون درهم' },
  '1to5m': { en: 'AED 1M – 5M', ar: 'من 1 إلى 5 ملايين درهم' },
  '5to20m': { en: 'AED 5M – 20M', ar: 'من 5 إلى 20 مليون درهم' },
  over20m: { en: 'Over AED 20M', ar: 'أكثر من 20 مليون درهم' },
  unsure: { en: 'Not sure yet', ar: 'لم أحدد بعد' }
};
