import type { L } from '@/i18n/config';

/**
 * PLACEHOLDER FIGURES: replace them with the company's real figures before the site goes live (a visitor reads them
 * as facts). `value` is counted up on screen; `suffix` follows it.
 */
// suffix is set as large as the number ("+", "%", "K"); unit is set smaller beside it ("m²", "ألف م²"), so the
// longer Arabic words keep the figure on one line.
export const stats: { value: number; decimals?: number; suffix: L; unit?: L; label: L }[] = [
  { value: 15, suffix: { en: '+', ar: '+' }, label: { en: 'Years of experience', ar: 'عامًا من الخبرة' } },
  { value: 120, suffix: { en: '+', ar: '+' }, label: { en: 'Projects delivered', ar: 'مشروعًا منجزًا' } },
  {
    value: 850,
    suffix: { en: 'K', ar: '' },
    unit: { en: 'm²', ar: 'ألف م²' },
    label: { en: 'Built-up area delivered', ar: 'مساحة بناء منفّذة' }
  },
  {
    value: 2.4,
    decimals: 1,
    suffix: { en: 'M', ar: '' },
    unit: { en: '', ar: 'مليون' },
    label: { en: 'Safe man-hours', ar: 'ساعة عمل آمنة' }
  },
  { value: 96, suffix: { en: '%', ar: '%' }, label: { en: 'Handed over on time', ar: 'نسبة التسليم في الموعد' } }
];

export const sectors: L[] = [
  { en: 'Residential', ar: 'السكني' },
  { en: 'Commercial', ar: 'التجاري' },
  { en: 'Hospitality', ar: 'الضيافة والفنادق' },
  { en: 'Retail', ar: 'التجزئة' },
  { en: 'Education', ar: 'التعليم' },
  { en: 'Healthcare', ar: 'الرعاية الصحية' },
  { en: 'Industrial & logistics', ar: 'الصناعة والخدمات اللوجستية' },
  { en: 'Government', ar: 'الجهات الحكومية' },
  { en: 'Mixed-use', ar: 'المشاريع متعددة الاستخدامات' },
  { en: 'Infrastructure', ar: 'البنية التحتية' }
];

export type ValueIcon = 'safety' | 'quality' | 'transparency' | 'digital' | 'sustainability' | 'people';

export const values: { icon: ValueIcon; title: L; text: L }[] = [
  {
    icon: 'safety',
    title: { en: 'Safety first', ar: 'السلامة أولًا' },
    text: {
      en: 'Permits to work, daily toolbox talks and incident reporting on every site.',
      ar: 'تصاريح عمل ومحاضرات سلامة يومية وإبلاغ عن الحوادث في كل موقع.'
    }
  },
  {
    icon: 'quality',
    title: { en: 'Quality at every stage', ar: 'الجودة في كل مرحلة' },
    text: {
      en: 'Inspection requests before work is covered, and every non-conformance closed out.',
      ar: 'طلبات فحص قبل تغطية الأعمال، وإغلاق كل حالة عدم مطابقة.'
    }
  },
  {
    icon: 'transparency',
    title: { en: 'Transparent numbers', ar: 'أرقام شفافة' },
    text: {
      en: 'Measured BOQs and monthly payment certificates you can check line by line.',
      ar: 'جداول كميات مقاسة ومستخلصات شهرية يمكنك مراجعتها بندًا بندًا.'
    }
  },
  {
    icon: 'digital',
    title: { en: 'Digital delivery', ar: 'تنفيذ رقمي' },
    text: {
      en: 'Site reports, progress and approvals online, the same day they happen.',
      ar: 'تقارير الموقع ونسب الإنجاز والاعتمادات على الإنترنت في اليوم نفسه.'
    }
  },
  {
    icon: 'sustainability',
    title: { en: 'Built to last', ar: 'نبني ليدوم' },
    text: {
      en: 'Durable materials, efficient systems and less waste on site.',
      ar: 'مواد تدوم وأنظمة موفّرة للطاقة وهدر أقل في الموقع.'
    }
  },
  {
    icon: 'people',
    title: { en: 'Our people', ar: 'فريقنا' },
    text: {
      en: 'Engineers, foremen and trades who take pride in what they build.',
      ar: 'مهندسون وملاحظون وحِرفيون يفخرون بما يبنونه.'
    }
  }
];
