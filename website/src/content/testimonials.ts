import type { L } from '@/i18n/config';

/**
 * SAMPLE QUOTES: they show the layout only. Replace them with real quotes from real clients (with their permission)
 * before the site goes live, or remove the section.
 */
export const testimonials: { quote: L; role: L; org: L; initials: string }[] = [
  {
    initials: 'DD',
    quote: {
      en: 'The monthly certificates matched the site to the last line. For the first time, we never had to argue about a number.',
      ar: 'كانت المستخلصات الشهرية تطابق الموقع حتى آخر بند. لأول مرة لم نختلف على رقم واحد.'
    },
    role: { en: 'Development Director', ar: 'مدير التطوير' },
    org: { en: 'Residential developer, Dubai', ar: 'شركة تطوير سكني، دبي' }
  },
  {
    initials: 'FM',
    quote: {
      en: 'They fitted out four floors while our teams kept working. Clean, safe and on time.',
      ar: 'شطّبوا أربعة طوابق بينما واصلت فرقنا العمل. نظافة وسلامة والتزام بالموعد.'
    },
    role: { en: 'Facilities Manager', ar: 'مدير المرافق' },
    org: { en: 'Corporate headquarters, Abu Dhabi', ar: 'مقر شركة، أبوظبي' }
  },
  {
    initials: 'PD',
    quote: {
      en: 'Being able to open the portal and see yesterday’s site report changed how we manage our projects.',
      ar: 'أن أفتح البوابة وأرى تقرير الموقع ليوم أمس غيّر طريقة إدارتنا لمشاريعنا.'
    },
    role: { en: 'Project Director', ar: 'مدير المشروع' },
    org: { en: 'Logistics park, Sharjah', ar: 'مجمّع لوجستي، الشارقة' }
  },
  {
    initials: 'HO',
    quote: {
      en: 'Our villa was handed over early, with every warranty and drawing in one place.',
      ar: 'سُلّمت فيلتنا قبل موعدها، ومعها كل الضمانات والمخططات في مكان واحد.'
    },
    role: { en: 'Home owner', ar: 'مالك منزل' },
    org: { en: 'Private villa, Dubai', ar: 'فيلا خاصة، دبي' }
  }
];

/** What the client portal shows (the ERP's customer portal). */
export const portalFeatures: { icon: 'progress' | 'reports' | 'payments' | 'safety' | 'documents' | 'handover'; title: L; text: L }[] = [
  {
    icon: 'progress',
    title: { en: 'Live progress', ar: 'الإنجاز المباشر' },
    text: { en: 'Planned against actual, by trade and floor.', ar: 'المخطط مقابل الفعلي، حسب البند والطابق.' }
  },
  {
    icon: 'reports',
    title: { en: 'Daily site reports', ar: 'تقارير الموقع اليومية' },
    text: { en: 'Manpower, equipment, weather and photos.', ar: 'العمالة والمعدات والطقس والصور.' }
  },
  {
    icon: 'payments',
    title: { en: 'Certificates & invoices', ar: 'المستخلصات والفواتير' },
    text: { en: 'Every certificate, invoice and payment.', ar: 'كل مستخلص وفاتورة ودفعة.' }
  },
  {
    icon: 'safety',
    title: { en: 'Safety record', ar: 'سجل السلامة' },
    text: { en: 'Toolbox talks, permits and incidents.', ar: 'محاضرات السلامة والتصاريح والحوادث.' }
  },
  {
    icon: 'documents',
    title: { en: 'Approvals & documents', ar: 'الاعتمادات والمستندات' },
    text: { en: 'Drawings, inspections and variations.', ar: 'المخططات والفحوصات والأوامر التغييرية.' }
  },
  {
    icon: 'handover',
    title: { en: 'Handover & warranty', ar: 'التسليم والضمان' },
    text: { en: 'Certificates, warranties and maintenance.', ar: 'الشهادات والضمانات والصيانة.' }
  }
];
