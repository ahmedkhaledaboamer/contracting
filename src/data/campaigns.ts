import type { Campaign } from '../types/domain';
import { nextCode } from './settings';

export const campaigns: Campaign[] = [
  {
    id: nextCode('campaign'),
    name: { en: 'Google Ads – Villa Construction', ar: 'إعلانات جوجل – بناء الفلل' },
    channel: { en: 'Paid search', ar: 'بحث مدفوع' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'Instagram Reels – Villa Renovation', ar: 'ريلز إنستجرام – ترميم الفلل' },
    channel: { en: 'Social', ar: 'تواصل اجتماعي' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'The Big 5 Global Dubai 2026', ar: 'معرض البيج 5 جلوبال دبي 2026' },
    channel: { en: 'Exhibition', ar: 'معرض' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'Consultant & Developer Referrals', ar: 'برنامج الإحالة للاستشاريين والمطورين' },
    channel: { en: 'Referral', ar: 'إحالة' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'LinkedIn – Office Fit-out', ar: 'لينكدإن – تشطيب المكاتب' },
    channel: { en: 'Social', ar: 'تواصل اجتماعي' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'Website – Organic', ar: 'الموقع الإلكتروني – عضوي' },
    channel: { en: 'SEO', ar: 'محركات البحث' }
  },
  {
    id: nextCode('campaign'),
    name: { en: 'Facebook Lead Ads – Villa Extensions', ar: 'إعلانات فيسبوك – توسعات الفلل' },
    channel: { en: 'Paid social', ar: 'سوشيال مدفوع' }
  }
];

export const campaignById = Object.fromEntries(campaigns.map((c) => [c.id, c])) as Record<string, Campaign>;

/** One entry per distinct channel, for filters and the new-campaign form. */
