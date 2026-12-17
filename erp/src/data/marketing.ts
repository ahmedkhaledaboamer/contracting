import type {
  CampaignRecord,
  ContentPost,
  ContentStatus,
  DesignRequest,
  DesignStatus,
  SeoKeyword,
  TicketPriority
} from '../types/records';
import type { L } from '../types/domain';
import { campaigns } from './campaigns';
import { nextCode } from './settings';
import { between, pickBy } from './seed';
import { daysAgo, daysFromNow } from '../lib/dates';

const M = 1000;

/** Budgets are stored in AED. */
export const campaignRecords: CampaignRecord[] = campaigns.map((c, i) => {
  const budget = between(i * 7 + 3, 9, 67) * M;
  const status: CampaignRecord['status'] = i === 5 ? 'active' : i === 2 ? 'completed' : i === 4 ? 'paused' : 'active';
  return {
    id: c.id,
    status,
    budget,
    spent: Math.round(budget * (status === 'completed' ? 0.97 : between(i * 5, 35, 88) / 100)),
    impressions: between(i * 11, 180, 2400) * M,
    clicks: between(i * 13, 2, 48) * M,
    startDate: daysAgo(between(i * 3, 40, 150)),
    endDate: status === 'completed' ? daysAgo(between(i, 5, 20)) : daysFromNow(between(i * 2, 20, 120))
  };
});

const posts: L[] = [
  { en: 'G+1 villa site walkthrough reel', ar: 'ريل جولة في موقع فيلا أرضي وأول' },
  { en: 'Villa build cost guide carousel', ar: 'دليل تكلفة بناء الفيلا' },
  { en: 'Client story: hotel rooms refurbishment', ar: 'قصة عميل: تجديد غرف فندق' },
  { en: 'Waterproofing explained in 60 seconds', ar: 'شرح العزل المائي في 60 ثانية' },
  { en: 'Block vs precast: which suits your villa', ar: 'البلوك أم الخرسانة مسبقة الصب: أيهما يناسب فيلتك' },
  { en: 'Before & after: kitchen renovation', ar: 'قبل وبعد: تجديد المطبخ' },
  { en: 'Boundary walls and landscaping for compounds', ar: 'الأسوار والتنسيق الخارجي للكمبوندات' },
  { en: 'Office fit-out timeline tips', ar: 'نصائح لجدول تشطيب المكاتب' }
];

const platforms = ['Instagram', 'Facebook', 'LinkedIn', 'TikTok', 'YouTube', 'Blog'];
const contentStates: ContentStatus[] = ['published', 'scheduled', 'inDesign', 'idea'];

export const contentPosts: ContentPost[] = Array.from({ length: 24 }, (_, i) => {
  const offset = between(i * 7 + 2, -20, 26);
  return {
    id: `cp-${i + 1}`,
    code: nextCode('contentPost'),
    title: posts[i % posts.length],
    platform: pickBy(platforms, i * 3 + 1),
    campaignId: campaigns[i % campaigns.length].id,
    ownerId: 'emp-9',
    status: offset < 0 ? 'published' : contentStates[1 + (i % 3)],
    publishAt: offset < 0 ? daysAgo(-offset) : daysFromNow(offset)
  };
});

const designs: [L, L][] = [
  [
    { en: 'Big 5 booth backdrop', ar: 'خلفية جناح معرض البيج 5' },
    { en: 'Exhibition', ar: 'معرض' }
  ],
  [
    { en: 'Company profile brochure', ar: 'بروشور تعريفي بالشركة' },
    { en: 'Print', ar: 'مطبوعات' }
  ],
  [
    { en: 'Google Ads banner set', ar: 'مجموعة بانرات إعلانات جوجل' },
    { en: 'Digital ad', ar: 'إعلان رقمي' }
  ],
  [
    { en: 'Fit-out and renovation one-pager', ar: 'ملف تعريفي لأعمال التشطيب والترميم' },
    { en: 'Sales kit', ar: 'مواد مبيعات' }
  ],
  [
    { en: 'Site progress reels cover templates', ar: 'قوالب أغلفة ريلز تقدم الأعمال' },
    { en: 'Social', ar: 'سوشيال' }
  ],
  [
    { en: 'Website hero redesign', ar: 'إعادة تصميم واجهة الموقع' },
    { en: 'Website', ar: 'الموقع' }
  ]
];

const designStates: DesignStatus[] = ['open', 'inProgress', 'review', 'delivered'];
const priorities: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

export const designRequests: DesignRequest[] = Array.from({ length: 14 }, (_, i) => {
  const [title, kind] = designs[i % designs.length];
  return {
    id: `dr-${i + 1}`,
    code: nextCode('designRequest'),
    title,
    kind,
    requesterId: i % 3 === 0 ? 'emp-3' : 'emp-9',
    designerId: 'emp-9',
    campaignId: campaigns[i % campaigns.length].id,
    priority: pickBy(priorities, i * 5 + 2),
    status: designStates[i % 4],
    dueDate: daysFromNow(between(i * 3, -4, 18))
  };
});

const keywords: [L, string][] = [
  [{ en: 'villa construction dubai', ar: 'بناء فلل دبي' }, '/villa-construction'],
  [{ en: 'building contractor uae', ar: 'مقاول بناء الإمارات' }, '/general-contracting'],
  [{ en: 'g+1 villa construction cost', ar: 'تكلفة بناء فيلا أرضي وأول' }, '/villa-construction/cost'],
  [{ en: 'villa renovation dubai', ar: 'ترميم فلل دبي' }, '/renovation'],
  [{ en: 'hotel refurbishment contractor', ar: 'مقاول تجديد فنادق' }, '/hospitality'],
  [{ en: 'villa extension contractor', ar: 'مقاول توسعة فلل' }, '/extensions'],
  [{ en: 'office fit-out company', ar: 'شركة تشطيب مكاتب' }, '/fit-out'],
  [{ en: 'waterproofing company dubai', ar: 'شركة عزل مائي دبي' }, '/waterproofing'],
  [{ en: 'landscaping and boundary walls', ar: 'تنسيق حدائق وأسوار' }, '/external-works'],
  [{ en: 'warehouse construction uae', ar: 'بناء مستودعات الإمارات' }, '/warehouses']
];

export const seoKeywords: SeoKeyword[] = keywords.map(([keyword, page], i) => ({
  id: `kw-${i + 1}`,
  keyword,
  page,
  position: between(i * 7 + 1, 2, 24),
  previous: between(i * 9 + 4, 3, 28),
  volume: between(i * 11 + 2, 8, 90) * 100,
  clicks: between(i * 13 + 5, 30, 900)
}));
