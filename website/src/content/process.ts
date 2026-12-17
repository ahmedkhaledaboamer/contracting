import type { L } from '@/i18n/config';

export type StepIcon = 'enquiry' | 'survey' | 'boq' | 'contract' | 'build' | 'handover' | 'care';

/** The way a project runs, the same stages the company's ERP follows. */
export const steps: { icon: StepIcon; title: L; text: L; deliverable: L }[] = [
  {
    icon: 'enquiry',
    title: { en: 'Enquiry & first meeting', ar: 'الاستفسار والاجتماع الأول' },
    text: {
      en: 'We listen to your goals, budget and timeline, and visit the plot or the premises.',
      ar: 'نستمع إلى أهدافك وميزانيتك وجدولك الزمني، ونزور الأرض أو الموقع.'
    },
    deliverable: { en: 'A clear brief', ar: 'ملخص واضح للمتطلبات' }
  },
  {
    icon: 'survey',
    title: { en: 'Site survey & design review', ar: 'المسح الميداني ومراجعة التصميم' },
    text: {
      en: 'Our engineers survey the site and review the drawings for buildability and value.',
      ar: 'يمسح مهندسونا الموقع ويراجعون المخططات من حيث قابلية التنفيذ والقيمة.'
    },
    deliverable: { en: 'Survey report', ar: 'تقرير المسح الميداني' }
  },
  {
    icon: 'boq',
    title: { en: 'BOQ & quotation', ar: 'جدول الكميات وعرض السعر' },
    text: {
      en: 'Every item is measured and priced, so you know exactly what you are paying for.',
      ar: 'يُقاس كل بند ويُسعَّر، لتعرف بالضبط مقابل ماذا تدفع.'
    },
    deliverable: { en: 'Priced BOQ & programme', ar: 'جدول كميات مسعّر وبرنامج زمني' }
  },
  {
    icon: 'contract',
    title: { en: 'Contract & mobilisation', ar: 'العقد والتجهيز للموقع' },
    text: {
      en: 'We sign, provide the guarantees, and mobilise the team, plant and site facilities.',
      ar: 'نوقّع العقد ونقدّم الضمانات، ونجهّز الفريق والمعدات ومرافق الموقع.'
    },
    deliverable: { en: 'Contract & payment schedule', ar: 'العقد وجدول الدفعات' }
  },
  {
    icon: 'build',
    title: { en: 'Construction', ar: 'التنفيذ' },
    text: {
      en: 'Daily site reports, inspections before work is covered, and a payment certificate each month.',
      ar: 'تقارير يومية للموقع، وفحص قبل تغطية الأعمال، ومستخلص كل شهر.'
    },
    deliverable: { en: 'Daily reports & monthly certificates', ar: 'تقارير يومية ومستخلصات شهرية' }
  },
  {
    icon: 'handover',
    title: { en: 'Testing & handover', ar: 'الاختبار والتسليم' },
    text: {
      en: 'Systems are tested and commissioned, snags closed, and the keys handed over.',
      ar: 'تُختبر الأنظمة وتُشغّل، وتُغلق الملاحظات، وتُسلَّم المفاتيح.'
    },
    deliverable: { en: 'Handover certificate & as-built files', ar: 'شهادة التسليم ومخططات التنفيذ الفعلي' }
  },
  {
    icon: 'care',
    title: { en: 'Warranty & maintenance', ar: 'الضمان والصيانة' },
    text: {
      en: 'We stay through the defects liability period, and beyond it with an annual maintenance contract.',
      ar: 'نبقى معك طوال فترة ضمان العيوب، وبعدها بعقد صيانة سنوي.'
    },
    deliverable: { en: 'Warranty register & AMC', ar: 'سجل الضمانات وعقد الصيانة' }
  }
];
